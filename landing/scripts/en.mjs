// Englische Fassung von www.visionuniverse.de unter /en/<gleicher Pfad>/.
// Die Seiten bleiben deutsch geschrieben: dieses Skript übersetzt am Ende des Builds die fertigen deutschen Seiten mit dem
// Wörterbuch landing/en/texte.json. Eine Textänderung auf Deutsch braucht darum nur einen neuen Wörterbucheintrag.
//   node landing/scripts/en.mjs --fehlend     zeigt Texte ohne Übersetzung (nach einem Build in landing/dist)
// Schlüssel: Text eines Absatzes mit seinen einfachen Tags (<mark>, <b> …), Leerraum zusammengezogen, Zahlen und Daten als {1}, {2} …
// (so bricht ein neuer Datenstand keinen Eintrag; die Zahl selbst wird englisch geschrieben, nie gerundet).
// Fehlt ein Eintrag, bleibt der Text deutsch stehen und der Build läuft weiter: eine deutsche Textänderung darf keinen Datenlauf
// und keine Auslieferung blockieren. landing/tests/en.test.mjs meldet fehlende Texte.
import {readFile, writeFile, mkdir, readdir} from 'node:fs/promises';
import {existsSync, readFileSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {SITE, strukturierteDaten} from './seo.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const APP = 'https://research.visionuniverse.de';
export const woerterbuch = () => JSON.parse(readFileSync(resolve(ROOT, 'en/texte.json'), 'utf8'));

// Seiten mit englischer Fassung. Nicht dabei (bleiben deutsch): News, Marktbriefing, Ratgeber, Vorsorge, Newsletter, Instagram-Listen,
// die langen Reports unter report/*/ und die Rechtstexte.
export const EN_SEITEN = ['index.html', 'start/index.html', 'app/index.html', 'magazin/index.html', 'report/index.html', 'ueber-uns/index.html', 'partner/index.html',
  ...['discover', 'fundamental', 'technical', 'supertrader', 'screener', 'atlas', 'quant', 'hedgefonds', 'elliott', 'portfolios', 'reports', 'reels'].map((id) => `produkte/${id}/index.html`)];
// Deutsche Rechtstexte, auf die auch die englischen Seiten verweisen.
const RECHT = ['/impressum/', '/datenschutz/', '/agb/', '/widerruf/'];
// Bereiche ohne englische Fassung: erscheinen auf englischen Seiten nicht.
export const AUS = [
  '#news', '.rg-bar', '#newsletter', '.joinw', '.lpform', '.dock', '.pvend', '#dabei', // Artikel, Ratgeber, Newsletter samt Hinweisen darauf
  '#so-startest-du', '.ahero .three',                                // Ablauf „E-Mail eintragen, bestätigen, Bescheid bekommen“
  '#redaktion',                                                      // stellt News und Ratgeber vor
  '#musterreels', '#filme', '#film', '.phones',                      // Beispiel-Reels und Filme sind deutsch gesprochen und beschriftet
  '#k-vorsorge', '[data-open="k-vorsorge"]',
  '.mr7', '.pvissue',                                                // Inhalt einzelner deutscher Reports und Hefte (wechselt mit jeder Ausgabe)
];
// Inhaltsverzeichnis der aktuellen deutschen Ausgabe: der Abschnitt, in dem es steht.
const AUS_MIT = ['.pvtoc'];
// Titel deutscher Hefte und Reports bleiben deutsch (lang="de"), denn so heißt die Ausgabe.
const TITEL_DE = [['.pvnow', 'b'], ['#lesen', 'b']];
// Bildtexte, die den Titel der Ausgabe nennen und darum wechseln.
const WECHSELND = [[/^Titel des Aktienmagazins.*/, 'Cover of the stock magazine (in German)'], [/^Titel des Aktienreports.*/, 'Cover of the stock report (in German)']];

/* ---------- kleiner HTML-Leser: erhält jedes Zeichen, das nicht übersetzt wird ---------- */
const LEER = new Set(['meta', 'link', 'img', 'br', 'hr', 'input', 'source', 'wbr', 'col', 'track', 'area', 'base', 'embed']);
const ROH = new Set(['script', 'style', 'textarea', 'title']);
export function lese(html) {
  const wurzel = {tag: '#', auf: '', kinder: []}, stapel = [wurzel];
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+|"[^"]*"|'[^']*'|[^'">])*)>/gi;
  let pos = 0, m;
  const oben = () => stapel[stapel.length - 1];
  while ((m = re.exec(html))) {
    if (m.index > pos) oben().kinder.push({text: html.slice(pos, m.index)});
    pos = re.lastIndex;
    if (m[1]) {
      const t = m[1].toLowerCase(); let i = stapel.length - 1;
      while (i > 0 && stapel[i].tag !== t) i--;
      if (i > 0) { stapel[i].zu = m[0]; stapel.length = i; } else oben().kinder.push({roh: m[0]});
    } else if (m[2]) {
      const el = {tag: m[2].toLowerCase(), auf: m[0], kinder: []}; oben().kinder.push(el);
      if (LEER.has(el.tag) || /\/>$/.test(m[0])) continue;
      if (ROH.has(el.tag)) {
        const e = html.toLowerCase().indexOf('</' + el.tag, pos), z = html.indexOf('>', e) + 1;
        el.kinder.push({text: html.slice(pos, e), rohtext: true}); el.zu = html.slice(e, z); pos = re.lastIndex = z; continue;
      }
      stapel.push(el);
    } else oben().kinder.push({roh: m[0]});
  }
  if (pos < html.length) oben().kinder.push({text: html.slice(pos)});
  return wurzel;
}
export const schreibe = (n) => n.text ?? n.roh ?? n.auf + n.kinder.map(schreibe).join('') + (n.zu || '');
const decode = (s) => s.replace(/&shy;|\u00ad/g, '').replace(/&nbsp;|&#160;/g, '\u00a0').replace(/&#8209;/g, '-').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const attr = (el, name) => { const m = el.auf?.match(new RegExp(`\\s${name}=("([^"]*)"|'([^']*)')`)); return m ? m[2] ?? m[3] : null; };
const setze = (el, name, wert) => { el.auf = el.auf.replace(new RegExp(`(\\s${name}=)("[^"]*"|'[^']*')`), (_, a, alt) => a + (alt[0] === "'" ? `'${wert}'` : `"${wert.replace(/"/g, '&quot;')}"`)); };
const klassen = (el) => (attr(el, 'class') || '').split(/\s+/);
function passt(el, sel) {
  if (sel[0] === '#') return attr(el, 'id') === sel.slice(1);
  if (sel[0] === '.') return klassen(el).includes(sel.slice(1));
  const m = sel.match(/^\[([\w-]+)="([^"]*)"\]$/); return m ? attr(el, m[1]) === m[2] : el.tag === sel;
}
const jedes = (n, f) => { for (const k of n.kinder || []) { f(k, n); if (k.kinder) jedes(k, f); } };
// Löscht alle Knoten, die f trifft; f bekommt die Vorfahren.
function loesche(n, f, vor = []) {
  n.kinder = (n.kinder || []).filter((k) => !(k.kinder && f(k, vor.concat(n))));
  for (const k of n.kinder) if (k.kinder) loesche(k, f, vor.concat(n));
}

/* ---------- Zahlen ---------- */
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONAT = {Januar: 'January', Februar: 'February', März: 'March', April: 'April', Mai: 'May', Juni: 'June', Juli: 'July', August: 'August', September: 'September', Oktober: 'October', November: 'November', Dezember: 'December'};
const Z = '\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+,\\d+|\\d+';
const ZAHL = new RegExp(`(?<![\\p{L}\\d{.,-])(?:(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})|(\\d{1,2})\\. (${Object.keys(MONAT).join('|')})(?: (\\d{4}))?|(${Z})(?:[ \\u00a0](Mrd\\.|Mio\\.|Bio\\.))?(?:[ \\u00a0](\\$|€|%))?)(?![\\p{L}\\d]|-\\p{L})`, 'gu');
const zahlEn = (z) => z.replace(/[.,]/g, (c) => (c === '.' ? ',' : '.'));
export function zerlege(text) {
  const werte = [];
  const muster = text.replace(ZAHL, (ganz, t, m, j, t2, mon, j2, z, gr, e) => {
    const g = gr ? {'Mrd.': 'B', 'Mio.': 'M', 'Bio.': 'T'}[gr] : '';
    werte.push(j ? `${MON[m - 1]} ${+t}, ${j}` : mon ? `${MONAT[mon]} ${t2}${j2 ? ', ' + j2 : ''}` : e === '%' ? zahlEn(z) + '%' : (e || '') + zahlEn(z) + g);
    return `{${werte.length}}`;
  });
  return {muster, werte};
}

/* ---------- Übersetzen ---------- */
const INLINE = new Set(['mark', 'b', 'strong', 'em', 'i', 'br', 'a', 'span', 'small', 'sup', 'sub', 'u', 'wbr']);
const norm = (s) => s.replace(/[ \t\r\n]+/g, ' ').trim();
const hatText = (n) => (n.text !== undefined ? /\p{L}/u.test(decode(n.text)) : n.tag !== 'svg' && (n.kinder || []).some(hatText));
const nurInline = (n) => n.text !== undefined || n.tag === 'svg' || (INLINE.has(n.tag) && n.kinder.every(nurInline));
export function uebersetzer(wb) {
  const fehlend = new Map(), benutzt = new Set();
  let seite = '';
  function nach(text) {
    let k = norm(text); for (const [re, en] of WECHSELND) k = k.replace(re, en);
    if (k !== norm(text)) return k;
    if (!/\p{L}/u.test(k)) return zerlege(k).muster === k ? null : fuelle(zerlege(k).muster, zerlege(k).werte);
    const {muster, werte} = zerlege(k);
    if (!/\p{L}/u.test(muster.replace(/<[^>]*>/g, ''))) return fuelle(muster, werte);
    const en = wb.texte[muster];
    if (en === undefined) { if (!fehlend.has(muster)) fehlend.set(muster, seite); return null; }
    benutzt.add(muster); return fuelle(en, werte);
  }
  const fuelle = (s, w) => s.replace(/\{(\d+)\}/g, (_, i) => w[i - 1] ?? '');
  const rand = (roh, neu) => roh.match(/^\s*/)[0] + neu + roh.match(/\s*$/)[0];
  // Ein Absatz mit eigenem Text und einfachen Tags ist eine Einheit; n-tes <b> der Übersetzung bekommt die Angaben des n-ten <b>.
  function einheit(el) {
    const tags = {}; let k = '';
    const lauf = (n) => {
      if (n.text !== undefined) { k += decode(n.text).replace(/</g, '‹').replace(/>/g, '›'); return; }
      if (n.roh !== undefined) return;
      (tags[n.tag] ||= []).push(n); attribute(n);
      if (n.tag === 'svg' || LEER.has(n.tag)) { k += `<${n.tag}/>`; return; }
      k += `<${n.tag}>`; n.kinder.forEach(lauf); k += `</${n.tag}>`;
    };
    el.kinder.forEach(lauf);
    const en = nach(k); if (en === null) return;
    const nr = {};
    const html = en.split(/(<\/?[a-z]+\/?>)/).map((t) => {
      const m = t.match(/^<(\/?)([a-z]+)(\/?)>$/); if (!m) return esc(t);
      if (m[1]) return `</${m[2]}>`;
      const q = (tags[m[2]] || [])[nr[m[2]] = (nr[m[2]] ?? -1) + 1]; if (!q) return '';
      return m[3] ? schreibe(q) : q.auf;
    }).join('');
    const erst = el.kinder[0]?.text ?? '', letzt = el.kinder.at(-1)?.text ?? '';
    el.kinder = [{text: erst.match(/^\s*/)[0] + html + (el.kinder.length > 1 || erst !== letzt ? letzt.match(/\s*$/)[0] : '')}];
  }
  function attribute(el) {
    for (const a of ['alt', 'title', 'aria-label', 'placeholder', 'data-lbl', 'data-title', 'data-name']) {
      const v = attr(el, a); if (!v) continue;
      const en = nach(decode(v)); if (en !== null) setze(el, a, esc(en));
    }
  }
  function lauf(n) {
    for (const k of n.kinder) {
      if (k.text !== undefined) { if (!k.rohtext) { const en = /\S/.test(k.text) ? nach(decode(k.text)) : null; if (en !== null) k.text = rand(k.text, esc(en)); } continue; }
      if (k.roh !== undefined || k.deutsch || k.tag === 'script' || k.tag === 'style') continue;
      attribute(k);
      if (k.tag === 'svg') { jedes(k, (t) => { if (t.text !== undefined) { const en = /\S/.test(t.text) ? nach(decode(t.text)) : null; if (en !== null) t.text = rand(t.text, esc(en)); } }); continue; }
      const eigen = k.kinder.some((x) => x.text !== undefined && /[\p{L}\d]/u.test(decode(x.text)));
      if (eigen && k.kinder.some((x) => x.tag) && k.kinder.every(nurInline) && k.kinder.some((x) => x.tag && (hatText(x) || x.tag === 'br'))) einheit(k);
      else lauf(k);
    }
  }
  return {nach, lauf, fehlend, benutzt, seite: (s) => { seite = s; }};
}

/* ---------- Seitenkopf: hreflang und Knopf DE/EN ---------- */
const urlVon = (pfad) => '/' + pfad.replace(/index\.html$/, '');
export const enUrl = (pfad) => '/en' + urlVon(pfad);
const knopf = (ziel, sprache) => sprache === 'en'
  ? `<a class="langsw" href="${ziel}" lang="en" hreflang="en" aria-label="English version" title="English">EN</a>`
  : `<a class="langsw" href="${ziel}" lang="de" hreflang="de" aria-label="Deutsche Fassung" title="Deutsch">DE</a>`;
// Der Knopf steht in jeder Kopfzeile an derselben Stelle: vor Anmelde-Knopf und Menü, sonst am Ende der Kopfzeile.
export function mitKnopf(html, ziel, sprache) {
  if (html.includes('class="langsw"')) return html;
  const k = knopf(ziel, sprache);
  const nav = html.match(/<header class="nav">[\s\S]*?<\/header>/);
  if (nav) {
    if (nav[0].includes('<div class="right">')) return html.replace('<div class="right">', () => '<div class="right">' + k);
    return html;
  }
  if (html.includes('<header class="lphead">')) return html.replace(/(<header class="lphead">[\s\S]*?)(<\/div><\/header>)/, (_, a, b) => a + k + b);
  return html.replace(/(<header class="(?:bar|header shell)">[\s\S]*?)(\s*<\/header>)/, (_, a, b) => a + k + b);
}
const HREFLANG = (pfad) => [['de', urlVon(pfad)], ['en', enUrl(pfad)], ['x-default', urlVon(pfad)]].map(([l, u]) => `<link rel="alternate" hreflang="${l}" href="${SITE}${u}">`).join('\n');
export const mitHreflang = (html, pfad) => html.includes('hreflang="x-default"') ? html : html.replace('</head>', HREFLANG(pfad) + '\n</head>');

/* ---------- eine Seite ---------- */
function seiteEn(pfad, html, wb, u, dateien) {
  u.seite(pfad);
  // ein zweiter Lauf über dieselbe Ausgabe ergibt dasselbe
  html = html.replace(/<link rel="alternate" hreflang="[^>]*>\n/g, '').replace(/<a class="langsw"[^>]*>[^<]*<\/a>/g, '');
  const baum = lese(html), basis = new URL(SITE + urlVon(pfad));
  const innen = (href) => { try { const x = new URL(href, basis); return x.origin === SITE ? x : null; } catch { return null; } };
  const hatEn = (p) => EN_SEITEN.includes(p.replace(/^\//, '') + (p.endsWith('/') ? 'index.html' : ''));
  // 1. Bereiche ohne englische Fassung weg
  loesche(baum, (el, vor) => AUS.some((s) => { const t = s.split(' '); return passt(el, t.at(-1)) && (t.length === 1 || vor.some((v) => v.kinder && v.auf && passt(v, t[0]))); }));
  loesche(baum, (el) => el.tag === 'details' && /E-Mail-Adresse\?/.test(schreibe(el.kinder[0] || {text: ''})));
  loesche(baum, (el) => attr(el, 'data-lbl') === 'Anmelden');
  const hat = (n, sel) => (n.kinder || []).some((k) => k.kinder && (passt(k, sel) || hat(k, sel)));
  loesche(baum, (el) => el.tag === 'section' && AUS_MIT.some((sel) => hat(el, sel)));
  const namen = (n, vor) => { for (const k of n.kinder || []) if (k.kinder) { if (TITEL_DE.some(([o, t]) => k.tag === t && vor.some((v) => passt(v, o)))) { k.deutsch = true; if (attr(k, 'lang') === null) k.auf = k.auf.replace(/>$/, ' lang="de">'); } else namen(k, k.auf ? vor.concat(k) : vor); } };
  namen(baum, []);
  // 2. Anmelde-Knöpfe führen zur Seite über die App, dort zu den Bereichen
  const ids = new Set(); jedes(baum, (el) => { const i = el.auf && attr(el, 'id'); if (i) ids.add(i); });
  jedes(baum, (el) => { if (el.tag === 'a' && /#(newsletter|anmelden)$/.test(attr(el, 'href') || '')) {
    if (!klassen(el).some((c) => /btn/.test(c))) return;
    setze(el, 'href', pfad === 'app/index.html' ? '#bereiche' : SITE + '/app/');
    let erst = true; jedes(el, (t) => { if (t.text !== undefined && /\p{L}/u.test(t.text)) { t.text = erst ? 'Die App ansehen' + (/\s$/.test(t.text) ? ' ' : '') : ''; erst = false; } });
  } });
  // steht direkt daneben schon „Die App ansehen“ (Über uns), reicht einer
  const wort = (n) => norm(decode(schreibe(n).replace(/<[^>]*>/g, ' ')));
  jedes({kinder: [baum]}, (n) => { if (!n.kinder) return; const a = n.kinder.filter((k) => k.tag === 'a'); a.forEach((k, i) => { if (i && wort(k).startsWith('Die App ansehen') && wort(a[i - 1]).startsWith('Die App ansehen')) n.kinder.splice(n.kinder.indexOf(k), 1); }); });
  // 3. Verweise: englische Seite, Rechtstext (deutsch), App mit ?lang=en; alles andere entfällt, im Fließtext bleibt der Text stehen
  const ziel = (href) => {
    if (/^(mailto|tel):/.test(href)) return href;
    if (href.startsWith('#')) return href === '#' || ids.has(href.slice(1)) ? href : null;
    if (href.startsWith(APP)) { const x = new URL(href); if (/^\/(insights|news|magazin|vorsorge)\//.test(x.pathname)) return null; x.searchParams.set('lang', 'en'); return x.href; }
    const x = innen(href); if (!x) return href;
    if (x.pathname === basis.pathname && x.hash) return ids.has(x.hash.slice(1)) ? x.hash : null;
    if (x.pathname === '/' && /^#(news|newsletter|so-startest-du|filme|k-vorsorge)$/.test(x.hash)) return null;
    if (hatEn(x.pathname)) return '/en' + x.pathname + x.search + x.hash;
    if (RECHT.includes(x.pathname)) return x.pathname + x.hash;
    return dateien(x.pathname) ? x.pathname + x.search + x.hash : null;
  };
  const fliesst = (v) => v.tag === 'p' && v.kinder.some((k) => k.text !== undefined && /\p{L}/u.test(k.text));
  const gekuerzt = new Set();
  const verweise = (n) => { n.kinder = n.kinder.flatMap((k) => {
    if (k.tag === 'a' && attr(k, 'href') !== null) {
      const z = ziel(attr(k, 'href'));
      if (z === null) { if (fliesst(n)) { verweise(k); return k.kinder; } gekuerzt.add(n); return []; }
      setze(k, 'href', z);
    }
    if (k.kinder) { const vorher = gekuerzt.size; verweise(k); if (gekuerzt.size > vorher) { gekuerzt.add(n); if (!['main', 'header', 'body', 'html', 'footer'].includes(k.tag) && !hatLink(k)) { if (!/^(section|nav)$/.test(k.tag) || !hatText(k)) return []; } } }
    return [k];
  }); };
  const hatLink = (n) => n.tag === 'a' || n.tag === 'button' || (n.kinder || []).some(hatLink);
  verweise(baum);
  // Überschriften, deren einzige Zeile (Vorsorge) entfallen ist
  jedes({kinder: [baum]}, (n) => { if (!n.kinder) return; n.kinder = n.kinder.filter((k, i) => !(k.tag === 'h3' && klassen(k).includes('gh') && n.kinder.slice(i + 1).find((x) => x.tag)?.tag !== 'a')); });
  // 4. Bilder, Skripte, Stile: Adressen ab der Wurzel; englische App-Bilder und Skripte, wenn es sie gibt
  const datei = (v) => { const x = innen(v); if (!x) return v; let p = x.pathname;
    // App-Bilder unter web/img/app/en/<gleicher Name>, Store-Knöpfe unter web/img/en/<gleicher Name>
    const b = p.match(/^(\/web\/img\/(?:app\/)?)((?:kachel\/)?[\w-]+\.\w+)$/); if (b && dateien(b[1] + 'en/' + b[2])) p = b[1] + 'en/' + b[2];
    if (/\.js$/.test(p) && dateien('/en' + p)) return '/en' + p + '?v=' + dateien('/en' + p);
    return p + x.search + x.hash; };
  jedes(baum, (el) => {
    if (!el.auf) return;
    // Durchlaufendes App-Bild: Höhe (--H bei 390 px Breite) und Dauer gehören zum Bild, das wirklich gezeigt wird
    const bild = el.tag === 'img' && datei(attr(el, 'src') || ''), stil = attr(el, 'style');
    if (bild && bild.startsWith('/web/img/app/en/') && /--H:\d/.test(stil || '')) { const H = dateien.hoehe(bild); if (H) setze(el, 'style', stil.replace(/--H:\d+/, '--H:' + H).replace(/--dur:\d+s/, '--dur:' + Math.max(10, Math.round(H / 110)) + 's')); }
    // dieselben Höhen für die Telefone, die site.js füllt
    if (attr(el, 'data-apph')) { const h = JSON.parse(attr(el, 'data-apph')); let neu = false; for (const k of Object.keys(h)) { const d = `/web/img/app/en/${k}.jpg`, H = dateien(d) && dateien.hoehe(d); if (H) { h[k] = H; neu = true; } } if (neu) setze(el, 'data-apph', JSON.stringify(h)); }
    for (const a of ['src', 'poster', 'data-img', 'data-vid', 'data-src', 'data-video', 'data-poster']) { const v = attr(el, a); if (v && !v.startsWith('data:')) setze(el, a, datei(v)); }
    if (el.tag === 'link' && attr(el, 'href') && attr(el, 'rel') !== 'canonical') setze(el, 'href', datei(attr(el, 'href')));
    for (const a of ['srcset', 'imagesrcset']) { const v = attr(el, a); if (v) setze(el, a, v.split(/,\s+/).map((s) => { const [x, ...r] = s.trim().split(' '); return [datei(x), ...r].join(' '); }).join(', ')); }
  });
  // 5. Texte, Kopfangaben, strukturierte Daten
  jedes(baum, (el) => {
    if (el.tag === 'html') setze(el, 'lang', 'en');
    if (el.tag === 'title') { const en = u.nach(decode(el.kinder[0].text)); if (en !== null) el.kinder[0].text = esc(en); }
    if (el.tag === 'link' && attr(el, 'rel') === 'canonical') setze(el, 'href', SITE + enUrl(pfad));
    if (el.tag !== 'meta') return;
    const name = attr(el, 'property') || attr(el, 'name'); const v = attr(el, 'content'); if (!name || v === null) return;
    if (['description', 'og:title', 'og:description', 'og:image:alt', 'twitter:title', 'twitter:description'].includes(name)) { const en = u.nach(decode(v)); if (en !== null) setze(el, 'content', esc(en)); }
    if (name === 'og:locale') setze(el, 'content', 'en_US');
    if (name === 'og:url') setze(el, 'content', SITE + enUrl(pfad));
    if (/^(og|twitter):image$/.test(name)) { const p = v.replace('/assets/share/', '/assets/share/en/'); if (v.startsWith(SITE) && dateien(p.slice(SITE.length))) setze(el, 'content', p); }
  });
  const koerper = baum.kinder.find((k) => k.tag === 'html')?.kinder.find((k) => k.tag === 'body');
  u.lauf({kinder: [koerper]});
  loesche(baum, (el) => el.tag === 'script' && /application\/ld\+json/.test(el.auf) && el.auf.includes('data-vu-seo'));
  jedes(baum, (el) => { if (el.tag === 'script' && /ld\+json/.test(el.auf)) el.kinder[0].text = ldEn(el.kinder[0].text, u, hatEn); });
  let out = schreibe(baum);
  const graph = strukturierteDaten(pfad, out);
  if (graph.length && html.includes('data-vu-seo')) {
    const json = ldEn(JSON.stringify({'@context': 'https://schema.org', '@graph': graph}), {nach: (t) => wb.texte[t] ?? null}, hatEn);
    out = out.replace('</head>', () => `<script type="application/ld+json" data-vu-seo>${json}</script>\n</head>`);
  }
  return mitKnopf(mitHreflang(out, pfad), urlVon(pfad), 'de');
}
// JSON-LD: Sprache, Seitenadressen und Texte. Organisation und Website (@id mit #) bleiben dieselben wie auf Deutsch.
function ldEn(text, u, hatEn) {
  const seiten = ['url', 'item', '@id', 'mainEntityOfPage'];
  const um = (v, k) => {
    if (Array.isArray(v)) return v.map((x) => um(x, k));
    if (v && typeof v === 'object') return v['@type'] === 'Organization' ? v : Object.fromEntries(Object.entries(v).map(([a, b]) => [a, um(b, a)]));
    if (typeof v !== 'string') return v;
    if (k === 'inLanguage') return 'en-US';
    if (seiten.includes(k) && v.startsWith(SITE + '/') && !/#(organisation|website)$/.test(v)) { const x = new URL(v); return hatEn(x.pathname) ? SITE + '/en' + x.pathname + x.hash : v; }
    if (['name', 'headline', 'description', 'text', 'caption', 'alternateName'].includes(k)) return u.nach(v) ?? v;
    return v;
  };
  return JSON.stringify(um(JSON.parse(text))).replace(/</g, '\\u003c');
}

/* ---------- Skripte mit sichtbaren Texten ---------- */
export const EN_SKRIPTE = ['web/site.js', 'web/theme.js', 'web/consent.js', 'web/home.js', 'web/sub.js', 'partner/partner.js'];
export function skriptEn(datei, js, wb) {
  const fehlt = [];
  for (const [de, en] of Object.entries(wb.skripte[datei] || {})) { if (!js.includes(de)) fehlt.push(de); js = js.replaceAll(de, () => en); }
  return {js, fehlt};
}

// Höhe eines JPEG auf 390 px Breite gerechnet (SOF-Abschnitt); null, wenn nicht lesbar.
export function jpegHoehe(b) {
  for (let i = 2; i < b.length - 9 && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1])) return Math.round(b.readUInt16BE(i + 5) * 390 / b.readUInt16BE(i + 7));
  return null;
}

/* ---------- Lauf über die fertige Ausgabe ---------- */
export async function baueEnglisch(output, {wb = woerterbuch()} = {}) {
  const hash = {}, veraltet = [];
  for (const d of EN_SKRIPTE) {
    const r = skriptEn(d, await readFile(resolve(output, d), 'utf8'), wb);
    r.fehlt.forEach((t) => veraltet.push(d + ': ' + t));
    await mkdir(dirname(resolve(output, 'en', d)), {recursive: true}); await writeFile(resolve(output, 'en', d), r.js);
    hash['/en/' + d] = createHash('sha256').update(r.js).digest('hex').slice(0, 16);
  }
  const dateien = (p) => hash[p] || existsSync(resolve(output, '.' + decodeURIComponent(p))) && !p.endsWith('/');
  dateien.hoehe = (p) => jpegHoehe(readFileSync(resolve(output, '.' + p)));
  const u = uebersetzer(wb), deutsch = [];
  const alle = async (dir, rel = '') => { for (const e of await readdir(dir, {withFileTypes: true})) { const p = rel + e.name; if (e.isDirectory()) { if (p !== 'en') await alle(resolve(dir, e.name), p + '/'); } else if (p.endsWith('.html')) deutsch.push(p); } };
  await alle(output);
  for (const pfad of EN_SEITEN) {
    const html = seiteEn(pfad, await readFile(resolve(output, pfad), 'utf8'), wb, u, dateien);
    await mkdir(dirname(resolve(output, 'en', pfad)), {recursive: true}); await writeFile(resolve(output, 'en', pfad), html);
  }
  for (const pfad of deutsch) {
    let html = await readFile(resolve(output, pfad), 'utf8'); const en = EN_SEITEN.includes(pfad);
    const neu = mitKnopf(en ? mitHreflang(html, pfad) : html, en ? enUrl(pfad) : '/en/', 'en');
    if (neu !== html) await writeFile(resolve(output, pfad), neu);
  }
  return {seiten: EN_SEITEN.length, fehlend: [...u.fehlend].map(([text, seite]) => ({seite, text})), unbenutzt: Object.keys(wb.texte).filter((k) => !u.benutzt.has(k)), veraltet};
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await baueEnglisch(resolve(ROOT, 'dist'));
  console.log(JSON.stringify(process.argv.includes('--fehlend') ? r.fehlend : {seiten: r.seiten, fehlend: r.fehlend.length, unbenutzt: r.unbenutzt.length, veraltet: r.veraltet}, null, 1));
}
