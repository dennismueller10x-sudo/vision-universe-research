/* Diagnose fuer Speicherfehler im Refresh-Lauf (Steuerung 04.12.2026): Takt 00:17 scheiterte mit failureStage CONSUMER_UPLOAD / REFRESH_STAGE_FAILED, die Ursache geht in
   refresh-run.mjs (Quittungsdatei, unveraendert) verloren. Dieser Vorlader (node --require) legt sich NUR um globalThis.fetch und meldet Antworten >= 400 (ausser 404) und Netzfehler
   an den Speicher-Endpunkt als eine DRIVER_ERROR-Zeile auf stderr (und in die Datei VU_DRIVER_DIAG_FILE). Er aendert weder Anfrage noch Antwort noch Fehler und wirft nie selbst.
   Geschwaerzt wie driver-diagnostics.mjs (Endpoint, Bucket, Key-ID, Secret, Signaturen, Adressen); es kommen nur Methode, Pfad-Praefix, Status, Fehlername/-code und der gekuerzte Antworttext. */
'use strict';
const fs = require('node:fs');
const MAX_LINES = 40;
function install(opts = {}) {
  const env = opts.env || process.env, target = opts.fetch || globalThis.fetch;
  if (typeof target !== 'function' || target.__vuDiag) return target;
  const redact = [env.VU_HISTORY_S3_ENDPOINT, env.VU_HISTORY_S3_BUCKET, env.VU_HISTORY_S3_ACCESS_KEY_ID, env.VU_HISTORY_S3_SECRET_ACCESS_KEY, env.VU_HISTORY_S3_REGION].filter(Boolean);
  let host = '';
  try { host = new URL(env.VU_HISTORY_S3_ENDPOINT).host; } catch { host = ''; }
  const out = opts.log || (line => console.error(line)), file = opts.file === undefined ? env.VU_DRIVER_DIAG_FILE : opts.file;
  let clean = (v, n) => String(v ?? '').replace(/[^\w .:,;=\/-]/g, '?').slice(0, Math.min(n, 12)); /* bis das geladen ist: nur Kurzform, nie Rohtext */
  const ready = import('./driver-diagnostics.mjs').then(m => { clean = m.makeClean(redact); }).catch(() => {});
  let lines = 0;
  const emit = (info) => {
    if (lines >= MAX_LINES) return; lines++;
    const line = 'DRIVER_ERROR source=fetch method=' + clean(info.method, 8) + ' path=' + clean(info.path, 60) + ' status=' + clean(info.status, 6) +
      ' name=' + clean(info.name, 40) + ' code=' + clean(info.code, 40) + ' msg=' + clean(info.msg, 240);
    try { out(line); } catch { /* nie werfen */ }
    if (file) { try { fs.appendFileSync(file, line + '\n'); } catch { /* nie werfen */ } }
  };
  const info = (input, init) => {
    try {
      const u = new URL(typeof input === 'string' ? input : (input && input.url) || String(input));
      if (host && u.host !== host) return null;
      const bucketFirst = u.pathname.split('/').filter(Boolean).slice(1, 4).join('/'); /* Pfad-Praefix ohne Bucket, hoechstens drei Segmente */
      return { method: (init && init.method) || (input && input.method) || 'GET', path: bucketFirst };
    } catch { return null; }
  };
  const wrapped = function (input, init) {
    const meta = info(input, init);
    const p = target.apply(this, arguments);
    if (!meta || !p || typeof p.then !== 'function') return p;
    return p.then(async res => {
      try {
        if (res && res.status >= 400 && res.status !== 404) {
          let msg = ''; try { msg = await res.clone().text(); } catch { msg = ''; }
          await ready; emit({ ...meta, status: res.status, msg });
        }
      } catch { /* nie werfen */ }
      return res;
    }, async err => {
      try { await ready; emit({ ...meta, status: 'none', name: err && err.name, code: (err && (err.code || (err.cause && err.cause.code))) || '', msg: err && err.message }); } catch { /* nie werfen */ }
      throw err;
    });
  };
  wrapped.__vuDiag = true;
  if (!opts.fetch) globalThis.fetch = wrapped;
  return wrapped;
}
module.exports = { install };
if (process.env.VU_DRIVER_DIAG === '1') install(); /* nur auf ausdruecklichen Wunsch des Workflows */
