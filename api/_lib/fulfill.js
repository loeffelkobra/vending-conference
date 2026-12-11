/* Auslieferung an FULFILLMENT_WEBHOOK_URL (z. B. Zapier, verschickt die Ticket-Mails) */
async function deliver(payload) {
  console.log('[fulfill]', JSON.stringify({ kind: payload.kind, order: payload.order, qty: payload.qty, total: payload.total }));
  const url = process.env.FULFILLMENT_WEBHOOK_URL;
  if (!url) return;
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  if (!r.ok) throw new Error('fulfillment_webhook ' + r.status);
}
module.exports = { deliver };
