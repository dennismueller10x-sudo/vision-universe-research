# Rechtliche Abnahme – Free/Pro, Newsletter, Kündigen, Widerrufen

Stand 06.11.2026. **Keine Rechtsberatung.** Die Texte sind seit 06.11.2026 **online freigeschaltet** (Owner-Entscheidung,
Fassung `vu-recht-2026-11-06-1`, `LEGAL_STATUS = 'freigegeben'`, `VU_LEGAL_APPROVED` gesetzt, kein Entwurfsbanner; seit
16.11.2026 Fassung `vu-recht-2026-11-16-1`: nur der Produktname „AI Atlas“ → „Vision Universe KI“ in den Risikohinweisen,
Owner-Freigabe des Namens, Pflicht-Hinweise `vu-hinweise-2026-11-16-1`; seit
01.01.2027 Fassung `vu-recht-2027-01-01-1` und `vu-hinweise-2027-01-01-1`: nur die Kennzeichnung „Rückrechnung, keine Prognose“
statt „Forschung, nicht zertifiziert“, Owner-Freigabe 01.01.2027; seit
02.01.2027 Konto-Texte `vu-recht-2027-01-02-1`: Mein Depot und Kennung der KI, letzter Abschnitt). Inhalt
ist Fassung 4 aus #1449, ergänzt um die Owner-Angaben vom 06.11. (USt-IdNr., Kontaktformular statt Telefon, kein
Datenschutzbeauftragter). Die früheren **[[PRÜFEN: …]]**-Marken stehen nicht mehr im Text; jede Frage steht unverändert in
[../legal/ANWALTSMAPPE.md](../legal/ANWALTSMAPPE.md), Abschnitt „Offen nach Freischaltung 06.11.“. **Die Anwaltsprüfung ist
offen.** Die Freischaltung öffnet keine Zahlungen: Der Checkout bleibt `testers`, öffentliches Pro ist eine eigene
Owner-Freigabe (Geld). Das Kontaktformular ist zusätzlich im Seitenfuß von research.visionuniverse.de (`legal-notices.json` → `footer`) und im Fuß der Startseite von visionuniverse.de verlinkt. **Offen:** Impressum und Datenschutz der Landingpage (`landing/impressum/`, `landing/datenschutz/`) sind durch die Designprüfung (`landing/scripts/compare-research.mjs`, eingefrorene Basis) gesperrt und nennen USt-IdNr. und Kontaktformular noch nicht; das braucht einen eigenen PR, der die Basis bewusst fortschreibt (erledigt: USt-IdNr. und Kontaktformular stehen seit LR-1 dort). **Änderungsweg Landingpage:** Jede Änderung an `landing/impressum/`, `landing/datenschutz/` und den beiden ausgelieferten Fassungen unter `landing/legal-drafts/newsletter-*.html` braucht eine neue Revision in `landing/review/legal-revisions.json` (Owner-Freigabe im Feld `approval`, SHA-256 je Datei); zuletzt LR-3 vom 25.12.2026 (Tatsachenkorrekturen: Speicher-Eintrag `vu-theme-v1` für Hell/Dunkel, Links, Aktienreports online und als PDF, Stand-Datum). Danach LR-4 vom 25.12.2026 (Gesamtprüfung aller Rechtstexte): Datenschutz Abschnitt 8 nennt, wo „Cookie-Einstellungen“ tatsächlich steht (Fuß der Seiten mit Cookie-Hinweis; neuer Link im Fuß von Datenschutz und Impressum, der die Auswahl auf der Startseite öffnet), Abschnitt 10 nennt den Eintrag `vu-reel-karten-v1` des Reel-Players; die Lesefassungen `landing/legal-drafts/newsletter-*.txt` sind wieder wortgleich mit der ausgelieferten Fassung. LR-4 enthält außerdem (Owner-Vorgabe vom selben Tag: so knapp wie möglich, nur in den Rechtstexten) im Impressum einen Satz zur KI-Unterstützung und die Erklärung zur Verbraucherschlichtung wortgleich mit dem Konto-Impressum. LR-5 vom 27.12.2026 (Owner: „Das Gewinnspiel, die Teilnahmebedingungen dann bitte runternehmen.“): die Seite `landing/instagram/teilnahmebedingungen/` des beendeten Gewinnspiels ist entfernt, die alte Adresse leitet auf `/instagram/`, und Datenschutz Abschnitt 8 nennt die Teilnahmebedingungen nicht mehr unter den Seiten ohne Cookie-Hinweis. LR-6 vom 29.12.2026 (Owner-Entscheidung „Kategorien statt Namen“): der www-Datenschutz nennt Hosting und Newsletter-Versand als Kategorie mit Sitzland statt mit Namen; Google Analytics bleibt namentlich (Einwilligung). Die Texte unter `konto.visionuniverse.de/rechtliches/` tragen seit 29.12.2026 die Fassung `vu-recht-2026-12-29-1` (siehe unten). Ersetzt die Liste in
[RECHTLICHE_PRUEFUNG_CHECKOUT.md](../archiv/accounts/RECHTLICHE_PRUEFUNG_CHECKOUT.md).

## Einordnung der offenen Punkte (Stand 02.11.2026)

**Redaktionell erledigt (keine Wertung, nur Fakten):**
- Unternehmensangaben ausschließlich aus dem bestätigten Impressum (Tabelle unten); nichts ergänzt.
- AGB Abschnitt 5: Preis ohne festen Betrag – maßgeblich ist der vor der Bestellung angezeigte, in der
  Vertragsbestätigung genannte Bruttopreis (Preise sind über die Tarifverwaltung änderbar, gelten nur für neue Abschlüsse).
- AGB und Datenschutz: Umsatzsteuer über Stripe Tax (Ausweis auf der Rechnung, Verarbeitung der Rechnungsadresse).
- Keine Shopify-Bezüge in den Konto-Texten (durch Tests gesichert). Der Fuß der Startseite verlinkt nicht mehr auf die
  stillgelegten Shopify-Rechtsseiten, sondern auf `konto.visionuniverse.de/rechtliches/…`; das tote Shopify-Newsletter-
  Formular ist durch einen Link zur Brevo-Anmeldung der Landingpage ersetzt.
- Technisch überholt und entfernt: fester Steuersatz (`txr_…`), Google Fonts (A9), Preis-Konstante `PRO_TERMS`.

**Angaben des Owners (dürfen nicht erfunden werden):** USt-IdNr., schneller Kontaktweg, Datenschutzbeauftragter,
Haltung zur Verbraucherschlichtung, Kundenkreis/Mindestalter, Protokollfristen – Fragebogen unten (A1, A8).

**Juristische Prüfung (Rechtsberatung):** A2 (AGB inkl. Preisangabe, Änderungs- und Sanktionsklausel), A3
(Widerrufsbelehrung, Einordnung digitale Dienstleistung), A4–A7 (Widerrufs- und Kündigungsfunktion,
Vertragsbestätigung, Button-Lösung), A8 (Datenschutz: AVV, Drittland, Fristen), A10 (Brevo-Kontaktliste), A11
(Newsletter).

**Steuerliche Prüfung (Steuerberatung):** A12 – Prüfliste in [STEUER.md](STEUER.md). Nicht als erfolgt gekennzeichnet.

## Wo die Texte liegen

Öffentlich ohne Login und **ohne die Research-Passwortmaske** (die Maske umschließt jede Seite auf research.visionuniverse.de;
deshalb liefert der Konto-Worker diese Seiten aus, ohne Skript, mit strenger CSP):

| Text | Adresse | Quelle |
|---|---|---|
| Übersicht | `https://konto.visionuniverse.de/rechtliches/` | `src/public-pages.mjs` |
| Impressum | `…/rechtliches/impressum` | `DOCS.impressum` |
| AGB Free und Pro (Preis, Laufzeit, Zahlung, Kündigung) | `…/rechtliches/agb` | `DOCS.agb`, `PRO_TERMS` |
| Widerrufsbelehrung (digitale Dienstleistung) | `…/rechtliches/widerrufsbelehrung` | `DOCS.widerrufsbelehrung` |
| Muster-Widerrufsformular | `…/rechtliches/widerrufsformular` | `DOCS.widerrufsformular` |
| Datenschutzhinweise (Konto, Abo, Anbieter, Newsletter) | `…/rechtliches/datenschutz` | `DOCS.datenschutz` |
| Newsletter-Hinweise (Brevo, DOI, Abmeldung) | `…/rechtliches/newsletter` | `DOCS.newsletter` |
| Risikohinweise und Haftungsausschluss | `…/rechtliches/risikohinweise` | `DOCS.risikohinweise` |
| Methodik, Quellen und Interessen (ersetzt „Hinweise nach MAR und WpHG“; alte Adresse leitet hierher) | `…/rechtliches/methodik` | `DOCS.methodik` |
| Kontaktformular (zweiter schneller Kontaktweg, § 5 Abs. 1 Nr. 2 DDG; Name, E-Mail, Nachricht → Brevo → info@visionuniverse.de, Honeypot, Ratenbegrenzung) | `…/kontakt` | `contactGet/contactPost` |
| Kündigungsfunktion (§ 312k BGB, „Jetzt kündigen“) | `…/kuendigen` | `cancelGet/cancelPost` |
| Elektronische Widerrufsfunktion (§ 356a BGB, „Vertrag widerrufen“ → „Widerruf bestätigen“) | `…/widerrufen` | `withdrawGet/withdrawPost` |

Verlinkt aus dem Fuß jeder Kontoseite (`/konto/**`, `/preise/`), aus Registrierung (AGB, Datenschutz), Tarifseite (AGB,
Widerrufsbelehrung, Muster), Abo-Seite (Kündigen, Widerrufen) und Stripe (Kundenportal und Checkout: AGB, Datenschutz).
Ein Browsertest (`scripts/account/journey-qa.mjs`) öffnet alle Seiten mobil/hell/dunkel, Chromium und WebKit, ohne Anmeldung.

Bestätigungen auf dauerhaftem Datenträger (E-Mail über Brevo, `billing.mail_outbox`):
- **Vertragsbestätigung** (§ 312f BGB) nach erfolgreichem Checkout: Vertragsinhalt, Preis, AGB, Widerrufsbelehrung und
  Muster-Formular als Text, Zeitpunkt der Zustimmung zum sofortigen Beginn (`contract_confirmation`).
- **Eingangsbestätigung des Widerrufs** sofort mit Inhalt, Datum und Uhrzeit (`withdrawal_receipt`).
- **Kündigungsbestätigung** wie bisher. Kündigung und Widerruf werden nie automatisch ausgeführt
  (`VU_CANCELLATION_AUTO_PROCESS = "false"`); Zuordnung und Ausführung durch eine berechtigte Person binnen 24 h.

## Unternehmensangaben (nur aus vorhandenen Quellen)

| Angabe | Wert | Quelle |
|---|---|---|
| Firma | RAM Consulting UG (haftungsbeschränkt) | `landing/impressum/` |
| Anschrift | Bahnhofplatz 15, 74189 Weinsberg | `landing/impressum/` |
| Vertretung | Ralf Andreas Müller, Geschäftsführer (nur Impressum, gesetzliche Pflicht; nicht in Zahlungsbeschreibungen) | `landing/impressum/` |
| Register | Amtsgericht Stuttgart, HRB 803400 | `landing/impressum/` |
| Steuernummer | 65204/71409 | `landing/impressum/` |
| E-Mail | info@visionuniverse.de | `landing/impressum/` |
| USt-IdNr. | DE461100952 | Owner 06.11.2026 |
| Schneller Kontaktweg | E-Mail und Kontaktformular `konto.visionuniverse.de/kontakt` (Antwort in der Regel innerhalb von 1–2 Werktagen); **keine Telefonnummer** | Owner 06.11.2026 |
| Datenschutzbeauftragter | nicht benannt, weniger als 20 Personen ständig mit automatisierter Verarbeitung befasst (§ 38 Abs. 1 BDSG; zwei Personen im Unternehmen) | Owner 06.11.2026 |

## Abnahmeliste

| # | Punkt | Stand im Code | Wer | Status |
|---|---|---|---|---|
| A1 | Impressum vollständig (USt-IdNr., Kontaktweg, Verbraucherschlichtung § 36 VSBG) | ergänzt 06.11.2026: USt-IdNr., E-Mail + Kontaktformular `/kontakt` (§ 5 Abs. 1 Nr. 2 DDG, EuGH C-298/07), kein Telefon; Erklärung § 36 VSBG wie im Entwurf. **Sobald eine geschäftliche Telefonnummer existiert, muss sie nachgetragen werden** (`COMPANY.phone` in `texts.mjs`: Impressum und Widerrufsbelehrung/Verbraucherinformationen nach Art. 246a EGBGB zeigen sie dann automatisch) | Owner | freigeschaltet 06.11.2026 (Owner), Anwaltsprüfung offen |
| A2 | AGB Free/Pro: Leistung, Preis (seit 02.11. ohne festen Betrag: maßgeblich ist der vor der Bestellung angezeigte und in der Vertragsbestätigung genannte Bruttopreis, derzeit 1,00 €/Monat; Preise sind über die Tarifverwaltung änderbar und gelten nur für neue Abschlüsse), monatliche Laufzeit, Verlängerung, Kündigung jederzeit zum Periodenende, Zahlung über Stripe, Änderungsklausel, Sanktionsregel, Kundenkreis/Mindestalter | Entwurf mit [[PRÜFEN]] | Rechtsberatung | **offen** |
| A3 | Widerrufsbelehrung: Einordnung digitale Dienstleistung vs. digitale Inhalte (§ 356 Abs. 4/5 BGB n. F.), Wertersatz § 357a, Übereinstimmung mit der aktuellen Muster-Belehrung (Anlage 1 Art. 246a EGBGB, Fassung ab 19.06.2026) | Entwurf; Checkout fragt ausdrücklichen Beginn und Kenntnis ab | Rechtsberatung | **offen** |
| A4 | Elektronische Widerrufsfunktion § 356a BGB: Beschriftung „Vertrag widerrufen“, Bestätigungsseite „Widerruf bestätigen“, nur Name, Vertragskennung, E-Mail, kein Grund, sofortige Eingangsbestätigung | umgesetzt, getestet | Rechtsberatung | umgesetzt, Prüfung offen |
| A5 | Kündigungsfunktion § 312k BGB ohne Login, „Jetzt kündigen“, Bestätigung | umgesetzt (öffentlich jetzt auch unter `konto.visionuniverse.de/kuendigen`) | Rechtsberatung | umgesetzt, Prüfung offen |
| A6 | Vertragsbestätigung § 312f BGB | umgesetzt (eigene E-Mail mit Volltexten) | Rechtsberatung | umgesetzt, Prüfung offen |
| A7 | Button-Lösung § 312j Abs. 3: letzte Schaltfläche bei Stripe heißt „Abonnieren“; ergänzender Text darüber („Mit „Abonnieren“ bestellst du Vision Universe Pro zahlungspflichtig für 1,00 € pro Monat inkl. USt. …“) | `custom_text.submit.message` | Rechtsberatung | **offen** |
| A8 | Datenschutzhinweise: Rechtsgrundlagen, Speicherfristen, Anbieter (Supabase, Cloudflare, Stripe, PayPal, Klarna, Brevo, GitHub Pages), Drittlandübermittlung (DPF/SCC), AVV je Anbieter | freigeschaltet 06.11.2026; Datenschutzbeauftragter: nicht benannt (§ 38 Abs. 1 BDSG); Kontaktformular ergänzt (Abschnitt 6); Fragen zu Fristen und Anbietern in der Anwaltsmappe | Owner + Rechtsberatung | freigeschaltet, Prüfung offen |
| A9 | Google Fonts auf `/analysten/` (Übermittlung an Google ohne Einwilligung) | behoben 30.10.2026: Schriften lokal (`/assets/fonts`); die Website lädt keine Drittinhalte mehr | – | erledigt |
| A10 | Brevo-Kontaktliste (A) ohne Einwilligung: Rechtsgrundlage Art. 6 Abs. 1 lit. b bzw. f DSGVO, nur Service-Kommunikation | Code trennt A und B; A ausgeschaltet | Rechtsberatung | **offen** |
| A11 | Newsletter (B): Einwilligungstext, DOI, Nachweis, Abmeldung, Tracking aus | umgesetzt; Text wortgleich mit der Landingpage (`vu-newsletter-v1`) | Rechtsberatung | umgesetzt, Prüfung offen |
| A12 | Umsatzsteuer: Ausweis, Rechnungsangaben, internationale Kunden (siehe [STEUER.md](STEUER.md)) | Preis inkl. USt (`inclusive`); Stripe Tax aktiv seit 30.10.2026 (`STRIPE_TAX_MODE = "automatic"`, `stripeTax: ok`); öffentlicher Checkout verlangt Stripe Tax | Steuerberatung | technisch umgesetzt, Bestätigung offen |
| A13 | Stripe öffentliche Angaben: Name in der Abrechnung, Abrechnungsbeschreibung (statement descriptor), Logo, Support-Adresse; keine Privatnamen | Befund 29.10.: Firma und Kontoauszug „VISION UNIVERSE“ korrekt, kein Privatname; Support-E-Mail/-URL leer, kein Logo, keine Steuer-ID für Rechnungen | Owner (Schritte in [STRIPE_BRANDING.md](../archiv/accounts/STRIPE_BRANDING.md)) | **offen** |
| A14 | Klarna als Zahlungsart für ein 1-€-Abo (Stripe zeigt nur, was zulässig ist) | dynamische Zahlungsarten | Owner | Entscheidung offen |
| A15 | Kapitalmarktrecht: Leistung als Analyse-Software, keine Anlageberatung/-vermittlung/Vermögensverwaltung (AGB Ziff. 2–4), Risikohinweise, Methodik/Quellen/Interessen, Owner-Linie Plan §11 (keine Empfehlungen, keine Anzeige nach § 86 WpHG, Umbauten L1–L7), Pflicht-Hinweise und App-Pflichtlinks (`assets/legal-notices.json`) | Fassung 4 als `vu-recht-2026-11-06-1` online, Pflicht-Hinweise im Frontend sichtbar (`legalApproved: true`); Einordnung und Fragen in [../legal/EINORDNUNG.md](../legal/EINORDNUNG.md), [../legal/ANWALTSMAPPE.md](../legal/ANWALTSMAPPE.md) | Owner + Fachanwalt Kapitalmarktrecht | **freigeschaltet 06.11.2026 (Owner), Anwaltsprüfung offen** |
| A16 | Datenlizenzen der kostenlosen Analysten-Quellen (Finnhub Free: Einstufungs-Konsens; FMP Free: Kursziele für eine kleine Liste): Anzeige auf einer öffentlichen, später kostenpflichtigen Seite, Quellenangabe, Weitergabe in Shards (`dashboard/data/analysts/`). Gezeigt wird nur der Konsens mit Quelle und Stand, kein eigenes Urteil. | Erzeuger und Daten umgesetzt (06.11.2026, intern sichtbar) | Owner + Rechtsberatung | **offen** (vor öffentlichem Start prüfen) |

A15 im Frontend: Die Hinweise sind eingebaut (`VUUI.legal(key)` in `assets/vu-ui.js`, einheitlicher Seitenfuß in `assets/site-navigation.js`, Atlas-Hinweis „ai“, Backtest-Hinweis mit Pflichtangaben im Supertrader). Sie sind seit 06.11.2026 sichtbar (`assets/legal-notices.json` `legalApproved: true`, Version `vu-hinweise-2026-11-06-1`, `node scripts/legal/sync-legal-notices.mjs`); `core/tests/legal-notices-frontend.test.mjs` prüft, dass die Kopie der JSON-Datei entspricht.

## Fragebogen für den Owner (R2)

**Beantwortet am 06.11.2026:** 1. USt-IdNr. DE461100952. 2. Keine Telefonnummer; E-Mail und Kontaktformular (`/kontakt`). 3. Kein Datenschutzbeauftragter (zwei Personen im Unternehmen, § 38 Abs. 1 BDSG). Fragen 4–6 sind mit den Entwurfsformulierungen freigeschaltet und als Anwaltsfragen in der Anwaltsmappe.

Bitte beantworten; die Antworten ersetzen die `[[OFFEN]]`-Stellen. Es werden keine Angaben erfunden.

1. **USt-IdNr.**: erteilt? Wenn ja, Nummer (Impressum, Rechnungen).
2. **Schneller Kontaktweg** (§ 5 Abs. 1 Nr. 2 DDG): geschäftliche Telefonnummer oder ein anderer unmittelbarer Weg (z. B.
   Kontaktformular mit Antwort binnen 60 Minuten)? Keine private Nummer.
3. **Datenschutzbeauftragter**: benannt (Name/Kontakt) oder nicht erforderlich (weniger als 20 Personen ständig mit
   personenbezogenen Daten befasst, § 38 BDSG)?
4. **Verbraucherschlichtung** (§ 36 VSBG): bereit oder nicht bereit, an Streitbeilegungsverfahren teilzunehmen?
   Vorschlag im Entwurf: „nicht bereit und nicht verpflichtet“.
5. **Kundenkreis**: Entwurf „Verbraucher und Unternehmer, Konto ab 18 Jahren“ – so bestätigen oder einschränken?
6. **Speicherfristen** (Datenschutz): Entwurf „Kontodaten bis zur Löschung, Rechnungs- und Buchungsdaten bis zu zehn
   Jahre“; offen sind die Fristen für Server- und Anbieterprotokolle.

## Freigabe und Umschalten auf öffentliches Pro

Technisch vorbereitet: `scripts/account/check-public-checkout.mjs` lässt `VU_CHECKOUT_ACCESS = "public"` nur zu, wenn die
Texte freigegeben sind (keine `[[OFFEN]]`/`[[PRÜFEN]]`, `LEGAL_STATUS = 'freigegeben'`), `VU_LEGAL_APPROVED` genau diese
Fassung nennt, die Live-Abrechnung freigegeben ist und Stripe Tax läuft. Der Worker begrenzt den Live-Checkout ohne
freigegebene Texte zusätzlich auf Tester.

Der Umschalt-PR ändert nur Text und Konfiguration: offene Stellen in `workers/vu-account/src/legal/texts.mjs` ersetzen,
dann `node scripts/account/go-live-config.mjs --legal-version=vu-recht-JJJJ-MM-TT-1 --tax=automatic --checkout=public`
(setzt Fassung, Status und Schalter in einem Schritt). Nach dem Merge rollt „Konten — Produktion automatisch“ aus; genau
**ein** Job wartet auf die Owner-Freigabe, weil Zahlungen geöffnet werden ([PRODUKTIONSPLAN.md](PRODUKTIONSPLAN.md)).
Kontrolle: `GET /v1/health` → `checkout: "public"`, `legalApproved: true`; `/preise/` zeigt „interner Testpreis“ nicht mehr.

Zurück: `VU_CHECKOUT_ACCESS = "testers"` (eigener PR, rollt ohne Freigabe aus) – bestehende Abos laufen bei Stripe weiter.
Bestehende Free-Konten werden nie automatisch kostenpflichtig: ein Abo entsteht nur durch einen eigenen Checkout mit
Bestätigung und Zahlung.

## Fassung `vu-recht-2026-12-25-1` der Konto-Texte (Gesamtprüfung 25.12.2026)

Owner-Auftrag 25.12.2026: Rechtstexte an den Stand des Produkts anpassen, so knapp wie möglich, keine Hinweise in
Produktoberflächen, Reels oder Artikeln, Lieferanten nicht einzeln aufzählen. Geändert ist nur Text und Versionsnummer
(`go-live-config.mjs --legal-version=vu-recht-2026-12-25-1 --tax=automatic --checkout=testers`); Checkout bleibt `testers`,
Steuer `automatic`, kein weiterer Schalter.

| Text | Änderung | Beleg |
|---|---|---|
| Datenschutz 2 | „… was Konto, Vertrag, Sicherheit und die von dir genutzten Funktionen erfordern …“ | KI-Frage, Suchen, Kursschwellen |
| Datenschutz 3 | Cloudflare auch für „unsere Datendienste“; neuer Satz zur Vision Universe KI: Fragetext an einen KI-Dienstleister in den USA, Speicherung ohne Konto und ohne IP-Adresse (Rechtsgrundlage wie beim Kontaktformular formuliert) | `workers/vu-daten`, `workers/vu-ask` (Protokoll speichert nur Frage, Status, Ergebnis) |
| Datenschutz 4 | „deine gespeicherten Suchen und Kursschwellen“ | `src/searches.mjs`, `src/alerts.mjs` |
| Datenschutz 6, Newsletter | Brevo als „Brevo GmbH, Deutschland“ wie in der vom Owner abgenommenen www-Fassung (dort: Standardbedingungen für Kunden in Deutschland); das Repository belegt keinen anderen Vertragspartner | `landing/datenschutz/` Abschnitt 7 |
| Newsletter | „Öffnungen und Klicks messen wir ohne gesonderte Einwilligung nicht personenbezogen.“ (vorher „ausgeschaltet“) | `contactPixelTrackingConsent: false` in `src/brevo.mjs` und `landing/server/newsletter.mjs`; Brevo zählt anonym in Summen (`landing/NEWSLETTER.md`) |
| Datenschutz 10 | KI-Dienstleister in der Liste der US-Dienstleister | wie oben |
| Risikohinweise 3 | „Texte, Bilder und Stimmen in unseren Inhalten entstehen teilweise mit KI-Unterstützung und werden redaktionell verantwortet.“ | Owner-Entscheidung 10.11.2026 (kein Hinweis am Artikel), `docs/publishing/HANDBUCH.md` |

**Was die neue Fassung auslöst:** Neue Registrierungen speichern `terms_version = vu-recht-2026-12-25-1`
(`src/auth.mjs`), die Vertragsbestätigung nennt sie (`src/mail.mjs`), die öffentlichen Seiten zeigen den neuen Text.
Bestehende Konten müssen nicht neu zustimmen; eine solche Abfrage gibt es im Code nicht. Registrierung, Checkout
(`testers`) und Steuer ändern sich nicht. Nach dem Merge rollt „Konten — Produktion automatisch“ aus; Kontrolle
`GET /v1/health` → `legalApproved: true`.

**Nicht aufgenommen:** App-Mitteilungen (Geräte-Token, Versand über Google/Apple): nur in der App für iOS/Android erreichbar,
die noch nicht in den Stores ist; vor dem App-Start ergänzen (N11). ManyChat: nicht im Einsatz (Owner 25.12.2026).

## Fassung `vu-recht-2026-12-29-1` der Konto-Texte: Kategorien statt Namen (Owner 29.12.2026)

Owner-Entscheidung 29.12.2026: Dienstleister werden in den Rechtstexten nicht mit Namen genannt, sondern als Kategorie mit
Sitzland (Art. 13 Abs. 1 lit. e DSGVO: „Empfänger oder Kategorien von Empfängern“). Zwecke, Rechtsgrundlagen, Speicherdauern
und der Hinweis auf Drittländer samt Grundlage bleiben. Geändert ist nur Text und Versionsnummer
(`go-live-config.mjs --legal-version=vu-recht-2026-12-29-1 --tax=automatic --checkout=testers`).

| Text | Vorher | Nachher |
|---|---|---|
| Datenschutz 3 | „Hosting: GitHub Pages (GitHub, Inc., USA) … Cloudflare, Inc. (USA) …“ | „zwei Hosting- und Infrastruktur-Dienstleister mit Sitz in den USA“ mit denselben Aufgaben |
| Datenschutz 4 | „Supabase, Inc. als Auftragsverarbeiter mit Datenspeicherung in Frankfurt am Main (EU)“ | „ein Datenbank-Dienstleister mit Sitz in den USA als Auftragsverarbeiter mit Datenspeicherung in Frankfurt am Main (EU)“ |
| Datenschutz 6, 7, Newsletter | „Brevo (Brevo GmbH, Deutschland)“ | „ein E-Mail-Versanddienstleister mit Sitz in Deutschland“ |
| Datenschutz 10 | „(GitHub, Cloudflare, Supabase, Stripe, der KI-Dienstleister …)“ | Kategorien, Stripe weiter mit Namen; neuer Satz „Auf Anfrage nennen wir dir die konkreten Empfänger deiner Daten.“ |

**Namentlich bleiben:** Stripe, PayPal und Klarna (Datenschutz 5, Bedingungen, Widerrufsbelehrung). Die Bestellung endet
sichtbar auf der Zahlungsseite von Stripe („Weiter zur Zahlung bei Stripe“, `konto/tarife/`), Stripe schickt eigene E-Mails,
und der Text nennt die drei als auch eigene Verantwortliche. Auf www bleibt Google Analytics namentlich (Einwilligung, LR-6).
Die interne Liste der Dienstleister für Auskünfte nach Art. 15 DSGVO steht in
[../legal/ANWALTSMAPPE.md](../legal/ANWALTSMAPPE.md) §9.

**Was die neue Fassung auslöst:** dasselbe wie bei `vu-recht-2026-12-25-1`: neue Registrierungen speichern die neue
`terms_version`, die Vertragsbestätigung nennt sie, die öffentlichen Seiten zeigen den neuen Text. Keine neue Zustimmung
bestehender Konten, Checkout bleibt `testers`, Steuer `automatic`.

**Datenquellen:** `/infos/#quellen` nennt lizenzierte Kursdatenanbieter nur noch als Kategorie; amtliche und öffentliche
Quellen (SEC, ESMA, GLEIF, FRED, EZB, IEX als Börse) und die Quellen der Analystenangaben bleiben (Vertragstest
`core/tests/legal-notices-frontend.test.mjs`).

## Fassung `vu-recht-2027-01-02-1` der Konto-Texte: Mein Depot (Owner-Auftrag 02.01.2027)

Der Owner hat beauftragt, Datenschutz und alle betroffenen Rechtstexte an „Mein Depot“ anzupassen. Geändert sind nur Text und
Versionsnummer; Checkout bleibt `testers`, Steuer `automatic`. Die Anwaltsprüfung bleibt offen (Anwaltsmappe N22 bis N24).

| Text | Änderung | Beleg |
|---|---|---|
| Datenschutz 3, neuer Absatz | Mein Depot: Screenshot wird auf dem Gerät gelesen, nicht übertragen, nicht gespeichert; lokal nur Werte und Anteile | `mein-depot/app.js`, `mein-depot/ocr/`, Browserlauf im Offline-Modus |
| Datenschutz 3, KI | fehlte bisher: zufällige Browser-Kennung, Tageszählung mit Hashes, vorherige Frage bei Rückfragen | `ask/app.js` (`clientId`, `previous`), `workers/vu-ask/src/gate.mjs` (`identities`, `sweep`) |
| Datenschutz 3, lokaler Speicher | auch Eingaben (Vorsorge); Ausnahmen ausdrücklich genannt | `vorsorge/app.js` |
| AGB 2, Risikohinweise 1 | „Wir fragen diese Umstände nicht ab“ traf auf Vorsorge und Mein Depot nicht zu; ersetzt durch eine Einordnung der Werkzeuge mit eigenen Eingaben | `docs/legal/EINORDNUNG.md` |
| Risikohinweise 3 | automatisch erkannte Angaben können falsch sein; ETF-Durchsicht zählt nur die größten Positionen | `products/mein-depot/producer/build-data.mjs` |

Nicht geändert: der kurze Menüsatz „… sind für alle gleich“ (`assets/legal-notices.json`; AGB 2 erklärt die Werkzeuge mit eigenen
Eingaben) und www-Datenschutz (Mein Depot liegt nicht auf www; Neufassung mit dem öffentlichen Start, N18).
