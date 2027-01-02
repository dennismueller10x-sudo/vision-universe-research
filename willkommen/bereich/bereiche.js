/* Titelseiten der Bereiche (/willkommen/bereich/#/<id>, Owner 31.12.2026: „wirklich jeden Bereich, dass du so eine Titelseite machst“).
   Nur Texte und Wege; das Aussehen steht in app.css, das Verhalten in app.js, geprüft in willkommen/tests/bereich.test.mjs.
   Je Bereich:
     name, titel (Leitsatz), text, etikett (Forschung, Experimentell)
     buehne   drei Bildschirme der App (Nummern aus assets/bereich/<id>-<n>[-hell].webp)
     wege     [Name, Bildschirm, Satz, Adresse, Zeilenumbruch im Namen?]; große Kacheln
     video    [Titel, Sekunden, Datei unter assets/stories]; ohne Video entfällt die Karte
     fragen   [Frage, Antwort]; klappen auf
     zahlen   {titel, werte: [[Zahl, Text]]} für feste Angaben oder {url, lesen(daten)} für Zahlen von heute
     gruen    [Titel, Satz, Adresse]; die grüne Kachel
     mehr     [Name, Adresse]; die übrigen Unterseiten */
(function (global) {
  'use strict';
  var REPORT = '/reports/#/b/eyJ3byI6ImFsbCIsIkwiOnt9LCJidyI6bnVsbCwibiI6MjUsInQiOiIifQ';
  function zahl(n) { return typeof n === 'number' && isFinite(n) ? Math.round(n).toLocaleString('de-DE') : null; }
  /* Alle drei Werte müssen da sein, sonst entfällt der Abschnitt. */
  function satz(titel, stand, werte) {
    var w = werte.map(function (x) { return [zahl(x[0]), x[1]]; });
    return w.every(function (x) { return x[0] !== null; }) ? { titel: titel, stand: stand, werte: w } : null;
  }

  var BEREICHE = {
    discover: { name: 'Discover', titel: 'Entdeck Firmen, die du noch nicht kennst.', text: 'Du hast noch keine bestimmte Aktie im Kopf? Stöbere nach Themen, blättere durch Listen und sieh, was heute auffällt.', buehne: [1, 0, 3],
      wege: [['Themen', 1, 'KI, Kernenergie, Halbleiter: Such dir ein Thema aus und sieh, welche Firmen dazugehören.', '/discover/#/welten'],
        ['Swipen', 3, 'Eine Aktie nach der anderen. Wische weiter, bis dich eine neugierig macht.', '/discover/#/einzeln/US_REAL'],
        ['Strategien', 2, 'Fertige Listen nach klaren Regeln, zum Beispiel Aktien am Jahreshoch.', '/discover/#/strategien'],
        ['Märkte', 4, 'Wie steht es um Indizes, Gold, Öl und Bitcoin? Alles auf einen Blick.', '/discover/#/maerkte']],
      video: ['Dein Einstieg in den Markt', 27, 'discover-v1'],
      fragen: [['Was kann ich hier machen?', 'Stöbern. Du siehst Firmen in Listen und Themen und tippst an, was dich interessiert. Zu jeder Aktie gibt es eine eigene Seite.'], ['Warum steht eine Aktie in einer Liste?', 'Weil sie die Regel der Liste erfüllt. Die Regel ist immer dieselbe und steht dabei.'], ['Heißt oben auf der Liste, dass die Aktie gut ist?', 'Nein. Der Platz zeigt nur, wie stark die Regel erfüllt ist. Schau dir die Firma danach genauer an.']],
      gruen: ['Suchst du eine bestimmte Firma?', 'Name oder Kürzel eintippen, fertig.', '/markt/#/suche'],
      mehr: [['Übersicht', '/discover/#/'], ['Alle Reihen', '/discover/#/reihen'], ['Watchlist', '/discover/#/watchlist']] },

    screener: { name: 'Screener', titel: 'Tausende Aktien. Deine Regeln.', text: 'Du sagst, was dir wichtig ist. Die App siebt alle Aktien durch und zeigt nur, was passt.', buehne: [1, 0, 2],
      wege: [['Filter bauen', 1, 'Tippe an, was dir wichtig ist. Du siehst sofort, wie viele Aktien übrig bleiben.', '/screener/?view=build', 'Filter\nbauen'],
        ['Fertige Ideen', 0, 'Keine Lust auf Bauen? Starte mit einer fertigen Checkliste.', '/screener/', 'Fertige\nIdeen'],
        ['Treffer', 2, 'Alle Aktien, die deine Regeln gerade erfüllen, in einer Liste.', '/screener/?view=results'],
        ['Gespeichert', 3, 'Merk dir eine Suche und sieh später, welche Aktien neu dazukommen.', '/screener/?view=saved']],
      video: ['Tausende Aktien. Deine Kriterien.', 27, 'screener-v1'],
      fragen: [['Was ist ein Screener?', 'Ein Sieb für Aktien. Du legst Bedingungen fest, zum Beispiel „verdient gut“ und „ist günstig bewertet“. Alles andere fällt heraus.'], ['Ich kenne keine Kennzahlen. Und jetzt?', 'Kein Problem. Du wählst in normalen Worten, zum Beispiel „mehr Geld als Schulden“.'], ['Sind die Treffer gute Aktien?', 'Sie erfüllen deine Regeln, mehr nicht. Schau dir jede Firma danach genauer an.']],
      gruen: ['Zeig mir Aktien, die …', 'Vervollständige den Satz, und die Liste entsteht.', '/screener/?view=build'],
      mehr: [['Übersicht', '/screener/'], ['Watchlist', '/screener/?view=watchlist']] },

    reports: { name: 'Reports', titel: 'Deine Liste als fertiges PDF.', text: 'Du wählst die Bedingungen. Die App macht daraus ein Heft mit Rangliste, Profilen und Erklärungen, zum Lesen und Speichern.', buehne: [4, 0, 1],
      wege: [['Report bauen', 1, 'Setze einen Satz zusammen: welche Aktien, welche Bedingungen, wie viele Plätze.', REPORT, 'Report\nbauen'],
        ['Themen', 2, 'Schon fertig: ein Report zu jedem Thema, von KI bis Kernenergie.', '/reports/#/themen'],
        ['Meine Reports', 4, 'Gemerkte Reports liegen hier. Gerechnet wird jedes Mal neu.', '/reports/#/meine', 'Meine\nReports']],
      video: ['Über 100 fertige Reports', 37, 'reports-v1'],
      fragen: [['Was ist ein Report?', 'Ein kleines Heft über eine Liste von Aktien. Vorn die Rangliste, dahinter Profile der Firmen, dazu kurze Erklärungen.'], ['Kann ich das PDF behalten?', 'Ja. Du liest es im Vollbild oder speicherst es auf deinem Handy.'], ['Wer wählt die Aktien aus?', 'Du, mit deinen Bedingungen. Die App rechnet nur aus, welche Aktien sie erfüllen.']],
      zahlen: { titel: 'Daraus baust du deinen Report', werte: [['33', 'Bedingungen'], ['54', 'Themen'], ['3', 'Stärken je Bedingung']] },
      gruen: ['Dein eigener Report', 'Aus einem Satz wird ein ganzes Heft.', REPORT],
      mehr: [['Übersicht', '/reports/']] },

    reels: { name: 'Reels', titel: 'Eine Firma in zwei Minuten.', text: 'Was macht die Firma? Womit verdient sie Geld? Und wo ist der Haken? Ein kurzes Reel erklärt es dir.', buehne: [1, 4, 0],
      wege: [['Beispiele', 1, 'Schau dir ein fertiges Reel an, zum Beispiel zu Amazon oder NVIDIA.', '/reels/#beispiele'],
        ['Reel suchen', 2, 'Gib eine Firma ein. Zu über 5.000 Aktien gibt es ein Reel.', '/reels/#suche', 'Reel\nsuchen'],
        ['So geht’s', 3, 'Auf jeder Aktienseite wartet das Reel oben. Hier siehst du, wo.', '/reels/#finden']],
      video: ['Eine Firma in zwei Minuten', 31, 'reels-v1'],
      fragen: [['Was sehe ich in einem Reel?', 'Das Geschäft, die Geldquellen, die Stärken und die Kehrseite.'], ['Woher kommen die Angaben?', 'Aus den Pflichtberichten der Firmen. Die Quelle steht dabei.'], ['Für wen ist das?', 'Für alle, die eine Firma erst verstehen wollen, bevor sie auf Zahlen schauen.']],
      zahlen: { titel: 'Kurz und vollständig', werte: [['2 Min.', 'je Firma, ungefähr'], ['5.000+', 'Aktien mit Reel'], ['4', 'Beispiele zum Start']] },
      gruen: ['Kennst du eine Firma nur vom Namen?', 'Such sie und lass sie dir erklären.', '/reels/#suche'],
      mehr: [['Übersicht', '/reels/']] },

    atlas: { name: 'KI', titel: 'Frag einfach.', etikett: 'Beta', text: 'Du schreibst in deinen Worten, was du wissen willst. Die KI übersetzt es in Filter, gerechnet wird mit unseren Daten.', buehne: [1, 0, 2],
      wege: [['Frage stellen', 0, 'Tippe eine Frage ein, so wie du sie einem Freund stellen würdest.', '/ask/', 'Frage\nstellen'],
        ['Finden', 1, '„Kleine Firmen, günstig, ohne Schulden“: Aus deinem Satz wird eine Trefferliste.', '/ask/?q=Kleine%20Firmen%2C%20g%C3%BCnstig%2C%20ohne%20Schulden'],
        ['Vergleichen', 2, '„NVIDIA gegen Microsoft“: Du siehst beide Firmen nebeneinander, Punkt für Punkt.', '/ask/?q=NVIDIA%20gegen%20Microsoft']],
      video: ['Frag in eigenen Worten', 26, 'atlas-v3'],
      fragen: [['Was kann ich fragen?', 'Zum Beispiel nach Aktien mit bestimmten Eigenschaften, nach einer Firma oder nach einer Methode.'], ['Denkt sich die KI Zahlen aus?', 'Die KI liest nur deine Frage. Die Zahlen kommen aus unseren Daten, und die Quelle steht dabei.'], ['Sagt sie mir, was ich kaufen soll?', 'Nein. Sie zeigt, was zu deiner Frage passt. Entscheiden musst du selbst.']],
      gruen: ['Was möchtest du wissen?', 'Ein Satz reicht.', '/ask/'],
      mehr: [] },

    fundamental: { name: 'Fundamental', titel: 'Verdient die Firma wirklich Geld?', text: 'Umsatz, Gewinn und Schulden, so erklärt, dass du sie verstehst. Direkt aus den Berichten der Firmen.', buehne: [1, 0, 2],
      wege: [['Ranglisten', 1, 'Wer ist günstig bewertet, wer wächst am schnellsten, wer verdient am besten? Alles sortiert.', '/fundamental/#/ranglisten'],
        ['Branchen', 2, 'Ist die Firma gut, oder läuft die ganze Branche? Hier siehst du den Vergleich.', '/fundamental/#/branchen'],
        ['Methodik', 4, 'Was bedeutet eine Kennzahl? Jede in einem Satz, mit Rechenweg.', '/fundamental/#/methodik']],
      video: ['Verdient es wirklich Geld?', 28, 'fundamental-v1'],
      fragen: [['Was heißt fundamental?', 'Man schaut auf die Firma hinter der Aktie: Was verkauft sie, was bleibt übrig, wie viele Schulden hat sie?'], ['Woher kommen die Zahlen?', 'Aus den Pflichtmeldungen an die US-Börsenaufsicht, jährlich und je Quartal.'], ['Womit fange ich an?', 'Mit vier Zahlen: Umsatz, Gewinn, freies Geld nach Investitionen und Kurs-Gewinn-Verhältnis.']],
      zahlen: { titel: 'Das steckt drin', werte: [['5.000+', 'Firmen'], ['86', 'Kennzahlen in Worten'], ['3', 'Checklisten']] },
      gruen: ['Eine Firma prüfen', 'Name eintippen und das Geschäft auf einen Blick sehen.', '/fundamental/#/suche'],
      mehr: [['Übersicht', '/fundamental/#/'], ['Suchen', '/fundamental/#/suche']] },

    technical: { name: 'Technical', titel: 'Der Chart, erklärt.', text: 'Ein Chart zeigt, was Käufer und Verkäufer tun. Die App zeichnet Trends und Muster schon ein.', buehne: [2, 0, 3],
      wege: [['Lernen', 1, 'Neu hier? Kurze Lektionen, mit denen du jeden Chart in der App verstehst.', '/technical/#/lernen'],
        ['Muster', 2, 'Dreieck, Flagge, Doppelboden: So sehen sie aus, und so oft kommen sie gerade vor.', '/technical/#/muster'],
        ['Chart Studio', 3, 'Öffne eine Aktie. Zonen, Trend und Muster sind schon eingezeichnet.', '/technical/#/chart'],
        ['Screener', 4, 'Beschreibe in Worten, was du suchst, oder starte mit einer fertigen Suche.', '/technical/#/screener']],
      video: ['Trend und Zonen', 25, 'technical-v2'],
      fragen: [['Was ist technische Analyse?', 'Man schaut nur auf den Kurs und nicht auf die Firma. Wohin geht der Trend? Wo hat der Kurs schon oft gedreht?'], ['Muss ich Charts lesen können?', 'Nein. Linien und Muster sind eingezeichnet, und kurze Lektionen erklären die Grundlagen.'], ['Kann man damit Kurse vorhersagen?', 'Nein. Ein Muster beschreibt, was gerade passiert. Es kann jederzeit scheitern.']],
      /* Dieselben Gruppen wie die Musterseite (technical/app.js MUSTER_GRID). */
      zahlen: { url: '/technical/data/meta.json', lesen: function (d) {
        var f = d.formations || {}, n = function (arten) { return arten.reduce(function (s, a) { return s + (f[a + ':DETECTED'] || 0) + (f[a + ':CONFIRMED'] || 0); }, 0) || NaN; };
        return satz('Muster heute im Markt', d.asOf, [[n(['SYMMETRICAL_TRIANGLE', 'ASCENDING_TRIANGLE', 'DESCENDING_TRIANGLE']), 'Dreieck'], [n(['RANGE_BREAKOUT']), 'Ausbruch aus Range'], [n(['DOUBLE_BOTTOM']), 'Doppelboden']]);
      } },
      gruen: ['Chart lesen in 4 Lektionen', 'Kurskerze, Struktur, Unterstützung und Widerstand.', '/technical/#/lernen'],
      mehr: [['Übersicht', '/technical/#/'], ['Ideen', '/technical/ideen/'], ['Vorlagen', '/technical/#/screener?reiter=vorlagen'], ['Gespeichert', '/technical/#/screener/gespeichert']] },

    quant: { name: 'Quant', titel: 'Zahlen statt Bauchgefühl.', text: 'Quant vergleicht jede Aktie mit allen anderen. So siehst du schnell, wo sie stark ist und wo nicht.', buehne: [1, 0, 4],
      wege: [['Anlagestile', 1, 'Solide, wachstumsstark oder günstig bewertet? Wähle einen Stil und sieh, welche Aktien dazu passen.', '/quant/#/stile'],
        ['Rangliste', 2, 'Alle Aktien sortiert. Du siehst sofort, wer nach dem Quant Score vorne liegt.', '/quant/#/aktien/rangliste'],
        ['Quant Screener', 3, 'Tippe an, was dir wichtig ist, zum Beispiel „verdient gut“. Die Treffer stehen darunter.', '/quant/#/screener', 'Quant\nScreener'],
        ['Meldungen', 4, 'Was hat sich seit gestern geändert? Neue Hochs, neue Stile, steigendes Risiko.', '/quant/#/meldungen']],
      video: ['7 Eigenschaften. Jeden Tag.', 32, 'quant-v2'],
      fragen: [['Was ist Quant überhaupt?', 'Kurz für quantitativ: Ein Computer prüft Aktien nach festen Regeln. Immer gleich, ohne Meinung.'], ['Was bringt mir das?', 'Statt hundert Kennzahlen siehst du ein Profil: Wächst die Firma? Verdient sie gut? Ist sie teuer?'], ['Sagt mir das, was ich kaufen soll?', 'Nein. Es ist ein Modell und keine Prognose. Es zeigt, was die Zahlen heute sagen.']],
      /* Dieselben Namen wie die Seite Anlagestile (quant/app/view-model.js STYLE_NAME). */
      zahlen: { url: '/quant/data/product/strategy-index-v1.json.gz', lesen: function (d) {
        var n = function (id) { var p = (d.profiles || []).filter(function (x) { return x.profileId === id; })[0]; return p ? p.count : null; };
        return satz('So viele Aktien passen heute', d.asOf, [[n('quality-momentum'), 'Solide und im Aufwind'], [n('momentum-leader'), 'Der Kurs führt den Markt an'], [n('garp'), 'Wachstum zum fairen Preis']]);
      } },
      gruen: ['Welche Art von Firma suchst du?', 'Sieben Anlagestile, einfach erklärt.', '/quant/#/stile'],
      mehr: [['Übersicht', '/quant/'], ['Aktien', '/quant/#/aktien'], ['Technische Lagen', '/quant/#/chartlagen'], ['Forschung', '/quant/#/forschung'], ['Methodik', '/quant/#/methodik']] },

    elliott: { name: 'Elliott', titel: 'Die Börse bewegt sich in Wellen.', etikett: 'Experimentell', text: 'Fünf Wellen mit dem Trend, drei dagegen. Die App zählt mit und zeigt, wo eine Aktie gerade stehen könnte.', buehne: [2, 0, 1],
      wege: [['Zählbar', 1, 'Fang hier an: die wenigen Aktien, bei denen die Wellen klar zu erkennen sind.', '/elliott/#/?zaehlbar=1'],
        ['Aufwärts', 2, 'Aktien, deren Zählung gerade steigende Kurse beschreibt.', '/elliott/#/?richtung=auf'],
        ['Abwärts', 3, 'Aktien, deren Zählung gerade fallende Kurse beschreibt.', '/elliott/#/?richtung=ab']],
      video: ['Märkte bewegen sich in Wellen', 27, 'elliott-v1'],
      fragen: [['Was sind Elliott-Wellen?', 'Eine Idee von Ralph Nelson Elliott aus den 1930er-Jahren: Kurse laufen nicht gerade, sondern in wiederkehrenden Wellen.'], ['Wozu ist das gut?', 'Du bekommst eine Vorstellung, ob eine Bewegung eher am Anfang oder am Ende steht. Und ab wann diese Idee nicht mehr stimmt.'], ['Wie sicher ist das?', 'Nicht sehr. Wellen kann man oft verschieden zählen. Deshalb steht hier „experimentell“.']],
      zahlen: { url: '/quant/data/technical-intelligence/v3/elliott-home.json', lesen: function (d) {
        var a = d.applicable || {}, auf = (a.rows || []).filter(function (x) { return x.dir === 'BULLISH'; }).length;
        return satz('So klar ist es heute', d.dataAsOf, [[a.counted, 'Aktien mit Wellen-Lesart'], [a.count, 'davon klar zählbar'], [(a.rows || []).length === a.count ? auf : null, 'davon nach oben']]);
      } },
      gruen: ['Neu bei Elliott?', 'Schau erst das Video, dann die klar zählbaren Aktien.', '/elliott/#/?zaehlbar=1'],
      mehr: [['Übersicht', '/elliott/'], ['Neu und verändert', '/elliott/#/?neu=1'], ['Suchen', '/elliott/#/?suche=1']] },

    supertrader: { name: 'Supertrader', titel: 'So gehen bekannte Trader vor.', etikett: 'Forschung', text: 'Aus ihren Methoden werden klare Regeln. Die App prüft jeden Börsentag, welche Aktien sie erfüllen.', buehne: [1, 0, 2],
      wege: [['Methoden', 1, 'Wer sucht was? 13 Methoden von Minervini bis Turtle, einfach erklärt.', '/supertrader/strategies/'],
        ['Treffer', 2, 'Bei welchen Aktien läuft gerade eine Regel? Du siehst jeden Schritt.', '/supertrader/treffer/'],
        ['Musterdepots', 4, 'Was passiert, wenn man eine Methode stur befolgt? Ein Rechenmodell ohne echtes Geld.', '/portfolios/#/supertrader'],
        ['Forschung', 3, 'Wie belastbar sind die Regeln? Hier zeigen wir offen, was noch fehlt.', '/supertrader/forschung/']],
      video: ['Wie handeln die Besten?', 30, 'supertrader-v2'],
      fragen: [['Wer sind die Supertrader?', 'Bekannte Trader wie Mark Minervini, Nicolas Darvas oder Richard Dennis. Wir haben ihre beschriebenen Methoden in Regeln übersetzt.'], ['Was sehe ich hier?', 'Jede Methode als Checkliste. Dazu die Aktien, die sie heute erfüllen.'], ['Kann ich das nachmachen?', 'Du kannst daraus lernen. „Regel erfüllt“ heißt nicht „kaufen“, und ein Vorteil der Regeln ist nicht belegt.']],
      zahlen: { url: '/supertrader/data/sf-candidates/summary.json', lesen: function (d) {
        var s = d.counts && d.counts.byStage || {}, n = d.dataQuality && zahl(d.dataQuality.securities);
        return satz('Heute geprüft' + (n ? ': ' + n + ' Aktien' : ''), d.asOf, [[s.CHART_CANDIDATE, 'Muster erkannt'], [s.CONFIRMED_RESEARCH_SETUP, 'Regel erfüllt'], [s.MODELED_TRADE_PLAN, 'Plan fertig']]);
      } },
      gruen: ['Was sucht welche Methode?', 'Fang mit einer an und lies ihre Regeln in Ruhe.', '/supertrader/strategies/'],
      mehr: [['Übersicht', '/supertrader/'], ['Quellen', '/supertrader/sources/']] },

    hedgefonds: { name: 'Hedgefonds', titel: 'Sieh, was die Großen halten.', text: 'Große Investoren müssen ihre US-Aktien jedes Quartal melden. Hier kannst du in ihre Depots schauen.', buehne: [2, 1, 3],
      wege: [['Investoren', 1, 'Buffett, Griffin, Fisher: Tippe jemanden an und sieh das gemeldete Depot.', '/hedgefonds/#/investoren'],
        ['Aktien', 2, 'Welche Aktien stecken in den meisten Depots?', '/hedgefonds/#/aktien'],
        ['Gruppen-Käufe', 3, 'Viele Fonds, gleiche Aktie: Wo sind im letzten Quartal die meisten neu eingestiegen?', '/hedgefonds/#/gruppen-kaeufe', 'Gruppen-\nKäufe'],
        ['Datenbank', 4, 'Alle Fonds zum Durchsuchen, auch die weniger bekannten.', '/hedgefonds/#/datenbank']],
      video: ['Was kauft Warren Buffett?', 24, 'hedgefonds-v1'],
      fragen: [['Was ist ein Hedgefonds?', 'Eine Firma, die das Geld großer Kunden anlegt. Hier findest du auch andere große Investoren, zum Beispiel Berkshire Hathaway.'], ['Warum darf ich das sehen?', 'Weil es in den USA Pflicht ist. Wer sehr viel Geld verwaltet, muss seine Aktien melden.'], ['Wie aktuell ist das?', 'Die Meldungen sind Wochen alt. Ein Investor kann längst verkauft haben.']],
      zahlen: { titel: 'Das steckt drin', werte: [['70+', 'Star-Investoren'], ['800+', 'Fonds'], ['4.000+', 'Aktien']] },
      gruen: ['Wer hält deine Aktie?', 'Aktie antippen und sehen, welche Fonds sie gemeldet haben.', '/hedgefonds/#/aktien'],
      mehr: [['Übersicht', '/hedgefonds/']] },

    portfolios: { name: 'Portfolios', titel: 'Regeln im Alltag. Ohne echtes Geld.', etikett: 'Rechenmodell', text: 'Musterdepots zum Zuschauen. Jedes arbeitet stur nach seiner Regel, und du siehst jeden Schritt.', buehne: [3, 2, 4],
      wege: [['Bilanz-Depot', 1, 'Dieses Depot schaut nur auf Geschäftsberichte. Welche Firmen kommen hinein?', '/portfolios/#/bericht'],
        ['Supertrader', 2, 'Je Methode ein Depot. So siehst du, wie sich die Regeln im Alltag schlagen.', '/portfolios/#/supertrader'],
        ['Quant', 3, 'Depots nach Anlagestilen, zum Beispiel Qualität oder Wachstum.', '/portfolios/#/quant'],
        ['KI-Depots', 4, 'Verschiedene KI-Modelle, dieselbe Aufgabe. Wer trifft welche Wahl?', '/portfolios/#/ki']],
      video: ['Wie stark ist der Bericht?', 45, 'score-v2'],
      fragen: [['Ist das echtes Geld?', 'Nein. Es sind Rechenmodelle. Niemand kauft hier wirklich etwas.'], ['Wozu ist das gut?', 'Du siehst eine Methode im Alltag: wann eine Aktie hineinkommt, wann sie wieder geht und wie oft es schiefläuft.'], ['Soll ich ein Depot nachbauen?', 'Dafür sind sie nicht gedacht. Sie zeigen, wie eine Regel arbeitet, und nicht, was zu dir passt.']],
      gruen: ['Ein Depot von innen ansehen', 'Mit allen Aktien und der Regel dahinter.', '/portfolios/#/bericht'],
      mehr: [['Übersicht', '/portfolios/']] },

    vorsorge: { name: 'Vorsorge', titel: 'Mach was aus später.', text: 'Hier planst du deine Rente: Ziel ausrechnen, ETFs verstehen und sehen, was der Staat dazulegt.', buehne: [3, 2, 6],
      wege: [['10-Euro-Sparplan', 1, 'Du willst anfangen und weißt nicht wie? Sechs Fragen, drei Minuten.', '/vorsorge/#/start', '10-Euro-\nSparplan'],
        ['Planer', 2, 'Reicht das später? Gib Alter, Sparrate und Wunsch ein und sieh, was noch fehlt.', '/vorsorge/#/plan'],
        ['ETFs', 3, 'Welche ETFs gibt es? Sieh dir an, was drinsteckt, was sie kosten und wie sie bisher liefen.', '/vorsorge/#/etfs'],
        ['ETF-Screener', 4, 'Du weißt, was du suchst? Filtere die ETFs nach Kosten, Region und Schwankung.', '/vorsorge/#/etfs/screen', 'ETF-\nScreener'],
        ['Portfolio', 5, 'Was steckt wirklich in deinen Fonds? Hier siehst du, wie viele Firmen du besitzt.', '/vorsorge/#/portfolio'],
        ['Förderung', 6, 'Wie viel legt der Staat dazu? Rechne es mit deinem Beitrag und deinen Kindern aus.', '/vorsorge/#/foerderung']],
      video: ['Deine Vorsorgelücke', 27, 'vorsorge-v1'],
      fragen: [['Was kann ich hier machen?', 'Ausrechnen, wie viel du später brauchst. ETFs finden und vergleichen. Und sehen, welche Förderung es gibt.'], ['Was ist ein ETF?', 'Ein Korb mit vielen Firmen. Mit jeder Rate kaufst du von allen ein kleines Stück. Der Kurs kann trotzdem fallen.'], ['Verkauft ihr mir etwas?', 'Nein. Du rechnest, vergleichst und entscheidest selbst.']],
      zahlen: { titel: 'Was der Staat ab 2027 dazulegt', werte: [['540 €', 'Grundzulage im Jahr, höchstens'], ['300 €', 'je Kind im Jahr, höchstens'], ['200 €', 'einmalig unter 25']] },
      gruen: ['Mit 10 € im Monat anfangen', '6 Fragen, 3 Minuten. Mit Beispielrechnung, ETF und Förderung.', '/vorsorge/#/start'],
      mehr: [['Übersicht', '/vorsorge/#/'], ['Mein Mix', '/vorsorge/#/etfs/mix'], ['Vergleichen', '/vorsorge/#/vergleichen'], ['Veränderungen', '/vorsorge/#/monitor'], ['Wissen', '/vorsorge/#/wissen']] },

    insights: { name: 'Insights', titel: 'Was die Börse gerade bewegt.', text: 'Eigene Artikel, das Marktbriefing und unser Magazin. Recherchiert, eingeordnet und in klaren Worten.', buehne: [2, 1, 3],
      wege: [['Artikel', 4, 'Jeden Tag ein Thema: was passiert ist und was es für die Firma bedeutet.', '/insights/'],
        ['Marktbriefing', 1, 'Der Börsentag in wenigen Bildern. Zum Durchtippen, in zwei Minuten.', '/insights/marktbriefing/', 'Markt-\nbriefing'],
        ['Aktienmagazin', 2, 'Das Heft zum Blättern, mit längeren Geschichten und Vergleichen.', '/insights/magazin/', 'Aktien-\nmagazin'],
        ['Reports', 3, 'Ausführliche Hefte zu einem Thema, als PDF zum Speichern.', '/insights/reports/']],
      video: ['Verstehen, was die Börse bewegt', 33, 'insights-v1'],
      fragen: [['Wer schreibt die Artikel?', 'Vision Universe, mit den eigenen Daten. Die Quellen stehen unter jedem Artikel.'], ['Was ist das Marktbriefing?', 'Eine kurze Zusammenfassung des Börsentags: Was ist gestiegen, was ist gefallen und warum?'], ['Muss ich mich auskennen?', 'Nein. Fachwörter werden erklärt, und jeder Artikel steht für sich.']],
      gruen: ['Der Börsentag in zwei Minuten', 'Die neueste Ausgabe wartet schon.', '/insights/marktbriefing/'],
      mehr: [['News', '/news/']] },

    academy: { name: 'Academy', titel: 'Ausprobieren statt auswendig lernen.', text: 'Du drehst an echten Zahlen und siehst sofort, was passiert. So verstehst du, wie eine Firma funktioniert.', buehne: [3, 2, 1],
      wege: [['Follow the Money', 1, 'Eine Firma meldet Rekordgewinne. Warum landet trotzdem kaum Geld in der Kasse?', '/academy/experiences/follow-the-money/', 'Follow the\nMoney'],
        ['Strategie-Akademie', 2, 'Wie liest man einen Chart? Schritt für Schritt, ohne daraus eine Prognose zu machen.', '/technical/#/akademie', 'Strategie-\nAkademie']],
      fragen: [['Was ist die Academy?', 'Ein Ort zum Ausprobieren. Du veränderst Annahmen und siehst live, was daraus wird.'], ['Brauche ich Vorwissen?', 'Wenig. Die Begriffe werden erklärt, sobald sie auftauchen.'], ['Kommt noch mehr?', 'Ja. Zwei Lektionen sind fertig, weitere Themen sind geplant.']],
      gruen: ['Fang mit dem Geld an', 'Vom Umsatz bis zu dem, was wirklich übrig bleibt.', '/academy/experiences/follow-the-money/'],
      mehr: [['Alle Themen', '/academy/']] }
  };
  var api = { BEREICHE: BEREICHE, ADRESSE: '/willkommen/bereich/#/' };
  if (typeof module === 'object' && module.exports) module.exports = api;
  global.VUBereiche = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
