/*
 * Preise werden ausschließlich hier (serverseitig) berechnet. Alle Beträge in Cent, netto.
 * Staffel: 1 Person = Einzelpreis, 2–3 = Duo-Preis p. P., ab 4 = Team-Preis p. P.
 */
const { stripe } = require('./stripe');

const EVENT = {
  name: 'Vending Summit 2027',
  date: 'Samstag, 12. Juni 2027',
  place: 'Düpow bei Perleberg',
};

const TICKETS = {
  basic: { name: 'Basic', single: 8900, duo: 14900, team: 24900 },
  vip: { name: 'VIP', single: 49900, duo: 84900, team: 139900 },
};

const HOTEL = {
  name: 'Hotel Deutscher Kaiser, Perleberg',
  desc: '1 Nacht, 12.–13. Juni 2027 · Doppelzimmer für 2 Personen',
  room: 16000,
};

const VAT_TICKET = 19;
const VAT_HOTEL = 7;
const MAX_QTY = 20;
const UPSELL_DISCOUNT = 0.30;
const UPSELL_MAX = 10;

function clampInt(v, min, max, def) {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, n));
}

function perPerson(type, qty) {
  const t = TICKETS[type];
  if (qty >= 4) return Math.round(t.team / 4);
  if (qty >= 2) return Math.round(t.duo / 2);
  return t.single;
}

function packLabel(qty) {
  if (qty === 1) return 'Einzelticket';
  if (qty === 2) return 'Duo';
  if (qty === 4) return 'Team';
  return qty + ' Personen';
}

function tierLabel(qty) {
  return qty >= 4 ? 'Team-Preis' : qty >= 2 ? 'Duo-Preis' : 'Einzelpreis';
}

const vat = (net, pct) => Math.round((net * pct) / 100);

/* Bestellung berechnen (identisch zur Anzeige im Checkout) */
function quote(input) {
  const type = input.type === 'vip' ? 'vip' : 'basic';
  const qty = clampInt(input.qty, 1, MAX_QTY, 1);
  const hotel = !!input.hotel;
  const rooms = hotel ? clampInt(input.rooms, 1, qty, Math.ceil(qty / 2)) : 0;
  const unit = perPerson(type, qty);
  const ticketNet = unit * qty;
  const hotelNet = rooms * HOTEL.room;
  const vatTicket = vat(ticketNet, VAT_TICKET);
  const vatHotel = vat(hotelNet, VAT_HOTEL);
  return {
    type, qty, hotel, rooms, unit,
    ticketName: TICKETS[type].name,
    label: packLabel(qty),
    tier: tierLabel(qty),
    ticketNet, hotelNet, vatTicket, vatHotel,
    total: ticketNet + hotelNet + vatTicket + vatHotel,
  };
}

/* Upsell: mind. 30 % auf den bezahlten Preis pro Person, dann abgerundet auf den nächsten
   Preis auf ,99 im 10-€-Raster (z. B. 89 € → 59,99 €, 74,50 € → 49,99 €) */
function charm(cents) { return Math.max(99, Math.floor(cents / 1000) * 1000 - 1); }
function upsellQuote(type, origQty, n) {
  type = type === 'vip' ? 'vip' : 'basic';
  n = clampInt(n, 1, UPSELL_MAX, 1);
  const regular = perPerson(type, clampInt(origQty, 1, MAX_QTY, 1));
  const unit = charm(regular * (1 - UPSELL_DISCOUNT));
  const net = unit * n;
  const tax = vat(net, VAT_TICKET);
  return { type, n, regular, unit, net, vat: tax, total: net + tax, ticketName: TICKETS[type].name, unitGross: unit + vat(unit, VAT_TICKET), regularGross: regular + vat(regular, VAT_TICKET) };
}

/* Steuersätze in Stripe einmalig anlegen und wiederverwenden (exklusiv, d. h. "zzgl. MwSt.") */
const taxCache = {};
async function taxRate(pct) {
  const envId = process.env['STRIPE_TAX_RATE_' + pct];
  if (envId) return envId;
  if (taxCache[pct]) return taxCache[pct];
  const key = 'vs27_vat_' + pct;
  const list = await stripe('GET', '/tax_rates', { active: true, limit: 100 });
  const found = (list.data || []).find((r) => r.metadata && r.metadata.vs_key === key && !r.inclusive && Number(r.percentage) === pct);
  if (found) return (taxCache[pct] = found.id);
  const created = await stripe('POST', '/tax_rates', {
    display_name: 'MwSt.',
    description: pct + ' % MwSt. (' + (pct === VAT_HOTEL ? 'Übernachtung' : 'Tickets') + ')',
    percentage: pct,
    inclusive: false,
    country: 'DE',
    jurisdiction: 'DE',
    metadata: { vs_key: key },
  }, { idempotencyKey: 'taxrate_' + key });
  return (taxCache[pct] = created.id);
}

/* Ticket-Produkte in Stripe (einmal angelegt, wiederverwendet). Rabattcodes können so gezielt nur auf Tickets wirken, nie aufs Hotel. */
const prodCache = {};
async function ticketProduct(type) {
  type = type === 'vip' ? 'vip' : 'basic';
  const envId = process.env['STRIPE_PRODUCT_' + type.toUpperCase()];
  if (envId) return envId;
  if (prodCache[type]) return prodCache[type];
  const key = 'vs27_ticket_' + type;
  const list = await stripe('GET', '/products', { active: true, limit: 100 });
  const found = (list.data || []).find((p) => p.metadata && p.metadata.vs_key === key);
  if (found) return (prodCache[type] = found.id);
  const created = await stripe('POST', '/products', {
    name: EVENT.name + ' · ' + TICKETS[type].name + '-Ticket',
    description: EVENT.date + ' · ' + EVENT.place,
    metadata: { vs_key: key },
  }, { idempotencyKey: 'product_' + key });
  return (prodCache[type] = created.id);
}

module.exports = { ticketProduct, EVENT, TICKETS, HOTEL, VAT_TICKET, VAT_HOTEL, MAX_QTY, UPSELL_DISCOUNT, UPSELL_MAX, quote, upsellQuote, perPerson, packLabel, taxRate, clampInt };
