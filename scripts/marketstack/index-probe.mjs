/* Einmalige Probe (Owner-Freigabe 29.12.2026): Führt der Index-Abruf von Marketstack DAX, Dow Jones und Russell 2000?
   Höchstens 8 Abrufe. Ausgegeben werden nur Namen, Feldnamen, Datum und Abweichung von einem Vergleichsstand, keine Kurse. */
const KEY = process.env.MARKETSTACK_API_KEY, BASE = 'https://api.marketstack.com/v2/';
let calls = 0;
async function ask(path, q) {
  if (++calls > 8) throw new Error('Grenze von 8 Abrufen erreicht');
  const r = await fetch(BASE + path + '?' + new URLSearchParams({ access_key: KEY, ...q }), { signal: AbortSignal.timeout(30000) });
  let body = null; try { body = await r.json(); } catch {}
  return { status: r.status, body, remaining: r.headers.get('x-quota-remaining') };
}
const clean = (t) => String(t ?? '').split(KEY).join('***').slice(0, 200);
const rows = (b) => (Array.isArray(b) ? b.flat() : Array.isArray(b?.data) ? b.data.flat() : []);
const names = [];
for (const offset of [0, 100]) {
  const l = await ask('indexlist', { limit: 100, offset }), got = rows(l.body).map((x) => x.benchmark).filter(Boolean);
  console.log('LISTE', JSON.stringify({ offset, status: l.status, remaining: l.remaining, anzahl: got.length, seiten: l.body?.pagination, fehler: l.body?.error && clean(l.body.error.code + ' ' + l.body.error.message) }));
  names.push(...got); if (got.length < 100) break;
}
console.log('NAMEN', JSON.stringify([...new Set(names)]));
const REF = [['DAX', 26560, /dax|german|^de/i], ['DOW', 50470, /dow|djia|us30/i], ['RUSSELL', 2692, /russell|us2000|rut/i], ['SP500', 7401, /s&?p ?_?500|us500|^spx/i]];
for (const [id, ref, re] of REF) {
  const name = [...new Set(names)].find((n) => re.test(n)); if (!name) { console.log(id, 'nicht in der Liste'); continue; }
  const i = await ask('indexinfo', { index: name }), x = rows(i.body)[0] || i.body || {}, p = Number(String(x.price ?? '').replace(/,/g, ''));
  console.log(id, JSON.stringify({ name, status: i.status, felder: Object.keys(x), datum: x.date, land: x.country, abweichungProzent: p ? +((p / ref - 1) * 100).toFixed(2) : null, tag: x.percentage_day, fehler: i.body?.error && clean(i.body.error.code + ' ' + i.body.error.message) }));
}
console.log('ABRUFE', calls, new Date().toISOString());
