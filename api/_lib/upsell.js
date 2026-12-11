/* Gemeinsame Logik für den Nachkauf (Upsell) */
const { stripe } = require('./stripe');

/* Upsell-Status an der ursprünglichen Zahlung vermerken (Stripe-Metadaten = unsere "Datenbank") */
async function markOriginal(origSession, data) {
  const pi = origSession.payment_intent;
  const piId = pi && (typeof pi === 'object' ? pi.id : pi);
  if (!piId) return;
  await stripe('POST', '/payment_intents/' + piId, { metadata: data });
}

/* Upsell über separaten Checkout bezahlt -> Original markieren. Gibt true zurück, wenn etwas geändert wurde. */
async function markUpsellFromSession(upSid, origSid) {
  const up = await stripe('GET', '/checkout/sessions/' + upSid, {});
  const m = up.metadata || {};
  if (m.kind !== 'upsell' || m.parent_session !== origSid) return false;
  if (up.payment_status !== 'paid') return false;
  const orig = await stripe('GET', '/checkout/sessions/' + origSid, { expand: ['payment_intent'] });
  const pim = (orig.payment_intent && orig.payment_intent.metadata) || {};
  if (pim.upsell_status === 'paid' && pim.upsell_ref === upSid) return false;
  await markOriginal(orig, { upsell_status: 'paid', upsell_qty: m.qty, upsell_total: String(up.amount_total), upsell_ref: upSid });
  return true;
}

module.exports = { markOriginal, markUpsellFromSession };
