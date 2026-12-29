# Freigaben – was automatisch läuft, was der Owner freigibt

Stand 30.10.2026, verbindlich. Ziel: Normale Entwicklung braucht **keine** GitHub-Freigabe. Eine ausdrückliche
Owner-Freigabe bleibt nur für Geld, Preise, Secrets und Datenverlust. Eine einzige zusätzliche Umgebung (`account-auto`)
ist nötig – Begründung unten.

## Matrix

| Schritt | Workflow | Auslöser | Freigabe |
|---|---|---|---|
| Tests (Konten, Kern, Browser) | `account-ci.yml`, `core-ci.yml` u. a. | jeder PR und Push | **keine** |
| Website (research.visionuniverse.de) | GitHub Pages / Cloudflare Pages | Merge nach `main` | **keine** |
| Konto-Worker ausrollen (Code, öffentliche Konfiguration) | `account-production-auto.yml` → `worker` | Merge nach `main` (Worker/Migrationen) | **keine** |
| Nicht destruktive Migration | `account-production-auto.yml` → `migrationen` | Merge nach `main` | **keine** (automatische Prüfungen, s. u.) |
| Stripe, Brevo, Worker lesend prüfen | `account.yml` (Teil `pruefen`) | täglich 05:41 UTC, von Hand | **keine** |
| Datenbank-Sicherung (verschlüsselt) | `account.yml` (Teil `sicherung`) | täglich | **keine** |
| **Zahlungen öffnen oder Schutz entfernen**: Checkout erweitern (`off`→`testers`→`public`), Live-Abrechnung **ein**, Kündigungsautomatik **ein**, Stripe Tax **aus** | `account-production-auto.yml` → `zahlungsfreigabe` | nur bei genau so einer Änderung gegenüber dem laufenden Worker | **Owner** (`account-production`) |
| Einschränken oder geprüften Schutz hinzufügen: Checkout zurück (`public`→`testers`→`off`), Live-Abrechnung aus, Kündigungsautomatik aus, **Stripe Tax ein**, Rechtsfassung bestätigen (allein ohne Zahlungswirkung) | `account-production-auto.yml` → `worker` | Merge nach `main` | **keine** |
| **Preis ändern** (neue Abschlüsse; bestehende Abos behalten ihren Preis) | keiner – Tarifverwaltung `/konto/admin/tarife/` ([TARIFVERWALTUNG.md](TARIFVERWALTUNG.md)) | Betreiber mit Rolle `pricing_admin` | **ausdrückliche Bestätigung in der Oberfläche** (Vorschau, Passwort, Haken), keine GitHub-Freigabe |
| **Interne Backtest-Vorschau einschalten** (`VU_BACKTEST_REVIEW_ENABLED` → `"true"`) | `account-production-auto.yml` → `worker` (nach Merge) | nur per eigenem PR | **Owner** (ausdrückliche Zustimmung im PR; standardmäßig `"false"`) |
| **Supertrader „Folgen“/„Melden“ einschalten** (`VU_SUPERTRADER_ALERTS_ENABLED` → `"true"`, `ST_ALERTS_UI`, Migration aus `supabase/prepared/`) | `account-production-auto.yml` → `migrationen`, `worker` (nach Merge) | nur per eigenem PR nach der Anwaltsprüfung | **Owner** (Anwaltsergebnis zu ANWALTSMAPPE N8; standardmäßig aus) |
| **Watchlist-Alarme per E-Mail einschalten** (`VU_ALERT_EMAIL_ENABLED` → `"true"`, Secret `VU_ALERT_LINK_SECRET`; die Kursschwellen sind seit 06.12.2026 an: `VU_WATCHLIST_ALERTS_ENABLED = "true"`, `ALARME_KONTO`, Migration `supabase/migrations/20261206120000_watchlist_alerts.sql`, Owner-Ja im PR) | `account-production-auto.yml` → `migrationen`, `worker` (nach Merge) | nur per eigenem PR nach der E-Mail-Abnahme ([BREVO.md](BREVO.md) Abschnitt C) | **Owner** für Datenschutztext (Recht) und Secret; Code, Migration und Schalter mit grüner CI (standardmäßig aus) |
| **Analysten-Ratings (Benzinga) anliefern** (Migration `20261222120000_analyst_ratings.sql`, Worker `/v1/analysts/<Ticker>` nur angemeldet, Betriebswege `/v1/internal/analysts/*` mit Secret `VU_ANALYSTS_INGEST_KEY`) | `account-production-auto.yml` → `migrationen`, `worker` (nach Merge); Secret über `account.yml`, Teil ausrollen | Owner-Freigabe 22.12.2026 (Benzinga Schedule C-1.1.0: nur eingeloggt, keine Rohdaten im Repo) | **Owner** für das Secret (GitHub und Worker, gleicher Wert); Code und Migration mit grüner CI |
| **Rolle `backtest_reviewer` vergeben** | keiner – SQL über den Datenbankzugang des Betriebs | von Hand | **Owner** (ausdrückliche Zustimmung, wie `pricing_admin`) |
| **Stripe-Produkte, Portal, Webhook, Zahlungsmethoden** (Ersteinrichtung) | `account.yml` (Teil `stripe`) | von Hand | **Owner** (`account-production`, `account-dev`) |
| **Secrets** setzen/erneuern (Supabase, Stripe, Brevo, Firebase-Push `FCM_SERVICE_ACCOUNT`) | `account.yml` (Teil `ausrollen`) | von Hand | **Owner** (`account-dev`, `account-production`) |
| **Destruktive Migration** (DROP, TRUNCATE, Kundendaten ändern, RLS aus, Rollen, Preise) | `account.yml` (Teil `db-freigabe`) (Eingabe `DESTRUKTIV`) | von Hand | **Owner** (`account-dev`) |
| **Kündigungen ausführen**, Supabase Auth | `account.yml` (Teil `kuendigungen`), `account.yml` (Teil `auth`) | von Hand | **Owner** (`account-dev`) |

Code-Änderungen am Abrechnungscode sind **keine** Freigabesache: Sie laufen wie jeder Code über Tests und CI. Freigabepflichtig
ist, was Geld bewegt oder freischaltet – und das steht in der Konfiguration, nicht im Code.

## Wie die Automatik sich absichert

**Worker** (`account-production-auto.yml`):
1. nur von `main`; Tests, Produktionskonfiguration, `check-public-checkout.mjs` (öffentlicher Checkout nur mit freigegebenen
   Rechtstexten, bestätigter Fassung, Live-Freigabe, USt-Ausweis), Worker-Bundle;
2. `release-guard.mjs` vergleicht die zahlungsrelevanten Schalter der Konfiguration mit dem, was der **laufende** Worker unter
   `/v1/health` meldet – zustandslos, ohne Lauf-Historie – und bewertet die **Richtung**: Nur was Zahlungen öffnet oder
   einen Schutz entfernt, wartet auf die Owner-Freigabe in `account-production` (der Worker-Job prüft sie zusätzlich
   selbst, fail closed). Unbekannte Werte und ein nicht erreichbarer Worker gelten als freigabepflichtig. Stripe Tax
   einschalten ist automatisch, weil der Worker vor jedem Checkout prüft, dass Preis `inclusive` und Stripe Tax aktiv ist;
3. `wrangler deploy` ohne Secrets; danach muss `/v1/health` wieder zur Konfiguration passen.

**Migrationen** (`scripts/account/migrate-production.mjs`, aus PR #1063 übernommen und um den Produktionsfall ergänzt):
1. Historie: nur neue Dateien nach der letzten eingespielten Version;
2. statische Prüfung: kein DROP/TRUNCATE/DROP COLUMN/Typwechsel, kein RLS-Abschalten, kein Schreiben in Kundentabellen,
   keine Rollen, Preise oder Registrierungsschalter;
3. alle neuen Dateien in **einer** Transaktion (REPEATABLE READ) mit Integritätsprobe: jede bestehende Zeile jeder
   Kundentabelle bleibt inhaltsgleich, RLS/Rechte/Policies werden nicht schwächer, Testerrollen, Live-Preise und
   Registrierungsschalter bleiben gleich – sonst wird alles zurückgerollt (auch bei verstecktem SQL). Getestet gegen
   PostgreSQL, einschließlich „9 Migrationen + Kundendaten, die 10. läuft automatisch“.

**Umgebung `account-auto`**: Jeder Job, der sie nutzt, prüft vorher mit `check-auto-env.mjs`, dass sie existiert und nur
`main` erlaubt; fehlt sie, wird nichts ausgerollt (sonst würde GitHub sie ungeschützt anlegen). Ein Wächter-Test
(`workflow-environments.test.mjs`) sichert bei jeder Workflow-Änderung: `account-auto` nur in vier benannten Jobs und nur mit
fünf Secrets, nie aus Pull Requests; jeder Job in `account-dev`/`account-production` prüft die Freigabe selbst.

## Warum genau eine neue Umgebung

- In `account-dev` und `account-production` wartet **jeder** Job auf eine Freigabe (Required reviewers). Ohne Freigabe kommt
  kein Job an deren Secrets – das ist die Ursache der Freigabeschleife.
- Repository-Secrets wären ohne Freigabe nutzbar, aber **von jedem Branch** (auch aus PR-Branches). Für den Datenbankzugang
  ist das zu weit.
- Eine Umgebung **ohne** Reviewer, aber **nur für `main`**, ist das kleinste Mittel, das einen Secret ohne Menschen schützt:
  Nur Code, der in `main` angekommen ist (Tests, CI, Wächter), kommt heran.
- Reviewer aus `account-dev` zu entfernen, wäre keine Alternative: Dort liegen auch Supabase-Secret-Key und Management-Token
  (Auth-Einstellungen), die weiterhin Freigabe brauchen.

## Warum der Stripe-Tax-Wechsel am 30.10.2026 eine Freigabe brauchte

Bis dahin galt jede Abweichung eines Zahlungsschalters als freigabepflichtig, auch eine schützende. Seitdem zählt die
Richtung (oben). Derselbe Wechsel `none` → `automatic` rollt heute ohne Freigabe aus; Code-, Text-, Brevo- und
Migrationsänderungen bei unveränderten Zahlungsschaltern brauchten schon vorher keine.

## Einmalige Einstellungen (Owner, ca. 10 Minuten, danach nie wieder)

1. **Umgebung anlegen:** GitHub → Settings → Environments → *New environment* `account-auto`.
   - *Required reviewers*: **keine**
   - *Deployment branches and tags*: *Selected branches and tags* → Regel `main`
2. **Drei Secrets in `account-auto`:**
   - `VU_ACCOUNT_SUPABASE_DB_URL` – derselbe Wert wie in `account-dev` (Supabase → Connect → Session pooler URI)
   - `VU_ACCOUNT_SUPABASE_PUBLISHABLE_KEY` – derselbe Wert wie in `account-dev` (`sb_publishable_…`, öffentlich)
   - `VU_ACCOUNT_STRIPE_READ_KEY` – neuer Restricted Key im Stripe-Dashboard (Entwickler → API-Schlüssel →
     *Eingeschränkten Schlüssel erstellen*), **nur Lesen** für: Products, Prices, Payment method configurations, Webhook
     endpoints, Customer portal, Tax (settings, registrations, rates), Tax IDs, Account. Optional – ohne ihn fehlt nur der
     tägliche Stripe-Lesecheck.
3. **`account-dev`:** unter *Deployment branches* zusätzlich `main` erlauben, damit die freigabepflichtigen Workflows von
   `main` gestartet werden können (der Umweg über den Branch `ops/supabase-dev-migrations` entfällt).
4. Optional: Repository-Variable `VU_ACCOUNT_BACKUP_AGE_RECIPIENT` (`age1…`) für die tägliche Sicherung; danach kann das
   Repository-Secret `VU_ACCOUNT_BACKUP_DB_URL` gelöscht werden (die Sicherung nutzt jetzt `account-auto`).

Bis Schritt 1–2 erledigt sind, rollt die Automatik nichts aus (Hinweis im Lauf), und alles bleibt wie heute.

## Stillgelegt

- `account-dev-setup.yml`, `account-deploy.yml`: Das Supabase-Projekt heißt historisch „vision-universe-dev“, ist aber die
  Produktion; die Workflows hätten gegen die Produktion gearbeitet.
- Die Einmal-Workflows auf `ops/supabase-dev-migrations` werden nicht mehr gebraucht; der Branch bleibt nur als Archiv.

## Bewertung PR #1063

Übernommen: Umgebung `account-auto` mit Branch-Beschränkung, `migrate-production.mjs` (Integritätsprobe),
`account.yml` (Teil `db-freigabe`), Wächter-Test, Stilllegung der Dev-Workflows, Freigabeprüfung in `account.yml` (Teil `kuendigungen`).
Nicht übernommen: die Erkennung „zahlungsrelevant“ über Dateinamen und Suchwörter seit dem letzten Lauf – sie hätte fast jede
Worker-Änderung freigabepflichtig gemacht (das Problem bliebe); ersetzt durch den Vergleich der Schalter mit dem laufenden
Worker. Ebenso nicht: das zusätzliche Stripe-Produktmerkmal `vu_public_checkout` – die Freigabe des öffentlichen Checkouts ist
bereits dreifach gesichert (Rechtstexte, `VU_LEGAL_APPROVED`, Zahlungsfreigabe-Job). PR #1063 wird geschlossen.

## Interne Backtest-Vorschau (Stand 31.10.2026)

Technisch vorbereitet, **ausgeschaltet** und **niemandem freigegeben** ([BACKTEST_PREVIEW.md](../quant/BACKTEST_PREVIEW.md),
Abschnitt 9). Sichtbar wird sie erst, wenn beides zutrifft – zwei getrennte Owner-Entscheidungen:

1. **Schalter:** `VU_BACKTEST_REVIEW_ENABLED = "true"` in `workers/vu-account/wrangler.toml` (eigener PR mit Owner-Zustimmung).
   Ohne Schalter antworten alle Routen `/v1/admin/backtests*` mit 404 `PREVIEW_NOT_ACTIVATED`. Zurückschalten auf `"false"`
   ist jederzeit ohne Freigabe möglich.
2. **Rolle:** nur mit ausdrücklicher Zustimmung des Owners, nie von der Oberfläche aus (Supabase SQL-Editor):

   ```sql
   insert into public.user_roles (user_id, role)
   select id, 'backtest_reviewer' from auth.users where lower(email) = lower('<E-Mail der Prüferin/des Prüfers>')
   on conflict do nothing;
   ```

   Entziehen: `delete from public.user_roles where role = 'backtest_reviewer' and user_id = '<id>';`

Die Migration `20261031000100_backtest_reviewer.sql` fügt nur den Rollenwert hinzu und vergibt nichts; sie läuft als nicht
destruktive Migration automatisch. Eine öffentliche Anzeige, Navigation oder Zertifizierung ist damit **nicht** freigegeben.

## Supertrader Folgen/Melden (Stand 16.11.2026)

„Folgen“ (Fenster „Methode“) und „Melden“ (Fenster „Ablauf“, Stufen-Meldungen per App-Push) sind eingebaut, aber **aus bis zur
Prüfung durch einen Anwalt** (Owner 16.11.2026; Frage nach Anlageempfehlung/MAR: [ANWALTSMAPPE.md](../legal/ANWALTSMAPPE.md) N8,
[EINORDNUNG.md](../legal/EINORDNUNG.md)). Drei Teile schalten nur gemeinsam; der Vertragstest
`workers/vu-account/tests/st-alerts-switch.test.mjs` (ST-ALERTS-5) lässt keinen allein umschalten:

1. **Worker:** `VU_SUPERTRADER_ALERTS_ENABLED` in `workers/vu-account/wrangler.toml` (Entwicklung und Produktion `"false"`). Aus:
   `GET/POST /v1/supertrader/follows` und `POST /v1/supertrader/follows/remove` antworten 404 `SUPERTRADER_ALERTS_NOT_ACTIVATED`
   (ohne Sitzungs- oder Datenbankabfrage), der Cron liest den Kandidatenstand nicht und verschickt keine Stufen-Meldung (die
   Watchlist-Tagesübersicht bleibt wie bisher), der Datenexport liest `supertrader_follows` nicht.
2. **Frontend:** `var ST_ALERTS_UI = false;` in `supertrader/assets/st-redesign.js`. Aus: keine Knöpfe „Folgen“/„Melden“, kein
   Hinweis, `st-follow.js` wird nicht geladen; die Fenster sehen aus wie vorher. Die Meldungsliste im Konto
   (`/konto/einstellungen/#supertrader-meldungen`) fragt bei `var ST_ALERTS_KONTO = false;` (`konto/supertrader-meldungen.js`)
   gar nicht erst an und bleibt verborgen; eingeschaltet bleibt sie verborgen, solange der Worker 404 antwortet.
3. **Migration:** vorbereitet als `supabase/prepared/supertrader_follows.sql`, **nicht ausgerollt** (die Automatik liest nur
   `supabase/migrations/`; in der Produktion entsteht nichts). Die SQL-Tests spielen sie nur in die Testdatenbank ein.

**Einschalten** (eigener PR nach der Anwaltsprüfung, Owner-Zustimmung im PR): Datei nach
`supabase/migrations/<Zeitstempel nach der letzten Migration>_supertrader_follows.sql` verschieben (nicht destruktiv, läuft über
`migrationen` automatisch), beide Werte von `VU_SUPERTRADER_ALERTS_ENABLED` auf `"true"`, `ST_ALERTS_UI = true` und `ST_ALERTS_KONTO = true` setzen,
`ASSET_V` in `supertrader/assets/supertrader.js` erhöhen. Zurückschalten: beide Schalter auf aus; die Tabellen dürfen bleiben.

