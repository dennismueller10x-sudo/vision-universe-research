# Persönliche Watchlist

Stand 26.10.2026 · Branch `claude/vision-universe-watchlist` · baut auf Draft-PR #926 (Konten und Abos) auf und ist wie diese
**ausgeschaltet**, bis `konto/config.js` einen Endpunkt bekommt.

## 1. Grundsatz

| Gehört dem Nutzer (Supabase) | Gehört allen (veröffentlichte Artefakte) |
|---|---|
| welche Instrumente er beobachtet (`instrumentId`), seit wann, Notiz, Benachrichtigungswünsche | Kurse, Quant-Faktoren, Technik, 52W-Hoch, Volumen, Supertrader-Zustände, Freigaben |

Es wird **kein** Kurs, Score oder Signal pro Nutzer gespeichert oder neu berechnet. Je Datenstand gibt es **eine** gemeinsame
Watchlist-Übersicht für alle Nutzer, gebaut im Release aus denselben Artefakten, die die Produktwelten ausliefern.

```
Browser /konto/watchlist/                     Aktienseite mit einheitlichem Kopf (heute eingebunden: Fundamental, Hedgefonds)
  │ GET /v1/watchlist  (Auswahl, RLS)           │ Lesezeichen (assets/watchlist-button.js) haengt sich an .vu-shead
  │                                             │   POST /v1/watchlist/items | …/remove  (ohne Neuladen)
  ▼                                             ▼
Worker vu-account ──JWT des Nutzers──▶ Supabase Postgres: watchlists, watchlist_items (RLS, Tarifgrenze)

Browser ──CDN──▶ /core/data/watchlist-summary-v1/meta.json + rows/<shardKey>.json   (nur die Scherben der eigenen Titel)
                 /core/data/watchlist-summary-v1/names.json                         (nur für Suche/Übernahme)
                 ▲ scripts/watchlist/build-summary.mjs im Release-Bau (wie stock-availability), nie committet
```

## 2. Datenquellen und Qualitätsstatus

Zeilenschlüssel ist die `instrumentId` aus dem Company Master (ADR-001). Ein Wert wird nur dem Listing zugeordnet, dessen kanonische
`securityId` (`core/identity.js`) die Quelle trägt, das **aktiv** ist und dessen **Währung** passt. Sonst bleibt der Abschnitt leer und
trägt den Grund (`LISTING_INACTIVE`, `LISTING_AMBIGUOUS`, `CURRENCY_MISMATCH`, `NOT_COVERED`, `SOURCE_MISSING`, `IDENTITY_QUARANTINED`).

**Ticker-Wiederverwendung (`IDENTITY_QUARANTINED`):** Für die Kennungen in `quant/config/ticker-reuse-quarantine.json` (gelesen
über `scripts/market/universe-source.mjs#loadTickerReuseQuarantine`, wie in Discover) handelt unter dem Ticker heute ein anderes
Wertpapier (z. B. ein ETF), als Name, Stamm und `securityId` meinen. Die Zeile bleibt mit `instrumentId`, Kürzel, Börse und
Listing-Status erhalten, damit gespeicherte Einträge erklärbar bleiben. Sie trägt aber keinen Namen der alten Identität (auch nicht
in `names.json`) und keinen Kurs, keine Faktoren, keine Technik und keine Supertrader-Zustände. `why` nennt für die Identität und
jeden betroffenen Abschnitt `IDENTITY_QUARANTINED`; `withheld` zählt die Fälle, `sources.master.identityQuarantine` nennt Datei
und Hash. Stand 31.10.2026: 13 Kennungen (ACTS BREW ENTL FTPA GNMX INVN NMBL NYNY PCLN TRIL USX WR WX). Fehlt die Datei, wird
nichts markiert; ist sie fehlerhaft, bricht der Bau ab.

In der Ansicht (`core/watchlist-view.js`) trägt die Identität den Zustand `WARN` (Listing bleibt `ACTIVE`) mit dem Text „Unter
diesem Kürzel handelt heute ein anderes Wertpapier; die frühere Zuordnung ist gesperrt, bis die Identität geklärt ist.“ Jeder
Abschnitt nennt denselben Text, `links` ist leer: kein Verweis nach Quant, Fundamental, Discover, Technical oder Supertrader, deren
Seiten noch die alte Zuordnung zeigen. `/konto/watchlist/` zeigt den Text als Warnchip, `/mein-dashboard/` verlinkt die Zeile nicht
(kein Verweis auf `/aktie/`, keine Vorschau).

| Abschnitt | Quelle | Regel in der Watchlist | Frist (domains.json) |
|---|---|---|---|
| Identität | `quant/data/universe/instruments/*.json` | Name, Börse, Währung; delistete Listings tragen keine Marktdaten | 48/168 h |
| Kurs | `quant/data/product/universe-list-v1.json.gz` (`published-close.js`, ADR-002) | letzter veröffentlichter Schluss in Listing-Währung, mit Datum | 1/2 Handelstage |
| Quant | `quant/data/product/factor-evidence-v1/*.json.gz` | sieben Faktoren mit Stufe aus der **Position** (`bandForPosition`); `validShard`, `screeningVersionState = CURRENT`, `publicationViolations`; **kein vollständiger gewichteter Gesamtscore** (`compositeAllowed=false`, `QUANT_V2_NOT_ACTIVE`; der Quant Score der Rangliste, `vu-quant-score-1.0.0`, steht nicht in der Watchlist; Quant zeigt auf der Aktienseite und in der Rangliste nur den Durchschnitt der Eigenschaften, „Gesamtwert (Durchschnitt)“ nach `vu-profile-mean-1.0.0`, keinen gewichteten Score; die Watchlist-Übersicht führt auch ihn nicht) | 72/120 h |
| 52W-Hoch, Volumen, Trend | `technical/data/screener-v1.json` | Plattformdefinition (Tageshoch ≥ 252-Sitzungen-Hoch, split-bereinigt). **Neues Hoch** nur bei aktuellem Stand; **nahe Hoch** ≤ 5 % darunter; **Hoch auf Wochen-/Monatsschluss** ist ein historisches Signal | 72/120 h + `fresh` je Titel |
| Supertrader | `supertrader/data/signals-core.json` + `registry-core.json` | offene Zustände je Strategie; **gültig** nur, wenn die Strategie freigegeben ist (LIVE, `CRITERIA_MET`, nicht `RESEARCH`, benannte Regelversion), das Signal **genau diese Version** trägt und der Zustand handelbar ist (SETUP, ENTRY_READY, TRIGGERED, ACTIVE) | 1/2 Handelstage |

Stand heute (Daten vom 23.10.2026): 7.809 Instrumente, 6.671 mit Kurs, 6.427 mit Quant-Faktoren, 5.642 mit Technik, 1.047 mit offenen
Supertrader-Zuständen. **Keine** Supertrader-Strategie ist freigegeben (alle `IN_REVIEW`, Darstellung „Forschung“). Die Watchlist zeigt
deshalb bei allen Titeln „Supertrader: Forschung“ bzw. „kein Setup“ und zählt **0** gültige Signale. Das ist der zutreffende Status.

### Sperren, die kein Datenupdate aufhebt

Ein späterer Datenlauf kann nichts von selbst freischalten. Jede Freigabe bleibt an die bestehende fachliche Freigabe gebunden:

| Fall im Datenupdate | Verhalten der Watchlist | Test |
|---|---|---|
| Quant veröffentlicht einen Gesamtscore (`compositeAllowed` ≠ false) | Der Quant-Abschnitt fällt aus (`QUANT_PUBLICATION_CHANGED`) und zeigt **keinen** Score. Anzeigen erst nach eigenem, freigegebenem PR | `Quant: veroeffentlicht die Quelle einen Gesamtscore …` |
| Strategie in Prüfung (`IN_REVIEW`) oder als Forschung dargestellt | „Forschung · nicht freigegeben“, zählt nicht | `Freigaben: nichts wird durch ein Datenupdate allein gueltig` |
| `CRITERIA_MET` ohne benannte Regelversion | nicht freigegeben | dto. |
| Freigegebene Version 2.0.0, Signal aus 1.0.0 | Forschung | dto. |
| Modus nicht LIVE (z. B. MODEL) | nicht freigegeben | dto. |
| Unbekannte Strategie im Signal | wird nicht gezeigt | dto. |
| Veralteter Stand | „veraltet“, zählt nicht, kein Ereignis | `Veraltete Daten …` |
| Kennung in der Ticker-Quarantäne | kein alter Name, kein Kurs, keine Faktoren, Technik, Supertrader; Grund `IDENTITY_QUARANTINED`; zählt nicht | `core/tests/watchlist-identity-quarantine.test.mjs` |

Die Freigabe selbst geschieht wie bisher in der Supertrader-Welt (Evidenz in `registry-core.json`, eigener PR mit Gate A). Die Watchlist
übernimmt sie nur.

**Veraltet:** Ist ein Abschnitt älter als seine Frist, steht „veraltet“ daneben. Er zählt dann in keiner Kennzahl der Liste, und es
entsteht kein Ereignis. Die Prüfung nach Handelstagen nutzt den Kalender aus `quant/config/market-calendar.json`, der in der Übersicht
mitgeliefert wird. Ein Handelstag gilt als fällig ab 06:00 UTC des Folgetags.

## 3. Datenbank und RLS

Migration `supabase/migrations/20261028000100_watchlist_personal.sql`. Sie baut auf den Tabellen aus #926 auf
(`watchlists`, `watchlist_items`, RLS, Tarifgrenzen).

| Baustein | Inhalt |
|---|---|
| Spalten | `user_id`, `instrument_id` (`^vu_[a-f0-9]+$`, kein Ticker), `ticker_at_add` (nur Anzeige), `added_at`, `note` (≤ 500), `alerts` (Opt-in je Ereignisart, geprüft) |
| Eindeutigkeit | Primärschlüssel (`watchlist_id`, `instrument_id`): ein Titel höchstens einmal je Liste |
| Indizes | `(user_id, added_at desc)` für das Lesen der eigenen Liste; `(instrument_id)` für den späteren Fan-out. Der reine `user_id`-Index entfällt, weil sein Präfix im neuen Index steckt |
| Funktionen (security invoker, RLS gilt) | `watchlist_default`, `watchlist_add` (idempotent), `watchlist_remove`, `watchlist_update`, `watchlist_import` (bis 500 Titel in einem Aufruf, stoppt an der Tarifgrenze) |
| Tarifgrenze | in der Datenbank (Free 20, Plus 100, Pro 500 Titel); Transaktionssperre gegen gleichzeitiges Überschreiten |
| Löschung | Konto löschen löscht Listen und Einträge per Cascade; der Export enthält sie |

**Verträglichkeit mit dem Kontomodell aus #926:**

| Punkt | Befund |
|---|---|
| Tabellen | keine neue Tabelle. `watchlists`/`watchlist_items` aus #926 werden ergänzt (Spalte `alerts`, zwei Indizes, ein Index ersetzt) |
| Tariflogik | dieselbe Funktion `enforce_watchlist_limits` (nur um eine Transaktionssperre erweitert); Grenzen aus `plan_features` |
| Herabstufung (Plus → Free) | nichts wird gelöscht; alles bleibt lesbar und entfernbar; neu hinzu kommt erst unter der Grenze (SQL-Test) |
| Kontolöschung, Export | unverändert über #926: Cascade bzw. `exportData` enthält Listen und Einträge (mit `alerts`) |
| Benachrichtigungen | `alerts` je Titel ergänzt `user_settings.notification_settings`; versendet wird nur, wenn **beide** zustimmen. Lesart (Z4, 06.11.2026): Das Konto muss die Art einschalten; der Eintrag stimmt zu, solange er sie nicht ausdrücklich ausschaltet (fehlender Schlüssel = Konto gilt). Versand nur als App-Push (`20261107000100_push_preferences.sql`), keine E-Mail (E-Mail-Sammelmail gebaut 29.11.2026, ausgeschaltet: §7a) |
| Datenvertrag | `core/contracts/user-data.schema.json` um `alerts` ergänzt |
| Migrationsreihenfolge | `20261028000100` nach allen Migrationen aus #926; `apply-migrations.mjs` spielt sie mit ein |

**Nachweise** (`supabase/tests/08_watchlist_personal.sql`, `workers/vu-account/tests/flows.test.mjs`):

- Ein zweiter Nutzer sieht fremde Einträge nicht, kann sie nicht ändern oder entfernen und keine fremde Liste befüllen. Mit
  untergeschobener `user_id` scheitert das Einfügen.
- Anonym gibt es weder Tabellen noch Funktionen.
- Doppeltes Merken ist idempotent.
- Ein Ticker als Kennung wird abgewiesen.
- Ungültige `alerts` werden abgewiesen, auch bei direktem `update`.
- Die Tarifgrenze greift serverseitig (HTTP 409).
- Schreiben braucht den CSRF-Kopf und eine erlaubte Herkunft.
- Nach einer Kontolöschung bleibt kein Eintrag zurück.

## 4. API (Worker `vu-account`)

| Route | Zweck |
|---|---|
| `GET /v1/watchlist` | Listen, Einträge (≤ 1.000), Grenzen des Tarifs; `Cache-Control: private, no-store` |
| `POST /v1/watchlist/items` | `{instrumentId, ticker?, listId?}` → `ADDED` (201) bzw. `ALREADY_PRESENT` (200) |
| `POST /v1/watchlist/items/remove` | `{instrumentId, listId?}` → `REMOVED` / `NOT_PRESENT` |
| `PATCH /v1/watchlist/items` | `{instrumentId, listId, note?, alerts?}` |
| `POST /v1/watchlist/import` | `{items:[{instrumentId, ticker}]}`: Übernahme der alten Browser-Watchlists in **einem** Datenbankaufruf (Workers Free: 50 Unteranfragen je Anfrage) |

Grenzen: 120 Schreibaufrufe pro Minute und Konto, Übernahme wie „sensitive“ (10 pro Stunde). Postgres-Meldungen werden auf stabile
Zustände abgebildet; nichts sonst aus der Datenbank erreicht den Browser.

## 5. Oberfläche

- **`/konto/watchlist/`**
  - Kennzahlen: beobachtet / Grenze, „Supertrader: erfüllt die Regel einer Methode“, neue 52W-Hochs, nahe Hoch, Volumen ≥ 2×, Prüfung offen.
  - Datenstand je Quelle.
  - Suche zum Hinzufügen (Tastatur).
  - Übernahme der alten Browser-Watchlists von Discover und Quant (nur auf Wunsch).
  - Suche, Filter, Sortierung (Relevanz, Ereignis, Unternehmen, Kürzel, hinzugefügt, Aktualität, je Faktor; **kein** Gesamtscore), Gruppierung nach Ereignis. Sichtbare Texte sagen seit 15.11.2026 (Owner) „Ereignis“, „Befund“ bzw. „Regel-Ergebnis“ statt „Signal“ (docs/legal/WORTWAHL.md); interne Schlüssel (`signal`, `VALID_SIGNAL`, `SUPERTRADER_SIGNAL`) bleiben.
  - Je Zeile: Kurs mit Datum, Statuschips, sieben Faktorbalken, Entfernen.
  - Aufklappbare Details: Faktoren mit Stufe, Supertrader je Strategie mit Freigabestufe, Technik, Notiz, Benachrichtigungen (gespeichert, noch nicht versendet), Links in die Produktwelten.
  - Faktorverteilung und Begriffe stehen in einem aufklappbaren Erklärteil.
- **Lesezeichen im Aktienkopf** (`assets/watchlist-button.js`):
  - Eine eigenständige Datei. Sie hängt sich an den einheitlichen Kopf (`.vu-shead`); das Kürzel kommt aus der Adresse (`core/stock-context.js#parse`).
  - Umschalten ohne Neuladen, mit kurzer Rückmeldung. Abgemeldet: dezente Aufforderung zur Anmeldung.
  - Ohne Freigabe: kein Lesezeichen, keine Anfrage an die Konto-API. Geladen werden nur die Komponente und `/konto/config.js` (wenige KB, im Cache).
  - **Eingebunden in Fundamental und Hedgefonds:** dort steht eine Zeile in `index.html`. Hedgefonds zeigt es nur auf Seiten mit Kürzel, nicht auf CUSIP-Seiten.
  - **Vorbereitet als eigene Draft-PRs** (je eine Zeile, auf diesem Branch aufbauend, einzeln freizugeben):
    - Discover (#948): `discover/index.html` (Discover-Gate: nur Discover-Pfade).
    - Supertrader (#949): `stockKit()` in `supertrader/assets/supertrader.js` lädt die Komponente nach (Gate A: nur Supertrader-Pfade; keine Seite wird neu erzeugt).
    - Quant/Chartbild (#951): `quant/index.html` ist byte-gesperrt (`docs/quant-recovery/v51/ui-protection.json`). Mit der Freigabe des Owners (26.10.2026) trägt der PR genau eine Änderung der Sperrdatei: den aus den Dateibytes berechneten Hash von `quant/index.html` nach der einen zusätzlichen Skriptzeile. Alle anderen Sperren bleiben unverändert.
    - Technical zeichnet den einheitlichen Kopf nicht und bekommt deshalb kein Lesezeichen.
- Hauptmenü, Dock und Chart-Designs sind unverändert. In der Konto-Unternavigation kam der Eintrag „Watchlist“ hinzu.

### Zusammenführung der lokalen „Beobachten“-Listen

Ohne Anmeldung merken sich die Produkte Aktien nur im Browser:

| Schlüssel | Format | Welt |
|---|---|---|
| `vu-discover-watchlist-v1` | Ticker-Liste (neueste zuerst, höchstens 100, Kürzel bis 24 Zeichen) | **die eine gemeinsame Liste:** Aktienseite `/aktie/` und Aktien-Fenster (`assets/vu-stock-sheet.js`), Herz im einheitlichen Aktienkopf (`assets/stock-navigator.js`: Technical, Fundamental, Hedgefonds, Elliott, Supertrader), Discover, Screener, Insights und seit 30.11.2026 Quant (`quant/app/ui.js#QX.watch`) |
| `vu.quant.watchlist.v1` | Ticker-Liste | früherer eigener Quant-Speicher; wird nicht mehr geschrieben, nur noch übernommen (siehe unten) |
| `vu2.watchlist.selection.v1` | `{version: "1.0.0", tickers}` | Quant-Watchlist |

**Europa (Owner 20.12.2026):** Die europäische Discover-Liste (`vu.core.europe.watchlist.v1`, `securityId`) wird übernommen, soweit
das Listing im Europa-Katalog (`discover/data/europe/catalog.json`) eine geklärte Identität (`instrumentId`, Status ACCEPTED) trägt:
565 von 754 Titeln. Die Übersicht (`scripts/watchlist/build-summary.mjs`, Spalten `rg` = `EUROPE`, `eu` = `securityId`, `lg`, `oc`/`ou`)
führt diese Titel mit Schlusskurs in Euro aus der Tagesreihe von Discover Europa (EZB-Referenzkurs vom Kursdatum, Hinweis
„umgerechnet aus CHF“), Tagesveränderung und Link auf `/discover/#/s/EUROPE/<securityId>`. Weitere Module je Titel aus dem echten Verfügbarkeits-Manifest
(`/core/data/stock-availability/<shard>.json`, `scripts/core/stock-availability.mjs`, `core/watchlist-view.js` 1.1.0
`availabilityShards`/`modules`): Quant Europa (`/quant/europa/#/<securityId>`), Technical, Chartbild, Elliott und Fundamental
erscheinen als Link, sobald der Erzeuger den Titel führt; Supertrader bleibt „nicht verfügbar“ (nur Schattenlauf). Keine Datenbankänderung: `watchlist_items.instrument_id` (`^vu_[a-f0-9]+$`) und
`ticker_at_add` (`SAP.DE`) passen schon. Die 189 Titel ohne geklärte Identität (DISCOVER_ONLY) bleiben auf dem Gerät und werden beim
Übernehmen genannt (`planMerge` → `localOnly`). Merken auf der Europa-Seite und im Screener schreibt angemeldet zugleich ins Konto
(`assets/watchlist-button.js#followListing`).

**Europa wie US (Owner 21.12.2026):** Die Übersicht trägt für Europa-Titel dieselben Abschnitte wie für US-Titel, soweit die Daten
veröffentlicht sind (`products/screener/producer/europe-product-columns.mjs`): Quant = sieben Faktoren mit Stufe aus
`quant/data/product/europe-quant-v1.json` (nur `eligible`, Rang im Europa-Universum; Gesamtscore wie bei US zurückgehalten),
Technik = RSI 14, 200-Tage-Linie und 52-Wochen-Hoch auf den Euro-Schlüssen der Europa-Reihe (kein Volumen, keine Trendstruktur:
die Reihe trägt beides nicht), Elliott = Hauptlesart der Europa-Chartbild-Datei. SEC-Berichte, 13F und Supertrader führen Europa
nicht (`EUROPE_NOT_COVERED`). Die Watchlist-Ereignisse (Quant-Stufenwechsel, Elliott, 200-Tage-Linie, 52W-Hoch) entstehen damit
auch für Europa; `/mein-dashboard/` zeigt sie unter „Was sich getan hat“ (`mein-dashboard/events.js#europe`). Die Zeile eines
europäischen Titels sieht aus wie die eines US-Titels (dieselben Chips, Faktorbalken und Abschnitte, Kurs in Euro); gesonderte
Europa-Hinweise und Modul-Chips gibt es nicht mehr, die Produktwelten stehen wie bei US unter „Alle Kennzahlen“.

**Eine Watchlist für alle Welten (Owner 30.11.2026):** Quant führte bis dahin eine eigene Liste; ein Herz auf `/aktie/` erschien in
Discover und im Screener, aber nicht in Quant, und „Beobachten“ in Quant nur dort. Quant liest und schreibt jetzt die gemeinsame Liste.
Der Bestand des alten Schlüssels wird beim ersten Laden von Quant einmal übernommen (`quant/app/ui.js#adoptLegacyWatch`,
`quant/tests/shared-watchlist.test.mjs`): Vereinigung, die gemeinsame Liste behält ihre Reihenfolge, die Quant-Titel folgen in ihrer
Reihenfolge; übernommene Titel verlassen den alten Schlüssel, ein leerer alter Schlüssel wird entfernt (damit idempotent: ein später
entfernter Titel kommt nicht zurück). Passt nicht alles unter die Grenze von 100, bleibt der Rest unverändert im alten Schlüssel, rückt
beim nächsten Laden nach, sobald Platz ist, und wird auf `/konto/watchlist/` weiter zur Übernahme ins Konto angeboten. Das Konto wird
dabei nicht beschrieben. Eigene Speicher behalten nur die europäische Discover-Liste (`securityId` statt Ticker, siehe nächster Absatz)
und die frühere Quant-Watchlist-Auswahl `vu2.watchlist.selection.v1` (keine Oberfläche schreibt sie mehr).

Ablauf nach der Anmeldung (`core/watchlist-view.js#legacyTickers`/`planMerge`, Seite `/konto/watchlist/`):

1. Die drei Schlüssel werden **nur gelesen**: Ticker im gültigen Format, ohne Dubletten, höchstens 500.
2. Jeder Ticker wird über `names.json` auf genau ein **aktives** Listing (`instrumentId`) aufgelöst. Mehrdeutige, delistete oder
   unbekannte Ticker werden genannt, aber nicht übernommen.
3. Bereits gespeicherte Titel werden übersprungen; die Zusammenführung ist eine Vereinigung über die `instrumentId`.
4. Erst auf Klick („Übernehmen“) gehen die Titel in **einem** Aufruf an `POST /v1/watchlist/import`. Die Tarifgrenze stoppt dort
   sauber, und die Meldung nennt die Zahl.
5. **Lokal wird nichts gelöscht oder geändert.**
6. Die Abfrage wiederholt sich, solange noch nicht übernommene Titel lokal stehen. Ausgeblendet bleibt sie erst, wenn nichts mehr
   offen ist.

#### Kopplung der lokalen Knöpfe (`assets/watchlist-button.js#couple`)

Discover und Quant koppeln ihre „Beobachten“-Knöpfe in je einem eigenen PR (siehe §11) über dieselbe Funktion. Sie
legt sich um die lokale Liste des Produkts (`{has, toggle}`), ohne deren Speicher zu ändern:

| Lage | Knopf zeigt „beobachtet“, wenn … | Klick |
|---|---|---|
| Konten aus (kein Endpunkt in `konto/config.js`) | lokal gespeichert | nur lokal, wie bisher |
| nicht angemeldet | lokal gespeichert | nur lokal, wie bisher |
| angemeldet | lokal **oder** im Konto gespeichert | schreibt lokal und Konto auf denselben Stand („an“ oder „aus“) |

- **Keine ungewollte Übernahme:** Beim Laden wird das Konto nur gelesen. Ein Titel, der nur lokal steht, geht erst durch einen Klick
  oder durch „Übernehmen“ auf `/konto/watchlist/` ins Konto.
- **Keine automatische Löschung:** Lokal wird nur entfernt, was der Nutzer selbst ausschaltet. Abmelden, Kontolöschung oder ein Fehler
  der Konto-API lassen die lokalen Listen unverändert; nicht angemeldete Nutzer behalten ihre Einträge.
- **Fehler im Konto** (z. B. Tarifgrenze): Die lokale Liste bleibt wie geklickt, das Ereignis `vu-watchlist-sync` nennt den Grund,
  und `/konto/watchlist/` bietet den Titel weiter zur Übernahme an.
- Die Listenansichten der Produkte (Discover „Watchlist“, Quant „Merkliste“) zeigen weiter die Liste dieses Geräts (seit 30.11.2026 dieselbe); die vereinigte
  Liste mit Kurs, Quant und Supertrader steht auf `/konto/watchlist/`.
- US-Listings mit genau einem aktiven `instrumentId`; europäische Listings über die `instrumentId` des Europa-Katalogs (siehe oben).
- Quant: `quant/app/page-stock.js` ist byte-gesperrt und bleibt unverändert (`quant/app/ui.js` mit `QX.watch` ist seit 11.11.2026 entsperrt). Die Kopplung legt
  sich zur Laufzeit um `QX.watch`, geladen über `assets/watchlist-button.js`, das #951 in `quant/index.html` einbindet. Ein Titel,
  der nur im Konto steht, erscheint im Quant-Knopf ab dem nächsten Zeichnen der Seite.

### Währung

Maßgeblich ist der Kurs in der **Währung des Listings**; er wird ohne Umrechnung gezeigt. Eine Euro-Anzeige ist nur vorbereitet:
`core/watchlist-view.js#inEuro` rechnet mit dem EZB-Referenzkurs aus dem vorhandenen Datenlauf (`quant/data/market/fx/ecb/`, in
`meta.json#sources.fx`). Verwendet wird nur ein Kurs vom Kursdatum oder höchstens 5 Kalendertage davor; sonst gibt es keinen Euro-Wert.
In der Oberfläche ist sie **nicht eingeschaltet**. Später könnte sie über `user_settings.display_currency` als zweite Zeile („≈ … €“)
erscheinen.

## 6. Speicher, Last und Kosten

Gemessen mit `scripts/account/watchlist-load.mjs`, PostgreSQL 16 lokal, 10.000 Nutzer. Es sind reine Ausführungszeiten in der Datenbank
mit RLS als Rolle `authenticated`; Netz und Supabase-Overhead kommen dazu.

| Titel je Nutzer | Zeilen | Tabelle | Indizes | gesamt | je Titel | Liste lesen p50 / p95 | Merken p50 | Fan-out |
|---|---|---|---|---|---|---|---|---|
| 25 | 250.000 | 25,6 MB | 41,9 MB | **67,6 MB** | 283 B | 0,22 / 0,29 ms | 4,8 ms | 0,06 ms |
| 50 | 500.000 | 51,2 MB | 85,3 MB | **136,5 MB** | 286 B | 0,37 / 0,54 ms | 5,0 ms | 0,07 ms |
| 100 | 1.000.000 | 102,4 MB | 166,4 MB | **268,9 MB** | 282 B | 0,73 / 0,86 ms | 5,1 ms | 0,08 ms |
| 200 | 2.000.000 | 204,7 MB | 335,2 MB | **540,0 MB** | 283 B | 1,36 / 1,74 ms | 4,7 ms | 0,11 ms |

**Einordnung:**

- **Supabase Free** hat 500 MB Datenbank. Mit der Free-Grenze von 20 Titeln belegen 10.000 Nutzer höchstens rund 55 MB.
  - Eine realistische Mischung: 85 % Free mit Ø 12 Titeln, 12 % Plus mit Ø 40, 3 % Pro mit Ø 120.
  - Das sind rund 190.000 Zeilen, also etwa 54 MB.
  - Erst Ø 100 Titel für alle 10.000 Nutzer verlangt **Supabase Pro** (8 GB enthalten, ca. 25 $/Monat, für Produktion ohnehin vorgesehen).
- **Antwort `GET /v1/watchlist`:** 200 Titel ≈ 34 KB JSON. Das sind 3 Unteranfragen an Supabase (Listen, Einträge, Tarif).
  - In der Simulation dauert das im Median 32 ms, mit psql-Prozessstart je Abfrage.
  - Die CPU im Worker liegt deutlich unter dem 10-ms-Limit von Workers Free, weil der Worker fast nur wartet.
- **Cloudflare Workers Free** erlaubt 100.000 Anfragen pro Tag. Das Lesezeichen merkt sich den Status 5 Minuten je Tab (`sessionStorage`).
  - Rechnung: 10.000 aktive Nutzer × (2 Watchlist-Aufrufe + ≈ 3 frische Aktienseiten) ≈ 50.000 Anfragen pro Tag.
  - Darüber reicht **Workers Paid** (5 $/Monat für 10 Mio. Anfragen).
- **Gemeinsame Übersicht über CDN**, für alle Nutzer gleich:
  - `meta.json` 2 KB gzip.
  - Je Scherbe Median 0,9 KB gzip, höchstens 4,5 KB.
  - `names.json` 149 KB gzip, nur bei Suche oder Übernahme.
  - Eine Liste mit 25 Titeln lädt rund 22 KB statt 347 KB für die ungeteilte Datei.
  - Bei 10.000 Nutzern und 30 Aufrufen im Monat sind das etwa 6,6 GB gegenüber 104 GB ungeteilt, also innerhalb des GitHub-Pages-Rahmens.
- **Keine Neuberechnung je Nutzer:** Die Übersicht entsteht einmal je Release in 0,7 s. Der Browser wertet nur aus, was angezeigt wird.

### Gesamter Kontobestand (10.000 Konten nach einem Jahr)

Gemessen mit `node scripts/account/watchlist-load.mjs --scenario=accounts`, PostgreSQL mit allen Migrationen.

Annahmen:

- 15 % zahlend, je zur Hälfte monatlich und jährlich, mit je 6 Zahlungsereignissen pro Rechnung.
- Watchlist-Mischung: 85 % Free mit Ø 12 Titeln, 12 % Plus mit Ø 40, 3 % Pro mit Ø 120.
- 1 % Kündigungen.

| Tabelle (inkl. Indizes) | Zeilen | Größe |
|---|---|---|
| `watchlist_items` | 184.640 | 47,8 MB |
| `billing.payment_events` | 60.018 | 16,2 MB |
| `invoices` | 10.003 | 4,8 MB |
| `watchlists` | 10.000 | 2,0 MB |
| `user_settings`, `profiles`, `user_roles` | je 10.000 | 3,7 MB |
| `subscriptions`, `billing.customers` | je 1.500 | 1,0 MB |
| **Kontodaten gesamt** (public, billing) | | **76,0 MB** |
| Datenbank inkl. Katalog | | 86,8 MB |
| Supabase Auth (Schätzung, nicht gemessen) | | **ca. 30–90 MB** |

Der Wert für Supabase Auth ist eine Schätzung: `auth.users` und Identitäten mit Indizes etwa 2–4 KB je Konto, also 20–40 MB. Dazu
kommen Sitzungen, Erneuerungstoken und Audit-Log mit etwa 10–50 MB pro Jahr; das Audit-Log lässt sich kürzen. Die echte Zahl liefert
der erste Integrationstest (§10).

**Summe:** etwa 120–180 MB nach einem Jahr. Supabase Free (500 MB) reicht. Für Produktion ist Supabase Pro trotzdem vorgesehen
(Backups, kein Pausieren nach einer Woche ohne Zugriff).

### Datentransfer und Limits

| Grenze | Rechnung (10.000 Konten, davon 30 % täglich aktiv) | Ergebnis |
|---|---|---|
| Cloudflare Workers Free: 100.000 Anfragen/Tag, 10 ms CPU, 50 Unteranfragen | 3.000 × ≈ 5 Konto-Aufrufe = 15.000/Tag; `GET /v1/watchlist` braucht 3 Unteranfragen; CPU wenige ms | Free reicht. Erst wenn **alle** 10.000 täglich aktiv sind: ≈ 50.000/Tag, weiter unter der Grenze |
| Supabase Free Egress: 5 GB/Monat | ≈ 5 KB je Konto-Aufruf (Einträge, Listen, Tarif) × 15.000/Tag × 30 | ≈ 2,3 GB/Monat. Bei 10.000 täglich Aktiven ≈ 7,5 GB → Pro (250 GB) |
| Supabase Free Auth: 50.000 aktive Nutzer/Monat | 10.000 | reicht |
| GitHub Pages: 100 GB/Monat (weiche Grenze) | gemeinsame Übersicht ≈ 22 KB je Watchlist-Aufruf × 3.000 × 2 × 30 | ≈ 4 GB/Monat |
| Antwortgröße | `GET /v1/watchlist` mit 200 Titeln ≈ 34 KB, typisch (18 Titel) ≈ 3–4 KB | |

## 7. Intelligente Watchlist: Ereignisse (im Release-Bau aktiv seit 06.11.2026)

`core/watchlist-view.js#events(vorher, nachher)` vergleicht zwei veröffentlichte Übersichten, also die Ergebnisse der bestehenden
Datenläufe. Es arbeitet deterministisch, je Instrument einmal und nicht je Nutzer, im Format `core/contracts/events.schema.json`
(Regelversion `watchlist-events-1.5.0`). Jede Seite wird zu ihrem eigenen `generatedAt` bewertet.

**Kursbewegung ab 5 % (`PRICE_MOVE`, seit 1.2.0):** Die Übersicht trägt je Titel die Tagesveränderung `d1` und den Vortag `dp`, berechnet über `quant/engines/published-close.js#dayChange` aus den beiden letzten Punkten derselben splitbereinigten Tagesreihe (ADR-002; ein Split erscheint nicht als Sprung; Lücken über sieben Tage ergeben keinen Wert). Ein Ereignis `DAILY_UP_5` bzw. `DAILY_DOWN_5` entsteht einmal je neuem Schlusstag, wenn der Betrag mindestens 5 % ist und der Kurs verfügbar (nicht veraltet) ist. Die Evidenz nennt Veränderung, Schluss, Vortag und Schwelle, keine Bewertung.

**Neuer Bericht bei der SEC (`EARNINGS`, seit 1.3.0):** Die Übersicht trägt je Titel den letzten Quartals- oder Jahresbericht aus der SEC-Consumer-Schicht (`quant/data/sec/consumer/`, `coverage.latestQuarter`/`latestAnnual`: Einreichungsdatum `rf`, Art `rk`, Periode `rp`, Periodenende `re`; der jüngere von beiden). Ist das Einreichungsdatum neuer als in der vorigen Übersicht, entsteht `QUARTERLY_REPORT` bzw. `ANNUAL_REPORT`; die Erstbeobachtung erzeugt nichts. Die Evidenz nennt Periode, Periodenende und Einreichungsdatum, keine Kennzahl und keine Bewertung.

**Neue 13F-Position (`FUND_13F`, seit 1.4.0):** Die Übersicht trägt je Titel aus den veröffentlichten Hedgefonds-Daten (`hedgefonds/data/stocks/`, 13F bei der SEC) das jüngste Quartal `fp`, die Zahl der meldenden Fonds `fc` und die Fonds mit **neuer** Position `fn` – nur die kuratierten großen Fonds der Hedgefonds-Seite (`hedgefonds.json#funds`, Namen in `sources.funds13f.funds`), nicht jeder Melder des Bulk-Satzes. Erscheint ein Fonds mit neuer Position, der in der vorigen Übersicht nicht stand, entsteht `NEW_POSITION` (je Titel ein Ereignis, Evidenz: Quartal, Fonds, Zahl der Halter). Erstbeobachtung still; keine Kauf- oder Verkaufsaussage.

**Elliott-Lesart (`ELLIOTT_CHANGE`, seit 1.5.0):** Die Übersicht trägt je Titel die Hauptlesart des Chartbild-Produkts (`quant/data/technical-intelligence/v3/shards/`, `pro.elliott`; zurückgehaltene Titel ohne Lesart): Status, Muster, Richtung, abgeschlossen, laufende Welle und ihr Status (`ew`, Stand `ewd`). `READING_CHANGED`, wenn Muster oder Richtung wechseln; `WAVE_CONFIRMED`, wenn bei gleicher Lesart die laufende Welle bestätigt oder das Muster abgeschlossen ist. Elliott bleibt ein experimentelles Strukturmodell (`model: EXPERIMENTAL` in der Evidenz), keine Richtungsaussage.

**Betrieb (Datenart `watchlistEvents`, aktiv seit 07.11.2026, `releaseOnly`):** Der erste Release mit Vorstand (07.11., Kurse 05.11. → 06.11.) erzeugte 2.532 Ereignisse, davon 1.223 `PRICE_MOVE`; die Tagesveränderungen stimmen mit der veröffentlichten Reihe überein. Im Register steht das Artefakt als `releaseOnly`: gegen das Repository `RELEASE_ONLY`, gegen die Seite normal bewertet. `pages-release.yml` holt vor dem Bau die zuletzt ausgelieferte Übersicht und die veröffentlichten Ereignisse von der Seite (`scripts/watchlist/fetch-published.mjs`, nur lesend); `scripts/vu2/build-release.mjs` vergleicht sie mit der neuen Übersicht und schreibt `/core/data/watchlist-events-v1.json` in die Auslieferung, mit den Ereignissen der vorigen Auslieferung im 48-Stunden-Fenster (`mergeWindow`). Nie im Repository. Fehlt der Vergleichsstand, entstehen keine Ereignisse; ein Fehler hält die Auslieferung nicht an. Zustellung nur als App-Push (`workers/vu-account/src/push.mjs`): höchstens eine gebündelte Nachricht am Tag, nur mit FCM-Zugang und eingeschalteter Art im Konto.

**Erzeuger:** `node scripts/account/build-watchlist-events.mjs --before=<Übersicht> --after=<Übersicht> --out=<Datei>`. Eine Übersicht ist
das ausgelieferte Verzeichnis `watchlist-summary-v1/` (meta + rows) oder ein ganzes Dokument (`.json`/`.json.gz`). `--out` ist Pflicht;
den kanonischen Ort `/core/data/watchlist-events-v1.json` verweigert er (Exit 3), solange die Datenart `watchlistEvents` in
`core/registry/domains.json` auf `PREPARED_DISABLED` steht. Kein Workflow, kein Zeitplan, keine Zustellung.

**Idempotenz:** `eventId = "ev_" + FNV-1a-64` über instrumentId, securityId (`core/identity.js`), Art, Unterart, Gegenstand (Faktor,
Strategie, Abschnitt), vorher, nachher und Datenstand. `occurredAt` ist das `generatedAt` der neueren Übersicht. Zwei Läufe mit denselben
Eingaben ergeben byte-gleiche Dateien.

| Ereignis | Regel |
|---|---|
| `PRICE_EVENT/NEW_52W_HIGH` | neues Hoch bei aktuellem Stand, vorher belegt und kein Hoch |
| `PRICE_EVENT/VOLUME_SPIKE` | relatives Volumen ≥ 2, vorher belegt und nicht |
| `TECHNICAL_CHANGE/TREND_STRUCTURE_CHANGED` | Trendstruktur wechselt (z. B. RANGE → BULLISH), beide Stände aktuell |
| `TECHNICAL_CHANGE/SMA200_CROSS_UP·DOWN` | Schluss wechselt über/unter die 200-Tage-Linie |
| `SUPERTRADER_SIGNAL/VALID_SIGNAL` | erstmals gültige Eignung (freigegebene Strategie, handelbarer Zustand) |
| `SUPERTRADER_SIGNAL/VALID_SIGNAL_ENDED` | gültige Eignung endet |
| `SUPERTRADER_SIGNAL/STATE_CHANGED` | Zustand einer Strategie wechselt; `presentation` RELEASED oder RESEARCH (Forschung ist keine Eignung) |
| `QUANT_CHANGE/FACTOR_BAND_UP·DOWN` | ein Faktor springt um mindestens zwei Stufen (kein Gesamtscore) |
| `QUANT_CHANGE/DATA_QUALITY_CHANGED` | `dataQuality` wechselt (PASS ↔ WARNING) |
| `DATA_STATE_CHANGE/SOURCE_UPDATED` | neuer Stichtag einer Quelle (Kurs, Quant, Technik, Supertrader); ohne Instrument |
| `DATA_STATE_CHANGE/SOURCE_STATE_CHANGED` | Frische einer Quelle wechselt, auch „Welt fehlt“ (UNAVAILABLE); ohne Instrument |
| `DATA_STATE_CHANGE/SECTION_STATE_CHANGED` | Abschnitt eines Titels wechselt AVAILABLE/STALE/UNAVAILABLE – nur, wenn nicht die ganze Quelle wechselte |

Erstbeobachtung, Delisting und gesperrte Identität erzeugen kein Ereignis.

Zustellung später: Ereignisse × `watchlist_items.alerts` × Tarif, über den Index `watchlist_items_instrument`. Es werden keine E-Mails
oder Pushes versendet, und kein kostenpflichtiger Dienst ist aktiviert. In der Oberfläche steht: „Gespeichert, aber noch nicht aktiv“.
Nachtrag Z4 (06.11.2026, Owner-Auftrag Push über #1525): Der Versandweg App-Push ist freigegeben. Die Seiten D08, T02, T04, W04 und V08 stellen die Arten im Konto ein (`konto/push-settings.js`). Ohne FCM-Zugang, App oder Anmeldung sagt jede Seite „Benachrichtigungen kommen über die App“ und warum nichts kommt. Arten ohne Erzeuger (±5 %, Quartalszahlen, 13F, Suchtreffer, Elliott, ETF-Änderungen) bleiben gesperrt mit „noch keine Daten“.
Aktivierung nur in eigenen PRs mit Owner-Freigabe (FREIGABEN.md): erst Erzeugung im Release-Bau (`ACTIVATING`), getrennt davon jede Zustellung.

## 7a. Alarme: Kursschwellen im Dashboard (ein seit 06.12.2026), E-Mail-Sammelmail (gebaut, ausgeschaltet)

**Stand 06.12.2026 (Owner: keine E-Mail, Auswertung im eigenen Dashboard).** Eingeschaltet sind die **Kursschwellen**
(„Kurs über X“ / „Kurs unter X“ je Watchlist-Titel): anlegen, ansehen, wieder aktivieren und entfernen unter
`/mein-dashboard/` (Abschnitt „Kursschwellen“ mit der Zahl der ausgelösten) und unter `/konto/einstellungen/#alarme`,
beides aus `konto/alarme.js`. Der Konto-Dienst prüft sie gegen den veröffentlichten Tagesschluss und hält fest, wann eine
ausgelöst hat; zugestellt wird nichts. Der **Zustellweg E-Mail bleibt aus** und hat einen eigenen Schalter
(`VU_ALERT_EMAIL_ENABLED = "false"`): keine Sammelmail, `PATCH /v1/alerts/email` und `/alarme/abmelden` antworten 404, der
E-Mail-Teil der Oberfläche bleibt verborgen (Test ALARME-16). Dazu im Dashboard eine **Auswahl der Welten** über „Was sich
getan hat“ (Schalter je Welt, gemerkt auf dem Gerät unter `vu-dashboard-event-filter-v1`, `mein-dashboard/events.js#compose`
mit `hidden`); die Zahlen der Kachel oben folgen der Auswahl. Der folgende Text beschreibt den gesamten Bau einschließlich
des ausgeschalteten E-Mail-Wegs.


Owner 29.11.2026: Alarme erreichten den Nutzer nicht (nur App-Push, höchstens eine Nachricht am Tag, App nicht
veröffentlicht, keine frei wählbaren Kursschwellen). Gebaut ist deshalb ein zweiter Zustellweg und eine neue Alarm-Art;
beides bleibt **aus**, bis die E-Mail-Abnahme vorliegt ([BREVO.md](BREVO.md) Abschnitt C, Schritte und Freigaben dort).
Schalter: `VU_WATCHLIST_ALERTS_ENABLED` (Worker), `ALARME_KONTO` (`konto/alarme.js`), Migration
`supabase/migrations/20261206120000_watchlist_alerts.sql` (bis 06.12.2026 `supabase/prepared/watchlist_alerts.sql`); sie schalten nur gemeinsam (`workers/vu-account/tests/alerts.test.mjs`, ALARME-3).
Aus heißt: `/v1/alerts*` und `/alarme/abmelden` antworten 404, der Cron liest und verschickt nichts, der Abschnitt im Konto
bleibt verborgen, der App-Push (`push_claim_daily`) läuft unverändert.

**Zustellweg je Alarm-Art.** „App“ bleibt `user_settings.notification_settings` (Formular „Benachrichtigungen“); „E-Mail“
ist `alert_email_settings.types` (Abschnitt „Alarme per E-Mail und Kursschwellen“ auf `/konto/einstellungen/#alarme`).
Beide sind unabhängig, also App, E-Mail oder beides. Die Ausnahme am Eintrag (`watchlist_items.alerts`, Art ausdrücklich aus)
gilt für beide Wege. E-Mail-Arten: `PRICE_MOVE`, `PRICE_EVENT`, `EARNINGS`, `SUPERTRADER_SIGNAL`, `QUANT_CHANGE`,
`FUND_13F`, `ELLIOTT_CHANGE` (dieselben Ereignisse wie der App-Push, Regel `watchlist-events-1.5.0`) und `PRICE_THRESHOLD`.

**Sammelmail.** Der Worker-Cron (alle 10 Minuten, kein neuer Zeitplan) liest ab `VU_ALERT_MAIL_HOUR_UTC` die ausgelieferte
Ereignisdatei, prüft sie wie der App-Push (48-Stunden-Fenster) und lässt die Datenbank je Konto reservieren
(`alert_email_claim_daily`): Ereignisse × Watchlist × gewünschte Arten, dazu ausgelöste Kursschwellen. Je Konto und UTC-Tag
höchstens eine Mail (`alert_email_log`, Reservierung vor dem Versand, kein zweiter Versuch am selben Tag); ein Ereignis
kommt je Konto nur einmal. Nur bestätigte Kontoadressen. Je Lauf höchstens 10 Mails (Cloudflare Workers Free: 50
Unteranfragen je Aufruf), je Tag höchstens `VU_ALERT_MAIL_DAILY_CAP`.

**Kursschwellen.** „Kurs über X“ / „Kurs unter X“ je Watchlist-Titel, in der Währung des Listings.

| Punkt | Regel |
|---|---|
| Kurs | veröffentlichter Tagesschluss aus der ausgelieferten Watchlist-Übersicht (`rows/<shardKey>.json`, Felder `c`, `cd`, `pu`; Quelle `quant/engines/published-close.js`, ADR-002). Der Worker leitet keinen Kurs ab und rechnet nichts um |
| Vergleich | streng über bzw. unter dem Wert; nur ein Schluss **nach** dem zuletzt geprüften Stichtag (`checked_date`), also nie rückwirkend beim Anlegen |
| Split | Die Schwelle bezieht sich auf den veröffentlichten Schluss. Nach einem Split steht der Kurs auf neuer Basis; die Schwelle wird nicht umgerechnet und kann dadurch auslösen. Das steht so in der Oberfläche. Entscheidung (Empfehlung): keine eigene Split-Erkennung im Worker, weil das eine zweite Preiswahrheit wäre |
| Einmalig | Eine Schwelle löst einmal aus und ruht (`active = false`, Schluss und Stichtag festgehalten), bis das Konto sie wieder aktiviert; derselbe Schluss löst danach nicht noch einmal aus |
| Eingabe | Zahl > 0, höchstens 1.000.000, höchstens vier Nachkommastellen; Titel muss auf der eigenen Watchlist stehen und in der Übersicht ein aktives Listing mit Schluss haben (Produktumfang); Kürzel, Währung und Stichtag kommen aus der Übersicht, nicht vom Client |
| Grenze je Tarif | `alert_plan_limits.price_thresholds`: Free, Plus und Pro je 100 (Early Access: derselbe Umfang in allen Tarifen wie bei den Watchlist-Grenzen aus `20261028000200_free_pro.sql`); die Datenbank prüft mit Transaktionssperre. Der Tarifkatalog (`plan_features`, `/v1/plans`) bleibt unverändert |
| Aufräumen | Verlässt ein Titel die Watchlist ganz, gehen seine Schwellen mit; Kontolöschung löscht alles per Cascade; der Export enthält Einstellungen und Schwellen |
| Zustellung | in der Sammelmail (Art `PRICE_THRESHOLD`) und als Zustand im Konto („Ausgelöst am … bei Schluss …“). Kein App-Push für Schwellen in diesem Schritt |

API (nur mit Schalter): `GET /v1/alerts`, `PATCH /v1/alerts/email {types, consent}`, `POST /v1/alerts/thresholds
{instrumentId, ticker, direction, value}`, `…/remove {id}`, `…/reactivate {id}`; 60 Schreibaufrufe je Minute und Konto.
Öffentlich: `GET/POST /alarme/abmelden?u=…&t=…` (HMAC-Signatur mit `VU_ALERT_LINK_SECRET`).

Offen: App-Push für Kursschwellen; Datenschutztext (Owner-Freigabe, BREVO.md Abschnitt C Schritt 2); `/mein-dashboard/`
und `/konto/watchlist/` zeigen Schwellen noch nicht am Titel (nur `/konto/einstellungen/#alarme`).

## 8. Tests

| Suite | Inhalt |
|---|---|
| `supabase/tests/08_watchlist_personal.sql` | RLS zwischen zwei Nutzern, Idempotenz, Kennungsformat, Alerts, Tarifgrenze, anonym, Löschung, Fan-out-Index |
| `workers/vu-account/tests/flows.test.mjs` | API Ende-zu-Ende mit zwei isolierten Konten, CSRF/Herkunft, Grenze 409, Export, Löschung; Pro mit 200 Titeln (Übernahme, Antwortzeit) |
| `core/tests/watchlist-view.test.mjs` | echte Artefakte: kein Gesamtscore, Supertrader nur Forschung ohne Freigabe; veraltete Stände; zwei Listings (BGC); Delisting; Währungskonflikt; fehlende Quellen; Ereignisse; Teilauslieferung = Gesamtansicht |
| `core/tests/watchlist-identity-quarantine.test.mjs` | Ticker-Quarantäne: markierte Kennung ohne alten Namen und ohne Abschnitte, Grund je Abschnitt; nicht markierte unverändert; fehlende Datei markiert nichts, fehlerhafte bricht ab; echter Bestand |
| `core/tests/watchlist-button.test.mjs` | Lesezeichen: ohne Freigabe nichts laden; nur eindeutig aktives Listing; keine HTML-Strings; gesperrte Dateien unberührt. Kopplung: ohne Konten/Anmeldung rein lokal; angemeldet lokal ODER Konto, Klick schreibt beide, nichts wird von selbst übernommen; Tarifgrenze lässt lokal wie geklickt |
| `konto/tests/konto.test.mjs` | Seitenstruktur, kein `innerHTML`, kein Gesamtscore im Browser, Unternavigation |
| `scripts/account/watchlist-qa.mjs` | Browser (Chromium und WebKit/iPhone, hell/dunkel): Übernahme, Suche, Kennzahlen, Details, Notiz, Alerts, Filter/Sortierung/Gruppen, Entfernen, Lesezeichen angemeldet/abgemeldet/ohne Freigabe |
| `scripts/account/watchlist-load.mjs` | Speicher und Abfragezeiten (CI: 1.000 Nutzer; Bericht: 10.000) |
| `workers/vu-account/tests/alerts.test.mjs`, `konto/tests/alarme.test.mjs`, `supabase/tests/17_watchlist_alerts.sql` | Alarme (§7a): Schalter aus = keine Wirkung, Schalterkette, Auswahl je Konto und Zustellweg, Schwellenlogik (über/unter, einmalig, Wiederaktivierung, Split-Fall), Sammelmail-Aufbau (Pflicht-Hinweis, Abmeldelink, Wortwahl), Idempotenz, Abmeldelink; Brevo nur als Attrappe; RLS und Reservierung gegen PostgreSQL |

## 9. Offen

| Punkt | Wer |
|---|---|
| Live-Freigabe wie bei #926 (Konten, Supabase-Projekt, Endpunkt in `konto/config.js`); #926 muss zuerst gemergt werden | Owner |
| Lesezeichen und Kopplung: Draft-PRs in der Reihenfolge aus §11 freigeben | Owner |
| Benachrichtigungen versenden (Event-Generator als Schritt der Datenläufe, Zustellung, Abmeldelinks) | späterer Meilenstein |
| Euro-Anzeige einschalten (vorbereitet, `inEuro`), Listing-Währung bleibt maßgeblich | Owner-Entscheidung |

## 10. Erster echter Supabase-Integrationstest (nach den Zugängen aus DEV_ENVIRONMENT.md)

1. **Vorbereitung:** #926 und #945 bleiben Draft. Den Workflow „Konten — Entwicklungsumgebung einrichten“ vom Watchlist-Branch
   starten, Schritt `supabase`, zuerst als Probelauf. Die Liste der offenen Migrationen muss `20261028000100_watchlist_personal.sql`
   enthalten.
2. **Einspielen:** Denselben Schritt ohne Probelauf ausführen; danach Schritt `pruefen`.
3. **Worker ausrollen:** Workflow „vu-account ausrollen (Entwicklung)“ vom Watchlist-Branch.
4. **Kontrolle in Supabase:**
   - **Table Editor:** `watchlist_items` hat die Spalte `alerts`.
   - **Database → Indexes:** `watchlist_items_user_added` und `watchlist_items_instrument` sind vorhanden.
   - **Advisors:** keine RLS-Warnung zu `watchlist_*`.
5. **Zwei Testkonten** aus der Positivliste anlegen (A, B), auf einem Entwicklungs-Branch mit Endpunkt in `konto/config.js`
   (DEV_ENVIRONMENT W3):
   - A merkt drei Titel (Suche, Lesezeichen auf Fundamental, Übernahme lokaler Listen).
   - B ruft `GET /v1/watchlist` auf und sieht nichts von A.
   - B scheitert mit `PATCH`/`remove` auf A-Kennungen.
   - Kopplung (nach den Discover- und Quant-PRs aus §11): A merkt in Discover einen neuen Titel mit „Zur Watchlist“; er steht danach
     lokal und im Konto. Ein Titel, der nur lokal stand, bleibt nur lokal, bis A ihn übernimmt. Nach dem Abmelden zeigt Discover
     wieder genau die lokale Liste.
6. **Grenze:** A übernimmt 25 Titel. Die Antwort meldet `limitReached`, die Datenbank hat 20 Einträge.
7. **Löschung:** A löscht das Konto; danach steht kein `watchlist_items`-Eintrag mehr mit A-`user_id`.
8. **Messen:** In Supabase (**Reports → Database**) Größe und Abfragezeit aufzeichnen, `auth`-Schema-Größe notieren und §6
   (Schätzung Supabase Auth) durch die echte Zahl ersetzen.
9. **Aufräumen:** Testkonten löschen. Den Endpunkt in `konto/config.js` nur auf dem Entwicklungs-Branch setzen, nie auf `main`.

## 11. Gestapelte PRs und Merge-Reihenfolge

Alle PRs sind Draft. Jeder setzt auf dem vorherigen auf; gemergt wird nur in dieser Reihenfolge, jeweils nach grüner CI und nach
dem Umstellen der Basis des nächsten PRs auf `main`:

| Schritt | PR | Branch | Basis | Inhalt |
|---|---|---|---|---|
| 1 | #926 | `claude/vision-universe-auth-subscriptions-j5ewxe` | `main` | Konten, Abos, Kündigung (Konten aus) |
| 2 | #945 | `claude/vision-universe-watchlist` | #926 | Watchlist: Datenbank, API, Seite, Lesezeichen, Kopplungsfunktion |
| 3a | #948 | `claude/watchlist-bookmark-discover` | #945 | Lesezeichen in Discover |
| 3b | #949 | `claude/watchlist-bookmark-supertrader` | #945 | Lesezeichen in Supertrader |
| 3c | #951 | `claude/watchlist-bookmark-quant` | #945 | Lesezeichen in Quant und freigegebener Sperr-Hash für `quant/index.html` |
| 4a | #959 | `claude/watchlist-sync-discover` | #948 | lokaler Discover-Knopf ↔ Konto |
| 4b | #960 | `claude/watchlist-sync-quant` | #951 | Quant-Merkliste ↔ Konto |

- 3a, 3b und 3c hängen nur von #945 ab und sind untereinander unabhängig; 4a braucht 3a, 4b braucht 3c.
- Supertrader-Gate A und das Discover-Gate verlangen produkteigene PRs; deshalb bleiben 3a/3b/4a getrennt.
- #951 ändert die Quant-UI-Sperre nur um den Hash von `quant/index.html` (eine zusätzliche Skriptzeile). Wird `quant/index.html` auf
  `main` vorher anders geändert, ist der Hash neu aus den Dateibytes zu berechnen, nie zu übernehmen.
- Konten bleiben nach jedem Schritt aus, bis `konto/config.js` einen Endpunkt hat. Ohne Endpunkt sind Lesezeichen und Kopplung
  wirkungslos, und alle lokalen Listen verhalten sich wie heute.

