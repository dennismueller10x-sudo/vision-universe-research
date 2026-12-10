/* =========================================================================
   VISION UNIVERSE — vu-intraday-waker

   EIN WECKER. MEHR NICHT.

   Am 21.09.2026 legte GitHub ueber eine Stunde lang kein einziges
   Zeitplan-Ereignis fuer den Intraday-Takt an. Kein Fehler, keine
   Meldung - die Ereignisse entstanden schlicht nicht. Ein System, dessen
   Herzschlag von derselben Plattform kommt wie seine Arbeit, hat keinen
   unabhaengigen Puls.

   Dieser Worker ist dieser Puls. Er laeuft auf Cloudflare, also
   ausserhalb von GitHub Actions, und tut genau eine Sache: er ruft den
   bestehenden Taktgeber-Workflow auf.

   WAS ER AUSDRUECKLICH NICHT TUT (Auftrag §8)

     - Er holt keine Kurse. Kein Tiingo-Aufruf, kein Anbieterschluessel.
     - Er baut keine 527 Anfragen in einem Worker nach.
     - Er speichert nichts und kennt keine Daten.
     - Er ist keine zweite Pipeline und keine zweite Source of Truth.

   Die Datenverarbeitung bleibt vollstaendig in der bestehenden
   GitHub-Pipeline. Dieser Worker weiss nur, wie spaet es ist.

   WIE ER SICH AUSWEIST (Eigentuemerentscheidung 21.09.2026)

   Ueber eine GitHub App, nicht ueber ein persoenliches Token. Die App
   ist auf genau dieses Repository installiert und hat genau eine
   Berechtigung: Actions read and write. Der private Schluessel liegt als
   Cloudflare-Secret und verlaesst den Worker nie; aus ihm entsteht bei
   jedem Takt ein JWT, daraus ein Installationstoken mit einer Stunde
   Lebensdauer. Die Installation ID wird ueber die API ermittelt, nicht
   von Hand eingetragen. Details und die Formatfrage: github-app.mjs.

   WARUM EIN EIGENER WORKER UND NICHT vu-live

   vu-live traegt den Realtime-Strom und ein Durable Object. Der Auftrag
   sagt: an dieser Laufzeit nichts aendern. Ein Wecker, der im selben
   Skript sitzt, koennte sie im Fehlerfall mitreissen. Getrennt kann er
   das nicht - und er braucht weder Durable Object noch WebSocket.

   ZERO COST

   Cloudflare Workers Free: 100.000 Anfragen am Tag. Dieser Wecker
   braucht bei einem Takt von fuenf Minuten waehrend einer
   Sechseinhalb-Stunden-Sitzung 78 - also 0,078 % des Kontingents. Kein
   Durable Object, kein KV, kein R2, kein D1.

   WAS FEHLT

   Der private Schluessel als Worker-Secret (GITHUB_APP_PRIVATE_KEY).
   Ohne ihn kann der Wecker nichts ausloesen und sagt das auch - er
   faellt nicht auf einen stillen Leerlauf zurueck. Ihn zu hinterlegen
   ist der einzige Schritt, den nur der Eigentuemer tun kann.
   ========================================================================= */

import { holeZugang } from "./github-app.mjs";
import { cronTrifft, leseRegister, takte, faellig } from "./zeitplan.mjs";

/* Der Intraday-Takt behaelt sein bisheriges Fenster. Der Worker selbst
   tickt seit Plan Neustart §3 jede Minute (ein Zeitgeber fuer alle
   Zeitplaene, zeitplan.mjs); Taktgeber, Auslieferung und Im Blick laufen
   nur zu den Minuten, zu denen sie schon immer liefen. */
export const INTRADAY_CRON = "*/5 13-21 * * 1-5";

const WORKFLOW = "intraday-pacemaker.yml";
const PAGES = "pages-release.yml";
const IMBLICK = "discover-im-blick-live.yml";

/* IM BLICK: ein zweiter, unabhaengiger Ausloeser (12.10.2026)
   ---------------------------------------------------------
   Der GitHub-Zeitplan dieses Workflows legte am 12.10.2026 bis zum
   Nachmittag keinen einzigen Lauf an; repo-weit entstanden in 39 Stunden
   30 von 110 faelligen Zeitplan-Laeufen, die angelegten mit Stunden
   Verspaetung. Dieser Wecker steht ausserhalb von GitHub und stoesst den
   Workflow alle 30 Minuten waehrend des breiten Sitzungsfensters an
   (Minute 5 und 35, 15-21 Uhr UTC, Mo-Fr: Sommer- und Winterzeit).

   Er entscheidet NICHT, ob etwas faellig ist. Das tut der Lauf selbst
   (discover/engines/refresh-plan.js): ist der faellige Slot schon
   veroeffentlicht, endet er in Sekunden ohne Aenderung. Der Wecker
   braucht deshalb keinen Kalender und kann ihn nicht falsch haben - er
   sorgt nur dafuer, dass ein verspaeteter oder ausgefallener Termin
   spaetestens 30 Minuten spaeter nachgeholt wird. */
const IMBLICK_MINUTEN = [5, 35];
const IMBLICK_STUNDEN = [15, 16, 17, 18, 19, 20, 21];

function imBlickTick(scheduledTime) {
  if (scheduledTime === undefined || scheduledTime === null) return false;
  const d = new Date(scheduledTime);
  if (Number.isNaN(d.getTime())) return false;
  const tag = d.getUTCDay();
  return tag >= 1 && tag <= 5 &&
         IMBLICK_STUNDEN.includes(d.getUTCHours()) && IMBLICK_MINUTEN.includes(d.getUTCMinutes());
}

function notiere(ereignis, felder) {
  /* Nur Anzahlen, Gruende und Zustaende - nie ein Schluessel, nie ein
     Token, nie eine URL mit Zugangsdaten. Was hier steht, landet im
     Cloudflare-Protokoll, und das ist lesbar. */
  console.log(JSON.stringify(Object.assign({ ereignis }, felder || {})));
}

/**
 * Laeuft schon ein Block? Dann wird nicht geweckt.
 *
 * Nicht aus Sparsamkeit: ein zweiter Lauf wuerde von der
 * Concurrency-Gruppe ohnehin in die Warteschlange gestellt. Aber eine
 * Warteschlange, in die alle fuenf Minuten etwas faellt, ist ein
 * Trigger-Sturm mit Wartezimmer. Der Auftrag verlangt Deduplication
 * (§17), und die gehoert an die Stelle, die das Wecken ausloest.
 */
const GEIST_MS = 6 * 3600 * 1000;
function geist(lauf) {
  const t = Date.parse(lauf.created_at || "");
  return lauf.status === "queued" && Number.isFinite(t) && Date.now() - t > GEIST_MS;
}

async function laeuftSchon(env, kopf, workflow, zustaende, ohnePullRequest) {
  const wf = workflow || WORKFLOW;
  for (const zustand of (zustaende || ["in_progress"])) {
    /* Pages-Auslieferung: Ein Lauf auf einem PR-Zweig (event pull_request) hat seine eigene Concurrency-Gruppe
       (pages-production-pr-N) und haelt die Auslieferung NICHT auf. 20.11.2026: ein PR-Lauf (16:39-16:51 UTC) liess zwei Takte
       ausfallen, der Stand lag 20 Minuten hinter dem Repository (Waechter FAIL 17:00). Darum werden dort nur Laeufe gezaehlt,
       die nicht von einem PR kommen; dazu braucht es die Liste statt nur total_count. */
    const url = "https://api.github.com/repos/" + env.GITHUB_REPO +
                "/actions/workflows/" + wf + "/runs?status=" + zustand + "&per_page=" + (ohnePullRequest ? 50 : 1);
    const r = await fetch(url, { headers: kopf });
    if (!r.ok) return { bekannt: false, grund: "http" + r.status };
    const d = await r.json();
    if (ohnePullRequest && Array.isArray(d.workflow_runs)) {
      /* Geister-Lauf (10.12.2026, Befund Waechter 09.12. 19:15-21:15 UTC): Lauf 47900089937 steht seit 07.12. 19:20 UTC auf queued, bekam
         nie einen Job und laesst sich nicht abbrechen. Er zaehlte hier als "wartet schon", der Wecker stiess seitdem keine Auslieferung
         mehr an (04.12.: 46 Anstoesse im Fenster, 08.12.: 1, 09.12.: 3); pages-release lief nur noch mit Im Blick alle 30 min.
         Ein echter Lauf startet nach Minuten: wer seit mehr als 6 h nur queued ist, haelt keinen Steckplatz (wie scripts/ci/pages-frei.sh). */
      if (d.workflow_runs.some((l) => l && l.event !== "pull_request" && !geist(l))) return { bekannt: true, laeuft: true, zustand };
      /* Die Liste war voll und enthielt nur PR-Laeufe: es koennte dahinter einer stehen, dann lieber nicht anstossen. */
      if (d.workflow_runs.length >= 50) return { bekannt: true, laeuft: true, zustand };
      continue;
    }
    if ((d.total_count || 0) > 0) return { bekannt: true, laeuft: true, zustand };
  }
  return { bekannt: true, laeuft: false };
}

/**
 * Einen Workflow anstossen.
 *
 * workflow_dispatch, nicht repository_dispatch - siehe die Begruendung
 * in wecke(). Der Ref muss mitkommen; ohne ihn antwortet GitHub mit 422.
 */
async function stosseAn(env, kopf, workflow, inputs) {
  const koerper = { ref: env.GITHUB_BRANCH || "main" };
  if (inputs) koerper.inputs = inputs;
  return fetch(
    "https://api.github.com/repos/" + env.GITHUB_REPO +
      "/actions/workflows/" + workflow + "/dispatches",
    {
      method: "POST",
      headers: Object.assign({ "content-type": "application/json" }, kopf),
      body: JSON.stringify(koerper)
    }
  );
}

/**
 * "Im Blick" anstossen - nur zu den Takten, nur wenn nicht schon einer
 * laeuft oder wartet (sonst entstuende eine Warteschlange aus Laeufen, die
 * alle dasselbe pruefen). Unbekannte Lage heisst anstossen: ein
 * ueberfluessiger Lauf endet in Sekunden, ein ausgefallener kostet zwei
 * Stunden Stand.
 */
async function sorgeFuerImBlick(env, kopf, scheduledTime) {
  if (!imBlickTick(scheduledTime)) return { ok: true, grund: "nichtFaellig" };
  /* Auch wartende Laeufe zaehlen: einer, der auf die Concurrency-Gruppe wartet,
     steht je nach Lage als queued, waiting oder pending in der Liste. */
  const lage = await laeuftSchon(env, kopf, IMBLICK, ["in_progress", "queued", "waiting", "pending"]);
  if (!lage.bekannt) {
    notiere("imBlickLageUnbekannt", { grund: lage.grund });
  } else if (lage.laeuft) {
    notiere("imBlickLaeuft", { zustand: lage.zustand });
    return { ok: true, grund: "imBlickLaeuft" };
  }
  const r = await stosseAn(env, kopf, IMBLICK, { source: "cloudflare-waker" });
  if (!r.ok) {
    notiere("imBlickFehlgeschlagen", { status: r.status });
    return { ok: false, grund: "http" + r.status };
  }
  notiere("imBlickAngestossen", {});
  return { ok: true, grund: "imBlickAngestossen" };
}

/**
 * Sorgt dafuer, dass der frische Stand auch im Browser ankommt.
 *
 * WARUM DAS HIERHER GEHOERT UND NICHT IN DEN TAKTGEBER
 *
 * Der Taktgeber schreibt alle fuenf Minuten einen frischen Stand nach
 * main - und niemand liefert ihn aus. Zwei GitHub-Regeln zusammen:
 * ein Push mit GITHUB_TOKEN erzeugt keinen Workflow-Lauf (Schutz gegen
 * Rekursion), und workflow_run feuert erst bei COMPLETED. Ein Block,
 * der den Takt fuenf Stunden haelt, ist fuenf Stunden lang nicht
 * completed. Gemessen am 21.09.2026: die Seite lag zehn Minuten hinter
 * dem Repository, zeitweise fuenfunddreissig.
 *
 * Die bisherige Bruecke war ein Zeitplan - also genau der Mechanismus,
 * dessen Ausfall den Vorfall ausgeloest hat. Sie hat waehrend des
 * Nachweises am 21.09. kein einziges Mal gefeuert (event: schedule,
 * total_count: 0).
 *
 * Der Wecker steht ausserhalb von GitHub und hat mit Actions: write
 * bereits alles, was dafuer noetig ist. Keine neue Berechtigung, kein
 * neuer Dienst, keine zweite Pipeline: derselbe Puls stoesst denselben
 * bestehenden Pages-Workflow an.
 *
 * KEIN STAU
 *
 * Laeuft oder wartet schon ein Pages-Lauf, wird nichts angestossen.
 * Die Gruppe pages-production laesst ohnehin nur einen zugleich zu;
 * ohne diese Pruefung entstuende eine Warteschlange, die den Stand
 * aelter macht statt frischer - am 21.09. brauchte ein gestauter
 * Pages-Lauf 7:33 statt 97 Sekunden.
 */
async function sorgeFuerAuslieferung(env, kopf) {
  const lage = await laeuftSchon(env, kopf, PAGES, ["in_progress", "queued"], true);
  if (!lage.bekannt) {
    notiere("auslieferungLageUnbekannt", { grund: lage.grund });
    return { ok: false, grund: "lageUnbekannt" };
  }
  if (lage.laeuft) {
    notiere("auslieferungLaeuft", { zustand: lage.zustand });
    return { ok: true, grund: "auslieferungLaeuft" };
  }
  const r = await stosseAn(env, kopf, PAGES);
  if (!r.ok) {
    notiere("auslieferungFehlgeschlagen", { status: r.status });
    return { ok: false, grund: "http" + r.status };
  }
  notiere("ausgeliefert", {});
  return { ok: true, grund: "ausgeliefert" };
}

async function wecke(env, optionen, tick) {
  if (!env.GITHUB_REPO) {
    notiere("keinRepo", { hinweis: "GITHUB_REPO ist nicht gesetzt." });
    return { ok: false, grund: "keinRepo" };
  }

  const zugang = await holeZugang(env, optionen);
  if (!zugang.ok) {
    /* Jeder Grund bekommt einen eigenen Namen. "Es ging nicht" waere
       eine Meldung, mit der niemand etwas anfangen kann - und genau die
       Sorte Stille, gegen die dieser Wecker gebaut ist. */
    notiere(zugang.grund, {
      hinweis: HINWEISE[zugang.grund] || "Der Wecker kann sich nicht ausweisen.",
      status: zugang.status
    });
    return { ok: false, grund: zugang.grund };
  }
  if (zugang.installationErmittelt) {
    notiere("installationErmittelt", { hinweis: "Installation ueber die API bestimmt." });
  }

  const kopf = {
    "authorization": "Bearer " + zugang.token,
    "accept": "application/vnd.github+json",
    "user-agent": "vu-intraday-waker",
    "x-github-api-version": "2022-11-28"
  };

  const lage = await laeuftSchon(env, kopf);
  if (!lage.bekannt) {
    /* Unbekannt heisst nicht "nein". Wecken ist hier die sichere
       Richtung: ein ueberfluessiger Lauf endet in Sekunden, ein
       ausgefallener Takt kostet eine Stunde Stillstand. */
    notiere("lageUnbekannt", { grund: lage.grund });
  }

  let takt;
  if (lage.bekannt && lage.laeuft) {
    notiere("bereitsWach", { hinweis: "Ein Block laeuft - nicht geweckt." });
    takt = { ok: true, grund: "bereitsWach" };
  } else {
    /* WARUM workflow_dispatch UND NICHT repository_dispatch
       ---------------------------------------------------
       Der Taktgeber hoert auf beides. Die Wahl faellt aber nicht nach
       Geschmack, sondern nach der Berechtigung, die die App hat:

         POST /repos/{repo}/dispatches                      -> Contents: write
         POST /repos/{repo}/actions/workflows/{x}/dispatches -> Actions:  write

       Die App hat Actions read and write und sonst nichts. Ueber
       repository_dispatch bekaeme sie bei jedem Takt ein 403, und der
       Wecker waere eine Attrappe. Der Workflow behaelt beide Eingaenge -
       genutzt wird der, der zur vergebenen Berechtigung passt. */
    const r = await stosseAn(env, kopf, WORKFLOW);
    if (!r.ok) {
      notiere("weckenFehlgeschlagen", { status: r.status });
      takt = { ok: false, grund: "http" + r.status };
    } else {
      notiere("geweckt", { ausSpeicher: !!zugang.ausSpeicher });
      takt = { ok: true, grund: "geweckt" };
    }
  }

  /* Der Takt allein macht keine Seite frisch. Auch wenn das Wecken
     fehlschlug: es kann ein frisch geschriebener Stand dastehen, der
     nur noch ausgeliefert werden muss. */
  const auslieferung = await sorgeFuerAuslieferung(env, kopf);

  /* Im Blick laeuft NACH dem Takt und der Auslieferung und kann beide nicht
     beeinflussen: jede Ausnahme bleibt hier. Die zentrale Marktdatenversorgung
     haengt nie an einem Produktausloeser. */
  let imBlick;
  try { imBlick = await sorgeFuerImBlick(env, kopf, tick); }
  catch (e) {
    notiere("imBlickAusnahme", { fehler: String(e && e.message || e).slice(0, 120) });
    imBlick = { ok: false, grund: "ausnahme" };
  }
  return Object.assign({}, takt, { auslieferung: auslieferung.grund }, imBlick.grund === "nichtFaellig" ? {} : { imBlick: imBlick.grund });
}

const HINWEISE = {
  keineAppId: "GITHUB_APP_ID fehlt - in wrangler.toml eintragen.",
  keinSchluessel: "GITHUB_APP_PRIVATE_KEY fehlt - der Wecker kann nichts ausloesen.",
  keinRepo: "GITHUB_REPO ist nicht gesetzt.",
  schluesselUnlesbar: "Der hinterlegte Schluessel ist kein lesbares PEM.",
  signaturFehlgeschlagen: "Das App-JWT liess sich nicht signieren.",
  keineInstallation: "Die App ist auf diesem Repository nicht installiert oder darf es nicht sehen.",
  keinZugangstoken: "Die Installation gab kein Token heraus - Berechtigungen pruefen."
};

/* Zeitplaene aus core/registry/schedule.json. Ohne faelligen Termin
   kein Token, kein GitHub-Aufruf: nur das Register wird gelesen. */
async function zeitgeber(env, tick, optionen) {
  if (!env.GITHUB_REPO) return { ok: false, grund: "keinRepo" };
  const reg = await leseRegister(env);
  if (!reg.ok) { notiere("registerNichtLesbar", { grund: reg.grund }); return { ok: false, grund: reg.grund }; }
  if (!faellig(reg.register, tick).length) return { ok: true, grund: "nichtsFaellig", takte: [] };
  const zugang = await holeZugang(env, optionen);
  if (!zugang.ok) {
    notiere(zugang.grund, { hinweis: HINWEISE[zugang.grund] || "Der Wecker kann sich nicht ausweisen.", status: zugang.status });
    return { ok: false, grund: zugang.grund };
  }
  const kopf = {
    "authorization": "Bearer " + zugang.token,
    "accept": "application/vnd.github+json",
    "user-agent": "vu-intraday-waker",
    "x-github-api-version": "2022-11-28"
  };
  return { ok: true, grund: "geprueft", takte: await takte(env, kopf, reg.register, tick, notiere) };
}

export default {
  async scheduled(event, env, ctx) {
    const tick = event.scheduledTime;
    if (cronTrifft(INTRADAY_CRON, tick)) ctx.waitUntil(wecke(env, undefined, tick));
    ctx.waitUntil(zeitgeber(env, tick).catch((e) =>
      notiere("zeitgeberAusnahme", { fehler: String(e && e.message || e).slice(0, 120) })));
  },

  /* Ein Zustandspunkt zum Nachsehen. Er weckt nicht und spricht mit
     niemandem - er sagt nur, ob der Wecker eingerichtet ist. Ohne ihn
     liesse sich von aussen nicht unterscheiden, ob der Wecker schweigt,
     weil alles gut ist, oder weil er nie aufgestellt wurde.

     Was hier NICHT steht: der Schluessel, ein Token, die Installation
     ID. Diese Adresse ist oeffentlich erreichbar; sie beantwortet nur
     die Frage "ist etwas hinterlegt", nicht "was". */
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/status") {
      return new Response("vu-intraday-waker", { status: 404 });
    }
    return Response.json({
      dienst: "vu-intraday-waker",
      rolle: "Wecker fuer " + WORKFLOW + ", " + PAGES + ", " + IMBLICK + " und die Zeitplaene aus core/registry/schedule.json - holt keine Daten",
      ausweis: "github-app",
      appIdHinterlegt: !!env.GITHUB_APP_ID,
      schluesselHinterlegt: !!env.GITHUB_APP_PRIVATE_KEY,
      repo: env.GITHUB_REPO || null,
      zeit: new Date().toISOString()
    });
  }
};

export { wecke, zeitgeber, laeuftSchon, sorgeFuerAuslieferung, sorgeFuerImBlick, imBlickTick };
