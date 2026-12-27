import test from "node:test";
import assert from "node:assert/strict";
import { ex13 } from "./anlagen.mjs";
test("Verzeichnisseite: nur Anlage 13, auch ueber den Betrachter verlinkt", () => {
  const z = (h, t) => `<tr><td>2</td><td>x</td><td><a href="${h}">d</a></td><td>${t}</td></tr>`;
  const html = "<table>" + z("/ix?doc=/Archives/edgar/data/1/2/haupt.htm", "10-K") + z("/ix?doc=/Archives/edgar/data/1/2/a13.htm", "EX-13") + z("/Archives/edgar/data/1/2/a21.htm", "EX-21") + z("/Archives/edgar/data/1/2/bild.jpg", "EX-13.1") + "</table>";
  assert.deepEqual(ex13(html, "https://www.sec.gov/Archives/edgar/data/1/2/"), ["https://www.sec.gov/Archives/edgar/data/1/2/a13.htm"]);
});
