/* Einmalige Probe (Owner-Freigabe 29.12.2026): Führt der Index-Abruf von Marketstack DAX, Dow Jones und Russell 2000?
   Zweiter Teil, höchstens 7 Abrufe. Ausgegeben werden nur Namen, Feldnamen, Datum und Abweichung von einem Vergleichsstand, keine Kurse. */
const KEY = process.env.MARKETSTACK_API_KEY, BASE = 'https://api.marketstack.com/v2/';
let calls = 0;
async function ask(path, q) {
  if (++calls > 7) throw new Error('Grenze von 7 Abrufen erreicht');
  const r = await fetch(BASE + path + '?' + new URLSearchParams({ access_key: KEY, ...q }), { signal: AbortSignal.timeout(30000) });
  let body = null; try { body = await r.json(); } catch {}
  return { status: r.status, body, remaining: r.headers.get('x-quota-remaining') };
}
const clean = (t) => String(t ?? '').split(KEY).join('***').slice(0, 200);
const rows = (b) => (Array.isArray(b) ? b.flat() : Array.isArray(b?.data) ? b.data.flat() : []);
const l = await ask('indexlist', { limit: 100, offset: 200 }), names = rows(l.body).map((x) => x.benchmark).filter(Boolean);
console.log('NAMEN', l.status, JSON.stringify(names));
const val = (x) => Number(String(x.price ?? '').replace(/,/g, ''));
const pick = ['us30', 'us2000'].filter((n) => names.includes(n)), first = {};
const fonds = async () => { try { const d = await (await fetch('https://live.visionuniverse.de/quote?symbols=DIA,IWM', { headers: { Origin: 'https://research.visionuniverse.de' } })).json(); return d.items.map((x) => [x.symbol, +((x.price / x.prevClose - 1) * 100).toFixed(2)]); } catch { return null; } };
for (const runde of [1, 2]) {
  console.log('FONDS', runde, new Date().toISOString(), JSON.stringify(await fonds()));
  for (const n of pick) {
    const i = await ask('indexinfo', { index: n }), x = rows(i.body)[0] || i.body || {}, p = val(x);
    console.log('WERT', runde, JSON.stringify({ n, status: i.status, datum: x.date, tag: x.percentage_day, punkte3: p ? Math.round(p / 100) * 100 : null, bewegungSeitRunde1: first[n] ? +((p / first[n] - 1) * 100).toFixed(4) : null }));
    first[n] ??= p;
  }
  if (runde === 1) await new Promise((r) => setTimeout(r, 90000));
}
for (const n of ['us100', 'us500'].filter((x) => names.includes(x))) { const i = await ask('indexinfo', { index: n }), x = rows(i.body)[0] || i.body || {}; console.log('WERT', JSON.stringify({ n, status: i.status, datum: x.date, tag: x.percentage_day, punkte3: Math.round(val(x) / 100) * 100 })); }
console.log('ABRUFE', calls, l.remaining);
