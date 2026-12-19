/* Kleiner XLSX-Leser ohne Paket (uebernommen aus scripts/market/build-index-membership.mjs, das beim Import sofort laeuft). */
import { inflateRawSync } from "node:zlib";
function zipEntries(buf) {
  const entries = {};
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 65557; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("xlsx: kein Zip-Verzeichnis");
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error("xlsx: Verzeichniseintrag defekt");
    const method = buf.readUInt16LE(off + 10), csize = buf.readUInt32LE(off + 20), usize = buf.readUInt32LE(off + 24);
    const nlen = buf.readUInt16LE(off + 28), elen = buf.readUInt16LE(off + 30), clen = buf.readUInt16LE(off + 32);
    const lho = buf.readUInt32LE(off + 42);
    const name = buf.toString("utf8", off + 46, off + 46 + nlen);
    entries[name] = { method, csize, usize, lho };
    off += 46 + nlen + elen + clen;
  }
  return {
    read(name) {
      const e = entries[name];
      if (!e) return null;
      const nlen = buf.readUInt16LE(e.lho + 26), elen = buf.readUInt16LE(e.lho + 28);
      const start = e.lho + 30 + nlen + elen;
      const data = buf.subarray(start, start + e.csize);
      if (e.method === 0) return data;
      if (e.method === 8) return inflateRawSync(data);
      throw new Error("xlsx: Kompressionsmethode " + e.method);
    },
    names: Object.keys(entries)
  };
}
function xmlText(s) {
  return String(s).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}
function colNumber(ref) {
  const m = String(ref).match(/^([A-Z]+)/);
  if (!m) return 0;
  let n = 0;
  for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
export function xlsxRows(buf, sheetIndex = 0) {
  const zip = zipEntries(buf);
  const shared = [];
  const ss = zip.read("xl/sharedStrings.xml");
  if (ss) {
    const xml = ss.toString("utf8");
    const re = /<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g;
    let m;
    while ((m = re.exec(xml))) {
      const texte = [];
      const rt = /<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g;
      let t;
      while ((t = rt.exec(m[1]))) texte.push(xmlText(t[1]));
      shared.push(texte.join(""));
    }
  }
  const sheetName = zip.names.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => Number(a.match(/(\d+)\.xml$/)[1]) - Number(b.match(/(\d+)\.xml$/)[1]))[sheetIndex];
  if (!sheetName) throw new Error("xlsx: kein Arbeitsblatt");
  const sheet = zip.read(sheetName).toString("utf8");
  const rows = [];
  const rr = /<(?:\w+:)?row\b[^>]*>([\s\S]*?)<\/(?:\w+:)?row>/g;
  let r;
  while ((r = rr.exec(sheet))) {
    const cells = [];
    const rc = /<(?:\w+:)?c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;
    let c;
    while ((c = rc.exec(r[1]))) {
      const col = colNumber(c[1]);
      const attrs = c[2] || "", inner = c[3] || "";
      let wert = "";
      const tm = attrs.match(/t="([a-zA-Z]+)"/);
      const typ = tm ? tm[1] : null;
      const vm = inner.match(/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/);
      if (typ === "s") wert = vm ? shared[parseInt(vm[1], 10)] || "" : "";
      else if (typ === "inlineStr") { const im = inner.match(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/); wert = im ? xmlText(im[1]) : ""; }
      else wert = vm ? xmlText(vm[1]) : "";
      cells[col] = wert;
    }
    for (let i = 0; i < cells.length; i++) if (cells[i] === undefined) cells[i] = "";
    rows.push(cells);
  }
  return rows;
}
