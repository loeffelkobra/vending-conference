# Ticketverkauf mit Stripe – Einrichtung

Ablauf für Käufer:

`/entwurf-checkout` → Stripe-Bezahlseite → `/entwurf-upsell` (1-Klick-Angebot) → `/entwurf-danke`

Die Preise rechnet nur der Server (`api/_lib/pricing.js`). Was im Browser steht, kann niemand manipulieren.

## 1. Schlüssel in Vercel hinterlegen

Vercel → Projekt **vending-summit** → Settings → Environment Variables:

| Variable | Wert | Umgebung |
|---|---|---|
| `STRIPE_SECRET_KEY` | `sk_test_…` (Testmodus) | **Preview** |
| `STRIPE_SECRET_KEY` | `sk_live_…` (Livemodus) | **Production** |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` (je Webhook, siehe 2.) | Preview bzw. Production |
| `FULFILLMENT_WEBHOOK_URL` | optional, z. B. Zapier-Catch-Hook | beide |
| `SITE_URL` | optional, z. B. `https://summit.spaetimat.com` | Production |

- Den Secret Key gibt es in Stripe unter Entwickler → API-Schlüssel.
- Nach dem Speichern neu deployen, damit die Variablen greifen.
- Den Publishable Key (`pk_…`) brauchen wir nicht, weil die Zahlung auf der Stripe-Seite stattfindet.
- Ohne `STRIPE_SECRET_KEY` läuft der Checkout weiter im Demo-Modus, ohne Zahlung.

## 2. Webhook in Stripe anlegen

Stripe → Entwickler → Webhooks → Endpunkt hinzufügen:

- **URL (live):** `https://summit.spaetimat.com/api/stripe-webhook`
- **Ereignisse:**
  - `checkout.session.completed`
  - `checkout.session.async_payment_succeeded`
  - `checkout.session.async_payment_failed`
  - `invoice.paid`
- Das angezeigte Signing Secret (`whsec_…`) als `STRIPE_WEBHOOK_SECRET` in Vercel eintragen.
- Für den Testmodus genauso einen Endpunkt anlegen, mit einer Preview-URL. Hinweis: Preview-Deployments sind durch den Vercel-Login geschützt. Für Webhook-Tests dort „Protection Bypass for Automation“ aktivieren, oder im Testmodus direkt gegen Production testen.

## 3. Zahlungsarten in Stripe aktivieren

Unter Einstellungen → Zahlungsmethoden:

- **Karten:** sind aktiv. Apple Pay und Google Pay erscheinen auf der Stripe-Seite automatisch auf passenden Geräten.
- **PayPal:** aktivieren (in der EU über Stripe verfügbar).
- **Klarna:** aktivieren.
- **Banküberweisung** (Customer Balance / „Bank transfers“): aktivieren.

Außerdem:

- Unter Einstellungen → Rechnungen die Firmendaten, die Steuernummer und das Logo eintragen. Stripe erzeugt zu jeder Bestellung automatisch eine Rechnung.
- Unter Einstellungen → Kunden-E-Mails „Erfolgreiche Zahlungen“ und „Rechnungen“ einschalten.

Die Steuersätze (19 % für Tickets, 7 % für die Übernachtung, jeweils zzgl.) legt die Seite beim ersten Kauf selbst in Stripe an.

## 4. Testen

Mit `sk_test_…` auf einer Preview-URL kaufen.

**Testkarten:**

| Karte | Verhalten |
|---|---|
| `4242 4242 4242 4242` | klappt |
| `4000 0027 6000 3184` | verlangt 3-D Secure, testet den Rückfall beim Upsell |
| `4000 0000 0000 9995` | wird abgelehnt |

Ablaufdatum: beliebig in der Zukunft. CVC: beliebig.

## So funktioniert der 1-Klick-Upsell

- **Karte, Apple Pay, Google Pay:** Beim Kauf wird das Zahlungsmittel für spätere Zahlungen gespeichert (`setup_future_usage=off_session`). Klickt der Kunde auf „Ja, will ich!“, belastet der Server dasselbe Zahlungsmittel noch einmal. Dafür entsteht eine eigene Rechnung mit derselben Bestellnummer. Die erste Zahlung lässt sich technisch nicht nachträglich erhöhen. Es ist eine zweite Abbuchung, die mit der Bestellung verknüpft ist.
- **3-D Secure oder Ablehnung:** Verlangt die Bank eine Bestätigung oder lehnt sie die Karte ab, öffnet sich eine kurze Stripe-Seite nur für die Zusatztickets. Die Rechnung des fehlgeschlagenen Versuchs wird storniert.
- **PayPal, Klarna:** Diese Zahlungsarten lassen sich nicht ohne Zutun erneut belasten. Der Kunde bestätigt die Zusatztickets kurz bei PayPal bzw. Klarna.
- **Überweisung:** Es gibt kein Upsell-Angebot, solange nicht bezahlt ist. Die Danke-Seite zeigt IBAN, Verwendungszweck und Betrag an.
- **Doppelklicks:** Jeder Schritt nutzt einen Idempotency-Key. Der Upsell-Status steht in den Metadaten der ersten Zahlung, deshalb wird nie doppelt abgebucht.

## Auslieferung (Tickets, E-Mails)

`api/stripe-webhook.js` meldet jede bezahlte Bestellung und jeden Nachkauf. Ist `FULFILLMENT_WEBHOOK_URL` gesetzt, geht dorthin ein JSON mit:

- Bestellnummer
- Käufer
- Teilnehmerliste
- Tickettyp und Anzahl
- Hotel
- Betrag
- Rechnungslink

Damit kann Zapier vorerst Tickets per E-Mail verschicken oder eine Tabelle füllen. Später ersetzen wir das durch Supabase mit echten QR-Codes und einem Admin-Dashboard.

## Dateien

| Datei | Zweck |
|---|---|
| `api/checkout.js` | erstellt die Stripe-Checkout-Session |
| `api/order.js` | liefert die Bestelldaten für Upsell- und Danke-Seite |
| `api/upsell.js` | 1-Klick-Nachkauf mit Rückfall |
| `api/stripe-webhook.js` | Zahlungsbestätigung von Stripe, Auslieferung |
| `api/_lib/*` | Stripe-Client (ohne npm-Pakete), Preise, Hilfsfunktionen |
