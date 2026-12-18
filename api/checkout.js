/*
 * POST /api/checkout
 * Nimmt die Daten aus dem Checkout-Formular und berechnet den Preis serverseitig. Antwort: { url }.
 *   Karte, Apple Pay, Google Pay, PayPal, Klarna -> Stripe-Checkout-Session (url = Stripe-Bezahlseite)
 *   Überweisung und 0-€-Bestellungen        -> Bestellung direkt in Supabase, url = Danke-Seite
 *     (Überweisung: Status "Prüfen", Proforma-Rechnung mit unserer Bankverbindung; Admin setzt auf "bezahlt")
 * GET /api/checkout -> { transfer } ob Überweisung angeboten wird (Bankverbindung hinterlegt)
 */
const crypto = require('crypto');
const { stripe, configured, jsonBody, send, siteUrl } = require('./_lib/stripe');
const P = require('./_lib/pricing');
const R = require('./_lib/promo');
const { isRefPromo } = require('./_lib/referral');
const D = require('./_lib/direct');
const { sbConfigured } = require('./_lib/supabase');
const { sendDirect } = require('./_lib/delivery');

const COUNTRY = { Deutschland: 'DE', 'Österreich': 'AT', Schweiz: 'CH', DE: 'DE', AT: 'AT', CH: 'CH' };
const PAY_LABEL = { card: 'Kreditkarte', apple: 'Apple Pay', google: 'Google Pay', paypal: 'PayPal', klarna: 'Klarna', transfer: 'Überweisung' };

const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max || 100);

function paymentSetup(pay) {
  switch (pay) {
    case 'paypal':
      return { payment_method_types: ['paypal'] };
    case 'klarna':
      return { payment_method_types: ['klarna'] };
    default:
      /* Karte inkl. Apple Pay / Google Pay. Zahlungsmittel wird für den 1-Klick-Nachkauf gespeichert. */
      return { payment_method_types: ['card'], setup_future_usage: 'off_session' };
  }
}

module.exports = async function handler(req, res) {
  if (req.method === 'GET') return send(res, 200, { transfer: !!D.bank() && sbConfigured() });
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  if (!configured()) return send(res, 503, { error: 'not_configured' });

  const b = await jsonBody(req);
  const first = clean(b.first, 60), last = clean(b.last, 60), email = clean(b.email, 120).toLowerCase();
  if (!first || !last || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { error: 'invalid_customer', message: 'Bitte Vorname, Nachname und eine gültige E-Mail angeben.' });

  if (clean(b.phone, 30).replace(/\D/g, '').length < 6) return send(res, 400, { error: 'invalid_phone', message: 'Bitte gib deine Handynummer an. Wir brauchen sie für den Versand deines Tickets und die Erinnerung vor dem Event.' });

  const q = P.quote({ type: b.type, qty: b.qty, hotel: b.hotel, rooms: b.rooms });
  const pay = PAY_LABEL[b.pay] ? b.pay : 'card';
  const company = clean(b.company, 100), vatId = clean(b.vat_id, 30), phone = clean(b.phone, 30);
  const country = COUNTRY[clean(b.country, 30)];
  const order = 'VS27-' + crypto.randomInt(100000, 1000000);
  const site = siteUrl(req);

  const attendees = (Array.isArray(b.attendees) ? b.attendees : []).slice(0, P.MAX_QTY - 1);
  const meta = {
    order, event: 'vs27', kind: 'tickets',
    type: q.type, qty: String(q.qty), hotel: q.hotel ? '1' : '0', rooms: String(q.rooms),
    first, last, email, pay,
  };
  if (company) meta.company = company;
  if (vatId) meta.vat_id = vatId;
  if (phone) meta.phone = phone;
  if (clean(b.street, 120)) meta.street = clean(b.street, 120);
  if (clean(b.zip, 12)) meta.zip = clean(b.zip, 12);
  if (clean(b.city, 60)) meta.city = clean(b.city, 60);
  if (clean(b.country, 30)) meta.country = clean(b.country, 30);
  if (b.ref) meta.ref = clean(b.ref, 40);
  attendees.forEach((a, i) => {
    const nm = clean(a && a.name, 80), ml = clean(a && a.mail, 120);
    if (nm || ml) meta['att_' + (i + 2)] = (nm + (ml ? ' <' + ml + '>' : '')).slice(0, 500);
  });

  /* Rabattcode (optional) erneut prüfen, nie dem Browser vertrauen */
  let promo = null;
  if (clean(b.promo, 40)) {
    try { promo = await R.findPromo(b.promo); } catch (e) { console.error('[checkout] promo', e.message); }
    if (!promo) return send(res, 400, { error: 'invalid_promo', message: 'Der Rabattcode ist ungültig oder abgelaufen. Bitte entferne ihn oder versuche einen anderen.' });
    if (!R.applies(promo, q.type)) return send(res, 400, { error: 'invalid_promo', message: 'Dieser Rabattcode gilt ' + R.SCOPE_LABEL[R.scopeOf(promo)] + '.' });
    meta.promo = promo.code;
    /* Empfehlungscode: zählt für den Empfehlenden (Bestellnummer steht am Code) */
    if (isRefPromo(promo)) { meta.ref = promo.code; if (promo.metadata && promo.metadata.vs_ref_order) meta.ref_order = promo.metadata.vs_ref_order; }
    if (!(await D.promoAvailable(promo))) return send(res, 400, { error: 'invalid_promo', message: 'Dieser Rabattcode ist bereits vollständig eingelöst.' });
  }

  /* Überweisung und 0-€-Bestellungen laufen ohne Stripe: direkt zur Danke-Seite */
  const w = promo ? R.withPromo(q, promo) : Object.assign({}, q, { discount: 0 });
  if (pay === 'transfer' || w.total <= 0) {
    const free = w.total <= 0;
    if (!sbConfigured()) return send(res, 503, { error: 'not_configured' });
    if (!free && !D.bank()) return send(res, 400, { error: 'transfer_unavailable', message: 'Überweisung ist gerade nicht verfügbar. Bitte wähle eine andere Zahlungsart.' });
    try {
      const r = await D.create({
        q: w, promo, pay: free ? 'free' : 'transfer', first, last, email, phone, company, vat_id: vatId,
        street: meta.street, zip: meta.zip, city: meta.city, country: meta.country, ref: meta.ref, attendees: attendees.map((a) => ({ name: clean(a && a.name, 80), mail: clean(a && a.mail, 120).toLowerCase() })),
      });
      /* Tickets per Zapier verschicken. Fehler hier dürfen die Bestellung nie blockieren (Admin: "erneut senden") */
      const row = await D.byOrder(r.order);
      await sendDirect(row, site).catch((e) => console.error('[checkout] zapier', r.order, e.message));
      return send(res, 200, { url: site + '/entwurf-danke?o=' + r.token, order: r.order, direct: true });
    } catch (e) {
      console.error('[checkout] direct', e.status, e.message);
      return send(res, 502, { error: 'db_error', message: 'Die Bestellung konnte gerade nicht gespeichert werden. Bitte versuche es gleich noch einmal.' });
    }
  }

  try {
    const [tax19, tax7, product] = await Promise.all([P.taxRate(P.VAT_TICKET), q.hotel ? P.taxRate(P.VAT_HOTEL) : null, P.ticketProduct(q.type)]);

    const address = { line1: clean(b.street, 120), postal_code: clean(b.zip, 12), city: clean(b.city, 60) };
    if (country) address.country = country;
    const customer = await stripe('POST', '/customers', {
      name: company || first + ' ' + last,
      email,
      phone: phone || undefined,
      address: address.line1 ? address : undefined,
      preferred_locales: ['de'],
      metadata: { order, contact: first + ' ' + last, company, vat_id: vatId },
    }, { idempotencyKey: 'cus_' + order });

    const lines = [{
      quantity: q.qty,
      tax_rates: [tax19],
      price_data: { currency: 'eur', unit_amount: q.unit, product },
    }];
    if (q.hotel) lines.push({
      quantity: q.rooms,
      tax_rates: [tax7],
      price_data: { currency: 'eur', unit_amount: P.HOTEL.room, product_data: { name: P.HOTEL.name, description: P.HOTEL.desc } },
    });

    const fields = [{ name: 'Bestellnummer', value: order }];
    if (company) fields.push({ name: 'Ansprechpartner', value: first + ' ' + last });
    if (vatId) fields.push({ name: 'USt-IdNr.', value: vatId });

    const setup = paymentSetup(pay);
    const session = await stripe('POST', '/checkout/sessions', {
      mode: 'payment',
      locale: 'de',
      customer: customer.id,
      client_reference_id: order,
      line_items: lines,
      discounts: promo ? [{ promotion_code: promo.id }] : undefined,
      payment_method_types: setup.payment_method_types,
      payment_method_options: setup.payment_method_options,
      payment_intent_data: {
        description: P.EVENT.name + ' · Bestellung ' + order,
        setup_future_usage: setup.setup_future_usage,
        metadata: meta,
      },
      invoice_creation: {
        enabled: true,
        invoice_data: {
          description: P.EVENT.name + ' · ' + P.EVENT.date + ' · ' + P.EVENT.place,
          custom_fields: fields,
          metadata: { order },
          footer: 'Vielen Dank für deine Bestellung. Deine Tickets erhältst du separat per E-Mail.',
        },
      },
      metadata: meta,
      success_url: site + '/entwurf-upsell?session_id={CHECKOUT_SESSION_ID}',
      cancel_url: site + '/entwurf-checkout?t=' + q.type + '&abgebrochen=1',
    }, { idempotencyKey: 'cs_' + order });

    return send(res, 200, { url: session.url, id: session.id, order });
  } catch (e) {
    console.error('[checkout]', e.status, e.code, e.message);
    return send(res, 502, { error: 'stripe_error', message: 'Die Zahlung konnte gerade nicht gestartet werden. Bitte versuche es gleich noch einmal.' });
  }
};
