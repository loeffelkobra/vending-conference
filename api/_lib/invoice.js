/*
 * Echte Rechnung für eine Überweisung, sobald der Zahlungseingang im Admin bestätigt wurde.
 * Wird in Stripe angelegt und als "außerhalb von Stripe bezahlt" markiert. So laufen alle Rechnungen
 * (Karte, PayPal, Klarna, Überweisung) im selben Stripe-Nummernkreis.
 * Beträge exakt wie in der Bestellung gespeichert (Tickets nach Rabatt 19 %, Übernachtung 7 %).
 */
const { stripe, configured } = require('./stripe');
const P = require('./pricing');

const eur = (c) => (c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';

async function paidInvoice(row) {
  if (!configured()) return null;
  if (row.invoice_id) return { id: row.invoice_id, url: row.invoice_url, pdf: row.invoice_pdf, number: row.invoice_number };
  const order = row.order_no;
  const q = P.quote({ type: row.ticket_type, qty: row.qty, hotel: (row.hotel_rooms || 0) > 0, rooms: row.hotel_rooms });
  const ticketNet = (row.net_ticket != null ? row.net_ticket : q.ticketNet) - (row.discount_total || 0);
  const hotelNet = row.net_hotel != null ? row.net_hotel : q.hotelNet;
  if (ticketNet + hotelNet <= 0) return null;
  const name = ((row.first_name || '') + ' ' + (row.last_name || '')).trim();
  const address = row.street ? { line1: row.street, postal_code: row.zip || undefined, city: row.city || undefined,
    country: { Deutschland: 'DE', 'Österreich': 'AT', Schweiz: 'CH' }[row.country] || undefined } : undefined;
  const customer = await stripe('POST', '/customers', {
    name: row.company || name, email: row.email || undefined, phone: row.phone || undefined, address, preferred_locales: ['de'],
    metadata: { order, contact: name, company: row.company || '', vat_id: row.vat_id || '' },
  }, { idempotencyKey: 'dcus_' + order });
  const fields = [{ name: 'Bestellnummer', value: order }];
  if (row.company) fields.push({ name: 'Ansprechpartner', value: name });
  if (row.vat_id) fields.push({ name: 'USt-IdNr.', value: row.vat_id });
  const key = 'dinv_' + order;
  const [tax19, tax7] = await Promise.all([P.taxRate(P.VAT_TICKET), hotelNet > 0 ? P.taxRate(P.VAT_HOTEL) : null]);
  const inv = await stripe('POST', '/invoices', {
    customer: customer.id, currency: 'eur', collection_method: 'send_invoice', days_until_due: 14, auto_advance: false,
    pending_invoice_items_behavior: 'exclude',
    description: P.EVENT.name + ' · ' + P.EVENT.date + ' · ' + P.EVENT.place,
    custom_fields: fields,
    footer: 'Bezahlt per Überweisung. Vielen Dank für deine Bestellung!',
    metadata: { order, event: 'vs27', kind: 'direct_invoice' },
  }, { idempotencyKey: key });
  let desc = P.EVENT.name + ' · ' + row.qty + ' × ' + q.ticketName + '-Ticket (' + q.tier + ')';
  if (row.discount_total) desc += ' · Rabattcode ' + (row.promo_code || '') + ' (−' + eur(row.discount_total) + ' netto)';
  if (ticketNet > 0) {
    await stripe('POST', '/invoiceitems', { customer: customer.id, invoice: inv.id, currency: 'eur', amount: ticketNet, description: desc, tax_rates: [tax19], metadata: { order } },
      { idempotencyKey: key + '_t' });
  }
  if (hotelNet > 0) {
    await stripe('POST', '/invoiceitems', { customer: customer.id, invoice: inv.id, currency: 'eur', amount: hotelNet,
      description: P.HOTEL.name + ' · ' + row.hotel_rooms + ' × ' + P.HOTEL.desc, tax_rates: [tax7], metadata: { order } }, { idempotencyKey: key + '_h' });
  }
  await stripe('POST', '/invoices/' + inv.id + '/finalize', { auto_advance: false }, { idempotencyKey: key + '_fin' });
  const paid = await stripe('POST', '/invoices/' + inv.id + '/pay', { paid_out_of_band: true }, { idempotencyKey: key + '_pay' });
  return { id: paid.id, url: paid.hosted_invoice_url || '', pdf: paid.invoice_pdf || '', number: paid.number || '' };
}

module.exports = { paidInvoice };
