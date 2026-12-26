/* WR · Jeder Name unter on.workflow_run.workflows passt zu einem bestehenden Workflow (Feld name: einer Datei unter
   .github/workflows). GitHub meldet einen falschen Namen nicht, der Ausloeser bleibt einfach still (26.12.2026: content.yml
   hiess inzwischen „Content (Marktbriefing, …)“, pages-release.yml wartete auf „Content (News, …)“, Content-Laeufe lieferten
   sich nicht mehr selbst aus). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../../.github/workflows/", import.meta.url);
const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).sort();
const read = (f) => readFileSync(new URL(f, dir), "utf8");
const unquote = (s) => s.trim().replace(/\s+#.*$/, "").trim().replace(/^(["'])(.*)\1$/, "$2");
const indent = (s) => s.search(/\S/);

/** Namen unter workflow_run.workflows einer Datei, als [{ line, name }]. */
export function workflowRunNames(src) {
  const L = src.split("\n"), out = [];
  for (let i = 0; i < L.length; i++) {
    if (!/^\s*workflow_run:\s*(#.*)?$/.test(L[i])) continue;
    const base = indent(L[i]);
    for (let j = i + 1; j < L.length; j++) {
      const s = L[j];
      if (!s.trim() || /^\s*#/.test(s)) continue;
      if (indent(s) <= base) break;
      const m = /^(\s*)workflows:\s*(.*)$/.exec(s);
      if (!m) continue;
      const rest = m[2].replace(/\s+#.*$/, "").trim();
      if (rest.startsWith("[")) {
        rest.replace(/^\[|\]$/g, "").split(/,(?=(?:[^"']*["'][^"']*["'])*[^"']*$)/).map(unquote).filter(Boolean)
          .forEach((name) => out.push({ line: j + 1, name }));
        continue;
      }
      const own = m[1].length;
      for (let k = j + 1; k < L.length; k++) {
        const t = L[k];
        if (!t.trim() || /^\s*#/.test(t)) continue;
        const item = /^\s*-\s+(.+)$/.exec(t);
        if (!item || indent(t) < own) break;
        out.push({ line: k + 1, name: unquote(item[1]) });
      }
    }
  }
  return out;
}

const names = new Map(files.map((f) => {
  const m = /^name:\s*(.+)$/m.exec(read(f));
  return [m ? unquote(m[1]) : ".github/workflows/" + f, f];
}));

test("WR-1 · jeder workflow_run-Name gehoert zu einem bestehenden Workflow", () => {
  const fehlt = [], gefunden = [];
  for (const f of files) for (const r of workflowRunNames(read(f))) {
    gefunden.push(r.name);
    if (!names.has(r.name)) fehlt.push(f + ":" + r.line + " " + JSON.stringify(r.name));
  }
  assert.ok(gefunden.length > 20, "Erkennung greift (" + gefunden.length + " Namen)");
  assert.deepEqual(fehlt, [], "Name an den aktuellen name: des Workflows anpassen");
});

test("WR-2 · Erkennung: Liste, Inline-Liste, Anfuehrungszeichen, Kommentare", () => {
  const src = 'on:\n  workflow_run:\n    # x\n    workflows:\n      - "A (b, c)"\n      - D # Kommentar\n    types: [completed]\n' +
    '  other:\n    workflows:\n      - X\njobs:\n  j:\n    on2:\n      workflow_run:\n        workflows: [\'E, f\', "G"]\n';
  assert.deepEqual(workflowRunNames(src).map((r) => r.name), ["A (b, c)", "D", "E, f", "G"]);
});
