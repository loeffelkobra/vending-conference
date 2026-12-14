/*
 * Staging/Preview: Die neue Event-Seite (entwurf-summit-2027) ist dort die Startseite "/".
 * Production (summit.spaetimat.com) zeigt weiter die bisherige index.html.
 * Läuft nur für "/" (siehe matcher). Für den Launch: diese Datei löschen und die Seite als index.html übernehmen.
 */
export const config = { matcher: '/' };

export default function middleware(request) {
  const host = (request.headers.get('host') || '').toLowerCase();
  const isProd = process.env.VERCEL_ENV === 'production' || /^(www\.)?summit\.spaetimat\.com$/.test(host);
  if (isProd) return;
  const url = new URL('/entwurf-summit-2027', request.url);
  return new Response(null, { headers: { 'x-middleware-rewrite': url.toString() } });
}
