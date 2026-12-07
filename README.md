# Vending Summit – Event-Page

Statische Landingpage (eine einzige `index.html`, keine Build-Schritte).

**Stand Dezember 2026:** Die Startseite ist eine kompakte Übergangsseite für den Vending Summit 2027
(Samstag, 12. Juni 2027, Düpow), bis die richtige 2027-Seite steht. Die 2026-Startseite liegt in der Git-Historie
(letzter Stand: Commit `9a457eb`).

## Deploy auf Vercel

1. Repo auf GitHub pushen (`git push`).
2. Auf vercel.com → **Add New Project** → Repo auswählen.
3. Framework Preset: **Other**. Build Command und Output Directory leer lassen.
4. **Deploy** klicken – fertig.

Alternativ per CLI: `npx vercel --prod` im Projektordner.

## Struktur

- `index.html` – kompakte Übergangs-Startseite 2027, eigenständig (CSS + JS inline, keine eingebetteten Bilder mehr):
  nur Hero und Tickets. Hero: Schriftzug „VENDING / SUMMIT“ zweizeilig in Archivo (Google Fonts) mit Silber-Verlauf
  und Glanz-Animation, daneben „20/27“ gestapelt in Orange-Metallic; Datum/Ort, Countdown bis 12.06.2027 9:00 Uhr und
  zwei gegenläufig durchlaufende Fotoreihen mit 63 Fotos vom Summit 2026 – Bühne, Publikum, Automaten und Catering
  (`img/galerie/vs26-<Bildnummer>.webp`, Höhe 520 px, Catering-Fotos 414–461 aus dem Unterordner „Catering“,
  Nummer = Dateiname im Drive-Fotoordner). Ohne Fotos mit Steven, HEST-Team oder HEST-Logos.
  Tickets: Basic 89 € und VIP 499 € netto, mit den Grafiken `img/ticket-basic-2027.webp` / `img/ticket-vip-2027.webp`.
  Auf der Seite wird der Checkout-Anbieter bewusst nicht genannt. Steven und HEST kommen nicht vor.
  - **Checkout:** beide Kauf-Buttons gehen auf `https://myablefy.com/s/spaetimat/vending-summit-2/payment`
    (Ablefy-Produkt mit Basic und VIP, Auswahl im Checkout). UTM-Parameter der Seite werden an den Link gehängt.
    **Preise in Ablefy und auf der Seite müssen übereinstimmen** (Stand 02.12.2026 in Ablefy: Basic 149 €, VIP 499 €).
  - Link-Vorschau: `img/og-summit-2027.jpg`.
  - Handy: Sticky-Leiste „ab 89 €“, sobald der Hero-Button aus dem Bild ist (ausgeblendet über den Ticket-Karten).
- `danke.html` – Danke-Seite nach dem Ablefy-Checkout, erreichbar unter `/danke`.
  In Ablefy beim Produkt unter **Auslieferung → Danke-Seite / Kaufbestätigung** als eigene Website eintragen
  und **„Parameter übergeben“** aktivieren. Die Seite liest `payer_first_name`, `payer_email`, `order_id`,
  `product`, `price`, `state`, `coupon` usw. aus der URL und zeigt nur vorhandene Daten an.
  Test: `/danke?product=VIP-Ticket&payer_first_name=Lukas&payer_email=l@firma.de&order_id=12345&price=399&state=successful&test=1`
  (`&test=1` verhindert, dass der Test als echter Kauf an Meta geht, siehe unten)
  - **Freunde-Aktion „Bring einen Freund mit“** (direkt unter der Bestellkarte, für Basic, VIP und Last-Minute):
    Käufer teilen den Code **SM50**, damit sparen bis zu 4 Freunde 50 % auf ihr Ticket. Teilen per WhatsApp,
    E-Mail, Teilen-Menü am Handy oder Link kopieren; vier Freundes-Slots zählen die Einladungen mit (`localStorage` `vs_ref_invites`).
    Last-Minute-Käufer laden auf `/last-minute` ein (49 € → 24,50 €), alle anderen auf die Startseite (Basic 74,50 €, VIP 199,50 €).
    Der geteilte Link trägt `utm_source=danke&utm_medium=referral&utm_campaign=sm50`, Freundes-Käufe sind damit im Meta-Purchase auswertbar.
    Code, Prozent und Anzahl stehen im Script unter `REF`. **Den Gutschein SM50 in Ablefy für beide Produkte anlegen.**
- `last-minute.html` – Paid-Ads-Variante der Startseite unter `/last-minute`: nur ein Ticket
  (Last-Minute, 49 € netto statt 149 €), Hero mit „Die Automatenkonferenz des Jahres“, ohne VIP und
  ohne Aussteller-Anfrage, mit Sticky-Button auf dem Handy. Gepflegt wird sie als Kopie von `index.html`:
  Inhaltliche Änderungen an der Startseite müssen hier nachgezogen werden.
  - **Checkout-Link:** `https://myablefy.com/s/spaetimat/last-minute-tickets/payment` (eigenes Ablefy-Produkt,
    steht in den Kauf-Buttons der Ticketkarte, im Abschluss-CTA und in der Sticky-Leiste auf dem Handy;
    alle übrigen Buttons springen zur Ticketkarte `#tickets`).
  - **Enddatum der Aktion (optional):** im Script `LM.offerEnd`, z. B. `'2026-11-16T23:59:59+01:00'`.
    Dann steht auf der Ticket-Karte und in der Sticky-Leiste „Preis gilt nur bis …“, sonst „Noch X Tage bis zum Summit“.
- `kunden-event.html` – Einladungsseite unter `/kunden-event` für das SpätiMat VIP-Kundenevent (Mini-Masterclass, nur auf Einladung; „VIP“ als goldene Plakette mit Krone im Titel):
  Do, 18.02.2027 in München, 49 € netto, limitiert auf 40 Plätze. Hero mit animiertem Ticket (schwebt, Glanz, kippt mit der Maus;
  QR-Code ist nur Deko) vor einem dezenten München-Foto, Fotostreifen vom Summit 2026, sechs Themen, Location (Außenansicht + Galerie),
  Ticket-Sektion (laufender Leuchtrahmen, Saalplan mit 40 Plätzen, Countdown), Kontakt-Sektion mit Jonas (WhatsApp, Telefon, E-Mail). `noindex`.
  - **Location:** Steigenberger Hotel München, Berliner Straße 85, 80805 München. Hotelfotos aus der Meeting-Seite des Hotels
    (hrewards.com) in `img/kunden-event/`.
  - **München-Foto** (`img/kunden-event/muenchen.webp`): David Kostner, CC BY-SA 2.0 DE, Wikimedia Commons – Namensnennung steht im Footer und muss bleiben.
  - **Kauf-Button:** solange kein Checkout existiert, öffnet er eine vorausgefüllte E-Mail an service@spaetimat.com.
    Checkout-Link im HTML (`a.js-checkout`) eintragen; UTMs werden dann angehängt.
  - Meta Pixel: `PageView`, `InitiateCheckout` (`ke27-muenchen`, 49 €) einmal pro Sitzung.
- `/2027` – die frühere Teaser-Seite (`2027.html`) ist offline. `/2027` und `/2027.html` leiten per `vercel.json`
  temporär (307) auf die Startseite weiter, weil der QR-Code in der Bühnenpräsentation auf `/2027` zeigt.
  - **Achtung:** `danke.html` ist auf 2026 zugeschnitten (ein 49-€-Kauf würde als Last-Minute 2026 gewertet),
    darum bei den 2027-Produkten in Ablefy vorerst nicht `/danke` als Danke-Seite eintragen.
- `gewinnspiel.html` – Gewinnspiel-Seite unter `/gewinnspiel` für den QR-Code auf der Bühne (28.11.2026, helles Design): 1.000 € Erstbefüllung
  (Snaxpress24) und PS5 (SpätiMat). Nur Name als Pflichtfeld, Teilnahmebedingungen als Entwurf auf der Seite.
  Speichert über Supabase-Projekt „SpätiMat Website / Funnels“: Tabelle `public.gewinnspiel_teilnahmen` (RLS an, kein direkter Zugriff),
  Funktion `gewinnspiel_teilnehmen` (öffentlich, führt gleiche Namen pro Gewinnspiel zusammen, keine IP-Sperre,
  Teilnahmeschluss 28.11.2026 18:00 Uhr) und `gewinnspiel_liste` (nur mit Team-Passwort).
- `gewinnspiel-ziehung.html` – Team-Ansicht unter `/gewinnspiel-ziehung` (helles Design): je Gewinnspiel ein Glücksrad. Der Gewinner wird vor
  dem Drehen per `crypto.getRandomValues` gleichverteilt bestimmt, das Rad landet dann auf diesem Namen (Ton, Konfetti, Gewinner-Anzeige,
  „Neu drehen“ ohne bisherige Gewinner). Einträge einzeln löschen oder „Alle löschen“ (Bestätigungswort LÖSCHEN), CSV-Export.
  Passwort nicht im Repo (Groß-/Kleinschreibung, Leerzeichen und Bindestriche egal). Funktionen: `gewinnspiel_liste`,
  `gewinnspiel_loeschen`, `gewinnspiel_alle_loeschen` (alle passwortgeschützt). Daten nach der Gewinnerbenachrichtigung löschen.
- `vercel.json` – Clean URLs + Security-Header
- `_source/` – ursprünglicher TextEdit-Export (wird nicht deployt)

## Tracking (Meta Pixel `1544241537270144`)

| Seite | Event | Daten |
|---|---|---|
| `index.html` | `PageView` | – |
| `index.html` | `InitiateCheckout` (Klick auf „Basic-/VIP-Ticket kaufen“) | `content_ids` `vs27-basic` (89) / `vs27-vip` (499), UTMs |
| `last-minute.html` | `PageView`, `InitiateCheckout` | `content_ids` `vs26-lastminute`, `value` 49, `offer` `last-minute`, UTMs |
| `danke.html` | `PageView` | Advanced Matching: E-Mail, Vor- und Nachname aus Ablefy (vom Pixel gehasht) |
| `danke.html` | `Purchase` | `value` (Ablefy-`price`), `currency`, `content_ids` (`vs26-basic` / `vs26-vip` / `vs26-lastminute`), `num_items`, `contents`, `order_id`, `payment_state`, `coupon`, UTMs |

- **InitiateCheckout** feuert pro Browser-Sitzung und Ticket-Typ nur einmal (Session-Cookie `vs_ic`), Mehrfachklicks, weitere Tabs und Reloads zählen nicht doppelt. Zusätzlich hat jedes Event eine feste `eventID` (`ic_<Sitzung>_<Ticket>`), über die Meta Dubletten verwirft.
- **UTMs:** Der Checkout läuft über Ablefy, darum merkt sich die Landingpage die `utm_*`-Parameter
  90 Tage in `localStorage` (`vs_attr`). Mit dem Purchase gehen die UTMs des letzten Besuchs
  (`utm_source` … `utm_id`, `landing_page`) und vom Erstkontakt `first_utm_source`, `first_utm_medium`,
  `first_utm_campaign`, `first_referrer` mit. In Meta als eigene Conversions oder im Events Manager auswertbar.
- **Purchase feuert** nur mit Bestelldaten in der URL („Parameter übergeben“ in Ablefy muss an sein),
  nicht bei abgebrochener oder fehlgeschlagener Zahlung und pro Bestellung nur einmal (Reload zählt nicht).
  `eventID` = `purchase_<order_id>` für eine spätere Deduplizierung mit der Conversions API.
- **Last-Minute-Käufer** sehen auf der Danke-Seite eine eigene Ticketgrafik, keinen VIP-Hinweis, und alle Links (Event-Seite, Hotels, Agenda, Teilen, Kalender) führen auf `/last-minute` statt auf die Startseite.
- **Last-Minute-Käufe** erkennt die Danke-Seite am Produkt-/Preisplannamen („Last Minute“), an `&lm=1` oder am Betrag (Vielfaches von 49 € netto bzw. 58,31 € brutto).
- **Test:** `&test=1` an die Danke-URL hängen, dann landet das Purchase-Event nur in der Browser-Konsole.
- In Ablefy **nicht zusätzlich** einen Meta-Pixel mit Purchase-Event hinterlegen, sonst zählt jeder Kauf doppelt.
