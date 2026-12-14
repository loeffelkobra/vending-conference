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
| `SUPABASE_URL` | `https://daspejznvrhkayrapqsl.supabase.co` | beide |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API Keys → `service_role` bzw. Secret Key (`sb_secret_…`) | beide |
| `ADMIN_PASSWORD` | ein langes Passwort für `/admin` | beide |
| `TICKET_SECRET` | eine lange Zufallszeichenkette. **Einmal setzen und nie wieder ändern**, sonst werden alle QR-Codes ungültig. | beide (gleicher Wert) |
| `APPLE_PASS_TYPE_ID` | optional, für Apple Wallet, z. B. `pass.com.spaetimat.summit` (siehe „Apple Wallet“) | beide |
| `APPLE_TEAM_ID` | optional, 10-stellige Team-ID aus dem Apple-Developer-Konto | beide |
| `APPLE_PASS_P12` | optional, Pass-Zertifikat als `.p12`, base64-kodiert | beide |
| `APPLE_PASS_P12_PASSWORD` | optional, Passwort der `.p12` | beide |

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

- **Karte, Apple Pay, Google Pay:** Beim Kauf wird das Zahlungsmittel für spätere Zahlungen gespeichert (`setup_future_usage=off_session`). Klickt der Kunde auf „Ticket hinzufügen“, belastet der Server dasselbe Zahlungsmittel noch einmal. Dafür entsteht eine eigene Rechnung mit derselben Bestellnummer. Die erste Zahlung lässt sich technisch nicht nachträglich erhöhen. Es ist eine zweite Abbuchung, die mit der Bestellung verknüpft ist.
- **3-D Secure oder Ablehnung:** Verlangt die Bank eine Bestätigung oder lehnt sie die Karte ab, öffnet sich eine kurze Stripe-Seite nur für die Zusatztickets. Die Rechnung des fehlgeschlagenen Versuchs wird storniert.
- **PayPal, Klarna:** Diese Zahlungsarten lassen sich nicht ohne Zutun erneut belasten. Der Kunde bestätigt die Zusatztickets kurz bei PayPal bzw. Klarna.
- **Überweisung:** Auch hier gibt es das 1-Klick-Angebot. Die Zusatztickets kommen als zweite offene Stripe-Rechnung auf dasselbe Kundenkonto, also dieselbe virtuelle IBAN. Danke-Seite und Proforma zeigen einen Gesamtbetrag: „Bestellung X + Zusatztickets Y, bitte in einer Überweisung“. Die Zusatztickets mit QR-Code gibt es sofort.
- **Zuordnung bei Überweisung:** Stripe ordnet das Geld zuerst über den Verwendungszweck der Bestellung zu. Den Rest verbucht Stripe auf die offene Nachkauf-Rechnung, die genau diesen Betrag erwartet. Bitte einmal im Testmodus mit einer Test-Überweisung prüfen. Falls etwas hängen bleibt: im Admin „Als bezahlt markieren“.
- **Doppelklicks:** Jeder Schritt nutzt einen Idempotency-Key. Der Upsell-Status steht in den Metadaten der ersten Zahlung, deshalb wird nie doppelt abgebucht.

## Tickets, QR-Codes und Proforma-Rechnung

- **QR-Code für jeden Kauf:** Jeder, der auf „Kaufen“ klickt, bekommt sofort seine Tickets mit QR-Code. Das gilt auch, wenn die Überweisung noch offen ist. Ob bezahlt wurde, sieht das Team beim Scannen im Admin-Bereich.
- **Ticket-Code:** Format `VS27-123456-01-ABCDEF`, das ist zugleich der Inhalt des QR-Codes. Der letzte Block ist eine Prüfsumme mit `TICKET_SECRET`. Ausgedachte oder veränderte Codes werden erkannt.
- **Danke-Seite:** Sie zeigt ein Ticket stellvertretend und den Hinweis auf die übrigen. Alle Tickets gibt es als PDF zum Download.
- **Proforma-Rechnung:** Wird immer als PDF im Browser erzeugt. Ist die Zahlung offen, enthält sie die Bankdaten von Stripe (virtuelle IBAN + Verwendungszweck). Sie ist keine Rechnung im Sinne von § 14 UStG; die echte Rechnung erstellt Stripe nach Zahlungseingang.
- **Verkäuferdaten** auf der Proforma stehen in `js/vs-pdf.js` (`SELLER`). **Die USt-IdNr. fehlt noch** und muss dort eingetragen werden.

## Rabattcodes

- **Anlegen:** im Admin unter „Rabattcodes“, mit diesen Angaben:
  - Code
  - Prozent oder Euro
  - Gilt für: alle Tickets, nur Basic oder nur VIP
  - optional: maximale Einlösungen und Ablaufdatum
- **In Stripe:** Jeder Code entsteht dort als Coupon mit Promotion Code und kann jederzeit deaktiviert und wieder aktiviert werden.
- **Im Checkout:** Der Kunde gibt den Code ein, die Seite prüft ihn sofort (`/api/promo`) und zeigt den neuen Preis. Der Server prüft beim Kauf noch einmal. Stripe zieht den Rabatt dann auf der Bezahlseite und in der Rechnung ab.
- **Nur Tickets:** Rabatte gelten nur auf Tickets, nie auf das Hotel und nicht auf den Nachkauf (der hat schon über −30 %). Dafür legt die Seite in Stripe zwei Produkte an: „Basic-Ticket“ und „VIP-Ticket“.
- **Nur eigene Codes:** Es gelten nur Codes, die über das Admin angelegt wurden. Codes, die direkt im Stripe-Dashboard entstehen, ignoriert der Checkout.

## Empfehlungscodes („Bring jemanden mit“)

- **Eigener Code für jeden Käufer:** Vorname plus die letzten 3 Ziffern der Bestellnummer, z. B. `LUKAS014`. Ist der Code schon vergeben, nimmt die Seite 4 bzw. 6 Ziffern.
- **Wann er entsteht:** beim Stripe-Webhook (steht dann in der Zapier-Mail als `ref_code` und `ref_link`) bzw. spätestens beim Öffnen der Danke-Seite.
- **Wie er in Stripe liegt:** als echter Promotion Code auf dem gemeinsamen Coupon `vs27-ref-25`. Der gibt 25 % auf Tickets, nie aufs Hotel.
- **Link:** `…/?ref=CODE` merkt sich den Code im Browser, der Checkout setzt ihn dann automatisch ein.
- **Rangliste:** im Admin unter „Empfehlungen“, für die Erstbefüllung. Gezählt werden Tickets aus Bestellungen, die über den Code oder den Link kamen. Die Empfehlungscodes erscheinen nicht in der normalen Rabattcode-Liste.

## Teilnehmer-Namen

Auf der Danke-Seite trägt der Käufer unter „Namen eintragen“ ein, wer welches Ticket nutzt (E-Mail optional).

- **Wo es landet:** Die Namen gehen nach Supabase (`vs27_tickets`) und erscheinen sofort auf Ticket, PDF, Apple Wallet und im Admin.
- **Für Zapier:** Zusätzlich kommt `{"kind":"names_updated", tickets:[{idx, code, name, email, wallet_url}]}` an `FULFILLMENT_WEBHOOK_URL`. Damit kann ein Zap z. B. der eingetragenen Person ihr Ticket schicken.

## Apple Wallet

Der Button „Zu Apple Wallet“ auf der Danke-Seite lädt `/api/wallet` (alle Tickets als Bündel, einzelne Tickets im Namen-Dialog).

- **Ohne Zertifikat:** Der Button zeigt nur einen Hinweis.
- **Einrichtung:** braucht ein Apple-Developer-Konto (99 $/Jahr):
  1. developer.apple.com → Certificates, Identifiers & Profiles → **Identifiers** → „+“ → **Pass Type IDs** → z. B. `pass.com.spaetimat.summit`.
  2. Bei dieser Pass Type ID → **Create Certificate** → CSR hochladen. Die CSR erzeugt man auf dem Mac in der Schlüsselbundverwaltung → Zertifikatsassistent → „Zertifikat einer Zertifizierungsinstanz anfordern“ → „auf der Festplatte sichern“.
  3. Das `.cer` herunterladen, doppelklicken (landet im Schlüsselbund), dort mit dem privaten Schlüssel zusammen als **.p12** exportieren, mit Passwort.
  4. Base64 erzeugen:
     ```bash
     base64 -i Pass.p12 | pbcopy
     ```
     Den Inhalt in Vercel als `APPLE_PASS_P12` einfügen. Dazu `APPLE_PASS_P12_PASSWORD`, `APPLE_PASS_TYPE_ID` und `APPLE_TEAM_ID` (oben rechts im Developer-Konto).
- **Bereits enthalten:** Das Apple-Zwischenzertifikat (WWDR G4, gültig bis 2030) liegt in `api/_lib/wallet-assets.js`.
- **Signatur:** Sie läuft über das npm-Paket `node-forge` (`package.json`).

## Admin-Dashboard `/admin`

- Login mit `ADMIN_PASSWORD`. Ohne Supabase-Variablen zeigt die Seite Beispieldaten.
- Kennzahlen: Bestellungen, registrierte Teilnehmer, davon bezahlt, Umsatz bezahlt/offen, Basic/VIP, Hotelzimmer, eingecheckt.
- **Live/Test:** Umschalter zwischen echten Käufen und Stripe-Testkäufen.
- **Einlass-Scanner:** Auf dem iPhone `/admin` in Safari öffnen und auf „QR scannen“ tippen. Die Kamera öffnet sich. Pro Ticket zeigt die Seite:
  - Gültig / ungültig / schon eingecheckt
  - Bezahlt oder Zahlung offen (mit Betrag)
  - Name, Käufer oder Begleitung, Basic/VIP, Firma, E-Mail, Telefon, Hotel, Rabattcode
  - Alle Tickets dieser Bestellung und wie viele schon eingecheckt sind
- **Bedienung:** „Einchecken“ speichert den Check-in, danach ist der Scanner gleich wieder bereit. Ein zweiter Scan desselben Tickets warnt „Schon eingecheckt“.
- **Kamera und Login auf dem iPhone:**
  - Safari fragt beim ersten Mal nach der Kamera.
  - Über „Teilen › Zum Home-Bildschirm“ lässt sich der Scanner wie eine App öffnen; `/admin#scan` startet direkt mit der Kamera.
  - „Angemeldet bleiben“ speichert das Passwort auf dem Gerät.
- **Als bezahlt markieren:** Für Überweisungen, die direkt auf das Firmenkonto gehen und nicht über Stripe laufen.

Daten liegen in Supabase (Projekt „SpätiMat Website / Funnels“), Tabellen `vs27_orders` und `vs27_tickets` (Schema: `supabase/vs27.sql`, bereits angelegt). RLS ist aktiv ohne Policies, nur der Server mit dem Secret Key kommt an die Daten. Der Stripe-Webhook schreibt jede Bestellung dorthin; die Danke-Seite synchronisiert zusätzlich.

## Auslieferung per E-Mail

Ist `FULFILLMENT_WEBHOOK_URL` gesetzt, schickt `api/stripe-webhook.js` dorthin einmal pro Bestellung ein JSON (`kind: "tickets"`). Es enthält:

- Bestellnummer, Käufer und Teilnehmer mit Ticket-Codes
- Tickettyp, Hotel, Betrag, `paid` und den Rechnungslink
- `thanks_url` (Danke-Seite mit allen Tickets)
- `ref_code` und `ref_link` (Empfehlungscode)
- `wallet_url`, sobald Apple Wallet eingerichtet ist (je Ticket und für alle)

Bei Zahlungseingang einer Überweisung kommt zusätzlich `{"kind":"payment_received"}`. Damit kann z. B. Zapier die Ticket-Mails verschicken.

## Dateien

| Datei | Zweck |
|---|---|
| `api/checkout.js` | erstellt die Stripe-Checkout-Session |
| `api/order.js` | liefert die Bestelldaten für Upsell- und Danke-Seite |
| `api/upsell.js` | 1-Klick-Nachkauf mit Rückfall |
| `api/stripe-webhook.js` | Zahlungsbestätigung von Stripe, Auslieferung |
| `api/admin.js` | Daten für `/admin`, Ticketprüfung, Check-in, manuell bezahlt, Rabattcodes |
| `api/promo.js` | Rabattcode-Prüfung für den Checkout |
| `api/wallet.js` | Apple-Wallet-Tickets (`.pkpass` / `.pkpasses`) |
| `api/_lib/referral.js` | Empfehlungscodes in Stripe |
| `api/_lib/wallet.js` | Wallet-Pass bauen und signieren |
| `api/_lib/*` | Stripe- und Supabase-Client, Preise, Ticket-Codes (einzige npm-Abhängigkeit: `node-forge` für Wallet) |
| `js/vs-pdf.js`, `js/qrcode.js` | PDF (Proforma, Tickets) und QR-Codes im Browser |
| `js/jsqr.min.js` | QR-Erkennung für den Scanner (jsQR, Apache-2.0) |
| `supabase/vs27.sql` | Datenbankschema |

## Fehlersuche: Zapier bekommt nichts

Im Admin (`/admin`) unten auf **Systemcheck → Prüfen** klicken. Dort steht, getrennt nach Vercel-Umgebung:

- ob `STRIPE_WEBHOOK_SECRET` und `FULFILLMENT_WEBHOOK_URL` gesetzt sind (nur ja/nein und der Host, keine Werte),
- welche Webhook-Endpunkte im **Stripe-Konto des verwendeten Schlüssels** existieren (eine Stripe-Sandbox ist ein eigenes Konto: der Endpunkt muss in derselben Sandbox angelegt sein wie der `sk_test`-Schlüssel),
- ob bei den letzten Käufen der Webhook angekommen ist und die Bestellung an Zapier übergeben wurde.

**Test an Zapier senden** schickt eine Beispielbestellung (`kind: "test"`, Bestellung `VS27-000000`) an die Catch-Hook, praktisch zum Einrichten der Zap-Felder.
In jeder Bestellung (Zeile aufklappen) gibt es **Ticket-Mail erneut senden**, z. B. für Käufe, die vor dem Einrichten des Webhooks passiert sind (`resend: true` im Payload).

HTTP-Status in Stripe (Entwickler → Webhooks → Endpunkt → Ereignis): 401/403 = Vercel-Schutz (Bypass-Parameter fehlt), 400 = falsches `whsec_`, 404 = falsche URL, 500 = Fehler beim Verarbeiten (Vercel-Logs: Zeilen mit `[webhook]` / `[fulfill]`).

## Käufer aus Ablefy importieren

Admin → **Käufer importieren**: CSV-Export aus Ablefy hineinziehen (Semikolon oder Komma, UTF-8 oder Excel/Windows).

- Spalten werden automatisch zugeordnet (Bestell-ID, Vorname, Nachname, E-Mail, Telefon, Firma, Produkt, Anzahl, Betrag, Datum, Status, Teilnehmer-Name/-E-Mail) und lassen sich per Auswahlfeld ändern. Pflicht ist nur die E-Mail (plus ein Name).
- Mehrere Zeilen mit derselben Bestell-ID werden zu einer Bestellung zusammengefasst (z. B. eine Zeile pro Teilnehmer).
- Ticketart: „VIP“ im Produktnamen → VIP, sonst Basic. Anzahl und Art sind in der Vorschau pro Bestellung änderbar.
- Status „storniert/erstattet/fehlgeschlagen“ wird übersprungen, „offen/ausstehend“ wird als Zahlung offen angelegt.
- Jede Bestellung bekommt eine eigene Bestellnummer (`VS27-…`) und die üblichen fälschungssicheren Ticket-Codes. In Supabase stehen `source = 'ablefy'` und `external_id` (Ablefy-ID). Ein zweiter Import derselben Datei legt nichts doppelt an.
- Importiert wird in den oben gewählten Modus (Live oder Test).
- Optional gehen Ticket-Mails über Zapier raus (`kind: "tickets"`, `imported: true`, ohne `thanks_url`/`wallet_url`). Pro Bestellung gibt es außerdem **Tickets als PDF** und **Ticket-Mail senden**; nach dem Import gibt es alle Codes als CSV.
