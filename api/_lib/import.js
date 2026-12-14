/*
 * Käufer aus anderen Shops (Ablefy) übernehmen: Bestellung + Tickets mit QR-Code in Supabase anlegen.
 * Die CSV wird im Admin gelesen und zugeordnet, hier wird alles noch einmal geprüft.
 * Doppel-Import ist ausgeschlossen: (source, external_id) ist eindeutig. Ohne Bestell-ID wird
 * aus E-Mail, Name, Anzahl, Ticketart und Datum eine feste ID gebildet.
 */
const crypto = require('crypto');
const { sb } = require('./supabase');
const { ticketCode, guestName } = require('./tickets');

const SOURCE = 'ablefy';
const MAX_ROWS = 2000, MAX_QTY = 50;
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const TNAME = { basic: 'Basic', vip: 'VIP' };

function normRow(r, i) {
  r = r || {};
  const errors = [];
  const first = clean(r.first, 60), last = clean(r.last, 60), email = clean(r.email, 120).toLowerCase();
  const qty = parseInt(r.qty, 10);
  const type = r.type === 'vip' ? 'vip' : 'basic';
  const total = Math.max(0, Math.round(Number(r.total) || 0));
  const d = r.date ? new Date(r.date) : null;
  const date = d && !isNaN(d) && d.getFullYear() > 2015 && d.getFullYear() < 2100 ? d.toISOString() : null;
  if (!first && !last) errors.push('Name fehlt');
  if (!EMAIL.test(email)) errors.push('E-Mail fehlt oder ungültig');
  if (!(qty >= 1 && qty <= MAX_QTY)) errors.push('Ticketanzahl ungültig');
  const attendees = (Array.isArray(r.attendees) ? r.attendees : []).slice(0, MAX_QTY).map((a) => ({
    name: clean(a && a.name, 80), email: (EMAIL.test(clean(a && a.email, 120)) ? clean(a.email, 120).toLowerCase() : ''),
  }));
  /* Teilnehmerliste enthält oft den Käufer selbst als ersten Eintrag */
  const buyer = (first + ' ' + last).trim().toLowerCase();
  if (attendees.length && attendees[0].name.toLowerCase() === buyer) attendees.shift();
  let ext = clean(r.ext, 80);
  /* Ohne Bestell-ID: feste ID aus Käufer + Kaufzeitpunkt (Anzahl/Ticketart bleiben in der Vorschau änderbar) */
  if (!ext) ext = 'auto-' + crypto.createHash('sha1').update([email, first.toLowerCase(), last.toLowerCase(), date || ''].join('|')).digest('hex').slice(0, 16);
  return {
    i, ext, first, last, email, qty: qty || 0, type, total, date, attendees,
    phone: clean(r.phone, 30), company: clean(r.company, 120), paid: r.paid !== false, pay_method: clean(r.pay_method, 40) || 'Ablefy',
    errors,
  };
}

const inList = (vals) => 'in.(' + vals.map((v) => '"' + String(v).replace(/["\\]/g, '') + '"').join(',') + ')';
async function chunked(vals, size, fn) {
  const out = [];
  for (let k = 0; k < vals.length; k += size) out.push(...(await fn(vals.slice(k, k + size))));
  return out;
}

/* Vorschau: was wäre neu, was gibt es schon? */
async function check(rawRows) {
  if (!Array.isArray(rawRows) || !rawRows.length) return { rows: [] };
  if (rawRows.length > MAX_ROWS) throw Object.assign(new Error('Zu viele Zeilen (max. ' + MAX_ROWS + ')'), { status: 400 });
  const rows = rawRows.map(normRow);
  const exts = [...new Set(rows.map((r) => r.ext))];
  const emails = [...new Set(rows.filter((r) => EMAIL.test(r.email)).map((r) => r.email))];
  const [have, sameMail] = await Promise.all([
    chunked(exts, 80, (c) => sb('GET', 'vs27_orders?select=order_no,external_id&source=eq.' + SOURCE + '&external_id=' + encodeURIComponent(inList(c)))),
    chunked(emails, 80, (c) => sb('GET', 'vs27_orders?select=order_no,email,source&email=' + encodeURIComponent(inList(c)))),
  ]);
  const byExt = {}; have.forEach((h) => { byExt[h.external_id] = h.order_no; });
  const byMail = {}; sameMail.forEach((h) => { (byMail[String(h.email).toLowerCase()] = byMail[String(h.email).toLowerCase()] || []).push(h); });
  const seen = {};
  rows.forEach((r) => {
    if (r.errors.length) r.status = 'error';
    else if (byExt[r.ext]) { r.status = 'exists'; r.order_no = byExt[r.ext]; }
    else if (seen[r.ext]) { r.status = 'dup'; r.errors.push('Doppelt in der Datei'); }
    else {
      r.status = 'new'; seen[r.ext] = true;
      const other = (byMail[r.email] || []).filter((h) => h.source !== SOURCE);
      if (other.length) r.warning = 'Hat auch schon hier gekauft: ' + other.map((h) => h.order_no).join(', ');
    }
  });
  return { rows };
}

async function newOrderNos(n) {
  const taken = new Set((await sb('GET', 'vs27_orders?select=order_no&limit=100000')).map((o) => o.order_no));
  const out = [];
  while (out.length < n) {
    const no = 'VS27-' + crypto.randomInt(100000, 1000000);
    if (!taken.has(no)) { taken.add(no); out.push(no); }
  }
  return out;
}

function ticketRows(r, orderNo) {
  const list = [];
  for (let idx = 1; idx <= r.qty; idx++) {
    const a = idx === 1 ? { name: (r.first + ' ' + r.last).trim(), email: r.email } : (r.attendees[idx - 2] || {});
    /* Teilnehmerliste kann den Käufer selbst als ersten Eintrag enthalten */
    list.push({ code: ticketCode(orderNo, idx), order_no: orderNo, idx, name: a.name || null, email: a.email || null, ticket_type: r.type, is_upsell: false });
  }
  return list;
}

async function run(rawRows, live) {
  const { rows } = await check(rawRows);
  const todo = rows.filter((r) => r.status === 'new');
  if (!todo.length) return { rows, imported: [] };
  const nos = await newOrderNos(todo.length);
  const now = new Date().toISOString();
  const orders = [], tickets = [];
  todo.forEach((r, k) => {
    const no = r.order_no = nos[k];
    orders.push({
      order_no: no, session_id: null, livemode: !!live, created_at: r.date || now, updated_at: now,
      first_name: r.first, last_name: r.last, email: r.email, phone: r.phone || null, company: r.company || null,
      ticket_type: r.type, qty: r.qty, upsell_qty: 0, hotel_rooms: 0, pay_method: r.pay_method,
      payment_status: r.paid ? 'paid' : 'unpaid', paid_at: r.paid ? (r.date || now) : null,
      amount_total: r.total, upsell_total: 0, discount_total: 0, source: SOURCE, external_id: r.ext,
    });
    tickets.push(...ticketRows(r, no));
  });
  for (let k = 0; k < orders.length; k += 200) await sb('POST', 'vs27_orders', orders.slice(k, k + 200), 'return=minimal');
  for (let k = 0; k < tickets.length; k += 500) await sb('POST', 'vs27_tickets?on_conflict=code', tickets.slice(k, k + 500), 'resolution=ignore-duplicates,return=minimal');
  todo.forEach((r) => { r.status = 'imported'; });
  const byOrder = {}; tickets.forEach((t) => { (byOrder[t.order_no] = byOrder[t.order_no] || []).push(t); });
  return {
    rows,
    imported: todo.map((r) => ({ order_no: r.order_no, ext: r.ext, first: r.first, last: r.last, email: r.email, company: r.company, type: r.type, qty: r.qty,
      tickets: byOrder[r.order_no].map((t) => ({ idx: t.idx, code: t.code, name: t.name || guestName(t.idx, { first: r.first, company: r.company, count: r.qty }) })) })),
  };
}

/* Payload für Zapier (gleiches Format wie bei Stripe-Käufen, ohne Danke-Seite/Wallet) */
function importPayload(o, tickets) {
  const p = { first: o.first_name, company: o.company, count: tickets.length };
  const list = tickets.slice().sort((a, b) => a.idx - b.idx);
  return {
    kind: 'tickets', source: o.source, imported: true, livemode: !!o.livemode, order: o.order_no, session_id: '', external_id: o.external_id || '',
    first: o.first_name || '', last: o.last_name || '', email: o.email || '', company: o.company || '', phone: o.phone || '',
    type: o.ticket_type, ticket: TNAME[o.ticket_type] || TNAME.basic, qty: list.length, hotel: false, rooms: 0,
    attendees: list.filter((t) => t.idx > 1).map((t) => ({ name: t.name || '', mail: t.email || '' })),
    payment: o.pay_method || 'Ablefy', paid: o.payment_status === 'paid' || !!o.paid_manually, total: (o.amount_total || 0) / 100, currency: 'EUR',
    tickets: list.map((t) => ({ idx: t.idx, name: t.name || guestName(t.idx, p), named: !!t.name, code: t.code, wallet_url: '' })),
    wallet_url: '', thanks_url: '', invoice_url: '', ref: '', ref_code: '', ref_link: '',
  };
}

module.exports = { SOURCE, normRow, check, run, importPayload };
