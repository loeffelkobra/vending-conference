/*
 * GET  /api/order?session_id=cs_...
 *      Liefert die Bestelldaten für Upsell- und Danke-Seite. Die Session-ID ist ein nicht erratbarer
 *      Zufallswert von Stripe und dient als Zugangsschlüssel (gleiches Prinzip wie bei Stripe selbst).
 * POST /api/order  { session_id, names: [{ idx, name, email? }] }
 *      Namen der Teilnehmer nachtragen (Danke-Seite). Geht an Supabase und an FULFILLMENT_WEBHOOK_URL.
 */
const { configured, send, jsonBody, siteUrl } = require('./_lib/stripe');
const { validSid, loadSession, summarize } = require('./_lib/order');
const { markUpsellFromSession } = require('./_lib/upsell');
const { ticketsCurrent, setNames, syncOrder } = require('./_lib/tickets');
const { sbConfigured } = require('./_lib/supabase');
const { ensureRefCode } = require('./_lib/referral');
const { walletConfigured } = require('./_lib/wallet');
const { deliver } = require('./_lib/fulfill');

const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

async function updateNames(req, res) {
  const b = await jsonBody(req);
  if (!validSid(b.session_id)) return send(res, 400, { error: 'invalid_session' });
  if (!sbConfigured()) return send(res, 503, { error: 'not_configured' });
  const s = await loadSession(b.session_id);
  if (s.status !== 'complete') return send(res, 404, { error: 'not_completed' });
  const o = summarize(s);
  await syncOrder(o, s); /* Tickets müssen in Supabase existieren */
  const changes = (Array.isArray(b.names) ? b.names : []).slice(0, 40).map((n) => {
    const email = n && n.email !== undefined ? clean(n.email, 120).toLowerCase() : undefined;
    return { idx: parseInt(n && n.idx, 10), name: clean(n && n.name, 80), email };
  }).filter((n) => n.idx >= 1 && (n.email === undefined || n.email === '' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(n.email)));
  if (!changes.length) return send(res, 400, { error: 'no_changes', message: 'Bitte mindestens einen Namen eintragen.' });
  const done = await setNames(o, changes);
  const site = siteUrl(req);
  if (done.length) {
    await deliver({
      kind: 'names_updated', livemode: s.livemode, order: o.order, session_id: s.id, email: o.email, first: o.first, last: o.last,
      tickets: done.map((t) => Object.assign(t, { wallet_url: walletConfigured() ? site + '/api/wallet?session_id=' + s.id + '&t=' + t.idx : '' })),
    }).catch((e) => console.error('[order] fulfill', e.message));
  }
  const tickets = await ticketsCurrent(o);
  return send(res, 200, { ok: true, tickets: tickets.map((t) => ({ idx: t.idx, name: t.name, label: t.label, email: t.email, code: t.code, upsell: t.is_upsell })) });
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  if (!configured()) return send(res, 503, { error: 'not_configured' });
  try {
    if (req.method === 'POST') return await updateNames(req, res);
    const url = new URL(req.url, 'http://x');
    const sid = url.searchParams.get('session_id');
    const up = url.searchParams.get('up');
    if (!validSid(sid)) return send(res, 400, { error: 'invalid_session' });
    let s = await loadSession(sid);
    if (s.status !== 'complete') return send(res, 404, { error: 'not_completed' });
    /* Rückkehr vom Upsell-Checkout (wenn 1-Klick nicht möglich war) */
    if (validSid(up)) {
      const changed = await markUpsellFromSession(up, sid);
      if (changed) s = await loadSession(sid);
    }
    const o = summarize(s);
    /* Supabase aktuell halten, falls der Webhook (noch) nicht eingerichtet ist */
    await syncOrder(o, s).catch((e) => console.error('[order] supabase', e.message));
    o.tickets = (await ticketsCurrent(o)).map((t) => ({ idx: t.idx, name: t.name, label: t.label, email: t.email || '', code: t.code, upsell: t.is_upsell }));
    /* Empfehlungscode nur für die Danke-Seite anlegen (Upsell-Seite soll schnell bleiben) */
    const pim = (s.payment_intent && s.payment_intent.metadata) || {};
    o.refCode = pim.ref_code || (url.searchParams.get('ctx') === 'danke'
      ? await ensureRefCode(o, s).catch((e) => { console.error('[order] ref', e.status, e.message); return null; }) : null);
    o.wallet = walletConfigured();
    o.namesEditable = sbConfigured();
    return send(res, 200, o);
  } catch (e) {
    console.error('[order]', e.status, e.code, e.message);
    return send(res, e.status === 404 ? 404 : 502, { error: e.status === 404 ? 'not_found' : 'stripe_error' });
  }
};
