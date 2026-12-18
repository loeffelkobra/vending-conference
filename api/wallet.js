/*
 * GET /api/wallet?session_id=cs_...[&t=2]   bzw.  /api/wallet?o=<token>[&t=2] (Überweisung / 0 €)
 * Apple-Wallet-Ticket(s) einer Bestellung. Ohne t: alle Tickets (ab 2 Tickets als .pkpasses-Bündel).
 * Die Stripe-Session-ID dient wie auf der Danke-Seite als Zugangsschlüssel.
 */
const { configured, siteUrl } = require('./_lib/stripe');
const { validSid, loadSession, summarize } = require('./_lib/order');
const { ticketsCurrent, orderFlags } = require('./_lib/tickets');
const D = require('./_lib/direct');
const { walletConfigured, buildBundle } = require('./_lib/wallet');

function page(res, status, title, text) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end('<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + '</title>'
    + '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#15110E;color:#fff;font:16px/1.5 system-ui,-apple-system,sans-serif;padding:24px;box-sizing:border-box}'
    + 'div{max-width:420px;text-align:center}h1{font-size:22px;margin:0 0 8px}p{color:#C9C2BC;margin:0 0 18px}a{color:#FF8A3D;font-weight:600}</style></head>'
    + '<body><div><h1>' + title + '</h1><p>' + text + '</p><a href="javascript:history.back()">Zurück</a></div></body></html>');
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return page(res, 405, 'Nicht erlaubt', 'Bitte den Link aus der Bestellung verwenden.');
  if (!walletConfigured()) return page(res, 503, 'Apple Wallet folgt in Kürze', 'Dein Ticket hast du schon als PDF und per E-Mail. Den QR-Code kannst du beim Einlass einfach auf dem Handy zeigen.');
  const url = new URL(req.url, 'http://x');
  const sid = url.searchParams.get('session_id');
  const only = parseInt(url.searchParams.get('t'), 10);
  const token = url.searchParams.get('o');
  if (!validSid(sid) && !D.validToken(token)) return page(res, 400, 'Link ungültig', 'Bitte öffne den Link aus deiner Bestellbestätigung.');
  try {
    let o, thanks;
    if (D.validToken(token)) {
      const row = await D.byToken(token);
      if (!row) return page(res, 404, 'Bestellung nicht gefunden', 'Bitte öffne den Link aus deiner Bestellbestätigung.');
      o = D.summarizeRow(row, await D.ticketRows(row.order_no));
      thanks = siteUrl(req) + '/entwurf-danke?o=' + token;
    } else {
      if (!configured()) return page(res, 503, 'Apple Wallet folgt in Kürze', 'Dein Ticket hast du schon als PDF und per E-Mail.');
      const s = await loadSession(sid);
      if (s.status !== 'complete') return page(res, 404, 'Bestellung nicht gefunden', 'Diese Bestellung ist noch nicht abgeschlossen.');
      o = summarize(s);
      o.cancelled = !!(await orderFlags(o.order)).cancelled;
      thanks = siteUrl(req) + '/entwurf-danke?session_id=' + s.id;
    }
    if (o.cancelled) return page(res, 410, 'Bestellung storniert', 'Diese Bestellung wurde storniert. Die Tickets sind nicht mehr gültig.');
    const all = await ticketsCurrent(o);
    const valid = all.filter((t) => !t.cancelled);
    const list = only ? valid.filter((t) => t.idx === only) : valid;
    if (!list.length) return page(res, 404, 'Ticket nicht gefunden', 'Dieses Ticket gibt es in der Bestellung nicht.');
    const b = buildBundle(o, list, all.length, { thanks });
    const name = 'VendingSummit2027-' + o.order + (list.length === 1 ? '-Ticket-' + list[0].idx : '') + '.' + b.ext;
    res.statusCode = 200;
    res.setHeader('Content-Type', b.type);
    res.setHeader('Content-Disposition', 'attachment; filename="' + name + '"');
    res.setHeader('Cache-Control', 'no-store');
    return res.end(b.data);
  } catch (e) {
    console.error('[wallet]', e.status || '', e.message);
    return page(res, 502, 'Das hat gerade nicht geklappt', 'Bitte versuche es in einer Minute noch einmal. Dein Ticket hast du auch als PDF und per E-Mail.');
  }
};
