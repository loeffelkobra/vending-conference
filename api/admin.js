/*
 * /api/admin  (geschützt mit ADMIN_PASSWORD, Header "x-admin-key")
 *   GET  ?view=dashboard[&mode=live|test]  Kennzahlen + Bestellungen
 *   GET  ?view=ticket&code=VS27-...        Ticket prüfen (für den Einlass)
 *   POST { action: "mark_paid", order_no, paid }   Zahlung manuell bestätigen (z. B. Überweisung aufs Firmenkonto)
 *   POST { action: "check_in", code }              Ticket einchecken
 */
const crypto = require('crypto');
const { send, jsonBody, isLive } = require('./_lib/stripe');
const { sb, sbConfigured } = require('./_lib/supabase');
const { validCode } = require('./_lib/tickets');

function authorized(req) {
  const pw = process.env.ADMIN_PASSWORD || '';
  const given = String(req.headers['x-admin-key'] || '');
  if (!pw || !given) return false;
  const a = crypto.createHash('sha256').update(pw).digest(), b = crypto.createHash('sha256').update(given).digest();
  return crypto.timingSafeEqual(a, b);
}
const isPaid = (o) => o.payment_status === 'paid' || o.paid_manually;

async function dashboard(mode) {
  const live = mode ? mode === 'live' : isLive();
  const orders = await sb('GET', 'vs27_orders?select=*&livemode=eq.' + live + '&order=created_at.desc&limit=5000');
  const nos = new Set(orders.map((o) => o.order_no));
  const tickets = (await sb('GET', 'vs27_tickets?select=code,order_no,name,checked_in_at,ticket_type,is_upsell&limit=20000')).filter((t) => nos.has(t.order_no));
  const byOrder = {};
  tickets.forEach((t) => { (byOrder[t.order_no] = byOrder[t.order_no] || []).push(t); });
  const paidSet = new Set(orders.filter(isPaid).map((o) => o.order_no));
  const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
  const gross = (o) => (o.amount_total || 0) + (o.upsell_total || 0);
  return {
    live,
    stats: {
      orders: orders.length,
      ordersPaid: paidSet.size,
      tickets: tickets.length,
      ticketsPaid: tickets.filter((t) => paidSet.has(t.order_no)).length,
      ticketsNamed: tickets.filter((t) => t.name).length,
      basic: tickets.filter((t) => t.ticket_type !== 'vip').length,
      vip: tickets.filter((t) => t.ticket_type === 'vip').length,
      hotelRooms: sum(orders, (o) => o.hotel_rooms || 0),
      checkedIn: tickets.filter((t) => t.checked_in_at).length,
      revenuePaid: sum(orders.filter(isPaid), gross),
      revenueOpen: sum(orders.filter((o) => !isPaid(o)), gross),
    },
    orders: orders.map((o) => ({
      order_no: o.order_no, created_at: o.created_at, name: [o.first_name, o.last_name].filter(Boolean).join(' '), company: o.company, email: o.email, phone: o.phone,
      type: o.ticket_type, tickets: (byOrder[o.order_no] || []).length, hotel_rooms: o.hotel_rooms, pay_method: o.pay_method,
      paid: isPaid(o), paid_manually: o.paid_manually, total: gross(o),
      attendees: (byOrder[o.order_no] || []).sort((a, b) => a.code < b.code ? -1 : 1).map((t) => ({ code: t.code, name: t.name, checked_in: !!t.checked_in_at })),
    })),
  };
}

module.exports = async function handler(req, res) {
  if (!process.env.ADMIN_PASSWORD || !sbConfigured()) return send(res, 503, { error: 'not_configured' });
  if (!authorized(req)) return send(res, 401, { error: 'unauthorized' });
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && url.searchParams.get('view') === 'ticket') {
      const code = String(url.searchParams.get('code') || '').trim().toUpperCase();
      if (!validCode(code)) return send(res, 200, { valid: false, reason: 'Ungültiger oder gefälschter Code' });
      const t = (await sb('GET', 'vs27_tickets?select=*&code=eq.' + encodeURIComponent(code)))[0];
      if (!t) return send(res, 200, { valid: false, reason: 'Code echt, aber Ticket noch nicht erfasst' });
      const o = (await sb('GET', 'vs27_orders?select=*&order_no=eq.' + encodeURIComponent(t.order_no)))[0] || {};
      return send(res, 200, { valid: true, code, name: t.name, type: t.ticket_type, order_no: t.order_no, buyer: [o.first_name, o.last_name].filter(Boolean).join(' '),
        company: o.company, paid: isPaid(o), total: (o.amount_total || 0) + (o.upsell_total || 0), pay_method: o.pay_method, checked_in_at: t.checked_in_at });
    }
    if (req.method === 'GET') return send(res, 200, await dashboard(url.searchParams.get('mode')));
    if (req.method === 'POST') {
      const b = await jsonBody(req);
      if (b.action === 'mark_paid' && /^VS27-\d{6}$/.test(b.order_no || '')) {
        const patch = { paid_manually: !!b.paid, updated_at: new Date().toISOString() };
        await sb('PATCH', 'vs27_orders?order_no=eq.' + b.order_no, patch, 'return=minimal');
        if (b.paid) await sb('PATCH', 'vs27_orders?order_no=eq.' + b.order_no + '&paid_at=is.null', { paid_at: new Date().toISOString() }, 'return=minimal');
        return send(res, 200, { ok: true });
      }
      if (b.action === 'check_in' && validCode(b.code)) {
        await sb('PATCH', 'vs27_tickets?code=eq.' + encodeURIComponent(String(b.code).toUpperCase()) + '&checked_in_at=is.null', { checked_in_at: new Date().toISOString() }, 'return=minimal');
        return send(res, 200, { ok: true });
      }
      return send(res, 400, { error: 'bad_request' });
    }
    return send(res, 405, { error: 'method_not_allowed' });
  } catch (e) {
    console.error('[admin]', e.message);
    return send(res, 502, { error: 'db_error' });
  }
};
