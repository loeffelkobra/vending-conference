/*
 * GET /api/order?session_id=cs_...
 * Liefert die Bestelldaten für Upsell- und Danke-Seite. Die Session-ID ist ein nicht erratbarer
 * Zufallswert von Stripe und dient als Zugangsschlüssel (gleiches Prinzip wie bei Stripe selbst).
 */
const { stripe, configured, send } = require('./_lib/stripe');
const { validSid, loadSession, summarize } = require('./_lib/order');
const { markUpsellFromSession } = require('./_lib/upsell');
const { ticketsFor, syncOrder } = require('./_lib/tickets');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed' });
  if (!configured()) return send(res, 503, { error: 'not_configured' });
  const url = new URL(req.url, 'http://x');
  const sid = url.searchParams.get('session_id');
  const up = url.searchParams.get('up');
  if (!validSid(sid)) return send(res, 400, { error: 'invalid_session' });
  try {
    let s = await loadSession(sid);
    if (s.status !== 'complete') return send(res, 404, { error: 'not_completed' });
    /* Rückkehr vom Upsell-Checkout (wenn 1-Klick nicht möglich war) */
    if (validSid(up)) {
      const changed = await markUpsellFromSession(up, sid);
      if (changed) s = await loadSession(sid);
    }
    const o = summarize(s);
    o.tickets = ticketsFor(o).map((t) => ({ idx: t.idx, name: t.name, label: t.label, code: t.code, upsell: t.is_upsell }));
    /* Supabase aktuell halten, falls der Webhook (noch) nicht eingerichtet ist */
    await syncOrder(o, s).catch((e) => console.error('[order] supabase', e.message));
    return send(res, 200, o);
  } catch (e) {
    console.error('[order]', e.status, e.code, e.message);
    return send(res, e.status === 404 ? 404 : 502, { error: e.status === 404 ? 'not_found' : 'stripe_error' });
  }
};
