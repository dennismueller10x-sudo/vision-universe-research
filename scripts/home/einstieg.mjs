/* Einstieg (Owner 28.12.2026): Startbildschirm „Deine Aktien. Deine Entscheidungen. Unsere App.“ und die Führung in vier Bildern.
   EINE Quelle für zwei Orte: build-home.mjs setzt das Markup in die öffentliche Startseite (/), app/scripts/einstieg.mjs in die native App
   (vor der Anmeldung, ohne Netz). Aussehen und Verhalten: assets/einstieg/einstieg.css und einstieg.js. Keine Inline-Styles (CSP der App). */
import { readFileSync } from 'node:fs';

const sprite = readFileSync(new URL('../../assets/product-icons.svg', import.meta.url), 'utf8');
const line = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</g></svg>`;
/* Produktsymbole direkt eingesetzt: die App hat beim ersten Start kein Netz nötig. */
function icon(id) {
  if (EIGENE[id]) return line(EIGENE[id]);
  const m = sprite.match(new RegExp(`<symbol id="${id}"[^>]*>([\\s\\S]*?)</symbol>`));
  if (!m) throw new Error('Symbol fehlt: ' + id);
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${m[1].replace(/ class="[^"]*"/g, '')}</svg>`;
}
const EIGENE = {
  ki: '<path fill="currentColor" d="M12 2.5c.7 4.7 3.2 7.2 7.9 7.9-4.7.7-7.2 3.2-7.9 7.9-.7-4.7-3.2-7.2-7.9-7.9 4.7-.7 7.2-3.2 7.9-7.9z"/>',
  sparplan: '<ellipse cx="9" cy="6" rx="6" ry="2.6"/><path d="M3 6v5c0 1.4 2.7 2.6 6 2.6s6-1.2 6-2.6V6"/><path opacity=".45" d="M3 11v5c0 1.4 2.7 2.6 6 2.6"/><circle cx="17" cy="17" r="4.5"/><path d="M17 15v4M15 17h4"/>',
  etfs: '<path d="M11 3.5a8.5 8.5 0 1 0 9.5 9.5H11z"/><path fill="currentColor" fill-opacity=".28" d="M14 2.5a8 8 0 0 1 7.5 7.5H14z"/><path opacity=".45" d="M11 13l-6 6"/>',
  foerderung: '<path d="M3 9.5 12 4l9 5.5zM4 20.5h16"/><path opacity=".45" d="M9.8 12.5v5M14.2 12.5v5"/><path d="M5.8 12.5v5M18.2 12.5v5"/><circle cx="12" cy="7.3" r=".9" fill="currentColor" stroke="none"/>'
};
const PFEIL = '<svg class="es-pf" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12h14M12.5 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export const BILDER = ['discover', 'screener', 'aktie', 'fundamental', 'supertrader', 'hedgefonds', 'plan', 'foerderung'];

export const TOUR = [
  { k: 'Entdecken', h: 'Was bewegt die Börse heute?', s: 'Stöbere, filtere nach deinen Regeln oder frag einfach die KI.', n: [['discover', 'Discover'], ['screener', 'Screener'], ['reports', 'Reports'], ['reels', 'Reels'], ['ki', 'KI']], b: ['discover', 'screener'] },
  { k: 'Verstehen', h: 'Verdient die Firma wirklich Geld?', s: 'Zahlen, Chart und Vergleich. Zu jeder Zahl eine Erklärung.', n: [['fundamental', 'Fundamental'], ['technical', 'Technical'], ['quant', 'Quant'], ['elliott', 'Elliott']], b: ['aktie', 'fundamental'] },
  { k: 'Methoden', h: 'Wie gehen die Profis vor?', s: 'Die Regeln bekannter Trader und was große Fonds gemeldet haben.', n: [['supertrader', 'Supertrader'], ['hedgefonds', 'Hedgefonds'], ['portfolios', 'Portfolios']], b: ['supertrader', 'hedgefonds'] },
  { k: 'Vorsorgen', h: 'Reicht das später für mich?', s: 'Wie viel musst du sparen, und was legt der Staat dazu?', n: [['sparplan', 'Sparplan'], ['etfs', 'ETFs'], ['foerderung', 'Förderung']], b: ['plan', 'foerderung'] }
];

/** o.dunkel: auch die dunklen Bilder ausgeben (die native App zeigt den Einstieg vor jeder Wahl und damit immer hell). o.bild: Ordner der Bilder, o.logo: Logodatei, o.menue: Knopf für das zentrale Menü (nur im Web), o.ue: Überschrift der ersten Seite (h1/h2). */
export function einstieg({ bild = '/assets/einstieg/', logo = '/assets/vision-universe-logo-web.png', menue = true, ue = 'h1', dunkel = true } = {}) {
  /* Je Handy eine helle und eine dunkle Aufnahme; das CSS zeigt die passende. Dank loading="lazy" lädt der Browser die ausgeblendete nicht. */
  const img = (datei, cls) => `<img${cls} src="${bild}${datei}.webp" width="540" height="1168" alt="" decoding="async" loading="lazy">`;
  const phone = name => `<span class="es-ip">${img(name + '-hell', dunkel ? ' class="es-h"' : '')}${dunkel ? img(name, ' class="es-d"') : ''}</span>`;
  const logoImg = `<img src="${logo}" width="150" height="50" alt="Vision Universe">`;
  return `<div class="es" id="einstieg">
${dunkel ? `  <img class="es-bg" src="${bild}erde.webp" alt="" decoding="async" loading="lazy">\n` : ''}  <section class="es-start" id="es-start" aria-labelledby="es-title">
    <header class="hd es-hd">${menue ? `<a class="hd-logo" href="/?start" aria-label="Vision Universe Startseite">${logoImg}</a><button type="button" class="es-menu" data-vu-menu-toggle aria-label="Menü öffnen" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16M4 16h16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>` : `<span class="hd-logo">${logoImg}</span>`}</header>
    <div class="es-in">
      <div class="es-copy">
        <${ue} id="es-title"><span>Deine Aktien.</span> <span>Deine Entscheidungen.</span> <span class="es-neon">Unsere App.<svg viewBox="0 0 200 18" preserveAspectRatio="none" aria-hidden="true"><path d="M2 14C50 5 125 2 197 6" pathLength="100" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg></span></${ue}>
        <p>Sieh auf einen Blick, wie es einer Firma wirklich geht. Finde Aktien nach deinen eigenen Regeln. Und rechne durch, was aus deinem Sparplan werden kann.</p>
      </div>
      <div class="es-trio"><ul>
        <li>${phone('aktie')}<b>Verstehen<small>in klaren Worten</small></b></li>
        <li>${phone('screener')}<b>Finden<small>nach deinen Regeln</small></b></li>
        <li>${phone('plan')}<b>Vorsorgen<small>mit deinen Zahlen</small></b></li>
      </ul></div>
      <div class="es-foot">
        <a class="es-btn" href="#tour" data-es="tour">Neu hier? App entdecken ${PFEIL}</a>
        <a class="es-btn es-btn--l" href="/konto/anmelden/" data-es="dabei">Ich bin schon dabei</a>
      </div>
    </div>
  </section>
  <section class="es-tour" id="tour" aria-label="Führung in vier Bildern">
    <div class="es-top"><div class="es-bars" aria-hidden="true"><i class="is-on"></i><i></i><i></i><i></i></div>
      <div class="es-row"><button type="button" class="es-logo" data-es="start" aria-label="Zurück zum Startbildschirm">${logoImg}</button><button type="button" class="es-skip" data-es="ende">Überspringen</button></div></div>
    <div class="es-slides" tabindex="0" role="group" aria-label="Vier Bilder zum Wischen">
${TOUR.map(t => `      <div class="es-slide"><div class="es-t"><p class="es-k">${t.k}</p><h2>${t.h}</h2><p class="es-s">${t.s}</p><ul class="es-names es-n${t.n.length}">${t.n.map(([i, n]) => `<li>${icon(i)}${n}</li>`).join('')}</ul></div><div class="es-ph"><div class="es-pair">${t.b.map(b => phone(b)).join('')}</div></div></div>`).join('\n')}
    </div>
    <div class="es-foot es-foot--w"><button type="button" class="es-btn" data-es="weiter">Weiter ${PFEIL}</button><a class="es-has" href="/konto/anmelden/" data-es="anmelden">Ich habe schon ein Konto</a></div>
    <div class="es-foot es-foot--e"><a class="es-btn" href="/konto/registrieren/?plan=free" data-es="neu">Kostenlos starten ${PFEIL}</a><div class="es-two"><a class="es-btn es-btn--l" href="/konto/anmelden/" data-es="anmelden">Anmelden</a><a class="es-btn es-btn--l" href="/willkommen/" data-es="umsehen">Erst umsehen</a></div></div>
  </section>
</div>`;
}
