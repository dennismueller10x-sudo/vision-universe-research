/* =========================================================================
   WAECHTER GEGEN MASSENVERLUST (Vorfall 30.12.2026, Lauf 52686743544)

   ML-1/2  die echten Bestaende: der Vorfall ist rot, der Heilungslauf nicht.
   ML-3    legitime Abgaenge: aus dem Umfang genommen, einzelne veraltete.
   ML-4    golden-preview ohne Herkunft ist rot.
   ML-5    Ausnahme nur befristet und begruendet.
   ML-6    Ende zu Ende im flachen Git-Klon, Git-Fehler bricht hart ab.
   ML-7    Der Schritt steht vor Gate B und damit vor dem Commit.
   ========================================================================= */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { isolatedGitEnv } from "../../scripts/ci/isolated-git-env.mjs";
import { massLoss, missingProvenance, allowedLoss, FACTORS, PEERS, PAGES, GOLDEN, CONFIG } from "../../scripts/market/assert-no-mass-loss.mjs";
import { SECURITY_MASTER_FILE } from "../../scripts/market/universe-source.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCRIPT = join(ROOT, "scripts", "market", "assert-no-mass-loss.mjs");
const cfg = JSON.parse(readFileSync(join(ROOT, CONFIG), "utf8")).massLoss;
const HEUTE = "2026-12-30";
const fx = JSON.parse(readFileSync(join(ROOT, "quant", "tests", "fixtures", "mass-loss-20261230.json"), "utf8"));
const alle = fx.tickers.split(" ");
function bestand(name, k) {
  const weg = new Set();
  for (const r of fx.states[name][k].split(" ").filter(Boolean)) { const [a, b = a] = r.split("-").map(Number); for (let i = a; i <= b; i++) weg.add(i); }
  return alle.filter((_, i) => !weg.has(i));
}
const stand = (n) => ({ factors: bestand(n, "factors"), peers: bestand(n, "peers"), pages: bestand(n, "pages") });
const vergleich = (a, b) => massLoss({ vorher: stand(a), jetzt: stand(b), umfang: new Set(bestand(b, "umfang")), erlaubt: allowedLoss(cfg, HEUTE) });

test("ML-1 · der Vorfall (9bbf7293e2 gegen den Vorgaenger) ist in allen drei Bestaenden rot", () => {
  const r = vergleich("vorher", "vorfall");
  assert.deepEqual(r.map((b) => b.lost.length), [394, 366, 361]);
  assert.ok(r.every((b) => b.rot));
  assert.ok(r[2].lost.includes("XOM") && r[2].lost.includes("JNJ"));
});

test("ML-2 · der Heilungslauf (fc00bdb989) ist beim Titelbestand gruen, gegen den Vorfall wie gegen den Stand davor", () => {
  assert.ok(vergleich("vorfall", "geheilt").every((b) => !b.rot));
  assert.ok(vergleich("vorher", "geheilt").every((b) => !b.rot && b.lost.length <= 13));
});

test("ML-3 · aus dem Umfang genommene Titel zaehlen nicht, einzelne veraltete gehen durch, die Schwelle greift genau", () => {
  const v = { factors: alle, peers: alle, pages: alle };
  const lauf = (weg, umfang) => { const j = alle.slice(weg); return massLoss({ vorher: v, jetzt: { factors: j, peers: j, pages: j }, umfang, erlaubt: cfg.maxLostInScope }); };
  assert.ok(lauf(300, new Set(alle.slice(300))).every((b) => !b.rot && b.lost.length === 0), "Eignungslauf nimmt 300 heraus");
  assert.ok(lauf(cfg.maxLostInScope, new Set(alle)).every((b) => !b.rot));
  assert.ok(lauf(cfg.maxLostInScope + 1, new Set(alle)).every((b) => b.rot));
  assert.throws(() => massLoss({ vorher: { factors: [], peers: alle, pages: alle }, jetzt: v, umfang: new Set(alle), erlaubt: 50 }), /Vergleichsstand ist leer/);
});

const gold = (extra = {}) => ({ ticker: "MSFT", exchange: "NASDAQ", currency: "USD", adjustmentStatus: "adjusted",
  fetchedAt: "2026-12-28T23:06:44Z", updatedAt: "2026-12-28T23:06:44Z", ...extra });

test("ML-4 · golden-preview ohne Herkunft (Kopf von fc00bdb989) wird mit den fehlenden Feldern genannt", () => {
  assert.deepEqual(missingProvenance([gold()]), []);
  assert.deepEqual(missingProvenance([{ ticker: "MSFT", adjustmentStatus: "adjusted", updatedAt: null, restoredFrom: "history-store" }]),
    [{ ticker: "MSFT", fehlt: ["exchange", "currency", "fetchedAt", "updatedAt"] }]);
});

test("ML-5 · eine Ausnahme gilt nur befristet und mit Grund", () => {
  const mit = (exception) => ({ maxLostInScope: 50, exception });
  const a = { until: "2026-12-31", maxLostInScope: 240, reason: "neue Frischeregel" };
  assert.equal(allowedLoss(mit(null), HEUTE), 50);
  assert.equal(allowedLoss(mit(a), HEUTE), 240);
  assert.equal(allowedLoss(mit(a), "2027-01-01"), 50);
  assert.throws(() => allowedLoss(mit({ ...a, reason: "" }), HEUTE), /reason/);
  assert.throws(() => allowedLoss({}, HEUTE), /maxLostInScope fehlt/);
});

test("ML-6 · Ende zu Ende im flachen Klon: normaler Tag 0, Massenverlust 1, fehlende Herkunft 1, unlesbare Basis 2", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vu-mass-loss-"));
  try {
    const env = isolatedGitEnv({ GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" });
    const git = (cwd, ...a) => { const r = spawnSync("git", a, { cwd, env, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };
    const quelle = join(tmp, "quelle"), klon = join(tmp, "klon");
    const w = (root, p, v) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), JSON.stringify(v)); };
    const titel = Array.from({ length: 120 }, (_, i) => "T" + i);
    const daten = (root, da, golden) => {
      w(root, FACTORS, { securities: da.map((ticker) => ({ ticker })), skipped: titel.filter((t) => !da.includes(t)).map((ticker) => ({ ticker, reason: "FAIL", message: "unexplained_adjustment_step" })) });
      w(root, PEERS, { rowColumns: ["ticker"], rows: da.map((t) => [t]) });
      rmSync(join(root, PAGES), { recursive: true, force: true });
      for (const t of da) w(root, PAGES + "/" + t + ".json", {});
      w(root, GOLDEN + "/ref_MSFT.json", golden);
    };
    w(quelle, CONFIG, { massLoss: { maxLostInScope: 50, exception: null } });
    w(quelle, SECURITY_MASTER_FILE, { decisions: titel.map((ticker) => ({ ticker, securityId: "ref_" + ticker, instrument_type: "EQUITY_COMMON", product_eligibility: "ELIGIBLE" })) });
    daten(quelle, titel, gold());
    git(quelle, "init", "-q"); git(quelle, "add", "-A"); git(quelle, "commit", "-qm", "a");
    git(quelle, "commit", "-q", "--allow-empty", "-m", "b");
    git(tmp, "clone", "-q", "--depth", "1", "file://" + quelle, klon);
    const lauf = (...a) => spawnSync(process.execPath, [SCRIPT, "--root=" + klon, ...a], { env, encoding: "utf8" });

    daten(klon, titel.slice(5), gold());
    const ok = lauf(); assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    daten(klon, titel.slice(60), gold());
    const rot = lauf(); assert.equal(rot.status, 1, rot.stdout + rot.stderr);
    assert.match(rot.stdout, /Massenverlust Aktienseiten::60 Titel/); assert.match(rot.stdout, /"unexplained_adjustment_step":60/);
    daten(klon, titel, gold({ updatedAt: null, currency: undefined }));
    const ohne = lauf(); assert.equal(ohne.status, 1); assert.match(ohne.stdout, /golden-preview ohne Herkunft::MSFT: currency, updatedAt/);
    daten(klon, titel, gold());
    assert.equal(lauf("--base=HEAD~1").status, 2, "im flachen Klon nicht erreichbar: hart, nicht still gruen");
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("ML-7 · der Schritt steht nach dem Discover-Bau, vor Commit und Push und ohne Sonderbedingung", () => {
  const wf = readFileSync(join(ROOT, ".github", "workflows", "market-data-refresh.yml"), "utf8");
  const schritte = wf.split(/\n      - /).slice(1);
  const idx = (re) => schritte.findIndex((s) => re.test(s));
  const i = idx(/run: node scripts\/market\/assert-no-mass-loss\.mjs/);
  assert.ok(i > idx(/build-discover-data\.mjs/) && i < idx(/^name: Commit und Push/));
  assert.doesNotMatch(schritte[i], /^\s+(if|continue-on-error):/m);
});
