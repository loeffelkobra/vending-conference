/*
 * Apple Wallet: .pkpass (ein Ticket) bzw. .pkpasses (mehrere Tickets) erzeugen und signieren.
 *
 * Umgebungsvariablen (Vercel):
 *   APPLE_PASS_TYPE_ID      z. B. pass.com.spaetimat.summit   (Apple Developer > Identifiers > Pass Type IDs)
 *   APPLE_TEAM_ID           10-stellige Team-ID aus dem Apple-Developer-Konto
 *   APPLE_PASS_P12          Pass-Zertifikat samt Schlüssel als .p12, base64-kodiert
 *   APPLE_PASS_P12_PASSWORD Passwort der .p12 (falls gesetzt)
 *   oder statt der .p12:    APPLE_PASS_CERT + APPLE_PASS_KEY (PEM, gern auch base64-kodiert)
 * Das Apple-Zwischenzertifikat (WWDR G4) ist in wallet-assets.js enthalten.
 */
const crypto = require('crypto');
/* node-forge erst bei Bedarf laden: hält den Kaltstart von /api/order und dem Webhook klein */
let _forge = null;
const F = () => _forge || (_forge = require('node-forge'));
const A = require('./wallet-assets');

const EVENT = {
  name: 'Vending Summit 2027', date: '12.06.2027', dateLong: 'Samstag, 12. Juni 2027', entry: 'ab 8:30 Uhr',
  place: 'Düpow', address: 'Dorfstraße 80/81, 19348 Düpow', start: '2027-06-12T08:30:00+02:00', end: '2027-06-12T18:30:00+02:00',
};

function walletConfigured() {
  const e = process.env;
  return !!(e.APPLE_PASS_TYPE_ID && e.APPLE_TEAM_ID && (e.APPLE_PASS_P12 || (e.APPLE_PASS_CERT && e.APPLE_PASS_KEY)));
}

/* PEM direkt oder base64-kodiert akzeptieren */
const pem = (v) => (/-----BEGIN/.test(v) ? v : Buffer.from(String(v).replace(/\s/g, ''), 'base64').toString('utf8')).replace(/\\n/g, '\n');

let signer = null;
function loadSigner() {
  if (signer) return signer;
  const forge = F();
  const e = process.env;
  let cert, key;
  if (e.APPLE_PASS_P12) {
    const der = forge.util.decode64(String(e.APPLE_PASS_P12).replace(/\s/g, ''));
    const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(der), false, e.APPLE_PASS_P12_PASSWORD || '');
    const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || []).map((b) => b.cert).filter(Boolean);
    const keys = (p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] || [])
      .concat(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] || []).map((b) => b.key).filter(Boolean);
    /* Das Pass-Zertifikat ist das, dessen Betreff die Pass-Type-ID enthält (nicht das WWDR) */
    cert = certs.find((c) => (c.subject.getField('UID') || {}).value === e.APPLE_PASS_TYPE_ID) || certs.find((c) => !/Worldwide Developer/.test((c.subject.getField('CN') || {}).value || '')) || certs[0];
    key = keys[0];
  } else {
    cert = forge.pki.certificateFromPem(pem(e.APPLE_PASS_CERT));
    key = forge.pki.privateKeyFromPem(pem(e.APPLE_PASS_KEY));
  }
  if (!cert || !key) throw new Error('Wallet-Zertifikat oder Schlüssel fehlt');
  const wwdr = forge.pki.certificateFromAsn1(forge.asn1.fromDer(forge.util.decode64(A.wwdrG4)));
  signer = { cert, key, wwdr };
  return signer;
}

/* PKCS#7 detached signature über manifest.json (so verlangt es Apple) */
function sign(manifest) {
  const { cert, key, wwdr } = loadSigner();
  const forge = F();
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(manifest.toString('binary'));
  p7.addCertificate(cert);
  p7.addCertificate(wwdr);
  p7.addSigner({
    key, certificate: cert, digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() },
    ],
  });
  p7.sign({ detached: true });
  return Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), 'binary');
}

/* ---------- ZIP (unkomprimiert, reicht für Wallet) ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zip(files) {
  const parts = [], central = [];
  let off = 0;
  for (const [name, data] of files) {
    const nb = Buffer.from(name, 'utf8'), crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nb.length, 26); lh.writeUInt16LE(0, 28);
    parts.push(lh, nb, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(0, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    central.push(ch, nb);
    off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat(parts.concat([cd, end]));
}

/* ---------- Pass ---------- */
function passJson(o, t, total, links) {
  const vip = o.type === 'vip';
  const back = [
    { key: 'order', label: 'Bestellung', value: o.order },
    { key: 'code', label: 'Einlass-Code', value: t.code },
    { key: 'when', label: 'Wann', value: EVENT.dateLong + ', Einlass ' + EVENT.entry },
    { key: 'where', label: 'Wo', value: EVENT.address },
    { key: 'help', label: 'Fragen?', value: 'service@spaetimat.com · +49 152 27872000' },
  ];
  if (links && links.thanks) back.push({ key: 'link', label: 'Deine Bestellung', value: links.thanks, attributedValue: '<a href="' + links.thanks + '">Bestellung öffnen</a>' });
  return {
    formatVersion: 1,
    passTypeIdentifier: process.env.APPLE_PASS_TYPE_ID,
    teamIdentifier: process.env.APPLE_TEAM_ID,
    serialNumber: t.code,
    organizationName: 'SpätiMat GmbH',
    description: (vip ? 'VIP' : 'Basic') + '-Ticket ' + EVENT.name,
    backgroundColor: 'rgb(21,17,14)',
    foregroundColor: 'rgb(255,255,255)',
    labelColor: vip ? 'rgb(216,169,75)' : 'rgb(255,138,61)',
    relevantDate: EVENT.start,
    expirationDate: '2027-06-13T06:00:00+02:00',
    barcodes: [{ format: 'PKBarcodeFormatQR', message: t.code, messageEncoding: 'iso-8859-1', altText: t.code }],
    barcode: { format: 'PKBarcodeFormatQR', message: t.code, messageEncoding: 'iso-8859-1', altText: t.code },
    eventTicket: {
      headerFields: [{ key: 'type', label: 'TICKET', value: vip ? 'VIP' : 'Basic' }],
      primaryFields: [{ key: 'name', label: 'TEILNEHMER', value: t.label || t.name || (o.first + ' ' + o.last).trim() }],
      secondaryFields: [
        { key: 'date', label: 'DATUM', value: EVENT.date },
        { key: 'entry', label: 'EINLASS', value: EVENT.entry },
        { key: 'place', label: 'ORT', value: EVENT.place, textAlignment: 'PKTextAlignmentRight' },
      ],
      auxiliaryFields: [
        { key: 'event', label: 'EVENT', value: EVENT.name },
        { key: 'no', label: 'TICKET', value: t.idx + ' von ' + total, textAlignment: 'PKTextAlignmentRight' },
      ],
      backFields: back,
    },
  };
}

function buildPass(o, t, total, links) {
  const files = [['pass.json', Buffer.from(JSON.stringify(passJson(o, t, total, links)), 'utf8')]];
  Object.keys(A.images).forEach((n) => files.push([n, Buffer.from(A.images[n], 'base64')]));
  const manifest = {};
  files.forEach(([n, d]) => { manifest[n] = crypto.createHash('sha1').update(d).digest('hex'); });
  const mbuf = Buffer.from(JSON.stringify(manifest), 'utf8');
  files.push(['manifest.json', mbuf], ['signature', sign(mbuf)]);
  return zip(files);
}

/* Mehrere Tickets: .pkpasses-Bündel (iOS 15+), Wallet bietet "Alle hinzufügen" an */
function buildBundle(o, tickets, total, links) {
  if (tickets.length === 1) return { data: buildPass(o, tickets[0], total, links), type: 'application/vnd.apple.pkpass', ext: 'pkpass' };
  const files = tickets.map((t) => ['ticket-' + t.idx + '.pkpass', buildPass(o, t, total, links)]);
  return { data: zip(files), type: 'application/vnd.apple.pkpasses', ext: 'pkpasses' };
}

module.exports = { walletConfigured, buildPass, buildBundle, passJson, zip, crc32, _reset: () => { signer = null; } };
