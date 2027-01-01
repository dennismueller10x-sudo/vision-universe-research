/* =========================================================================
   VU SOCIAL — Stories (S1–S15). Test-Doubles fuer die Graph API.
   Es wird nie eine echte Story veroeffentlicht.

   Die Frage dieser Datei: Geht als Story genau das hinaus, was der Owner im
   Approval Center gesehen hat - jedes Bild einmal, oder gar nichts?
   ========================================================================= */
import test from "node:test";
import assert from "node:assert/strict";

import worker from "../src/index.js";
import { createEnv, request, TEST_ADMIN_KEY, TEST_BASE_URL, verbinde, PUBLISH_IG_ID, jpegBytes, jpegSha256 } from "./harness.mjs";
import { contentHash } from "../src/redact.js";
import { claimKey, readClaim, readQueue, putStoryAsset } from "../src/store.js";

const KEY = "?key=" + encodeURIComponent(TEST_ADMIN_KEY);
const IG = PUBLISH_IG_ID;
const INHALT = "story_2026-12-12_abc12345";

const b64 = (bytes) => Buffer.from(bytes).toString("base64");
const bild = (n) => jpegBytes({ width: 1080, height: 1920, fuellung: n });

/** Nur die Graph API; Story-Bilder beantwortet der Worker selbst aus dem Speicher. */
function welt(options = {}) {
  const aufrufe = [];
  const gescheitert = new Set();
  let n = 0;
  const fetchImpl = async (rawUrl, init = {}) => {
    const url = new URL(rawUrl);
    const methode = (init && init.method) || "GET";
    const pfad = url.pathname.split("/").slice(2).join("/");
    const body = init && init.body ? String(init.body) : "";
    aufrufe.push({ host: url.hostname, pfad, methode, url: rawUrl, body });
    if (!url.hostname.includes("graph.")) return new Response("", { status: 404 });
    const json = (b, status = 200) => ({ ok: status < 300, status,
      text: () => Promise.resolve(JSON.stringify(b)), headers: new Headers({ "content-type": "application/json" }) });
    if (pfad === `${IG}/media` && methode === "POST") {
      n += 1;
      if (options.containerFehlerAb && n >= options.containerFehlerAb) {
        return json({ error: { message: "Invalid image", code: 9004 } }, 400);
      }
      return json({ id: "story_container_" + n });
    }
    if (pfad.startsWith("story_container_")) {
      const st = gescheitert.has(pfad) ? options.statusNachFehler : "FINISHED";
      return json({ status_code: st, status: st });
    }
    if (pfad === `${IG}/media_publish` && methode === "POST") {
      const c = (body.match(/creation_id=([^&]+)/) || url.search.match(/creation_id=([^&]+)/) || [])[1] || "x";
      /* Meta antwortet mit Fehler (einmal, oder bei jedem Versuch). */
      if (options.publishFehlerBei && c === "story_container_" + options.publishFehlerBei
        && (options.publishFehlerImmer || !gescheitert.has(c))) {
        gescheitert.add(c);
        return json({ error: { message: "An unknown error occurred", code: 1, is_transient: true } }, 500);
      }
      return json({ id: "story_media_" + String(c).split("_").pop() });
    }
    if (pfad.startsWith("story_media_")) {
      return json({ id: pfad, permalink: "https://www.instagram.com/stories/visionuniverse/1/",
        timestamp: "2026-12-12T12:00:00+0000", media_type: "IMAGE" });
    }
    return json({ error: { message: "unerwartet: " + pfad, code: 100 } }, 404);
  };
  return { fetchImpl, aufrufe };
}

async function aufbau(options = {}) {
  const g = welt(options);
  const env = createEnv(Object.assign({
    META_IG_ALLOWED_USERNAMES: "visionuniverse",
    VU_SOCIAL_AUTOPUBLISH: options.autopublish || "off",
    VU_SOCIAL_POLL_WAIT_MS: "0",
    __graph: g, __fetchImpl: g.fetchImpl
  }, options.env || {}));
  await verbinde(env, {});
  return { env, g };
}

const post = (pfad, body, mitSchluessel = true) => request(pfad + (mitSchluessel ? KEY : ""),
  { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
const vorbereiten = (env, over = {}) => worker.fetch(post("/social/story/prepare",
  Object.assign({ contentId: INHALT, title: "Marktbriefing + 2 News", frames: [1, 2, 3].map((n) => ({ jpegBase64: b64(bild(n)), label: "Bild " + n })) }, over)), env);

async function vorbereitet(env) {
  const r = await vorbereiten(env);
  assert.equal(r.status, 201, await r.clone().text());
  const prep = await r.json();
  const q = await readQueue(env);
  return { prep, item: q.items.find((i) => i.candidateId === prep.candidateId) };
}

async function sitzung(env) {
  const s = await worker.fetch(request("/approval/session", { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ adminKey: TEST_ADMIN_KEY }) }), env);
  return s.headers.get("set-cookie").split(";")[0];
}
const tun = (env, cookie, pfad, daten) => worker.fetch(request(pfad, { method: "POST",
  headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(daten || {}) }), env);

const angelegt = (g) => g.aufrufe.filter((a) => a.pfad === `${IG}/media` && a.methode === "POST");
const freigaben = (g) => g.aufrufe.filter((a) => a.pfad === `${IG}/media_publish` && a.methode === "POST");

/* ============================================================ VORBEREITEN */

test("S1 · prepare braucht Admin-Schluessel und POST", async () => {
  const { env, g } = await aufbau();
  assert.equal((await worker.fetch(post("/social/story/prepare", { contentId: INHALT }, false), env)).status, 401);
  assert.equal((await worker.fetch(request("/social/story/prepare" + KEY), env)).status, 405);
  assert.equal(g.aufrufe.length, 0);
});

test("S2 · prepare legt Bilder und Karte an, veroeffentlicht nichts", async () => {
  const { env, g } = await aufbau();
  const { prep, item } = await vorbereitet(env);
  assert.equal(prep.published, false);
  assert.equal(prep.frames, 3);
  assert.deepEqual(prep.warnings, []);
  assert.equal(item.payload.kind, "STORY");
  assert.equal(item.payload.caption, "");
  assert.equal(item.payload.imageUrls.length, 3);
  for (const u of item.payload.imageUrls) assert.match(u, new RegExp("^" + TEST_BASE_URL + "/social/story/asset/[a-f0-9]{32}/[1-3]\\.jpg$"));
  assert.equal(item.contentHash, await contentHash({ contentId: INHALT, imageUrl: item.payload.imageUrl,
    imageUrls: item.payload.imageUrls, caption: "", mediaType: "STORIES" }));
  assert.equal(item.asset.slides.length, 3);
  assert.equal(item.asset.slides[1].sha256, await jpegSha256(bild(2)));
  assert.deepEqual(item.asset.dimensions, { width: 1080, height: 1920 });
  assert.equal(angelegt(g).length, 0);
  assert.equal(await readClaim(env, INHALT), null);
});

test("S3 · Die Bilder sind oeffentlich abrufbar, genau diese Bytes; Fremdes gibt 404", async () => {
  const { env } = await aufbau();
  const { item } = await vorbereitet(env);
  const r = await worker.fetch(request(item.payload.imageUrls[1]), env);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "image/jpeg");
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), bild(2));
  assert.equal((await worker.fetch(request("/social/story/asset/" + "0".repeat(32) + "/1.jpg"), env)).status, 404);
  assert.equal((await worker.fetch(request("/social/story/asset/" + "a".repeat(32) + "/11.jpg"), env)).status, 404);
  /* `..` loest der URL-Parser vorher auf: das landet beim geschuetzten Status, nicht bei Daten. */
  assert.equal((await worker.fetch(request("/social/story/asset/../../meta/status"), env)).status, 401);
  assert.equal((await worker.fetch(request(item.payload.imageUrls[0], { method: "POST" }), env)).status, 405);
});

test("S4 · prepare weist Unbrauchbares ab", async () => {
  const { env } = await aufbau();
  for (const [over, grund] of [
    [{ contentId: "a b" }, "contentIdInvalid"],
    [{ frames: [] }, "framesInvalid"],
    [{ frames: Array.from({ length: 11 }, () => ({ jpegBase64: b64(bild(1)) })) }, "framesInvalid"],
    [{ frames: [{ jpegBase64: b64(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 1, 2])) }] }, "frameNotJpeg"],
    [{ frames: [{ jpegBase64: "kein base64 !!" }] }, "frameNotJpeg"]
  ]) {
    const r = await vorbereiten(env, over);
    assert.equal(r.status, 400, grund);
    assert.equal((await r.json()).error, grund);
  }
  const quer = await vorbereiten(env, { contentId: "story_quer", frames: [{ jpegBase64: b64(jpegBytes({ width: 1920, height: 1080 })) }] });
  assert.deepEqual((await quer.json()).warnings, ["FRAME_NOT_PORTRAIT"]);
});

/* ============================================================ VEROEFFENTLICHEN */

test("S5 · Ohne Freigabe nichts - auch nicht ueber den Admin-Weg", async () => {
  const { env, g } = await aufbau();
  const { item } = await vorbereitet(env);
  const r = await worker.fetch(post("/social/meta/publish", { contentId: INHALT, mediaType: "STORIES",
    imageUrl: item.payload.imageUrl, imageUrls: item.payload.imageUrls, caption: "" }), env);
  assert.equal(r.status, 403);
  assert.equal(angelegt(g).length, 0);
});

test("S6 · Freigabe im Approval Center: drei Story-Container, drei Freigaben, ein Anspruch", async () => {
  const { env, g } = await aufbau();
  const { item } = await vorbereitet(env);
  const cookie = await sitzung(env);

  const karte = await (await worker.fetch(request("/approval/" + item.candidateId, { headers: { cookie } }), env)).text();
  assert.match(karte, /Instagram-Story mit 3 Bildern/);
  for (const u of item.payload.imageUrls) assert.ok(karte.includes(u), "Karte zeigt " + u);

  const rueckfrage = await (await tun(env, cookie, `/approval/${item.candidateId}/approve`, { fingerprint: item.contentHash })).text();
  assert.match(rueckfrage, /Story wirklich posten\?/);
  assert.equal(angelegt(g).length, 0, "Die Rueckfrage sendet nichts");

  const r = await tun(env, cookie, `/approval/${item.candidateId}/publish`, { fingerprint: item.contentHash });
  assert.equal(r.status, 200, await r.clone().text());
  const a = angelegt(g);
  assert.equal(a.length, 3);
  for (let i = 0; i < 3; i += 1) {
    const p = new URLSearchParams(a[i].body || new URL(a[i].url).search);
    assert.equal(p.get("media_type"), "STORIES");
    assert.equal(p.get("image_url"), item.payload.imageUrls[i], "Reihenfolge bleibt");
    assert.equal(p.get("caption"), null, "Story ohne Text");
  }
  assert.equal(freigaben(g).length, 3);
  const c = await readClaim(env, INHALT);
  assert.equal(c.state, "PUBLISHED");
  assert.equal(c.via, "APPROVAL");
  assert.equal(c.storyFrames.length, 3);

  /* Zweiter Druck: kein zweiter Beitrag. */
  await tun(env, cookie, `/approval/${item.candidateId}/publish`, { fingerprint: item.contentHash });
  assert.equal(freigaben(g).length, 3);
});

test("S7 · Ein veralteter Tab gibt die Story nicht frei", async () => {
  const { env, g } = await aufbau();
  const { item } = await vorbereitet(env);
  const cookie = await sitzung(env);
  const r = await tun(env, cookie, `/approval/${item.candidateId}/publish`, { fingerprint: "0".repeat(64) });
  assert.notEqual(r.status, 200);
  assert.equal(angelegt(g).length, 0);
});

test("S8 · Ausgetauschtes Bild nach der Vorschau: nichts wird gesendet", async () => {
  const { env, g } = await aufbau();
  const { item } = await vorbereitet(env);
  const token = item.payload.imageUrls[2].match(/asset\/([a-f0-9]{32})\//)[1];
  await putStoryAsset(env, token, 3, bild(99));
  const cookie = await sitzung(env);
  const r = await tun(env, cookie, `/approval/${item.candidateId}/publish`, { fingerprint: item.contentHash });
  assert.notEqual(r.status, 200);
  assert.equal(angelegt(g).length, 0, "Auch Bild 1 und 2 gehen nicht hinaus");
  assert.equal((await readClaim(env, INHALT)).stage, "imageCheck");
});

test("S9 · Freigabe fuer andere Bilder oder als Carousel gilt nicht", async () => {
  const { env, g } = await aufbau();
  const { item } = await vorbereitet(env);
  const approval = { candidateId: item.candidateId, approvedBy: "owner", contentHash: item.contentHash };
  const basis = { contentId: INHALT, imageUrl: item.payload.imageUrl, imageUrls: item.payload.imageUrls, caption: "", approval };
  for (const over of [
    { mediaType: undefined },
    { mediaType: "STORIES", imageUrls: item.payload.imageUrls.slice(0, 2) },
    { mediaType: "STORIES", contentId: "anderes" }
  ]) {
    const r = await worker.fetch(post("/social/meta/publish", Object.assign({}, basis, over)), env);
    assert.equal(r.status, 409, JSON.stringify(over));
  }
  const mitText = await worker.fetch(post("/social/meta/publish", Object.assign({}, basis, { mediaType: "STORIES", caption: "x" })), env);
  assert.equal((await mitText.json()).error, "storyWithCaption");
  assert.equal(angelegt(g).length, 0);
});

test("S10 · Scheitert Bild 2 bei Meta, haelt der Anspruch Bild 1 fest und sperrt Wiederholungen", async () => {
  const { env, g } = await aufbau({ containerFehlerAb: 2 });
  const { item } = await vorbereitet(env);
  const cookie = await sitzung(env);
  const r = await tun(env, cookie, `/approval/${item.candidateId}/publish`, { fingerprint: item.contentHash });
  assert.notEqual(r.status, 200);
  assert.equal(freigaben(g).length, 1);
  const c = await readClaim(env, INHALT);
  assert.equal(c.state, "FAILED");
  assert.equal(c.storyFrames.length, 1);
  assert.equal(c.error.slide, 2);
  const nochmal = await worker.fetch(post("/social/meta/publish", { contentId: INHALT, mediaType: "STORIES",
    imageUrl: item.payload.imageUrl, imageUrls: item.payload.imageUrls, caption: "",
    approval: { candidateId: item.candidateId, contentHash: item.contentHash } }), env);
  assert.equal(nochmal.status, 409);
  assert.equal(freigaben(g).length, 1, "Bild 1 wird nicht doppelt gepostet");
});

test("S11 · Eine einmal versuchte contentId laesst sich nicht neu vorbereiten", async () => {
  const { env } = await aufbau();
  const { item } = await vorbereitet(env);
  const cookie = await sitzung(env);
  await tun(env, cookie, `/approval/${item.candidateId}/publish`, { fingerprint: item.contentHash });
  const r = await vorbereiten(env);
  assert.equal(r.status, 409);
  assert.equal((await r.json()).error, "alreadyPublished");
});

test("S12 · Eine Story mit einem Bild geht ebenfalls", async () => {
  const { env, g } = await aufbau();
  const r = await vorbereiten(env, { contentId: "story_eins", frames: [{ jpegBase64: b64(bild(5)) }] });
  const prep = await r.json();
  const item = (await readQueue(env)).items.find((i) => i.candidateId === prep.candidateId);
  assert.equal(item.contentHash, await contentHash({ contentId: "story_eins", imageUrl: item.payload.imageUrl,
    caption: "", mediaType: "STORIES" }));
  const cookie = await sitzung(env);
  const p = await tun(env, cookie, `/approval/${item.candidateId}/publish`, { fingerprint: item.contentHash });
  assert.equal(p.status, 200, await p.clone().text());
  assert.equal(freigaben(g).length, 1);
});

/* ============================================================ FREIGABE AUS DEM CHAT */

const chat = (env, body, mitSchluessel = true) => worker.fetch(post("/social/story/approve", body, mitSchluessel), env);

test("S13 · Chat-Freigabe: nur mit Admin-Schluessel, POST und dem Abdruck aus der Vorbereitung", async () => {
  const { env, g } = await aufbau();
  const { prep } = await vorbereitet(env);
  assert.match(prep.contentHash, /^[a-f0-9]{64}$/);
  assert.equal((await chat(env, { candidateId: prep.candidateId, contentHash: prep.contentHash }, false)).status, 401);
  assert.equal((await worker.fetch(request("/social/story/approve" + KEY), env)).status, 405);
  assert.equal((await chat(env, { candidateId: prep.candidateId })).status, 400);
  assert.equal((await chat(env, { candidateId: "cand_x", contentHash: prep.contentHash })).status, 400);
  const falsch = await chat(env, { candidateId: prep.candidateId, contentHash: "0".repeat(64) });
  assert.equal(falsch.status, 409);
  assert.equal((await falsch.json()).error, "STALE_CANDIDATE");
  assert.equal(angelegt(g).length, 0);
  assert.equal(await readClaim(env, INHALT), null);
});

test("S14 · Chat-Freigabe sendet genau die gezeigte Story, ein zweiter Ruf sendet nichts", async () => {
  const { env, g } = await aufbau();
  const { prep } = await vorbereitet(env);
  const r = await chat(env, { candidateId: prep.candidateId, contentHash: prep.contentHash });
  const e = await r.json();
  assert.equal(r.status, 200, JSON.stringify(e));
  assert.equal(e.published, true);
  assert.equal(angelegt(g).length, 3);
  assert.equal(freigaben(g).length, 3);
  for (const a of angelegt(g)) assert.match(a.body + a.url, /STORIES/);
  const zweit = await chat(env, { candidateId: prep.candidateId, contentHash: prep.contentHash });
  const z = await zweit.json();
  assert.equal(z.alreadyDecided, true);
  assert.equal(z.published, true);
  assert.equal(freigaben(g).length, 3);
  /* Das Approval Center zeigt dieselbe Entscheidung: kein zweiter Weg zum zweiten Beitrag. */
  const cookie = await sitzung(env);
  await tun(env, cookie, "/approval/" + prep.candidateId + "/publish", { fingerprint: prep.contentHash });
  assert.equal(freigaben(g).length, 3);
});

test("S15 · Chat-Freigabe mit ausgetauschtem Bild sendet nichts", async () => {
  const { env, g } = await aufbau();
  const { prep, item } = await vorbereitet(env);
  const token = item.payload.imageUrls[0].split("/").slice(-2)[0];
  await putStoryAsset(env, token, 2, bild(9));
  const r = await chat(env, { candidateId: prep.candidateId, contentHash: prep.contentHash });
  assert.notEqual(r.status, 200);
  assert.equal((await r.json()).published, false);
  assert.equal(angelegt(g).length, 0);
});

/* ============================================================ WAS SCHON LIEF */

test("S16 · posted: nur veroeffentlichte Storys, mit Titel und Quelle", async () => {
  const { env } = await aufbau();
  const r = await vorbereiten(env, { frames: [1, 2].map((n) => ({ jpegBase64: b64(bild(n)), label: "News " + n,
    source: "https://www.visionuniverse.de/news/artikel-" + n + "/" })) });
  const prep = await r.json();
  const liste = async () => (await worker.fetch(request("/social/story/posted" + KEY), env)).json();
  assert.equal((await worker.fetch(request("/social/story/posted"), env)).status, 401);
  assert.deepEqual((await liste()).posted, [], "vorbereitet ist nicht gepostet");
  const f = await chat(env, { candidateId: prep.candidateId, contentHash: prep.contentHash });
  assert.equal(f.status, 200);
  const p = (await liste()).posted;
  assert.deepEqual(p.map((x) => [x.titel, x.quelle]), [["News 1", "https://www.visionuniverse.de/news/artikel-1/"],
    ["News 2", "https://www.visionuniverse.de/news/artikel-2/"]]);
});

test("S17 · Meta meldet Fehler, das Bild steht aber schon (Container PUBLISHED): kein zweiter Versand, Story gilt als veroeffentlicht", async () => {
  const { env, g } = await aufbau({ publishFehlerBei: 3, statusNachFehler: "PUBLISHED" });
  const { prep } = await vorbereitet(env);
  const r = await chat(env, { candidateId: prep.candidateId, contentHash: prep.contentHash });
  const e = await r.json();
  assert.equal(e.published, true, JSON.stringify(e));
  assert.equal(freigaben(g).length, 3, "Bild 3 wird nicht ein zweites Mal gesendet");
  const c = await readClaim(env, INHALT);
  assert.equal(c.state, "PUBLISHED");
  assert.equal(c.storyFrames.length, 3);
});

test("S18 · Meta meldet Fehler, Container noch FINISHED: genau ein zweiter Versuch", async () => {
  const { env, g } = await aufbau({ publishFehlerBei: 2, statusNachFehler: "FINISHED" });
  const { prep } = await vorbereitet(env);
  const r = await chat(env, { candidateId: prep.candidateId, contentHash: prep.contentHash });
  const e = await r.json();
  assert.equal(e.published, true, JSON.stringify(e));
  assert.equal(freigaben(g).length, 4);
});

test("S19 · Scheitert auch der zweite Versuch, bleibt es unklar und es wird nicht weiter gesendet", async () => {
  const { env, g } = await aufbau({ publishFehlerBei: 2, statusNachFehler: "FINISHED", publishFehlerImmer: true });
  const { prep } = await vorbereitet(env);
  const r = await chat(env, { candidateId: prep.candidateId, contentHash: prep.contentHash });
  const e = await r.json();
  assert.equal(e.published, false);
  assert.equal(e.error, "PUBLISH_UNCERTAIN");
  assert.equal(freigaben(g).length, 3, "Bild 1, Bild 2 zweimal, Bild 3 nie");
});

test("S20 · Container in unbekanntem Zustand: kein zweiter Versuch, PUBLISH_UNCERTAIN", async () => {
  const { env, g } = await aufbau({ publishFehlerBei: 1, statusNachFehler: "IN_PROGRESS" });
  const { prep } = await vorbereitet(env);
  const r = await chat(env, { candidateId: prep.candidateId, contentHash: prep.contentHash });
  const e = await r.json();
  assert.equal(e.error, "PUBLISH_UNCERTAIN");
  assert.equal(freigaben(g).length, 1);
});
