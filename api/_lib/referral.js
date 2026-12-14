/*
 * Empfehlungscodes: Jede Bestellung bekommt einen eigenen Code (Vorname + Ziffern der Bestellnummer, z. B. LUKAS014).
 * Der Code ist ein echter Stripe-Promotion-Code auf einem gemeinsamen Coupon (25 % auf Tickets, nie aufs Hotel).
 * Er wird beim ersten Laden der Danke-Seite bzw. im Webhook angelegt (idempotent) und am PaymentIntent gemerkt.
 */
const { stripe } = require('./stripe');
const P = require('./pricing');

const REF_PERCENT = 25;
const COUPON_ID = 'vs27-ref-' + REF_PERCENT;

/* Vorname -> Großbuchstaben ohne Umlaute/Sonderzeichen, max. 8 Zeichen */
function namePart(first) {
  const s = String(first || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'SS').replace(/[^A-Za-z]/g, '').toUpperCase();
  return s.slice(0, 8) || 'VS';
}

/* Kandidaten in fester Reihenfolge, damit derselbe Auftrag immer denselben Code bekommt */
function candidates(first, order) {
  const n = namePart(first), d = String(order || '').replace(/\D/g, '').slice(-6);
  return [n + d.slice(-3), n + d.slice(-4), n + d].filter((c, i, a) => a.indexOf(c) === i);
}

let couponReady = null;
async function ensureCoupon() {
  if (couponReady) return couponReady;
  couponReady = (async () => {
    try {
      const c = await stripe('GET', '/coupons/' + COUPON_ID, {});
      if (c && c.valid !== false) return c.id;
    } catch (e) {
      if (e.status !== 404) throw e;
    }
    const products = [await P.ticketProduct('basic'), await P.ticketProduct('vip')];
    const c = await stripe('POST', '/coupons', {
      id: COUPON_ID, percent_off: REF_PERCENT, duration: 'once', name: 'Empfehlung ' + REF_PERCENT + ' % · Vending Summit',
      applies_to: { products }, metadata: { vs27: '1', vs_scope: 'all', vs_ref: '1' },
    }, { idempotencyKey: 'coupon_' + COUPON_ID });
    return c.id;
  })().catch((e) => { couponReady = null; throw e; });
  return couponReady;
}

/* Code für eine Bestellung holen oder anlegen. o = summarize(session), s = Session (mit payment_intent expand) */
async function ensureRefCode(o, s) {
  if (!o || !o.order) return null;
  const pi = s && s.payment_intent && typeof s.payment_intent === 'object' ? s.payment_intent : null;
  if (pi && pi.metadata && pi.metadata.ref_code) return pi.metadata.ref_code;
  const coupon = await ensureCoupon();
  let code = null;
  for (const c of candidates(o.first, o.order)) {
    const r = await stripe('GET', '/promotion_codes', { code: c, limit: 10 });
    const list = r.data || [];
    const mine = list.find((pc) => pc.metadata && pc.metadata.vs_ref_order === o.order);
    if (mine) { code = mine.code; break; }
    if (list.length) continue; /* gehört schon jemand anderem */
    const pc = await stripe('POST', '/promotion_codes', {
      coupon, code: c,
      metadata: { vs27: '1', vs_ref: '1', vs_ref_order: o.order, vs_ref_name: (o.first + ' ' + o.last).trim().slice(0, 100) },
    }, { idempotencyKey: 'ref_' + o.order + '_' + c });
    code = pc.code;
    break;
  }
  if (code && pi) await stripe('POST', '/payment_intents/' + pi.id, { metadata: { ref_code: code } }).catch(() => {});
  return code;
}

const isRefPromo = (pc) => !!(pc && ((pc.metadata && pc.metadata.vs_ref === '1') || (pc.coupon && pc.coupon.metadata && pc.coupon.metadata.vs_ref === '1')));

module.exports = { REF_PERCENT, COUPON_ID, namePart, candidates, ensureRefCode, isRefPromo };
