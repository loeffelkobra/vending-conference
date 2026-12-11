/* Bestellung aus einer Stripe-Checkout-Session lesen und für die Seiten aufbereiten. */
const { stripe } = require('./stripe');
const P = require('./pricing');

const SID = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;
const validSid = (s) => typeof s === 'string' && SID.test(s);

async function loadSession(sid, extraExpand) {
  return stripe('GET', '/checkout/sessions/' + sid, {
    expand: ['payment_intent.payment_method', 'line_items', 'invoice'].concat(extraExpand || []),
  });
}

const WALLET = { apple_pay: 'Apple Pay', google_pay: 'Google Pay', link: 'Link', samsung_pay: 'Samsung Pay' };
const BRAND = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover', diners: 'Diners', jcb: 'JCB', unionpay: 'UnionPay', cartes_bancaires: 'Cartes Bancaires' };

function payLabel(pm, fallback) {
  if (!pm || typeof pm !== 'object') return fallback || 'Überweisung';
  if (pm.type === 'card' && pm.card) {
    const c = (BRAND[pm.card.brand] || 'Karte') + ' •••• ' + pm.card.last4;
    const w = pm.card.wallet && WALLET[pm.card.wallet.type];
    return w ? w + ' (' + c + ')' : c;
  }
  return { paypal: 'PayPal', klarna: 'Klarna', customer_balance: 'Überweisung', sepa_debit: 'SEPA-Lastschrift', link: 'Link' }[pm.type] || pm.type;
}

/* Kann das Zahlungsmittel ohne erneute Eingabe noch einmal belastet werden? */
function reusablePm(session) {
  const pi = session.payment_intent;
  const pm = pi && pi.payment_method;
  if (!pm || typeof pm !== 'object' || !session.customer) return null;
  if (!['card', 'link', 'sepa_debit'].includes(pm.type)) return null;
  if (pi.setup_future_usage !== 'off_session' && pi.setup_future_usage !== 'on_session') return null;
  return pm;
}

function attendees(meta, qty) {
  const out = [];
  for (let i = 2; i <= qty; i++) {
    const v = meta['att_' + i] || '';
    const m = v.match(/^(.*?)\s*(?:<([^>]+)>)?$/);
    out.push({ name: (m && m[1]) || '', mail: (m && m[2]) || '' });
  }
  return out;
}

function bankTransfer(pi) {
  const na = pi && pi.next_action && pi.next_action.display_bank_transfer_instructions;
  if (!na) return null;
  const iban = (na.financial_addresses || []).find((f) => f.iban);
  return {
    amount: na.amount_remaining,
    reference: na.reference,
    iban: iban && iban.iban.iban,
    bic: iban && iban.iban.bic,
    holder: iban && iban.iban.account_holder_name,
    url: na.hosted_instructions_url,
  };
}

function isTransfer(s) {
  const pi = s.payment_intent && typeof s.payment_intent === 'object' ? s.payment_intent : null;
  const pm = pi && pi.payment_method;
  if (pm && typeof pm === 'object') return pm.type === 'customer_balance';
  return (s.payment_method_types || []).includes('customer_balance') || (s.metadata || {}).pay === 'transfer';
}

function summarize(s) {
  const m = s.metadata || {};
  const pi = s.payment_intent && typeof s.payment_intent === 'object' ? s.payment_intent : null;
  const pm = pi && pi.payment_method;
  const pim = (pi && pi.metadata) || {};
  const qty = P.clampInt(m.qty, 1, P.MAX_QTY, 1);
  const q = P.quote({ type: m.type, qty, hotel: m.hotel === '1', rooms: m.rooms });
  const li = (s.line_items && s.line_items.data) || [];
  const lines = li.map((l) => ({
    label: l.description, qty: l.quantity, net: l.amount_subtotal, discount: l.amount_discount || 0, tax: l.amount_tax, total: l.amount_total,
  }));
  const transfer = isTransfer(s);
  const reusable = !!reusablePm(s);
  const mainPaid = s.payment_status === 'paid' || s.payment_status === 'no_payment_required';
  const upQuote = P.upsellQuote(q.type, qty, 1);
  /* Nachkauf: "paid" = bezahlt, "pending" = bei Überweisung bestellt, Zahlung offen */
  const upStatus = pim.upsell_status || (mainPaid || transfer ? 'open' : 'unavailable');
  const upTotal = Number(pim.upsell_total || 0);
  const upPending = upStatus === 'pending';
  const discount = (s.total_details && s.total_details.amount_discount) || 0;
  /* MwSt. nach Rabatt so, wie Stripe sie berechnet hat */
  const vatTicket = li[0] && li[0].amount_tax != null ? li[0].amount_tax : q.vatTicket;
  const vatHotel = q.hotel && li[1] && li[1].amount_tax != null ? li[1].amount_tax : q.vatHotel;

  let bank = null;
  if (!mainPaid) {
    bank = bankTransfer(pi);
    if (bank && upPending) {
      bank.parts = [{ label: 'Bestellung', amount: bank.amount }, { label: 'Zusatztickets', amount: upTotal }];
      bank.amount += upTotal;
    }
  } else if (upPending) {
    bank = { amount: upTotal, reference: pim.upsell_number || '', url: pim.upsell_url || '', parts: [{ label: 'Zusatztickets', amount: upTotal }] };
  }

  const order = {
    order: m.order || s.client_reference_id,
    status: s.status, paid: mainPaid && !upPending, mainPaid, payment_status: s.payment_status,
    first: m.first || '', last: m.last || '', email: m.email || (s.customer_details && s.customer_details.email) || '',
    company: m.company || '', vat_id: m.vat_id || '',
    street: m.street || '', zip: m.zip || '', city: m.city || '', country: m.country || '',
    created: s.created || null,
    type: q.type, ticketName: q.ticketName, qty, label: q.label, tier: q.tier,
    hotel: q.hotel, rooms: q.rooms,
    attendees: attendees(m, qty),
    payment: payLabel(pm, P_LABEL[m.pay]),
    transferPay: transfer,
    promo: m.promo || '',
    lines,
    totals: {
      net: s.amount_subtotal,
      tax: (s.total_details && s.total_details.amount_tax) || 0,
      discount,
      total: s.amount_total,
      ticketNet: q.ticketNet, hotelNet: q.hotelNet, vatTicket, vatHotel,
    },
    invoice: s.invoice && typeof s.invoice === 'object' ? { url: s.invoice.hosted_invoice_url, pdf: s.invoice.invoice_pdf, number: s.invoice.number } : null,
    transfer: bank,
    upsell: {
      status: upStatus,
      qty: Number(pim.upsell_qty || 0),
      total: upTotal,
      oneClick: reusable || transfer,
      transfer,
      unit: upQuote.unit, unitGross: upQuote.unitGross, regular: upQuote.regular, regularGross: upQuote.regularGross,
      discount: Math.round(P.UPSELL_DISCOUNT * 100), max: P.UPSELL_MAX,
    },
  };
  return order;
}

const P_LABEL = { card: 'Kreditkarte', apple: 'Apple Pay', google: 'Google Pay', paypal: 'PayPal', klarna: 'Klarna', transfer: 'Überweisung' };

module.exports = { validSid, loadSession, summarize, reusablePm, payLabel, isTransfer };
