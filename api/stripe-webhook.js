/*
 * POST /api/stripe-webhook  (in Stripe unter Entwickler > Webhooks eintragen)
 * Ereignisse: checkout.session.completed, checkout.session.async_payment_succeeded,
 *             checkout.session.async_payment_failed, invoice.paid
 *
 * Jede abgeschlossene Bestellung (auch mit offener Überweisung) landet in Supabase (vs27_orders/vs27_tickets)
 * und bekommt Tickets mit QR-Code. Zusätzlich
 * geht die Bestellung als JSON an FULFILLMENT_WEBHOOK_URL (z. B. ein Zapier-Hook, der
 * die Tickets per E-Mail verschickt).
 */
const { stripe, verifyWebhook, rawBody, send, siteUrl } = require('./_lib/stripe');
const { ensureRefCode } = require('./_lib/referral');
const { walletConfigured } = require('./_lib/wallet');
const { loadSession, summarize } = require('./_lib/order');
const { markUpsellFromSession } = require('./_lib/upsell');
const { ticketsFor, syncOrder, ticketCode, guestName } = require('./_lib/tickets');
const { deliver } = require('./_lib/fulfill');
const { markOriginal } = require('./_lib/upsell');

async function fulfillTickets(sid, site) {
  const s = await loadSession(sid);
  const pi = s.payment_intent;
  const o = summarize(s);
  /* Jede abgeschlossene Bestellung bekommt sofort Tickets, auch bei offener Überweisung */
  await syncOrder(o, s).catch((e) => console.error('[webhook] supabase', e.message));
  if (!pi || (pi.metadata && pi.metadata.fulfilled === '1')) return;
  /* Eigener Empfehlungscode für die Mail (25 % für Freunde) */
  const refCode = await ensureRefCode(o, s).catch((e) => { console.error('[webhook] ref', e.message); return ''; });
  const wallet = walletConfigured();
  await deliver({
    kind: 'tickets', livemode: s.livemode, order: o.order, session_id: s.id,
    first: o.first, last: o.last, email: o.email, company: o.company, phone: (s.metadata || {}).phone || '',
    type: o.type, ticket: o.ticketName, qty: o.qty, hotel: o.hotel, rooms: o.rooms,
    attendees: [{ name: o.first + ' ' + o.last, mail: o.email }].concat(o.attendees),
    payment: o.payment, paid: o.paid, total: o.totals.total / 100, currency: 'EUR',
    tickets: ticketsFor(o).map((t) => ({ idx: t.idx, name: t.label, named: !!t.name, code: t.code,
      wallet_url: wallet ? site + '/api/wallet?session_id=' + s.id + '&t=' + t.idx : '' })),
    wallet_url: wallet ? site + '/api/wallet?session_id=' + s.id : '',
    thanks_url: site + '/entwurf-danke?session_id=' + s.id,
    invoice_url: o.invoice && o.invoice.url, ref: (s.metadata || {}).ref || '',
    ref_code: refCode || '', ref_link: refCode ? site + '/?ref=' + refCode : '',
  });
  await stripe('POST', '/payment_intents/' + pi.id, { metadata: { fulfilled: '1' } });
}

async function fulfillUpsell(meta, amount, refId, setFlag) {
  const n = Number(meta.qty) || 0, base = Number(meta.orig_qty) || 0;
  await deliver({
    kind: 'upsell', order: meta.order, parent_session: meta.parent_session,
    type: meta.type, qty: n, total: amount / 100, currency: 'EUR', paid: true, ref: refId,
    tickets: base ? Array.from({ length: n }, (_, i) => ({ idx: base + i + 1, name: guestName(base + i + 1, { first: meta.first, company: meta.company, count: base + n }), named: false, code: ticketCode(meta.order, base + i + 1) })) : undefined,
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
        if (meta.kind === 'tickets') await fulfillTickets(obj.id, siteUrl(req));
        if (meta.kind === 'tickets' && evt.type === 'checkout.session.async_payment_succeeded') {
          await deliver({ kind: 'payment_received', order: meta.order, session_id: obj.id, total: obj.amount_total / 100, currency: 'EUR' });
        }
        if (meta.kind === 'upsell' && obj.payment_status === 'paid') {
          await markUpsellFromSession(obj.id, meta.parent_session);
          const parent = await loadSession(meta.parent_session);
          await syncOrder(summarize(parent), parent).catch((e) => console.error('[webhook] supabase', e.message));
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
        /* Nachkauf bezahlt: 1-Klick (Karte) oder Überweisung (zweite Rechnung) */
        if (meta.kind === 'upsell' && meta.parent_session) {
          let parent = await loadSession(meta.parent_session);
          const pim = (parent.payment_intent && parent.payment_intent.metadata) || {};
          if (pim.upsell_ref === obj.id && pim.upsell_status !== 'paid') {
            await markOriginal(parent, { upsell_status: 'paid', upsell_total: String(obj.amount_paid || pim.upsell_total || 0) });
            parent = await loadSession(meta.parent_session);
          }
          await syncOrder(summarize(parent), parent).catch((e) => console.error('[webhook] supabase', e.message));
        }
        if (meta.kind === 'upsell' && meta.pay === 'transfer') {
          await deliver({ kind: 'payment_received', order: meta.order, part: 'upsell', invoice: obj.id, total: obj.amount_paid / 100, currency: 'EUR' });
        } else if (meta.kind === 'upsell' && !obj.subscription && meta.fulfilled !== '1') {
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
