/*
 * Ticket-Auslieferung an FULFILLMENT_WEBHOOK_URL (Zapier): Payload bauen und senden.
 * Genutzt vom Stripe-Webhook (automatisch) und vom Admin (erneut senden / Test).
 */
const { stripe } = require('./stripe');
const { ensureRefCode } = require('./referral');
const { walletConfigured } = require('./wallet');
const { loadSession, summarize } = require('./order');
const { ticketsFor, syncOrder } = require('./tickets');
const { deliver } = require('./fulfill');
const D = require('./direct');
const { sb } = require('./supabase');

function ticketPayload(s, o, site, refCode) {
  const wallet = walletConfigured();
  return {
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
  };
}

/* force = auch senden, wenn schon einmal ausgeliefert (Admin: "erneut senden") */
async function sendTickets(sid, site, opts) {
  opts = opts || {};
  const s = await loadSession(sid);
  const pi = s.payment_intent;
  const o = summarize(s);
  /* Jede abgeschlossene Bestellung bekommt sofort Tickets, auch bei offener Überweisung */
  await syncOrder(o, s).catch((e) => console.error('[delivery] supabase', e.message));
  if (!pi || (!opts.force && pi.metadata && pi.metadata.fulfilled === '1')) return { sent: false, order: o.order, reason: 'already' };
  /* Eigener Empfehlungscode für die Mail (25 % für Freunde) */
  const refCode = await ensureRefCode(o, s).catch((e) => { console.error('[delivery] ref', e.message); return ''; });
  const payload = ticketPayload(s, o, site, refCode);
  if (opts.resend) payload.resend = true;
  await deliver(payload);
  await stripe('POST', '/payment_intents/' + pi.id, { metadata: { fulfilled: '1' } });
  return { sent: true, order: o.order, email: o.email };
}

/* Empfehlungscode einer Bestellung ohne Stripe-Zahlung (am Datensatz gemerkt) */
async function directRefCode(row, o) {
  if (row.ref_code) return row.ref_code;
  const code = await ensureRefCode(o, null).catch((e) => { console.error('[delivery] ref', e.message); return ''; });
  if (code) await sb('PATCH', 'vs27_orders?order_no=eq.' + encodeURIComponent(row.order_no), { ref_code: code }, 'return=minimal').catch(() => {});
  return code;
}

/* Bestellung ohne Stripe (Überweisung / 0 €): Tickets an Zapier */
async function sendDirect(row, site, opts) {
  opts = opts || {};
  const tks = await D.ticketRows(row.order_no);
  const o = D.summarizeRow(row, tks);
  const refCode = await directRefCode(row, o);
  const pl = D.payload(o, site, { tickets: tks, wallet: walletConfigured(), refCode, phone: row.phone, ref: row.ref, livemode: row.livemode });
  if (opts.resend) pl.resend = true;
  await deliver(pl);
  return { sent: true, order: o.order, email: o.email };
}

module.exports = { ticketPayload, sendTickets, sendDirect, directRefCode };
