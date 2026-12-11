/*
 * POST /api/upsell  { session_id, qty, action: "accept" | "decline" }
 *
 * "accept": belastet das bereits verwendete Zahlungsmittel (Karte, Apple Pay, Google Pay) mit einem Klick
 * erneut. Es entsteht eine eigene Rechnung über die zusätzlichen Tickets, verknüpft mit der Bestellnummer.
 * Geht das nicht (PayPal, Klarna, 3-D-Secure-Abfrage der Bank, Karte abgelehnt), kommt eine kurze
 * Stripe-Bezahlseite nur für den Nachkauf als Rückfall.
 *
 * Überweisung: Die Zusatztickets kommen als zweite offene Rechnung auf dasselbe Kundenkonto (gleiche
 * virtuelle IBAN). Der Kunde überweist alles in einem Betrag, Stripe ordnet das Geld beiden Posten zu.
 * Die Tickets gibt es sofort, wie bei jeder Bestellung mit offener Überweisung.
 */
const { stripe, configured, jsonBody, send, siteUrl } = require('./_lib/stripe');
const P = require('./_lib/pricing');
const { validSid, loadSession, reusablePm, isTransfer, summarize } = require('./_lib/order');
const { ticketCode, syncOrder, guestName } = require('./_lib/tickets');
const { deliver } = require('./_lib/fulfill');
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
  if (pim.upsell_status === 'paid' || pim.upsell_status === 'pending') return send(res, 200, { status: pim.upsell_status, redirect: thanks });

  if (b.action === 'decline') {
    if (!pim.upsell_status) await markOriginal(s, { upsell_status: 'declined' }).catch(() => {});
    return send(res, 200, { status: 'declined', redirect: thanks });
  }
  const transfer = isTransfer(s);
  if (s.payment_status !== 'paid' && !transfer) return send(res, 409, { error: 'not_paid', redirect: thanks });

  const uq = P.upsellQuote(m.type, m.qty, b.qty);
  const order = m.order || s.client_reference_id;
  const desc = P.EVENT.name + ' · ' + uq.ticketName + '-Ticket · Nachkauf −' + Math.round(P.UPSELL_DISCOUNT * 100) + ' %';
  const meta = { order, event: 'vs27', kind: 'upsell', parent_session: sid, type: uq.type, qty: String(uq.n), orig_qty: String(m.qty || 1), first: m.first || '' };
  if (m.company) meta.company = m.company;
  const key = 'up_' + sid + '_' + uq.n;
  const tax19 = await P.taxRate(P.VAT_TICKET);

  /* ---------- Überweisung: zweite offene Rechnung, gleiche IBAN ---------- */
  if (transfer) {
    try {
      const tmeta = Object.assign({}, meta, { pay: 'transfer' });
      const inv = await stripe('POST', '/invoices', {
        customer: s.customer,
        currency: 'eur',
        collection_method: 'send_invoice',
        days_until_due: 14,
        auto_advance: false,
        pending_invoice_items_behavior: 'exclude',
        payment_settings: {
          payment_method_types: ['customer_balance'],
          payment_method_options: { customer_balance: { funding_type: 'bank_transfer', bank_transfer: { type: 'eu_bank_transfer', eu_bank_transfer: { country: 'DE' } } } },
        },
        description: P.EVENT.name + ' · Zusätzliche Tickets zu Bestellung ' + order,
        custom_fields: [{ name: 'Bestellnummer', value: order }],
        metadata: tmeta,
      }, { idempotencyKey: key + '_tinv' });
      await stripe('POST', '/invoiceitems', {
        customer: s.customer, invoice: inv.id, currency: 'eur', unit_amount: uq.unit, quantity: uq.n,
        description: desc, tax_rates: [tax19], metadata: tmeta,
      }, { idempotencyKey: key + '_titem' });
      const fin = await stripe('POST', '/invoices/' + inv.id + '/finalize', { auto_advance: false }, { idempotencyKey: key + '_tfin' });
      const total = fin.amount_due || uq.total;
      await markOriginal(s, {
        upsell_status: fin.status === 'paid' ? 'paid' : 'pending', upsell_qty: String(uq.n), upsell_total: String(total),
        upsell_ref: inv.id, upsell_number: fin.number || '', upsell_url: fin.hosted_invoice_url || '',
      });
      /* Tickets sofort ausliefern und in Supabase eintragen */
      const fresh = await loadSession(sid);
      const o = summarize(fresh);
      await syncOrder(o, fresh).catch((e) => console.error('[upsell] supabase', e.message));
      const origQty = Number(m.qty || 1);
      await deliver({
        kind: 'upsell', order, parent_session: sid, type: uq.type, qty: uq.n, total: total / 100, currency: 'EUR', paid: false, payment: 'Überweisung',
        transfer: o.transfer, tickets: Array.from({ length: uq.n }, (_, i) => ({ idx: origQty + i + 1, name: guestName(origQty + i + 1, { first: m.first, company: m.company, count: origQty + uq.n }), named: false, code: ticketCode(order, origQty + i + 1) })),
        invoice_url: fin.hosted_invoice_url || '', ref: inv.id,
      }).then(() => stripe('POST', '/invoices/' + inv.id, { metadata: { fulfilled: '1' } })).catch((e) => console.error('[upsell] fulfill', e.message));
      return send(res, 200, { status: 'pending', qty: uq.n, total, redirect: thanks });
    } catch (e) {
      console.error('[upsell] transfer', e.status, e.code, e.message);
      return send(res, 502, { error: 'stripe_error', message: 'Das hat gerade nicht geklappt. Deine ursprüngliche Bestellung ist davon nicht betroffen.' });
    }
  }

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
