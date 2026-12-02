Eingefrorene Kopie fuer quant/tests/market-signal-contract.test.mjs und quant/tests/universe-list.test.mjs (Fall 2).

- quant-factor-inputs.json = quant/data/sec/quant-factor-inputs.json @ 210c87dc1 (01.12.2026, Marktstand 30.11.2026, alle fuenf Vorschau-Titel mit Tiingo-Schluss)

Grund: Der Marktdaten-Refresh vom 01.12.2026 bekam fuer AAPL und JPM keinen neuen Handelstag; der Erzeuger setzte dort `marketData: null`, der Test las die Live-Datei, zaehlte AAPL/JPM als unvollstaendig und hielt den Commit der Tageskurse an (Lauf 46760380742).

Nie von Hand aendern. Neu kopieren nur mit neuem Quell-Commit in dieser Datei.
