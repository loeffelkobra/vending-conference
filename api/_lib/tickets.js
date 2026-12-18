/*
 * Ticket-Codes (stehen im QR-Code) und Abgleich der Bestellung mit Supabase.
 * Der Code ist fälschungssicher: VS27-<Bestellnr>-<Nr>-<Prüfteil aus HMAC>.
 * Jeder, der bestellt hat, bekommt sofort Tickets, auch bei offener Überweisung.
 * Beim Einlass zeigt der Scan, ob bezahlt ist.
 */
const crypto = require('crypto');
const { sb, sbConfigured } = require('./supabase');

const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function secret() {
  return process.env.TICKET_SECRET || ('vs27:' + (process.env.STRIPE_SECRET_KEY || 'dev'));
}
function ticketCode(order, idx) {
  const base = order + '-' + String(idx).padStart(2, '0');
  const h = crypto.createHmac('sha256', secret()).update(base).digest();
  let chk = '';
  for (let i = 0; i < 6; i++) chk += ALPH[h[i] % ALPH.length];
  return base + '-' + chk;
}
function validCode(code) {
  const m = /^(VS27-\d{6})-(\d{2})-([A-Z0-9]{6})$/.exec(String(code || '').trim().toUpperCase());
  return !!m && ticketCode(m[1], Number(m[2])) === m[0];
}

/* Ticket ohne eingetragenen Namen: auf Käufer bzw. Firma laufen lassen.
   Mit Firma: "Firma A – Teammitglied 1", sonst "Max – Begleitung" (ab 2 Begleitungen nummeriert). */
function guestName(idx, p) {
  if (idx <= 1) return '';
  const co = String((p && p.company) || '').trim();
  if (co) return co + ' – Teammitglied ' + (idx - 1);
  const fn = String((p && p.first) || '').trim().split(/\s+/)[0] || 'Gast';
  return fn + ' – Begleitung' + ((p && p.count) > 2 ? ' ' + (idx - 1) : '');
}

/* Alle Tickets einer Bestellung (inkl. Nachkauf) aus der aufbereiteten Bestellung */
function ticketsFor(o) {
  const list = [{ idx: 1, name: (o.first + ' ' + o.last).trim(), email: o.email, is_upsell: false }];
  (o.attendees || []).forEach((a, i) => list.push({ idx: i + 2, name: a.name || '', email: a.mail || '', is_upsell: false }));
  const up = o.upsell && (o.upsell.status === 'paid' || o.upsell.status === 'pending') ? o.upsell.qty : 0;
  for (let i = 0; i < up; i++) list.push({ idx: o.qty + i + 1, name: '', email: '', is_upsell: true });
  const p = { first: o.first, company: o.company, count: list.length };
  return list.map((t) => Object.assign(t, { code: ticketCode(o.order, t.idx), label: t.name || guestName(t.idx, p) }));
}

/* Bestellung + Tickets in Supabase schreiben (idempotent). Fehler hier dürfen den Kauf nie blockieren. */
async function syncOrder(o, s) {
  if (!sbConfigured() || !o || !o.order) return false;
  const paid = !!o.paid;
  const hasUp = !!o.upsell && (o.upsell.status === 'paid' || o.upsell.status === 'pending');
  await sb('POST', 'vs27_orders?on_conflict=order_no', [{
    order_no: o.order, session_id: s.id, livemode: !!s.livemode, updated_at: new Date().toISOString(),
    first_name: o.first, last_name: o.last, email: o.email, phone: (s.metadata || {}).phone || null, company: o.company || null,
    ticket_type: o.type, qty: o.qty, upsell_qty: hasUp ? o.upsell.qty : 0, upsell_status: o.upsell ? o.upsell.status : null,
    hotel_rooms: o.hotel ? o.rooms : 0, pay_method: o.payment, payment_status: paid ? 'paid' : 'unpaid',
    amount_total: o.totals.total || 0, upsell_total: hasUp ? o.upsell.total : 0,
    promo_code: o.promo || null, discount_total: o.totals.discount || 0,
    ref: (s.metadata || {}).ref || null,
  }], 'resolution=merge-duplicates,return=minimal');
  /* paid_at setzen und Tickets anlegen laufen parallel (spart eine Runde zur Datenbank) */
  await Promise.all([
    paid ? sb('PATCH', 'vs27_orders?order_no=eq.' + encodeURIComponent(o.order) + '&paid_at=is.null', { paid_at: new Date().toISOString() }, 'return=minimal') : null,
    /* Tickets nur neu anlegen, nie überschreiben (Namen können später im Admin geändert werden) */
    sb('POST', 'vs27_tickets?on_conflict=code', ticketsFor(o).map((t) => ({
      code: t.code, order_no: o.order, idx: t.idx, name: t.name || null, email: t.email || null, ticket_type: o.type, is_upsell: t.is_upsell,
    })), 'resolution=ignore-duplicates,return=minimal'),
  ]);
  return true;
}

/* Tickets mit den aktuell gespeicherten Namen (Danke-Seite / Admin können Namen nachtragen) */
async function ticketsCurrent(o) {
  const list = ticketsFor(o);
  if (!sbConfigured() || !o || !o.order) return list;
  try {
    const rows = await sb('GET', 'vs27_tickets?order_no=eq.' + encodeURIComponent(o.order) + '&select=code,name,email,cancelled_at');
    const by = {};
    (rows || []).forEach((r) => { by[r.code] = r; });
    const p = { first: o.first, company: o.company, count: list.length };
    list.forEach((t) => {
      const r = by[t.code];
      if (r && r.name) { t.name = r.name; t.label = r.name; }
      if (r && r.email) t.email = r.email;
      if (r && r.cancelled_at) t.cancelled = true;
      if (!t.name) t.label = guestName(t.idx, p);
    });
  } catch (e) { console.error('[tickets] names', e.message); }
  return list;
}

/* Namen (und optional E-Mail) einzelner Tickets ändern. changes: [{ idx, name, email }] */
async function setNames(o, changes) {
  const list = ticketsFor(o), byIdx = {};
  list.forEach((t) => { byIdx[t.idx] = t; });
  const done = [];
  for (const c of changes) {
    const t = byIdx[c.idx];
    if (!t) continue;
    const row = { name: c.name || null };
    if (c.email !== undefined) row.email = c.email || null;
    await sb('PATCH', 'vs27_tickets?code=eq.' + encodeURIComponent(t.code), row, 'return=minimal');
    done.push({ idx: t.idx, code: t.code, name: c.name, email: c.email || '' });
  }
  return done;
}

/* Status aus dem Admin (Storno, gelöscht, manuell bezahlt) für eine Bestellung */
async function orderFlags(orderNo) {
  if (!sbConfigured() || !orderNo) return {};
  try {
    const r = await sb('GET', 'vs27_orders?select=status,deleted_at,paid_manually,payment_status&order_no=eq.' + encodeURIComponent(orderNo));
    const x = (r && r[0]) || {};
    return { cancelled: x.status === 'cancelled' || !!x.deleted_at, paidManually: !!x.paid_manually };
  } catch (e) { console.error('[tickets] flags', e.message); return {}; }
}

module.exports = { orderFlags, ticketCode, validCode, ticketsFor, ticketsCurrent, setNames, syncOrder, guestName };
