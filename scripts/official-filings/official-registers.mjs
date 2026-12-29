// Amtliche Speichersysteme (OAM) fuer Jahresfinanzberichte: je Register eine Suche nach den juengsten Paketen eines
// Emittenten. Alle Wege sind die oeffentlichen Such- und Abrufwege der Register, ohne Konto und ohne Schluessel.
// Kein Register traegt Zahlen bei: es liefert nur die Datei, gelesen wird sie von ixbrl-reader.mjs mit LEI-Bindung.
//
//   FR_INFO_FINANCIERE  info-financiere.gouv.fr (DILA/AMF, offene Daten), Suche nach ISIN
//   GB_FCA_NSM          data.fca.org.uk, National Storage Mechanism, Suche nach LEI, Kennzeichen „Tagged“
//   ES_CNMV             cnmv.es, Informes financieros anuales, Suche nach Steuernummer (aus GLEIF registeredAs)
//   SE_FI               finanscentralen.fi.se (Finansinspektionen), Suche nach Organisationsnummer (aus GLEIF)
//   NL_AFM              afm.nl, Register financiele verslaggeving, Suche nach Name
//   NO_NEWSWEB          Oslo Boers NewsWeb (OAM Norwegen), Kategorie Jahresbericht, Suche nach Boersenkuerzel
//   NASDAQ_NORDIC       Nasdaq Nordic Meldungen (Helsinki, Kopenhagen, Stockholm), Kategorie Annual Financial Report, nach Name
//   FILINGS_XBRL_ORG    filings.xbrl.org (XBRL International), Suche nach LEI, alle Laender
//
// Deutschland: Unternehmensregister und Bundesanzeiger erlauben keinen automatisierten Abruf
// (core/rights/esef-official-filings.json); dort bleiben Pakete von der Website des Emittenten (Quellenlisten).
// Oesterreich, Italien, Portugal, Belgien: kein offener Abrufweg (Bot-Schutz, Wartung); Weg ueber filings.xbrl.org.
export const USER_AGENT = 'research-client/1.0 (annual report facts)';
const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const pack = /\.(zip|xbri|xbr|xhtml)$/i;
const unhtml = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

const LEGAL = /\b(ab|abp|aktiebolag|aktiebolaget|publ|asa|as|a s|oyj|oy|plc|nv|n v|se|sa|s a|spa|s p a|ag|company|the|corporation|corp|limited|ltd|holding|holdings|group|groep|gruppen|konsern|koncern|aktieselskab|aktieselskabet|societe anonyme|public limited)\b/g;
export function nameKey(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/å/g, 'a').replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ').replace(LEGAL, ' ').replace(/\s+/g, ' ').trim();
}
export const sameName = (a, b) => { const x = nameKey(a), y = nameKey(b); return !!x && !!y && (x === y || (x.length >= 5 && y.startsWith(x + ' ')) || (y.length >= 5 && x.startsWith(y + ' '))); };

/** HTTP mit Abstand je Host, Zeitgrenze und Abschaltung einer ausgefallenen Quelle (nach `trip` Netzfehlern in Folge). */
/** Voruebergehende Gruende: ein zweiter Durchgang kann helfen. */
export const TRANSIENT = /^(SOURCE_DOWN|NETWORK|TIMEOUT|HTTP_5\d\d)$/;
export function createClient({ fetchImpl = globalThis.fetch, spacingMs = 350, timeoutMs = 60000, trip = 3, retries = 1, retryMs = 4000 } = {}) {
  const next = new Map(), fails = new Map(), stats = {};
  const hostOf = (u) => new URL(u).host;
  const down = (url) => (fails.get(hostOf(url)) || 0) >= trip;
  /* Netzfehler und 5xx einmal wiederholen; danach zaehlt der Aufruf als Fehler der Quelle. */
  async function request(url, opts = {}) {
    for (let n = 0; ; n++) {
      try { return await once(url, opts); }
      catch (e) { if (n >= retries || !TRANSIENT.test(e.message) || e.message === 'SOURCE_DOWN' || down(url)) throw e; await new Promise((ok) => setTimeout(ok, retryMs)); }
    }
  }
  async function once(url, opts) {
    const host = hostOf(url), s = stats[host] ||= { requests: 0, errors: 0 };
    if (down(url)) throw Error('SOURCE_DOWN');
    const at = Math.max(Date.now(), next.get(host) || 0); next.set(host, at + spacingMs);
    if (at > Date.now()) await new Promise((ok) => setTimeout(ok, at - Date.now()));
    if (down(url)) throw Error('SOURCE_DOWN');
    s.requests++;
    let r;
    try { r = await fetchImpl(url, { redirect: 'follow', ...opts, headers: { 'user-agent': USER_AGENT, accept: '*/*', 'accept-language': 'en', ...(opts.headers || {}) }, signal: AbortSignal.timeout(opts.timeoutMs || timeoutMs) }); }
    catch (e) { s.errors++; fails.set(host, (fails.get(host) || 0) + 1); throw Error(/timeout|abort/i.test(String(e.name) + String(e.message)) ? 'TIMEOUT' : 'NETWORK'); }
    if (r.status >= 500) { s.errors++; fails.set(host, (fails.get(host) || 0) + 1); throw Error('HTTP_' + r.status); }
    fails.set(host, 0);
    if (!r.ok) { s.errors++; throw Error('HTTP_' + r.status); }
    return r;
  }
  return { request, down, stats, reset: () => fails.clear(), json: async (u, o) => (await request(u, o)).json(), text: async (u, o) => (await request(u, o)).text(),
    bytes: async (u, o) => Buffer.from(await (await request(u, { timeoutMs: 180000, ...o })).arrayBuffer()) };
}

/* GLEIF: Registernummer und amtlicher Name je LEI (100 je Abruf, offene Daten CC0). */
export async function gleifEntities(leis, client) {
  const out = new Map();
  for (let i = 0; i < leis.length; i += 100) {
    const part = leis.slice(i, i + 100);
    const d = await client.json(`https://api.gleif.org/api/v1/lei-records?filter%5Blei%5D=${part.join(',')}&page%5Bsize%5D=100`);
    for (const r of d.data || []) { const e = r.attributes?.entity || {}; out.set(r.id, { registeredAs: e.registeredAs || null, legalName: e.legalName?.name || null }); }
  }
  return out;
}

/* target: { lei, isin, ticker, names: [], registeredAs }. since: YYYY-MM-DD (aelteste Veroeffentlichung). */
const FR = 'https://www.info-financiere.gouv.fr/api/explore/v2.1/catalog/datasets/flux-amf-new-prod/records';
async function fr(t, c, since) {
  const q = new URLSearchParams({ where: `(identificationsociete_iso_cd_isi="${t.isin}" or identificationsociete_iso_cd_lei="${t.lei}") and uin_dat_mar>=date'${since}' and (sous_type_d_information="Document de référence" or sous_type_d_information="Rapports financiers et d'audit annuels")`,
    limit: '100', select: 'url_de_recuperation,informationdeposee_inf_tit_inf,informationdeposee_inf_dat_emt' });
  const d = await c.json(`${FR}?${q}`);
  return (d.results || []).map((r) => {
    const url = String(r.url_de_recuperation || ''), m = url.match(/_(\d{4})(\d{2})(\d{2})\.\w+$/);
    return { url, filed: m ? `${m[1]}-${m[2]}-${m[3]}` : null, title: r.informationdeposee_inf_tit_inf };
  }).filter((x) => /^https:\/\/fr\.ftp\.opendatasoft\.com\//.test(x.url) && pack.test(x.url) && x.filed >= since)
    .map((x) => ({ key: x.url, url: x.url, filed: x.filed, page: 'https://www.info-financiere.gouv.fr/' }));
}
async function gb(t, c, since) {
  const body = { from: 0, size: 50, sort: 'submitted_date', sortorder: 'desc', keyword: null, criteriaObj: { criteria: [
    { name: 'company_lei', value: ['', t.lei, 'disclose_org', 'related_org'] }, { name: 'latest_flag', value: 'Y' }, { name: 'type', value: ['Annual Financial Report'] }],
    dateCriteria: [{ name: 'submitted_date', value: { from: since + 'T00:00:00Z', to: '2100-01-01T00:00:00Z' } }] } };
  const d = await c.json('https://api.data.fca.org.uk/search?index=nsm-search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return (d.hits?.hits || []).map((h) => h._source).filter((s) => s && pack.test(s.download_link || '') && !String(s.download_link).includes('..'))
    .map((s) => ({ key: s.download_link, url: 'https://data.fca.org.uk/artefacts/' + s.download_link.split('/').map(encodeURIComponent).join('/'), filed: String(s.submitted_date).slice(0, 10),
      end: isDate(String(s.document_date).slice(0, 10)) ? String(s.document_date).slice(0, 10) : null, page: 'https://data.fca.org.uk/#/nsm/nationalstoragemechanism' }));
}
async function es(t, c, since) {
  const nif = String(t.registeredAs || '').replace(/[^A-Z0-9]/gi, ''); if (!/^[A-Z]\d{8}$/i.test(nif)) return [];
  /* Manche Eintraege findet die Suche nur mit, andere nur ohne Bindestrich. */
  let page = null, h = '';
  for (const id of [`${nif[0]}-${nif.slice(1)}`, nif]) {
    page = `https://www.cnmv.es/portal/consultas/IFA/ListadoIFA.aspx?id=0&nif=${id}&lang=en`; h = await c.text(page);
    if (/hlFicheroZIP|hlTipoConsolidada/.test(h)) break;
  }
  const iso = (s) => { const m = String(s || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
  return [...h.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => m[1]).filter((r) => /hlFicheroZIP|hlTipoConsolidada/.test(r)).map((r) => {
    const cells = [...r.matchAll(/data-th="[^"]*">([\s\S]*?)<\/td>/g)].map((x) => x[1].replace(/<[^>]+>/g, ' ').trim());
    const link = (id) => unhtml((r.match(new RegExp(`id="[^"]*${id}"[^>]*href="([^"]+)"`)) || [])[1] || '');
    const end = iso(cells[1]), filed = iso(cells[2]), url = link('hlFicheroZIP') || link('hlTipoConsolidada');
    /* Der Verweis traegt ein Token je Aufruf; der Schluessel ist Emittent, Stichtag und Eingang. */
    return { key: `${nif}|${end}|${filed}`, url, end, filed, page };
  }).filter((x) => /^https:\/\/www\.cnmv\.es\//.test(x.url) && x.filed >= since);
}
async function se(t, c, since) {
  const nr = String(t.registeredAs || ''); if (!/^\d{6}-?\d{4}$/.test(nr)) return [];
  const base = 'https://finanscentralen.fi.se/search/Search.aspx';
  const first = await c.request(base), h = await first.text();
  /* Die Suche haengt an der Sitzung des ersten Aufrufs. */
  const cookie = (first.headers?.getSetCookie?.() || []).map((x) => x.split(';')[0]).join('; ');
  const f = {}; for (const m of h.matchAll(/<input type="hidden" name="([^"]+)"[^>]*value="([^"]*)"/g)) f[m[1]] = unhtml(m[2]);
  Object.assign(f, { 'ctl00$main$txtCompanyName': '', 'ctl00$main$txtOrganizationNumber': nr.length === 10 ? nr.slice(0, 6) + '-' + nr.slice(6) : nr, 'ctl00$main$txtOrganizationShortName': '', 'ctl00$main$btnSearch': 'Sök' });
  const r = await c.text(base, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) }, body: new URLSearchParams(f).toString() });
  if (!r.includes(t.lei)) return [];
  const table = r.slice(r.indexOf('gvwYearReports')); const out = [];
  for (const m of table.slice(0, table.indexOf('</table>')).matchAll(/<td>\s*(20\d\d)\s*<\/td>\s*<td>([\s\S]*?)<\/td>/g)) {
    const id = (m[2].match(/GetFile\.aspx\?fid=(\d+)/) || [])[1];
    if (id && Number(m[1]) >= Number(since.slice(0, 4)) - 1) out.push({ key: 'fid' + id, url: `https://finanscentralen.fi.se/search/GetFile.aspx?fid=${id}`, filed: null, year: Number(m[1]), page: base });
  }
  return out;
}
const MON = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
async function nl(t, c, since) {
  const base = 'https://www.afm.nl/en/sector/registers/meldingenregisters/financiele-verslaggeving', out = [];
  const word = nameKey(t.names[0]).split(' ').slice(0, 2).join(' '); if (!word) return [];
  const h = await c.text(`${base}?KeyWords=${encodeURIComponent(word)}`);
  for (const m of h.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const id = (m[1].match(/details\?id=([A-Z0-9-]+)/) || [])[1], text = m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const d = text.match(/(\d{2}) ([a-z]{3}) (20\d\d)/i); if (!id || !d) continue;
    const filed = `${d[3]}-${MON[d[2].toLowerCase()]}-${d[1]}`;
    if (filed < since || /half|semi/i.test(text)) continue;
    out.push({ id, filed });
  }
  const found = [];
  for (const x of out.sort((a, b) => b.filed.localeCompare(a.filed)).slice(0, 3)) {
    const p = await c.text(`${base}/details?id=${x.id}`);
    for (const l of p.matchAll(/href="(\/downloadregisterfile\.aspx\?[^"]+)"[^>]*>([^<]*)/g))
      if (!/halfjaar/i.test(p.slice(Math.max(0, l.index - 200), l.index))) found.push({ key: x.id + '|' + l[2].trim(), url: 'https://www.afm.nl' + unhtml(l[1]), filed: x.filed, page: `${base}/details?id=${x.id}` });
  }
  return found;
}
const cache = new WeakMap();
const once = (c, key, make) => { const m = cache.get(c) || new Map(); cache.set(c, m); if (!m.has(key)) m.set(key, make()); return m.get(key); };
async function no(t, c, since) {
  const list = await once(c, 'no', async () => {
    const all = []; const now = new Date().toISOString().slice(0, 10);
    for (let from = since; from < now;) {
      const to = new Date(Math.min(Date.parse(from) + 120 * 864e5, Date.parse(now))).toISOString().slice(0, 10);
      const d = await c.json(`https://api3.oslo.oslobors.no/v1/newsreader/list?category=1001&issuer=&fromDate=${from}&toDate=${to}&market=`);
      all.push(...(d.data?.messages || [])); from = new Date(Date.parse(to) + 864e5).toISOString().slice(0, 10);
    }
    return all;
  });
  const sign = t.ticker.split('.')[0].toUpperCase(), out = [];
  for (const m of list.filter((x) => (x.issuerSign === sign || sameName(x.issuerName, t.names[0])) && x.numbAttachments > 0).sort((a, b) => b.publishedTime.localeCompare(a.publishedTime)).slice(0, 5)) {
    const d = await c.json(`https://api3.oslo.oslobors.no/v1/newsreader/message?messageId=${m.messageId}`);
    for (const a of d.data?.message?.attachments || []) if (pack.test(a.name))
      out.push({ key: `${m.messageId}|${a.id}`, url: `https://api3.oslo.oslobors.no/v1/newsreader/attachment?messageId=${m.messageId}&attachmentId=${a.id}`, filed: m.publishedTime.slice(0, 10), page: `https://newsweb.oslobors.no/message/${m.messageId}` });
  }
  return out;
}
async function nasdaq(t, c, since) {
  const list = await once(c, 'nasdaq', async () => {
    const all = [];
    for (const market of ['Main Market, Helsinki', 'Main Market, Copenhagen', 'Main Market, Stockholm']) for (let start = 0; start < 1500; start += 100) {
      const q = new URLSearchParams({ type: 'json', showAttachments: 'true', showCnsSpecific: 'true', showCompany: 'true', countResults: 'true', limit: '100', start: String(start), market, cnsCategory: 'Annual Financial Report', fromDate: String(Date.parse(since)) });
      const d = await c.json(`https://api.news.eu.nasdaq.com/news/query.action?${q}`), items = d.results?.item || [];
      all.push(...items); if (items.length < 100) break;
    }
    return all;
  });
  const out = [];
  for (const x of list) if (t.names.some((n) => sameName(x.company, n))) for (const a of x.attachment || [])
    if (pack.test(a.fileName) && /^https:\/\/attachment\.news\.eu\.nasdaq\.com\//.test(a.attachmentUrl)) out.push({ key: a.attachmentUrl, url: a.attachmentUrl, filed: String(x.published).slice(0, 10), page: x.messageUrl });
  return out;
}
async function xbrlOrg(t, c, since) {
  const d = await c.json(`https://filings.xbrl.org/api/entities/${t.lei}/filings?page%5Bsize%5D=50`, { headers: { accept: 'application/vnd.api+json' } }).catch((e) => { if (e.message === 'HTTP_404') return { data: [] }; throw e; });
  return (d.data || []).map((x) => x.attributes || {}).filter((a) => isDate(a.period_end) && typeof a.package_url === 'string' && a.package_url.startsWith('/') && !a.package_url.includes('..'))
    .map((a) => ({ key: a.package_url, url: 'https://filings.xbrl.org' + encodeURI(decodeURI(a.package_url)), end: a.period_end, filed: isDate(String(a.date_added).slice(0, 10)) ? String(a.date_added).slice(0, 10) : null, page: `https://filings.xbrl.org/entity/${t.lei}` }))
    .filter((x) => !x.filed || x.filed >= since);
}
export const REGISTERS = Object.freeze({ FR_INFO_FINANCIERE: fr, GB_FCA_NSM: gb, ES_CNMV: es, SE_FI: se, NL_AFM: nl, NO_NEWSWEB: no, NASDAQ_NORDIC: nasdaq, FILINGS_XBRL_ORG: xbrlOrg });

/** Zustaendige Register nach Sitzland und Boerse, zuletzt die Sammlung von XBRL International. */
export function registersFor(country, mic) {
  const by = { FR: ['FR_INFO_FINANCIERE'], GB: ['GB_FCA_NSM'], JE: ['GB_FCA_NSM'], GG: ['GB_FCA_NSM'], IE: ['GB_FCA_NSM'], ES: ['ES_CNMV'], SE: ['SE_FI', 'NASDAQ_NORDIC'], NL: ['NL_AFM'], NO: ['NO_NEWSWEB'], FI: ['NASDAQ_NORDIC'], DK: ['NASDAQ_NORDIC'] };
  const mics = { XPAR: ['FR_INFO_FINANCIERE', 'NL_AFM'], XLON: ['GB_FCA_NSM'], XAMS: ['NL_AFM'], XOSL: ['NO_NEWSWEB'], XHEL: ['NASDAQ_NORDIC'], XCSE: ['NASDAQ_NORDIC'], XSTO: ['NASDAQ_NORDIC'], XMAD: ['ES_CNMV'] };
  return [...new Set([...(by[country] || []), ...(mics[mic] || []), 'FILINGS_XBRL_ORG'])];
}
