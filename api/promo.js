/*
 * GET /api/promo?code=...&type=basic|vip&qty=2&hotel=1&rooms=1
 * Prüft einen Rabattcode für die Vorschau im Checkout. Der echte Rabatt wird in /api/checkout
 * erneut geprüft und von Stripe angewendet.
 */
const { configured, send } = require('./_lib/stripe');
const P = require('./_lib/pricing');
const R = require('./_lib/promo');
const D = require('./_lib/direct');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed' });
  if (!configured()) return send(res, 503, { error: 'not_configured' });
  const u = new URL(req.url, 'http://x').searchParams;
  const q = P.quote({ type: u.get('type'), qty: u.get('qty'), hotel: u.get('hotel') === '1' || u.get('hotel') === 'true', rooms: u.get('rooms') });
  try {
    const pc = await R.findPromo(u.get('code'));
    if (!pc) return send(res, 200, { valid: false, message: 'Dieser Code ist ungültig oder abgelaufen.' });
    if (!R.applies(pc, q.type)) return send(res, 200, { valid: false, message: 'Dieser Code gilt ' + R.SCOPE_LABEL[R.scopeOf(pc)] + '.' });
    if (!(await D.promoAvailable(pc))) return send(res, 200, { valid: false, message: 'Dieser Code ist bereits vollständig eingelöst.' });
    const w = R.withPromo(q, pc);
    return send(res, 200, { valid: true, code: pc.code, label: R.label(pc), kind: pc.coupon.percent_off ? 'percent' : 'amount',
      value: pc.coupon.percent_off || pc.coupon.amount_off, scope: R.scopeOf(pc), discount: w.discount, total: w.total, vatTicket: w.vatTicket });
  } catch (e) {
    console.error('[promo]', e.status, e.message);
    return send(res, 502, { error: 'stripe_error' });
  }
};
