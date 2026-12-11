/*
 * Minimaler Stripe-Client ohne npm-Abhängigkeiten (Vercel Node-Funktion, fetch ist eingebaut).
 * Der geheime Schlüssel kommt ausschließlich aus der Vercel-Umgebungsvariable STRIPE_SECRET_KEY.
 */
const crypto = require('crypto');

const API = 'https://api.stripe.com/v1';
const API_VERSION = '2024-06-20';

class StripeError extends Error {
  constructor(status, body) {
    const e = (body && body.error) || {};
    super(e.message || 'Stripe-Fehler ' + status);
    this.status = status;
    this.type = e.type;
    this.code = e.code;
    this.decline_code = e.decline_code;
    this.payment_intent = e.payment_intent;
    this.raw = e;
  }
}

function configured() {
  return /^(sk|rk)_(test|live)_/.test(process.env.STRIPE_SECRET_KEY || '');
}

function isLive() {
  return /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY || '');
}

/* Verschachtelte Objekte/Arrays in Stripes Formular-Kodierung: a[b][0][c]=1 */
function encode(value, prefix, out) {
  out = out || [];
  if (value === undefined || value === null) return out;
  if (Array.isArray(value)) {
    value.forEach((v, i) => encode(v, prefix + '[' + i + ']', out));
  } else if (typeof value === 'object') {
    Object.keys(value).forEach((k) => encode(value[k], prefix ? prefix + '[' + k + ']' : k, out));
  } else {
    out.push(encodeURIComponent(prefix) + '=' + encodeURIComponent(String(value)));
  }
  return out;
}

async function stripe(method, path, params, opts) {
  opts = opts || {};
  if (!configured()) throw new StripeError(500, { error: { message: 'STRIPE_SECRET_KEY fehlt', code: 'not_configured' } });
  const headers = {
    Authorization: 'Bearer ' + process.env.STRIPE_SECRET_KEY,
    'Stripe-Version': API_VERSION,
  };
  let url = API + path;
  let body;
  const qs = encode(params || {}, '').join('&');
  if (method === 'GET') {
    if (qs) url += (url.includes('?') ? '&' : '?') + qs;
  } else {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = qs;
    if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  }
  const res = await fetch(url, { method, headers, body });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch (e) { json = { error: { message: text.slice(0, 200) } }; }
  if (!res.ok) throw new StripeError(res.status, json);
  return json;
}

/* Stripe-Signatur prüfen (Header "Stripe-Signature": t=...,v1=...) */
function verifyWebhook(rawBody, header, secret, toleranceSec) {
  if (!header || !secret) return false;
  const parts = {};
  header.split(',').forEach((p) => {
    const i = p.indexOf('=');
    const k = p.slice(0, i).trim();
    (parts[k] = parts[k] || []).push(p.slice(i + 1).trim());
  });
  const t = parts.t && parts.t[0];
  const sigs = parts.v1 || [];
  if (!t || !sigs.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > (toleranceSec || 300)) return false;
  const expected = crypto.createHmac('sha256', secret).update(t + '.' + rawBody, 'utf8').digest('hex');
  const a = Buffer.from(expected, 'hex');
  return sigs.some((s) => {
    const b = Buffer.from(s, 'hex');
    return b.length === a.length && crypto.timingSafeEqual(a, b);
  });
}

/* ---------- kleine HTTP-Helfer für Vercel-Funktionen ---------- */

/* Rohdaten zuerst aus dem Stream lesen (req.body nicht anfassen, sonst parst Vercel ihn vorab) */
async function rawBody(req) {
  const chunks = [];
  if (!req.readableEnded) {
    for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  }
  if (chunks.length) return Buffer.concat(chunks).toString('utf8');
  const b = req.body;
  if (typeof b === 'string') return b;
  if (Buffer.isBuffer(b)) return b.toString('utf8');
  if (b && typeof b === 'object') return JSON.stringify(b, null, 2);
  return '';
}

async function jsonBody(req) {
  const raw = await rawBody(req);
  try { return raw ? JSON.parse(raw) : {}; } catch (e) { return {}; }
}

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function siteUrl(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, '');
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'summit.spaetimat.com';
  const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  return proto + '://' + host;
}

module.exports = { stripe, StripeError, configured, isLive, verifyWebhook, rawBody, jsonBody, send, siteUrl, encode };
