/* Einmalige Probe (Owner-Freigabe 29.12.2026, Abrufe 9 und 10 von 10): DAX und Dow Jones durch den Entwurf worker/entwurf/markets.mjs. */
import { indexInfo } from "../../worker/entwurf/markets.mjs";
for (const n of ["de40", "us30"]) {
  try {
    const r = await fetch("https://api.marketstack.com/v2/indexinfo?" + new URLSearchParams({ access_key: process.env.MARKETSTACK_API_KEY, index: n }), { signal: AbortSignal.timeout(30000) });
    console.log("INDEX", n, r.status, new Date().toISOString(), JSON.stringify(indexInfo(await r.json(), n)));
  } catch (e) { console.log("INDEX", n, "FEHLER", e.name); }
}
