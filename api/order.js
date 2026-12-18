/*
 * GET  /api/order?session_id=cs_...   Stripe-Bestellung (Karte, PayPal, Klarna, Apple/Google Pay)
 * GET  /api/order?o=<token>           Bestellung ohne Stripe (Überweisung, 0 €)
 *      Liefert die Bestelldaten für Upsell- und Danke-Seite. Session-ID bzw. Token sind nicht erratbare
 *      Zufallswerte und dienen als Zugangsschlüssel.
 * POST /api/order  { session_id | o, names: [{ idx, name, email? }] }
 *      Namen der Teilnehmer nachtragen (Danke-Seite). Geht an Supabase und an FULFILLMENT_WEBHOOK_URL.
 */
const { configured, send, jsonBody, siteUrl } = require('./_lib/stripe');
const { validSid, loadSession, summarize } = require('./_lib/order');
const { markUpsellFromSession } = require('./_lib/upsell');
const { ticketsCurrent, setNames, syncOrder, orderFlags } = require('./_lib/tickets');
const { sbConfigured } = require('./_lib/supabase');
const { ensureRefCode } = require('./_lib/referral');
const { walletConfigured } = require('./_lib/wallet');
const { deliver } = require('./_lib/fulfill');
const { directRefCode, sendTickets } = require('./_lib/delivery');
const D = require('./_lib/direct');

const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/* Bestellung über einen der beiden Schlüssel laden. Ergebnis: { o, s?, row?, key } oder null */
async function load(sid, token) {
  if (D.validToken(token)) {
    const row = await D.byToken(token);
    if (!row || row.deleted_at) return null;
    const o = D.summarizeRow(row, await D.ticketRows(row.order_no));
    return { o, row, key: 'o=' + token };
  }
  if (!validSid(sid)) return null;
  const s = await loadSession(sid);
  if (s.status !== 'complete') return { notCompleted: true };
  return { o: summarize(s), s, key: 'session_id=' + s.id };
}

const ticketView = (t) => ({ idx: t.idx, name: t.name, label: t.label, email: t.email || '', code: t.code, upsell: t.is_upsell, cancelled: !!t.cancelled });

async function updateNames(req, res) {
  const b = await jsonBody(req);
  if (!validSid(b.session_id) && !D.validToken(b.o)) return send(res, 400, { error: 'invalid_session' });
  if (!sbConfigured()) return send(res, 503, { error: 'not_configured' });
  const L = await load(b.session_id, b.o);
  if (!L) return send(res, 404, { error: 'not_found' });
  if (L.notCompleted) return send(res, 404, { error: 'not_completed' });
  const o = L.o;
  if (L.s) await syncOrder(o, L.s); /* Tickets müssen in Supabase existieren */
  const flags = L.row ? { cancelled: o.cancelled } : await orderFlags(o.order);
  if (flags.cancelled) return send(res, 409, { error: 'cancelled', message: 'Diese Bestellung wurde storniert.' });
  const changes = (Array.isArray(b.names) ? b.names : []).slice(0, 40).map((n) => {
    const email = n && n.email !== undefined ? clean(n.email, 120).toLowerCase() : undefined;
    return { idx: parseInt(n && n.idx, 10), name: clean(n && n.name, 80), email };
  }).filter((n) => n.idx >= 1 && (n.email === undefined || n.email === '' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(n.email)));
  if (!changes.length) return send(res, 400, { error: 'no_changes', message: 'Bitte mindestens einen Namen eintragen.' });
  const done = await setNames(o, changes);
  const site = siteUrl(req);
  if (done.length) {
    await deliver({
      kind: 'names_updated', livemode: L.s ? L.s.livemode : !!L.row.livemode, order: o.order, session_id: L.s ? L.s.id : '', email: o.email, first: o.first, last: o.last,
      tickets: done.map((t) => Object.assign(t, { wallet_url: walletConfigured() ? site + '/api/wallet?' + L.key + '&t=' + t.idx : '' })),
    }).catch((e) => console.error('[order] fulfill', e.message));
  }
  const tickets = await ticketsCurrent(o);
  return send(res, 200, { ok: true, tickets: tickets.map(ticketView) });
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  try {
    if (req.method === 'POST') {
      if (!configured() && !sbConfigured()) return send(res, 503, { error: 'not_configured' });
      return await updateNames(req, res);
    }
    const url = new URL(req.url, 'http://x');
    const sid = url.searchParams.get('session_id');
    const token = url.searchParams.get('o');
    const up = url.searchParams.get('up');
    const danke = url.searchParams.get('ctx') === 'danke';

    /* ---------- Überweisung / 0 € (Supabase) ---------- */
    if (D.validToken(token)) {
      if (!sbConfigured()) return send(res, 503, { error: 'not_configured' });
      const row = await D.byToken(token);
      if (!row || row.deleted_at) return send(res, 404, { error: 'not_found' });
      const o = D.summarizeRow(row, await D.ticketRows(row.order_no));
      o.tickets = (await ticketsCurrent(o)).map(ticketView);
      o.refCode = row.ref_code || (danke && !o.cancelled && configured() ? await directRefCode(row, o) : null);
      o.wallet = walletConfigured();
      o.namesEditable = !o.cancelled;
      o.access = 'o=' + token;
      delete o.token;
      return send(res, 200, o);
    }

    /* ---------- Stripe ---------- */
    if (!configured()) return send(res, 503, { error: 'not_configured' });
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
    const [, flags] = await Promise.all([
      syncOrder(o, s).catch((e) => console.error('[order] supabase', e.message)),
      orderFlags(o.order),
    ]);
    o.cancelled = !!flags.cancelled;
    /* Sicherheitsnetz: Ticket-Mail noch nicht raus (z. B. Stripe-Webhook gescheitert)? Dann jetzt senden.
       Doppelt geht nicht: Supabase-Sperre in sendTickets. */
    const pim0 = (s.payment_intent && s.payment_intent.metadata) || {};
    if (pim0.fulfilled !== '1' && !o.cancelled && sbConfigured()) {
      const r = await sendTickets(s.id, siteUrl(req)).catch((e) => { console.error('[order] tickets fallback', o.order, e.message); return null; });
      if (r && r.sent) { console.warn('[order] Ticket-Mail über Danke-/Upsell-Seite nachgeholt (Webhook kam nicht an):', o.order); s = await loadSession(sid); }
    }
    if (flags.paidManually && !o.paid) { o.paid = true; o.mainPaid = true; o.transfer = null; }
    o.tickets = (await ticketsCurrent(o)).map(ticketView);
    /* Empfehlungscode nur für die Danke-Seite anlegen (Upsell-Seite soll schnell bleiben) */
    const pim = (s.payment_intent && s.payment_intent.metadata) || {};
    o.refCode = pim.ref_code || (danke && !o.cancelled
      ? await ensureRefCode(o, s).catch((e) => { console.error('[order] ref', e.status, e.message); return null; }) : null);
    o.wallet = walletConfigured();
    o.namesEditable = sbConfigured() && !o.cancelled;
    o.access = 'session_id=' + s.id;
    return send(res, 200, o);
  } catch (e) {
    console.error('[order]', e.status, e.code, e.message);
    return send(res, e.status === 404 ? 404 : 502, { error: e.status === 404 ? 'not_found' : 'stripe_error' });
  }
};
