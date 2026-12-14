/* Auslieferung an FULFILLMENT_WEBHOOK_URL (z. B. Zapier, verschickt die Ticket-Mails) */
async function deliver(payload) {
  console.log('[fulfill]', JSON.stringify({ kind: payload.kind, order: payload.order, qty: payload.qty, total: payload.total }));
  const url = process.env.FULFILLMENT_WEBHOOK_URL;
  if (!url) { console.warn('[fulfill] FULFILLMENT_WEBHOOK_URL ist nicht gesetzt – nichts an Zapier gesendet'); return { skipped: true }; }
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  console.log('[fulfill] Zapier antwortet', r.status);
  if (!r.ok) throw new Error('fulfillment_webhook ' + r.status);
  return { status: r.status };
}
module.exports = { deliver };
