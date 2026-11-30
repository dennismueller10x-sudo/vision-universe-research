/* Elliott-Aktienseite (Prüfung 29.11.2026): zwischen „Wellen · Tageschart“ und dem Chart stand der Text „null“.
   Ursache: host.append(…, overNote, o.chartCard) – overNote ist null, solange die Zählung nicht überholt ist, und
   ParentNode.append() schreibt null als Text. Gehalten wird: die Wellenseite hängt leere Knoten nicht an. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../app/page-chartbild.js", import.meta.url), "utf8");

test("Wellenseite: der Hinweis „Zählung überholt“ wird nur angehängt, wenn es ihn gibt", () => {
  assert.match(src, /var overNote = over \? el\("p"[^\n]*: null;/, "overNote ist ohne überholte Zählung null");
  assert.doesNotMatch(src, /append\([^;\n]*\boverNote\b/, "overNote steht nicht als Argument in append()");
  assert.match(src, /\[overNote, o\.chartCard\]\.forEach\(function \(n\) \{ if \(n\) host\.append\(n\); \}\);/);
});
