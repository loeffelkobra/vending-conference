/*
 * Bestellungen ohne Stripe-Zahlung:
 *   - Überweisung aufs Firmenkonto: Status "Prüfen" (payment_status = pending), im Admin auf "bezahlt" setzen
 *   - 0-€-Bestellungen (100-%-Gutschein): sofort bezahlt
 * Quelle der Wahrheit ist Supabase (vs27_orders / vs27_tickets). Die Danke-Seite öffnet sie über
 * einen nicht erratbaren Zugangsschlüssel: /entwurf-danke?o=<access_token>.
 */
const crypto = require('crypto');
const { sb, sbConfigured } = require('./supabase');
const { isLive } = require('./stripe');
const P = require('./pricing');
const { ticketCode, guestName } = require('./tickets');

const SOURCE = 'direct';
const TOKEN_RE = /^[a-f0-9]{40}$/;
const validToken = (t) => typeof t === 'string' && TOKEN_RE.test(t);
const enc = encodeURIComponent;

/* Bankverbindung für Überweisungen (Vercel-Variablen). Ohne gültige IBAN ist Überweisung im Checkout aus. */
function bank() {
  const e = process.env;
  const iban = String(e.BANK_IBAN || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return null;
  return {
    holder: String(e.BANK_HOLDER || 'SpätiMat GmbH').trim(),
    iban: iban.replace(/(.{4})/g, '$1 ').trim(),
    bic: String(e.BANK_BIC || '').replace(/\s+/g, '').toUpperCase(),
    bank: String(e.BANK_NAME || '').trim(),
  };
}

/* Wie oft wurde ein Rabattcode in Bestellungen ohne Stripe benutzt? (Stripe zählt nur seine eigenen) */
async function promoUses(code) {
  if (!code || !sbConfigured()) return 0;
  const rows = await sb('GET', 'vs27_orders?select=order_no&source=eq.' + SOURCE + '&promo_code=eq.' + enc(code) + '&status=neq.cancelled&deleted_at=is.null');
  return (rows || []).length;
}

/* Rabattcode noch frei? (max. Einlösungen über Stripe + eigene Bestellungen) */
async function promoAvailable(pc) {
  if (!pc || !pc.max_redemptions) return true;
  const own = await promoUses(pc.code).catch(() => 0);
  return (pc.times_redeemed || 0) + own < pc.max_redemptions;
}

async function insertOrder(row) {
  for (let i = 0; i < 6; i++) {
    row.order_no = 'VS27-' + crypto.randomInt(100000, 1000000);
    try {
      await sb('POST', 'vs27_orders', [row], 'return=minimal');
      return row.order_no;
    } catch (e) {
      if (e.status === 409) continue; /* Bestellnummer schon vergeben */
      throw e;
    }
  }
  throw new Error('order_no_exhausted');
}

/*
 * Bestellung anlegen. d = { q (quote mit Rabatt), promo, first, last, email, phone, company, vat_id, street, zip, city, country, ref, attendees, pay }
 * pay: 'transfer' | 'free'
 */
async function create(d) {
  const q = d.q, free = d.pay === 'free';
  const now = new Date().toISOString();
  const token = crypto.randomBytes(20).toString('hex');
  const row = {
    access_token: token, source: SOURCE, livemode: isLive(), status: 'active', created_at: now, updated_at: now,
    first_name: d.first, last_name: d.last, email: d.email, phone: d.phone || null, company: d.company || null,
    vat_id: d.vat_id || null, street: d.street || null, zip: d.zip || null, city: d.city || null, country: d.country || null,
    ticket_type: q.type, qty: q.qty, upsell_qty: 0, upsell_status: 'unavailable', hotel_rooms: q.hotel ? q.rooms : 0,
    pay_method: free ? 'Gutschein (0 €)' : 'Überweisung', payment_status: free ? 'paid' : 'pending', paid_at: free ? now : null,
    amount_total: q.total, upsell_total: 0, promo_code: d.promo ? d.promo.code : null, discount_total: q.discount || 0,
    net_ticket: q.ticketNet, net_hotel: q.hotelNet, vat_ticket: q.vatTicket, vat_hotel: q.vatHotel,
    ref: d.ref || null,
  };
  const order = await insertOrder(row);
  const att = (d.attendees || []).slice(0, q.qty - 1);
  const tickets = [{ idx: 1, name: (d.first + ' ' + d.last).trim(), email: d.email }];
  for (let i = 2; i <= q.qty; i++) {
    const a = att[i - 2] || {};
    tickets.push({ idx: i, name: a.name || null, email: a.mail || null });
  }
  await sb('POST', 'vs27_tickets?on_conflict=code', tickets.map((t) => ({
    code: ticketCode(order, t.idx), order_no: order, idx: t.idx, name: t.name || null, email: t.email || null, ticket_type: q.type, is_upsell: false,
  })), 'resolution=ignore-duplicates,return=minimal');
  return { order, token };
}

async function byToken(token) {
  if (!validToken(token) || !sbConfigured()) return null;
  const r = await sb('GET', 'vs27_orders?select=*&access_token=eq.' + token);
  return (r && r[0]) || null;
}
async function byOrder(orderNo) {
  const r = await sb('GET', 'vs27_orders?select=*&order_no=eq.' + enc(orderNo));
  return (r && r[0]) || null;
}
async function ticketRows(orderNo) {
  return (await sb('GET', 'vs27_tickets?select=*&order_no=eq.' + enc(orderNo) + '&order=idx.asc')) || [];
}

const isPaidRow = (r) => !!r && (r.payment_status === 'paid' || !!r.paid_manually);
const isCancelledRow = (r) => !!r && (r.status === 'cancelled' || !!r.deleted_at);

/* Supabase-Zeile -> gleiche Form wie summarize(session) für Danke-Seite, Wallet und Zapier */
function summarizeRow(r, tks) {
  const qty = Math.max(1, Number(r.qty) || 1);
  const q = P.quote({ type: r.ticket_type, qty, hotel: (r.hotel_rooms || 0) > 0, rooms: r.hotel_rooms });
  const paid = isPaidRow(r);
  const transfer = r.pay_method === 'Überweisung';
  const ticketNet = r.net_ticket != null ? r.net_ticket : q.ticketNet;
  const hotelNet = r.net_hotel != null ? r.net_hotel : q.hotelNet;
  const vatTicket = r.vat_ticket != null ? r.vat_ticket : q.vatTicket;
  const vatHotel = r.vat_hotel != null ? r.vat_hotel : q.vatHotel;
  const discount = r.discount_total || 0;
  const att = [];
  for (let i = 2; i <= qty; i++) {
    const t = (tks || []).find((x) => x.idx === i) || {};
    att.push({ name: t.name || '', mail: t.email || '' });
  }
  const b = bank();
  return {
    direct: true, token: r.access_token, source: r.source,
    order: r.order_no, status: 'complete', paid, mainPaid: paid, payment_status: r.payment_status,
    cancelled: isCancelledRow(r),
    first: r.first_name || '', last: r.last_name || '', email: r.email || '',
    company: r.company || '', vat_id: r.vat_id || '',
    street: r.street || '', zip: r.zip || '', city: r.city || '', country: r.country || '',
    created: r.created_at ? Math.floor(new Date(r.created_at).getTime() / 1000) : null,
    type: q.type, ticketName: q.ticketName, qty, label: q.label, tier: q.tier,
    hotel: q.hotel, rooms: q.rooms,
    attendees: att,
    payment: r.pay_method || 'Überweisung',
    transferPay: transfer,
    promo: r.promo_code || '',
    lines: [],
    totals: {
      net: ticketNet - discount + hotelNet, tax: vatTicket + vatHotel, discount, total: r.amount_total || 0,
      ticketNet, hotelNet, vatTicket, vatHotel,
    },
    invoice: r.invoice_url ? { url: r.invoice_url, pdf: r.invoice_pdf || '', number: r.invoice_number || '' } : null,
    /* Bankdaten nur, solange die Überweisung offen ist */
    transfer: transfer && !paid && b ? Object.assign({}, b, { reference: r.order_no, amount: r.amount_total || 0 }) : null,
    upsell: { status: 'unavailable', qty: 0, total: 0, oneClick: false, transfer, unit: 0, unitGross: 0, regular: 0, regularGross: 0, discount: 0, max: 0 },
  };
}

/* Zapier-Payload (gleiches Format wie bei Stripe-Bestellungen) */
function payload(o, site, opts) {
  opts = opts || {};
  const tl = opts.tickets || [];
  const p = { first: o.first, company: o.company, count: o.qty };
  const thanks = site + '/entwurf-danke?o=' + o.token;
  return {
    kind: 'tickets', livemode: !!opts.livemode, order: o.order, session_id: '', access: o.token,
    first: o.first, last: o.last, email: o.email, company: o.company, phone: opts.phone || '',
    type: o.type, ticket: o.ticketName, qty: o.qty, hotel: o.hotel, rooms: o.rooms,
    attendees: [{ name: o.first + ' ' + o.last, mail: o.email }].concat(o.attendees),
    payment: o.payment, paid: o.paid, payment_status: o.paid ? 'paid' : 'pending', total: (o.totals.total || 0) / 100, currency: 'EUR',
    bank: o.transfer ? { holder: o.transfer.holder, iban: o.transfer.iban, bic: o.transfer.bic, reference: o.transfer.reference, amount: o.transfer.amount / 100 } : null,
    proforma_url: o.transfer ? thanks + '#proforma' : '',
    tickets: Array.from({ length: o.qty }, (_, i) => {
      const t = tl.find((x) => x.idx === i + 1) || {};
      const name = t.name || (i === 0 ? (o.first + ' ' + o.last).trim() : guestName(i + 1, p));
      return { idx: i + 1, name, named: !!t.name || i === 0, code: ticketCode(o.order, i + 1), wallet_url: opts.wallet ? site + '/api/wallet?o=' + o.token + '&t=' + (i + 1) : '' };
    }),
    wallet_url: opts.wallet ? site + '/api/wallet?o=' + o.token : '',
    thanks_url: thanks,
    invoice_url: (o.invoice && o.invoice.url) || '', ref: opts.ref || '',
    ref_code: opts.refCode || '', ref_link: opts.refCode ? site + '/?ref=' + opts.refCode : '',
  };
}

module.exports = { SOURCE, validToken, bank, promoUses, promoAvailable, create, byToken, byOrder, ticketRows, summarizeRow, payload, isPaidRow, isCancelledRow };
