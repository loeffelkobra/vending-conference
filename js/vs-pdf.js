/*
 * Vending Summit 2027: PDF-Erzeugung im Browser (ohne Bibliothek).
 * VSPDF.proforma(order) -> Proforma-Rechnung, VSPDF.tickets(order) -> alle Tickets mit QR-Code.
 * QR-Codes über js/qrcode.js (qrcode-generator, MIT).
 */
(function (root) {
  'use strict';

  var SELLER = {
    name: 'SpätiMat GmbH',
    street: 'Dorfstraße 80/81',
    city: '19348 Perleberg',
    country: 'Deutschland',
    phone: '+49 152 27872000',
    mail: 'service@spaetimat.com',
    web: 'summit.spaetimat.com',
    register: 'Amtsgericht Neuruppin, HRB 13199',
    ceo: 'Till Rüdiger-Gottschalk',
    vatId: '' /* USt-IdNr. hier eintragen, dann erscheint sie im Fuß */
  };
  var EVENT = { name: 'Vending Summit 2027', date: '12.06.2027', dateLong: 'Samstag, 12. Juni 2027', entry: 'ab 8:30 Uhr', place: 'Dorfstraße 80/81, 19348 Düpow' };

  var WR = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500], WB = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];
  var MAP = { 8364: 128, 8222: 132, 8220: 147, 8221: 148, 8211: 150, 8212: 151, 8226: 149, 8230: 133, 8217: 146, 8216: 145, 8722: 45, 160: 32, 8201: 32, 8239: 32 };

  function code(ch) { var c = ch.charCodeAt(0); if (MAP[c] !== undefined) return MAP[c]; return c > 255 ? 63 : c; }
  function esc(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = code(s[i]);
      if (c < 32) continue;
      if (c === 40 || c === 41 || c === 92) out += '\\' + String.fromCharCode(c);
      else if (c < 128) out += String.fromCharCode(c);
      else out += '\\' + ('00' + c.toString(8)).slice(-3);
    }
    return out;
  }
  function textW(s, size, bold) {
    var t = bold ? WB : WR, w = 0;
    for (var i = 0; i < s.length; i++) { var c = code(s[i]); if (c >= 32) w += t[c - 32] || 556; }
    return (w * size) / 1000;
  }
  function rgb(hex) {
    hex = hex.replace('#', '');
    return [0, 2, 4].map(function (i) { return (parseInt(hex.substr(i, 2), 16) / 255).toFixed(3); }).join(' ');
  }
  var n2 = function (v) { return (Math.round(v * 100) / 100).toString(); };

  function Doc() { this.pages = []; this.W = 595.28; this.H = 841.89; }
  Doc.prototype.page = function () { this.c = []; this.pages.push(this.c); return this; };
  Doc.prototype.y = function (y) { return n2(this.H - y); };
  Doc.prototype.rect = function (x, y, w, h, o) {
    o = o || {};
    var c = this.c, r = Math.min(o.r || 0, w / 2, h / 2), Y = this.H - y - h;
    if (o.fill) c.push(rgb(o.fill) + ' rg');
    if (o.stroke) c.push(rgb(o.stroke) + ' RG ' + n2(o.lw || 1) + ' w');
    if (!r) c.push([x, Y, w, h].map(n2).join(' ') + ' re');
    else {
      var k = 0.5523 * r, x2 = x + w, y2 = Y + h;
      c.push(n2(x + r) + ' ' + n2(Y) + ' m', n2(x2 - r) + ' ' + n2(Y) + ' l',
        [x2 - r + k, Y, x2, Y + r - k, x2, Y + r].map(n2).join(' ') + ' c', n2(x2) + ' ' + n2(y2 - r) + ' l',
        [x2, y2 - r + k, x2 - r + k, y2, x2 - r, y2].map(n2).join(' ') + ' c', n2(x + r) + ' ' + n2(y2) + ' l',
        [x + r - k, y2, x, y2 - r + k, x, y2 - r].map(n2).join(' ') + ' c', n2(x) + ' ' + n2(Y + r) + ' l',
        [x, Y + r - k, x + r - k, Y, x + r, Y].map(n2).join(' ') + ' c', 'h');
    }
    c.push(o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S');
    return this;
  };
  Doc.prototype.circle = function (cx, cy, r, fill) {
    var k = 0.5523 * r, Y = this.H - cy, c = this.c;
    c.push(rgb(fill) + ' rg', n2(cx + r) + ' ' + n2(Y) + ' m',
      [cx + r, Y + k, cx + k, Y + r, cx, Y + r].map(n2).join(' ') + ' c', [cx - k, Y + r, cx - r, Y + k, cx - r, Y].map(n2).join(' ') + ' c',
      [cx - r, Y - k, cx - k, Y - r, cx, Y - r].map(n2).join(' ') + ' c', [cx + k, Y - r, cx + r, Y - k, cx + r, Y].map(n2).join(' ') + ' c', 'f');
    return this;
  };
  Doc.prototype.line = function (x1, y1, x2, y2, o) {
    o = o || {};
    this.c.push(rgb(o.color || '#E4E4E8') + ' RG ' + n2(o.lw || 0.8) + ' w ' + (o.dash ? '[' + o.dash.join(' ') + '] 0 d ' : '[] 0 d ') +
      n2(x1) + ' ' + this.y(y1) + ' m ' + n2(x2) + ' ' + this.y(y2) + ' l S [] 0 d');
    return this;
  };
  Doc.prototype.text = function (x, y, s, o) {
    o = o || {};
    s = String(s == null ? '' : s);
    var size = o.size || 10, bold = !!o.bold;
    if (o.maxW) while (s.length > 3 && textW(s, size, bold) > o.maxW) s = s.slice(0, -2) + '…';
    var w = textW(s, size, bold);
    if (o.align === 'right') x -= w; else if (o.align === 'center') x -= w / 2;
    var cs = o.spacing ? n2(o.spacing) + ' Tc ' : '';
    this.c.push('BT ' + rgb(o.color || '#111113') + ' rg /' + (bold ? 'F2' : 'F1') + ' ' + n2(size) + ' Tf ' + cs + n2(x) + ' ' + this.y(y) + ' Td (' + esc(s) + ') Tj ' + (o.spacing ? '0 Tc ' : '') + 'ET');
    return w;
  };
  Doc.prototype.wrap = function (x, y, s, o) {
    var words = String(s).split(' '), line = '', lh = o.lh || (o.size || 10) * 1.4;
    for (var i = 0; i < words.length; i++) {
      var t = line ? line + ' ' + words[i] : words[i];
      if (textW(t, o.size || 10, o.bold) > o.maxW && line) { this.text(x, y, line, o); y += lh; line = words[i]; } else line = t;
    }
    if (line) { this.text(x, y, line, o); y += lh; }
    return y;
  };
  Doc.prototype.qr = function (x, y, size, data, color) {
    var Q = root.qrcode || (typeof require === 'function' ? require('./qrcode.js') : null);
    if (!Q) return;
    var q = Q(0, 'M'); q.addData(data); q.make();
    var n = q.getModuleCount(), m = size / n, c = this.c;
    c.push(rgb(color || '#111113') + ' rg');
    for (var r = 0; r < n; r++) {
      var start = -1;
      for (var col = 0; col <= n; col++) {
        var dark = col < n && q.isDark(r, col);
        if (dark && start < 0) start = col;
        if (!dark && start >= 0) { c.push([x + start * m, this.H - y - (r + 1) * m, (col - start) * m + 0.05, m + 0.05].map(n2).join(' ') + ' re'); start = -1; }
      }
    }
    c.push('f');
  };
  Doc.prototype.output = function (title) {
    var objs = [], self = this;
    var kids = this.pages.map(function (_, i) { return (5 + i * 2) + ' 0 R'; }).join(' ');
    objs.push('<< /Type /Catalog /Pages 2 0 R >>');
    objs.push('<< /Type /Pages /Kids [' + kids + '] /Count ' + this.pages.length + ' >>');
    objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    this.pages.forEach(function (c, i) {
      var stream = c.join('\n');
      objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + self.W + ' ' + self.H + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + (6 + i * 2) + ' 0 R >>');
      objs.push('<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
    });
    objs.push('<< /Title (' + esc(title || 'Vending Summit 2027') + ') /Producer (summit.spaetimat.com) >>');
    var out = '%PDF-1.4\n', offs = [];
    objs.forEach(function (o, i) { offs.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var x = out.length;
    out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map(function (o) { return ('000000000' + o).slice(-10) + ' 00000 n \n'; }).join('');
    out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R /Info ' + objs.length + ' 0 R >>\nstartxref\n' + x + '\n%%EOF';
    return out;
  };

  /* ---------- Hilfen ---------- */
  var eur = function (n) { return Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'; };
  var r2 = function (n) { return Math.round(n * 100) / 100; };
  function today() { var d = new Date(); return ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + d.getFullYear(); }
  function brand(d, x, y, dark) {
    d.rect(x, y, 26, 26, { fill: '#FF6200', r: 6 });
    d.text(x + 6.5, y + 18.5, 'VS', { size: 11, bold: true, color: '#FFFFFF' });
    d.text(x + 34, y + 12, 'VENDING SUMMIT', { size: 11.5, bold: true, color: dark ? '#FFFFFF' : '#111113', spacing: 0.6 });
    d.text(x + 34, y + 24, '2027 · DIE AUTOMATENKONFERENZ', { size: 6.8, bold: true, color: '#FF6200', spacing: 0.9 });
  }

  /* ---------- Proforma-Rechnung ---------- */
  function proforma(o) {
    var d = new Doc().page(), L = 56, R = 539, ink = '#111113', mut = '#6E6E76', or = '#FF6200';
    d.rect(0, 0, d.W, 6, { fill: or });
    brand(d, L, 40);
    d.text(R, 54, 'PROFORMA-RECHNUNG', { size: 17, bold: true, align: 'right' });
    d.text(R, 69, 'Keine Rechnung im Sinne des § 14 UStG', { size: 7.5, color: mut, align: 'right' });

    /* Absender + Empfänger */
    d.text(L, 128, SELLER.name + ' · ' + SELLER.street + ' · ' + SELLER.city, { size: 7, color: mut });
    d.line(L, 132, L + 236, 132, { color: '#D6D6DC', lw: 0.5 });
    var y = 148, rec = [o.company, (o.first + ' ' + o.last).trim(), o.street, ((o.zip || '') + ' ' + (o.city || '')).trim(), o.country && o.country !== 'Deutschland' ? o.country : ''].filter(Boolean);
    rec.forEach(function (l, i) { d.text(L, y, l, { size: 10.5, bold: i === 0, maxW: 240 }); y += 14.5; });

    /* Kopfdaten */
    var info = [['Proforma-Nr.', 'PF-' + o.order], ['Bestellnummer', o.order], ['Datum', o.date || today()], ['Zahlungsziel', o.paid ? 'bereits bezahlt' : '14 Tage'], ['Kunde', o.email]];
    if (o.vatId) info.push(['USt-IdNr. Kunde', o.vatId]);
    var iy = 126;
    info.forEach(function (r) { d.text(340, iy, r[0], { size: 8.5, color: mut }); d.text(R, iy, r[1], { size: 8.5, bold: true, align: 'right', maxW: 130 }); iy += 14; });

    /* Einleitung */
    y = Math.max(y, iy) + 26;
    d.text(L, y, 'Deine Bestellung für den ' + EVENT.name, { size: 14, bold: true });
    y = d.wrap(L, y + 18, EVENT.dateLong + ', Einlass ' + EVENT.entry + ' · ' + EVENT.place + '. Vielen Dank für deine Anmeldung! Diese Proforma-Rechnung dient zur Zahlung bzw. zur Vorlage in deiner Buchhaltung. Die endgültige Rechnung erhältst du nach Zahlungseingang.', { size: 9, color: '#3B3B40', maxW: R - L, lh: 13 });

    /* Tabelle */
    y += 14;
    var cols = { pos: L + 10, desc: L + 34, qty: 352, unit: 420, vat: 462, tot: R - 10 };
    d.rect(L, y, R - L, 24, { fill: '#F4F4F6', r: 5 });
    [['Pos.', cols.pos], ['Beschreibung', cols.desc]].forEach(function (h) { d.text(h[1], y + 15.5, h[0], { size: 8, bold: true, color: mut }); });
    d.text(cols.qty, y + 15.5, 'Menge', { size: 8, bold: true, color: mut, align: 'right' });
    d.text(cols.unit, y + 15.5, 'Einzelpreis', { size: 8, bold: true, color: mut, align: 'right' });
    d.text(cols.vat, y + 15.5, 'MwSt.', { size: 8, bold: true, color: mut, align: 'right' });
    d.text(cols.tot, y + 15.5, 'Netto', { size: 8, bold: true, color: mut, align: 'right' });
    y += 24;
    var rows = [], tierTxt = o.qty >= 4 ? 'Team-Preis' : o.qty >= 2 ? 'Duo-Preis' : 'Einzelpreis';
    rows.push([o.tname + '-Ticket ' + EVENT.name, tierTxt + ' · ' + EVENT.date + ', Düpow', o.qty, o.tnet / o.qty, '19 %', o.tnet]);
    if (o.disc) rows.push(['Rabattcode ' + (o.promo || ''), 'Rabatt auf die Tickets', 1, -o.disc, '19 %', -o.disc]);
    if (o.hotel && o.rooms) rows.push(['Hotel Deutscher Kaiser, Perleberg', '1 Nacht 12.–13.06.2027 · Doppelzimmer für 2 Personen', o.rooms, o.hnet / o.rooms, '7 %', o.hnet]);
    if (o.upQty) rows.push([o.tname + '-Ticket ' + EVENT.name + ' (Nachkauf)', 'über 30 % Dankeschön-Rabatt', o.upQty, o.upNet / o.upQty, '19 %', o.upNet]);
    rows.forEach(function (r, i) {
      d.text(cols.pos, y + 18, String(i + 1), { size: 9.5, color: mut });
      d.text(cols.desc, y + 18, r[0], { size: 9.5, bold: true, maxW: 280 });
      d.text(cols.desc, y + 31, r[1], { size: 8, color: mut, maxW: 280 });
      d.text(cols.qty, y + 18, String(r[2]), { size: 9.5, align: 'right' });
      d.text(cols.unit, y + 18, eur(r2(r[3])), { size: 9.5, align: 'right' });
      d.text(cols.vat, y + 18, r[4], { size: 9.5, align: 'right', color: mut });
      d.text(cols.tot, y + 18, eur(r[5]), { size: 9.5, bold: true, align: 'right' });
      y += rows.length > 3 ? 37 : 42; d.line(L, y, R, y);
    });

    /* Summen */
    var net = r2(o.tnet - (o.disc || 0) + (o.hnet || 0) + (o.upNet || 0)), v19 = r2(o.vat + (o.upVat || 0)), v7 = r2(o.vatH || 0), total = r2(net + v19 + v7);
    y += 18;
    var sx = 340;
    [['Zwischensumme netto', net], ['zzgl. 19 % MwSt.', v19]].concat(v7 ? [['zzgl. 7 % MwSt.', v7]] : []).forEach(function (r) {
      d.text(sx, y, r[0], { size: 9.5, color: '#3B3B40' }); d.text(cols.tot, y, eur(r[1]), { size: 9.5, align: 'right' }); y += 16;
    });
    y += 4;
    d.rect(sx - 12, y - 4, R - sx + 12, 34, { fill: '#111113', r: 7 });
    d.text(sx, y + 17, 'Gesamtbetrag', { size: 10.5, bold: true, color: '#FFFFFF' });
    d.text(cols.tot, y + 18, eur(total), { size: 15, bold: true, color: '#FF8A3D', align: 'right' });
    y += 58;

    /* Zahlung */
    if (o.paid) {
      d.rect(L, y, R - L, 46, { fill: '#E8F6EE', r: 8 });
      d.circle(L + 22, y + 23, 9, '#127A3A');
      d.line(L + 17.5, y + 23.5, L + 21, y + 27, { color: '#FFFFFF', lw: 1.8 }); d.line(L + 21, y + 27, L + 27, y + 19.5, { color: '#FFFFFF', lw: 1.8 });
      d.text(L + 40, y + 20, 'Bereits bezahlt, vielen Dank!', { size: 10.5, bold: true, color: '#127A3A' });
      d.text(L + 40, y + 34, 'Zahlung per ' + (o.payMethod || 'Online-Zahlung') + '. Du musst nichts weiter tun.', { size: 8.5, color: '#3B3B40', maxW: R - L - 60 });
      y += 66;
    } else {
      var t = o.transfer || {};
      var parts = t.parts && t.parts.length > 1 ? t.parts : null;
      var bh = parts ? 128 : 112;
      d.rect(L, y, R - L, bh, { fill: '#FFF8EC', stroke: '#F5DDB0', lw: 0.8, r: 8 });
      d.text(L + 18, y + 24, 'Bitte überweise ' + eur(t.amount != null ? t.amount : total) + ' an:', { size: 11, bold: true });
      var by = y + 44, bank = [['Empfänger', t.holder || SELLER.name], ['IBAN', t.iban || '(wird nach Bestellung angezeigt)'], ['BIC', t.bic || ''], ['Verwendungszweck', t.reference || o.order]];
      bank.forEach(function (b) { if (!b[1]) return; d.text(L + 18, by, b[0], { size: 8.5, color: mut }); d.text(L + 130, by, b[1], { size: 9.5, bold: true }); by += 15; });
      d.text(R - 18, y + 24, 'Wichtig: Verwendungszweck', { size: 7.5, bold: true, color: '#8A5A00', align: 'right' });
      d.text(R - 18, y + 35, 'genau so angeben', { size: 7.5, color: '#8A5A00', align: 'right' });
      if (parts) d.text(L + 18, y + bh - 12, 'Gesamtbetrag in einer Überweisung: ' + parts.map(function (p) { return p.label + ' ' + eur(p.amount); }).join(' + '), { size: 8, color: '#8A5A00', maxW: R - L - 36 });
      y += bh + (parts ? 14 : 20);
    }
    d.wrap(L, y, 'Dein Ticket mit QR-Code ist bereits gültig. Beim Einlass sehen wir automatisch, ob die Zahlung eingegangen ist. Fragen? ' + SELLER.mail, { size: 8.5, color: mut, maxW: R - L, lh: 12 });

    /* Fuß */
    var fy = 770;
    d.line(L, fy, R, fy, { color: '#E4E4E8' });
    var foot = [
      [SELLER.name, SELLER.street, SELLER.city],
      ['Tel. ' + SELLER.phone, SELLER.mail, SELLER.web],
      [SELLER.register, 'Geschäftsführer: ' + SELLER.ceo, SELLER.vatId ? 'USt-IdNr.: ' + SELLER.vatId : '']
    ];
    foot.forEach(function (col, i) { col.forEach(function (l, j) { if (l) d.text(L + i * 170, fy + 16 + j * 11, l, { size: 7.2, color: mut, bold: j === 0 && i === 0 }); }); });
    return d.output('Proforma-Rechnung ' + o.order);
  }

  /* ---------- Tickets (3 pro Seite) ---------- */
  function tickets(o) {
    var d = new Doc(), list = o.tickets || [], per = 3, L = 40, w = 515, h = 222, gap = 26;
    list.forEach(function (t, i) {
      if (i % per === 0) {
        d.page();
        brand(d, L, 30);
        d.text(L + w, 44, 'Bestellung ' + o.order, { size: 9, bold: true, align: 'right' });
        d.text(L + w, 56, 'Bitte den QR-Code beim Einlass zeigen (Handy oder Ausdruck).', { size: 7.5, color: '#6E6E76', align: 'right' });
      }
      var y = 80 + (i % per) * (h + gap), vip = o.type === 'vip', acc = vip ? '#D8A94B' : '#FF6200';
      d.rect(L, y, w, h, { fill: '#15110E', r: 16 });
      var sx = L + w - 172;
      d.rect(sx - 20, y, 192, h, { fill: '#FFFFFF', stroke: '#DADADF', lw: 1, r: 16 });
      d.rect(sx - 22, y, 22, h, { fill: '#15110E' });
      d.line(sx, y + 10, sx, y + h - 10, { color: '#BDBDC4', lw: 1, dash: [4, 4] });
      d.circle(sx, y, 11, '#FFFFFF'); d.circle(sx, y + h, 11, '#FFFFFF');
      d.rect(L + 30, y + 20, 26, 3, { fill: acc });
      d.text(L + 30, y + 38, (EVENT.name + ' · Ticket ' + t.idx + '/' + list.length).toUpperCase(), { size: 7.5, bold: true, color: '#B5AEA8', spacing: 1.2 });
      d.text(L + 30, y + 70, (o.tname + '-Ticket').toUpperCase(), { size: 28, bold: true, color: '#FFFFFF' });
      d.text(L + 30, y + 100, t.name || 'Name noch offen', { size: 14, bold: true, color: t.name ? '#FFFFFF' : '#9B948E', maxW: 280 });
      var f = [['DATUM', EVENT.date], ['EINLASS', EVENT.entry], ['ORT', 'Düpow']];
      f.forEach(function (x, j) { d.text(L + 30 + j * 98, y + 140, x[0], { size: 7, bold: true, color: '#8E8781', spacing: 1 }); d.text(L + 30 + j * 98, y + 155, x[1], { size: 10.5, bold: true, color: '#FFFFFF' }); });
      d.text(L + 30, y + 190, EVENT.place, { size: 8.5, color: '#B5AEA8' });
      if (vip) { d.rect(L + 270, y + 52, 46, 20, { fill: acc, r: 10 }); d.text(L + 293, y + 66, 'VIP', { size: 9, bold: true, color: '#15110E', align: 'center' }); }
      d.qr(sx + 26, y + 26, 120, t.code);
      d.text(sx + 86, y + 168, 'EINLASS-CODE', { size: 7.5, bold: true, color: '#6E6E76', align: 'center', spacing: 1.2 });
      d.text(sx + 86, y + 184, t.code, { size: 7.5, color: '#111113', align: 'center', maxW: 150 });
    });
    if (!list.length) d.page();
    return d.output('Tickets ' + o.order);
  }

  function download(name, pdf) {
    var blob = new Blob([pdf], { type: 'application/pdf' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
  }

  var api = { proforma: proforma, tickets: tickets, download: download, Doc: Doc, SELLER: SELLER, textW: textW };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.VSPDF = api;
})(typeof window !== 'undefined' ? window : this);
