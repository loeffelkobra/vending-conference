/* Minimaler Supabase-REST-Client (PostgREST) ohne npm-Pakete. Nur serverseitig mit Service-Role-/Secret-Key. */
function sbConfigured() {
  return !!(process.env.SUPABASE_URL && (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY));
}

async function sb(method, path, body, prefer) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (/^eyJ/.test(key)) headers.Authorization = 'Bearer ' + key; /* alter JWT-Key */
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(process.env.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/' + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) { const e = new Error('Supabase ' + res.status + ': ' + text.slice(0, 200)); e.status = res.status; throw e; }
  return text ? JSON.parse(text) : null;
}

module.exports = { sb, sbConfigured };
