/*
 * POST /api/upsell  { session_id, qty, action: "accept" | "decline" }
 *
 * "accept": belastet das bereits verwendete Zahlungsmittel (Karte, Apple Pay, Google Pay) mit einem Klick
 * erneut. Es entsteht eine eigene Rechnung über die zusätzlichen Tickets, verknüpft mit der Bestellnummer.
 * Geht das nicht (PayPal, Klarna, 3-D-Secure-Abfrage der Bank, Karte abgelehnt), kommt eine kurze
 * Stripe-Bezahlseite nur für den Nachkauf als Rückfall.
 */
const { stripe, configured, jsonBody, send, siteUrl } = require('./_lib/stripe');
const P = require('./_lib/pricing');
const { validSid, loadSession, reusablePm } = require('./_lib/order');
const { markOriginal } = require('./_lib/upsell');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  if (!configured()) return send(res, 503, { error: 'not_configured' });
  const b = await jsonBody(req);
  const sid = b.session_id;
  if (!validSid(sid)) return send(res, 400, { error: 'invalid_session' });
  const site = siteUrl(req);
  const thanks = site + '/entwurf-danke?session_id=' + encodeURIComponent(sid);

  let s;
  try { s = await loadSession(sid); } catch (e) {
    console.error('[upsell] load', e.status, e.message);
    return send(res, 502, { error: 'stripe_error' });
  }
  const m = s.metadata || {};
  const pi = s.payment_intent;
  const pim = (pi && pi.metadata) || {};
  if (s.status !== 'complete' || m.kind !== 'tickets') return send(res, 409, { error: 'not_completed' });
  if (pim.upsell_status === 'paid') return send(res, 200, { status: 'paid', redirect: thanks });

  if (b.action === 'decline') {
    if (!pim.upsell_status) await markOriginal(s, { upsell_status: 'declined' }).catch(() => {});
    return send(res, 200, { status: 'declined', redirect: thanks });
  }
  if (s.payment_status !== 'paid') return send(res, 409, { error: 'not_paid', redirect: thanks });

  const uq = P.upsellQuote(m.type, m.qty, b.qty);
  const order = m.order || s.client_reference_id;
  const desc = P.EVENT.name + ' · ' + uq.ticketName + '-Ticket · Nachkauf −' + Math.round(P.UPSELL_DISCOUNT * 100) + ' %';
  const meta = { order, event: 'vs27', kind: 'upsell', parent_session: sid, type: uq.type, qty: String(uq.n) };
  const key = 'up_' + sid + '_' + uq.n;
  const tax19 = await P.taxRate(P.VAT_TICKET);

  /* ---------- 1-Klick: gespeichertes Zahlungsmittel erneut belasten ---------- */
  const pm = reusablePm(s);
  if (pm) {
    let inv;
    try {
      inv = await stripe('POST', '/invoices', {
        customer: s.customer,
        currency: 'eur',
        collection_method: 'charge_automatically',
        auto_advance: false,
        pending_invoice_items_behavior: 'exclude',
        default_payment_method: pm.id,
        description: P.EVENT.name + ' · Zusätzliche Tickets zu Bestellung ' + order,
        custom_fields: [{ name: 'Bestellnummer', value: order }],
        metadata: meta,
      }, { idempotencyKey: key + '_inv' });
      await stripe('POST', '/invoiceitems', {
        customer: s.customer,
        invoice: inv.id,
        currency: 'eur',
        unit_amount: uq.unit,
        quantity: uq.n,
        description: desc,
        tax_rates: [tax19],
        metadata: meta,
      }, { idempotencyKey: key + '_item' });
      await stripe('POST', '/invoices/' + inv.id + '/finalize', { auto_advance: false }, { idempotencyKey: key + '_fin' });
      const paid = await stripe('POST', '/invoices/' + inv.id + '/pay', {
        payment_method: pm.id,
        off_session: true,
        expand: ['payment_intent'],
      }, { idempotencyKey: key + '_pay' });
      const piStatus = paid.payment_intent && paid.payment_intent.status;
      if (paid.status === 'paid' || piStatus === 'processing') {
        await markOriginal(s, {
          upsell_status: 'paid', upsell_qty: String(uq.n), upsell_total: String(paid.amount_due || uq.total), upsell_ref: inv.id,
        }).catch((e) => console.error('[upsell] mark', e.message));
        return send(res, 200, { status: 'paid', qty: uq.n, total: paid.amount_due || uq.total, redirect: thanks });
      }
      throw new Error('invoice_not_paid:' + paid.status);
    } catch (e) {
      console.warn('[upsell] 1-Klick nicht möglich, Rückfall auf Checkout:', e.code || '', e.decline_code || '', e.message);
      if (inv) await stripe('POST', '/invoices/' + inv.id + '/void', {}).catch(() => {});
    }
  }

  /* ---------- Rückfall: kurze Bezahlseite nur für den Nachkauf ---------- */
  try {
    const types = (s.payment_method_types || ['card']).filter((t) => t !== 'customer_balance');
    const cs = await stripe('POST', '/checkout/sessions', {
      mode: 'payment',
      locale: 'de',
      customer: s.customer || undefined,
      customer_email: s.customer ? undefined : m.email,
      payment_method_types: types.length ? types : ['card'],
      line_items: [{
        quantity: uq.n,
        tax_rates: [tax19],
        price_data: { currency: 'eur', unit_amount: uq.unit, product_data: { name: desc, description: 'Zusätzliche Tickets zu Bestellung ' + order } },
      }],
      invoice_creation: { enabled: true, invoice_data: { custom_fields: [{ name: 'Bestellnummer', value: order }], metadata: { order, parent_session: sid } } },
      payment_intent_data: { description: desc + ' · ' + order, metadata: meta },
      metadata: meta,
      success_url: thanks + '&up={CHECKOUT_SESSION_ID}',
      cancel_url: site + '/entwurf-upsell?session_id=' + encodeURIComponent(sid),
    }, { idempotencyKey: 'upcs_' + sid + '_' + uq.n });
    return send(res, 200, { status: 'redirect', url: cs.url });
  } catch (e) {
    console.error('[upsell] fallback', e.status, e.code, e.message);
    return send(res, 502, { error: 'stripe_error', message: 'Das hat gerade nicht geklappt. Deine ursprüngliche Bestellung ist davon nicht betroffen.' });
  }
};
