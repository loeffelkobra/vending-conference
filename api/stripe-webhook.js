/*
 * POST /api/stripe-webhook  (in Stripe unter Entwickler > Webhooks eintragen)
 * Ereignisse: checkout.session.completed, checkout.session.async_payment_succeeded,
 *             checkout.session.async_payment_failed, invoice.paid
 *
 * Hier wird eine bezahlte Bestellung "ausgeliefert". Solange es noch kein eigenes Ticketsystem gibt,
 * wird die Bestellung als JSON an FULFILLMENT_WEBHOOK_URL geschickt (z. B. ein Zapier-Hook, der
 * Tickets per E-Mail verschickt oder eine Tabelle füllt). Später: Supabase + QR-Codes.
 */
const { stripe, verifyWebhook, rawBody, send } = require('./_lib/stripe');
const { loadSession, summarize } = require('./_lib/order');
const { markUpsellFromSession } = require('./_lib/upsell');

async function deliver(payload) {
  console.log('[fulfill]', JSON.stringify({ kind: payload.kind, order: payload.order, qty: payload.qty, total: payload.total }));
  const url = process.env.FULFILLMENT_WEBHOOK_URL;
  if (!url) return;
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  if (!r.ok) throw new Error('fulfillment_webhook ' + r.status);
}

async function fulfillTickets(sid) {
  const s = await loadSession(sid);
  const pi = s.payment_intent;
  if (!pi || (pi.metadata && pi.metadata.fulfilled === '1')) return;
  if (s.payment_status !== 'paid') return;
  const o = summarize(s);
  await deliver({
    kind: 'tickets', livemode: s.livemode, order: o.order, session_id: s.id,
    first: o.first, last: o.last, email: o.email, company: o.company, phone: (s.metadata || {}).phone || '',
    type: o.type, ticket: o.ticketName, qty: o.qty, hotel: o.hotel, rooms: o.rooms,
    attendees: [{ name: o.first + ' ' + o.last, mail: o.email }].concat(o.attendees),
    payment: o.payment, total: o.totals.total / 100, currency: 'EUR',
    invoice_url: o.invoice && o.invoice.url, ref: (s.metadata || {}).ref || '',
  });
  await stripe('POST', '/payment_intents/' + pi.id, { metadata: { fulfilled: '1' } });
}

async function fulfillUpsell(meta, amount, refId, setFlag) {
  await deliver({
    kind: 'upsell', order: meta.order, parent_session: meta.parent_session,
    type: meta.type, qty: Number(meta.qty), total: amount / 100, currency: 'EUR', ref: refId,
  });
  await setFlag();
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  const raw = await rawBody(req);
  if (!verifyWebhook(raw, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET)) {
    return send(res, 400, { error: 'invalid_signature' });
  }
  let evt;
  try { evt = JSON.parse(raw); } catch (e) { return send(res, 400, { error: 'invalid_json' }); }
  const obj = evt.data && evt.data.object;
  const meta = (obj && obj.metadata) || {};
  if (meta.event !== 'vs27') return send(res, 200, { received: true, ignored: true });

  try {
    switch (evt.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        if (meta.kind === 'tickets') await fulfillTickets(obj.id);
        if (meta.kind === 'upsell' && obj.payment_status === 'paid') {
          await markUpsellFromSession(obj.id, meta.parent_session);
          const pi = obj.payment_intent;
          const full = pi ? await stripe('GET', '/payment_intents/' + pi, {}) : null;
          if (full && full.metadata.fulfilled !== '1') {
            await fulfillUpsell(meta, obj.amount_total, obj.id, () => stripe('POST', '/payment_intents/' + pi, { metadata: { fulfilled: '1' } }));
          }
        }
        break;
      case 'checkout.session.async_payment_failed':
        console.warn('[webhook] Überweisung/asynchrone Zahlung fehlgeschlagen', meta.order);
        break;
      case 'invoice.paid':
        /* 1-Klick-Nachkauf (Rechnung direkt belastet) */
        if (meta.kind === 'upsell' && !obj.subscription && meta.fulfilled !== '1') {
          await fulfillUpsell(meta, obj.amount_paid, obj.id, () => stripe('POST', '/invoices/' + obj.id, { metadata: { fulfilled: '1' } }));
        }
        break;
    }
    return send(res, 200, { received: true });
  } catch (e) {
    console.error('[webhook]', evt.type, e.status || '', e.message);
    return send(res, 500, { error: 'processing_failed' }); /* Stripe versucht es später erneut */
  }
};

module.exports.config = { api: { bodyParser: false } };
