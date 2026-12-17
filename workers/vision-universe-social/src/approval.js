/* =========================================================================
   vision-universe-social — src/approval.js
   DAS TOR DES APPROVAL CENTERS

   -------------------------------------------------------------------------
   WAS HIER ENTSCHIEDEN WIRD — UND WAS AUSDRUECKLICH NICHT
   -------------------------------------------------------------------------

   Hier entscheidet sich, WER hereinkommt. Nicht, was er sieht, und nicht,
   was daraufhin passiert. Die Warteschlange, die Karte und der Weg zur
   Veroeffentlichung kommen aus Bausteinen, die es bereits gibt:

     die kanonische Zustandsmaschine  social/engines/owner-decision.js
     der Veroeffentlichungspfad       handlePublish in index.js

   Das Approval Center baut keine zweite Warteschlange und keine zweite
   Veroeffentlichung. Es ist die Owner-Oberflaeche VOR einem bewiesenen
   Pfad, nicht neben ihm.

   -------------------------------------------------------------------------
   WARUM DIESE ROUTEN VOR DEM ADMIN-TOR LIEGEN
   -------------------------------------------------------------------------

   Der Router in index.js stellt `requireAdmin` vor alles, was nach dem
   OAuth-Callback kommt. Das ist richtig fuer Endpunkte, die von
   Skripten und Workflows aufgerufen werden — und unbrauchbar fuer einen
   Browser: `requireAdmin` liest nur `Authorization: Bearer` und `?key=`,
   und ein Telefon kann weder das eine mitschicken noch das andere
   benutzen, ohne den Schluessel in die Adresszeile zu schreiben.

   Deshalb liegen `/approval*` VOR diesem Tor und bringen ihr EIGENES
   mit: `requireOwnerSession`. Vor heisst hier nicht offener, sondern
   anders verschlossen.

   DIE WICHTIGE FOLGE, UND SIE IST BEABSICHTIGT: die Sitzung oeffnet
   ausschliesslich `/approval*`. Sie kann `/social/meta/*` nicht
   erreichen — nicht weil es verboten waere, sondern weil `requireAdmin`
   gar kein Cookie liest. Ein Cookie, das den Admin-Schluessel ersetzt,
   waere eine Rechteausweitung durch eine Bequemlichkeit; ein Cookie, das
   nur eine Tuer oeffnet, ist eine Tuer.

   -------------------------------------------------------------------------
   FAIL CLOSED
   -------------------------------------------------------------------------

   Jeder Pfad unter `/approval`, der hier nicht ausdruecklich genannt
   ist, endet verschlossen — nicht bei der 404 des allgemeinen Routers.
   Eine 404 hinter einem Tor sagt "diesen Weg gibt es nicht"; eine 404
   VOR dem Tor saegt daran, ohne es zu merken, und jede kuenftige Route
   unter /approval waere bis zu ihrer eigenen Pruefung offen.
   ========================================================================= */

import {
  createSession, sessionFromRequest, clearSessionCookie, timingSafeEqual
} from "./session.js";
import {
  signInPage, approvalResponse, landingPage, alterInWorten, candidatePage,
  laufAngestossenSeite, laufNichtMoeglichSeite
} from "./approval-ui.js";
import {
  readQueue, readDecision, recordDecision, settleDecision,
  readManualRun, recordManualRun
} from "./store.js";
import { contentHash } from "./redact.js";

const MIN_ADMIN_KEY_LENGTH = 32;

/* -------------------------------------------------------------------
   DIE DREI KNOEPFE - UND NUR IHRE NAMEN

   Der Worker ist ein eigenes Bundle; die Engines des Repositories
   laufen dort nicht. Was ein Auftrag AUFHEBEN DARF, steht deshalb
   nicht hier, sondern in social/engines/manual-mode.js - einmal, und
   dort, wo der Lauf es liest.

   Hier stehen nur die drei Namen, die das Formular ohnehin braucht,
   um drei Knoepfe zu zeichnen. Ein Test haelt sie gegen die Engine;
   driften sie auseinander, wird er rot.

   Ohne Angabe bleibt es bei JETZT PRUEFEN. Eine fehlende Angabe darf
   nie zur weiterreichenden Handlung werden.
   ------------------------------------------------------------------- */
const MANUAL_MODI = ["JETZT_PRUEFEN", "MANUAL_NOW", "MANUAL_TOPIC"];
const MANUAL_THEMA_MAX = 120;

/* ------------------------------------------------------------------ */
/* Das Tor                                                             */
/* ------------------------------------------------------------------ */

/**
 * Prueft die Owner-Sitzung.
 *
 * @returns { ok: true } oder { ok: false, reason, response }
 *
 * `response` ist bewusst schon fertig: ein Aufrufer, der selbst
 * entscheiden muesste, was eine fehlende Sitzung bedeutet, koennte es
 * auch vergessen.
 */
export async function requireOwnerSession(request, env, options = {}) {
  const sitzung = await sessionFromRequest(request, env, options);
  if (sitzung.valid) return { ok: true, reason: null };

  /* Der Grund faerbt nur den Satz auf der Anmeldeseite. Er sagt nichts
     darueber, ob es etwas zu sehen gaebe. */
  const grund = sitzung.reason === "expired" ? "expired"
    : sitzung.reason === "noSession" ? "noSession"
    : "invalid";

  return {
    ok: false,
    reason: sitzung.reason,
    /* Eine abgelaufene oder verfaelschte Sitzung wird beim Abweisen
       geloescht. Sonst traegt der Browser sie bei jedem Versuch weiter
       mit, und der Owner sieht dieselbe Seite, ohne zu verstehen,
       warum seine Anmeldung nicht greift. */
    response: signInPage(grund, sitzung.reason === "noSession"
      ? {} : { "set-cookie": clearSessionCookie() })
  };
}

/* ------------------------------------------------------------------ */
/* Die Anmeldung                                                       */
/* ------------------------------------------------------------------ */

/**
 * Liest den Schluessel aus dem RUMPF — nie aus der URL.
 *
 * Zwei Formen, weil zwei Aufrufer: das Formular des Telefons schickt
 * `application/x-www-form-urlencoded`, ein Test oder ein Skript
 * schickt JSON. Beide legen den Wert in den Rumpf; keine legt ihn in
 * die Adresszeile.
 */
async function schluesselAusRumpf(request) {
  const typ = String(request.headers.get("content-type") || "").toLowerCase();
  try {
    if (typ.includes("application/json")) {
      const body = await request.json();
      return String((body && body.adminKey) || "").trim();
    }
    const form = await request.formData();
    return String(form.get("adminKey") || "").trim();
  } catch (err) {
    return "";
  }
}

/**
 * Tauscht den Admin-Schluessel gegen eine Sitzung.
 *
 * Dass der Schluessel im Rumpf steht und nicht in der URL, ist kein
 * Stilfrage: eine Adresszeile landet im Verlauf, im Screenshot, im
 * Zugriffsprotokoll des Proxys und in jedem Referrer, den die Seite je
 * erzeugt. Ein Rumpf landet in keinem davon.
 */
export async function handleApprovalSession(request, env, options = {}) {
  const erwartet = env.VU_SOCIAL_ADMIN_KEY;

  /* Ohne konfigurierten Schluessel gibt es keine Anmeldung — und
     ausdruecklich auch keinen Notzugang. Ein Worker ohne Schluessel ist
     zu, nicht offen. */
  if (!erwartet || String(erwartet).length < MIN_ADMIN_KEY_LENGTH) {
    return approvalResponse("Nicht konfiguriert", `
<h1>Nicht konfiguriert</h1>
<p class="leise">Auf diesem Worker ist kein Owner-Schluessel hinterlegt.
Ohne ihn gibt es keine Anmeldung und keine Freigabe.</p>`, 503);
  }

  const gegeben = await schluesselAusRumpf(request);

  if (!gegeben || !timingSafeEqual(gegeben, String(erwartet))) {
    /* Keine Auskunft darueber, ob der Schluessel fehlte oder falsch
       war — und keine darueber, ob etwas wartet. */
    return signInPage("wrongKey");
  }

  const sitzung = await createSession(erwartet, options);

  /* 303 und nicht 200: nach einem POST soll im Browser eine GET-Adresse
     stehen. Sonst bietet ein Neuladen an, das Formular noch einmal zu
     senden — mit dem Schluessel darin. */
  return new Response(null, {
    status: 303,
    headers: {
      location: "/approval",
      "set-cookie": sitzung.cookie,
      "cache-control": "no-store, private",
      "referrer-policy": "no-referrer"
    }
  });
}

/** Beendet die Sitzung auf diesem Geraet. */
export function handleApprovalLogout() {
  return signInPage("signedOut", { "set-cookie": clearSessionCookie() });
}

/* ------------------------------------------------------------------ */
/* Der Router unter /approval                                          */
/* ------------------------------------------------------------------ */

/**
 * @returns Response, oder null wenn der Pfad nicht hierher gehoert.
 *
 * Null heisst "nicht meine Route" und NICHT "nicht gefunden": der
 * Aufrufer laeuft dann weiter durch den normalen Router. Alles, was mit
 * `/approval` beginnt, beantwortet diese Funktion selbst — auch das,
 * was es nicht gibt.
 */
export async function routeApproval(request, url, env, options = {}) {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (path !== "/approval" && !path.startsWith("/approval/")) return null;

  const methode = request.method;

  /* --------------------------------------------------- Ohne Sitzung */

  if (path === "/approval/session") {
    if (methode !== "POST") {
      /* Ein GET auf die Anmeldung ist kein Fehler, sondern der
         haeufigste Weg hierher: jemand laedt nach dem Abmelden neu.
         Er bekommt das Formular. */
      return signInPage("noSession");
    }
    return await handleApprovalSession(request, env, options);
  }

  if (path === "/approval/logout") {
    /* Nur POST. Ein GET waere ueber ein fremdes Bild ausloesbar — das
       ist harmlos gegenueber einer Freigabe, aber es ist trotzdem
       jemand anderes, der den Owner abmeldet. */
    if (methode !== "POST") return signInPage("noSession");
    return handleApprovalLogout();
  }

  /* ---------------------------------------------------- Mit Sitzung */

  const tor = await requireOwnerSession(request, env, options);
  if (!tor.ok) return tor.response;

  if (path === "/approval") {
    if (methode !== "GET") {
      return approvalResponse("Nicht erlaubt", `
<h1>Nicht erlaubt</h1>
<p class="leise">Diese Adresse wird gelesen, nicht beschrieben.</p>`, 405);
    }
    return await handleApprovalIndex(request, url, env, options);
  }

  /* ------------------------------------------------- Ein einzelner Beitrag */

  /* -------------------------------------------------------------------
     `cand_` und nicht irgendein Wort

     Der erste Anlauf nahm jeden Namen als Kandidatenkennung. Damit war
     /approval/queue eine Karte - und der Waechter, der dort eine 404
     erwartete, bekam eine Seite. Zwei Bedeutungen fuer denselben
     Namensraum, und der Router konnte sie nicht auseinanderhalten.

     Die Kennung hat eine Form: make-publish-candidate.mjs baut sie als
     "cand_" + Datum + Hash. Daran laesst sich die Unterscheidung
     festmachen, statt an einer Liste reservierter Woerter, die beim
     naechsten Endpunkt jemand zu ergaenzen vergisst.
     ------------------------------------------------------------------- */
  /* -------------------------------------------------------------------
     JETZT PRUEFEN (§2–§5)

     Dieselbe Maschine, die der Scheduler startet - nicht eine zweite.
     Der Worker kann sie nicht selbst fahren; er stoesst den Workflow
     an, der sie fuehrt.

     NUR POST. Ein GET waere ueber einen untergeschobenen Link
     ausloesbar, und das Ergebnis waere ein produktiver Lauf auf Kosten
     des Owners. Dass das Sitzungscookie SameSite=Strict traegt, ist
     die zweite Linie, nicht die einzige.
     ------------------------------------------------------------------- */
  if (path === "/approval/run") {
    if (methode !== "POST") {
      return approvalResponse("Nicht erlaubt", `
<h1>Nicht erlaubt</h1>
<p class="leise">Ein Lauf wird gesendet, nicht aufgerufen — ein Link duerfte ihn
nicht ausloesen koennen.</p>`, 405);
    }
    return await handleManualRun(request, env, options);
  }

  const aktion = path.match(/^\/approval\/(cand_[A-Za-z0-9_.-]+)\/(approve|publish|reject)$/);
  if (aktion) {
    /* Nur POST. Ein GET waere ueber einen untergeschobenen Link
       ausloesbar, und das Ergebnis waere ein oeffentlicher Beitrag.
       Dass das Sitzungscookie SameSite=Strict traegt, ist die zweite
       Linie - nicht die einzige. */
    if (methode !== "POST") {
      return approvalResponse("Nicht erlaubt", `
<h1>Nicht erlaubt</h1>
<p class="leise">Eine Entscheidung wird gesendet, nicht aufgerufen — ein Link
duerfte sie nicht ausloesen koennen.</p>`, 405);
    }
    if (aktion[2] === "approve") return await handleApprove(aktion[1], request, env);
    if (aktion[2] === "publish") {
      return await handlePublishDecision(aktion[1], request, env, options);
    }
    return await handleReject(aktion[1], request, env);
  }

  const karte = path.match(/^\/approval\/(cand_[A-Za-z0-9_.-]+)$/);
  if (karte) {
    if (methode !== "GET") {
      return approvalResponse("Nicht erlaubt", `
<h1>Nicht erlaubt</h1>
<p class="leise">Diese Adresse wird gelesen, nicht beschrieben.</p>`, 405);
    }
    return await handleApprovalCandidate(karte[1], env, options);
  }

  /* Alles Weitere unter /approval ist noch nicht gebaut — und bleibt
     bis dahin verschlossen statt durchzufallen. */
  return approvalResponse("Nicht gefunden", `
<h1>Nicht gefunden</h1>
<p class="leise">Diese Adresse gehoert nicht zum Approval Center.</p>`, 404);
}

/**
 * Die Karte eines Kandidaten.
 *
 * Sie zeigt NUR, was in der aktiven Schlange steht. Ein Kandidat, der
 * inzwischen entschieden, abgeloest oder zurueckgehalten wurde, ist
 * aus der naechsten Projektion verschwunden - und diese Adresse
 * antwortet dann, dass er nicht mehr wartet. Nicht mit 404: die Seite
 * gab es, und dem Owner ist mit "gibt es nicht" weniger geholfen als
 * mit "wartet nicht mehr".
 */
async function handleApprovalCandidate(candidateId, env, options = {}) {
  const schlange = env.VU_SOCIAL_KV ? await readQueue(env) : null;
  if (!schlange) return landingPage({ anzahl: null });

  /* Ist er schon entschieden, ist die Karte die falsche Antwort: der
     Owner bekaeme zwei Knoepfe fuer etwas, das er bereits entschieden
     hat. §9 - der zweite Druck erzeugt keinen zweiten Beitrag, und der
     zweite Blick keine zweite Gelegenheit dazu. */
  const entschieden = await readDecision(env, candidateId);
  if (entschieden) return entscheidungsSeite(entschieden);

  const posten = schlange.items || [];
  const stelle = posten.findIndex((i) => i.candidateId === candidateId);

  if (stelle === -1) {
    /* Steht er in der Schlange der Maschine, nur ohne Datensatz? Dann
       ist das eine andere Auskunft als "nicht mehr da". */
    const offen = (schlange.unresolved || [])
      .find((u) => u.candidateId === candidateId);
    if (offen) {
      return approvalResponse("Nicht lesbar", `
<h1>Dieser Beitrag laesst sich hier nicht zeigen.</h1>
<p class="leise">Er steht in der Warteschlange, aber sein Datensatz ist nicht
vollstaendig uebertragen worden. Eine Freigabe braucht den vollstaendigen
Beitrag — sonst gaebe sie etwas frei, das niemand gesehen hat.</p>
<p><a class="zurueck" href="/approval">Zurueck zur Uebersicht</a></p>`, 409);
    }
    return approvalResponse("Nicht mehr in der Warteschlange", `
<h1>Dieser Beitrag wartet nicht mehr.</h1>
<p class="leise">Er wurde inzwischen entschieden, abgeloest oder zurueckgehalten.
Es ist nichts schiefgegangen — der Stand hat sich geaendert.</p>
<p><a class="zurueck" href="/approval">Zurueck zur Uebersicht</a></p>`, 409);
  }

  return candidatePage(posten[stelle],
    { nummer: stelle + 1, von: schlange.activeCount },
    null);
}

/* ------------------------------------------------------------------ */

/* -------------------------------------------------------------------------
   AB WANN EIN STAND ALT IST

   Der Orchestrator laeuft zweimal taeglich. Ein Stand, der aelter ist
   als das, kann keinen Lauf gesehen haben - dann ist entweder der
   Scheduler stehengeblieben oder die Uebertragung gescheitert.

   Vierzehn Stunden lassen einem Lauf Luft, ohne einen ausgefallenen zu
   uebersehen.
   ------------------------------------------------------------------------- */
const STAND_ALT_MS = 14 * 60 * 60 * 1000;

/**
 * Die Startseite hinter der Anmeldung.
 *
 * Sie LIEST die Projektion und rechnet nichts nach. `anzahl` ist
 * `activeCount` aus der kanonischen Zustandsmaschine - nicht die Laenge
 * der Kartenliste. Die beiden koennen auseinanderfallen, und dann ist
 * genau das die Nachricht, die der Owner braucht.
 */
async function handleApprovalIndex(request, url, env, options = {}) {
  const schlange = env.VU_SOCIAL_KV ? await readQueue(env) : null;

  if (!schlange) {
    /* KEINE UEBERTRAGUNG ist nicht KEINE WARTESCHLANGE. Die beiden als
       dasselbe anzuzeigen waere die bequemste Luege dieser Oberflaeche:
       sie saehe aus wie Ruhe und waere Blindheit. */
    return landingPage({ anzahl: null });
  }

  const jetzt = options.now === undefined ? Date.now() : options.now;
  const gebaut = Date.parse(schlange.generatedAt);
  const alterMs = Number.isNaN(gebaut) ? null : jetzt - gebaut;

  /* -----------------------------------------------------------------
     WAS SEIT DER UEBERTRAGUNG ENTSCHIEDEN WURDE

     §11 verlangt, dass ein veroeffentlichter Beitrag aus der aktiven
     Schlange verschwindet. Die Projektion weiss davon nichts - sie ist
     vom letzten Orchestratorlauf, und der war vor der Entscheidung.

     Ihn stehenzulassen hiesse, dem Owner einen Beitrag als wartend zu
     zeigen, den er gerade freigegeben hat. Ihn abzuziehen ist keine
     zweite Rechnung: die Maschine sagt "wartend, Stand generatedAt",
     und der Worker kennt seither getroffene Entscheidungen. Dieselbe
     Definition, neuere Tatsachen.

     Gesagt wird es trotzdem - siehe `soeben` in approval-ui.js. */
  /* Gefragt wird je Eintrag der Schlange, nicht die ganze Ablage. Der
     erste Anlauf las ALLE Entscheidungen, die es je gab - das sind
     heute eine Handvoll und in einem Jahr einige hundert, und jede
     haette bei jedem Seitenaufruf einen KV-Lesevorgang gekostet.

     Entscheidungen werden nie geloescht (sie sind der Beleg), also
     waechst diese Liste dauerhaft. Die Schlange nicht: sie ist ein
     Jetzt-Zustand mit wenigen Eintraegen. An ihr zu haengen statt an
     der Ablage kostet, was es kosten muss. */
  const alle = schlange.items || [];
  const entscheidungen = await Promise.all(
    alle.map((i) => readDecision(env, i.candidateId)));
  const offen = alle.filter((i, n) => !entscheidungen[n]);
  const abgezogen = alle.length - offen.length;

  return landingPage({
    anzahl: Math.max(0, schlange.activeCount - abgezogen),
    soebenEntschieden: abgezogen,
    items: offen.map((i) => ({
      candidateId: i.candidateId,
      thema: i.anzeige && i.anzeige.thema ? i.anzeige.thema.value : null,
      hook: i.anzeige && i.anzeige.hook ? i.anzeige.hook.value : null,
      slides: i.carousel && i.carousel.slideCount ? i.carousel.slideCount : null,
      erstellt: i.createdAt || null
    })),
    held: schlange.held || [],
    decided: schlange.decided || [],
    alter: alterMs === null ? null : alterInWorten(alterMs),
    veraltet: alterMs !== null && alterMs > STAND_ALT_MS,

    /* -----------------------------------------------------------------
       DER INHALTLICHE STAND — DURCHGEREICHT, NICHT GEDEUTET (§16/§39–§41)

       Er kommt aus derselben Uebertragung wie die Schlange und wird
       hier nicht nachgerechnet und nicht geglaettet. Fehlt er, bleibt
       er null - und die Seite sagt dann "nicht uebertragen" statt
       "nichts passiert". */
    contentStatus: schlange.contentStatus || null,
    /* Die Uhr der Seite, damit "vor einer Stunde" von hier und nicht
       aus dem Browser kommt. */
    jetzt: jetzt
  });
}

export { STAND_ALT_MS };

export { MIN_ADMIN_KEY_LENGTH };

/* =========================================================================
   DIE ENTSCHEIDUNG

   -------------------------------------------------------------------------
   WAS HIER NEU IST - UND WAS AUSDRUECKLICH NICHT
   -------------------------------------------------------------------------

   NEU ist die Owner-UX: zwei Knoepfe, eine Rueckfrage, eine
   Ergebnisseite.

   NICHT NEU ist alles, was danach passiert. Der Weg hinaus ist
   `publishCore` - derselbe, den /social/meta/publish seit dem ersten
   Beitrag geht, mit denselben zwei Erlaubnissen, demselben
   nachgerechneten Abdruck, demselben Anspruch, derselben
   Bildpruefung, derselben Idempotenz. Diese Datei ruft ihn auf. Sie
   baut ihn nicht nach.

   -------------------------------------------------------------------------
   DREI ABDRUECKE, DREI VERSCHIEDENE FRAGEN
   -------------------------------------------------------------------------

   Der Abdruck wird auf diesem Weg dreimal angefasst, und das ist kein
   Ueberschuss - jedes Mal wird etwas anderes beantwortet:

     1. Der Abdruck AUS DEM FORMULAR gegen den in der Schlange.
        Frage: ist der Tab, aus dem geklickt wurde, noch aktuell?
        Faengt: der Browser von gestern (§8).

     2. Der Abdruck NACHGERECHNET aus der gespeicherten Sendung gegen
        den in der Schlange.
        Frage: ist der Eintrag im Speicher unveraendert?
        Faengt: ein veraenderter Datensatz zwischen Uebertragung und
        Klick.

     3. Der Abdruck NACHGERECHNET aus dem, was TATSAECHLICH gesendet
        wird - in publishCore.
        Frage: geht wirklich das hinaus, was freigegeben wurde?
        Faengt: jeden Fehler auf dem Weg dorthin.

   Die dritte ist die einzige, die wirklich zaehlt. Die ersten beiden
   erlauben eine verstaendliche Antwort, bevor ein Anspruch angemeldet
   und eine Graph-Anfrage gestellt ist.
   ========================================================================= */

/* -------------------------------------------------------------------------
   DIE BETRIEBSZUSTAENDE (§12)

   Sie sagen etwas ueber den VERSAND und nichts ueber den BEITRAG. Ein
   Beitrag, der wegen eines abgelaufenen Tokens nicht hinausging, ist
   kein schlechter Beitrag - er ist ein nicht gesendeter. Keiner dieser
   Zustaende darf je in ein Lernen einfliessen.
   ------------------------------------------------------------------------- */
const BETRIEB = {
  STALE_CANDIDATE: {
    titel: "Dieser Beitrag wurde inzwischen aktualisiert.",
    text: "Was hier angezeigt wurde, ist nicht mehr der aktuelle Stand. Es wurde " +
      "nichts veroeffentlicht. Bitte die Uebersicht neu laden."
  },
  ASSET_NOT_REACHABLE: {
    titel: "Das Bild ist derzeit nicht erreichbar.",
    /* Derselbe Zustand trifft zwei Lagen: das Tor VOR der Freigabe und
       einen Versand, der am Bild scheiterte. Der Satz muss in beiden
       stimmen - "noch nicht freigegeben" waere nach einer Freigabe
       schlicht falsch. */
    text: "Es wurde nichts veroeffentlicht. Das liegt am Bild, nicht am Beitrag. " +
      "Solange es nicht abrufbar ist, geht dieser Beitrag nicht hinaus — sobald " +
      "es wieder da ist, geht es weiter."
  },
  /* Ein eigener Zustand, kein Unterfall des vorigen. "Nicht erreichbar"
     behauptet, jemand habe nachgesehen. Hat niemand. Die beiden zu
     verschmelzen hiesse, eine Messung zu melden, die nie stattfand -
     und aus einem Transportproblem eine Aussage ueber das Bild zu
     machen (§5). */
  ASSET_REACHABILITY_UNVERIFIED: {
    titel: "Ob das Bild erreichbar ist, wurde nicht geprueft.",
    text: "Der Beitrag kann noch nicht freigegeben werden. Es wurde nichts " +
      "veroeffentlicht. Freigegeben wird nur, was jemand gesehen hat — der " +
      "naechste Orchestratorlauf sieht nach."
  },
  /* Auch das ein eigener Zustand. Das Bild IST erreichbar - nur laesst
     sich nicht belegen, dass es dasselbe ist, das der Owner sehen
     wird. "Nicht erreichbar" waere hier eine falsche Auskunft, und
     "ungeprueft" waere die halbe. */
  ASSET_FINGERPRINT_UNVERIFIED: {
    titel: "Es ist nicht belegt, dass die Vorschau das gesendete Bild ist.",
    text: "Der Beitrag kann noch nicht freigegeben werden. Es wurde nichts " +
      "veroeffentlicht. Das Bild ist abrufbar — was fehlt, ist der Abdruck " +
      "seiner Bytes, und ohne ihn koennte hinter derselben Adresse eine andere " +
      "Datei liegen als die, die du siehst. Der naechste Orchestratorlauf " +
      "misst ihn mit."
  },
  ASSET_CHANGED_SINCE_APPROVAL: {
    titel: "Das Bild hat sich seit der Freigabe geaendert.",
    text: "Es wurde nichts veroeffentlicht. Unter derselben Adresse liegt jetzt " +
      "eine andere Datei als bei der Freigabe. Das ist kein Formfehler: " +
      "veroeffentlicht wuerde etwas, das du nie gesehen hast. Eine Aenderung " +
      "nach der Freigabe braucht eine neue Freigabe."
  },
  AUTH_EXPIRED: {
    titel: "Die Verbindung zu Instagram besteht nicht mehr.",
    text: "Der Beitrag wurde NICHT veroeffentlicht. Die Verbindung muss erneuert " +
      "werden; am Beitrag liegt es nicht."
  },
  META_PUBLISH_FAILED: {
    titel: "Instagram hat den Beitrag nicht angenommen.",
    text: "Es wurde nichts veroeffentlicht. Der Versuch ist festgehalten und kann " +
      "wiederholt werden, sobald die Ursache behoben ist."
  },
  REEL_PROCESSING: {
    titel: "Instagram verarbeitet das Video noch.",
    text: "Deine Freigabe steht. Das Reel ist noch nicht veroeffentlicht - Instagram braucht fuer " +
      "die Verarbeitung etwas laenger. Sie laeuft im Hintergrund weiter und das Reel geht danach " +
      "automatisch hinaus; du kannst diese Seite schliessen. Mit \"Verarbeitung pruefen\" siehst " +
      "du den Stand; es entsteht kein zweites Reel."
  },
  PUBLISH_UNCERTAIN: {
    titel: "Unklar, ob der Beitrag entstanden ist.",
    text: "Die Freigabe bei Instagram ist fehlgeschlagen, nachdem der Beitrag " +
      "abgeschickt war. Ob er existiert, weiss niemand ohne nachzusehen — deshalb " +
      "wird hier NICHT erneut gesendet."
  },
  QUALITY_GATE_FAILED: {
    titel: "Dieser Beitrag hat ein Qualitaetstor nicht bestanden.",
    text: "Er ist nicht freigebbar. Das ist eine Aussage ueber die Pruefung, nicht " +
      "ueber seine zu erwartende Wirkung."
  },
  PAYLOAD_TAMPERED: {
    titel: "Der gespeicherte Beitrag passt nicht zu seinem Abdruck.",
    text: "Es wurde nichts veroeffentlicht. Der naechste Orchestratorlauf traegt " +
      "einen frischen Stand ein."
  },
  NOT_PUBLISHABLE: {
    titel: "Dieser Beitrag laesst sich nicht senden.",
    text: "Es fehlt etwas, das zum Senden gebraucht wird. Es wurde nichts " +
      "veroeffentlicht."
  }
};

/**
 * Die serverseitige Nachpruefung vor jeder Entscheidung.
 *
 * Sie laeuft VOR der Rueckfrage und noch einmal VOR dem Senden. Der
 * Zustand kann sich zwischen beiden aendern, und die zweite Pruefung
 * ist die, die zaehlt.
 */
async function pruefeFreigabe(schlange, candidateId, fingerprint) {
  if (!schlange) return { ok: false, zustand: "STALE_CANDIDATE" };

  const eintrag = (schlange.items || []).find((i) => i.candidateId === candidateId);
  if (!eintrag) return { ok: false, zustand: "STALE_CANDIDATE" };

  /* 1. Der Tab. Ein alter Browser darf niemals einen neueren
     Kandidaten freigeben - auch dann nicht, wenn die Kennung stimmt. */
  if (!fingerprint || fingerprint !== eintrag.contentHash) {
    return { ok: false, zustand: "STALE_CANDIDATE", eintrag };
  }

  /* 2. Der Speicher. Der Abdruck der gespeicherten Sendung, frisch
     gerechnet. */
  /* REEL: die Videoadresse gehoert in den Abdruck; bei Bild und Carousel ist sie leer
     und aendert den Abdruck nicht. */
  const istReel = eintrag.payload && eintrag.payload.kind === "REEL";
  const adresse = istReel ? eintrag.payload.videoUrl : eintrag.payload.imageUrl;
  const nachgerechnet = await contentHash({
    contentId: eintrag.payload.contentId,
    imageUrl: eintrag.payload.imageUrl || "",
    imageUrls: eintrag.payload.imageUrls,
    videoUrl: istReel ? eintrag.payload.videoUrl : undefined,
    caption: eintrag.payload.caption,
    mediaType: eintrag.payload.kind === "STORY" ? "STORIES" : undefined
  });
  if (nachgerechnet !== eintrag.contentHash) {
    return { ok: false, zustand: "PAYLOAD_TAMPERED", eintrag };
  }

  if (!eintrag.payload.contentId || !adresse) {
    return { ok: false, zustand: "NOT_PUBLISHABLE", eintrag };
  }
  if (!/^https:\/\//.test(String(adresse))) {
    return { ok: false, zustand: "ASSET_NOT_REACHABLE", eintrag };
  }

  /* -------------------------------------------------------------------
     DAS BILD MUSS DA SEIN — GEMESSEN, NICHT ANGENOMMEN (§6)

     Bis hierher wurde die Adresse geprueft und nicht das Bild. Eine
     wohlgeformte https-Adresse, unter der nichts liegt, kam durch -
     und beim Owner stand ein leerer Rahmen.

     Die Messung macht der Lauf, der die Schlange uebertraegt; er
     erreicht den Assethost, der Worker fragt ihn nicht selbst. Hier
     wird nur DAS ERGEBNIS zur Bedingung gemacht.

     FEHLT die Messung, ist das UNGEPRUEFT und ausdruecklich kein
     "in Ordnung": eine aeltere Uebertragung kennt das Feld nicht, und
     auch dann hat niemand nachgesehen. Freigegeben wird nur, was
     jemand gesehen hat.

     Die Ablehnung bleibt davon unberuehrt: handleReject faellt nur
     auf STALE_CANDIDATE zurueck. Ein Beitrag mit verschwundenem Bild
     laesst sich also weiterhin ablehnen - nur nicht freigeben. */
  const bild = eintrag.asset;
  if (!bild || typeof bild !== "object" || !bild.zustand) {
    return { ok: false, zustand: "ASSET_REACHABILITY_UNVERIFIED", eintrag };
  }
  /* Gemessen wurde eine ADRESSE. Nennt das Urteil nicht die, die
     veroeffentlicht wuerde, gilt es fuer ein anderes Bild - und die
     Vorschau waere nicht die Sendung. Ein Urteil ohne Adresse gilt
     fuer gar nichts. */
  if (!bild.url || bild.url !== adresse) {
    return { ok: false, zustand: "ASSET_REACHABILITY_UNVERIFIED", eintrag };
  }
  if (bild.zustand !== "ASSET_PUBLICLY_REACHABLE") {
    return {
      ok: false,
      zustand: bild.zustand === "ASSET_REACHABILITY_UNVERIFIED"
        ? "ASSET_REACHABILITY_UNVERIFIED" : "ASSET_NOT_REACHABLE",
      eintrag
    };
  }

  /* -------------------------------------------------------------------
     OHNE ABDRUCK KEINE FREIGABE (§25)

     Bis hierher ist belegt: unter DIESER ADRESSE lag zum Zeitpunkt der
     Messung ein gueltiges Bild. Mehr nicht.

     Was dabei offen blieb, hat am 21.09. einen oeffentlichen Beitrag
     ohne Bild erzeugt: zwischen Messung und Sendung kann die Datei
     hinter der Adresse ausgetauscht oder entfernt werden. Die Adresse
     bleibt dieselbe, das Urteil gilt weiter, und niemand sieht hin.

     Der Byte-Abdruck ist die einzige Groesse, an der sich das
     feststellen laesst. Fehlt er, ist "Vorschau = Sendung" nicht
     pruefbar - und was nicht pruefbar ist, wird nicht freigegeben.
     Ablehnen bleibt moeglich. */
  if (!bild.sha256) {
    return { ok: false, zustand: "ASSET_FINGERPRINT_UNVERIFIED", eintrag };
  }
  /* REEL: Teilabdruck UND Dateigroesse - beides reist mit der Freigabe. */
  if (istReel && !(Number(bild.sizeBytes) > 0)) {
    return { ok: false, zustand: "ASSET_FINGERPRINT_UNVERIFIED", eintrag };
  }

  /* CAROUSEL: jede Slide muss gemessen, erreichbar und mit Abdruck
     vorliegen - fuer genau die Adressen, die gesendet wuerden. */
  const urls = Array.isArray(eintrag.payload.imageUrls) ? eintrag.payload.imageUrls : null;
  if (urls && urls.length > 1) {
    const slides = Array.isArray(bild.slides) ? bild.slides : [];
    for (let i = 0; i < urls.length; i += 1) {
      const s = slides.find((x) => x && x.url === urls[i]);
      if (!s) return { ok: false, zustand: "ASSET_REACHABILITY_UNVERIFIED", eintrag };
      if (s.zustand !== "ASSET_PUBLICLY_REACHABLE") {
        return { ok: false, zustand: "ASSET_NOT_REACHABLE", eintrag };
      }
      if (!s.sha256) return { ok: false, zustand: "ASSET_FINGERPRINT_UNVERIFIED", eintrag };
    }
  }

  /* 3. Das Qualitaetstor. NICHT_ANWENDBAR ist kein Durchfallen - die
     Pruefung misst Text auf der Flaeche, und ein generatives Bild
     traegt laut Brief keinen. NICHT_BESTANDEN ist eines. */
  if (eintrag.guete && eintrag.guete.zustand === "NICHT_BESTANDEN") {
    return { ok: false, zustand: "QUALITY_GATE_FAILED", eintrag };
  }

  return { ok: true, zustand: null, eintrag };
}

/** Der Betriebszustand zu einer Antwort des Veroeffentlichungspfads. */
function zustandAus(antwort) {
  if (!antwort || typeof antwort !== "object") return "META_PUBLISH_FAILED";
  if (antwort.uncertain) return "PUBLISH_UNCERTAIN";
  if (antwort.processing) return "REEL_PROCESSING";
  /* Reel: ein Aufruf laeuft schon oder die Freigabe bei Meta wird gerade abgeglichen. Das ist Hintergrundarbeit,
     kein Fehler - und keine Aussage darueber, dass Instagram etwas abgelehnt haette. */
  if (antwort.error === "claimInFlight" && antwort.claim && /^reel/.test(String(antwort.claim.stage || ""))) {
    return "REEL_PROCESSING";
  }
  /* Der Bildcheck scheitert aus zwei verschiedenen Gruenden, und sie
     sagen dem Owner Verschiedenes: das Bild fehlt, oder das Bild ist
     ein anderes geworden. Beides unter "nicht erreichbar" zu fuehren
     hiesse, den zweiten Fall als Transportproblem auszugeben. */
  if (antwort.stage === "imageCheck") {
    if (antwort.error === "imageFingerprintMismatch" ||
        antwort.error === "imageDimensionsChanged") {
      return "ASSET_CHANGED_SINCE_APPROVAL";
    }
    return "ASSET_NOT_REACHABLE";
  }
  /* REEL: das Video wurde vor dem Senden erneut gemessen. */
  if (antwort.stage === "videoCheck") {
    return (antwort.error === "videoFingerprintMismatch" || antwort.error === "videoSizeChanged")
      ? "ASSET_CHANGED_SINCE_APPROVAL" : "ASSET_NOT_REACHABLE";
  }
  if (antwort.error === "imageNotReachable" || antwort.error === "imageNotAnImage") {
    return "ASSET_NOT_REACHABLE";
  }
  if (antwort.error === "notConnected") return "AUTH_EXPIRED";
  if (antwort.error === "approvalMismatch") return "STALE_CANDIDATE";
  /* Meta meldet ein abgelaufenes Token als Code 190. Das ist ein
     Verbindungsproblem und kein Beitragsproblem. */
  if (antwort.meta && (antwort.meta.code === 190 || antwort.meta.type === "OAuthException")) {
    return "AUTH_EXPIRED";
  }
  return "META_PUBLISH_FAILED";
}

/** Liest das Formular - nie die Adresszeile. */
async function ausFormular(request) {
  const typ = String(request.headers.get("content-type") || "").toLowerCase();
  try {
    if (typ.includes("application/json")) return await request.json();
    const form = await request.formData();
    const out = {};
    for (const [k, v] of form.entries()) out[k] = String(v);
    return out;
  } catch (err) {
    return {};
  }
}

export { BETRIEB, pruefeFreigabe, zustandAus };

/* ------------------------------------------------------------------ */
/* Freigeben                                                           */
/* ------------------------------------------------------------------ */

/**
 * Schritt 1: die Rueckfrage.
 *
 * Sie ist kein Hoeflichkeitsdialog. Zwischen Karte und Rueckfrage wird
 * nachgeprueft, und zwischen Rueckfrage und Senden noch einmal - der
 * Zustand kann sich dazwischen aendern. Und sie zeigt denselben Text
 * und dasselbe Bild noch einmal: wer bestaetigt, soll bestaetigen, was
 * er bestaetigt.
 */
async function handleApprove(candidateId, request, env) {
  const formular = await ausFormular(request);
  const schlange = env.VU_SOCIAL_KV ? await readQueue(env) : null;

  const schon = await readDecision(env, candidateId);
  if (schon) return entscheidungsSeite(schon);

  const befund = await pruefeFreigabe(schlange, candidateId, formular.fingerprint);
  if (!befund.ok) return betriebsSeite(befund.zustand, candidateId);

  const i = befund.eintrag;
  return approvalResponse("Wirklich freigeben?", `
<h1>${i.payload.kind === "STORY" ? "Story wirklich posten?" : "Wirklich veroeffentlichen?"}</h1>
<p class="leise">Danach steht dieser Beitrag oeffentlich auf Instagram. Das laesst
sich von hier aus nicht zurueckholen.</p>

${i.payload.kind === "STORY"
  ? `<div class="karussell" aria-label="Story mit ${(i.payload.imageUrls || [i.payload.imageUrl]).length} Bildern">
${(i.payload.imageUrls || [i.payload.imageUrl]).map((u, n) =>
    `<figure><img src="${escape(u)}" alt="Story-Bild ${n + 1}" width="1080" height="1920"></figure>`).join("\n")}
</div>
<p class="leise">Als Instagram-Story, in dieser Reihenfolge. Stories verschwinden nach 24 Stunden.</p>`
  : `<figure>
  ${i.payload.kind === "REEL"
    ? `<video src="${escape(i.payload.videoUrl)}" controls preload="metadata" playsinline width="360"></video>`
    : `<img src="${escape(i.payload.imageUrl)}" alt="" width="1080" height="1350">`}
</figure>`}
<p class="caption">${escape(i.payload.caption === null || i.payload.caption === undefined
  ? "" : i.payload.caption)}</p>

<form method="POST" action="/approval/${escape(candidateId)}/publish">
  <input type="hidden" name="fingerprint" value="${escape(i.contentHash)}">
  <button type="submit">Ja, veroeffentlichen</button>
</form>
<p><a class="zurueck" href="/approval/${escape(candidateId)}">Nein, zurueck</a></p>`);
}

/**
 * Schritt 2: senden.
 *
 * Die Entscheidung wird VOR dem Senden eingetragen, nicht danach. Ein
 * Absturz zwischen Knopf und Graph-Aufruf hinterlaesst sonst eine
 * Veroeffentlichung, von der niemand weiss, dass sie gewollt war - und
 * der zweite Druck faende nichts vor und sendete erneut.
 *
 * Die Reihenfolge kostet den umgekehrten Fall: eine eingetragene
 * Entscheidung ohne Veroeffentlichung. Der ist sichtbar und
 * reparierbar; der andere waere ein zweiter oeffentlicher Beitrag.
 */
async function handlePublishDecision(candidateId, request, env, options) {
  const formular = await ausFormular(request);
  const r = await freigebenUndSenden(candidateId, formular.fingerprint, env,
    { publish: options.publish, decidedBy: "owner" });
  return r.entscheidung ? entscheidungsSeite(r.entscheidung) : betriebsSeite(r.zustand, candidateId);
}

/**
 * Der Kern von "Freigeben": Entscheidung eintragen, dann ueber den EINEN
 * Veroeffentlichungspfad senden. Zwei Eingaenge rufen ihn: der Knopf im Approval
 * Center (Sitzungscookie) und /social/story/approve (Admin-Schluessel; der Owner
 * hat im Claude-Chat freigegeben). Beide muessen den Abdruck nennen, den der
 * Owner gesehen hat - sonst STALE_CANDIDATE und nichts wird gesendet.
 *
 * Rueckgabe: { entscheidung } wenn eine Entscheidung steht (neu oder schon da),
 * sonst { zustand } mit einem Betriebszustand.
 */
export async function freigebenUndSenden(candidateId, fingerprint, env, options = {}) {
  const decidedBy = options.decidedBy || "owner";
  const schlange = env.VU_SOCIAL_KV ? await readQueue(env) : null;

  const schon = await readDecision(env, candidateId);
  /* REEL IN VERARBEITUNG: die Freigabe steht, nur der Versand wartet auf Instagram. Genau
     dann - und nur dann - setzt ein weiterer Druck fort. Der Worker verlangt dafuer
     denselben Abdruck und denselben Container; ein zweites Reel kann daraus nicht entstehen. */
  const fortsetzen = reelOffen(schon) && fingerprint && fingerprint === schon.contentHash;
  if (schon && !fortsetzen) {
    /* §9: der zweite Druck erzeugt keinen zweiten Beitrag. Er zeigt,
       was beim ersten herauskam. */
    return { entscheidung: schon, schonEntschieden: true };
  }

  const befund = await pruefeFreigabe(schlange, candidateId, fingerprint);
  if (!befund.ok) return { zustand: befund.zustand };
  if (options.nurArt && befund.eintrag.payload.kind !== options.nurArt) {
    return { zustand: "NOT_PUBLISHABLE" };
  }

  /* Ohne Veroeffentlichungspfad wird nicht veroeffentlicht - und
     ausdruecklich nichts Eigenes gebaut. */
  if (typeof options.publish !== "function") {
    return { zustand: "NOT_PUBLISHABLE" };
  }

  const i = befund.eintrag;
  const jetzt = new Date().toISOString();

  if (!fortsetzen) {
    const eingetragen = await recordDecision(env, {
      candidateId,
      contentHash: i.contentHash,
      decision: "APPROVED",
      decidedAt: jetzt,
      decidedBy
    });
    if (!eingetragen.ok && eingetragen.reason === "alreadyDecided") {
      return { entscheidung: eingetragen.decision, schonEntschieden: true };
    }
    if (!eingetragen.ok) return { zustand: "NOT_PUBLISHABLE" };
  }

  /* ---------------------------------------------------------------
     DER BESTEHENDE WEG

     Dieselbe Funktion, die /social/meta/publish aufruft. Die Freigabe
     nennt den Abdruck; dort wird er ein drittes Mal nachgerechnet -
     aus dem, was TATSAECHLICH gesendet wird. Das ist die Pruefung,
     die zaehlt.
     --------------------------------------------------------------- */
  const istReel = i.payload.kind === "REEL";
  const antwort = await options.publish({
    contentId: i.payload.contentId,
    imageUrl: istReel ? undefined : i.payload.imageUrl,
    /* REEL: Video, Teilabdruck und Groesse. publishCore leitet auf publishReelCore. */
    mediaType: istReel ? "REELS" : (i.payload.kind === "STORY" ? "STORIES" : undefined),
    videoUrl: istReel ? i.payload.videoUrl : undefined,
    shareToFeed: istReel ? i.payload.shareToFeed !== false : undefined,
    assetVideo: istReel ? { sha256: i.asset && i.asset.sha256, sizeBytes: i.asset && i.asset.sizeBytes } : undefined,
    /* Carousel: alle Slides, im Abdruck enthalten; Einzelbild: fehlt. */
    imageUrls: Array.isArray(i.payload.imageUrls) && i.payload.imageUrls.length > 1
      ? i.payload.imageUrls : undefined,
    assetSlides: i.asset && Array.isArray(i.asset.slides) ? i.asset.slides : undefined,
    caption: i.payload.caption,
    /* Der Abdruck dessen, was der Owner gesehen hat. Der
       Veroeffentlichungspfad holt das Bild gleich selbst und haelt es
       dagegen - unmittelbar bevor Meta es abholt. Das ist der einzige
       Zeitpunkt, an dem "Vorschau = Sendung" noch etwas heisst. */
    assetSha256: i.asset && i.asset.sha256 ? i.asset.sha256 : null,
    assetDimensions: (i.asset && i.asset.dimensions) || null,
    approval: {
      candidateId,
      approvedBy: decidedBy,
      approvedAt: jetzt,
      contentHash: i.contentHash
    }
  }, env);

  let ergebnis = null;
  try { ergebnis = await antwort.json(); } catch (err) { ergebnis = null; }

  if (ergebnis && ergebnis.published) {
    const fertig = await settleDecision(env, candidateId, {
      published: true,
      mediaId: ergebnis.mediaId || null,
      permalink: ergebnis.permalink || null,
      publishedAt: ergebnis.timestamp || new Date().toISOString(),
      lastError: null
    });
    return { entscheidung: fertig || {
      candidateId, decision: "APPROVED", published: true,
      mediaId: ergebnis.mediaId, permalink: ergebnis.permalink
    } };
  }

  const zustand = zustandAus(ergebnis);
  await settleDecision(env, candidateId, { published: false, lastError: zustand });
  if (zustand === "REEL_PROCESSING") {
    return { entscheidung: { candidateId, decision: "APPROVED", published: false,
      lastError: zustand, contentHash: i.contentHash } };
  }
  return { zustand };
}

/* ------------------------------------------------------------------ */
/* Ablehnen                                                            */
/* ------------------------------------------------------------------ */

/**
 * Eine Ablehnung braucht einen Grund - und der Grund ist KEINE
 * Leistungsaussage.
 *
 * Der Beitrag wurde nie veroeffentlicht. Er hat keine Reichweite, keine
 * Interaktionsrate, keine Zielerreichung - nicht eine schlechte,
 * sondern gar keine. Der Grund sagt etwas ueber die AUSWAHL des
 * Systems, und genau so wird er weitergereicht.
 */
async function handleReject(candidateId, request, env) {
  const formular = await ausFormular(request);
  const schlange = env.VU_SOCIAL_KV ? await readQueue(env) : null;

  const schon = await readDecision(env, candidateId);
  if (schon) return entscheidungsSeite(schon);

  const grund = String(formular.reason || "").trim();
  if (!grund) {
    /* Ohne Grund keine Ablehnung. Eine Ablehnung ohne Grund lernt
       nichts - und ein Knopf, der nichts lernt, ist ein Knopf, der
       Arbeit vernichtet. */
    return approvalResponse("Grund fehlt", `
<h1>Was soll besser werden?</h1>
<p class="leise">Ohne diesen Satz ist die Ablehnung nur ein Nein. Mit ihm ist sie
eine Rueckmeldung, aus der die naechste Auswahl besser wird.</p>
<form method="POST" action="/approval/${escape(candidateId)}/reject">
  <input type="hidden" name="fingerprint" value="${escape(formular.fingerprint || "")}">
  <label for="grund">Was soll besser werden?</label>
  <textarea id="grund" name="reason" rows="3" required></textarea>
  <button class="leer" type="submit">Ablehnen</button>
</form>
<p><a class="zurueck" href="/approval/${escape(candidateId)}">Zurueck zum Beitrag</a></p>`,
      400);
  }

  const befund = await pruefeFreigabe(schlange, candidateId, formular.fingerprint);
  /* Eine Ablehnung ist gegenueber den meisten Befunden gutmuetig: sie
     veroeffentlicht nichts. Aber ein VERALTETER Abdruck ist auch hier
     ein Problem - der Owner lehnte sonst eine Fassung ab, die er nicht
     gesehen hat, und die Rueckmeldung ginge an den falschen Text. */
  if (!befund.ok && befund.zustand === "STALE_CANDIDATE") {
    return betriebsSeite("STALE_CANDIDATE", candidateId);
  }

  const eingetragen = await recordDecision(env, {
    candidateId,
    contentHash: befund.eintrag ? befund.eintrag.contentHash : (formular.fingerprint || null),
    decision: "REJECTED",
    reason: grund,
    decidedBy: "owner"
  });
  if (!eingetragen.ok && eingetragen.decision) return entscheidungsSeite(eingetragen.decision);
  if (!eingetragen.ok) return betriebsSeite("NOT_PUBLISHABLE", candidateId);

  return entscheidungsSeite(eingetragen.decision);
}

/* ------------------------------------------------------------------ */

function escape(value) {
  return String(value === undefined || value === null ? "" : value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/**
 * Ein freigegebenes Reel, dessen Versand noch nicht abgeschlossen ist und sich fortsetzen laesst.
 *
 * `lastError` ist dann entweder REEL_PROCESSING (die Anfrage ist sauber mit "Meta verarbeitet noch" zu
 * Ende gegangen) oder LEER: die Anfrage ist abgebrochen, bevor sie ein Ergebnis eintragen konnte
 * (Telefon getrennt, Seite verlassen). In beiden Faellen steht der Container bei Meta im Anspruch, und
 * ein weiterer Druck setzt dort fort. Ein anderer Fehlerzustand (z. B. Allowlist, Verbindung) gehoert
 * nicht dazu.
 */
function reelOffen(d) {
  return Boolean(d) && d.decision === "APPROVED" && !d.published && /^cand_reel_/.test(String(d.candidateId || "")) &&
    Boolean(d.contentHash) && (!d.lastError || d.lastError === "REEL_PROCESSING");
}

/** Die Ergebnisseite einer Entscheidung. */
function entscheidungsSeite(d) {
  if (d.decision === "REJECTED") {
    return approvalResponse("Abgelehnt", `
<h1>Abgelehnt.</h1>
<p class="leise">Dieser Beitrag geht nicht hinaus. Dein Grund ist festgehalten
und wird in die naechste Auswahl eingerechnet.</p>
<blockquote class="grund">${escape(d.reason)}</blockquote>
<p class="leise">Das ist eine Rueckmeldung zur AUSWAHL, nicht zur WIRKUNG.
Dieser Beitrag wurde nie veroeffentlicht und hat deshalb keine Reichweite —
weder eine schlechte noch eine gute.</p>
<p><a class="zurueck" href="/approval">Zurueck zur Uebersicht</a></p>`);
  }

  if (d.published) {
    /* §11: was daraus geworden ist, mit Beleg. */
    const link = d.permalink
      ? `<p><a class="weiter" href="${escape(d.permalink)}" target="_blank"
             rel="noopener noreferrer">Auf Instagram ansehen</a></p>`
      : `<p class="leise">Ein Permalink liegt nicht vor. Der Beitrag existiert
         trotzdem — die Medien-ID ist der Beleg.</p>`;
    return approvalResponse("Veroeffentlicht", `
<h1>Veroeffentlicht.</h1>
<dl>
  <dt>Zeitpunkt</dt><dd>${escape(d.publishedAt || "—")}</dd>
  <dt>Medien-ID</dt><dd>${escape(d.mediaId || "—")}</dd>
</dl>
${link}
<p><a class="zurueck" href="/approval">Zurueck zur Uebersicht</a></p>`);
  }

  /* Freigegeben, aber nicht hinausgegangen. Die Entscheidung steht;
     der Versand nicht. Die beiden zu vermengen hiesse, dem Owner eine
     Veroeffentlichung zu melden, die es nicht gibt. */
  if (reelOffen(d)) {
    const b = BETRIEB.REEL_PROCESSING;
    return approvalResponse("Reel wird verarbeitet", `
<h1>${escape(b.titel)}</h1>
<p class="leise">${escape(b.text)}</p>
<form method="POST" action="/approval/${escape(d.candidateId)}/publish">
  <input type="hidden" name="fingerprint" value="${escape(d.contentHash)}">
  <button type="submit">Verarbeitung pruefen</button>
</form>
<p><a class="zurueck" href="/approval">Zurueck zur Uebersicht</a></p>`, 202);
  }
  const b = BETRIEB[d.lastError] || BETRIEB.META_PUBLISH_FAILED;
  return approvalResponse("Freigegeben, nicht gesendet", `
<h1>${escape(b.titel)}</h1>
<p class="leise">Deine Freigabe steht und bleibt stehen. Nur der Versand ist
nicht gelungen.</p>
<p class="leise">${escape(b.text)}</p>
<p><a class="zurueck" href="/approval">Zurueck zur Uebersicht</a></p>`, 502);
}

/** Ein Betriebszustand als Seite. Kein Stacktrace, keine Fehlernummer. */
function betriebsSeite(zustand, candidateId) {
  const b = BETRIEB[zustand] || BETRIEB.META_PUBLISH_FAILED;
  const status = zustand === "STALE_CANDIDATE" || zustand === "PAYLOAD_TAMPERED"
    || zustand === "QUALITY_GATE_FAILED" ? 409 : (zustand === "REEL_PROCESSING" ? 202 : 502);
  return approvalResponse("Nicht gesendet", `
<h1>${escape(b.titel)}</h1>
<p class="leise">${escape(b.text)}</p>
<p><a class="zurueck" href="/approval">Zurueck zur Uebersicht</a></p>`, status);
}

/* =========================================================================
   JETZT PRUEFEN — DERSELBE ORCHESTRATOR, EINE UHR (§2–§5, §27–§31, §38)

   -------------------------------------------------------------------------
   WAS DIESER KNOPF IST UND WAS ER NICHT IST
   -------------------------------------------------------------------------

   ER IST: "Starte dieselbe autonome Maschine jetzt." Derselbe Workflow,
   denselben Weg, dieselben Tore. Keine zweite Pipeline, kein
   Sonderpfad, keine gelockerte Pruefung.

   ER IST NICHT: "Erstelle zwingend Content." Der Owner darf die UHR
   ueberspringen - nicht die Evidenz-, Qualitaets-, Portfolio-,
   Safety- oder Publishing-Tore. Was der Lauf findet, entscheidet der
   Lauf.

   ER SETZT NICHTS ZURUECK (§38). Keine Tageszaehler, keine
   Abstandszeitpunkte, kein Portfolio-Zustand. Dieser Handler schreibt
   genau EINEN Eintrag - wann zuletzt gedrueckt wurde - und sonst
   nichts.

   -------------------------------------------------------------------------
   DREI SCHUTZLINIEN GEGEN DEN DOPPELTEN LAUF (§5)
   -------------------------------------------------------------------------

     hier           Ein zweiter Druck innerhalb der Sperrfrist loest
                    gar nichts aus.
     Concurrency    Die Workflow-Gruppe laesst zwei Laeufe nicht
                    gleichzeitig arbeiten.
     Lease          Und der zweite Lauf, der danach startet, findet im
                    Repository, dass gerade ein produktiver Zyklus lief.

   Eine allein genuegt nicht: die erste kennt den Scheduler nicht, die
   zweite verhindert nur Gleichzeitigkeit, die dritte greift erst im
   Lauf.

   -------------------------------------------------------------------------
   DAS GEHEIMNIS
   -------------------------------------------------------------------------

   Der Dispatch braucht ein GitHub-Token. Es steht als Worker-Secret
   neben VU_SOCIAL_ADMIN_KEY - dieselbe Architektur, kein neuer
   Identitaetsanbieter. Es erscheint NIRGENDWO: nicht im HTML, nicht im
   Client-JavaScript (es gibt keins), nicht in einer URL, nicht in
   einem Query-Parameter, nicht in einem Log und nicht in dieser
   Antwort. Fehlt es, faellt dieser Weg geschlossen aus und sagt
   genau, welcher Name fehlt - nicht, welchen Wert er haette.
   ========================================================================= */

/* Wie lange nach einem erfolgreichen Anstoss kein zweiter ausgeloest
   wird. Sie deckt den doppelten Druck ab, nicht mehr: ein Lauf
   braucht Minuten, und wer nach fuenf Minuten erneut drueckt, meint
   es. */
export const MANUAL_RUN_SPERRE_SEKUNDEN = 300;

/* Die Angaben, die kein Geheimnis sind: welches Repository, welcher
   Workflow, welcher Zweig. Sie stehen als Variablen, damit ein
   anderer Zweig getestet werden kann, ohne Code zu aendern. */
const WORKFLOW_DATEI = "social-orchestrator.yml";

export async function handleManualRun(request, env, options = {}) {
  const jetzt = options.now ? new Date(options.now) : new Date();
  const nowIso = jetzt.toISOString();

  /* -------------------------------------------------------------------
     WELCHER DER DREI KNOEPFE (§28, §29, §30)

     Ohne Angabe bleibt es bei JETZT PRUEFEN - dem Knopf, den es
     vorher gab. Eine fehlende Angabe darf nicht zum Auftrag werden:
     Unbekanntes wird hier nicht zur weitreichenderen Handlung.

     Was ein Auftrag darf, entscheidet manual-mode.js. Der Worker
     nimmt die Eingabe entgegen und reicht das Urteil weiter; er faellt
     es nicht selbst, sonst gaebe es die Regel zweimal.
     ------------------------------------------------------------------- */
  let modus = "JETZT_PRUEFEN";
  let thema = "";
  try {
    const form = await request.formData();
    const m = form.get("modus");
    if (m !== null && String(m).trim()) modus = String(m).trim();
    const t = form.get("thema");
    if (t !== null) thema = String(t).trim().slice(0, MANUAL_THEMA_MAX);
  } catch {
    /* Kein Formular - dann bleibt es beim Vorgabemodus. */
  }

  if (!MANUAL_MODI.includes(modus)) {
    return laufNichtMoeglichSeite({
      grund: "UNBEKANNTER_MODUS",
      satz: "'" + modus + "' ist keiner der drei Knoepfe."
    });
  }
  if (modus === "MANUAL_TOPIC" && !thema) {
    return laufNichtMoeglichSeite({
      grund: "THEMA_FEHLT",
      satz: "POST ZU THEMA ohne Thema ist der andere Knopf mit einem leeren " +
        "Feld. Entweder steht ein Thema da, oder es ist JETZT POST ERSTELLEN."
    });
  }

  const token = env.VU_GITHUB_DISPATCH_TOKEN || null;
  const repo = env.VU_GITHUB_REPO || null;
  const zweig = env.VU_GITHUB_REF || "main";

  /* ------------------------------------------------------ Fail closed */
  const fehlend = [];
  if (!token) fehlend.push("VU_GITHUB_DISPATCH_TOKEN");
  if (!repo) fehlend.push("VU_GITHUB_REPO");
  if (fehlend.length) {
    return laufNichtMoeglichSeite({
      grund: "NICHT_EINGERICHTET",
      fehlend,
      satz: "Der Lauf laesst sich von hier aus noch nicht anstossen."
    });
  }

  /* --------------------------------------------- Der doppelte Druck */
  const zuletzt = await readManualRun(env);
  if (zuletzt && zuletzt.ok && zuletzt.requestedAt) {
    const her = (jetzt.getTime() - Date.parse(zuletzt.requestedAt)) / 1000;

    /* -----------------------------------------------------------------
       EIN NICHT LESBARER ZEITPUNKT IST KEIN VERGANGENER

       Die erste Fassung las `Number.isFinite(her) && her >= 0 && ...`.
       Beide Zusaetze liessen den Schutz genau dann VERSCHWINDEN, wenn
       man ihm am wenigsten trauen kann: bei einem unlesbaren Datum und
       bei einem Datum aus der Zukunft (eine zurueckgestellte Uhr) fiel
       die Sperre ersatzlos weg, und der naechste Druck loeste einen
       zweiten Lauf aus.

       Ein Schutz gegen den doppelten Druck darf nicht daran scheitern,
       dass der letzte Druck schlecht notiert ist. Er sperrt deshalb
       auch dann - und schreibt den Zeitpunkt mit der eigenen Uhr neu,
       damit sich die Lage nach der Sperrfrist von selbst aufloest und
       der Knopf nicht fuer immer tot ist.
       ----------------------------------------------------------------- */
    const unlesbar = !Number.isFinite(her);
    const ausDerZukunft = Number.isFinite(her) && her < 0;

    if (unlesbar || ausDerZukunft) {
      await recordManualRun(env, {
        requestedAt: nowIso, ok: true, status: zuletzt.status ?? null,
        hinweis: "Zeitpunkt des letzten Anstosses war " +
          (unlesbar ? "nicht lesbar" : "in der Zukunft") + "; mit der eigenen Uhr neu gesetzt"
      });
      return laufNichtMoeglichSeite({
        grund: "SCHON_ANGESTOSSEN",
        wartenSekunden: MANUAL_RUN_SPERRE_SEKUNDEN,
        satz: "Der Lauf wurde gerade schon angestossen."
      });
    }

    if (her < MANUAL_RUN_SPERRE_SEKUNDEN) {
      return laufNichtMoeglichSeite({
        grund: "SCHON_ANGESTOSSEN",
        wartenSekunden: Math.ceil(MANUAL_RUN_SPERRE_SEKUNDEN - her),
        satz: "Der Lauf wurde gerade schon angestossen."
      });
    }
  }

  /* ------------------------------------------------------ Der Anstoss */
  let status = null;
  let ok = false;
  try {
    const antwort = await fetch(
      "https://api.github.com/repos/" + repo + "/actions/workflows/" +
      WORKFLOW_DATEI + "/dispatches",
      {
        method: "POST",
        headers: {
          /* Das Token steht im HEADER und nie in der Adresse: eine URL
             landet in Logs, Proxys und der History. */
          "authorization": "Bearer " + token,
          "accept": "application/vnd.github+json",
          "content-type": "application/json",
          "user-agent": "vision-universe-social-worker"
        },
        /* Der Modus reist als Workflow-Eingabe mit. Kein zweiter
           Workflow und keine zweite Deployment-Architektur (§58):
           derselbe Lauf, ein anderer Auftrag.

           `nur_entscheiden` reist bewusst NICHT mit: alle drei Knoepfe
           sollen denselben vollen Lauf ausloesen, den auch der
           Zeitplan ausloest (der `schedule`-Event hat keinen
           `inputs`-Kontext und laeuft deshalb immer voll durch). Die
           Workflow-Datei traegt fuer diese Eingabe `default: false` -
           das ist jetzt fuer alle drei Knoepfe der einzige Wert.
           "Jetzt pruefen" ueberspringt damit nur noch die UHR
           (Tagesobergrenze/Mindestabstand bleiben fuer ihn unveraendert
           in Kraft, das entscheidet weiterhin manual-mode.js ueber den
           Modus), nicht mehr die Arbeit selbst (Owner-Entscheidungen
           abholen, Warteschlange an das Approval Center schreiben). */
        body: JSON.stringify({ ref: zweig, inputs: {
          modus: modus,
          thema: thema
        } })
      });
    status = antwort.status;
    ok = antwort.status === 204;
  } catch (err) {
    /* Die Fehlermeldung von aussen wird NICHT durchgereicht: sie kann
       Adressen und Header enthalten. Was der Owner braucht, ist, dass
       es nicht geklappt hat. */
    status = null;
    ok = false;
  }

  await recordManualRun(env, {
    requestedAt: nowIso, ok, status, modus: modus,
    /* Das Thema wird NICHT mitgeschrieben: es ist fremder Text, und der
       Vermerk ueber den letzten Anstoss ist kein Ort fuer fremden Text. */
    hinweis: ok ? "workflow_dispatch angenommen (" + modus + ")"
      : "Dispatch nicht angenommen"
  });

  if (!ok) {
    return laufNichtMoeglichSeite({
      grund: "DISPATCH_FEHLGESCHLAGEN",
      status,
      satz: "Der Lauf liess sich nicht anstossen."
    });
  }

  return laufAngestossenSeite({ angestossenAt: nowIso });
}
