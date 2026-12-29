# Brevo – Kontaktverwaltung und Newsletter

Stand 29.10.2026. Supabase bleibt führend; Brevo bekommt nur, was der jeweilige Zweck braucht. Beide Teile sind in Produktion
**ausgeschaltet** (`VU_BREVO_SYNC = "false"`, `VU_NEWSLETTER = "false"`), bis die Listen angelegt sind und die rechtliche
Abnahme vorliegt ([RECHTLICHE_ABNAHME.md](RECHTLICHE_ABNAHME.md) A10, A11). Code: `workers/vu-account/src/brevo.mjs`,
Migration `supabase/migrations/20261029000100_produktivstart.sql`. Schlüssel: Repository-Secret `BREVO_API_KEY`, bereits als
Worker-Secret gesetzt (Transaktionsmails); er erscheint in keinem Log.

## Bestand vor dieser Änderung

- Supabase-Konten wurden **nicht** zu Brevo-Kontakten. Brevo verschickte nur Auth-Mails (SMTP) und Kündigungsbestätigungen
  (API, Transaktion – kein Kontakt, keine Liste).
- Die Landingpage (`landing/server/newsletter.mjs`) führt die Newsletter-Anmeldung mit Double-Opt-in: Liste **4**, Vorlage
  „VU | Newsletter | DE | API Double Opt In | v1“, Einwilligung `vu-newsletter-v1`.
- Ob Konto-Adressen schon als Kontakte (z. B. aus der Landingpage) existieren, meldet der Lauf unten nur als Zahl.

## A Kontaktverwaltung (ohne Werbung)

Zweck: Vertrags- und Servicekommunikation (Konto, Abo, Kündigung, Widerruf, Änderungen der Bedingungen). Rechtsgrundlage nach
Entwurf Art. 6 Abs. 1 lit. b DSGVO (Vertrag) bzw. lit. f – **Prüfung offen**. Diese Listen dürfen nie für Werbung genutzt
werden.

| Liste | Inhalt |
|---|---|
| Vision Universe App – Nutzer | jedes Konto mit bestätigter E-Mail |
| Vision Universe App – Free | Konten ohne aktives Pro |
| Vision Universe App – Pro | Konten mit aktivem Pro (aus `billing.entitlements`) |

- Übertragen: E-Mail und Merkmal `VU_TARIF` (`FREE` | `PRO`). Kein Name, keine Watchlist, keine Zahlungsdaten.
- Abgleich alle 10 Minuten (Worker-Cron) aus `billing.brevo_contacts` (`billing_brevo_pending`): neu, Tarifwechsel,
  geänderte Adresse.
- Konto gelöscht oder E-Mail geändert → Datenbank-Trigger legt einen Auftrag `remove` an (`billing.brevo_jobs`); der Worker
  löscht den alten Kontakt bei Brevo. Fehler werden je Eintrag vermerkt und wiederholt.
- Eine Abmeldung (Blockliste) bei Brevo wird respektiert; Servicemails nach § 312f/§ 312k laufen als Transaktionsmail weiter.

## B Newsletter (nur mit Einwilligung)

- Registrierung: **freiwillige, nicht vorausgewählte** Checkbox mit dem Einwilligungstext und Link auf die
  Newsletter-Hinweise. Keine Voraussetzung für Free oder Pro.
- Bestehende Konten: Opt-in in `/konto/einstellungen/` („Newsletter“). Niemand wird nachträglich oder automatisch eingetragen.
- Ablauf: Wunsch → `billing.marketing_consents` (`requested`, Textfassung, SHA-256 des Wortlauts, Quelle `signup`/`settings`,
  Zeitpunkt) → Brevo-DOI-Mail mit der bestehenden Vorlage (`pending`, Pixel-Tracking aus) → Klick im Postfach → Kontakt in
  Liste 4 → `confirmed` (Zeitpunkt der Bestätigung). Nach 30 Tagen ohne Bestätigung `expired`.
- Nur `confirmed` setzt `user_settings.marketing_emails = true`; Konten können das Feld nicht selbst schreiben.
- Abmeldung: Link in jeder Newsletter-Mail (Brevo) oder in den Einstellungen → `withdrawn`, Kontakt aus Liste 4.
  Abmeldungen bei Brevo übernimmt der Abgleich.
- War die Adresse über die Landingpage schon bestätigt, gibt es keinen zweiten DOI (`BEREITS_BESTAETIGT`).
- Nachweis: Zeile in `billing.marketing_consents` (Text, Fassung, Hash, Quelle, Zeitpunkte, Status) plus DOI-Protokoll bei Brevo.
- Der Worker versendet **keine** Newsletter und keine Kampagnen; das bleibt eine Entscheidung im Brevo-Konto.

Segmente bei Brevo (ergeben sich aus Listen und Merkmal, keine eigenen Objekte nötig):
registriert = Liste „Nutzer“; Newsletter bestätigt = Liste 4; Free/Pro = Listen bzw. `VU_TARIF`.
Für Werbung nur Liste 4 verwenden – nie eine Schnittmenge mit A ohne Liste 4.

## Stand Produktion (29.10.2026, Lauf „Konten — Produktivstart einspielen“ #1)

- Angelegt: Ordner „Vision Universe App“, Listen **11** Nutzer, **12** Free, **13** Pro, Merkmal `VU_TARIF`; eingetragen in
  `[env.production.vars]`. Noch keine Kontakte in diesen Listen (Abgleich aus).
- Liste 4 „VU | Newsletter“: 137 Kontakte. Von 1 bestätigten Konto ist 1 schon Brevo-Kontakt und in Liste 4 (über die
  Landingpage angemeldet), 0 gesperrt.
- DOI-Vorlage (id 8): Der erste Lauf meldete `doiTemplate: false`. **Ursache lag im Prüfskript, nicht in Brevo:** Brevo liefert
  `doiTemplate` nur beim Einzelabruf `GET /v3/smtp/templates/{id}`, nicht in der Vorlagenliste. Worker und
  `brevo-setup.mjs` prüfen seit PR „Produktivstart vorbereiten“ wie die Landingpage über den Einzelabruf. Die Vorlage gilt als
  passend, wenn alle Bedingungen erfüllt sind (`doiProblems` in `src/brevo.mjs`):
  Name exakt „VU | Newsletter | DE | API Double Opt In | v1“, aktiv, `doiTemplate: true`, Tag `optin`, Link `{{ params.DOIurl }}`,
  **kein** alter Platzhalter `{{ doubleoptin }}`, Einwilligungstext `vu-newsletter-v1` wortgleich im Inhalt.
  Der nächste Brevo-Lauf gibt je Bedingung „passt“ oder die konkrete Abweichung aus (z. B. `KEINE_DOI_VORLAGE`,
  `ALTER_DOI_PLATZHALTER`, `EINWILLIGUNGSTEXT`). Erst bei „passt“ `VU_NEWSLETTER = "true"`.
  Die Landingpage verschickt mit genau dieser Prüfung bereits DOI-Mails (Liste 4 wächst), die Vorlage passt also sehr
  wahrscheinlich. Meldet der Lauf dennoch eine Abweichung, wird nur das genannte Merkmal in Brevo korrigiert
  (*Transaktional → Vorlagen*, Vorlage 8); Wortlaut und Name bleiben unverändert, weil die Landingpage sie ebenfalls prüft.

## Einrichten

1. Probelauf: Workflow „Konten — Brevo einrichten“ (`scripts/account/brevo-setup.mjs`) ohne Anwenden. Meldet Ordner, Listen,
   Merkmal, Liste 4, DOI-Vorlage – nur IDs und Zähler, keine Adressen.
2. Anwenden: legt Ordner „Vision Universe App“, die drei Listen und `VU_TARIF` an (nie ändern, löschen, Kontakte anlegen).
3. IDs in `[env.production.vars]` eintragen (`VU_BREVO_LIST_USERS/FREE/PRO`; `VU_BREVO_LIST_NEWSLETTER = "4"` ist gesetzt).
4. Nach Abnahme: `VU_BREVO_SYNC = "true"` bzw. `VU_NEWSLETTER = "true"` (eigener PR), ausrollen. `GET /v1/health` zeigt
   `contactSync` und `newsletter`.

Lokal: `node scripts/account/dev-server.mjs --newsletter` simuliert Brevo (`POST /__dev/brevo/confirm?email=…`,
`/__dev/brevo/unsubscribe?email=…`, `/__dev/cron`).

## C Watchlist-Alarme per E-Mail (Sammelmail, ausgeschaltet bis zur Abnahme)

**Stand 06.12.2026 (Owner: keine E-Mail, Kursschwellen im Dashboard):** Die Kursschwellen sind eingeschaltet
(`VU_WATCHLIST_ALERTS_ENABLED = "true"`, Migration `supabase/migrations/20261206120000_watchlist_alerts.sql`), der Zustellweg E-Mail bleibt **aus** über den eigenen Schalter
`VU_ALERT_EMAIL_ENABLED = "false"`: keine Sammelmail, kein Abmeldelink, kein Mailwunsch speicherbar, auch mit gesetztem Secret
(Test ALARME-16). Es wurde keine Alarm-Mail verschickt. Wer die E-Mail später einschaltet, setzt zusätzlich zu den Schritten
unten `VU_ALERT_EMAIL_ENABLED = "true"` (Schritt 4); Migration und Hauptschalter sind dann schon da.

Stand 29.11.2026 (Owner: „Alarme zustellbar machen“): gebaut, zunächst ganz ausgeschaltet. Fachliche Beschreibung:
[WATCHLIST.md](WATCHLIST.md) §7a. Code: `workers/vu-account/src/alerts.mjs`, Vorlage `src/mail.mjs#alertDigest`,
Oberfläche `konto/alarme.js`, Migration `supabase/migrations/20261206120000_watchlist_alerts.sql`.

**Trennung von A und B.** Die Sammelmail ist eine transaktionale Benachrichtigung auf ausdrücklichen Wunsch des Kontos,
kein Newsletter und keine Werbung:

| | A Kontaktverwaltung | B Newsletter | C Watchlist-Alarme |
|---|---|---|---|
| Auslöser | jedes bestätigte Konto | Checkbox + Brevo-DOI | Konto schaltet je Alarm-Art „E-Mail“ ein und bestätigt den Wortlaut `vu-alarm-mail-v1` |
| Nachweis | `billing.brevo_contacts` | `billing.marketing_consents` | `public.alert_email_settings` (Arten, Textfassung, Zeitpunkt; die Datenbank setzt den Zeitpunkt) |
| Brevo | Kontakt in Listen 11–13 | Kontakt in Liste 4 | **kein Kontakt, keine Liste**; nur `POST /v3/smtp/email` (wie Kündigungsbestätigung), Kennzeichen `vu-watchlist-alerts` |
| Empfänger | – | bestätigte Newsletter-Adresse | nur die bei der Registrierung bestätigte Kontoadresse (`auth.users.email_confirmed_at`) |
| Abmeldung | – | Brevo-Link, Einstellungen | signierter Link in jeder Mail (`/alarme/abmelden`, HMAC, auch Ein-Klick `List-Unsubscribe-Post`), Einstellungen |

Eine Newsletter-Einwilligung schaltet keine Alarm-Mail ein und umgekehrt; eine Alarm-Abmeldung berührt Newsletter,
App-Push und Watchlist nicht. Die Alarm-Mail enthält keine Werbung und keinen Hinweis auf Angebote. Entscheidung
(dokumentierte Empfehlung): kein zweiter Bestätigungsklick je Alarm-Wunsch, weil nur an die bereits per Bestätigungsmail
geprüfte Kontoadresse versendet wird und der Wunsch angemeldet im Konto mit Wortlaut gespeichert ist; ob das genügt, ist
Frage an die Rechtsberatung (unten, Schritt 2).

**Inhalt jeder Mail:** Ereignisse der eigenen Watchlist je Kürzel mit Link `/aktie/#/<TICKER>` und Stichtag, ausgelöste
Kursschwellen, Pflicht-Hinweis wortgleich aus `assets/legal-notices.json` (`notices.footer.text`), „Forschung, nicht
zertifiziert“ bei nicht freigegebenen Methoden, Anbieter mit Impressum/Datenschutz/Risikohinweisen, Link zu den
Einstellungen, Abmeldelink. Wortwahl nach [WORTWAHL.md](../legal/WORTWAHL.md) (Test ALARME-12). Höchstens eine Mail je
Konto und UTC-Tag, frühestens ab `VU_ALERT_MAIL_HOUR_UTC` (6), höchstens `VU_ALERT_MAIL_DAILY_CAP` (250) Mails je Tag
(das Tageskontingent des Brevo-Tarifs teilt sich die Sammelmail mit Auth- und Vertragsmails; vor dem Einschalten prüfen).
Versandnachweis `public.alert_email_log` (Konto, Tag, Stand; keine Adresse, kein Inhalt; 90 Tage). Keine Adressen in Logs.

### Abnahme und Einschalten (Reihenfolge)

| # | Schritt | Wer | Freigabe |
|---|---|---|---|
| 1 | Absender prüfen: `konto@visionuniverse.de` in Brevo verifiziert, Domain authentifiziert (SPF, DKIM, DMARC); Tageskontingent des Brevo-Tarifs gegen `VU_ALERT_MAIL_DAILY_CAP` halten | Betrieb | keine (lesend) |
| 2 | Recht: Datenschutzhinweise um die Alarm-Mail ergänzen (Zweck, Rechtsgrundlage, Versanddienstleister als Kategorie ohne Namen (Owner 29.12.2026), Speicherdauer des Versandnachweises, Abmeldung) und Wortlaut `vu-alarm-mail-v1` sowie die Mailvorlage bestätigen; Frage, ob der Wunsch im Konto ohne zweiten Bestätigungsklick genügt | Owner + Rechtsberatung | **Owner (Rechtstexte)**: neue Fassung in `src/legal/texts.mjs`, `VU_LEGAL_APPROVED` |
| 3 | Secret `VU_ALERT_LINK_SECRET` (zufällig, mindestens 32 Zeichen) als Worker-Secret setzen; dazu reicht `account.yml` (Teil `ausrollen`) es wie `FCM_SERVICE_ACCOUNT` durch (Zeile im Einschalt-PR ergänzen) | Owner | **Owner (Secrets)**, `account-production` |
| 4 | Einschalt-PR für die E-Mail: `VU_ALERT_EMAIL_ENABLED = "true"` (Migration `supabase/migrations/20261206120000_watchlist_alerts.sql`, `VU_WATCHLIST_ALERTS_ENABLED = "true"` und `ALARME_KONTO = true` sind seit 06.12.2026 für die Kursschwellen gesetzt); dazu die Sätze „Keine E-Mail“ nachziehen (`konto/push-settings.js` `RULES` mit Test, Kommentar in `src/account.mjs`, Rolle der Datenart `watchlistEvents` in `core/registry/domains.json`). Der Vertragstest ALARME-3 lässt keinen Teil allein umschalten | Claude | grüne CI; der Versand an Nutzer setzt Schritt 2 und 3 voraus |
| 5 | Testversand: ein internes Konto schaltet eine Art und eine Kursschwelle ein; nächste Sammelmail prüfen (Darstellung in zwei Mailprogrammen, Links zur Aktie, Abmeldelink per Klick und Ein-Klick, kein zweiter Versand am selben Tag, `alert_email_log` = `sent`), danach abmelden und prüfen, dass nichts mehr kommt | Betrieb | keine |
| 6 | Zurückschalten jederzeit: beide Schalter auf aus (eigener PR, ohne Freigabe); die Tabellen dürfen bleiben | Claude | keine |

Brevo-Vorlage: Es gibt **keine** Vorlage in Brevo; Betreff, Text und HTML baut der Worker (`alertDigest`), damit Pflicht-Hinweis
und Abmeldelink nicht außerhalb des Repositorys geändert werden können.


## C Insights der Woche (Newsletter aus den Tagesartikeln)

Workflow „Brevo | Newsletter mit Versionsfreigabe“, `operation: draft`, `content_source: insights-woche`. Der Inhalt entsteht aus
`insights/artikel.json`: die neuesten bis zu fünf Artikel der letzten sieben Tage (Titel, Teaser, Link auf
`research.visionuniverse.de/insights/…`, Bild nur beim ersten Artikel), Betreff aus den Firmennamen, Pflichthinweis und Abmeldelink
im Fuß (`scripts/brevo/content/insights-woche/`). Gleicher Tag ergibt denselben Entwurf (kein Doppelentwurf). Danach wie jede
Kampagne: `test` an die zwei internen Testadressen, Hauptversand `send` nur mit Owner-Freigabe dieser Version.
