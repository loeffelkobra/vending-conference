/*
 * /api/admin  (geschützt mit ADMIN_PASSWORD, Header "x-admin-key")
 *   GET  ?view=dashboard[&mode=live|test]  Kennzahlen + Bestellungen
 *   GET  ?view=ticket&code=VS27-...        Ticket prüfen (für den Einlass)
 *   POST { action: "mark_paid", order_no, paid }   Zahlung bestätigen (Überweisung: "Prüfen" -> "bezahlt", erstellt die Stripe-Rechnung) bzw. zurück auf "Prüfen"
 *   POST { action: "cancel_order", order_no, cancel }  Bestellung stornieren / Storno aufheben (alle Tickets ungültig)
 *   POST { action: "delete_order", order_no }        Bestellung löschen (ausgeblendet, Tickets ungültig)
 *   POST { action: "cancel_ticket", code, cancel }   Einzelnes Ticket stornieren / wieder gültig machen
 *   POST { action: "delete_promo", id }              Rabattcode endgültig löschen
 *   POST { action: "check_in", code }              Ticket einchecken
 *   GET  ?view=promos                               Rabattcodes (aus Stripe)
 *   POST { action: "create_promo", code, kind: "percent"|"amount", value, scope: "all"|"basic"|"vip", max?, expires? }
 *   POST { action: "toggle_promo", id, active }      Rabattcode aktivieren / deaktivieren
 *   GET  ?view=health                               Systemcheck: Variablen, Stripe-Webhook, Zustellung an Zapier
 *   POST { action: "zapier_test" }                  Testdaten an FULFILLMENT_WEBHOOK_URL senden
 *   POST { action: "resend", order_no }             Ticket-Payload einer Bestellung erneut an Zapier senden
 *   POST { action: "import_check", rows }           Import-Vorschau (Ablefy-CSV, im Browser gelesen)
 *   POST { action: "import", rows, live, send }      Käufer importieren, Tickets mit QR-Code anlegen, optional Mails über Zapier
 */
const crypto = require('crypto');
const { stripe, configured, send, jsonBody, isLive, siteUrl } = require('./_lib/stripe');
const P = require('./_lib/pricing');
const R = require('./_lib/promo');
const { loadSession, summarize } = require('./_lib/order');
const { sb, sbConfigured } = require('./_lib/supabase');
const { validCode, syncOrder, guestName } = require('./_lib/tickets');
const REF = require('./_lib/referral');
const { walletConfigured } = require('./_lib/wallet');
const { deliver } = require('./_lib/fulfill');
const { sendTickets, sendDirect } = require('./_lib/delivery');
const IMP = require('./_lib/import');
const D = require('./_lib/direct');
const { paidInvoice } = require('./_lib/invoice');
const enc = encodeURIComponent;
const nowIso = () => new Date().toISOString();

const WEBHOOK_EVENTS = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'invoice.paid'];

/* Systemcheck: zeigt ohne Schlüssel-Werte, ob Webhook und Zapier-Zustellung eingerichtet sind */
async function health(req) {
  const e = process.env, site = siteUrl(req);
  let host = ''; try { host = new URL(site).host; } catch (x) { /* egal */ }
  let fhost = ''; try { fhost = e.FULFILLMENT_WEBHOOK_URL ? new URL(e.FULFILLMENT_WEBHOOK_URL).host : ''; } catch (x) { fhost = 'ungültige URL'; }
  const out = {
    env: e.VERCEL_ENV || '', site, host,
    stripe: { key: configured(), live: isLive() },
    webhookSecret: !!e.STRIPE_WEBHOOK_SECRET,
    fulfillment: { set: !!e.FULFILLMENT_WEBHOOK_URL, host: fhost },
    supabase: sbConfigured(), bank: !!D.bank(), wallet: walletConfigured(), ticketSecret: !!e.TICKET_SECRET, siteUrl: e.SITE_URL || '',
    endpoints: [], events: [], errors: [],
  };
  if (!configured()) return out;
  const [eps, evs] = await Promise.all([
    stripe('GET', '/webhook_endpoints', { limit: 30 }).catch((x) => { out.errors.push('webhook_endpoints: ' + x.message); return { data: [] }; }),
    stripe('GET', '/events', { type: 'checkout.session.completed', limit: 15 }).catch((x) => { out.errors.push('events: ' + x.message); return { data: [] }; }),
  ]);
  out.endpoints = eps.data.map((w) => {
    let u; try { u = new URL(w.url); } catch (x) { u = null; }
    const ev = w.enabled_events || [];
    return {
      url: u ? u.origin + u.pathname + (u.searchParams.has('x-vercel-protection-bypass') ? '?x-vercel-protection-bypass=…' : '') : w.url,
      status: w.status, livemode: w.livemode,
      thisHost: !!u && u.host === host, pathOk: !!u && u.pathname.replace(/\/$/, '') === '/api/stripe-webhook',
      bypass: !!u && u.searchParams.has('x-vercel-protection-bypass'),
      missingEvents: ev.includes('*') ? [] : WEBHOOK_EVENTS.filter((x) => !ev.includes(x)),
    };
  });
  const mine = evs.data.filter((x) => ((x.data.object || {}).metadata || {}).event === 'vs27' && (x.data.object.metadata || {}).kind === 'tickets').slice(0, 8);
  out.events = await Promise.all(mine.map(async (x) => {
    const cs = x.data.object;
    const pi = typeof cs.payment_intent === 'string' ? await stripe('GET', '/payment_intents/' + cs.payment_intent, {}).catch(() => null) : null;
    return { order: cs.metadata.order || '', session_id: cs.id, created: x.created, pending: x.pending_webhooks, fulfilled: !!(pi && pi.metadata && pi.metadata.fulfilled === '1'), email: (cs.customer_details || {}).email || '' };
  }));
  return out;
}

/* Rangliste der Empfehlungen: Tickets aus Bestellungen, die mit einem Empfehlungscode gekauft wurden */
function referrals(orders, isPaid) {
  const by = {};
  orders.filter((o) => o.ref).forEach((o) => {
    const k = String(o.ref).toUpperCase(), r = by[k] = by[k] || { code: k, orders: 0, tickets: 0, ticketsPaid: 0 };
    const n = (o.qty || 0) + (o.upsell_qty || 0);
    r.orders++; r.tickets += n; if (isPaid(o)) r.ticketsPaid += n;
  });
  const owner = {};
  orders.slice().sort((a, b) => (a.created_at < b.created_at ? -1 : 1)).forEach((o) => {
    REF.candidates(o.first_name, o.order_no).forEach((c, i) => { if (by[c] && (!owner[c] || owner[c].i > i)) owner[c] = { i, o }; });
  });
  return Object.values(by).map((r) => {
    const w = owner[r.code] && owner[r.code].o;
    return Object.assign(r, { name: w ? [w.first_name, w.last_name].filter(Boolean).join(' ') : '', company: w ? w.company || '' : '', email: w ? w.email || '' : '', order_no: w ? w.order_no : '' });
  }).sort((a, b) => b.ticketsPaid - a.ticketsPaid || b.tickets - a.tickets).slice(0, 50);
}

function authorized(req) {
  const pw = process.env.ADMIN_PASSWORD || '';
  const given = String(req.headers['x-admin-key'] || '');
  if (!pw || !given) return false;
  const a = crypto.createHash('sha256').update(pw).digest(), b = crypto.createHash('sha256').update(given).digest();
  return crypto.timingSafeEqual(a, b);
}
const isPaid = (o) => o.payment_status === 'paid' || o.paid_manually;
const isCancelled = (o) => o.status === 'cancelled' || !!o.deleted_at;
/* Status für die Übersicht: storniert | bezahlt | prüfen (Überweisung) | offen */
const stateOf = (o) => isCancelled(o) ? 'cancelled' : isPaid(o) ? 'paid' : o.payment_status === 'pending' ? 'check' : 'open';

async function dashboard(mode) {
  const live = mode ? mode === 'live' : isLive();
  const all = await sb('GET', 'vs27_orders?select=*&livemode=eq.' + live + '&deleted_at=is.null&order=created_at.desc&limit=5000');
  const allNos = new Set(all.map((o) => o.order_no));
  const allTickets = (await sb('GET', 'vs27_tickets?select=code,order_no,idx,name,checked_in_at,cancelled_at,ticket_type,is_upsell&limit=20000')).filter((t) => allNos.has(t.order_no));
  const byOrder = {};
  allTickets.forEach((t) => { (byOrder[t.order_no] = byOrder[t.order_no] || []).push(t); });
  /* Kennzahlen nur aus gültigen Bestellungen und Tickets (ohne Storno) */
  const orders = all.filter((o) => !isCancelled(o));
  const nos = new Set(orders.map((o) => o.order_no));
  const tickets = allTickets.filter((t) => nos.has(t.order_no) && !t.cancelled_at);
  const paidSet = new Set(orders.filter(isPaid).map((o) => o.order_no));
  const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
  const gross = (o) => (o.amount_total || 0) + (o.upsell_total || 0);
  return {
    live,
    stats: {
      orders: orders.length,
      ordersPaid: paidSet.size,
      ordersCheck: orders.filter((o) => stateOf(o) === 'check').length,
      ordersCancelled: all.length - orders.length,
      tickets: tickets.length,
      ticketsPaid: tickets.filter((t) => paidSet.has(t.order_no)).length,
      ticketsNamed: tickets.filter((t) => t.name).length,
      basic: tickets.filter((t) => t.ticket_type !== 'vip').length,
      vip: tickets.filter((t) => t.ticket_type === 'vip').length,
      hotelRooms: sum(orders, (o) => o.hotel_rooms || 0),
      checkedIn: tickets.filter((t) => t.checked_in_at).length,
      revenuePaid: sum(orders.filter(isPaid), gross),
      revenueOpen: sum(orders.filter((o) => !isPaid(o)), gross),
      discountNet: sum(orders, (o) => o.discount_total || 0),
      promoOrders: orders.filter((o) => o.promo_code).length,
      refOrders: orders.filter((o) => o.ref).length,
    },
    referrals: referrals(orders, isPaid),
    orders: all.map((o) => ({
      order_no: o.order_no, created_at: o.created_at, name: [o.first_name, o.last_name].filter(Boolean).join(' '), company: o.company, email: o.email, phone: o.phone,
      type: o.ticket_type, tickets: (byOrder[o.order_no] || []).length, hotel_rooms: o.hotel_rooms, pay_method: o.pay_method,
      paid: isPaid(o), paid_manually: o.paid_manually, total: gross(o), state: stateOf(o), cancelled: isCancelled(o),
      direct: o.source === D.SOURCE, transfer: o.pay_method === 'Überweisung', invoice_url: o.invoice_url || '',
      thanks: o.access_token ? '/entwurf-danke?o=' + o.access_token : o.session_id ? '/entwurf-danke?session_id=' + o.session_id : '',
      source: o.source || '', promo: o.promo_code || '', upsell_qty: o.upsell_qty || 0, upsell_open: o.upsell_status === 'pending',
      attendees: (byOrder[o.order_no] || []).sort((a, b) => a.code < b.code ? -1 : 1).map((t, i, arr) => ({ code: t.code, name: t.name || guestName(t.idx || i + 1, { first: o.first_name, company: o.company, count: arr.length }), named: !!t.name, checked_in: !!t.checked_in_at, cancelled: !!t.cancelled_at })),
    })),
  };
}

/* Bestellung fehlt in Supabase (z. B. Webhook noch nicht eingerichtet)? Dann direkt aus Stripe holen. */
async function syncFromStripe(orderNo) {
  if (!configured()) return false;
  const r = await stripe('GET', '/payment_intents/search', { query: "metadata['order']:'" + orderNo + "'", limit: 10 });
  const pi = (r.data || []).find((x) => x.metadata && x.metadata.kind === 'tickets' && x.metadata.event === 'vs27');
  if (!pi) return false;
  const cs = await stripe('GET', '/checkout/sessions', { payment_intent: pi.id, limit: 1 });
  const sid = cs.data && cs.data[0] && cs.data[0].id;
  if (!sid) return false;
  const s = await loadSession(sid);
  if (s.status !== 'complete') return false;
  return syncOrder(summarize(s), s);
}

async function ticketInfo(raw) {
  const code = String(raw || '').trim().toUpperCase();
  if (!validCode(code)) return { valid: false, code, reason: 'Kein gültiges Vending-Summit-Ticket (Code unbekannt oder verändert).' };
  const get = () => sb('GET', 'vs27_tickets?select=*&code=eq.' + encodeURIComponent(code));
  let t = (await get())[0];
  if (!t) {
    await syncFromStripe(code.slice(0, 11)).catch((e) => console.error('[admin] sync', e.message));
    t = (await get())[0];
  }
  if (!t) return { valid: false, code, reason: 'Der Code ist echt, aber die Bestellung ist nicht im System. Bitte Bestellnummer ' + code.slice(0, 11) + ' prüfen.' };
  const o = (await sb('GET', 'vs27_orders?select=*&order_no=eq.' + encodeURIComponent(t.order_no)))[0] || {};
  const all = (await sb('GET', 'vs27_tickets?select=code,idx,name,checked_in_at,cancelled_at,is_upsell&order_no=eq.' + encodeURIComponent(t.order_no) + '&order=idx.asc'));
  const p = { first: o.first_name, company: o.company, count: all.length };
  return {
    valid: true, code, idx: t.idx, name: t.name || guestName(t.idx, p), named: !!t.name, email: t.email, type: t.ticket_type, is_upsell: t.is_upsell, is_buyer: t.idx === 1,
    checked_in_at: t.checked_in_at,
    cancelled: !!t.cancelled_at || isCancelled(o), order_cancelled: isCancelled(o),
    order: {
      order_no: t.order_no, buyer: [o.first_name, o.last_name].filter(Boolean).join(' '), company: o.company, email: o.email, phone: o.phone,
      paid: isPaid(o), paid_manually: !!o.paid_manually, pay_method: o.pay_method, state: stateOf(o), total: (o.amount_total || 0) + (o.upsell_total || 0),
      upsell_open: o.upsell_status === 'pending', hotel_rooms: o.hotel_rooms || 0, created_at: o.created_at, promo_code: o.promo_code, livemode: o.livemode,
    },
    tickets: all.map((x) => ({ code: x.code, idx: x.idx, name: x.name || guestName(x.idx, p), named: !!x.name, checked_in: !!x.checked_in_at, is_upsell: x.is_upsell, cancelled: !!x.cancelled_at || isCancelled(o) })),
  };
}

/* Nur selbst angelegte Codes; automatische Empfehlungscodes stehen in der Rangliste */
async function listPromos() {
  const out = [];
  let after, more = true, pages = 0;
  while (more && pages < 10 && out.length < 200) {
    const r = await stripe('GET', '/promotion_codes', { limit: 100, starting_after: after, expand: ['data.coupon'] });
    const d = r.data || [];
    d.forEach((pc) => { if (pc.coupon && pc.coupon.metadata && pc.coupon.metadata.vs27 === '1' && !REF.isRefPromo(pc) && !(pc.metadata && pc.metadata.vs27_deleted === '1')) out.push(R.view(pc)); });
    more = !!r.has_more && d.length > 0; after = d.length ? d[d.length - 1].id : undefined; pages++;
  }
  return out;
}

async function createPromo(b) {
  const code = R.norm(b.code);
  if (!R.CODE_RE.test(code)) return { status: 400, body: { error: 'bad_code', message: 'Code: 2–30 Zeichen, nur A–Z, 0–9, - und _.' } };
  const kind = b.kind === 'amount' ? 'amount' : 'percent';
  const value = Number(String(b.value).replace(',', '.'));
  if (!(value > 0) || (kind === 'percent' && value > 100) || (kind === 'amount' && value > 5000)) return { status: 400, body: { error: 'bad_value', message: kind === 'percent' ? 'Prozent: 1 bis 100.' : 'Betrag: 1 bis 5.000 €.' } };
  const scope = ['basic', 'vip'].includes(b.scope) ? b.scope : 'all';
  const max = parseInt(b.max, 10) > 0 ? parseInt(b.max, 10) : undefined;
  let expires;
  if (b.expires && /^\d{4}-\d{2}-\d{2}$/.test(b.expires)) {
    expires = Math.floor(new Date(b.expires + 'T23:59:59+01:00').getTime() / 1000);
    if (expires <= Date.now() / 1000) return { status: 400, body: { error: 'bad_date', message: 'Das Ablaufdatum liegt in der Vergangenheit.' } };
  }
  const exists = await stripe('GET', '/promotion_codes', { code, active: true, limit: 1 });
  if (exists.data && exists.data.length) return { status: 409, body: { error: 'exists', message: 'Diesen Code gibt es schon.' } };
  const products = scope === 'all' ? [await P.ticketProduct('basic'), await P.ticketProduct('vip')] : [await P.ticketProduct(scope)];
  const coupon = await stripe('POST', '/coupons', Object.assign(
    kind === 'percent' ? { percent_off: value } : { amount_off: Math.round(value * 100), currency: 'eur' },
    { duration: 'once', name: (code + ' · Vending Summit').slice(0, 40), applies_to: { products }, metadata: { vs27: '1', vs_scope: scope } }));
  const pc = await stripe('POST', '/promotion_codes', { coupon: coupon.id, code, max_redemptions: max, expires_at: expires, metadata: { vs27: '1' }, expand: ['coupon'] });
  return { status: 200, body: { ok: true, promo: R.view(pc) } };
}

module.exports = async function handler(req, res) {
  if (!process.env.ADMIN_PASSWORD) return send(res, 503, { error: 'not_configured' });
  if (!authorized(req)) return send(res, 401, { error: 'unauthorized' });
  const url = new URL(req.url, 'http://x');
  const view = url.searchParams.get('view');
  const b = req.method === 'POST' ? await jsonBody(req) : {};
  if (req.method === 'GET' && view === 'health') {
    try { return send(res, 200, await health(req)); } catch (x) { return send(res, 502, { error: 'health_error', message: String(x.message || '').slice(0, 240) }); }
  }
  const promoCall = view === 'promos' || b.action === 'create_promo' || b.action === 'toggle_promo' || b.action === 'delete_promo' || b.action === 'zapier_test';
  if (promoCall && !configured()) return send(res, 503, { error: 'not_configured', what: 'stripe' });
  if (!promoCall && !sbConfigured()) {
    const missing = ['SUPABASE_URL'].filter((k) => !process.env[k]);
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.SUPABASE_SECRET_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY');
    return send(res, 503, { error: 'not_configured', what: 'supabase', missing, env: process.env.VERCEL_ENV || '' });
  }
  try {
    if (req.method === 'GET' && view === 'promos') return send(res, 200, { live: isLive(), promos: await listPromos() });
    if (req.method === 'GET' && view === 'ticket') return send(res, 200, await ticketInfo(url.searchParams.get('code')));
    if (req.method === 'GET') return send(res, 200, await dashboard(url.searchParams.get('mode')));
    if (req.method === 'POST') {
      if (b.action === 'create_promo') { const r = await createPromo(b); return send(res, r.status, r.body); }
      if (b.action === 'toggle_promo' && /^promo_[A-Za-z0-9]+$/.test(b.id || '')) {
        const pc = await stripe('POST', '/promotion_codes/' + b.id, { active: !!b.active, expand: ['coupon'] });
        return send(res, 200, { ok: true, promo: R.view(pc) });
      }
      if (b.action === 'delete_promo' && /^promo_[A-Za-z0-9]+$/.test(b.id || '')) {
        const pc = await stripe('GET', '/promotion_codes/' + b.id, { expand: ['coupon'] });
        if (!pc.coupon || !pc.coupon.metadata || pc.coupon.metadata.vs27 !== '1' || REF.isRefPromo(pc)) return send(res, 400, { error: 'not_allowed', message: 'Dieser Code kann hier nicht gelöscht werden.' });
        /* Stripe kann Promotion-Codes nicht löschen: deaktivieren, als gelöscht markieren und den Coupon löschen */
        await stripe('POST', '/promotion_codes/' + b.id, { active: false, metadata: { vs27_deleted: '1' } });
        await stripe('DELETE', '/coupons/' + pc.coupon.id, {}).catch((x) => { if (x.status !== 404) throw x; });
        return send(res, 200, { ok: true, deleted: pc.code });
      }
      if (b.action === 'zapier_test') {
        if (!process.env.FULFILLMENT_WEBHOOK_URL) return send(res, 400, { error: 'not_configured', message: 'FULFILLMENT_WEBHOOK_URL ist in dieser Vercel-Umgebung nicht gesetzt.' });
        const site = siteUrl(req);
        const r = await deliver({
          kind: 'test', test: true, livemode: false, order: 'VS27-000000', session_id: 'cs_test_beispiel',
          first: 'Max', last: 'Mustermann', email: 'max@example.com', company: 'Beispiel GmbH', phone: '+49 170 0000000',
          type: 'basic', ticket: 'Basic-Ticket', qty: 2, hotel: false, rooms: 0, payment: 'Visa •••• 4242', paid: true, total: 105.91, currency: 'EUR',
          attendees: [{ name: 'Max Mustermann', mail: 'max@example.com' }],
          tickets: [{ idx: 1, name: 'Max Mustermann', named: true, code: 'VS27-000000-1-TEST', wallet_url: '' }, { idx: 2, name: 'Gast 2 von Max', named: false, code: 'VS27-000000-2-TEST', wallet_url: '' }],
          wallet_url: '', thanks_url: site + '/entwurf-danke', invoice_url: '', ref: '', ref_code: 'MAX0000', ref_link: site + '/?ref=MAX0000',
        }).catch((x) => ({ error: x.message }));
        if (r.error) return send(res, 502, { error: 'zapier_error', message: 'Zapier hat den Test abgelehnt (' + r.error.replace('fulfillment_webhook ', 'HTTP ') + '). Ist die URL der Catch-Hook richtig?' });
        return send(res, 200, { ok: true, status: r.status });
      }
      /* Systemcheck: Ticket-Mail einer Stripe-Bestellung jetzt zustellen (nur wenn noch nicht passiert, nie doppelt) */
      if (b.action === 'deliver' && /^cs_(test|live)_[A-Za-z0-9]+$/.test(b.session_id || '')) {
        if (!process.env.FULFILLMENT_WEBHOOK_URL) return send(res, 400, { error: 'not_configured', message: 'FULFILLMENT_WEBHOOK_URL ist in dieser Vercel-Umgebung nicht gesetzt.' });
        const r = await sendTickets(b.session_id, siteUrl(req)).catch((x) => ({ error: x.message }));
        if (r.error) return send(res, 502, { error: 'zapier_error', message: 'Senden fehlgeschlagen: ' + r.error.replace('fulfillment_webhook ', 'Zapier HTTP ') });
        return send(res, 200, { ok: true, sent: !!r.sent, already: r.reason === 'already', order: r.order, email: r.email });
      }
      if (b.action === 'resend' && /^VS27-\d{6}$/.test(b.order_no || '')) {
        const row = (await sb('GET', 'vs27_orders?select=*&order_no=eq.' + b.order_no))[0];
        if (!row || (!row.session_id && !row.source)) return send(res, 404, { error: 'not_found', message: 'Bestellung nicht gefunden.' });
        if (!process.env.FULFILLMENT_WEBHOOK_URL) return send(res, 400, { error: 'not_configured', message: 'FULFILLMENT_WEBHOOK_URL ist in dieser Vercel-Umgebung nicht gesetzt.' });
        if (row.source === D.SOURCE) {
          const r = await sendDirect(row, siteUrl(req), { resend: true }).catch((x) => ({ error: x.message }));
          if (r.error) return send(res, 502, { error: 'zapier_error', message: 'Senden fehlgeschlagen: ' + r.error.replace('fulfillment_webhook ', 'Zapier HTTP ') });
          return send(res, 200, { ok: true, sent: true, email: row.email });
        }
        if (!row.session_id) {
          const tk = await sb('GET', 'vs27_tickets?select=*&order_no=eq.' + b.order_no);
          const pl = Object.assign(IMP.importPayload(row, tk), { resend: true });
          const r = await deliver(pl).catch((x) => ({ error: x.message }));
          if (r.error) return send(res, 502, { error: 'zapier_error', message: 'Senden fehlgeschlagen: ' + r.error.replace('fulfillment_webhook ', 'Zapier HTTP ') });
          return send(res, 200, { ok: true, sent: true, email: row.email });
        }
        const r = await sendTickets(row.session_id, siteUrl(req), { force: true, resend: true }).catch((x) => ({ error: x.message }));
        if (r.error) return send(res, 502, { error: 'zapier_error', message: 'Senden fehlgeschlagen: ' + r.error.replace('fulfillment_webhook ', 'Zapier HTTP ') });
        return send(res, 200, { ok: true, sent: r.sent, email: r.email });
      }
      if (b.action === 'import_check') return send(res, 200, await IMP.check(b.rows));
      if (b.action === 'import') {
        const r = await IMP.run(b.rows, b.live === true);
        let mails = { sent: 0, failed: 0, skipped: !b.send };
        if (b.send && r.imported.length) {
          if (!process.env.FULFILLMENT_WEBHOOK_URL) mails = { sent: 0, failed: 0, skipped: true, reason: 'FULFILLMENT_WEBHOOK_URL ist nicht gesetzt' };
          else for (const o of r.imported) {
            const row = (await sb('GET', 'vs27_orders?select=*&order_no=eq.' + o.order_no))[0];
            const tk = await sb('GET', 'vs27_tickets?select=*&order_no=eq.' + o.order_no);
            await deliver(IMP.importPayload(row, tk)).then(() => mails.sent++, (x) => { mails.failed++; console.error('[import] zapier', o.order_no, x.message); });
          }
        }
        return send(res, 200, { ok: true, live: b.live === true, imported: r.imported, rows: r.rows.map((x) => ({ i: x.i, status: x.status, order_no: x.order_no || '', errors: x.errors, warning: x.warning || '' })), mails });
      }
      if (b.action === 'mark_paid' && /^VS27-\d{6}$/.test(b.order_no || '')) {
        const row = await D.byOrder(b.order_no);
        if (!row) return send(res, 404, { error: 'not_found', message: 'Bestellung nicht gefunden.' });
        const q = 'vs27_orders?order_no=eq.' + b.order_no;
        const direct = row.source === D.SOURCE && row.pay_method === 'Überweisung';
        if (!b.paid) {
          /* zurück auf "Prüfen" (Überweisung) bzw. Stripe-Status */
          await sb('PATCH', q, Object.assign({ paid_manually: false, updated_at: nowIso() }, direct ? { payment_status: 'pending', paid_at: null } : {}), 'return=minimal');
          return send(res, 200, { ok: true, state: direct ? 'check' : row.payment_status === 'paid' ? 'paid' : 'open' });
        }
        await sb('PATCH', q, Object.assign({ paid_manually: true, updated_at: nowIso() }, direct ? { payment_status: 'paid' } : {}), 'return=minimal');
        await sb('PATCH', q + '&paid_at=is.null', { paid_at: nowIso() }, 'return=minimal');
        const out = { ok: true, state: 'paid' };
        if (direct) {
          /* Echte Rechnung in Stripe (als bezahlt markiert) + Info an Zapier */
          const inv = await paidInvoice(row).catch((x) => { console.error('[admin] invoice', row.order_no, x.status || '', x.message); out.invoiceError = x.message; return null; });
          if (inv && !row.invoice_id) await sb('PATCH', q, { invoice_id: inv.id, invoice_url: inv.url, invoice_pdf: inv.pdf, invoice_number: inv.number }, 'return=minimal');
          out.invoice = inv;
          await deliver({ kind: 'payment_received', livemode: !!row.livemode, order: row.order_no, email: row.email, first: row.first_name, last: row.last_name,
            total: (row.amount_total || 0) / 100, currency: 'EUR', payment: 'Überweisung', invoice_url: inv ? inv.url : '', invoice_pdf: inv ? inv.pdf : '',
            thanks_url: siteUrl(req) + '/entwurf-danke?o=' + row.access_token }).catch((x) => { out.zapierError = x.message; });
        }
        return send(res, 200, out);
      }
      if (b.action === 'cancel_order' && /^VS27-\d{6}$/.test(b.order_no || '')) {
        const on = b.cancel !== false;
        await sb('PATCH', 'vs27_orders?order_no=eq.' + b.order_no, { status: on ? 'cancelled' : 'active', cancelled_at: on ? nowIso() : null, updated_at: nowIso() }, 'return=minimal');
        return send(res, 200, { ok: true, cancelled: on });
      }
      if (b.action === 'delete_order' && /^VS27-\d{6}$/.test(b.order_no || '')) {
        /* Weich löschen: sonst legt ein späterer Stripe-Abgleich die Bestellung wieder an */
        await sb('PATCH', 'vs27_orders?order_no=eq.' + b.order_no, { deleted_at: nowIso(), status: 'cancelled', cancelled_at: nowIso(), updated_at: nowIso() }, 'return=minimal');
        return send(res, 200, { ok: true, deleted: true });
      }
      if (b.action === 'cancel_ticket' && validCode(b.code)) {
        const on = b.cancel !== false;
        await sb('PATCH', 'vs27_tickets?code=eq.' + enc(String(b.code).trim().toUpperCase()), { cancelled_at: on ? nowIso() : null }, 'return=minimal');
        return send(res, 200, { ok: true, cancelled: on });
      }
      if (b.action === 'check_in' && validCode(b.code)) {
        const code = encodeURIComponent(String(b.code).trim().toUpperCase());
        const tk = (await sb('GET', 'vs27_tickets?select=order_no,cancelled_at&code=eq.' + code))[0];
        const ord = tk ? await D.byOrder(tk.order_no) : null;
        if (tk && (tk.cancelled_at || isCancelled(ord))) return send(res, 409, { error: 'cancelled', message: 'Dieses Ticket ist storniert und nicht gültig.' });
        const upd = await sb('PATCH', 'vs27_tickets?code=eq.' + code + '&checked_in_at=is.null', { checked_in_at: new Date().toISOString() }, 'return=representation');
        if (upd && upd.length) return send(res, 200, { ok: true, checked_in_at: upd[0].checked_in_at });
        const t = (await sb('GET', 'vs27_tickets?select=checked_in_at&code=eq.' + code))[0];
        return send(res, 200, { ok: true, already: !!(t && t.checked_in_at), checked_in_at: t && t.checked_in_at });
      }
      return send(res, 400, { error: 'bad_request' });
    }
    return send(res, 405, { error: 'method_not_allowed' });
  } catch (e) {
    console.error('[admin]', e.status || '', e.message);
    if (promoCall && e.status && e.status < 500) return send(res, 400, { error: 'stripe_error', message: e.message });
    if (/^import/.test(b.action || '') && e.status === 400) return send(res, 400, { error: 'bad_request', message: e.message });
    /* Nur für eingeloggte Admins: Grund anzeigen (keine Schlüssel im Text) */
    return send(res, 502, { error: promoCall ? 'stripe_error' : 'db_error', status: e.status || null, message: String(e.message || '').slice(0, 240), env: process.env.VERCEL_ENV || '' });
  }
};
