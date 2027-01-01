# ETF-Daten: Nutzungsrechte je Quelle

Stand: 05.10.2026. Grundlage: Prüfläufe in GitHub Actions
(`products/vorsorge/producer/probe-etf-sources.mjs`, `products/vorsorge/producer/probe-eu-etf-sources.mjs`,
Ergebnisse in `vorsorge/data/sources/etf-source-probe.json` und `etf-eu-source-probe.json`)
sowie Recherche der Nutzungsbedingungen. Lokal sind die meisten Domains gesperrt; alle
Abrufe liefen in GitHub Actions.

Vision Universe veröffentlicht Daten auf einer öffentlichen Website. Maßgeblich ist deshalb
nicht nur, ob ein Abruf technisch möglich ist, sondern ob **Anzeige (Redisplay)** und
**abgeleitete Werte** erlaubt sind.

## Status-Werte

| Status | Bedeutung | Produktiv? |
|---|---|---|
| `ALLOWED` | Nutzung und Veröffentlichung ausdrücklich erlaubt | ja |
| `ATTRIBUTION_REQUIRED` | erlaubt mit Quellenangabe (ggf. „transformiert“) | ja, mit Quellenangabe |
| `INTERNAL_ONLY` | nur interne Nutzung | nein |
| `MANUAL_IMPORT_ONLY` | nur manueller Download/Import | nur nach manueller Prüfung |
| `LICENSE_REQUIRED` | Veröffentlichung nur mit Lizenz/schriftlicher Zustimmung | nein |
| `UNKNOWN` | Bedingungen erlauben und verbieten nicht ausdrücklich | **nein** (Regel: UNKNOWN wird nicht automatisch veröffentlicht) |
| `NOT_PERMITTED` | Bedingungen verbieten Abruf oder Weitergabe | nein |

## Quellen

| Quelle | Daten | Status | Beleg (Auszug) | Im Produkt |
|---|---|---|---|---|
| SEC N-PORT, SEC Risk/Return, SEC EDGAR | US-Holdings, Kosten, SIC | `ALLOWED` (gemeinfrei, US government work) | SEC Data Sets | ja |
| ESMA FIRDS / FITRS | ISIN, Handelsplätze, CFI | `ATTRIBUTION_REQUIRED` | „Reproduction of all information on this site (REGISTERS information) is authorised except as otherwise stated, provided the source is acknowledged“ (registers.esma.europa.eu, Legal Notice); transformierte Daten als transformiert kennzeichnen | ja |
| ESMA-Register „Cross-border distribution of funds“ | UCITS-Status, Verwalter, Vertriebsländer | `ATTRIBUTION_REQUIRED` | dieselbe Legal Notice | ja (neu) |
| GLEIF | LEI, Rechtsordnung | `ALLOWED` (CC0) | LEI Data Terms of Use | ja |
| EZB-Referenzkurse | Devisenkurse | `ATTRIBUTION_REQUIRED` | „may be reused free of charge on the condition that the source is quoted … and that the statistics … are not modified“ | vorbereitet, nicht benötigt |
| BaFin (Website/Datenbanken) | Fondsdatenbank | `ATTRIBUTION_REQUIRED` | „Die über die Webseite der Bafin abrufbaren Inhalte und Dokumente dürfen grundsätzlich gespeichert, weitergegeben und vervielfältigt werden.“ | nein – Datenbank aus GitHub Actions nicht erreichbar (Abruf scheitert) |
| Central Bank of Ireland | Register der UCITS (PDF, ohne ISIN) | `ATTRIBUTION_REQUIRED` | „you are free to re-use the information on this website without seeking prior permission“ | nein – redundant zum ESMA-Register |
| CSSF Luxemburg | Kennungslisten | `LICENSE_REQUIRED` | „Reproduction or distribution … is only permitted upon prior written consent from the CSSF“ | nein |
| Deutsche Börse: Xetra-Instrumentenliste (CSV), ETF/ETP-Stammdatenblatt (XLSX) | WKN, laufende Kosten, Replikation, Ertragsverwendung, Index | **`UNKNOWN`** | Disclaimer (cashmarket.deutsche-boerse.com/cash-de/disclaimer) regelt Haftung, Links, Marken – keine Erlaubnis, kein Verbot. Datenbankherstellerrecht (§ 87b UrhG) bei Übernahme wesentlicher Teile | **nein** – Skript vorbereitet, kein automatischer Abruf, nichts veröffentlicht |
| Deutsche Börse: verzögerte Handelsdaten | Trades (15 Min. verzögert) | `LICENSE_REQUIRED` bei Kommerzialisierung | kostenlos nur, „if the Delayed Data User does not commercialize the Delayed Data“; ca. 24 h abrufbar | nein |
| Xetra Public Data Set (AWS) | 1-Minuten-OHLCV | `NOT_PERMITTED` | eingestellt („Deprecated“, Bucket 403), Lizenz nicht-kommerziell | nein |
| Euronext, SIX, LSE, Borsa Italiana, Tradegate, gettex, Börse Stuttgart | Kurse, Listen | `NOT_PERMITTED` / `LICENSE_REQUIRED` | jeweils persönliche/nicht-kommerzielle Nutzung, Weitergabe nur mit Zustimmung | nein |
| Indexanbieter (MSCI, STOXX, FTSE, S&P DJI, Solactive) | Indexstände | `LICENSE_REQUIRED` | keine Ableitung/Weitergabe ohne Lizenz | nein – Tracking Difference daher nicht berechnet |
| 17 ETF-Emittenten (iShares, Vanguard, Amundi, Xtrackers, SPDR, Invesco, WisdomTree, UBS, HSBC, JPMorgan, Fidelity, VanEck, BNP Paribas, L&G, Franklin Templeton, Global X, First Trust) | Holdings, Factsheets, KID, EMT/EPT | `NOT_PERMITTED` / `LICENSE_REQUIRED`; EMT/EPT `INTERNAL_ONLY` (nur für Vertriebe) | Website-Bedingungen: persönliche, nicht-kommerzielle Nutzung; Weitergabe nur mit schriftlicher Zustimmung; Vanguard verbietet automatisierten Zugriff ausdrücklich | nein – nur manueller Import-Parser |
| Tiingo | US-Kurse, Ausschüttungen, Splits | `ALLOWED` (Projektstatus) | Eigentümerfreigabe vom 13.09.2026, dokumentiert in `quant/config/development-preview.json`: Tiingo-Freigabe für die öffentliche Anzeige der Market-Data liegt vor („freigegebenes großes Paket“); keine eigene Vertragsprüfung in diesem Projekt | ja |

## Entscheidungen und Folgepunkte

1. **Deutsche Börse Referenzdaten**: Eigentümerentscheidung 06.10.2026 – **keine Anfrage**, keine
   Freigabe, keine Veröffentlichung. Das Skript `ingest-xetra-refdata.mjs` bleibt vorbereitet, läuft
   aber nicht automatisch und schreibt nichts ins Repository (Gates
   `XETRA_VALUES_PUBLISHED_WITHOUT_RELEASE`, `XETRA_STATS_PUBLISHED_WITHOUT_RELEASE`,
   `XETRA_REFERENCE_IN_PUBLIC_DATA`, `XETRA_FIELDS_IN_EU_DATA`).
2. **Tiingo**: Projektstatus laut `quant/config/development-preview.json` (Freigabe 13.09.2026)
   übernommen. Die ETF-Kurse nutzen denselben Tiingo-Zugang; kein Hinweis, dass der ETF-Fall
   außerhalb der dokumentierten Freigabe liegt.
3. **Bestehender Index-Abruf** `scripts/market/build-index-membership.mjs` lädt Emittenten-Holdings
   automatisiert – nach den geprüften Website-Bedingungen nicht vorgesehen; Folgepunkt außerhalb
   von Vorsorge.
4. **KID-Verlinkung**: nur Verweise, keine Kopien.
5. **Emittentendaten (Holdings, Kennzahlen, KID)**: Eigentümerentscheidung 18.12.2026 – der Abruf
   von Holdings, Fondskennzahlen (TER, Replikation, Ertragsverwendung, Fondsvolumen) und den Werten
   aus dem Basisinformationsblatt (SRI, laufende Kosten, Transaktionskosten) direkt bei den
   Emittenten (iShares, Vanguard, Xtrackers, Amundi, HANetf, VanEck und weitere) ist freigegeben.
   Damit gilt die Zeile „17 ETF-Emittenten“ oben für den Abruf als vom Eigentümer übersteuert;
   die geprüften Website-Bedingungen (u. a. Vanguards ausdrückliches Verbot automatisierten
   Zugriffs) bleiben als bekanntes Rechtsrisiko vermerkt. Abruf schonend (wenige Anfragen,
   Abstand, eigener User-Agent), KID-Dokumente weiter nur verlinkt, nicht als Kopie ausgeliefert.
   Ergänzung 21.12.2026 (Owner-Auftrag, fehlende Risikoklassen schließen): Unter dieselbe Freigabe fallen
   die öffentlich verlinkten EPT/EMT-Sammeldateien der Emittenten (iShares EPT und EMT, Invesco EMT,
   Schroders EPT, UBS EPT; `scripts/vorsorge/lib/kid-search.mjs`) und der KID-Abruf je ISIN über die
   Emittenten-Links (Amundi, JPMorgan) und publifund. Genutzt werden nur einzelne Werte (SRI, laufende
   Kosten); die Dateien selbst werden nicht weitergegeben. Hosts mit 403 werden nicht umgangen.
   Einzelrecherche (21.12.2026): fehlende Pflichtangaben (SRI, laufende Kosten, Ertragsverwendung, Auflage)
   je ISIN aus dem Basisinformationsblatt/Factsheet des Anbieters, ersatzweise einzeln aus öffentlichen
   Fondsportalen nachgeschlagen; Quelle je Wert in `products/vorsorge/producer/recherche/etf-recherche.json`.
   Keine Serienabrufe gegen Fondsportale (Datenbankrecht), keine Umgehung von Sperren, nicht finanzfluss.
   Ergänzung 31.12.2026 (Owner-Auftrag „alle Lücken schließen“): Unter dieselbe Freigabe fallen die offen verlinkten
   Positionslisten von Robeco, ARK Invest Europe/Rize, KraneShares und Avantis. PIMCO, Pictet, BNY, Morgan Stanley und
   onemarkets antworten mit 403 und werden nicht weiter abgefragt.
   Ergänzung 22.12.2026 (Owner-Auftrag „keine Lücken“): Anbieter, die GitHub-Runner sperren, holt
   `scripts/vorsorge/etf-ergaenzung.sh` schonend aus einer Claude-Sitzung nach; das Ergebnis (nur Kennzahlen und
   Bestände, keine NAV-Reihen) liegt auf dem Datenzweig `data/etf-ergaenzung` und wird vom Bau feldweise
   eingelesen. Hosts mit 403 (derzeit Vanguard, Fidelity, WisdomTree) und Zielgruppen-Sperren (UBS, L&G,
   First Trust) werden nicht umgangen. Ohne eigene Positionsliste zeigt ein ETF die Bestände des größten
   physischen ETF auf denselben breiten Index („indexnah“, mit Hinweis), auch über die Schwesterklasse
   derselben Teilfonds-LEI.
   Ergänzung 27.12.2026 (Owner-Freigabe): Bei UBS, L&G, First Trust und Deka dürfen mit der Angabe „Deutschland,
   Privatanleger“ (Positionslisten seit 23.12.2026) auch die ETF-Kurse, also Anteilswerte, abgerufen werden. Der Satz oben zu den
   Zielgruppen-Sperren gilt für diese vier insoweit nicht mehr. Umfang genau diese Anbieter und diese Angabe: nie „professionell“, kein
   Login, kein Captcha, kein vorgetäuschter Browser, nach der ersten Sperre (403/429) Schluss für den Anbieter. Vanguard,
   WisdomTree und Fidelity bleiben ausgenommen. Genutzt: L&G und First Trust (öffentliche Preisdateien), Deka nur der
   Anteilspreis der Fondsseite (der Dialog verlangt die Zustimmung zu Nutzungsbedingungen und wird nicht bestätigt).
   UBS derzeit nicht (HTTP 403 beim Probeabruf).
   Ergänzung 01.01.2027 (Owner-Auftrag „andere Lösung ohne Anfrage“): Für gesperrte Anbieter zeigt die ETF-Welt Ersatzlisten aus bereits
   erlaubten Quellen (SEC N-PORT, gemeinfrei; Listen anderer ETFs auf denselben Index), immer mit Hinweis. Das FCA-Meldearchiv
   (data.fca.org.uk) wurde geprüft und wird nicht genutzt: Seine robots.txt schließt Claude-Abrufe aus.
   Ergänzung 01.01.2027 (Owner-Auftrag „händisch prüfen und übernehmen, wöchentlich aktuell halten“): Die größten Positionen
   einzelner wichtiger Fonds gesperrter Anbieter (derzeit fünf) und Kosten, die kein Datenlauf liefert, werden je Fonds einzeln auf
   öffentlichen Seiten nachgeschlagen, mit Quelle und Stand gezeigt und wöchentlich geprüft (`products/vorsorge/WOCHENPRUEFUNG.md`).
   Es bleibt bei Einzelabrufen: kein automatischer Abruf gegen Fondsportale, keine ganzen Listen, keine Umgehung von Sperren.
6. **ESMA FIRDS** (Finanzinstrumente-Referenzdaten, `registers.esma.europa.eu`, Datei FULINS_C): öffentlich
   und frei. Quelle des ETF-Universums der ETF-Welt (`scripts/vorsorge/ucits-universe.mjs`): ISIN, Name,
   CFI, Emittenten-LEI und die Handelsplätze (HAMN = LS Exchange/Trade Republic, MUND = gettex/Scalable,
   XETA/XETU = Xetra, XGAT = Tradegate). Veröffentlicht werden nur Name, ISIN und „handelbar bei“;
   Xetra-Referenzfelder (Kürzel, Erstnotiz) bleiben ausgeschlossen (Test UC-6).
7. **LS Exchange Kursreihen** (`ls-tc.de`, öffentliche Chartdaten): Eigentümerentscheidung 18.12.2026 –
   Nutzung ohne Anfrage, Risiko als gering eingestuft. Verwendet nur für ETFs ohne Emittenten-NAV,
   gekennzeichnet als „Kurs, ohne Ausschüttungen“. Abruf schonend. Ergänzung 25.12.2026 (Owner-Auftrag „die
   ETF-Kurse müssen immer aktuell gehalten werden“): werktags nach Handelsschluss statt einmal je Woche,
   nacheinander mit 1,2 s Abstand, höchstens 600 Anfragen je Tag (am 25.12. sperrte die LS nach 849), Abbruch
   bei der ersten Sperre (HTTP 403/429) und danach 20 Stunden Pause, keine Umgehung.
8. **Öffentliche Wertentwicklung** (ETF-Welt, Website und App): Eigentümerfreigabe 19.12.2026 („Ja,
   freigegeben – PR erstellen und mergen“) – die ETF-Welt mit Wertentwicklung geht öffentlich auf Website
   und App. Anzeige immer mit Quelle (Emittent: NAV mit Ausschüttungen; LS Exchange: Kurs ohne
   Ausschüttungen), Stand und dem Satz „Vergangene Wertentwicklung ist kein verlässlicher Indikator“.
9. **Quant-Durchschnitt je ETF**: gewichteter Mittelwert des Quant-Gesamtwerts nur über die Positionen
   mit Wert; ausgewiesen erst ab 50 % Abdeckung des Fondsgewichts (Owner 18.12.2026), die Abdeckung
   steht daneben. ETFs darunter bleiben gelistet, nur ohne Quant-Wert.

### Zielgruppen-Abfrage (Owner-Freigabe 23.12.2026)

UBS, L&G und First Trust zeigen Positionslisten erst nach der Abfrage „Land / Anlegertyp“. Mit Freigabe des Owners bestätigt `scripts/vorsorge/bestaende-zielgruppe.mjs` dort „Deutschland / Privatanleger“ (nie „professionell“) und liest dieselben Listen, die Privatanleger auf der Fondsseite herunterladen: UBS über die Schnittstelle der ETF-Seite, L&G die verlinkte `Fundholdings.csv`, First Trust das Bestands-JSON. Kein Captcha, kein Login, keine 403-Umgehung, ehrlicher User-Agent, eine Anfrage nach der anderen mit 3 s Pause. Der Abruf läuft mit der wöchentlichen Ergänzung (`etf-ergaenzung.sh`) und landet in `data/etf-ergaenzung`. Buffer- und Optionsfonds (unter 50 % Aktien) bekommen keine Positionsliste. Land und Branche je Wertpapier ergänzt der Bau über die ISIN aus den Listen anderer Anbieter (`stammAusBestaenden`).
