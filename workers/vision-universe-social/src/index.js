/* =========================================================================
   vision-universe-social — src/index.js
   DIE SERVERSEITIGE RUNTIME FUER DAS, WAS GITHUB PAGES NICHT KANN

   -------------------------------------------------------------------------
   ABGRENZUNG — WAS DIESER WORKER IST UND WAS ER NICHT IST
   -------------------------------------------------------------------------

   ER IST: der OAuth-Endpunkt und der Ort, an dem das Meta-Token liegt.

   ER IST NICHT: ein VU-Backend. Die Engines, die Content-Pipeline, die
   Learning Engine, das Command Center und die Datenartefakte bleiben, wo
   sie sind — im Repository, ausgefuehrt von GitHub Actions, ausgeliefert
   von GitHub Pages. Nichts davon wandert hierher.

   Der Grund fuer diesen Worker ist genau einer: ein OAuth-Callback ist ein
   HTTP-Endpunkt, und ein statischer Hoster hat keinen. Alles, was ohne
   Server-Laufzeit auskommt, bleibt draussen (§35: keine Technologie
   einsetzen, nur weil sie existiert).

   -------------------------------------------------------------------------
   ROUTEN
   -------------------------------------------------------------------------

     GET  /social/meta/connect      Autorisierung starten     [Admin]
     GET  /social/meta/callback     Rueckweg von Meta         [state + Cookie]
     GET  /social/meta/status       Zustand als JSON          [Admin]
     GET  /social/meta/verify       Faehigkeiten live pruefen [Admin]
     POST /social/meta/disconnect   trennen und loeschen      [Admin]
     GET  /health                   Lebendtest                [oeffentlich]

   -------------------------------------------------------------------------
   WARUM /status EINEN ADMIN-SCHLUESSEL BRAUCHT
   -------------------------------------------------------------------------

   Weil es Kontokennungen und Rechte preisgibt. Das Command Center liest
   den Zustand deshalb NICHT direkt aus dem Browser — es liest, wie alles
   andere auch, ein Artefakt, das ein GitHub-Actions-Lauf erzeugt hat. Der
   Schluessel liegt damit im Actions-Secret und nie im Browser.

   -------------------------------------------------------------------------
   WARUM /connect EINEN ADMIN-SCHLUESSEL BRAUCHT
   -------------------------------------------------------------------------

   Ohne ihn koennte ein Fremder den Flow starten, SEIN Instagram-Konto
   autorisieren und damit die gespeicherte Verbindung ueberschreiben. Der
   Endpunkt waere eine Uebernahme mit einem Klick.
   ========================================================================= */

import { createState, verifyState, clearStateCookie, timingSafeEqual } from "./state.js";
import {
  authorizationUrl, loginMode, exchangeCode, exchangeForLongLived, resolveAccounts,
  debugToken, probePageLinkage, resolveAccountsFromAssets,
  createMediaContainer, mediaContainerStatus, publishMediaContainer, verifyMedia,
  createCarouselItemContainer, createCarouselContainer,
  mediaInsights, MEDIA_INSIGHT_CALLS,
  fetchPermissions, probeAccount, accountInsights, recentMedia, revokePermissions,
  REQUIRED_SCOPES, DEFAULT_API_VERSION,
  hashtagId, hashtagMedia, profileDetails, listMedia, createReelContainer, createStoryContainer
} from "./graph.js";
import { deriveCapabilities, assessConnection } from "./capabilities.js";
import { readConnection, writeConnection, deleteConnection, readPublic, updateHealth, readSmokeLog, appendSmokeLog,
         readClaim, claimPublish, settleClaim, readDecision, settleDecision,
         readPendingReels, addPendingReel, removePendingReel,
         readQueue, writeQueue, putReelItem,
         listDecisions, markDecisionConsumed, putStoryAsset, readStoryAsset, readReelItems
} from "./store.js";
import { redact, redactText, fingerprint, contentHash } from "./redact.js";
import { successPage, errorPage, disconnectedPage, indexPage, htmlResponse } from "./pages.js";
import { routeApproval, freigebenUndSenden } from "./approval.js";
import { measureVideo, pruefeVideo, httpsOhneZugang, REEL_CAPTION_MAX } from "./reel.js";
import { finalerText, MAX_HASHTAGS } from "./public-text.js";

/* Ein Admin-Schluessel unter dieser Laenge wird abgelehnt. Der Worker hat
   keinen Zaehler fuer Fehlversuche; die einzige belastbare Verteidigung
   gegen Durchprobieren ist deshalb ein Schluessel, der sich nicht
   durchprobieren laesst. */
const MIN_ADMIN_KEY_LENGTH = 32;

const SECURITY_HEADERS = {
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY"
};

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body, null, 2) + "\n", {
    status,
    headers: Object.assign({ "content-type": "application/json; charset=utf-8" },
      SECURITY_HEADERS, headers)
  });
}

/* ------------------------------------------------------------------ */
/* Konfiguration                                                       */
/* ------------------------------------------------------------------ */

function configProblems(env) {
  const missing = [];
  if (!env.META_APP_ID) missing.push("META_APP_ID");
  if (!env.META_APP_SECRET) missing.push("META_APP_SECRET");
  if (!env.VU_SOCIAL_ADMIN_KEY) missing.push("VU_SOCIAL_ADMIN_KEY");
  if (!env.VU_SOCIAL_KV) missing.push("VU_SOCIAL_KV (KV-Bindung)");
  if (!env.PUBLIC_BASE_URL) missing.push("PUBLIC_BASE_URL (Variable)");

  const weak = [];
  if (env.VU_SOCIAL_ADMIN_KEY && String(env.VU_SOCIAL_ADMIN_KEY).length < MIN_ADMIN_KEY_LENGTH) {
    weak.push(`VU_SOCIAL_ADMIN_KEY ist kuerzer als ${MIN_ADMIN_KEY_LENGTH} Zeichen`);
  }
  return { missing, weak };
}

function redirectUri(env) {
  return String(env.PUBLIC_BASE_URL).replace(/\/+$/, "") + "/social/meta/callback";
}

function graphContext(env) {
  return {
    apiVersion: env.META_API_VERSION || DEFAULT_API_VERSION,
    appSecret: env.META_APP_SECRET,
    fetchImpl: env.__fetchImpl || undefined
  };
}

/* ------------------------------------------------------------------ */
/* Zugangskontrolle                                                    */
/* ------------------------------------------------------------------ */

function extractAdminKey(request, url) {
  const header = request.headers.get("authorization");
  if (header && /^Bearer\s+/i.test(header)) return header.replace(/^Bearer\s+/i, "").trim();
  const param = url.searchParams.get("key");
  if (param) return param;
  return null;
}

function requireAdmin(request, url, env) {
  const expected = env.VU_SOCIAL_ADMIN_KEY;
  if (!expected) {
    return { ok: false, response: json({
      error: "notConfigured",
      message: "VU_SOCIAL_ADMIN_KEY ist nicht gesetzt. Ohne diesen Schluessel bleiben die " +
               "Admin-Endpunkte geschlossen — ein offener /connect waere eine Uebernahme mit einem Klick."
    }, 503) };
  }
  if (String(expected).length < MIN_ADMIN_KEY_LENGTH) {
    return { ok: false, response: json({
      error: "weakAdminKey",
      message: `VU_SOCIAL_ADMIN_KEY ist kuerzer als ${MIN_ADMIN_KEY_LENGTH} Zeichen und wird abgelehnt.`
    }, 503) };
  }
  const provided = extractAdminKey(request, url);
  if (!provided || !timingSafeEqual(provided, expected)) {
    /* Keine Auskunft darueber, ob der Schluessel fehlte oder falsch war. */
    return { ok: false, response: json({
      error: "unauthorized",
      message: "Kein gueltiger Admin-Schluessel."
    }, 401, { "www-authenticate": "Bearer" }) };
  }
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Routen                                                              */
/* ------------------------------------------------------------------ */

/**
 * Welche Rechte diese Anmeldung angefragt hat.
 *
 * Bei der klassischen Anmeldung stehen sie in `scope` — wir wissen es,
 * weil wir sie selbst hingeschrieben haben. Bei der Business-Anmeldung
 * stehen sie in einer Konfiguration bei Meta, die dieser Worker nicht
 * lesen kann: dann ist die Antwort NICHT "keine", sondern `null`.
 *
 * Der Unterschied ist kein Feinschliff. `deriveCapabilities` macht aus
 * "angefragt und nicht erteilt" ein geprueftes UNAVAILABLE und aus "nicht
 * angefragt" ein ungeprueftes null. Wuerden wir bei der
 * Business-Anmeldung REQUIRED_SCOPES als angefragt ausgeben, meldete der
 * Bericht Rechte als geprueft-nicht-verfuegbar, die niemand je verlangt
 * hat — und der Owner suchte einen Fehler, den es nicht gibt.
 */
function requestedScopes(env) {
  return loginMode(env.META_LOGIN_CONFIG_ID) === "business" ? null : REQUIRED_SCOPES;
}

async function handleConnect(request, url, env) {
  const { missing, weak } = configProblems(env);
  if (missing.length || weak.length) {
    return htmlResponse("Nicht konfiguriert", `
<div class="card bad"><strong>Der Worker ist nicht vollstaendig konfiguriert.</strong></div>
<div class="card"><strong>Fehlt</strong><ul>
${missing.map((m) => `<li><code>${m}</code></li>`).join("") || "<li>nichts</li>"}
</ul>${weak.length ? `<strong>Schwach</strong><ul>${weak.map((w) => `<li>${w}</li>`).join("")}</ul>` : ""}
<p class="muted">Werte werden ausschliesslich ueber <code>wrangler secret put</code> bzw. als
Variable gesetzt — niemals im Repository.</p></div>`, 503);
  }

  const { state, cookie } = await createState(env.META_APP_SECRET);
  /* Ist eine Konfigurations-ID hinterlegt, gilt der Business-Dialog und
     `scopes` bleibt ungenutzt — die Rechte stehen dann in der
     Konfiguration bei Meta, nicht hier. */
  const target = authorizationUrl(graphContext(env), {
    appId: env.META_APP_ID,
    redirectUri: redirectUri(env),
    state,
    scopes: REQUIRED_SCOPES,
    configId: env.META_LOGIN_CONFIG_ID
  });

  /* 302 statt einer Zwischenseite: je weniger Schritte, desto weniger
     Gelegenheit, den Link weiterzureichen — und der `state` lebt nur
     zehn Minuten. */
  return new Response(null, {
    status: 302,
    headers: Object.assign({ location: target, "set-cookie": cookie }, SECURITY_HEADERS)
  });
}



/* ------------------------------------------------------------------ */
/* ZIEL-ALLOWLIST                                                      */
/* ------------------------------------------------------------------ */

/**
 * Welche Instagram-Konten ueberhaupt Ziel sein duerfen.
 *
 * Zwei Wege, weil zwei verschiedene Dinge bekannt sind:
 *
 *   META_IG_ALLOWED_USERNAMES  der Handle — bekannt, bevor je eine
 *                              Verbindung bestand
 *   META_IG_ACCOUNT_ID         die numerische ID — erst nach der ersten
 *                              erfolgreichen Aufloesung bekannt, dafuer
 *                              unveraenderlich
 *
 * Ein Handle laesst sich umbenennen, eine ID nicht. Sobald die ID
 * bekannt ist, gehoert sie eingetragen — dann traegt die Sperre nicht
 * mehr an einem Namen, den jemand aendern koennte.
 *
 * Sind beide gesetzt, muessen BEIDE passen. Das ist kein Doppel-Gemoppel:
 * stimmt die ID und der Handle nicht, ist irgendwo etwas vertauscht, und
 * das soll auffallen statt durchzurutschen.
 */
function allowedTargets(env) {
  const usernames = String(env.META_IG_ALLOWED_USERNAMES || "")
    .split(",").map((s) => s.trim().toLowerCase().replace(/^@/, "")).filter(Boolean);
  const accountId = String(env.META_IG_ACCOUNT_ID || "").trim();

  const teile = [];
  if (usernames.length) teile.push(usernames.map((u) => "@" + u).join(" oder "));
  if (accountId) teile.push("Konto-ID " + accountId);

  return {
    usernames,
    accountId: accountId || null,
    configured: usernames.length > 0 || Boolean(accountId),
    beschreibung: teile.join(" UND ") || "(keine Einschraenkung)"
  };
}

function isAllowedTarget(account, erlaubt) {
  if (!erlaubt.configured) return true;
  if (erlaubt.usernames.length) {
    const handle = String(account.instagramUsername || "").toLowerCase().replace(/^@/, "");
    if (!handle || !erlaubt.usernames.includes(handle)) return false;
  }
  if (erlaubt.accountId && String(account.instagramAccountId) !== erlaubt.accountId) return false;
  return true;
}


/* ------------------------------------------------------------------ */
/* DER SMOKE-TEST: GENAU EIN BEITRAG, AUSDRUECKLICH AUSGELOEST         */
/* ------------------------------------------------------------------ */

/* Die Bestaetigung ist absichtlich unbequem zu tippen. Ein `?confirm=1`
   waere in einer Browserzeile versehentlich erzeugt, dieses hier nicht. */
const SMOKE_CONFIRM = "PUBLISH-ONE-TEST-POST";
const SMOKE_AGAIN = "JA-ICH-WEISS-DASS-EIN-ZWEITER-BEITRAG-ENTSTEHT";

/* Wie lange auf einen Container gewartet wird, bevor aufgegeben wird.
   Ein Bild ist normalerweise sofort fertig; die Schleife ist fuer den
   Fall, dass es das ausnahmsweise nicht ist. */
const CONTAINER_TRIES = 5;
const CONTAINER_WAIT_MS = 1500;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Traegt einen Meta-Fehler vollstaendig zusammen — ohne Token.
 *
 * Bei einem fehlgeschlagenen Beitrag ist die Frage nicht "hat es
 * geklappt", sondern "woran genau lag es". Meta beantwortet das in
 * `code`, `error_subcode` und `fbtrace_id`; ohne diese drei ist eine
 * Ruecksprache mit dem Support wertlos.
 *
 * Die Meldung selbst laeuft durch dieselbe Schwaerzung wie alles
 * andere: Meta spiegelt regelmaessig den ganzen Request zurueck, und
 * darin steht das Token.
 */
function metaFehlerdaten(result, env) {
  if (!result || result.ok) return null;
  const geheim = [env && env.META_APP_SECRET, env && env.VU_SOCIAL_ADMIN_KEY];
  return {
    reason: result.reason || null,
    message: redactText(String(result.message || "").slice(0, 500), geheim),
    metaCode: result.metaCode === undefined ? null : result.metaCode,
    metaSubcode: result.metaSubcode === undefined ? null : result.metaSubcode,
    metaType: result.metaType || null,
    fbtraceId: result.fbtraceId || null,
    httpStatus: result.httpStatus === undefined ? null : result.httpStatus,
    retryable: Boolean(result.retryable)
  };
}

/**
 * Prueft, dass das Bild ueberhaupt erreichbar ist — BEVOR Meta es
 * abholen soll.
 *
 * Ohne diesen Schritt kommt ein unerreichbares Bild als Meta-Fehlercode
 * zurueck, der nach einem Problem mit dem Konto aussieht. Der Unterschied
 * zwischen "Instagram mag das Bild nicht" und "die Adresse antwortet
 * nicht" gehoert festgestellt, bevor Meta gefragt wird.
 */
/** SHA-256 der Bytes, hexadezimal - derselbe Abdruck, den die Messung rechnet. */
async function bytesAbdruck(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Die Masse eines JPEG aus seinen eigenen Bytes lesen.
 *
 * Kein Header und keine Fremdangabe: der SOF-Marker steht im Bild
 * selbst. Laesst er sich nicht finden, ist das UNBEKANNT und keine
 * Zustimmung - der Aufrufer entscheidet, was er damit macht.
 */
function jpegMasse(bytes) {
  const d = new DataView(bytes.buffer || bytes, bytes.byteOffset || 0, bytes.byteLength);
  if (d.byteLength < 4 || d.getUint8(0) !== 0xFF || d.getUint8(1) !== 0xD8) return null;
  let i = 2;
  while (i + 9 < d.byteLength) {
    if (d.getUint8(i) !== 0xFF) { i += 1; continue; }
    const marker = d.getUint8(i + 1);
    /* Die SOF-Marker tragen die Masse. C4, C8 und CC heissen etwas
       anderes und werden ausdruecklich uebersprungen - sie stehen im
       selben Zahlenbereich und waeren sonst als Bildkopf gelesen. */
    if (marker >= 0xC0 && marker <= 0xCF &&
        marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
      return { height: d.getUint16(i + 5), width: d.getUint16(i + 7) };
    }
    if (marker === 0xD8 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
      i += 2; continue;
    }
    const laenge = d.getUint16(i + 2);
    if (laenge < 2) return null;
    i += 2 + laenge;
  }
  return null;
}

/**
 * Prueft, dass das Bild ueberhaupt erreichbar ist — BEVOR Meta es
 * abholen soll.
 *
 * Ohne diesen Schritt kommt ein unerreichbares Bild als Meta-Fehlercode
 * zurueck, der nach einem Problem mit dem Konto aussieht. Der Unterschied
 * zwischen "Instagram mag das Bild nicht" und "die Adresse antwortet
 * nicht" gehoert festgestellt, bevor Meta gefragt wird.
 *
 * -------------------------------------------------------------------
 * WARUM GET UND NICHT HEAD (§23)
 * -------------------------------------------------------------------
 *
 * Diese Funktion fragte mit HEAD. HEAD beantwortet eine Frage ueber
 * die ADRESSE: gibt es dort etwas, und wie nennt es der Server sich
 * selbst. Beides kann stimmen, waehrend unter der Adresse kein
 * brauchbares Bild liegt - ein CDN-Eintrag ohne Koerper, eine
 * Fehlerseite mit geerbtem Inhaltstyp, eine abgeschnittene Datei.
 *
 * Meta holt das Bild per GET. Wer mit HEAD prueft, prueft etwas
 * anderes als das, was passieren wird. Also GET, und die Bytes
 * werden angesehen: SOI-Marker, Masse aus dem SOF, Abdruck.
 *
 * -------------------------------------------------------------------
 * PREVIEW = PUBLISH IST EINE MESSUNG, KEINE BEHAUPTUNG (§25)
 * -------------------------------------------------------------------
 *
 * `erwartet.sha256` ist der Abdruck der Bytes, die der Owner gesehen
 * und freigegeben hat. Stimmt er nicht mit dem ueberein, was JETZT
 * unter der Adresse liegt, ist die Vorschau nicht die Sendung - und
 * zwar unabhaengig davon, dass die Adresse dieselbe geblieben ist.
 *
 * Genau diese Luecke war offen: gleiche Adresse, andere Datei, und
 * niemand sah hin.
 *
 * @param erwartet { sha256, dimensions } - was die Freigabe gesehen hat
 */
async function pruefeBild(imageUrl, fetchImpl, erwartet) {
  const holen = fetchImpl || fetch;
  const soll = erwartet || {};
  let antwort;
  try {
    antwort = await holen(imageUrl, { method: "GET" });
  } catch (err) {
    return { ok: false, reason: "imageUnreachable",
      message: "Die Bildadresse ist nicht erreichbar: " + String(err && err.message).slice(0, 160) };
  }
  if (!antwort.ok) {
    return { ok: false, reason: "imageUnreachable",
      message: `Die Bildadresse antwortet mit HTTP ${antwort.status}. Meta koennte sie ebenfalls ` +
        "nicht abholen." };
  }
  const typ = String(antwort.headers.get("content-type") || "");
  if (!/^image\/jpe?g/i.test(typ)) {
    return { ok: false, reason: "imageNotJpeg",
      message: `Die Bildadresse liefert \`${typ || "keinen Inhaltstyp"}\`. Instagram nimmt fuer ` +
        "einen Bildbeitrag JPEG." };
  }

  let bytes;
  try {
    bytes = new Uint8Array(await antwort.arrayBuffer());
  } catch (err) {
    return { ok: false, reason: "imageUnreadable",
      message: "Die Bildadresse antwortet, aber der Koerper laesst sich nicht lesen: " +
        String(err && err.message).slice(0, 160) };
  }
  if (!bytes.byteLength) {
    return { ok: false, reason: "imageEmpty",
      message: "Die Bildadresse antwortet mit einem leeren Koerper. Ein Inhaltstyp ohne " +
        "Inhalt ist kein Bild." };
  }
  /* Der Server nennt es JPEG. Die Bytes muessen es auch sein. */
  if (!(bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF)) {
    return { ok: false, reason: "imageNotJpegBytes",
      message: "Der Inhaltstyp sagt JPEG, die Bytes fangen nicht wie ein JPEG an. Der " +
        "Server hat etwas anderes geliefert, als er behauptet." };
  }

  const abdruck = await bytesAbdruck(bytes);
  if (soll.sha256 && abdruck !== soll.sha256) {
    return { ok: false, reason: "imageFingerprintMismatch",
      message: "Unter der Adresse liegt jetzt ein ANDERES Bild als bei der Freigabe. " +
        "Die Adresse ist dieselbe geblieben, die Datei nicht. Es wird nichts gesendet.",
      expectedSha256: soll.sha256, actualSha256: abdruck };
  }

  const masse = jpegMasse(bytes);
  if (soll.dimensions && soll.dimensions.width && soll.dimensions.height && masse &&
      (masse.width !== soll.dimensions.width || masse.height !== soll.dimensions.height)) {
    return { ok: false, reason: "imageDimensionsChanged",
      message: "Das Bild unter der Adresse hat andere Masse als bei der Freigabe (" +
        masse.width + "x" + masse.height + " statt " +
        soll.dimensions.width + "x" + soll.dimensions.height + ").",
      expected: soll.dimensions, actual: masse };
  }

  return { ok: true, contentType: typ, contentLength: bytes.byteLength,
    sha256: abdruck, dimensions: masse };
}

async function handleSmokePublish(request, url, env) {
  const gate = requireAdmin(request, url, env);
  if (!gate.ok) return gate.response;

  if (url.searchParams.get("confirm") !== SMOKE_CONFIRM) {
    return json({
      error: "confirmationRequired",
      message: "Dieser Endpunkt veroeffentlicht einen ECHTEN Beitrag im verbundenen " +
        "Instagram-Konto. Er laeuft nur mit ausdruecklicher Bestaetigung.",
      confirmWith: `?confirm=${SMOKE_CONFIRM}`,
      published: false
    }, 400);
  }

  const record = await readConnection(env);
  if (!record) {
    return json({ error: "notConnected",
      message: "Es besteht keine Verbindung. Es wurde nichts veroeffentlicht.", published: false }, 409);
  }

  /* Die Allowlist noch einmal, gegen den GESPEICHERTEN Datensatz. Sie
     wurde beim Verbinden geprueft — aber zwischen damals und jetzt kann
     die Konfiguration geaendert worden sein, und ein Beitrag ist nicht
     zuruecknehmbar. */
  const erlaubt = allowedTargets(env);
  if (!isAllowedTarget({
    instagramAccountId: record.instagramAccountId,
    instagramUsername: record.instagramUsername
  }, erlaubt)) {
    return json({
      error: "targetNotAllowed",
      message: "Das gespeicherte Konto steht nicht (mehr) auf der Ziel-Allowlist. Es wurde nichts " +
        "veroeffentlicht.",
      storedAccount: record.instagramUsername || record.instagramAccountId,
      allowed: erlaubt.beschreibung,
      published: false
    }, 403);
  }

  /* GENAU EINER. Die Graph API kennt kein Idempotenz-Token: ein zweiter
     Aufruf erzeugt einen zweiten Beitrag. Diese Sperre ist die einzige,
     die das verhindert. */
  const vorher = await readSmokeLog(env);
  if (vorher && vorher.published && url.searchParams.get("again") !== SMOKE_AGAIN) {
    return json({
      error: "alreadyPublished",
      message: "Der Smoke-Test wurde bereits durchgefuehrt. Ein erneuter Aufruf erzeugt einen " +
        "ZWEITEN Beitrag — die Graph API kennt kein Idempotenz-Token.",
      mediaId: vorher.mediaId,
      permalink: vorher.permalink,
      published: true,
      repeatWith: `&again=${SMOKE_AGAIN}`
    }, 409);
  }

  const ctx = graphContext(env);
  const imageUrl = String(env.VU_SOCIAL_SMOKE_IMAGE_URL || "").trim();
  const caption = String(env.VU_SOCIAL_SMOKE_CAPTION || "").trim();
  const beginn = new Date().toISOString();

  if (!imageUrl) {
    return json({ error: "noImageConfigured",
      message: "VU_SOCIAL_SMOKE_IMAGE_URL ist nicht gesetzt. Ohne Bild kein Bildbeitrag.",
      published: false }, 400);
  }

  const bild = await pruefeBild(imageUrl, ctx.fetchImpl);
  if (!bild.ok) {
    const eintrag = { at: beginn, stage: "imageCheck", ok: false,
      imageUrl, error: { reason: bild.reason, message: bild.message } };
    await appendSmokeLog(env, eintrag);
    return json({ error: bild.reason, message: bild.message, published: false, stage: "imageCheck" }, 400);
  }

  /* 1. Container. Bis hierher ist nichts oeffentlich. */
  const container = await createMediaContainer(ctx, {
    instagramAccountId: record.instagramAccountId,
    accessToken: record.pageAccessToken,
    imageUrl, caption
  });
  if (!container.ok) {
    const fehler = metaFehlerdaten(container, env);
    await appendSmokeLog(env, { at: beginn, stage: "createContainer", ok: false, imageUrl, error: fehler });
    return json({ error: container.reason, stage: "createContainer", meta: fehler,
      published: false }, 502);
  }

  /* 2. Zustand abfragen, bevor freigegeben wird. */
  let zustand = null;
  for (let i = 0; i < CONTAINER_TRIES; i += 1) {
    const s = await mediaContainerStatus(ctx, {
      containerId: container.data.containerId, accessToken: record.pageAccessToken
    });
    zustand = s.ok ? s.data : null;
    if (!zustand || zustand.statusCode === "FINISHED" || zustand.statusCode === null) break;
    if (zustand.statusCode === "ERROR" || zustand.statusCode === "EXPIRED") break;
    await sleep(CONTAINER_WAIT_MS);
  }

  if (zustand && (zustand.statusCode === "ERROR" || zustand.statusCode === "EXPIRED")) {
    const fehler = { reason: "containerNotUsable",
      message: `Der Container steht auf ${zustand.statusCode}: ${zustand.status || "ohne Begruendung"}. ` +
        "Es wurde nichts veroeffentlicht." };
    await appendSmokeLog(env, { at: beginn, stage: "containerStatus", ok: false,
      imageUrl, containerId: container.data.containerId, error: fehler });
    return json({ error: fehler.reason, message: fehler.message, stage: "containerStatus",
      containerId: container.data.containerId, published: false }, 502);
  }

  /* 3. Ab hier ist es oeffentlich. */
  const freigabe = await publishMediaContainer(ctx, {
    instagramAccountId: record.instagramAccountId,
    accessToken: record.pageAccessToken,
    containerId: container.data.containerId
  });
  if (!freigabe.ok) {
    const fehler = metaFehlerdaten(freigabe, env);
    await appendSmokeLog(env, { at: beginn, stage: "publish", ok: false,
      imageUrl, containerId: container.data.containerId, error: fehler });
    return json({ error: freigabe.reason, stage: "publish", meta: fehler,
      containerId: container.data.containerId,
      message: "Die Freigabe schlug fehl. Ob dabei etwas veroeffentlicht wurde, ist NICHT sicher — " +
        "vor einem zweiten Versuch im Konto nachsehen.",
      published: false }, 502);
  }

  /* 4. Zurueckgelesen. Eine Medien-ID ist eine Zusage, der Permalink ist
        der Beleg. */
  const geprueft = await verifyMedia(ctx, {
    mediaId: freigabe.data.mediaId, accessToken: record.pageAccessToken
  });

  const eintrag = {
    at: beginn,
    finishedAt: new Date().toISOString(),
    stage: "verify",
    ok: geprueft.ok,
    imageUrl,
    imageContentType: bild.contentType,
    containerId: container.data.containerId,
    containerStatus: zustand ? zustand.statusCode : null,
    mediaId: freigabe.data.mediaId,
    permalink: geprueft.ok ? geprueft.data.permalink : null,
    mediaType: geprueft.ok ? geprueft.data.mediaType : null,
    timestamp: geprueft.ok ? geprueft.data.timestamp : null,
    instagramAccountId: record.instagramAccountId,
    instagramUsername: record.instagramUsername,
    error: geprueft.ok ? null : metaFehlerdaten(geprueft, env)
  };
  const log = await appendSmokeLog(env, eintrag);

  return json({
    published: true,
    mediaId: freigabe.data.mediaId,
    permalink: eintrag.permalink,
    mediaType: eintrag.mediaType,
    timestamp: eintrag.timestamp,
    containerId: container.data.containerId,
    account: record.instagramUsername,
    verified: geprueft.ok,
    verifyError: eintrag.error,
    attempts: log ? log.attempts.length : 1,
    note: "Ein einzelner Testbeitrag. Es laeuft keine Automatik — der naechste Beitrag " +
      "entsteht nur durch einen weiteren ausdruecklichen Aufruf."
  }, geprueft.ok ? 200 : 207);
}

/**
 * Veroeffentlicht EIN Inhaltsobjekt — hoechstens einmal.
 *
 * -------------------------------------------------------------------------
 * WARUM DER ANSPRUCH VOR DEM ERSTEN AUFRUF ANGEMELDET WIRD
 * -------------------------------------------------------------------------
 *
 * Zwischen `POST /media` (Container) und `POST /media_publish` (Freigabe)
 * liegen zwei Aufrufe. Stirbt der Worker dazwischen, weiss ein zweiter
 * Versuch nicht, ob der Beitrag existiert — die Graph API kennt kein
 * Idempotenz-Token, das die Frage beantworten koennte, und `verifyMedia`
 * braeuchte die Medien-ID, die genau dann fehlt.
 *
 * Der Anspruch wird deshalb VORHER angemeldet. Ein zweiter Aufruf sieht
 * ihn und veroeffentlicht nicht — auch dann nicht, wenn der erste
 * abgestuerzt ist. Das kostet im Fehlerfall einen Zustand, den ein Mensch
 * aufloesen muss.
 *
 * Lieber ein haengender Anspruch als ein doppelter Beitrag: der eine
 * faellt uns auf und ist reparierbar, der andere faellt dem Publikum auf
 * und ist es nicht.
 *
 * -------------------------------------------------------------------------
 * WAS DIESER ENDPUNKT NICHT IST
 * -------------------------------------------------------------------------
 *
 * Er ist kein Scheduler und keine Automatik. Er veroeffentlicht genau
 * das Inhaltsobjekt, das der Aufruf nennt, und nur wenn der globale
 * Schalter das erlaubt. Ohne `VU_SOCIAL_AUTOPUBLISH=on` antwortet er
 * 403 — unabhaengig von allem anderen.
 */
async function handlePublish(request, url, env) {
  const gate = requireAdmin(request, url, env);
  if (!gate.ok) return gate.response;

  let body = {};
  try { body = await request.json(); } catch (err) { body = {}; }
  if (!body.contentId && url.searchParams.get("contentId")) {
    body = Object.assign({}, body, { contentId: url.searchParams.get("contentId") });
  }
  return await publishCore(body, env);
}

/* =====================================================================
   DER VEROEFFENTLICHUNGSPFAD — EINE IMPLEMENTIERUNG, ZWEI EINGAENGE

   ---------------------------------------------------------------------
   WARUM HIER GETRENNT WURDE
   ---------------------------------------------------------------------

   Es gibt jetzt zwei Stellen, an denen ein Beitrag hinausgehen kann:

     POST /social/meta/publish        Skripte und Workflows,
                                      Admin-Schluessel.

     POST /approval/<id>/publish      der Owner am Telefon,
                                      Sitzungscookie.

   Sie unterscheiden sich in EINEM Punkt: wer fragt. In allem anderen -
   den zwei Erlaubnissen, dem nachgerechneten Abdruck, dem Anspruch,
   der Bildpruefung, den Graph-Aufrufen, der Idempotenz - muessen sie
   identisch sein.

   Die naheliegende Loesung waere gewesen, den einen Weg den anderen
   aufrufen zu lassen, mit untergeschobenem Admin-Schluessel. Das haette
   den Schluessel an eine Stelle gebracht, an der er nichts zu suchen
   hat, und eine Sitzung faktisch zu einem Admin-Zugang gemacht.

   Die zweite naheliegende Loesung waere gewesen, den Pfad noch einmal
   zu schreiben. Dann gaebe es zwei Veroeffentlichungen, und das ist
   genau das, was der Auftrag ausschliesst: "KEINE zweite
   Meta-Publishing-Implementierung."

   Also: das Tor bleibt bei den Eingaengen, der Weg liegt hier. Dasselbe
   Muster wie bei mayDispatch/mayDispatchContent in creative-job.js, und
   aus demselben Grund.

   Diese Funktion prueft KEINE Berechtigung. Wer sie aufruft, hat das
   getan - und das steht hier, damit es niemand fuer vergessen haelt.
   ===================================================================== */
/* Die Kind-Container eines Carousels, jeder bis FINISHED abgewartet,
   dann der CAROUSEL-Container. Scheitert irgendein Schritt, ist noch
   NICHTS oeffentlich - Kind-Container ohne Freigabe verfallen. */
async function carouselContainer(ctx, record, imageUrls, caption) {
  const kinder = [];
  for (const url of imageUrls) {
    const k = await createCarouselItemContainer(ctx, {
      instagramAccountId: record.instagramAccountId, accessToken: record.pageAccessToken, imageUrl: url });
    if (!k.ok) return k;
    for (let i = 0; i < CONTAINER_TRIES; i += 1) {
      const s = await mediaContainerStatus(ctx, { containerId: k.data.containerId,
        accessToken: record.pageAccessToken });
      const z = s.ok ? s.data : null;
      if (!z || z.statusCode === "FINISHED" || z.statusCode === null) break;
      if (z.statusCode === "ERROR" || z.statusCode === "EXPIRED") {
        return { ok: false, reason: "carouselItemNotReady",
          message: "Slide-Container " + k.data.containerId + " steht auf " + z.statusCode + "." };
      }
    }
    kinder.push(k.data.containerId);
  }
  return createCarouselContainer(ctx, { instagramAccountId: record.instagramAccountId,
    accessToken: record.pageAccessToken, childIds: kinder, caption });
}


/* =====================================================================
   REELS — VORBEREITEN UND VEROEFFENTLICHEN

   Ein Reel wird NIEMALS ohne Freigabe gesendet, auch nicht bei gesetztem
   VU_SOCIAL_AUTOPUBLISH: dieser Pfad verlangt `approval` mit dem Abdruck des
   Owners und rechnet ihn aus dem nach, was gesendet wuerde.

   Ablauf (jeder Schritt bricht VOR der Veroeffentlichung ab):
     prepare   POST /social/reel/prepare       Admin: Video messen, Karte in die Schlange
     freigabe  Owner im Approval Center        sieht das Video, gibt frei
     publish   Freigabe -> publishReelCore     Anspruch, Video erneut pruefen, Container,
                                               Status abwarten, erst bei FINISHED freigeben

   Dauert die Verarbeitung laenger als ein Aufruf (VU_REEL_POLL_TRIES x
   VU_SOCIAL_POLL_WAIT_MS), antwortet der Worker 202 PROCESSING; derselbe Aufruf
   setzt den vorhandenen Container fort. Es entsteht nie ein zweiter Beitrag.
   ===================================================================== */
const REEL_RETRYABLE = new Set(["networkError", "providerOutage"]);
/* So lange gilt die Sperre eines laufenden Aufrufs (8 Pruefungen a ~3 s plus Netz bleiben darunter). */
const REEL_LEASE_MS = 60000;

function reelIdAus(contentId) {
  return "cand_reel_" + String(contentId).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

function zahlEnv(wert, fallback) {
  const n = Number(wert);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

async function handleReelPrepare(request, url, env) {
  const gate = requireAdmin(request, url, env);
  if (!gate.ok) return gate.response;

  let body = {};
  try { body = await request.json(); } catch (err) { body = {}; }
  const contentId = String((body && body.contentId) || "").trim();
  const videoUrl = String((body && body.videoUrl) || "").trim();
  const caption = String(body && body.caption !== undefined && body.caption !== null ? body.caption : "");
  const shareToFeed = body && body.shareToFeed === false ? false : true;

  if (!contentId || !/^[A-Za-z0-9_.:-]{3,80}$/.test(contentId)) {
    return json({ error: "contentIdInvalid", prepared: false,
      message: "contentId: 3-80 Zeichen aus A-Z a-z 0-9 _ . : -" }, 400);
  }
  if (!httpsOhneZugang(videoUrl)) {
    return json({ error: "videoUrlInvalid", prepared: false,
      message: "videoUrl muss eine https-Adresse ohne Zugangsdaten sein." }, 400);
  }
  if (caption.length > REEL_CAPTION_MAX) {
    return json({ error: "captionTooLong", prepared: false,
      message: "Die Caption hat " + caption.length + " Zeichen; Instagram erlaubt " + REEL_CAPTION_MAX + "." }, 400);
  }
  if ((caption.match(/#/g) || []).length > 30) {
    return json({ error: "tooManyHashtags", prepared: false, message: "Instagram erlaubt hoechstens 30 Hashtags." }, 400);
  }
  if (!env.VU_SOCIAL_KV) return json({ error: "noStorage", prepared: false }, 503);

  const claim = await readClaim(env, contentId);
  if (claim && claim.state === "PUBLISHED") {
    return json({ error: "alreadyPublished", prepared: false, mediaId: claim.mediaId,
      message: "Dieses Inhaltsobjekt wurde bereits veroeffentlicht." }, 409);
  }

  const ctx = graphContext(env);
  const messung = await measureVideo(videoUrl, ctx.fetchImpl, { maxBytes: zahlEnv(env.VU_REEL_MAX_BYTES, undefined) });
  if (!messung.ok) {
    return json({ error: messung.reason, message: messung.message, prepared: false }, 400);
  }

  const abdruck = await contentHash({ contentId, videoUrl, caption });
  const jetzt = new Date().toISOString();
  const item = {
    candidateId: reelIdAus(contentId),
    version: 1, state: "AWAITING_OWNER", createdAt: jetzt,
    payload: { kind: "REEL", contentId, imageUrl: null, videoUrl, caption, shareToFeed },
    contentHash: abdruck,
    carousel: null,
    text: { captionBase: null, hashtags: [], hashtagSatz: null },
    asset: {
      zustand: "ASSET_PUBLICLY_REACHABLE", grund: null, erreichbar: true, url: videoUrl,
      sha256: messung.partialSha256, sizeBytes: messung.sizeBytes, contentType: messung.contentType,
      fingerprintKind: "partial-64k-head-tail-size",
      satz: "Das Video ist abrufbar (" + messung.contentType + ", " +
        (messung.sizeBytes / 1048576).toFixed(1) + " MB). Der Abdruck deckt Anfang, Ende und Groesse.",
      gemessenAm: jetzt
    },
    anzeige: { thema: null, hook: null, familie: null, familieBasis: null, kernfrage: null, format: null,
      bildform: null, storyRichtung: null, hookStrategie: null, visualStrategie: null, modus: null,
      modusGrund: null, geplanteStundeUtc: null, zeitGrund: null, strategieVersion: null },
    guete: null,
    warum: { thema: null, einstieg: null, visual: null }
  };
  await putReelItem(env, item);

  /* Signierte Adressen (HeyGen, S3, CDN-Token) laufen ab. Meta holt das Video beim Anlegen des
     Containers - nach der Freigabe, vielleicht Stunden spaeter. Eine abgelaufene Adresse scheitert
     sicher (videoUnreachable), aber sie sollte vorher auffallen. */
  const warnungen = [];
  try {
    const q = new URL(videoUrl).searchParams;
    if ([...q.keys()].some((k) => /^(x-amz-(signature|expires)|signature|expires|token|se|sig)$/i.test(k))) {
      warnungen.push("VIDEO_URL_MAY_EXPIRE");
    }
  } catch (err) { /* schon geprueft */ }

  return json({
    prepared: true, published: false, candidateId: item.candidateId, contentId, warnings: warnungen,
    contentHash: abdruck, sizeBytes: messung.sizeBytes, contentType: messung.contentType,
    approvalUrl: String(env.PUBLIC_BASE_URL || "").replace(/\/+$/, "") + "/approval/" + item.candidateId,
    message: "Das Reel liegt im Approval Center zur Freigabe. Es wurde NICHTS veroeffentlicht."
  }, 201);
}

/* Rein lesend: Stand eines Reels (Anspruch und Karte), ohne Token und ohne Meta-Aufruf. */
async function handleReelStatus(request, url, env) {
  const gate = requireAdmin(request, url, env);
  if (!gate.ok) return gate.response;
  const contentId = String(url.searchParams.get("contentId") || "").trim();
  if (!contentId) return json({ error: "contentIdRequired" }, 400);
  if (!env.VU_SOCIAL_KV) return json({ error: "noStorage" }, 503);
  const claim = await readClaim(env, contentId);
  const reels = (await readQueue(env) || { items: [] }).items.filter((i) => i.payload && i.payload.kind === "REEL" && i.payload.contentId === contentId);
  const karte = reels[0] || null;
  const entscheidung = await readDecision(env, karte ? karte.candidateId : reelIdAus(contentId));

  /* Metas Stand zum Container: nur gelesen (GET status_code,status). Er beantwortet, ob Meta das Video
     angenommen, verarbeitet oder schon veroeffentlicht hat - unabhaengig davon, was unser Anspruch weiss. */
  let containerMeta = null;
  if (claim && claim.containerId) {
    const record = await readConnection(env);
    if (!record) {
      containerMeta = { error: "notConnected" };
    } else {
      const st = await mediaContainerStatus(graphContext(env), { containerId: claim.containerId, accessToken: record.pageAccessToken });
      containerMeta = st.ok
        ? { statusCode: st.data.statusCode,
            status: st.data.status ? redactText(st.data.status, [env.META_APP_SECRET, env.VU_SOCIAL_ADMIN_KEY]).slice(0, 200) : null }
        : { error: metaFehlerdaten(st, env) };
    }
  }
  return json({
    contentId,
    prepared: Boolean(karte),
    candidateId: karte ? karte.candidateId : null,
    approvalPath: karte ? "/approval/" + karte.candidateId : null,
    decision: entscheidung ? {
      decision: entscheidung.decision, published: entscheidung.published === true,
      lastError: entscheidung.lastError || null, decidedAt: entscheidung.decidedAt || null,
      mediaId: entscheidung.mediaId || null, permalink: entscheidung.permalink || null
    } : null,
    claim: claim ? {
      state: claim.state, stage: claim.stage || null, containerId: claim.containerId || null,
      mediaId: claim.mediaId || null, permalink: claim.permalink || null, via: claim.via || null,
      uncertain: claim.uncertain === true, error: claim.error || null,
      attempts: claim.attempts || null, reelHashSet: Boolean(claim.reelHash),
      publishAttempts: claim.publishAttempts || 0, publishAttemptAt: claim.publishAttemptAt || null,
      claimedAt: claim.claimedAt || null, settledAt: claim.settledAt || null
    } : null,
    containerMeta,
    background: { waiting: (await readPendingReels(env)).some((e) => e.contentId === contentId) },
    note: "Nur gelesen. Es wurde nichts veroeffentlicht und nichts veraendert."
  });
}

async function publishReelCore(body, env) {
  const contentId = String((body && body.contentId) || "").trim();
  const videoUrl = String((body && body.videoUrl) || "").trim();
  const caption = String(body && body.caption !== undefined && body.caption !== null ? body.caption : "");
  const shareToFeed = body && body.shareToFeed === false ? false : true;
  const approval = (body && body.approval && typeof body.approval === "object") ? body.approval : null;

  /* 1. Ohne Freigabe nie. Der Autopublish-Schalter ersetzt sie bei einem Reel nicht. */
  if (!approval) {
    return json({ error: "reelNeedsApproval", published: false,
      message: "Ein Reel wird nur mit Freigabe des Owners veroeffentlicht. Der Autopublish-Schalter gilt dafuer nicht." }, 403);
  }
  const gewuenscht = String(approval.contentHash || "").trim().toLowerCase();
  if (!gewuenscht) {
    return json({ error: "approvalWithoutHash", published: false,
      message: "Eine Freigabe ohne Inhaltsabdruck gibt nichts frei." }, 400);
  }
  if (!contentId) return json({ error: "contentIdRequired", published: false }, 400);
  if (!httpsOhneZugang(videoUrl)) {
    return json({ error: "videoUrlInvalid", published: false, message: "videoUrl muss https sein." }, 400);
  }
  if (caption.length > REEL_CAPTION_MAX) {
    return json({ error: "captionTooLong", published: false }, 400);
  }
  const tatsaechlich = await contentHash({ contentId, videoUrl, caption });
  if (tatsaechlich !== gewuenscht) {
    return json({ error: "approvalMismatch", published: false, expectedHash: gewuenscht, actualHash: tatsaechlich,
      message: "Der freigegebene Inhalt und der zu sendende Inhalt sind nicht derselbe. Es wurde nichts veroeffentlicht." }, 409);
  }
  const genehmigung = {
    candidateId: approval.candidateId ? String(approval.candidateId) : null,
    approvedBy: approval.approvedBy ? String(approval.approvedBy) : null,
    approvedAt: approval.approvedAt ? String(approval.approvedAt) : null,
    contentHash: tatsaechlich
  };

  const record = await readConnection(env);
  if (!record) {
    return json({ error: "notConnected", published: false, message: "Es besteht keine Verbindung." }, 409);
  }
  const erlaubt = allowedTargets(env);
  if (!isAllowedTarget({ instagramAccountId: record.instagramAccountId, instagramUsername: record.instagramUsername }, erlaubt)) {
    return json({ error: "targetNotAllowed", published: false, allowed: erlaubt.beschreibung,
      message: "Das gespeicherte Konto steht nicht (mehr) auf der Ziel-Allowlist." }, 403);
  }

  /* 2. Der Anspruch - dieselbe Idempotenz wie bei Bild und Carousel. */
  const beginn = new Date().toISOString();
  const angemeldet = await claimPublish(env, contentId, { now: beginn, approval: genehmigung, via: "APPROVAL" });
  if (!angemeldet.ok && angemeldet.reason === "noStorage") {
    return json({ error: "noStorage", message: angemeldet.message, published: false }, 503);
  }

  let containerId = null;
  if (!angemeldet.ok) {
    const c = angemeldet.claim;
    if (c.state === "PUBLISHED") {
      return json({ published: true, idempotent: true, contentId, mediaType: "REELS", via: c.via || null,
        approval: c.approval || null, mediaId: c.mediaId, permalink: c.permalink,
        message: "Dieses Reel wurde bereits veroeffentlicht. Es entstand kein zweites." }, 200);
    }
    /* FORTSETZEN: nur wenn der Anspruch genau dieses Reel in der Verarbeitung haelt. */
    if (c.state === "IN_FLIGHT" && c.stage === "reelProcessing" && c.containerId && c.reelHash === tatsaechlich) {
      /* Laeuft gerade ein anderer Aufruf fuer diesen Container, wartet dieser: zwei gleichzeitige Pruefungen
         duerften nie beide bis media_publish kommen. Die Sperre verfaellt von selbst (bricht ein Aufruf ab). */
      if (c.leaseUntil && Date.parse(c.leaseUntil) > Date.now()) {
        return json({ published: false, processing: true, busy: true, state: "PROCESSING", contentId,
          containerId: c.containerId, status: null,
          message: "Ein anderer Aufruf prueft dieses Reel gerade. Gleich noch einmal pruefen; es entsteht kein zweiter Beitrag." }, 202);
      }
      containerId = c.containerId;
      await settleClaim(env, contentId, { leaseUntil: new Date(Date.now() + REEL_LEASE_MS).toISOString(), now: beginn });
      await addPendingReel(env, contentId, beginn);
    } else if (c.state === "IN_FLIGHT") {
      return json({ error: "claimInFlight", published: false, contentId, claim: c,
        message: "Fuer dieses Inhaltsobjekt laeuft (oder lief) bereits ein Versuch. Ob dabei ein Beitrag entstanden ist, " +
          "weiss niemand ohne nachzusehen - deshalb wird hier NICHT erneut veroeffentlicht." }, 409);
    } else {
      return json({ error: "claimFailedEarlier", published: false, contentId, claim: c,
        message: "Ein frueherer Versuch ist gescheitert. Eine Wiederholung braucht eine neue Entscheidung." }, 409);
    }
  }

  const ctx = graphContext(env);
  const warteMs = zahlEnv(env.VU_SOCIAL_POLL_WAIT_MS, 3000);

  /* 3. Video erneut pruefen und Container anlegen (nur beim ersten Durchlauf). */
  if (!containerId) {
    const erwartet = (body && body.assetVideo) || (approval && approval.assetVideo) || {};
    const video = await pruefeVideo(videoUrl, ctx.fetchImpl,
      { sha256: erwartet.sha256, sizeBytes: erwartet.sizeBytes }, { maxBytes: zahlEnv(env.VU_REEL_MAX_BYTES, undefined) });
    if (!video.ok) {
      await settleClaim(env, contentId, { state: "FAILED", stage: "videoCheck",
        error: { reason: video.reason, message: video.message }, now: beginn });
      return json({ error: video.reason, message: video.message, stage: "videoCheck", published: false, contentId,
        expectedSha256: video.expectedSha256 || null, actualSha256: video.actualSha256 || null }, 400);
    }

    let container = null;
    for (let versuch = 0; versuch < 3; versuch += 1) {
      container = await createReelContainer(ctx, { instagramAccountId: record.instagramAccountId,
        accessToken: record.pageAccessToken, videoUrl, caption, shareToFeed });
      if (container.ok || !REEL_RETRYABLE.has(container.reason)) break;
      if (warteMs) await sleep(warteMs);
    }
    if (!container.ok) {
      const fehler = metaFehlerdaten(container, env);
      await settleClaim(env, contentId, { state: "FAILED", stage: "createContainer", error: fehler, now: beginn });
      return json({ error: container.reason, stage: "createContainer", meta: fehler, published: false, contentId }, 502);
    }
    containerId = container.data.containerId;
    await settleClaim(env, contentId, { state: "IN_FLIGHT", stage: "reelProcessing", containerId,
      reelHash: tatsaechlich, leaseUntil: new Date(Date.now() + REEL_LEASE_MS).toISOString(), now: beginn });
    /* Ab hier laeuft die Verarbeitung auch ohne diese Anfrage weiter: der Cron-Lauf (scheduled) findet das Reel
       ueber diese Liste. Die Anfrage selbst wartet nur kurz - bricht sie ab, geht nichts verloren. */
    await addPendingReel(env, contentId, beginn);
  }

  /* 4. Verarbeitung abwarten - begrenzt. Fehler beim Abfragen sind kein Abbruchgrund. */
  const versuche = Math.max(1, zahlEnv(env.VU_REEL_POLL_TRIES, 2));
  let zustand = null;
  for (let i = 0; i < versuche; i += 1) {
    const st = await mediaContainerStatus(ctx, { containerId, accessToken: record.pageAccessToken });
    zustand = st.ok ? st.data : null;
    if (zustand && (zustand.statusCode === "FINISHED" || zustand.statusCode === "ERROR" || zustand.statusCode === "EXPIRED")) break;
    if (i < versuche - 1 && warteMs) await sleep(warteMs);
  }
  /* Die Pruefung ist zu Ende: die Sperre faellt, damit der naechste Druck sofort fortsetzen kann. */
  await settleClaim(env, contentId, { leaseUntil: null, now: beginn });
  if (zustand && (zustand.statusCode === "ERROR" || zustand.statusCode === "EXPIRED")) {
    const grund = redactText(String(zustand.status || zustand.statusCode)).slice(0, 300);
    await settleClaim(env, contentId, { state: "FAILED", stage: "containerStatus",
      error: { reason: "containerNotReady", status: zustand.statusCode, detail: grund }, now: beginn });
    await removePendingReel(env, contentId);
    return json({ error: "containerNotReady", stage: "containerStatus", status: zustand.statusCode, detail: grund,
      published: false, contentId,
      message: "Meta hat das Video abgelehnt oder die Verarbeitung ist abgelaufen. Es wurde nichts veroeffentlicht." }, 502);
  }
  if (!zustand || zustand.statusCode !== "FINISHED") {
    return json({ published: false, processing: true, state: "PROCESSING", contentId, containerId,
      status: zustand ? zustand.statusCode : null,
      message: "Meta verarbeitet das Video noch. Derselbe Aufruf setzt die Verarbeitung fort; es entsteht kein zweiter Beitrag." }, 202);
  }

  /* 5. Freigabe bei Meta - derselbe Schritt wie im Hintergrundlauf (Sperre, Vorab-Marker, Abgleich). */
  const v = await reelVeroeffentlichen(env, ctx, record, contentId, containerId);
  if (v.art === "BUSY") {
    return json({ published: false, processing: true, busy: true, state: "PROCESSING", contentId, containerId, status: "FINISHED",
      message: "Die Veroeffentlichung dieses Reels laeuft gerade (Hintergrundlauf). Es entsteht kein zweiter Beitrag." }, 202);
  }
  if (v.art === "ZU_OFT") {
    return json({ error: "publishAttemptsExhausted", stage: "reelPublishing", published: false, uncertain: true, contentId,
      message: "Die Freigabe bei Meta wurde mehrfach versucht. Ob ein Reel entstanden ist, ist NICHT sicher - im Konto nachsehen." }, 502);
  }
  if (v.art === "FEHLER") {
    return json({ error: v.freigabe.reason, stage: "publish", meta: v.fehler, published: false, uncertain: true, contentId,
      message: "Die Freigabe schlug fehl. Ob ein Reel entstanden ist, ist NICHT sicher - der Hintergrundlauf gleicht das mit Meta ab, " +
        "bevor er es erneut versucht." }, 502);
  }
  await removePendingReel(env, contentId);
  const claim = v.claim;
  const geprueft = v.geprueft;
  return json({
    published: true, idempotent: Boolean(v.schon), contentId, mediaType: "REELS", via: "APPROVAL", approval: genehmigung,
    mediaId: claim.mediaId, permalink: claim.permalink, containerId,
    timestamp: geprueft && geprueft.ok ? geprueft.data.timestamp : null, account: record.instagramUsername,
    verified: Boolean(geprueft && geprueft.ok)
  }, (geprueft ? geprueft.ok : claim.verified) ? 200 : 207);
}

/* =====================================================================
   REELS IM HINTERGRUND

   Warum es das gibt: das Veroeffentlichen eines Reels dauert Minuten (Meta verarbeitet das Video).
   Eine Anfrage vom Telefon, die so lange offen bleibt, geht verloren - Seite verlassen, Funkloch,
   gesperrter Bildschirm. Deshalb tut die Anfrage nur den kurzen Teil (Video pruefen, EINEN Container
   anlegen, Anspruch festhalten) und traegt das Reel in die Liste der wartenden ein. Den Rest macht der
   Cron-Lauf (scheduled, alle fuenf Minuten) aus dem gespeicherten Anspruch: Status bei Meta lesen, nach FINISHED
   einmal freigeben, abgleichen, Entscheidung nachtragen.

   Was dabei nie passiert:
     - ein zweiter Container (der Hintergrundlauf legt keinen an; es gibt nur den im Anspruch),
     - eine Freigabe ohne Owner-Freigabe (der Anspruch entsteht nur ueber die Freigabe im Approval Center),
     - ein blindes Wiederholen: vor jedem weiteren media_publish wird der Containerstatus bei Meta gelesen;
       steht er auf PUBLISHED, wird das Medium im Konto gesucht, statt noch einmal zu senden.
   Die Grenzen sind fest: 45 Minuten Fenster, hoechstens 3 Freigabe-Versuche mit mindestens 90 s Abstand.
   ===================================================================== */

const REEL_WINDOW_MIN_DEFAULT = 45;
const REEL_PUBLISH_MAX = 3;
const REEL_PUBLISH_GAP_MS = 90_000;
const REEL_CRON_MAX = 3;

/**
 * Die Freigabe bei Meta (media_publish) - der EINZIGE Ort, der sie aufruft.
 * Vorher wird festgehalten, dass der Aufruf stattfindet (uncertain, Zaehler, Zeit, Sperre): bricht der
 * Worker mittendrin ab, steht der Zustand als OFFEN da und wird abgeglichen statt wiederholt.
 */
async function reelVeroeffentlichen(env, ctx, record, contentId, containerId) {
  const jetzt = Date.now();
  const c = await readClaim(env, contentId);
  if (c && c.state === "PUBLISHED") return { art: "PUBLISHED", claim: c, schon: true, geprueft: null };
  if (c && c.publishLeaseUntil && Date.parse(c.publishLeaseUntil) > jetzt) return { art: "BUSY" };
  const bisher = (c && c.publishAttempts) || 0;
  if (bisher >= REEL_PUBLISH_MAX) return { art: "ZU_OFT", versuche: bisher };
  const iso = new Date(jetzt).toISOString();
  await settleClaim(env, contentId, { state: "IN_FLIGHT", stage: "reelPublishing", uncertain: true,
    publishAttempts: bisher + 1, publishAttemptAt: iso, publishLeaseUntil: new Date(jetzt + REEL_PUBLISH_GAP_MS).toISOString(), now: iso });

  const freigabe = await publishMediaContainer(ctx, { instagramAccountId: record.instagramAccountId,
    accessToken: record.pageAccessToken, containerId });
  if (!freigabe.ok) {
    const fehler = metaFehlerdaten(freigabe, env);
    await settleClaim(env, contentId, { state: "IN_FLIGHT", stage: "reelPublishing", error: fehler, uncertain: true,
      publishLeaseUntil: null, now: iso });
    return { art: "FEHLER", freigabe, fehler };
  }
  const geprueft = await verifyMedia(ctx, { mediaId: freigabe.data.mediaId, accessToken: record.pageAccessToken });
  const claim = await settleClaim(env, contentId, { state: "PUBLISHED", stage: "verify", mediaId: freigabe.data.mediaId,
    permalink: geprueft.ok ? geprueft.data.permalink : null, verified: geprueft.ok, uncertain: false, error: null,
    publishLeaseUntil: null, now: iso });
  return { art: "PUBLISHED", claim, geprueft };
}

async function reelEntscheidungVeroeffentlicht(env, candidateId, claim) {
  const d = await readDecision(env, candidateId);
  if (!d || d.published) return;
  await settleDecision(env, candidateId, { published: true, mediaId: claim.mediaId || null, permalink: claim.permalink || null,
    publishedAt: new Date().toISOString(), lastError: null });
}

async function reelEntscheidungZustand(env, candidateId, zustand) {
  const d = await readDecision(env, candidateId);
  if (!d || d.published || d.lastError === zustand) return;
  await settleDecision(env, candidateId, { published: false, lastError: zustand });
}

/** Meta sagt PUBLISHED: das Medium im Konto suchen, statt noch einmal zu senden. */
async function reelAbgleichen(env, ctx, record, claim, candidateId) {
  const liste = await listMedia(ctx, { instagramAccountId: record.instagramAccountId, pageAccessToken: record.pageAccessToken, limit: 10 });
  const seit = (Date.parse(claim.claimedAt) || Date.now()) - 120_000;
  const schlange = await readQueue(env);
  const karte = schlange && schlange.items.find((i) => i.candidateId === candidateId);
  const caption = karte && karte.payload ? String(karte.payload.caption || "") : null;
  const treffer = liste.ok && liste.data && Array.isArray(liste.data.data)
    ? liste.data.data.filter((m) => (m.media_product_type === "REELS" || m.media_type === "VIDEO") && Date.parse(m.timestamp) >= seit &&
        (caption === null || String(m.caption || "") === caption))
    : [];
  if (treffer.length === 1) {
    const m = treffer[0];
    const gesetzt = await settleClaim(env, claim.contentId, { state: "PUBLISHED", stage: "reconciled", mediaId: String(m.id),
      permalink: m.permalink || null, verified: true, uncertain: false, error: null, publishLeaseUntil: null });
    await reelEntscheidungVeroeffentlicht(env, candidateId, gesetzt);
    return { ergebnis: "ABGEGLICHEN_VEROEFFENTLICHT", entfernen: true };
  }
  await settleClaim(env, claim.contentId, { uncertain: true, stage: "reconciled",
    error: { reason: treffer.length ? "reconcileAmbiguous" : "reconcileNoMedia",
      message: "Meta meldet den Container als PUBLISHED, das Medium ist im Konto nicht eindeutig zu finden." } });
  await reelEntscheidungZustand(env, candidateId, "PUBLISH_UNCERTAIN");
  return { ergebnis: "ABGLEICH_OFFEN", entfernen: true };
}

/** Ein Schritt fuer EIN wartendes Reel. Gibt zurueck, ob es von der Liste genommen werden kann. */
async function reelHintergrundSchritt(env, contentId) {
  const jetzt = Date.now();
  const claim = await readClaim(env, contentId);
  if (!claim) return { ergebnis: "KEIN_ANSPRUCH", entfernen: true };
  const candidateId = (claim.approval && claim.approval.candidateId) || reelIdAus(contentId);

  if (claim.state === "PUBLISHED") {
    await reelEntscheidungVeroeffentlicht(env, candidateId, claim);
    return { ergebnis: "SCHON_VEROEFFENTLICHT", entfernen: true };
  }
  if (claim.state !== "IN_FLIGHT" || !claim.containerId) {
    if (claim.state === "FAILED") await reelEntscheidungZustand(env, candidateId, "META_PUBLISH_FAILED");
    return { ergebnis: "ENDZUSTAND", entfernen: true };
  }
  const fenster = zahlEnv(env.VU_REEL_WINDOW_MIN, REEL_WINDOW_MIN_DEFAULT) * 60_000;
  if (jetzt - (Date.parse(claim.claimedAt) || jetzt) > fenster) {
    await reelEntscheidungZustand(env, candidateId, claim.uncertain ? "PUBLISH_UNCERTAIN" : "REEL_PROCESSING");
    return { ergebnis: "FENSTER_ABGELAUFEN", entfernen: true };
  }
  if (claim.publishLeaseUntil && Date.parse(claim.publishLeaseUntil) > jetzt) return { ergebnis: "BESETZT" };
  if (claim.publishAttemptAt && jetzt - Date.parse(claim.publishAttemptAt) < REEL_PUBLISH_GAP_MS) return { ergebnis: "ABSTAND" };

  const record = await readConnection(env);
  if (!record) return { ergebnis: "NICHT_VERBUNDEN" };
  if (!isAllowedTarget({ instagramAccountId: record.instagramAccountId, instagramUsername: record.instagramUsername }, allowedTargets(env))) {
    await reelEntscheidungZustand(env, candidateId, "NOT_PUBLISHABLE");
    return { ergebnis: "ZIEL_NICHT_ERLAUBT", entfernen: true };
  }

  const ctx = graphContext(env);
  const st = await mediaContainerStatus(ctx, { containerId: claim.containerId, accessToken: record.pageAccessToken });
  if (!st.ok) {
    if (st.metaCode === 190 || st.metaType === "OAuthException") {
      await reelEntscheidungZustand(env, candidateId, "AUTH_EXPIRED");
      return { ergebnis: "AUTH_ABGELAUFEN", entfernen: true };
    }
    return { ergebnis: "STATUS_FEHLER" };      // vorubergehend: naechster Lauf, solange das Fenster offen ist
  }
  const code = st.data.statusCode;
  if (code === "ERROR" || code === "EXPIRED") {
    await settleClaim(env, contentId, { state: "FAILED", stage: "containerStatus", publishLeaseUntil: null,
      error: { reason: "containerNotReady", status: code, detail: redactText(String(st.data.status || code)).slice(0, 300) } });
    await reelEntscheidungZustand(env, candidateId, "META_PUBLISH_FAILED");
    return { ergebnis: "CONTAINER_ABGELEHNT", entfernen: true };
  }
  if (code === "PUBLISHED") return await reelAbgleichen(env, ctx, record, claim, candidateId);
  if (code !== "FINISHED") return { ergebnis: "IN_ARBEIT" };

  const v = await reelVeroeffentlichen(env, ctx, record, contentId, claim.containerId);
  if (v.art === "PUBLISHED") {
    await reelEntscheidungVeroeffentlicht(env, candidateId, v.claim);
    return { ergebnis: "VEROEFFENTLICHT", entfernen: true };
  }
  if (v.art === "BUSY") return { ergebnis: "BESETZT" };
  if (v.art === "ZU_OFT") {
    await reelEntscheidungZustand(env, candidateId, "PUBLISH_UNCERTAIN");
    return { ergebnis: "VERSUCHE_ERSCHOEPFT", entfernen: true };
  }
  return { ergebnis: "VERSUCH_FEHLGESCHLAGEN" };   // bleibt wartend: der naechste Lauf gleicht zuerst ab
}

/** Der Cron-Lauf. Im Leerlauf kostet er eine KV-Leseoperation und beruehrt nichts anderes. */
async function verarbeiteWartendeReels(env) {
  if (!env.VU_SOCIAL_KV) return { geprueft: 0 };
  const liste = await readPendingReels(env);
  if (!liste.length) return { geprueft: 0 };
  const ergebnisse = [];
  for (const eintrag of liste.slice(0, REEL_CRON_MAX)) {
    let r;
    try { r = await reelHintergrundSchritt(env, eintrag.contentId); }
    catch (err) { r = { ergebnis: "AUSNAHME" }; }
    ergebnisse.push({ contentId: eintrag.contentId, ergebnis: r.ergebnis });
    if (r.entfernen) { try { await removePendingReel(env, eintrag.contentId); } catch (err) { /* naechster Lauf */ } }
  }
  /* Nur Kennungen und Ergebnisnamen - nie Token, Adressen oder Texte. */
  console.log(JSON.stringify({ reelHintergrund: ergebnisse }));
  return { geprueft: ergebnisse.length, ergebnisse };
}

/* =====================================================================
   STORIES — VORBEREITEN, AUSLIEFERN, VEROEFFENTLICHEN

   Ablauf wie beim Reel (jeder Schritt bricht VOR der Veroeffentlichung ab):
     prepare   POST /social/story/prepare     Admin: JPEG-Bytes annehmen, messen,
                                              im Worker ablegen, Karte in die Schlange
     freigabe  Owner im Approval Center       sieht alle Story-Bilder, gibt frei
     publish   Freigabe -> publishCore        Anspruch, jedes Bild erneut gegen den
                                              Abdruck, je Bild Container + Freigabe

   Die Bilder liegen im Worker (KV) und werden unter
   /social/story/asset/<token>/<n>.jpg oeffentlich ausgeliefert: Meta holt sie
   dort ab, ohne auf eine Pages-Auslieferung zu warten. Das Token ist zufaellig;
   vor der Vorbereitung kennt niemand die Adresse.

   Mehrere Bilder sind bei Instagram mehrere Story-Beitraege. Scheitert Bild 2,
   ist Bild 1 schon oeffentlich - der Anspruch haelt fest, welche Bilder
   entstanden sind, und ein zweiter Versuch sendet nichts doppelt (der
   Anspruch sperrt ihn).
   ===================================================================== */
const STORY_ASSET_RE = /^\/social\/story\/asset\/([a-f0-9]{32})\/([1-9]|10)\.jpg$/;
const STORY_MAX_BYTES = 8 * 1024 * 1024;
const STORY_MAX_FRAMES = 10;

function storyIdAus(contentId) {
  return "cand_story_" + String(contentId).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

function basisAdresse(env) {
  return String(env.PUBLIC_BASE_URL || "").replace(/\/+$/, "");
}

/* Ein fetch, der die EIGENEN Story-Adressen aus dem Speicher beantwortet. Ein Worker
   kann sich ueber seine eigene Domain nicht zuverlaessig selbst abrufen; die Bytes,
   die Meta gleich holt, sind dieselben, die hier gelesen werden. */
function storyFetch(env, fallback) {
  const basis = basisAdresse(env);
  return async (adresse, init) => {
    let treffer = null;
    try {
      const u = new URL(String(adresse));
      if (basis && u.origin === new URL(basis).origin) treffer = u.pathname.match(STORY_ASSET_RE);
    } catch (err) { treffer = null; }
    if (!treffer) return (fallback || fetch)(adresse, init);
    const bytes = await readStoryAsset(env, treffer[1], Number(treffer[2]));
    if (!bytes) return new Response("", { status: 404 });
    return new Response(bytes, { status: 200, headers: { "content-type": "image/jpeg" } });
  };
}

/* Oeffentlich und nur lesend: genau die abgelegten Bytes, sonst 404. */
async function handleStoryAsset(path, env) {
  const m = path.match(STORY_ASSET_RE);
  if (!m) return new Response("Not found", { status: 404 });
  const bytes = await readStoryAsset(env, m[1], Number(m[2]));
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(bytes, { status: 200, headers: {
    "content-type": "image/jpeg", "content-length": String(bytes.byteLength),
    "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" } });
}

function ausBase64(text) {
  const bin = atob(String(text || "").replace(/\s+/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function handleStoryPrepare(request, url, env) {
  const gate = requireAdmin(request, url, env);
  if (!gate.ok) return gate.response;

  let body = {};
  try { body = await request.json(); } catch (err) { body = {}; }
  const contentId = String((body && body.contentId) || "").trim();
  const frames = Array.isArray(body && body.frames) ? body.frames : [];

  if (!contentId || !/^[A-Za-z0-9_.:-]{3,80}$/.test(contentId)) {
    return json({ error: "contentIdInvalid", prepared: false,
      message: "contentId: 3-80 Zeichen aus A-Z a-z 0-9 _ . : -" }, 400);
  }
  if (!frames.length || frames.length > STORY_MAX_FRAMES) {
    return json({ error: "framesInvalid", prepared: false,
      message: "Eine Story braucht 1 bis " + STORY_MAX_FRAMES + " Bilder." }, 400);
  }
  if (!env.VU_SOCIAL_KV) return json({ error: "noStorage", prepared: false }, 503);
  if (!basisAdresse(env)) return json({ error: "publicBaseUrlMissing", prepared: false }, 500);

  const claim = await readClaim(env, contentId);
  if (claim) {
    return json({ error: claim.state === "PUBLISHED" ? "alreadyPublished" : "claimExists", prepared: false,
      message: "Zu diesem Inhaltsobjekt gab es schon einen Sendeversuch. Eine neue Story braucht eine neue contentId." }, 409);
  }

  const gemessen = [];
  for (let i = 0; i < frames.length; i += 1) {
    let bytes;
    try { bytes = ausBase64(frames[i] && frames[i].jpegBase64); } catch (err) { bytes = new Uint8Array(0); }
    if (!(bytes.length > 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF)) {
      return json({ error: "frameNotJpeg", frame: i + 1, prepared: false,
        message: "Bild " + (i + 1) + " ist kein JPEG. Instagram nimmt fuer Stories JPEG." }, 400);
    }
    if (bytes.length > STORY_MAX_BYTES) {
      return json({ error: "frameTooLarge", frame: i + 1, prepared: false,
        message: "Bild " + (i + 1) + " ist groesser als 8 MB." }, 400);
    }
    const masse = jpegMasse(bytes);
    if (!masse) {
      return json({ error: "frameDimensionsUnknown", frame: i + 1, prepared: false,
        message: "Die Masse von Bild " + (i + 1) + " lassen sich nicht lesen." }, 400);
    }
    const titel = frames[i] && typeof frames[i].label === "string" ? frames[i].label.slice(0, 120) : null;
    /* Quelle (Artikel-/Briefing-Adresse): damit die naechste Story weiss, was schon lief. */
    const quelle = frames[i] && typeof frames[i].source === "string" && /^https:\/\/[^\s]{1,300}$/.test(frames[i].source)
      ? frames[i].source : null;
    gemessen.push({ bytes, masse, sha256: await bytesAbdruck(bytes), titel, quelle });
  }

  const zufall = new Uint8Array(16);
  crypto.getRandomValues(zufall);
  const token = Array.from(zufall).map((b) => b.toString(16).padStart(2, "0")).join("");
  const urls = [];
  for (let i = 0; i < gemessen.length; i += 1) {
    await putStoryAsset(env, token, i + 1, gemessen[i].bytes);
    urls.push(basisAdresse(env) + "/social/story/asset/" + token + "/" + (i + 1) + ".jpg");
  }

  const abdruck = await contentHash({ contentId, imageUrl: urls[0], imageUrls: urls, caption: "", mediaType: "STORIES" });
  const jetzt = new Date().toISOString();
  const slides = urls.map((u, i) => ({ url: u, zustand: "ASSET_PUBLICLY_REACHABLE",
    sha256: gemessen[i].sha256, dimensions: gemessen[i].masse, sizeBytes: gemessen[i].bytes.length }));
  const hochkant = gemessen.every((g) => g.masse.height > g.masse.width);
  const item = {
    candidateId: storyIdAus(contentId),
    version: 1, state: "AWAITING_OWNER", createdAt: jetzt,
    payload: { kind: "STORY", contentId, imageUrl: urls[0], imageUrls: urls, videoUrl: null, caption: "" },
    contentHash: abdruck,
    carousel: null,
    storyFrames: gemessen.map((g, i) => ({ url: urls[i], titel: g.titel, quelle: g.quelle })),
    text: { captionBase: null, hashtags: [], hashtagSatz: "Eine Story hat keinen Text und keine Hashtags." },
    asset: {
      zustand: "ASSET_PUBLICLY_REACHABLE", grund: null, erreichbar: true, url: urls[0],
      sha256: slides[0].sha256, dimensions: slides[0].dimensions, slides,
      satz: urls.length + (urls.length === 1 ? " Story-Bild" : " Story-Bilder") + " (JPEG, " +
        slides[0].dimensions.width + "x" + slides[0].dimensions.height + ") liegen im Worker. " +
        "Gesendet werden genau diese Bytes.",
      gemessenAm: jetzt
    },
    anzeige: { thema: typeof body.title === "string" ? body.title.slice(0, 160) : null, hook: null,
      familie: null, familieBasis: null, kernfrage: null, format: "STORY",
      bildform: null, storyRichtung: null, hookStrategie: null, visualStrategie: null, modus: null,
      modusGrund: null, geplanteStundeUtc: null, zeitGrund: null, strategieVersion: null },
    guete: null,
    warum: { thema: null, einstieg: null, visual: null }
  };
  await putReelItem(env, item);

  return json({
    prepared: true, published: false, candidateId: item.candidateId, contentId,
    frames: urls.length, imageUrls: urls, contentHash: abdruck,
    warnings: hochkant ? [] : ["FRAME_NOT_PORTRAIT"],
    approvalUrl: basisAdresse(env) + "/approval/" + item.candidateId,
    message: "Die Story liegt im Approval Center zur Freigabe. Es wurde NICHTS veroeffentlicht."
  }, 201);
}

/* =====================================================================
   STORY FREIGEBEN AUS DEM CHAT

   POST /social/story/approve   [Admin]   {candidateId, contentHash}

   Der Owner sieht die Story-Bilder im Claude-Chat und sagt "freigeben".
   Claude startet daraufhin den Workflow, der diesen Endpunkt ruft. Es ist
   DERSELBE Kern wie der Knopf im Approval Center (freigebenUndSenden):
   Entscheidung eintragen, Abdruck nachrechnen, Bilder gegen ihre sha256
   pruefen, ueber publishCore senden, kein zweiter Beitrag beim zweiten Ruf.
   `contentHash` ist der Abdruck aus der Vorbereitung - also der Fassung,
   deren Bilder der Owner gesehen hat. Passt er nicht: nichts wird gesendet.
   Nur Stories: Beitraege mit Text bleiben beim Approval Center.
   ===================================================================== */
/* =====================================================================
   WAS SCHON IN EINER STORY LIEF

   GET /social/story/posted   [Admin]

   Drei Storys am Tag (Owner 15.12.2026: morgens Briefing, mittags und abends
   News) - jede nimmt nur, was noch in keiner veroeffentlichten Story war.
   Quelle ist der Anspruch: nur PUBLISHED zaehlt. Liefert je Bild Titel und
   Quelle (Adresse), aeltere Storys ohne Quelle nur den Titel.
   ===================================================================== */
async function handleStoryPosted(env) {
  const items = (await readReelItems(env)).filter((i) => i && i.payload && i.payload.kind === "STORY");
  const posted = [];
  for (const i of items) {
    const claim = await readClaim(env, i.payload.contentId);
    if (!claim || claim.state !== "PUBLISHED") continue;
    for (const f of (Array.isArray(i.storyFrames) ? i.storyFrames : [])) {
      posted.push({ contentId: i.payload.contentId, titel: f.titel || null, quelle: f.quelle || null,
        publishedAt: claim.settledAt || null });
    }
  }
  return json({ posted, stories: new Set(posted.map((p) => p.contentId)).size });
}

async function handleStoryApprove(request, env) {
  let body;
  try { body = await request.json(); } catch (err) { return json({ error: "invalidJson" }, 400); }
  const candidateId = String((body && body.candidateId) || "").trim();
  const hash = String((body && body.contentHash) || "").trim().toLowerCase();
  if (!/^cand_story_[A-Za-z0-9_.-]{1,120}$/.test(candidateId)) {
    return json({ error: "invalidCandidateId", published: false }, 400);
  }
  if (!/^[a-f0-9]{64}$/.test(hash)) return json({ error: "invalidContentHash", published: false }, 400);

  const r = await freigebenUndSenden(candidateId, hash, env,
    { publish: publishCore, decidedBy: "owner-chat", nurArt: "STORY" });
  if (r.entscheidung) {
    const e = r.entscheidung;
    return json({ candidateId, published: !!e.published, alreadyDecided: !!r.schonEntschieden,
      decision: e.decision || null, mediaId: e.mediaId || null, permalink: e.permalink || null,
      lastError: e.lastError || null }, e.published ? 200 : (r.schonEntschieden ? 409 : 502));
  }
  const status = r.zustand === "STALE_CANDIDATE" ? 409 : (r.zustand === "NOT_PUBLISHABLE" ? 400 : 502);
  return json({ candidateId, published: false, error: r.zustand }, status);
}

async function storyVeroeffentlichen(env, ctx, record, auftrag) {
  const { contentId, urls, body, erwartetesBild, genehmigung, beginn } = auftrag;
  const holen = storyFetch(env, ctx.fetchImpl);
  const erwartet = Array.isArray(body && body.assetSlides) ? body.assetSlides
    : (body && body.approval && Array.isArray(body.approval.assetSlides) ? body.approval.assetSlides : []);

  /* Erst ALLE Bilder pruefen, dann das erste senden: ein kaputtes Bild 3 soll
     nicht erst auffallen, wenn Bild 1 und 2 schon oeffentlich sind. */
  for (let i = 0; i < urls.length; i += 1) {
    const e = erwartet.find((x) => x && x.url === urls[i]) || (i === 0 ? erwartetesBild : {});
    const b = await pruefeBild(urls[i], holen,
      { sha256: e.sha256 ? String(e.sha256).toLowerCase() : null, dimensions: e.dimensions || null });
    if (!b.ok) {
      await settleClaim(env, contentId, { state: "FAILED", stage: "imageCheck",
        error: { reason: b.reason, message: b.message, slide: i + 1 }, now: beginn });
      return json({ error: b.reason, message: "Story-Bild " + (i + 1) + ": " + b.message,
        stage: "imageCheck", slide: i + 1, published: false, contentId,
        expectedSha256: b.expectedSha256 || null, actualSha256: b.actualSha256 || null }, 400);
    }
  }

  const fertig = [];
  for (let i = 0; i < urls.length; i += 1) {
    const container = await createStoryContainer(ctx, { instagramAccountId: record.instagramAccountId,
      accessToken: record.pageAccessToken, imageUrl: urls[i] });
    if (!container.ok) {
      const fehler = metaFehlerdaten(container, env);
      await settleClaim(env, contentId, { state: "FAILED", stage: "createContainer", storyFrames: fertig,
        error: Object.assign({ slide: i + 1 }, fehler), now: beginn });
      return json({ error: container.reason, stage: "createContainer", slide: i + 1, meta: fehler,
        published: false, partial: fertig.length, storyFrames: fertig, contentId }, 502);
    }
    let zustand = null;
    for (let t = 0; t < CONTAINER_TRIES; t += 1) {
      const s = await mediaContainerStatus(ctx, { containerId: container.data.containerId,
        accessToken: record.pageAccessToken });
      zustand = s.ok ? s.data : null;
      if (!zustand || zustand.statusCode === "FINISHED" || zustand.statusCode === null) break;
      if (zustand.statusCode === "ERROR" || zustand.statusCode === "EXPIRED") break;
    }
    if (zustand && (zustand.statusCode === "ERROR" || zustand.statusCode === "EXPIRED")) {
      await settleClaim(env, contentId, { state: "FAILED", stage: "containerStatus", storyFrames: fertig,
        error: { reason: "containerNotReady", status: zustand.statusCode, slide: i + 1 }, now: beginn });
      return json({ error: "containerNotReady", stage: "containerStatus", slide: i + 1,
        status: zustand.statusCode, published: false, partial: fertig.length, storyFrames: fertig, contentId,
        message: "Der Container fuer Story-Bild " + (i + 1) + " ist nicht freigabefaehig." }, 502);
    }
    let freigabe = await publishMediaContainer(ctx, { instagramAccountId: record.instagramAccountId,
      accessToken: record.pageAccessToken, containerId: container.data.containerId });
    if (!freigabe.ok) {
      /* Meta meldet bei media_publish manchmal einen Fehler, obwohl das Bild schon online ist
         (23.12.2026: alle 6 Folien standen, der Lauf meldete PUBLISH_UNCERTAIN). Erst den
         Container fragen: PUBLISHED heisst, das Bild steht - weiter ohne zweiten Versand.
         FINISHED heisst, es ist sicher noch nicht veroeffentlicht - genau ein zweiter Versuch. */
      const nach = await mediaContainerStatus(ctx, { containerId: container.data.containerId,
        accessToken: record.pageAccessToken });
      const code = nach.ok ? nach.data.statusCode : null;
      if (code === "PUBLISHED") {
        fertig.push({ slide: i + 1, mediaId: null, containerId: container.data.containerId, recovered: true });
        await settleClaim(env, contentId, { state: "IN_FLIGHT", stage: "story", storyFrames: fertig, now: beginn });
        continue;
      }
      if (code === "FINISHED") {
        freigabe = await publishMediaContainer(ctx, { instagramAccountId: record.instagramAccountId,
          accessToken: record.pageAccessToken, containerId: container.data.containerId });
      }
    }
    if (!freigabe.ok) {
      const fehler = metaFehlerdaten(freigabe, env);
      await settleClaim(env, contentId, { state: "IN_FLIGHT", stage: "publish", storyFrames: fertig,
        error: Object.assign({ slide: i + 1 }, fehler), uncertain: true, now: beginn });
      return json({ error: freigabe.reason, stage: "publish", slide: i + 1, meta: fehler,
        published: false, uncertain: true, partial: fertig.length, storyFrames: fertig, contentId,
        message: "Die Freigabe von Story-Bild " + (i + 1) + " schlug fehl. Ob es entstanden ist, ist NICHT " +
          "sicher - vor einem zweiten Versuch im Konto nachsehen." }, 502);
    }
    fertig.push({ slide: i + 1, mediaId: freigabe.data.mediaId, containerId: container.data.containerId });
    await settleClaim(env, contentId, { state: "IN_FLIGHT", stage: "story", storyFrames: fertig, now: beginn });
  }

  const ersteId = (fertig.find((f) => f.mediaId) || {}).mediaId || null;
  const geprueft = ersteId
    ? await verifyMedia(ctx, { mediaId: ersteId, accessToken: record.pageAccessToken })
    : { ok: false, reason: "noMediaId" };
  const claim = await settleClaim(env, contentId, { state: "PUBLISHED", stage: "verify", storyFrames: fertig,
    mediaId: ersteId, permalink: geprueft.ok ? geprueft.data.permalink : null,
    verified: geprueft.ok, now: beginn });

  return json({
    published: true, idempotent: false, contentId, mediaType: "STORY",
    via: genehmigung ? "APPROVAL" : "AUTOPUBLISH", approval: genehmigung,
    mediaId: ersteId, mediaIds: fertig.map((f) => f.mediaId),
    permalink: claim.permalink, slides: fertig.length,
    timestamp: geprueft.ok ? geprueft.data.timestamp : null,
    account: record.instagramUsername, verified: geprueft.ok
  }, geprueft.ok ? 200 : 207);
}

async function publishCore(body, env) {
  /* REELS laufen ueber einen eigenen Pfad (publishReelCore): Video-Verarbeitung dauert Minuten und
     braucht einen fortsetzbaren Anspruch. Bild und Carousel bleiben unveraendert. */
  if (body && (body.videoUrl || body.mediaType === "REELS")) return await publishReelCore(body, env);
  /* STORIES: dieselben Tore wie Bild und Carousel (Freigabe, Abdruck, Anspruch, Bildpruefung),
     aber je Bild ein eigener Story-Container und eine eigene Freigabe bei Meta. */
  const istStory = Boolean(body && body.mediaType === "STORIES");
  const contentId = String((body && body.contentId) || "").trim();
  const imageUrl = String((body && body.imageUrl) || "").trim();
  const caption = String(body && body.caption === undefined ? "" : body.caption);
  /* CAROUSEL (Owner-Auftrag "WORK OWNS THE POST", 29.09.): mehrere
     Slides sind EIN Beitrag. Die erste Adresse ist imageUrl; der Abdruck
     deckt alle Slides ab (redact.js::contentHash). */
  const imageUrls = (body && Array.isArray(body.imageUrls) && body.imageUrls.length > 1)
    ? body.imageUrls.map((u) => String(u || "").trim()) : null;
  if (imageUrls && (imageUrls[0] !== imageUrl || imageUrls.some((u) => !u))) {
    return json({ error: "carouselMismatch", published: false,
      message: "imageUrls[0] muss imageUrl sein und keine Slide-Adresse darf leer sein." }, 400);
  }
  if (imageUrls && imageUrls.length > 10) {
    return json({ error: "carouselTooLong", published: false,
      message: "Ein Instagram-Carousel hat hoechstens 10 Slides." }, 400);
  }
  if (istStory && caption) {
    return json({ error: "storyWithCaption", published: false,
      message: "Eine Story hat keinen Text. Gesendet wuerde etwas anderes als freigegeben." }, 400);
  }

  /* -------------------------------------------------------------------
     WAS DER OWNER GESEHEN HAT — ALS ABDRUCK, NICHT ALS ADRESSE

     `approval.contentHash` deckt contentId, Bildadresse und Caption ab.
     Er beweist, dass der TEXT und die ADRESSE seit der Freigabe
     unveraendert sind. Ueber die Datei hinter der Adresse sagt er
     nichts - eine Zeichenkette kann keine Bytes bezeugen.

     Deshalb reist der Byte-Abdruck getrennt mit. Fehlt er, prueft
     pruefeBild nur Erreichbarkeit und Form; liegt er vor, prueft es
     unmittelbar vor der Sendung, ob dort noch dasselbe Bild liegt. */
  const erwartetesBild = {
    sha256: String((body && body.assetSha256) ||
      (body && body.approval && body.approval.assetSha256) || "").trim().toLowerCase() || null,
    dimensions: (body && body.assetDimensions) ||
      (body && body.approval && body.approval.assetDimensions) || null
  };

  /* ---------------------------------------------------------------------
     DIE ZWEI ERLAUBNISSE

     Es gibt genau zwei Gruende, warum dieser Endpunkt etwas
     veroeffentlichen darf, und sie sind NICHT dasselbe:

       AUTOPUBLISH   Das System darf von sich aus senden. Ein Schalter in
                     der Umgebung, heute aus, und seine Freigabe ist eine
                     eigene Owner-Entscheidung.

       APPROVAL      Ein Mensch hat GENAU DIESEN Beitrag freigegeben.
                     Kein Schalter, sondern eine Aussage ueber einen
                     Inhalt — und sie gilt nur fuer ihn.

     Die zweite als "Autopublish mit Extraschritt" zu bauen waere der
     Fehler, den dieser Block verhindert: dann haette ein gesetzter
     Schalter irgendwann jede Freigabe ersetzt. Beide Wege fuehren zur
     selben Veroeffentlichung, aber sie werden getrennt geprueft und
     getrennt protokolliert.
     --------------------------------------------------------------------- */
  const autopublish = String(env.VU_SOCIAL_AUTOPUBLISH || "").toLowerCase() === "on";
  const approval = (body && body.approval && typeof body.approval === "object")
    ? body.approval : null;

  let genehmigung = null;
  if (approval) {
    const gewuenscht = String(approval.contentHash || "").trim().toLowerCase();
    if (!gewuenscht) {
      return json({ error: "approvalWithoutHash", published: false,
        message: "Eine Freigabe ohne Inhaltsabdruck gibt nichts frei. Sie koennte auf " +
          "jeden beliebigen Text angewendet werden." }, 400);
    }

    /* Nachgerechnet aus dem, was TATSAECHLICH gesendet werden soll —
       nicht aus dem, was die Freigabe behauptet. Eine Freigabe, die
       ihren eigenen Gegenstand mitbringt, prueft nichts. */
    const tatsaechlich = await contentHash({ contentId, imageUrl, imageUrls, caption,
      mediaType: istStory ? "STORIES" : undefined });

    if (tatsaechlich !== gewuenscht) {
      return json({
        error: "approvalMismatch", published: false,
        expectedHash: gewuenscht, actualHash: tatsaechlich,
        message: "Der freigegebene Inhalt und der zu sendende Inhalt sind nicht derselbe. " +
          "Es wurde nichts veroeffentlicht. Eine Aenderung nach der Freigabe braucht eine " +
          "neue Freigabe — das ist der Zweck des Abdrucks und kein Formfehler."
      }, 409);
    }

    genehmigung = {
      candidateId: approval.candidateId ? String(approval.candidateId) : null,
      approvedBy: approval.approvedBy ? String(approval.approvedBy) : null,
      approvedAt: approval.approvedAt ? String(approval.approvedAt) : null,
      contentHash: tatsaechlich
    };
  }

  if (!autopublish && !genehmigung) {
    return json({
      error: "publishingDisabled",
      message: "Veroeffentlichen ist global abgeschaltet (VU_SOCIAL_AUTOPUBLISH) und es " +
        "liegt keine Freigabe fuer diesen Inhalt vor. Dieser Endpunkt tut nichts.",
      published: false
    }, 403);
  }

  if (!contentId) {
    return json({ error: "contentIdRequired",
      message: "Ohne Kennung des Inhaltsobjekts gibt es nichts, worauf sich die " +
        "Einmaligkeit beziehen koennte.", published: false }, 400);
  }
  if (!imageUrl) {
    return json({ error: "imageUrlRequired",
      message: "Ohne Bild kein Bildbeitrag.", published: false }, 400);
  }

  const record = await readConnection(env);
  if (!record) {
    return json({ error: "notConnected",
      message: "Es besteht keine Verbindung. Es wurde nichts veroeffentlicht.",
      published: false }, 409);
  }

  /* Die Allowlist erneut, gegen den GESPEICHERTEN Datensatz — zwischen
     Verbinden und Veroeffentlichen kann sich die Konfiguration geaendert
     haben. */
  const erlaubt = allowedTargets(env);
  if (!isAllowedTarget({
    instagramAccountId: record.instagramAccountId,
    instagramUsername: record.instagramUsername
  }, erlaubt)) {
    return json({ error: "targetNotAllowed",
      message: "Das gespeicherte Konto steht nicht (mehr) auf der Ziel-Allowlist.",
      storedAccount: record.instagramUsername || record.instagramAccountId,
      allowed: erlaubt.beschreibung, published: false }, 403);
  }

  /* ---------------------------------------------------- DER ANSPRUCH */
  const beginn = new Date().toISOString();
  const angemeldet = await claimPublish(env, contentId, {
    now: beginn,
    /* Die Freigabe reist mit dem Anspruch. Wer spaeter fragt, warum
       dieser Beitrag entstand, bekommt die Antwort aus derselben Quelle
       wie die Medien-ID — und nicht aus einem zweiten Protokoll, das
       auch fehlen koennte. */
    approval: genehmigung,
    via: genehmigung ? "APPROVAL" : "AUTOPUBLISH"
  });

  if (!angemeldet.ok && angemeldet.reason === "noStorage") {
    return json({ error: "noStorage", message: angemeldet.message, published: false }, 503);
  }

  if (!angemeldet.ok) {
    const c = angemeldet.claim;
    if (c.state === "PUBLISHED") {
      /* Idempotenter Erfolg: derselbe Aufruf, dasselbe Ergebnis, kein
         zweiter Beitrag. */
      return json({
        published: true, idempotent: true, contentId,
        via: c.via || null, approval: c.approval || null,
        mediaId: c.mediaId, permalink: c.permalink,
        message: "Dieses Inhaltsobjekt wurde bereits veroeffentlicht. " +
          "Es entstand kein zweiter Beitrag."
      }, 200);
    }
    if (c.state === "IN_FLIGHT") {
      return json({
        error: "claimInFlight", published: false, contentId, claim: c,
        message: "Fuer dieses Inhaltsobjekt laeuft (oder lief) bereits ein Versuch, " +
          "angemeldet " + c.claimedAt + ". Ob dabei ein Beitrag entstanden ist, weiss " +
          "niemand ohne nachzusehen — deshalb wird hier NICHT erneut veroeffentlicht. " +
          "Im Konto nachsehen und den Anspruch aufloesen."
      }, 409);
    }
    return json({
      error: "claimFailedEarlier", published: false, contentId, claim: c,
      message: "Ein frueherer Versuch ist gescheitert. Der Anspruch bleibt bestehen, " +
        "damit eine Wiederholung eine Entscheidung ist und kein Reflex."
    }, 409);
  }

  /* ------------------------------------------------ DIE VEROEFFENTLICHUNG */
  const ctx = graphContext(env);

  if (istStory) {
    return await storyVeroeffentlichen(env, ctx, record, {
      contentId, urls: imageUrls || [imageUrl], body, erwartetesBild, genehmigung, beginn });
  }

  const bild = await pruefeBild(imageUrl, ctx.fetchImpl, erwartetesBild);
  if (!bild.ok) {
    await settleClaim(env, contentId, { state: "FAILED", stage: "imageCheck",
      error: { reason: bild.reason, message: bild.message }, now: beginn });
    return json({ error: bild.reason, message: bild.message, stage: "imageCheck",
      published: false, contentId,
      /* Bei einem Abdruck-Konflikt gehoeren beide Werte in die Antwort:
         "es hat sich etwas geaendert" ohne zu sagen was, ist keine
         Auskunft, sondern eine Ahnung. */
      expectedSha256: bild.expectedSha256 || null,
      actualSha256: bild.actualSha256 || null }, 400);
  }

  /* CAROUSEL: jede weitere Slide wird genauso geprueft wie die erste,
     BEVOR ein Container entsteht - eine kaputte Slide 3 soll nicht erst
     nach zwei angelegten Containern auffallen. */
  if (imageUrls) {
    const erwartet = Array.isArray(body && body.assetSlides) ? body.assetSlides
      : (body && body.approval && Array.isArray(body.approval.assetSlides) ? body.approval.assetSlides : []);
    for (let i = 1; i < imageUrls.length; i += 1) {
      const e = erwartet.find((x) => x && x.url === imageUrls[i]) || {};
      const b = await pruefeBild(imageUrls[i], ctx.fetchImpl,
        { sha256: e.sha256 ? String(e.sha256).toLowerCase() : null, dimensions: e.dimensions || null });
      if (!b.ok) {
        await settleClaim(env, contentId, { state: "FAILED", stage: "imageCheck",
          error: { reason: b.reason, message: b.message, slide: i + 1 }, now: beginn });
        return json({ error: b.reason, message: "Slide " + (i + 1) + ": " + b.message,
          stage: "imageCheck", slide: i + 1, published: false, contentId,
          expectedSha256: b.expectedSha256 || null, actualSha256: b.actualSha256 || null }, 400);
      }
    }
  }

  const container = imageUrls
    ? await carouselContainer(ctx, record, imageUrls, caption)
    : await createMediaContainer(ctx, {
      instagramAccountId: record.instagramAccountId,
      accessToken: record.pageAccessToken, imageUrl, caption
    });
  if (!container.ok) {
    const fehler = metaFehlerdaten(container, env);
    await settleClaim(env, contentId, { state: "FAILED", stage: "createContainer",
      error: fehler, now: beginn });
    return json({ error: container.reason, stage: "createContainer", meta: fehler,
      published: false, contentId }, 502);
  }

  let zustand = null;
  for (let i = 0; i < CONTAINER_TRIES; i += 1) {
    const s = await mediaContainerStatus(ctx, {
      containerId: container.data.containerId, accessToken: record.pageAccessToken });
    zustand = s.ok ? s.data : null;
    if (!zustand || zustand.statusCode === "FINISHED" || zustand.statusCode === null) break;
    if (zustand.statusCode === "ERROR" || zustand.statusCode === "EXPIRED") break;
  }
  if (zustand && (zustand.statusCode === "ERROR" || zustand.statusCode === "EXPIRED")) {
    await settleClaim(env, contentId, { state: "FAILED", stage: "containerStatus",
      error: { reason: "containerNotReady", status: zustand.statusCode }, now: beginn });
    return json({ error: "containerNotReady", stage: "containerStatus",
      status: zustand.statusCode, published: false, contentId,
      message: "Der Container ist nicht freigabefaehig. Es wurde nichts veroeffentlicht." }, 502);
  }

  const freigabe = await publishMediaContainer(ctx, {
    instagramAccountId: record.instagramAccountId,
    accessToken: record.pageAccessToken, containerId: container.data.containerId });

  if (!freigabe.ok) {
    /* Der Zustand ist OFFEN, nicht gescheitert. Nach media_publish weiss
       niemand ohne nachzusehen, ob etwas entstanden ist — und der
       Anspruch bleibt deshalb IN_FLIGHT und nicht FAILED. */
    const fehler = metaFehlerdaten(freigabe, env);
    await settleClaim(env, contentId, { state: "IN_FLIGHT", stage: "publish",
      error: fehler, uncertain: true, now: beginn });
    return json({ error: freigabe.reason, stage: "publish", meta: fehler,
      published: false, uncertain: true, contentId,
      message: "Die Freigabe schlug fehl. Ob ein Beitrag entstanden ist, ist NICHT sicher — " +
        "vor einem zweiten Versuch im Konto nachsehen." }, 502);
  }

  const geprueft = await verifyMedia(ctx, {
    mediaId: freigabe.data.mediaId, accessToken: record.pageAccessToken });

  const claim = await settleClaim(env, contentId, {
    state: "PUBLISHED", stage: "verify",
    mediaId: freigabe.data.mediaId,
    permalink: geprueft.ok ? geprueft.data.permalink : null,
    verified: geprueft.ok, now: beginn
  });

  return json({
    published: true, idempotent: false, contentId,
    /* Auf welchem der beiden Wege dieser Beitrag entstand. Wer spaeter
       fragt "wer wollte das", soll es nicht aus dem Fehlen eines
       Schalters erschliessen muessen. */
    via: genehmigung ? "APPROVAL" : "AUTOPUBLISH",
    approval: genehmigung,
    mediaId: freigabe.data.mediaId,
    permalink: claim.permalink,
    mediaType: geprueft.ok ? geprueft.data.mediaType : null,
    timestamp: geprueft.ok ? geprueft.data.timestamp : null,
    containerId: container.data.containerId,
    slides: imageUrls ? imageUrls.length : 1,
    account: record.instagramUsername,
    verified: geprueft.ok
  }, geprueft.ok ? 200 : 207);
}

/**
 * Die gemessene Leistung der eigenen Beitraege.
 *
 * -------------------------------------------------------------------------
 * WARUM DAS DIE WURZEL DES RUECKWEGS IST
 * -------------------------------------------------------------------------
 *
 * Der Kreislauf kann vorwaerts laufen, ohne je etwas gemessen zu haben:
 * Signale, Gelegenheiten, Strategie, Content, Pruefung. Zurueck kommt er
 * nur ueber Zahlen, die tatsaechlich erhoben wurden. Ohne diesen Endpunkt
 * bleibt "Leistung vergleichbarer Beitraege" fuer immer ungemessen, und
 * jede Strategie waere eine Meinung.
 *
 * Er VEROEFFENTLICHT NICHTS. Er liest, was ohnehin schon oeffentlich
 * geworden ist, und nur fuer das verbundene Konto.
 *
 * Ohne `?media=` werden die zuletzt veroeffentlichten Beitraege des
 * Kontos gelesen; mit `?media=<id>[,<id>]` genau diese. Der zweite Weg
 * traegt den Fall, den es hier wirklich gibt: ein archivierter Beitrag
 * taucht in der Medienliste nicht mehr auf, ueber seine Kennung ist er
 * weiterhin abfragbar.
 */
/* ---------------------------------------------------------------------
   EXTERNAL SOCIAL INTELLIGENCE — DER ERSTE SENSOR

   Liest oeffentliche Medien zu einem Hashtag. Kein fremder Inhalt wird
   gespeichert oder weitergereicht: dieser Endpunkt gibt zurueck, was
   Meta liefert, und die Abstraktion in Muster geschieht danach in
   Vision Universe.

   Die 30-Hashtag-Grenze wird NICHT hier verwaltet. Der Worker weiss
   nichts ueber das Portfolio und duerfte auch nichts darueber wissen -
   er ist ein Sensor. Wer die knappe Ressource verwaltet, ist der
   Portfolio-Manager auf VU-Seite. Ein Sensor, der selbst entscheidet,
   wann er messen darf, ist kein Sensor mehr.
   --------------------------------------------------------------------- */
async function handleHashtagSearch(request, url, env) {
  const gate = requireAdmin(request, url, env);
  if (!gate.ok) return gate.response;

  const record = await readConnection(env);
  if (!record) {
    return json({ error: "notConnected",
      message: "Es besteht keine Verbindung. Es kann nichts beobachtet werden." }, 409);
  }

  const namen = String(url.searchParams.get("tags") || "")
    .split(",").map((s) => s.trim().replace(/^#/, "")).filter(Boolean);
  if (!namen.length) {
    return json({ error: "noTags",
      message: "Kein tags-Parameter. Ohne Hashtag gibt es nichts zu beobachten." }, 400);
  }
  /* Das Subrequest-Budget: zwei Aufrufe je Hashtag. Bei 50 erlaubten
     Aufrufen sind das hoechstens 24 - mit Reserve zehn. */
  if (namen.length > 10) {
    return json({ error: "tooManyTags",
      message: "Hoechstens zehn Hashtags je Anfrage: jeder kostet zwei " +
        "ausgehende Aufrufe, und das Worker-Budget liegt bei 50." }, 400);
  }

  const ctx = graphContext(env);
  const token = record.pageAccessToken;
  const userId = record.instagramAccountId;
  const edge = url.searchParams.get("edge") === "recent" ? "recent" : "top";
  const limit = Number(url.searchParams.get("limit")) || 25;

  const ergebnisse = [];
  for (const name of namen) {
    const id = await hashtagId(ctx, { userId, name, token });
    if (!id.ok) {
      ergebnisse.push({ hashtag: name, ok: false, reason: id.reason,
        message: id.message });
      continue;
    }
    const medien = await hashtagMedia(ctx,
      { hashtagId: id.id, userId, token, edge, limit });
    if (!medien.ok) {
      ergebnisse.push({ hashtag: name, ok: false, reason: medien.reason,
        message: medien.message });
      continue;
    }
    ergebnisse.push({ hashtag: name, ok: true, hashtagId: id.id, edge,
      media: (medien.data && medien.data.data) || [] });
  }

  return json({
    ok: ergebnisse.some((r) => r.ok),
    observedAt: new Date().toISOString(),
    edge,
    /* Woertlich mitgeschrieben: was hier zurueckkommt, sind
       Beobachtungen ueber fremde Beitraege - keine Vorlage. */
    usage: "PATTERN_OBSERVATION_ONLY",
    results: ergebnisse
  });
}

/**
 * WARUM WIRD DIE HASHTAG-SUCHE ABGEWIESEN?
 *
 * ---------------------------------------------------------------------
 * ZWEI URSACHEN, EIN FEHLERCODE
 * ---------------------------------------------------------------------
 *
 * Meta antwortet auf eine abgewiesene Hashtag-Abfrage mit derselben
 * Fehlerklasse, ob ein RECHT fehlt (`instagram_manage_insights`) oder
 * eine FREISCHALTUNG ("Instagram Public Content Access", ein Feature
 * aus der App-Ueberpruefung).
 *
 * Der Unterschied ist teuer: ein fehlendes Recht behebt ein erneuter
 * OAuth-Lauf, ein fehlendes Feature nicht. Wer bei fehlendem Feature
 * neu autorisiert, hat eine einmalige Owner-Aktion fuer nichts
 * ausgegeben und steht danach vor derselben Meldung.
 *
 * Dieser Endpunkt misst beides und ueberlaesst die Unterscheidung
 * `hashtag-access.js` auf VU-Seite. Er selbst urteilt nicht.
 *
 * ---------------------------------------------------------------------
 * DER VERSUCH KOSTET KEINEN PLATZ
 * ---------------------------------------------------------------------
 *
 * Dreissig einzigartige Hashtags je sieben Tage - aber eine ERNEUTE
 * Abfrage innerhalb des Fensters zaehlt nicht noch einmal. Der Aufrufer
 * uebergibt deshalb einen BEREITS GEOEFFNETEN Hashtag. Ohne Angabe wird
 * nichts probiert: einen neuen Platz auszugeben, nur um eine
 * Fehlermeldung zu lesen, waere der teuerste aller Tests.
 */
async function handleHashtagCapability(request, url, env) {
  const gate = requireAdmin(request, url, env);
  if (!gate.ok) return gate.response;

  const record = await readConnection(env);
  if (!record) {
    return json({ error: "notConnected",
      message: "Es besteht keine Verbindung." }, 409);
  }

  const ctx = graphContext(env);

  /* Welche Rechte traegt das gespeicherte Token WIRKLICH?
     `null` heisst unbekannt und nicht "keine" - bei der
     Business-Anmeldung steht die Rechtemenge in einer Konfiguration
     bei Meta, die dieser Worker nicht lesen kann. */
  let grantedScopes = null;
  let scopeSource = "UNREADABLE";
  let scopeReadError = null;

  /* -----------------------------------------------------------------
     ZWEI QUELLEN, WEIL EINE AUSFALLEN KANN

     debug_token sagt, was das Token HEUTE traegt - die belastbarere
     Auskunft. Der gespeicherte Datensatz sagt, was bei der
     Autorisierung erteilt WURDE; er ist aelter, aber er ist da, auch
     wenn debug_token scheitert.

     Die erste Fassung fragte `env.VU_META_APP_ID` ab. So heissen die
     Variablen nicht - sie heissen META_APP_ID und META_APP_SECRET.
     Die Bedingung war damit immer falsch, debug_token lief nie, und
     der Endpunkt meldete UNREADABLE.

     Das waere als Befund durchgegangen: "die Rechte sind nicht
     lesbar" klingt wie eine Eigenschaft der Business-Anmeldung und war
     ein Tippfehler. Deshalb steht jetzt auch der GRUND dabei, wenn
     nicht gelesen werden konnte - eine Unlesbarkeit ohne Grund ist
     keine Messung. */
  if (!env.META_APP_ID || !env.META_APP_SECRET) {
    scopeReadError = "missingAppCredentials";
  } else {
    const dbg = await debugToken(ctx, {
      appId: env.META_APP_ID,
      appSecret: env.META_APP_SECRET,
      inputToken: record.pageAccessToken
    });
    if (!dbg.ok) {
      scopeReadError = dbg.reason || "debugTokenFailed";
    } else {
      const ausGranular = (dbg.data.granular || []).map((g) => g.scope).filter(Boolean);
      const ausScopes = dbg.data.scopes || [];
      const zusammen = ausScopes.concat(
        ausGranular.filter((g) => ausScopes.indexOf(g) === -1));
      if (zusammen.length) {
        grantedScopes = zusammen;
        scopeSource = ausGranular.length ? "GRANULAR_SCOPES" : "SCOPES";
      } else {
        scopeReadError = "emptyScopeList";
      }
    }
  }

  /* Der gespeicherte Stand aus der Autorisierung - zweite Quelle. */
  const gespeichert = (record.permissions && record.permissions.granted) || [];
  if (!grantedScopes && gespeichert.length) {
    grantedScopes = gespeichert.slice();
    scopeSource = "STORED_AT_AUTHORIZATION";
  }

  /* -----------------------------------------------------------------
     DIE ALLOWLIST WIRD HIER AUSGEWERTET, NICHT NEBENAN

     Sie steht in der Umgebung des Workers und nicht im gespeicherten
     Datensatz - ein Aufrufer kann sie also gar nicht nachrechnen. Wer
     sie aus `/status` zu lesen versucht, bekommt `undefined` und haelt
     es fuer "nicht auf der Liste". */
  const erlaubt = allowedTargets(env);
  const allowlist = {
    configured: erlaubt.configured,
    matches: erlaubt.configured
      ? isAllowedTarget(record, erlaubt) : null,
    description: erlaubt.beschreibung
  };

  /* Veroeffentlichen ist ein RECHT, keine eigene Faehigkeit: es haengt
     an instagram_content_publish. Abgeleitet statt geraten - und null,
     solange die Rechte unbekannt sind. */
  const canPublish = grantedScopes
    ? grantedScopes.indexOf("instagram_content_publish") !== -1 : null;

  /* Der Versuch - nur gegen einen bereits geoeffneten Hashtag. */
  const probeTag = String(url.searchParams.get("probe") || "").trim().replace(/^#/, "");
  let probe = null;
  if (probeTag) {
    const r = await hashtagId(ctx, {
      userId: record.instagramAccountId, name: probeTag,
      token: record.pageAccessToken
    });
    probe = { ok: r.ok === true, reason: r.ok ? null : r.reason,
      message: r.ok ? null : redactText(String(r.message || "")),
      hashtag: probeTag,
      /* Woertlich, damit niemand spaeter einen Platz dafuer verbucht. */
      costsNewSlot: false };
  }

  return json({
    ok: true,
    observedAt: new Date().toISOString(),
    grantedScopes,
    scopeSource,
    scopeReadError,
    storedPermissionCount: gespeichert.length,
    allowlist,
    canPublish,
    probe,
    /* Dieser Endpunkt stellt fest, er schliesst nicht. Die
       Unterscheidung zwischen fehlendem Recht und fehlendem Feature
       trifft hashtag-access.js - dort ist sie pruefbar. */
    diagnosisBy: "social/engines/hashtag-access.js",
    note: probeTag
      ? "Der Versuch lief gegen einen bereits geoeffneten Hashtag und " +
        "hat keinen neuen Platz verbraucht."
      : "Kein Versuch ausgefuehrt: ohne ?probe=<bereits geoeffneter " +
        "Hashtag> wird nichts abgefragt. Einen neuen Platz auszugeben, " +
        "nur um eine Fehlermeldung zu lesen, waere der teuerste Test."
  });
}

/**
 * Profil und Beitragsliste des verbundenen Kontos - fuer die Steuerung aus
 * Claude Code (products/social/producer/ig.mjs). Rein lesend, hinter dem Admin-Schluessel,
 * 2 Graph-Aufrufe. Das Token verlaesst den Worker nicht; die Antwort enthaelt
 * nur Konto- und Beitragsdaten.
 */
async function handleProfile(request, url, env) {
  const gate = requireAdmin(request, url, env);
  if (!gate.ok) return gate.response;

  const record = await readConnection(env);
  if (!record) {
    return json({ error: "notConnected", message: "Es besteht keine Verbindung." }, 409);
  }
  const erlaubt = allowedTargets(env);
  if (!isAllowedTarget({
    instagramAccountId: record.instagramAccountId,
    instagramUsername: record.instagramUsername
  }, erlaubt)) {
    return json({ error: "targetNotAllowed",
      message: "Das gespeicherte Konto steht nicht (mehr) auf der Ziel-Allowlist.",
      allowed: erlaubt.beschreibung }, 403);
  }

  const ctx = graphContext(env);
  const profil = await profileDetails(ctx, record);
  if (!profil.ok) {
    return json({ error: profil.reason, message: profil.message, meta: metaFehlerdaten(profil, env) }, 502);
  }
  const medien = await listMedia(ctx, {
    instagramAccountId: record.instagramAccountId,
    pageAccessToken: record.pageAccessToken,
    limit: url.searchParams.get("limit"),
    after: url.searchParams.get("after")
  });
  if (!medien.ok) {
    return json({ error: medien.reason, message: medien.message, meta: metaFehlerdaten(medien, env) }, 502);
  }
  const d = medien.data || {};
  return json({
    ok: true,
    profile: profil.data,
    media: d.data || [],
    next: (d.paging && d.paging.cursors && d.paging.next) ? d.paging.cursors.after : null
  });
}

async function handleInsights(request, url, env) {
  const gate = requireAdmin(request, url, env);
  if (!gate.ok) return gate.response;

  const record = await readConnection(env);
  if (!record) {
    return json({ error: "notConnected",
      message: "Es besteht keine Verbindung. Es kann nichts gemessen werden." }, 409);
  }

  const ctx = graphContext(env);
  const token = record.pageAccessToken;

  const gewuenscht = String(url.searchParams.get("media") || "")
    .split(",").map((s) => s.trim()).filter(Boolean);

  let ids = gewuenscht;
  let quelle = "angefragt";
  if (!ids.length) {
    const liste = await recentMedia(ctx, {
      instagramAccountId: record.instagramAccountId,
      pageAccessToken: token,
      limit: Number(url.searchParams.get("limit")) || 25
    });
    if (!liste.ok) {
      return json({ error: liste.reason, message: liste.message,
        meta: metaFehlerdaten(liste, env) }, 502);
    }
    ids = ((liste.data && liste.data.data) || []).map((m) => String(m.id));
    quelle = "Medienliste des Kontos";
  }

  /* -----------------------------------------------------------------
     DAS SUBREQUEST-BUDGET
     -----------------------------------------------------------------

     Ein Cloudflare Worker darf pro Anfrage nur eine begrenzte Zahl
     ausgehender Aufrufe machen (50 im Standardplan). Jeder Beitrag
     kostet ZWEI — Stammdaten und Kennzahlen —, die Medienliste kostet
     einen weiteren.

     Beim ersten echten Lauf wurden 26 Beitraege angefragt: 53 Aufrufe.
     Die ersten liefen, die letzten neun kamen als `networkError`
     zurueck. Das sah aus wie ein Netzproblem bei Meta und war eine
     Obergrenze bei uns.

     Deshalb wird hier GERECHNET statt gehofft, und was nicht mehr
     hineinpasst, wird ausdruecklich als offen gemeldet — nicht als
     gescheitert. Der Aufrufer holt den Rest mit `?media=` nach. */
  const BUDGET = Math.max(1, Number(env.VU_SOCIAL_SUBREQUEST_BUDGET) || 40);
  /* Stammdaten (1) plus je eine Abfrage je Metrikgruppe. Abgeleitet und
     nicht eingetragen: als die dritte Gruppe dazukam, stand hier eine 2,
     und dreizehn Beitraege kamen als "Too many subrequests" zurueck —
     ein Fehler, der wie ein Netzproblem bei Meta aussah. */
  const proBeitrag = 1 + MEDIA_INSIGHT_CALLS;
  const schonVerbraucht = quelle === "Medienliste des Kontos" ? 1 : 0;
  const passt = Math.max(1, Math.floor((BUDGET - schonVerbraucht) / proBeitrag));

  const zuHolen = ids.slice(0, passt);
  const vertagt = ids.slice(passt);

  const beitraege = [];
  for (const id of zuHolen) {
    /* Stammdaten und Kennzahlen getrennt: schlaegt das eine fehl, ist
       das andere deswegen nicht wertlos. Ein Beitrag, von dem wir den
       Zeitstempel haben und die Reichweite nicht, ist etwas anderes als
       ein Beitrag, ueber den wir nichts wissen. */
    const stamm = await verifyMedia(ctx, { mediaId: id, accessToken: token });
    const zahlen = await mediaInsights(ctx, { mediaId: id, accessToken: token });

    beitraege.push({
      mediaId: String(id),
      media: stamm.ok ? stamm.data : null,
      mediaError: stamm.ok ? null : metaFehlerdaten(stamm, env),
      metrics: zahlen.ok ? zahlen.data.metrics : null,
      unanswered: zahlen.ok ? zahlen.data.unanswered : null,
      metricsError: zahlen.ok ? null : metaFehlerdaten(zahlen, env),
      /* Woher die Zahl stammt, reist mit ihr. Eine Kennzahl ohne
         Herkunft ist spaeter nicht von einer geschaetzten zu
         unterscheiden (§11). */
      provenance: {
        source: "instagram.graph",
        apiVersion: ctx.apiVersion || DEFAULT_API_VERSION,
        accountId: record.instagramAccountId,
        account: record.instagramUsername || null,
        fetchedAt: new Date().toISOString(),
        measured: zahlen.ok
      }
    });
  }

  return json({
    account: record.instagramUsername || null,
    accountId: record.instagramAccountId,
    source: quelle,
    requested: ids.length,
    fetched: zuHolen.length,
    measured: beitraege.filter((b) => b.metrics).length,
    /* Was nicht abgefragt wurde, ist OFFEN und nicht gescheitert. Der
       Unterschied entscheidet, ob jemand nach einem Fehler sucht oder
       einfach nachfasst. */
    deferred: vertagt,
    deferredReason: vertagt.length
      ? "Das Subrequest-Budget des Workers (" + BUDGET + ") reicht fuer " + passt +
        " Beitraege je Anfrage. Die uebrigen sind nicht gemessen worden und nicht " +
        "fehlgeschlagen — mit ?media=<id>,<id> nachholen."
      : null,
    posts: beitraege,
    note: "Nur gelesen. Es wurde nichts veroeffentlicht und nichts veraendert."
  });
}

/**
 * Sammelt, was die API im Fehlerfall tatsaechlich gesagt hat.
 *
 * Drei Fragen, die zusammen entscheiden, wo die Ursache liegt:
 *
 *   1. Welche Assets hat der Nutzer im Dialog freigegeben?
 *      (`granular_scopes` — nur dort steht das, nicht in
 *      /me/permissions)
 *   2. Welche Seiten sieht der Zugang?
 *   3. Ueber welches Feld nennt eine Seite ihr Instagram-Konto — und
 *      was antwortet die API auf die anderen Felder?
 *
 * Erst diese drei zusammen trennen "im Dialog nicht ausgewaehlt" von
 * "ausgewaehlt, aber nicht sichtbar" von "sichtbar, aber ueber ein
 * anderes Feld verknuepft". Einzeln sieht jede Lage aus wie die anderen.
 *
 * Jeder Teil darf fehlschlagen, ohne den Bericht zu verlieren: ein
 * unvollstaendiger Befund ist mehr wert als keiner.
 */
async function linkageReport(ctx, env, userToken, accounts) {
  const report = {
    pages: accounts.pages || [],
    grantedAssets: null,
    linkageProbe: null,
    /* Was der Asset-Weg gesagt hat, falls er ueberhaupt lief. */
    assetPath: accounts.assetPathReason
      ? { reason: accounts.assetPathReason, message: accounts.assetPathMessage }
      : null
  };

  try {
    const debug = await debugToken(ctx, {
      appId: env.META_APP_ID, appSecret: env.META_APP_SECRET, inputToken: userToken
    });
    report.grantedAssets = debug.ok ? debug.data.granular : { error: debug.reason };
  } catch (err) {
    report.grantedAssets = { error: "unreadable" };
  }

  /* Die Feldprobe nur, wenn es ueberhaupt eine Seite gibt — sonst gibt
     es nichts zu befragen. */
  const first = (report.pages || [])[0];
  if (first && first.pageId) {
    try {
      report.linkageProbe = await probePageLinkage(ctx, first.pageId, userToken);
    } catch (err) {
      report.linkageProbe = { error: "unreadable" };
    }
  }
  return report;
}

async function handleCallback(request, url, env) {
  const { missing } = configProblems(env);
  if (missing.length) {
    return errorPage("notConfigured",
      "Der Worker ist nicht vollstaendig konfiguriert: " + missing.join(", ") + ".", 503);
  }

  /* Meta meldet Abbrueche ueber error-Parameter, nicht ueber HTTP-Status. */
  const metaError = url.searchParams.get("error");
  if (metaError) {
    const description = url.searchParams.get("error_description") || "";
    if (metaError === "access_denied") {
      return errorPage("accessDenied",
        "Die Autorisierung wurde im Meta-Dialog abgebrochen oder abgelehnt. Es wurde nichts " +
        "gespeichert und eine bestehende Verbindung ist unveraendert.", 400);
    }
    return errorPage(String(metaError).slice(0, 60),
      redactText(description, [env.META_APP_SECRET]).slice(0, 300), 400);
  }

  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  if (!state || !code) {
    return errorPage("missingParameters",
      "Der Rueckweg von Meta trug keinen Autorisierungscode oder keinen state-Wert.", 400);
  }

  /* SPERRE 1: der state muss von uns stammen, frisch sein und im selben
     Browser angekommen sein. */
  const verified = await verifyState(env.META_APP_SECRET, state, request.headers.get("cookie"));
  if (!verified.valid) {
    const explanations = {
      signatureMismatch: "Der state-Wert wurde nicht von diesem Worker ausgestellt.",
      expired: "Der Autorisierungsvorgang ist aelter als zehn Minuten. Bitte neu starten.",
      missingCookie: "Das Sitzungs-Cookie fehlt. Der Vorgang muss im selben Browser beendet " +
                     "werden, in dem er begonnen wurde.",
      cookieMismatch: "Das Sitzungs-Cookie passt nicht zum state-Wert.",
      futureTimestamp: "Der state-Wert traegt einen Zeitstempel aus der Zukunft.",
      malformedState: "Der state-Wert ist unlesbar.",
      malformedPayload: "Der state-Wert ist unlesbar."
    };
    /* Es wird KEIN Token-Tausch versucht. Bei CSRF-Verdacht geht nichts
       hinaus. */
    return errorPage(verified.reason,
      (explanations[verified.reason] || "Der state-Wert ist ungueltig.") +
      " Aus Sicherheitsgruenden wurde der Vorgang abgebrochen, bevor ein Token angefordert wurde.",
      400);
  }

  const ctx = graphContext(env);
  const clearCookie = clearStateCookie();

  /* SPERRE 2: Code gegen kurzlebiges Token — serverseitig, mit App-Secret. */
  const short = await exchangeCode(ctx, {
    appId: env.META_APP_ID, appSecret: env.META_APP_SECRET,
    redirectUri: redirectUri(env), code
  });
  if (!short.ok) {
    return errorPage(short.reason, short.message || "Der Token-Tausch wurde abgelehnt.", 502,
      { "set-cookie": clearCookie });
  }

  const long = await exchangeForLongLived(ctx, {
    appId: env.META_APP_ID, appSecret: env.META_APP_SECRET, token: short.data.token
  });
  if (!long.ok) {
    return errorPage(long.reason, long.message || "Kein langlebiges Token erhalten.", 502,
      { "set-cookie": clearCookie });
  }

  const userToken = long.data.token;
  const userTokenExpiresAt = long.data.expiresIn
    ? new Date(Date.now() + long.data.expiresIn * 1000).toISOString() : null;

  /* Rechte VOR der Kontoaufloesung: ohne instagram_basic und
     pages_show_list scheitert die Aufloesung ohnehin, und die Meldung
     "keine Seite gefunden" waere dann irrefuehrend. */
  const permissions = await fetchPermissions(ctx, userToken);
  if (!permissions.ok) {
    return errorPage(permissions.reason, permissions.message || "Die Rechte liessen sich nicht lesen.",
      502, { "set-cookie": clearCookie });
  }

  const capabilities = deriveCapabilities(permissions.data.granted, requestedScopes(env));
  if (!capabilities.operational) {
    return errorPage("missingEssentialPermissions",
      capabilities.explanation + " Es wurde nichts gespeichert.", 400, { "set-cookie": clearCookie });
  }

  /* ZWEI QUELLEN, IN DIESER REIHENFOLGE.

     `/me/accounts` zaehlt die Seiten auf, die der angemeldete Mensch als
     Person verwaltet. Beim Business Login mit gezielter Asset-Auswahl
     entsteht der Zugriff aber als Freigabe am Token — dann bleibt die
     Liste leer, obwohl Seite und Konto freigegeben sind. Real beobachtet
     am 2026-09-16.

     `/me/accounts` bleibt trotzdem die erste Quelle: es liefert das
     Seiten-Token gleich mit und deckt den klassischen Weg ab. Es ist nur
     nicht mehr die EINZIGE. */
  let accounts = await resolveAccounts(ctx, userToken, permissions.data.granted);

  if (!accounts.ok && ["noPagesVisible", "noInstagramAccount"].includes(accounts.reason)) {
    const debug = await debugToken(ctx, {
      appId: env.META_APP_ID, appSecret: env.META_APP_SECRET, inputToken: userToken
    });
    if (debug.ok) {
      const ausAssets = await resolveAccountsFromAssets(ctx, userToken, debug.data.granular);
      /* Nur ein ERFOLG ersetzt den ersten Befund. Scheitert auch dieser
         Weg, bleibt die urspruengliche Meldung stehen — sonst wuerde ein
         Folgefehler die eigentliche Ursache verdecken. */
      if (ausAssets.ok) accounts = ausAssets;
      else accounts = Object.assign({}, accounts, {
        assetPathReason: ausAssets.reason,
        assetPathMessage: ausAssets.message
      });
    }
  }

  if (!accounts.ok) {
    /* Ein Abbruch verliert sonst seine eigene Ursache: der Code ist
       verbraucht, das Token nirgends gespeichert, und die naechste Frage
       waere wieder "bitte noch einmal einloggen". Deshalb wird HIER
       gemessen, solange das Token noch in der Hand ist. */
    const befund = await linkageReport(ctx, env, userToken, accounts);
    const status = ["noInstagramAccount", "noPagesVisible", "missingPagePermission"]
      .includes(accounts.reason) ? 400 : 502;
    return errorPage(accounts.reason, accounts.message || "Kontoaufloesung fehlgeschlagen.",
      status, { "set-cookie": clearCookie }, befund);
  }

  /* DIE ZIEL-ALLOWLIST.

     Ein Autorisierungsdialog zeigt alles, worauf der angemeldete Mensch
     Rechte hat — auch private Konten und Konten anderer Projekte. Ein
     Fehlgriff dort ist schnell passiert und faellt erst auf, wenn ein
     Beitrag am falschen Ort steht. Dann ist er veroeffentlicht.

     Deshalb entscheidet nicht der Dialog, welches Konto zulaessig ist,
     sondern diese Liste. Sie wird VOR dem Speichern geprueft: ein Konto,
     das nicht daraufsteht, wird nicht gespeichert und damit nie zum
     Publishing-Ziel. */
  const erlaubt = allowedTargets(env);
  const zulaessig = accounts.data.accounts.filter((a) => isAllowedTarget(a, erlaubt));

  if (erlaubt.configured && zulaessig.length === 0) {
    return errorPage("targetNotAllowed",
      `Der Zugang nennt ${accounts.data.accounts.length} Instagram-Konto(en), aber keines ` +
      "davon steht auf der Ziel-Allowlist. Es wurde nichts gespeichert. Zulaessig ist " +
      `ausschliesslich: ${erlaubt.beschreibung}.`,
      400, { "set-cookie": clearCookie },
      { gefunden: accounts.data.accounts.map((a) => ({
        instagramAccountId: a.instagramAccountId,
        instagramUsername: a.instagramUsername,
        pageName: a.pageName
      })), erlaubt: erlaubt.beschreibung });
  }

  const auswahl = erlaubt.configured ? zulaessig : accounts.data.accounts;
  const chosen = auswahl[0];

  /* WELCHES TOKEN GESPEICHERT WIRD.

     Das Seiten-Token ist das bessere: es laeuft nicht ab. Ueber den
     Asset-Weg kommt aber nicht zwingend eines mit — dort ist die Seite
     ein eigenes Asset, und ihre Aufloesung kann fehlschlagen, ohne dass
     die Instagram-Verbindung dadurch unbelegt waere.

     Frueher war das ein harter Abbruch. Das war zu streng: das
     langlebige NUTZER-Token traegt bei einer Business-Anmeldung
     `instagram_content_publish` fuer genau dieses Konto. Es funktioniert
     also — es laeuft nur nach rund 60 Tagen ab.

     Also: Seiten-Token bevorzugen, sonst das Nutzer-Token nehmen UND das
     Ablaufdatum festhalten. Was der Lebendtest gleich prueft, ist genau
     das Token, das danach gespeichert wird — sonst pruefte er etwas
     anderes als das, was spaeter benutzt wird. */
  const tokenArt = chosen.pageAccessToken ? "page" : "user";
  const wirkToken = chosen.pageAccessToken || userToken;

  if (!wirkToken) {
    return errorPage("noUsableToken",
      "Weder ein Seiten-Token noch ein Nutzer-Token steht zur Verfuegung. Es wurde nichts " +
      "gespeichert.", 502, { "set-cookie": clearCookie });
  }

  /* Lebendtest, bevor gespeichert wird. Ein Token, das nicht
     funktioniert, soll gar nicht erst in den Speicher. */
  const probe = await probeAccount(ctx, {
    instagramAccountId: chosen.instagramAccountId, pageAccessToken: wirkToken
  });
  if (!probe.ok) {
    return errorPage(probe.reason,
      `Ein Testabruf des Instagram-Kontos mit dem ${tokenArt === "page" ? "Seiten" : "Nutzer"}-Token ` +
      "schlug fehl: " + (probe.message || "unbekannt") + " Es wurde nichts gespeichert.", 502,
      { "set-cookie": clearCookie });
  }

  const now = new Date().toISOString();
  const record = {
    version: 1,
    connectedAt: now,
    pageId: chosen.pageId,
    pageName: chosen.pageName,
    /* Das wirksame Token — verlaesst den Worker nie. Ein Seiten-Token
       laeuft nicht ab, ein Nutzer-Token nach rund 60 Tagen; welches es
       ist, steht daneben, damit niemand das eine fuer das andere haelt. */
    pageAccessToken: wirkToken,
    tokenType: tokenArt,
    tokenExpiresAt: tokenArt === "page" ? null : (userTokenExpiresAt || null),
    userTokenExpiresAt,
    instagramAccountId: chosen.instagramAccountId,
    instagramUsername: chosen.instagramUsername,
    /* Ueber welchen Weg das Konto gefunden wurde. Steht im Datensatz,
       weil die beiden Wege verschiedene Gewaehr tragen. */
    resolvedVia: accounts.data.source || "meAccounts",
    instagramName: chosen.instagramName,
    permissions: {
      granted: permissions.data.granted,
      declined: permissions.data.declined,
      requested: REQUIRED_SCOPES,
      missing: capabilities.missing
    },
    capabilities,
    ambiguousAccounts: accounts.data.accounts.length > 1
      ? accounts.data.accounts.map((a) => a.instagramAccountId) : null,
    health: { state: "connected", message: "Verbindung hergestellt und mit einem Testabruf bestaetigt." },
    lastSuccessAt: now,
    lastVerifiedAt: now,
    profile: {
      followersCount: probe.data && probe.data.followers_count !== undefined
        ? probe.data.followers_count : null,
      mediaCount: probe.data && probe.data.media_count !== undefined ? probe.data.media_count : null
    }
  };

  await writeConnection(env, record);

  const publicRecord = await readPublic(env);
  const checks = assessConnection(capabilities).map((check) =>
    check.id === "accountResolved" ? Object.assign({}, check, { ok: true }) : check);

  /* Das Nonce-Cookie hat seinen Zweck erfuellt und wird mit derselben
     Antwort geloescht. */
  return successPage(publicRecord, checks, { "set-cookie": clearCookie });
}

async function handleStatus(request, url, env) {
  const { missing, weak } = configProblems(env);
  const publicRecord = env.VU_SOCIAL_KV ? await readPublic(env) : {
    connected: false, state: "not_configured",
    explanation: "Keine KV-Bindung — es kann nichts gespeichert oder gelesen werden."
  };

  return json({
    worker: "vision-universe-social",
    generatedAt: new Date().toISOString(),
    apiVersion: env.META_API_VERSION || DEFAULT_API_VERSION,
    configured: missing.length === 0 && weak.length === 0,
    /* NUR Namen. Niemals Werte (§36). */
    missingConfiguration: missing,
    weakConfiguration: weak,
    connection: publicRecord,
    /* Das Smoke-Protokoll. Es steht hier, weil es sonst nirgends
       ablesbar waere: es liegt in KV, und KV liest nur der Worker.
       Ohne diese Zeile liesse sich nach einem Testbeitrag nicht
       nachpruefen, was gespeichert wurde — man haette die Antwort des
       Aufrufs und sonst nichts.
       Enthaelt Kennungen, Zeitstempel und Fehlergruende. Kein Token. */
    smokePublish: env.VU_SOCIAL_KV ? await readSmokeLog(env) : null,
    /* Was der Testbeitrag OEFFENTLICH zeigen wuerde — aus der Umgebung
       des laufenden Workers, nicht aus der Datei im Repository.

       Der Unterschied ist der ganze Zweck: dass ein Deployment auf einem
       bestimmten Commit lief, belegt noch nicht, was der Worker jetzt
       traegt. Hier steht, was er tatsaechlich schicken wuerde — dieselben
       zwei Werte, die auch der Container bekommt, aus derselben Quelle.

       Beide sind fuer die Veroeffentlichung bestimmt und damit ohnehin
       oeffentlich; hinter dem Admin-Schluessel stehen sie trotzdem, weil
       /status schon dort steht. */
    smokePost: {
      imageUrl: String(env.VU_SOCIAL_SMOKE_IMAGE_URL || "") || null,
      caption: String(env.VU_SOCIAL_SMOKE_CAPTION || "") || null
    }
  });
}

/**
 * Die Verifikation laeuft IM WORKER, nicht beim Aufrufer.
 *
 * Das ist der Kern der Speicherentscheidung: `verify` braucht das Token,
 * und das Token liegt hier. Ein Endpunkt, der das Token herausgibt, damit
 * jemand anders prueft, waere ein Exfiltrationsendpunkt mit guter Absicht.
 *
 * Er veroeffentlicht nichts. Er liest.
 */
async function handleVerify(request, url, env) {
  const record = await readConnection(env);
  if (!record) {
    return json({
      verdict: "NOT_CONNECTED",
      checks: [],
      message: "Es besteht keine Verbindung. Zuerst /social/meta/connect ausfuehren."
    }, 409);
  }

  const ctx = graphContext(env);
  const checks = [];
  const add = (name, result, note) => checks.push({ name, result, note: note || null });

  const probe = await probeAccount(ctx, record);
  if (probe.ok) {
    add("Konto erreichbar", "PASS",
      "@" + (probe.data.username || record.instagramUsername || record.instagramAccountId));
  } else {
    add("Konto erreichbar", "FAIL", probe.message);
  }

  add("Instagram-Professional-Konto erkannt", record.instagramAccountId ? "PASS" : "FAIL",
    record.instagramAccountId ? `ID ${record.instagramAccountId}, Seite ${record.pageId}` : null);

  const granted = (record.permissions && record.permissions.granted) || [];
  const missingScopes = (record.permissions && record.permissions.missing) || [];
  add("Tatsaechliche Rechte", missingScopes.length ? "WARN" : "PASS",
    granted.join(", ") + (missingScopes.length ? " — nicht erteilt: " + missingScopes.join(", ") : ""));

  const caps = record.capabilities || deriveCapabilities(granted, requestedScopes(env));
  add("Publishing Capability", caps.sets.publish.publishImage === "SUPPORTED" ? "PASS" : "FAIL",
    caps.sets.publish.publishImage === "SUPPORTED"
      ? "instagram_content_publish erteilt — nachgewiesen ueber das Recht, nicht ueber einen Testbeitrag"
      : "instagram_content_publish fehlt");

  const insights = await accountInsights(ctx, record);
  if (insights.ok) {
    const names = (insights.data && Array.isArray(insights.data.data))
      ? insights.data.data.map((row) => row.name) : [];
    add("Insights Capability", "PASS", names.join(", ") || "Antwort ohne Kennzahlen");
  } else if (insights.reason === "permissionRevoked") {
    add("Insights Capability", "FAIL", insights.message);
  } else {
    /* Ein frisches Konto ohne Reichweite liefert leere Insights — das ist
       kein Rechteproblem und wird nicht als solches gemeldet. */
    add("Insights Capability", "WARN", insights.message);
  }

  const media = await recentMedia(ctx, record);
  add("Analytics Read", media.ok ? "PASS" : "FAIL",
    media.ok
      ? ((media.data && Array.isArray(media.data.data) ? media.data.data.length : 0) + " Medien lesbar")
      : media.message);

  const failed = checks.filter((c) => c.result === "FAIL");
  const verdict = failed.length === 0 ? "VERIFIED" : "INCOMPLETE";
  const now = new Date().toISOString();

  await updateHealth(env, {
    health: {
      state: verdict === "VERIFIED" ? "connected" : "degraded",
      message: verdict === "VERIFIED"
        ? "Alle Pruefungen bestanden."
        : failed.map((f) => f.name).join(", ") + " fehlgeschlagen."
    },
    lastVerifiedAt: now,
    lastSuccessAt: probe.ok ? now : (record.lastSuccessAt || null)
  });

  return json({
    verdict,
    generatedAt: now,
    provider: "meta",
    account: {
      instagramAccountId: record.instagramAccountId,
      instagramUsername: record.instagramUsername,
      pageId: record.pageId
    },
    permissions: { granted, missing: missingScopes },
    capabilities: caps.sets,
    checks,
    published: false,
    note: "Dieser Lauf veroeffentlicht nichts. Die Publishing-Faehigkeit ist ueber das erteilte " +
          "Recht nachgewiesen, nicht ueber einen Testbeitrag — ein Testbeitrag waere ein echter Beitrag."
  }, verdict === "VERIFIED" ? 200 : 409);
}

async function handleDisconnect(request, url, env) {
  const record = await readConnection(env);
  if (!record) {
    return json({ disconnected: false, message: "Es bestand keine Verbindung." }, 404);
  }

  /* Erst bei Meta widerrufen, dann lokal loeschen. Andersherum bliebe bei
     einem Fehler ein gueltiges Token ohne Datensatz zurueck — also ein
     Zugang, von dem niemand mehr weiss. */
  let revoked = false;
  let revokeMessage = null;
  const attempt = await revokePermissions(graphContext(env), record.pageAccessToken);
  revoked = attempt.ok;
  if (!attempt.ok) revokeMessage = attempt.message;

  await deleteConnection(env);

  const wantsHtml = (request.headers.get("accept") || "").includes("text/html");
  if (wantsHtml) return disconnectedPage(revoked);

  return json({
    disconnected: true,
    revokedAtMeta: revoked,
    message: revoked
      ? "Verbindung getrennt, Datensatz geloescht, Rechte bei Meta widerrufen."
      : "Verbindung getrennt und Datensatz geloescht. Der Widerruf bei Meta konnte nicht " +
        "bestaetigt werden (" + (revokeMessage || "unbekannt") + "). Bitte die Berechtigung " +
        "zusaetzlich in den Meta-Einstellungen entfernen."
  });
}

/* =====================================================================
   DIE WARTESCHLANGE ENTGEGENNEHMEN

   ---------------------------------------------------------------------
   WARUM DIESER ENDPUNKT UNTER /social/ LIEGT UND NICHT UNTER /approval/
   ---------------------------------------------------------------------

   Weil ihn keine Person aufruft, sondern der Orchestrator. Er gehoert
   damit zu den maschinellen Endpunkten und hinter deren Tor: den
   Admin-Schluessel als Bearer-Header, so wie ingest-performance und
   verify es seit jeher tun.

   Die Owner-Sitzung darf ihn ausdruecklich NICHT oeffnen. Ein Browser,
   der die Schlange ueberschreiben kann, waere eine Oberflaeche, die
   ihre eigene Datengrundlage schreibt - und damit die Trennung
   aufheben, um derentwillen es die Projektion ueberhaupt gibt.

   ---------------------------------------------------------------------
   WAS GEPRUEFT WIRD - UND WOGEGEN NICHT
   ---------------------------------------------------------------------

   Die Pruefung hier ist KEINE Sicherheitsschranke. Wer bis hierher
   kommt, hat den Admin-Schluessel; gegen den ist nichts mehr zu
   schuetzen.

   Sie ist eine HERKUNFTSSCHRANKE. Sie stellt sicher, dass das, was der
   Worker zeigt, aus der kanonischen Zustandsmaschine stammt und nicht
   aus einer zweiten Rechnung, die jemand schnell daneben gestellt hat.
   Genau dieser zweite Rechenweg hat in diesem Projekt schon einmal
   "sechs warten" gemeldet, wo null warteten.

   Deshalb sind `version`, `source` und `countedFiles` Pflicht: sie
   sind die Unterschrift der Engine, und eine handgeschriebene Schlange
   traegt sie nicht, ohne dass jemand sie bewusst hinschreibt.
   ===================================================================== */

const QUEUE_VERSION = "approval-projection-v1";
/* Die Bildzustaende, zu denen die Oberflaeche einen Satz hat. Ein
   vierter Zustand waere ein Wort ohne Satz - und die Karte zeigte eine
   leere Zeile, wo die Begruendung stehen muss. */
const ASSET_ZUSTAENDE = [
  "ASSET_PUBLICLY_REACHABLE",
  "ASSET_NOT_REACHABLE",
  "ASSET_REACHABILITY_UNVERIFIED"
];
const QUEUE_SOURCE = "owner-decision.warteschlange";
/* 512 KiB. Eine Schlange ist eine Handvoll Beitraege; alles darueber
   ist ein Irrtum und kein Wachstum. KV traegt mehr, aber ein Speicher,
   der alles annimmt, verdeckt den Tag, an dem etwas hineinlaeuft, das
   nicht hineingehoert. */
const QUEUE_MAX_BYTES = 512 * 1024;

/**
 * Prueft eine Projektion auf ihre Herkunft und ihre Form.
 *
 * @returns { ok, reason, message }
 */
function pruefeProjektion(p) {
  if (!p || typeof p !== "object" || Array.isArray(p)) {
    return { ok: false, reason: "notAnObject",
      message: "Eine Projektion ist ein Objekt." };
  }
  if (p.version !== QUEUE_VERSION) {
    return { ok: false, reason: "unknownVersion",
      message: "Unbekannte Projektionsfassung: " + String(p.version) + ". " +
        "Erwartet wird " + QUEUE_VERSION + "." };
  }
  if (p.source !== QUEUE_SOURCE) {
    return { ok: false, reason: "wrongSource",
      message: "Diese Schlange nennt nicht die kanonische Zustandsmaschine als " +
        "Quelle. Gezeigt wird nur, was aus " + QUEUE_SOURCE + " stammt." };
  }
  /* `countedFiles: true` ist genau der Fehler, den die Engine selbst
     ausschliesst und in ihre Antwort schreibt: ein Ordner ist keine
     Warteschlange. */
  if (p.countedFiles !== false) {
    return { ok: false, reason: "countedFiles",
      message: "Diese Schlange zaehlt Dateien. Ein Ordner ist keine Warteschlange." };
  }
  if (!Number.isInteger(p.activeCount) || p.activeCount < 0) {
    return { ok: false, reason: "badCount",
      message: "activeCount muss eine Zahl ab null sein." };
  }
  if (!Array.isArray(p.items)) {
    return { ok: false, reason: "badItems", message: "items muss eine Liste sein." };
  }
  if (typeof p.generatedAt !== "string" || Number.isNaN(Date.parse(p.generatedAt))) {
    return { ok: false, reason: "badTimestamp",
      message: "generatedAt fehlt oder ist kein Zeitpunkt. Ohne ihn laesst sich " +
        "nicht sagen, wie alt der Stand ist." };
  }

  /* -------------------------------------------------------------------
     DER INHALTLICHE STAND — OPTIONAL, ABER NICHT BELIEBIG (§16/§39–§41)

     Er darf fehlen: eine aeltere Uebertragung kennt ihn nicht, und
     eine Schlange ohne ihn ist immer noch eine gueltige Schlange.

     Ist er DA, muss er die Form haben, die die Oberflaeche zeigen
     kann. Ein unbekannter Zustand waere ein Wort, zu dem es keinen
     Satz gibt - und die Seite zeigte dann eine leere Zeile, wo eine
     Erklaerung stehen sollte. Fail closed: lieber die Uebertragung
     zurueckweisen als eine halbe Auskunft anzeigen.
     ------------------------------------------------------------------- */
  if (p.contentStatus !== undefined && p.contentStatus !== null) {
    const c = p.contentStatus;
    if (typeof c !== "object" || Array.isArray(c)) {
      return { ok: false, reason: "badContentStatus",
        message: "contentStatus ist kein Objekt." };
    }
    const bekannt = ["POST_PREPARED", "NO_POST_JUSTIFIED", "NO_POST_UNEXPLAINED"];
    if (!bekannt.includes(c.zustand)) {
      return { ok: false, reason: "unknownContentState",
        message: "Unbekannter Inhaltszustand: " + String(c.zustand) + "." };
    }
    if (typeof c.erklaerung !== "string" || !c.erklaerung.trim()) {
      return { ok: false, reason: "contentStatusWithoutSentence",
        message: "Ein Inhaltszustand ohne Satz ist fuer den Owner keine Auskunft." };
    }
  }

  for (const i of p.items) {
    if (!i || typeof i !== "object") {
      return { ok: false, reason: "badItem", message: "Ein Eintrag ist kein Objekt." };
    }
    if (!i.candidateId || typeof i.candidateId !== "string") {
      return { ok: false, reason: "itemWithoutId",
        message: "Ein Eintrag ohne Kandidatenkennung ist nicht freigebbar." };
    }
    const nutz = i.payload;
    if (!nutz || typeof nutz !== "object" || !nutz.contentId || !nutz.imageUrl) {
      return { ok: false, reason: "itemWithoutPayload",
        message: "Eintrag " + i.candidateId + " traegt nicht, was veroeffentlicht " +
          "wuerde. Die Vorschau IST die Sendung - ohne sie gibt es nichts freizugeben." };
    }
    /* https und sonst nichts. Ein Bild ueber http waere im Browser
       blockierter Mischinhalt und bei Meta eine Adresse, die sie nicht
       abholen. Eine data:-Adresse waere beides nicht und trotzdem
       falsch: sie kaeme nicht aus dem Assetbestand. */
    if (!/^https:\/\//.test(String(nutz.imageUrl))) {
      return { ok: false, reason: "insecureImageUrl",
        message: "Eintrag " + i.candidateId + " nennt ein Bild, das nicht ueber " +
          "https erreichbar ist." };
    }
    /* CAROUSEL: die Slide-Adressen sind Teil der Sendung. Die erste ist
       imageUrl, jede ist https, hoechstens 10 (Instagram-Grenze). */
    if (nutz.imageUrls !== undefined && nutz.imageUrls !== null) {
      const u = nutz.imageUrls;
      if (!Array.isArray(u) || u.length < 2 || u.length > 10 ||
          u.some((x) => typeof x !== "string" || !/^https:\/\//.test(x)) ||
          u[0] !== nutz.imageUrl) {
        return { ok: false, reason: "badCarousel",
          message: "Eintrag " + i.candidateId + ": imageUrls muss 2-10 https-Adressen " +
            "tragen, die erste gleich imageUrl." };
      }
    }
    if (typeof i.contentHash !== "string" || !/^[0-9a-f]{64}$/.test(i.contentHash)) {
      return { ok: false, reason: "itemWithoutHash",
        message: "Eintrag " + i.candidateId + " traegt keinen Inhaltsabdruck. Ohne " +
          "ihn bindet eine Freigabe an nichts." };
    }

    /* -----------------------------------------------------------------
       DER BILDZUSTAND (§4/§6)

       Er darf FEHLEN: eine aeltere Uebertragung kennt ihn nicht. Das
       ist kein Grund, die Schlange zurueckzuweisen - wohl aber einer,
       die Freigabe zu sperren, und genau das tut pruefeFreigabe, wenn
       das Feld fehlt. Hier geht es nur um die FORM.

       Ist er da, muss er einer der drei Zustaende sein und einen Satz
       tragen. Ein unbekanntes Wort waere fuer den Owner keine Auskunft
       - und "irgendwas steht da" ist kein Zustand.
       ----------------------------------------------------------------- */
    if (i.asset !== undefined && i.asset !== null) {
      const a = i.asset;
      if (typeof a !== "object" || Array.isArray(a)) {
        return { ok: false, reason: "badAsset",
          message: "Eintrag " + i.candidateId + ": der Bildzustand ist kein Objekt." };
      }
      if (!ASSET_ZUSTAENDE.includes(a.zustand)) {
        return { ok: false, reason: "unknownAssetState",
          message: "Eintrag " + i.candidateId + " meldet einen unbekannten " +
            "Bildzustand: " + String(a.zustand) + "." };
      }
      if (typeof a.satz !== "string" || !a.satz.trim()) {
        return { ok: false, reason: "assetWithoutSentence",
          message: "Eintrag " + i.candidateId + ": ein Bildzustand ohne Satz " +
            "sperrt die Freigabe, ohne zu sagen warum." };
      }
      /* Zwei Quellen fuer dieselbe Aussage koennen auseinanderlaufen.
         `erreichbar` MUSS aus `zustand` folgen - sonst kaeme eine
         Uebertragung durch, die NICHT_ERREICHBAR meldet und trotzdem
         erreichbar: true mitschickt. */
      if (a.erreichbar !== undefined &&
          a.erreichbar !== (a.zustand === "ASSET_PUBLICLY_REACHABLE")) {
        return { ok: false, reason: "assetFlagContradictsState",
          message: "Eintrag " + i.candidateId + ": erreichbar=" +
            String(a.erreichbar) + " widerspricht " + String(a.zustand) + "." };
      }
    }

    /* -----------------------------------------------------------------
       VORSCHAU IST SENDUNG — NACHGERECHNET (§15/§17)

       Auch `text` darf fehlen. Ist es da, wird die Zusammensetzung
       nachgerechnet: Caption + Leerzeile + Tags muss GENAU das
       ergeben, was gesendet wuerde. Andernfalls zeigte die Karte eine
       Aufteilung, die es so nie gab - und der Owner gaebe etwas frei,
       das er in dieser Form nicht gelesen hat.
       ----------------------------------------------------------------- */
    if (i.text !== undefined && i.text !== null) {
      const t = i.text;
      if (typeof t !== "object" || Array.isArray(t)) {
        return { ok: false, reason: "badText",
          message: "Eintrag " + i.candidateId + ": die Textbestandteile sind " +
            "kein Objekt." };
      }
      const tags = t.hashtags === undefined || t.hashtags === null ? [] : t.hashtags;
      if (!Array.isArray(tags) || tags.some((x) => typeof x !== "string")) {
        return { ok: false, reason: "badHashtags",
          message: "Eintrag " + i.candidateId + ": hashtags muss eine Liste von " +
            "Zeichenketten sein." };
      }
      if (tags.length > MAX_HASHTAGS) {
        return { ok: false, reason: "tooManyHashtags",
          message: "Eintrag " + i.candidateId + " traegt " + tags.length +
            " Tags. Mehr als " + MAX_HASHTAGS + " sind nicht vorgesehen." };
      }
      /* Tags ohne nachrechenbare Grundlage sind eine Behauptung. */
      if (tags.length && (typeof t.captionBase !== "string" || !t.captionBase.trim())) {
        return { ok: false, reason: "hashtagsWithoutBase",
          message: "Eintrag " + i.candidateId + " zeigt Tags, aber keinen Text, " +
            "zu dem sie gehoeren. Dann laesst sich nicht nachrechnen, was " +
            "hinausginge." };
      }
      if (typeof t.captionBase === "string" && t.captionBase.trim() &&
          finalerText(t.captionBase, tags) !== nutz.caption) {
        return { ok: false, reason: "textDoesNotComposePayload",
          message: "Eintrag " + i.candidateId + ": Text plus Tags ergibt nicht " +
            "den Text, der veroeffentlicht wuerde. Die Vorschau IST die Sendung." };
      }
    }
  }

  /* Zwei Kandidaten mit derselben Kennung waeren zwei Karten fuer
     einen Beitrag - und der Owner entschiede zweimal ueber dasselbe. */
  const gesehen = new Set();
  for (const i of p.items) {
    if (gesehen.has(i.candidateId)) {
      return { ok: false, reason: "duplicateItem",
        message: "Kandidat " + i.candidateId + " steht zweimal in der Schlange." };
    }
    gesehen.add(i.candidateId);
  }

  return { ok: true, reason: null, message: null };
}

/**
 * Nimmt eine Projektion entgegen.
 *
 * Eine UNVOLLSTAENDIGE Projektion wird angenommen und NICHT abgewiesen.
 * Der Grund: sie ist der frischeste Stand, den es gibt, und ihn
 * abzulehnen hiesse, einen aelteren zu zeigen, der genauso unvollstaendig
 * waere - nur ohne es zu sagen. Die Luecke reist mit (`complete`,
 * `unresolved`) und wird angezeigt.
 */
async function handleQueueIngest(request, url, env) {
  const gate = requireAdmin(request, url, env);
  if (!gate.ok) return gate.response;

  const roh = await request.text();
  if (roh.length > QUEUE_MAX_BYTES) {
    return json({ error: "tooLarge", stored: false,
      message: "Die Projektion ist groesser als " + QUEUE_MAX_BYTES + " Bytes. " +
        "Eine Warteschlange ist eine Handvoll Beitraege." }, 413);
  }

  let projektion;
  try { projektion = JSON.parse(roh); }
  catch (err) { return json({ error: "badJson", stored: false }, 400); }

  const befund = pruefeProjektion(projektion);
  if (!befund.ok) {
    return json({ error: befund.reason, stored: false, message: befund.message }, 400);
  }

  if (!env.VU_SOCIAL_KV) {
    return json({ error: "noStorage", stored: false,
      message: "Ohne KV laesst sich keine Schlange halten." }, 503);
  }

  await writeQueue(env, Object.assign({}, projektion, {
    /* Wann SIE ankam - getrennt davon, wann sie GEBAUT wurde. Zwei
       verschiedene Fragen: die eine misst das Alter der Aussage, die
       andere den Abstand zum letzten Kontakt. */
    receivedAt: new Date().toISOString()
  }));

  return json({
    stored: true,
    activeCount: projektion.activeCount,
    items: projektion.items.length,
    complete: projektion.complete === true,
    unresolved: Array.isArray(projektion.unresolved) ? projektion.unresolved.length : 0,
    generatedAt: projektion.generatedAt,
    note: "Gespeichert, nicht nachgerechnet. activeCount stammt aus " + QUEUE_SOURCE + "."
  });
}

/* =====================================================================
   DER RUECKWEG: ENTSCHEIDUNGEN ABHOLEN

   ---------------------------------------------------------------------
   WARUM ABHOLEN UND NICHT ZUSTELLEN
   ---------------------------------------------------------------------

   Weil der Worker nicht ins Repository schreiben kann und nicht sollen
   darf. Eine Owner-Entscheidung gehoert dorthin, wo die Kandidaten
   liegen und wo decide-candidate.mjs sie auswertet - mit allem, was
   dort schon steht: der Ablehnungsgrund als Rueckmeldung ueber die
   AUSWAHL, der Zustandsuebergang durch die kanonische Maschine, die
   Herkunft des abgelehnten Kandidaten fuers Lernen.

   Der Worker haelt sie so lange fest. Der Orchestrator holt sie beim
   naechsten Lauf ab und quittiert. Das Journal ist ein Briefkasten und
   kein zweiter Datenbestand - und es leert sich nicht von selbst:
   abgeholt heisst quittiert, und quittiert heisst im Repository.

   ---------------------------------------------------------------------
   GELESEN MIT DEM ADMIN-SCHLUESSEL
   ---------------------------------------------------------------------

   Wie jeder maschinelle Endpunkt. Die Owner-Sitzung kommt hier nicht
   durch: sie darf entscheiden, nicht abraeumen.
   ===================================================================== */

async function handleDecisions(request, url, env) {
  const gate = requireAdmin(request, url, env);
  if (!gate.ok) return gate.response;

  if (request.method === "GET") {
    /* Standardmaessig nur die offenen. `?all=1` zeigt auch die schon
       uebernommenen - fuer den Fall, dass jemand nachsehen will, was
       wann hinausging. */
    const alleZeigen = url.searchParams.get("all") === "1";
    const eintraege = await listDecisions(env, { onlyOpen: !alleZeigen });
    return json({
      decisions: eintraege,
      open: eintraege.filter((d) => !d.consumedAt).length,
      note: "Abgeholt ist nicht quittiert. Erst der ACK nimmt eine Entscheidung " +
        "aus dem Briefkasten — und zwar dann, wenn sie im Repository steht."
    });
  }

  if (request.method !== "POST") {
    return json({ error: "methodNotAllowed" }, 405);
  }

  let body = {};
  try { body = await request.json(); } catch (err) { body = {}; }
  const ids = Array.isArray(body.acknowledge) ? body.acknowledge : [];
  if (!ids.length) {
    return json({ error: "nothingToAcknowledge",
      message: "Ohne Kennungen gibt es nichts zu quittieren." }, 400);
  }

  const quittiert = [];
  const unbekannt = [];
  const jetzt = new Date().toISOString();
  for (const id of ids) {
    const d = await markDecisionConsumed(env, String(id), jetzt);
    if (d) quittiert.push(d.candidateId); else unbekannt.push(String(id));
  }

  return json({
    acknowledged: quittiert,
    /* Eine Kennung, die es nicht gibt, ist kein Fehler des Aufrufers -
       aber sie stillschweigend als quittiert zu melden waere einer. */
    unknown: unbekannt,
    open: (await listDecisions(env, { onlyOpen: true })).length
  });
}

/* Lebendtest. Absichtlich ohne Zustand und ohne Kontodaten: er beantwortet
   "laeuft der Worker", nicht "wer ist verbunden". */
function handleHealth(env) {
  const { missing, weak } = configProblems(env);
  return json({
    worker: "vision-universe-social",
    alive: true,
    configured: missing.length === 0 && weak.length === 0,
    missingConfiguration: missing,
    weakConfiguration: weak,
    /* Welcher Meta-Dialog gilt. Ohne Schluessel ablesbar, weil genau das
       die Frage ist, die man von aussen beantworten koennen muss, wenn
       der Dialog die Redirect-URI ablehnt: schickt dieser Worker
       ueberhaupt die Business-Anmeldung? Die Konfigurations-ID selbst
       steht hier nicht — sie ist zwar kein Geheimnis, aber sie gehoert
       auch nicht in eine offene Antwort. */
    loginMode: loginMode(env.META_LOGIN_CONFIG_ID),

    /* WELCHE FASSUNG HIER ANTWORTET.
       ----------------------------------------------------------------
       Ein Deployment gilt nicht in derselben Sekunde ueberall. Drei Mal
       in diesem Projekt hat ein Schritt unmittelbar nach dem Deploy die
       ALTE Fassung erwischt und ihr Ergebnis fuer das neue gehalten —
       einmal fehlte ein Feld, einmal ein Endpunkt, einmal rechnete ein
       Budget mit einer veralteten Zahl. Jedes Mal antwortete die alte
       Fassung brav mit HTTP 200, und auf einen Statuscode zu warten half
       deshalb nicht.
     
       Diese Zeile beendet die Fehlerklasse: der Aufrufer wartet, bis
       hier der Commit steht, den er gerade deployt hat. Kein Statuscode,
       keine Zeitspanne — die Identitaet der Fassung. */
    build: env.VU_SOCIAL_BUILD || null
  });
}

/* ------------------------------------------------------------------ */

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    try {
      if (path === "/health") return handleHealth(env);

      /* ---------------------------------------------------------------
         DAS APPROVAL CENTER

         Vor `requireAdmin`, weil es ein EIGENES Tor mitbringt: eine
         Owner-Sitzung im Cookie statt eines Schluessels im Header oder
         in der Adresszeile. Ein Browser kann das eine nicht und darf
         das andere nicht (§10).

         `routeApproval` gibt `null` zurueck, wenn der Pfad nicht
         hierher gehoert — und beantwortet ALLES, was mit /approval
         beginnt, selbst. Auch das, was es nicht gibt: sonst faellt eine
         kuenftige Route unter /approval an dieser Stelle durch, bevor
         sie ihre eigene Pruefung hat.
         --------------------------------------------------------------- */
      /* `publishCore` wird HEREINGEREICHT und nicht importiert: sonst
         haenge index.js an approval.js und approval.js an index.js,
         und ein Zyklus an der Stelle, an der veroeffentlicht wird, ist
         die falsche Stelle fuer eine Feinheit der Modulreihenfolge.

         Ausserdem macht es sichtbar, was sonst versteckt waere: das
         Approval Center kann veroeffentlichen, WEIL der Router ihm
         diesen Weg gibt - und nur dann. Ohne ihn sendet es nicht und
         baut sich keinen eigenen. */
      const freigabe = await routeApproval(request, url, env, { publish: publishCore });
      if (freigabe) return freigabe;

      /* Der Callback traegt keinen Admin-Schluessel — Meta wuerde ihn
         nicht mitschicken. Er ist durch state und Cookie geschuetzt. */
      /* Story-Bilder: oeffentlich und nur lesend, weil Meta sie ohne Schluessel abholt. */
      if (path.startsWith("/social/story/asset/")) {
        if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "methodNotAllowed" }, 405);
        return await handleStoryAsset(path, env);
      }
      if (path === "/social/meta/callback") {
        if (request.method !== "GET") return json({ error: "methodNotAllowed" }, 405);
        return await handleCallback(request, url, env);
      }

      const auth = requireAdmin(request, url, env);
      if (!auth.ok) return auth.response;

      if (path === "/social/approval/queue") {
        /* Nur POST: dieser Endpunkt nimmt entgegen. Gelesen wird die
           Schlange ueber /approval - mit der Owner-Sitzung, nicht mit
           dem Admin-Schluessel. */
        if (request.method !== "POST") {
          return json({ error: "methodNotAllowed",
            message: "Die Schlange wird hier abgelegt, nicht gelesen." }, 405);
        }
        return await handleQueueIngest(request, url, env);
      }
      if (path === "/social/approval/decisions") {
        if (request.method !== "GET" && request.method !== "POST") {
          return json({ error: "methodNotAllowed" }, 405);
        }
        return await handleDecisions(request, url, env);
      }
      if (path === "/social/meta/connect") {
        if (request.method !== "GET") return json({ error: "methodNotAllowed" }, 405);
        return await handleConnect(request, url, env);
      }
      if (path === "/social/meta/status") {
        if (request.method !== "GET") return json({ error: "methodNotAllowed" }, 405);
        return await handleStatus(request, url, env);
      }
      if (path === "/social/meta/verify") {
        if (request.method !== "GET" && request.method !== "POST") {
          return json({ error: "methodNotAllowed" }, 405);
        }
        return await handleVerify(request, url, env);
      }
      if (path === "/social/meta/disconnect") {
        /* Nur POST: ein Trennen per GET waere ueber einen untergeschobenen
           Link ausloesbar. */
        if (request.method !== "POST") {
          return json({
            error: "methodNotAllowed",
            message: "Trennen nur per POST — ein GET waere ueber einen Link ausloesbar."
          }, 405);
        }
        return await handleDisconnect(request, url, env);
      }
      if (path === "/social/meta/smoke-publish") {
        /* Nur POST. Ein GET waere ueber einen untergeschobenen Link
           ausloesbar — und das Ergebnis waere ein oeffentlicher Beitrag. */
        if (request.method !== "POST") {
          return json({
            error: "methodNotAllowed",
            message: "Veroeffentlichen nur per POST — ein GET waere ueber einen Link ausloesbar.",
            published: false
          }, 405);
        }
        return await handleSmokePublish(request, url, env);
      }
      if (path === "/social/meta/publish") {
        /* Nur POST. Ein GET waere ueber einen untergeschobenen Link
           ausloesbar, und das Ergebnis waere ein oeffentlicher Beitrag. */
        if (request.method !== "POST") {
          return json({
            error: "methodNotAllowed",
            message: "Veroeffentlichen nur per POST — ein GET waere ueber einen Link ausloesbar.",
            published: false
          }, 405);
        }
        return await handlePublish(request, url, env);
      }
      if (path === "/social/reel/prepare") {
        if (request.method !== "POST") return json({ error: "methodNotAllowed", prepared: false }, 405);
        return await handleReelPrepare(request, url, env);
      }
      if (path === "/social/story/posted") {
        if (request.method !== "GET") return json({ error: "methodNotAllowed" }, 405);
        return await handleStoryPosted(env);
      }
      if (path === "/social/story/approve") {
        if (request.method !== "POST") return json({ error: "methodNotAllowed" }, 405);
        return await handleStoryApprove(request, env);
      }
      if (path === "/social/story/prepare") {
        if (request.method !== "POST") return json({ error: "methodNotAllowed", prepared: false }, 405);
        return await handleStoryPrepare(request, url, env);
      }
      if (path === "/social/reel/status") {
        if (request.method !== "GET") return json({ error: "methodNotAllowed" }, 405);
        return await handleReelStatus(request, url, env);
      }
      if (path === "/social/meta/profile") {
        if (request.method !== "GET") return json({ error: "methodNotAllowed" }, 405);
        return await handleProfile(request, url, env);
      }
      if (path === "/social/meta/insights") {
        /* Lesend. GET genuegt, weil nichts entsteht — im Gegensatz zu
           allem, was einen Beitrag erzeugt. */
        if (request.method !== "GET") return json({ error: "methodNotAllowed" }, 405);
        return await handleInsights(request, url, env);
      }
      if (path === "/social/meta/hashtag-search") {
        /* Lesend wie Insights: GET genuegt, weil nichts entsteht. */
        if (request.method !== "GET") return json({ error: "methodNotAllowed" }, 405);
        return await handleHashtagSearch(request, url, env);
      }
      if (path === "/social/meta/hashtag-capability") {
        if (request.method !== "GET") return json({ error: "methodNotAllowed" }, 405);
        return await handleHashtagCapability(request, url, env);
      }
      if (path === "/" || path === "/social" || path === "/social/meta") {
        const publicRecord = env.VU_SOCIAL_KV ? await readPublic(env) : { connected: false };
        return indexPage(publicRecord);
      }

      return json({ error: "notFound", path }, 404);
    } catch (err) {
      /* Ein unerwarteter Fehler darf nichts verraten. Die Meldung laeuft
         durch dieselbe Bereinigung wie alles andere. */
      return json({
        error: "internalError",
        message: redactText(String(err && err.message).slice(0, 200),
          [env && env.META_APP_SECRET, env && env.VU_SOCIAL_ADMIN_KEY])
      }, 500);
    }
  },

  /* Cron-Lauf (wrangler.toml, alle fuenf Minuten): setzt wartende, freigegebene Reels fort. Beruehrt nichts anderes
     und wirft nie - ein Fehler hier darf weder Bild noch Carousel noch die Routen beeintraechtigen. */
  async scheduled(event, env, ctx) {
    const lauf = verarbeiteWartendeReels(env).catch(() => null);
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(lauf);
    return await lauf;
  }
};

/* Fuer die Tests: die Bausteine einzeln pruefbar halten. */
export const __internals = {
  configProblems, redirectUri, requireAdmin, extractAdminKey, routeApproval,
  pruefeProjektion, handleQueueIngest, QUEUE_VERSION, QUEUE_SOURCE, QUEUE_MAX_BYTES,
  publishCore, handleDecisions,
  REEL_WINDOW_MIN_DEFAULT, REEL_PUBLISH_MAX, REEL_PUBLISH_GAP_MS,
  /* Fuer den kanonischen Regressionsfall vom 21.09.: der Nachweis
     fuehrt DIESE Funktionen vor, nicht eine Nachbildung von ihnen.
     Ein Vertrag, der gegen eine zweite Implementierung geprueft wird,
     beweist die zweite. */
  pruefeBild, jpegMasse,
  handleConnect, handleCallback, handleStatus, handleVerify, handleDisconnect,
  MIN_ADMIN_KEY_LENGTH
};
