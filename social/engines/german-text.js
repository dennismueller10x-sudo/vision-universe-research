/* =========================================================================
   VISION UNIVERSE SOCIAL — Deutsche Schreibung im veroeffentlichten Text

   -------------------------------------------------------------------------
   DER BEFUND
   -------------------------------------------------------------------------

   Der Quelltext dieses Repositories ist ASCII, und das ist richtig so.
   Die QUANT-DATEN sind es auch — "SMA50 ueber SMA200", "Relative Staerke
   nicht verfuegbar", "TREND_STRUCTURE traegt 27.35 von 30 Punkten bei".

   Solange diese Saetze nur gerechnet werden, ist das folgenlos. Seit das
   Evidence Package sie an den Autor weiterreicht, werden sie zu
   veroeffentlichtem Text. Und dann steht auf einem deutschen Markenkonto
   "traegt 27.35 von 30 Punkten bei".

   -------------------------------------------------------------------------
   WARUM KEINE EINFACHE ERSETZUNG
   -------------------------------------------------------------------------

   "ue" durch "ue-mit-Punkten" zu ersetzen macht aus "Feuer" ein "Feuer"
   mit falschem Vokal, aus "neue" ein Unwort und aus "dauert" etwas, das
   kein Mensch geschrieben haette. Die Kombination steht in echtem
   Deutsch staendig: jedes "au"+"e", jedes "eu"+"e".

   Deshalb zwei getrennte Werkzeuge mit zwei verschiedenen Aufgaben:

     normalize()  repariert, WAS WIR KENNEN. Ein Woerterbuch aus exakten
                  Wortformen und wenigen produktiven Endungen. Es raet
                  nie.

     residue()    meldet, WAS WIR NICHT KENNEN. Es findet Woerter mit
                  verdaechtigen Digraphen, die weder echtes Deutsch noch
                  im Woerterbuch sind.

   Zusammen ergibt das die Eigenschaft, auf die es ankommt: Unbekanntes
   rutscht nicht still durch. Es faellt auf und blockiert.

   Ein Fehlalarm von residue() kostet einen Eintrag in ECHT_MUSTER und
   nennt das Wort, um das es geht. Ein uebersehenes "traegt" kostet
   einen Beitrag.
   ========================================================================= */
(function (global) {
  "use strict";

  var isNode = (typeof module !== "undefined" && module.exports);

  var ae = "ä", oe = "ö", ue = "ü";
  var Ae = "Ä", Oe = "Ö", Ue = "Ü", sz = "ß";

  /* -------------------------------------------------------------------
     DAS WOERTERBUCH

     Exakte Wortformen, klein geschrieben. Die Grossschreibung des
     ersten Buchstabens wird beim Ersetzen uebernommen, damit
     "Staerke" zu "St<ae>rke" wird und "staerke" zu "st<ae>rke".
     ------------------------------------------------------------------- */
  var WOERTER = {
    /* aus den Quant-Daten */
    "traegt": "tr" + ae + "gt",
    "traegen": "tr" + ae + "gen",
    "beitraegt": "beitr" + ae + "gt",
    "staerke": "st" + ae + "rke",
    "staerken": "st" + ae + "rken",
    "verfuegbar": "verf" + ue + "gbar",
    "unverfuegbar": "unverf" + ue + "gbar",
    "ueber": ue + "ber",
    "darueber": "dar" + ue + "ber",
    "gegenueber": "gegen" + ue + "ber",
    "naechste": "n" + ae + "chste",
    "naechster": "n" + ae + "chster",
    "naechstes": "n" + ae + "chstes",
    "naechsten": "n" + ae + "chsten",
    "bestaetigt": "best" + ae + "tigt",
    "bestaetigten": "best" + ae + "tigten",
    "bestaetigte": "best" + ae + "tigte",
    "unbestaetigt": "unbest" + ae + "tigt",
    "rueckeroberung": "R" + ue + "ckeroberung",
    "ausfuehrung": "Ausf" + ue + "hrung",
    "persoenliche": "pers" + oe + "nliche",
    "persoenlich": "pers" + oe + "nlich",
    "persoenlicher": "pers" + oe + "nlicher",
    "verfaellt": "verf" + ae + "llt",
    "haelt": "h" + ae + "lt",
    "aufwaertsbewegung": "Aufw" + ae + "rtsbewegung",
    "abwaertsbewegung": "Abw" + ae + "rtsbewegung",
    "aufwaerts": "aufw" + ae + "rts",
    "abwaerts": "abw" + ae + "rts",
    "positionsmass": "Positionsma" + sz,
    "widerstandszone": "Widerstandszone",

    /* haeufige Formen der Autoren- und Brand-Schicht */
    "fuer": "f" + ue + "r",
    "dafuer": "daf" + ue + "r",
    "wofuer": "wof" + ue + "r",
    "koennen": "k" + oe + "nnen",
    "koennte": "k" + oe + "nnte",
    "koennten": "k" + oe + "nnten",
    "kann": "kann",
    "muessen": "m" + ue + "ssen",
    "muesste": "m" + ue + "sste",
    "waere": "w" + ae + "re",
    "waeren": "w" + ae + "ren",
    "groesser": "gr" + oe + sz + "er",
    "groesste": "gr" + oe + sz + "te",
    "groessten": "gr" + oe + sz + "ten",
    "spaeter": "sp" + ae + "ter",
    "zurueck": "zur" + ue + "ck",
    "waehrend": "w" + ae + "hrend",
    "gemaess": "gem" + ae + sz,
    "veroeffentlicht": "ver" + oe + "ffentlicht",
    "veroeffentlichen": "ver" + oe + "ffentlichen",
    "veroeffentlichung": "Ver" + oe + "ffentlichung",
    "unveraendert": "unver" + ae + "ndert",
    "veraendert": "ver" + ae + "ndert",
    "ausfaellt": "ausf" + ae + "llt",
    "unspektakulaer": "unspektakul" + ae + "r",
    "spektakulaer": "spektakul" + ae + "r",
    "regulaer": "regul" + ae + "r",
    "einschaetzung": "Einsch" + ae + "tzung",
    "einschaetzungen": "Einsch" + ae + "tzungen",
    "haette": "h" + ae + "tte",
    "haetten": "h" + ae + "tten",
    "schwaeche": "Schw" + ae + "che",
    "schwaecher": "schw" + ae + "cher",
    "moeglich": "m" + oe + "glich",
    "moegliche": "m" + oe + "gliche",
    "moeglichkeit": "M" + oe + "glichkeit",
    "unmoeglich": "unm" + oe + "glich",
    "taeglich": "t" + ae + "glich",
    "jaehrlich": "j" + ae + "hrlich",
    "monatlich": "monatlich",
    "erhoeht": "erh" + oe + "ht",
    "erhoehung": "Erh" + oe + "hung",
    "verhaeltnis": "Verh" + ae + "ltnis",
    "erklaert": "erkl" + ae + "rt",
    "erklaeren": "erkl" + ae + "ren",
    "erklaerung": "Erkl" + ae + "rung",
    "waehlen": "w" + ae + "hlen",
    "waehlt": "w" + ae + "hlt",
    "gewaehlt": "gew" + ae + "hlt",
    "beruecksichtigt": "ber" + ue + "cksichtigt",
    "beruecksichtigen": "ber" + ue + "cksichtigen",
    "zusaetzlich": "zus" + ae + "tzlich",
    "ausschliesslich": "ausschlie" + sz + "lich",
    "schliesslich": "schlie" + sz + "lich",
    "massgeblich": "ma" + sz + "geblich",
    "gebuehren": "Geb" + ue + "hren",
    "geschaeft": "Gesch" + ae + "ft",
    "geschaefts": "Gesch" + ae + "fts",
    "maerkte": "M" + ae + "rkte",
    "maerkten": "M" + ae + "rkten",
    "waehrung": "W" + ae + "hrung",
    "waehrungen": "W" + ae + "hrungen",
    "erfuellt": "erf" + ue + "llt",
    "gefuehrt": "gef" + ue + "hrt",
    "gruende": "Gr" + ue + "nde",
    "begruendung": "Begr" + ue + "ndung",
    "pruefung": "Pr" + ue + "fung",
    "geprueft": "gepr" + ue + "ft",
    "ueberprueft": ue + "berpr" + ue + "ft",
    "ueberpruefung": Ue + "berpr" + ue + "fung",
    "fruehe": "fr" + ue + "he",
    "frueh": "fr" + ue + "h",
    "frueher": "fr" + ue + "her",
    "hoehe": "H" + oe + "he",
    "hoeher": "h" + oe + "her",
    "hoechste": "h" + oe + "chste",
    "waechst": "w" + ae + "chst",
    "waechse": "w" + ae + "chse",
    "wachstum": "Wachstum",
    "loesung": "L" + oe + "sung",
    "stoerung": "St" + oe + "rung"
  };

  /* -------------------------------------------------------------------
     PRODUKTIVE ENDUNGEN

     Wortklassen, die sich nicht aufzaehlen lassen, weil die Sprache
     sie beliebig neu bildet. "-taet" hat im echten Deutschen keine
     Entsprechung: kein Wort schreibt diese vier Buchstaben so.
     ------------------------------------------------------------------- */
  var ENDUNGEN = [
    { re: /taet(en|s)?\b/g, to: "t" + ae + "t$1" },
    { re: /aet(s)?\b/g,     to: ae + "t$1" }
  ];

  /* -------------------------------------------------------------------
     PRODUKTIVE STAEMME

     Das Woerterbuch aus exakten Wortformen war zu klein. Aufgefallen
     ist es an einem simulierten Ergebnis, das "moeglichen",
     "ausschoepft" und "zwoelf" enthielt - Alltagswoerter, die residue()
     pflichtgemaess meldete und die damit jede Variante blockierten.
     Eine Liste aller Beugungen waere nie fertig geworden.

     Ein Stamm deckt sie alle ab. Aufgenommen wird er nur, wenn die
     ASCII-Folge in echtem Deutsch NIE vorkommt - sonst raet er, und
     Raten ist genau das, was diese Datei nicht tut. "moegl" erfuellt
     das, "haus" nicht. Jede Zeile nennt deshalb Beispiele, die sie
     tragen soll.
     ------------------------------------------------------------------- */
  var STAEMME = [
    { von: /moegl/gi,    zu: "m" + oe + "gl" },   /* moeglich, Moeglichkeit, ermoeglicht */
    { von: /unmoegl/gi,  zu: "unm" + oe + "gl" },
    { von: /schoepf/gi,  zu: "sch" + oe + "pf" }, /* schoepft, ausschoepfen, erschoepft */
    { von: /zwoelf/gi,   zu: "zw" + oe + "lf" },
    { von: /hoeh/gi,     zu: "h" + oe + "h" },    /* hoeher, Hoehe, erhoeht, Hoehepunkt */
    { von: /groess/gi,   zu: "gr" + oe + "ss" },  /* groesser, Groesse, vergroessert */
    { von: /schwaech/gi, zu: "schw" + ae + "ch" },/* Schwaeche, abgeschwaecht */
    { von: /staerk/gi,   zu: "st" + ae + "rk" },  /* Staerke, verstaerkt, staerkste */
    { von: /erklaer/gi,  zu: "erkl" + ae + "r" }, /* erklaert, Erklaerung */
    { von: /waehr/gi,    zu: "w" + ae + "hr" },   /* waehrend, Waehrung, gewaehrt */
    { von: /naeher/gi,   zu: "n" + ae + "her" },
    { von: /spaet/gi,    zu: "sp" + ae + "t" },   /* spaeter, verspaetet */
    { von: /faell/gi,    zu: "f" + ae + "ll" },   /* faellt, auffaellig, Faelle */
    { von: /haelt/gi,    zu: "h" + ae + "lt" },
    { von: /zaehl/gi,    zu: "z" + ae + "hl" },   /* zaehlt, Zaehler, gezaehlt */
    { von: /waehl/gi,    zu: "w" + ae + "hl" },   /* waehlt, Auswahl-Formen */
    { von: /erhoeh/gi,   zu: "erh" + oe + "h" },
    { von: /gehoer/gi,   zu: "geh" + oe + "r" },  /* gehoert, zugehoerig */
    { von: /stuetz/gi,   zu: "st" + ue + "tz" },  /* stuetzt, Unterstuetzung */
    { von: /fuehr/gi,    zu: "f" + ue + "hr" },   /* fuehrt, Ausfuehrung, gefuehrt */
    /* -----------------------------------------------------------------
       "fuell" WURDE FUER ECHTES DEUTSCH GEHALTEN

       `erfuellen` blieb unveraendert stehen UND wurde von residue()
       nicht gemeldet: die Folge "uelle" steht in ECHT_MUSTER, weil
       aktuelle, Quelle und individuelle sie legitim tragen. Damit
       rutschte jede Form von "fuellen" durch beide Netze.

       Aufgefallen ist es am Einstieg einer Rangliste: das Markentor
       beanstandete "geprueften" im selben Satz - und "erfuellen"
       daneben nicht, weil es als korrektes Deutsch galt. Ein Tor, das
       eines von zwei gleichen Fehlern sieht, ist kein Tor.

       Der Stamm ist eng genug: "fuell" kommt in echtem Deutsch nicht
       als ASCII-Folge vor. "aktuelle" und "Quelle" tragen ein "q"
       bzw. "t" davor und bleiben unberuehrt. */
    { von: /fuell/gi,    zu: "f" + ue + "ll" },   /* erfuellen, gefuellt, Fuelle */
    { von: /pruef/gi,    zu: "pr" + ue + "f" },   /* prueft, Pruefung, geprueft */
    { von: /vollstaend/gi, zu: "vollst" + ae + "nd" },   /* vollstaendig, unvollstaendiges */
    { von: /begruend/gi, zu: "begr" + ue + "nd" },
    { von: /beruecksicht/gi, zu: "ber" + ue + "cksicht" },
    { von: /zurueck/gi,  zu: "zur" + ue + "ck" },
    { von: /ueblich/gi,  zu: ue + "blich" },
    { von: /muess/gi,    zu: "m" + ue + "ss" },   /* muessen, muesste */
    { von: /duerf/gi,    zu: "d" + ue + "rf" },   /* duerfen, duerfte */
    { von: /kuerz/gi,    zu: "k" + ue + "rz" },   /* kuerzer, verkuerzt */
    { von: /laeuf/gi,    zu: "l" + ae + "uf" },   /* laeuft, Ablaeufe */
    { von: /verhaeltnis/gi, zu: "Verh" + ae + "ltnis" },
    { von: /taegl/gi,    zu: "t" + ae + "gl" },   /* taeglich */
    { von: /jaehrl/gi,   zu: "j" + ae + "hrl" },
    { von: /monatl/gi,   zu: "monatl" }           /* unveraendert: kein Umlaut */
  ];

  /* -------------------------------------------------------------------
     ECHTES DEUTSCH

     Muster, in denen "ae", "oe" oder "ue" legitim vorkommen. Sie
     schuetzen residue() davor, korrekte Woerter zu melden.

     Die drei Vokalmuster sind der grosse Teil: jedes "au"+"e"
     (dauert, Frauen, genauer) und jedes "eu"+"e" (neue, Feuer,
     Steuer) erzeugt die Buchstabenfolge "ue", ohne dass je ein
     Umlaut gemeint war.
     ------------------------------------------------------------------- */
  var ECHT_MUSTER = [
    /aue/,              /* dauert, Frauen, genauer, Mauer */
    /eue/,              /* neue, Feuer, Steuer, treue, Abenteuer */
    /oue/,              /* Silhouette */
    /uell\b|uelle|uett|uum\b|ue\b/,  /* aktuell, Duett, Kontinuum, Statue */
    /que/,              /* Frequenz, Sequenz, konsequent, Request, Queue */
    /^zoe$|^aloe$|^poe/,             /* Zoe, Aloe, Poesie, Poet */
    /^koex|^koed/,                   /* Koexistenz, koedukativ */
    /^goethe|^boeing/,
    /^michael$|^israel$|^raphael$|^rafael$|^gael$/,
    /^aero/,                         /* Aerodynamik, Aerobic */
    /^maerz$/                        /* steht in Quant-Daten oft schon richtig */
  ];

  var VERDAECHTIG = /(ae|oe|ue)/i;

  function grossWie(vorbild, wort) {
    if (!vorbild) return wort;
    var erster = vorbild.charAt(0);
    if (erster !== erster.toUpperCase() || erster === erster.toLowerCase()) {
      return wort;
    }
    return wort.charAt(0).toUpperCase() + wort.slice(1);
  }

  /* Repariert, was das Woerterbuch kennt. Zahlen, Kennungen und
     alles andere bleiben unberuehrt. */
  function normalize(text) {
    if (text === null || text === undefined) return text;
    var s = String(text);

    /* -----------------------------------------------------------------
       STAEMME GREIFEN NUR IN FLIESSTEXT

       Sie ersetzen INNERHALB eines Worts und decken damit jede Beugung
       ab. Genau deshalb duerfen sie Bezeichner nicht sehen: aus
       "vu-pruef-test" wuerde sonst "vu-prüf-test", und eine Kennung,
       die sich beim Durchreichen aendert, ist keine mehr.

       Ein Zeichen, das in deutschem Fliesstext nicht vorkommt - Schraegstrich,
       Unterstrich, Doppelpunkt, Ziffer - macht aus einem Wort einen
       Bezeichner. Der bleibt unberuehrt.
       ----------------------------------------------------------------- */
    s = s.split(/(\s+)/).map(function (stueck) {
      if (/[\/_:0-9]/.test(stueck)) return stueck;
      STAEMME.forEach(function (r) {
        stueck = stueck.replace(r.von, function (treffer) {
          return grossWie(treffer, r.zu);
        });
      });
      return stueck;
    }).join("");

    s = s.replace(/[A-Za-zÀ-ɏ]+/g, function (wort) {
      var treffer = WOERTER[wort.toLowerCase()];
      if (!treffer) return wort;
      return grossWie(wort, treffer);
    });

    ENDUNGEN.forEach(function (r) {
      s = s.replace(new RegExp(r.re.source, r.re.flags), function (m, g1) {
        return r.to.replace("$1", g1 || "");
      });
    });

    return s;
  }

  /* Meldet Woerter, die nach Umschrift aussehen und weder echtes
     Deutsch noch im Woerterbuch sind. */
  function residue(text) {
    if (text === null || text === undefined) return [];
    var gefunden = [];
    var gesehen = {};

    String(text).replace(/[A-Za-z]+/g, function (wort) {
      var klein = wort.toLowerCase();
      if (!VERDAECHTIG.test(klein)) return wort;
      if (gesehen[klein]) return wort;

      /* Kennungen und Abkuerzungen in Grossbuchstaben sind keine
         Prosa: TREND_STRUCTURE, SMA, ATR. Wer sie schreibt, meint
         keinen Umlaut. */
      if (wort === wort.toUpperCase() && wort.length > 1) return wort;

      for (var i = 0; i < ECHT_MUSTER.length; i += 1) {
        if (ECHT_MUSTER[i].test(klein)) return wort;
      }

      gesehen[klein] = true;
      gefunden.push(wort);
      return wort;
    });

    return gefunden;
  }

  /* Beides in einem Schritt: reparieren, dann pruefen, was blieb. */
  function clean(text) {
    var normalisiert = normalize(text);
    return { text: normalisiert, residue: residue(normalisiert) };
  }

  /* =====================================================================
     EINE UEBERSCHRIFT IN VERSALIEN IST KEIN SATZ

     Die Discover-Reihen tragen ihre Titel als Versalien: "BEKANNTE
     NAMEN IN BEWEGUNG". Auf der Seite ist das eine Gestaltung; in
     einem Social-Einstieg ist es Geschrei - und die Claim-Bindung
     liest kurze Versalwoerter als unerklaerte Kuerzel ("NAMEN", "IN").

     Hier wird nur die SCHREIBWEISE geaendert, kein Wort und keine
     Reihenfolge. Funktionswoerter bleiben klein, ausser am Anfang -
     das ist die deutsche Titelkonvention und keine Erfindung.

     Ein Titel, der NICHT durchgehend gross ist, wird nicht angefasst:
     dort hat jemand die Schreibweise bereits entschieden.
     ===================================================================== */
  var TITEL_KLEIN = [
    "der", "die", "das", "den", "dem", "des", "ein", "eine", "einen", "einem",
    "einer", "und", "oder", "aber", "als", "wie", "im", "in", "am", "an",
    "auf", "aus", "bei", "beim", "f" + ue + "r", "mit", "nach", "von", "vom",
    "vor", "zu", "zum", "zur", ue + "ber", "unter", "gegen", "ohne", "um",
    "seit", "durch", "je", "pro", "bis", "ab"
  ];

  function titelfall(text) {
    var roh = String(text || "");
    var buchstaben = roh.replace(/[^A-Za-z\u00c0-\u024f]/g, "");
    if (!buchstaben) return roh;
    /* Nur eingreifen, wenn WIRKLICH alles gross ist. */
    if (buchstaben !== buchstaben.toUpperCase()) return roh;

    var woerter = roh.split(/(\s+)/);
    var ersteGesehen = false;
    return woerter.map(function (w) {
      if (!/[A-Za-z\u00c0-\u024f]/.test(w)) return w;

      /* Vorn und hinten darf Satzzeichen stehen ("COMEBACK?"); MITTEN
         im Wort heisst es, dass hier kein gewoehnliches Wort steht -
         "S&P", "US-AKTIEN", "3M". Der erste Entwurf machte daraus
         "S&p": eine Schreibweise, die es nicht gibt. Solche Woerter
         bleiben unberuehrt; eine unveraenderte Versalie ist besser
         als eine falsche Kleinschreibung. */
      var rumpf = w.replace(/^[^A-Za-z\u00c0-\u024f]+/, "")
                   .replace(/[^A-Za-z\u00c0-\u024f]+$/, "");
      /* Ein Bindestrich ZWISCHEN Buchstaben ist ein deutsches
         Kompositum ("CASHFLOW-MASCHINEN"), kein Sonderzeichen. Der
         erste Entwurf liess es unberuehrt und schrieb weiter
         Versalien in den Einstieg. Alles andere mitten im Wort
         ("S&P", "3M") bleibt, wie es ist. */
      if (/[^A-Za-z\u00c0-\u024f-]/.test(rumpf)) return w;

      var klein = w.toLowerCase();
      var kern = klein.replace(/[^a-z\u00e0-\u024f]/g, "");
      var erste = !ersteGesehen;
      ersteGesehen = true;
      if (!erste && TITEL_KLEIN.indexOf(kern) !== -1) return klein;
      /* Jeder Teil eines Kompositums wird gross: "Cashflow-Maschinen",
         nicht "Cashflow-maschinen". */
      /* "^" allein reichte nicht: in "3m" steht der erste Buchstabe
         nicht am Wortanfang, und aus "3M UND CO" wurde "3m und Co". */
      return klein.replace(/(^[^a-z\u00e0-\u024f]*|-)([a-z\u00e0-\u024f])/g,
        function (_, vor, c) { return vor + c.toUpperCase(); });
    }).join("");
  }

  /* -------------------------------------------------------------------
     EINE ZAHL IM VEROEFFENTLICHTEN TEXT IST DEUTSCH

     Auf der Karte stand "13.4 KGV". Der Wert kam als
     JavaScript-Zahl aus der Evidenz, und `String(13.4)` ist "13.4" -
     ein englischer Dezimalpunkt auf einem deutschen Markenkonto,
     dieselbe Sorte Fehler wie die umschriebenen Umlaute eine Zeile
     weiter oben.

     Eine ZEICHENKETTE bleibt, wie die Quelle sie geschrieben hat:
     wer "184,20" liefert, meint 184,20 und nicht 184,2. Nur eine
     echte Zahl wird gesetzt, und dann deutsch.
     ------------------------------------------------------------------- */
  function zahl(x) {
    if (typeof x === "string") return x.trim();
    if (typeof x !== "number" || !isFinite(x)) {
      return x === null || x === undefined ? "" : String(x);
    }
    return String(x).replace(".", ",");
  }

  /* -------------------------------------------------------------------
     ENGLISCH IM OEFFENTLICHEN TEXT — OWNER-DIREKTIVE "WEB-FIRST +
     FULL-POST-GENERATION" (24.09.), §5.1

     Web-First zieht Story und Belege oft aus englischsprachigen Quellen
     (z. B. Seeking Alpha Market Currents). §5.1 verlangt: jeder
     sichtbare Text im Post ist Deutsch, Ausnahmen nur fuer Eigennamen,
     Ticker und Markennamen. Echter Befund: cand_20260924_d052c375 trug
     den englischen Quelltitel woertlich als Hook ("10-year U.S.
     Treasury yield tops 5.1%, marking its highest level since 2007").

     Uebersetzen kann diese Datei nicht — das bleibt Aufgabe des Autors.
     Geprueft wird nur der BACKSTOP: reine englische Funktionswoerter
     ("the", "and", "with", "is", ...) kommen in echtem Deutsch nicht
     als eigenstaendige Woerter vor. Kommen sie trotzdem vor, wurde die
     Anweisung ignoriert und der Quelltext verbatim uebernommen. */
  var ENGLISCHE_FUNKTIONSWOERTER = [
    "the", "and", "with", "for", "from", "this", "that", "these", "those",
    "its", "are", "was", "were", "will", "would", "could", "should",
    "have", "has", "had", "not", "than", "then", "into", "onto", "about",
    "since", "after", "before", "while", "during", "between", "amid",
    "according"
  ];

  function englischeKontamination(text) {
    var t = String(text || "");
    var woerter = t.toLowerCase().match(/[a-z]+/g) || [];
    var gesehen = Object.create(null);
    var treffer = [];
    woerter.forEach(function (w) {
      if (ENGLISCHE_FUNKTIONSWOERTER.indexOf(w) !== -1 && !gesehen[w]) {
        gesehen[w] = true;
        treffer.push(w);
      }
    });
    return treffer;
  }

  var api = {
    STAEMME: STAEMME,
    zahl: zahl,
    normalize: normalize,
    residue: residue,
    clean: clean,
    TITEL_KLEIN: TITEL_KLEIN,
    titelfall: titelfall,
    WOERTER: WOERTER,
    ENGLISCHE_FUNKTIONSWOERTER: ENGLISCHE_FUNKTIONSWOERTER,
    englischeKontamination: englischeKontamination
  };

  if (isNode) module.exports = api;
  else global.VUSocialGermanText = api;
})(typeof window !== "undefined" ? window : globalThis);
