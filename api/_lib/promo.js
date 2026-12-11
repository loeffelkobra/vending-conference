/*
 * Rabattcodes. Quelle der Wahrheit ist Stripe (Coupon + Promotion Code), verwaltet über /admin.
 * Es gelten nur Codes, die über das Admin-Dashboard angelegt wurden (Coupon-Metadaten vs27=1).
 * Rabatte wirken nur auf Tickets, nie auf die Übernachtung.
 */
const { stripe } = require('./stripe');
const P = require('./pricing');

const CODE_RE = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;
const norm = (c) => String(c || '').trim().toUpperCase();
const SCOPE_LABEL = { all: 'alle Tickets', basic: 'nur Basic-Tickets', vip: 'nur VIP-Tickets' };

function usable(pc) {
  const now = Date.now() / 1000;
  const c = pc && pc.coupon;
  if (!pc || !pc.active || !c || c.valid === false) return false;
  if (!c.metadata || c.metadata.vs27 !== '1') return false;
  if (pc.expires_at && pc.expires_at <= now) return false;
  if (pc.max_redemptions && pc.times_redeemed >= pc.max_redemptions) return false;
  return true;
}

async function findPromo(code) {
  code = norm(code);
  if (!CODE_RE.test(code)) return null;
  const r = await stripe('GET', '/promotion_codes', { code, active: true, limit: 10, expand: ['data.coupon'] });
  return (r.data || []).find((pc) => norm(pc.code) === code && usable(pc)) || null;
}

const scopeOf = (pc) => (pc.coupon.metadata && pc.coupon.metadata.vs_scope) || 'all';
const applies = (pc, type) => scopeOf(pc) === 'all' || scopeOf(pc) === type;

function label(pc) {
  const c = pc.coupon;
  if (c.percent_off) return '−' + String(c.percent_off).replace('.', ',') + ' %';
  return '−' + (c.amount_off / 100).toLocaleString('de-DE', { minimumFractionDigits: c.amount_off % 100 ? 2 : 0 }) + ' €';
}

/* Rabatt (netto, Cent) auf die Tickets einer Bestellung */
function discountNet(pc, q) {
  if (!pc || !applies(pc, q.type)) return 0;
  const c = pc.coupon;
  if (c.percent_off) return Math.round((q.ticketNet * c.percent_off) / 100);
  if (c.amount_off) return Math.min(c.amount_off, q.ticketNet);
  return 0;
}

function withPromo(q, pc) {
  const d = discountNet(pc, q);
  const tn = q.ticketNet - d;
  const vt = Math.round((tn * P.VAT_TICKET) / 100);
  return Object.assign({}, q, { discount: d, vatTicket: vt, total: tn + q.hotelNet + vt + q.vatHotel });
}

function view(pc) {
  const c = pc.coupon || {};
  return {
    id: pc.id, code: pc.code, active: !!pc.active && c.valid !== false, label: label(pc),
    kind: c.percent_off ? 'percent' : 'amount', value: c.percent_off || c.amount_off || 0,
    scope: scopeOf(pc), scopeLabel: SCOPE_LABEL[scopeOf(pc)] || 'alle Tickets',
    used: pc.times_redeemed || 0, max: pc.max_redemptions || null, expires_at: pc.expires_at || null, created: pc.created || null,
  };
}

module.exports = { CODE_RE, norm, findPromo, applies, label, discountNet, withPromo, view, scopeOf, SCOPE_LABEL };
