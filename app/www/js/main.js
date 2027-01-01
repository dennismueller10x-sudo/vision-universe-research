import {readConfig} from './config.js';
import {pickStore} from './token-store.js';
import {createAuth, OFFLINE} from './auth.js';
import {createApi} from './api.js';
import {biometricStore, nativePreferences} from './biometric.js';
import {createPush} from './push.js';
import {startFlow, isNativeApp} from './start-flow.js';

const $ = id => document.getElementById(id);
// Startbild: wird nach dem Start ausgeblendet; zusaetzlich nach spaetestens 5 s, damit ein Fehler nie ein weisses Startbild stehen laesst.
const hideSplash = () => { try { (globalThis.VUNative?.SplashScreen || globalThis.Capacitor?.Plugins?.SplashScreen)?.hide?.(); } catch { /* ohne Plugin weiter */ } };
if (globalThis.Capacitor?.isNativePlatform?.()) setTimeout(hideSplash, 5000);
// Der Pfad gilt von js/main.js aus: das Bundle liegt in www/vendor/ (nicht in www/js/vendor/).
if (globalThis.Capacitor?.isNativePlatform?.()) { try { await import('../vendor/native.js'); } catch { /* ohne Bundle: Arbeitsspeicher, Anmeldung bleibt nutzbar */ } }
const config = readConfig();
const n = globalThis.VUNative;
const baseStore = pickStore();
const biometric = n && baseStore.kind === 'keychain' ? biometricStore({store: baseStore, plugin: n.NativeBiometric, preferences: nativePreferences(n, 'vu.biometric.v1')}) : null;
await biometric?.init();
const auth = createAuth({config, store: biometric || baseStore});
const api = createApi({config, auth});
const cap = globalThis.Capacitor;
const native = isNativeApp();
if (native) document.documentElement.classList.add('native');
let gate = false;   // Anmelde-Bildschirm beim Start (nur nativ, nur ohne Sitzung)
const push = createPush({plugin: n?.PushNotifications, api, platform: cap?.getPlatform?.(), preferences: n ? nativePreferences(n, 'vu.push.v1') : {get: async () => null, set: async () => {}}});
await push.init();
let current = null;
let lastFrame = 'start';
let returnTo = null;   // Frame-Ansicht, die die native Anmeldung geoeffnet hat (nach der Anmeldung dorthin zurueck)

// ---- Native Randgeste (iOS, VUBridgeViewController) ------------------------
// Die Shell reicht nur Navigationszustand und Haptik-Wuensche weiter; die Website im Iframe kann native Funktionen nie direkt rufen.
const nativeNav = globalThis.webkit?.messageHandlers?.vuNav;
const toNative = msg => { try { nativeNav?.postMessage(msg); } catch { /* aeltere App ohne Handler */ } };
const isFrameView = name => Boolean($('v-' + name)?.querySelector('iframe'));
// Haptik: iOS ueber den eigenen Handler (kein Plugin noetig), Android ueber @capacitor/haptics, falls im Bundle.
function haptic(style) {
  if (nativeNav) { toNative({type: 'haptic', style}); return; }
  const h = globalThis.VUNative?.Haptics;
  try { if (style === 'impact') h?.impact?.({style: 'LIGHT'}); else h?.selectionChanged?.(); } catch { /* optional */ }
}
function currentFrame() { return $('v-' + current)?.querySelector('iframe'); }
function panelState(name) { toNative({type: 'state', back: true, forward: false, key: 'panel:' + name, backKey: null, forwardKey: null, settled: true}); }
globalThis.VUAppNav = {
  go(direction) {
    if (!isFrameView(current)) { if (direction === 'back') show(lastFrame); return; }
    const frame = currentFrame();
    if (!frame?.contentWindow) return;
    if (direction === 'forward') { frame.contentWindow.postMessage({type: 'vu:forward'}, config.contentOrigin); return; }
    askBack(frame, () => {});
  },
};
// „Zurueck“ an die Seite. Antwortet sie nicht (laedt noch, Fehlerseite, fremder Inhalt), geht die Shell im gemeinsamen Verlauf zurueck;
// meldet sich auch dann keine Seite, laedt sie den Einstieg neu. So bleibt niemand auf einer Seite haengen.
let backSeq = 0;
function askBack(frame, unhandled, offline = () => {}) {
  const request = ++backSeq, view = $('v-' + current);
  let answered = false, alive = false;
  const listen = event => {
    if (event.origin !== config.contentOrigin || event.source !== frame.contentWindow) return;
    if (event.data?.type === 'vu:nav-state') alive = true;
    if (event.data?.type !== 'vu:back-result' || event.data.request !== request || answered) return;
    answered = true; removeEventListener('message', listen);
    if (!event.data.handled) unhandled();
  };
  addEventListener('message', listen);
  frame.contentWindow.postMessage({type: 'vu:back', request}, config.contentOrigin);
  setTimeout(() => {
    if (answered) return;
    answered = true; alive = false;
    if (globalThis.navigator && !navigator.onLine) { removeEventListener('message', listen); offline(); return; }   // offline: Seite nicht wegwerfen
    history.back();
    setTimeout(() => { removeEventListener('message', listen); if (!alive) frame.src = config.contentOrigin + view.dataset.path; }, 4000);
  }, 1000);
}
// Zustand des sichtbaren Iframes (Herkunft und Fenster geprueft) an die native Geste; ab Start, nicht erst nach der Anmeldung.
addEventListener('message', event => {
  const frame = currentFrame();
  if (event.origin !== config.contentOrigin || event.source !== frame?.contentWindow) return;
  const d = event.data || {};
  if (d.type === 'vu:nav-state') toNative({type: 'state', back: Boolean(d.back), forward: Boolean(d.forward), settled: Boolean(d.settled),
    key: typeof d.key === 'string' ? d.key.slice(0, 200) : null, backKey: typeof d.backKey === 'string' ? d.backKey.slice(0, 200) : null,
    forwardKey: typeof d.forwardKey === 'string' ? d.forwardKey.slice(0, 200) : null});
  if (d.type === 'vu:haptic') haptic(d.style === 'impact' ? 'impact' : 'selection');
});

// ---- Token-Bruecke fuer die Website im Rahmen (Strang AA) --------------------
// Cookies von konto.visionuniverse.de sind im Rahmen unter capacitor://localhost Drittanbieter-Cookies (WKWebView/ITP blockiert sie).
// Darum gibt es genau eine Anmeldung, die native; die Website bekommt das Zugriffstoken NUR auf Anfrage, NUR von einem unserer Rahmen
// (Herkunft = contentOrigin und Fenster = ein Rahmen dieser Shell) und die Antwort geht mit targetOrigin = contentOrigin (nie '*').
// Das Refresh-Token verlaesst die Shell nie; Erneuerung macht auth.accessToken()/forceRefresh().
let restoreDone = () => {};
const restored = new Promise(resolve => { restoreDone = resolve; });
const frameWindows = () => [...document.querySelectorAll('.frame-view iframe')].map(f => f.contentWindow).filter(Boolean);
addEventListener('message', async event => {
  const d = event.data || {};
  if (d.type !== 'vu:token-request' || event.origin !== config.contentOrigin || !frameWindows().includes(event.source)) return;
  if (!(typeof d.id === 'string' || typeof d.id === 'number') || String(d.id).length > 64) return;
  await Promise.race([restored, new Promise(resolve => setTimeout(resolve, 20000))]);   // Start/Face ID abwarten
  let token = null;
  try { token = d.force ? await auth.forceRefresh() : await auth.accessToken(); } catch { token = null; }
  try { event.source.postMessage({type: 'vu:token', id: d.id, token: token || null}, config.contentOrigin); } catch { /* Rahmen weg */ }
});
// Anmelden/Abmelden in der Shell: geladene Seiten holen sich ein neues Token (sie laden sich neu, kein Zustand im Rahmen).
let wasSignedIn = null;
auth.onChange(s => {
  if (wasSignedIn !== null && wasSignedIn !== s.signedIn) frameWindows().forEach(w => { try { w.postMessage({type: 'vu:auth-changed'}, config.contentOrigin); } catch { /* optional */ } });
  wasSignedIn = s.signedIn;
});

// ---- Navigation ----------------------------------------------------------
// Der Einstieg ist dunkel: Rand und Statusleiste ziehen mit (DARK = helle Schrift), danach gilt wieder die Vorgabe der App.
let dunkel = false;
function einstiegRahmen(an) {
  document.documentElement.classList.toggle('einstieg-offen', an);
  if (an === dunkel) return;
  dunkel = an;
  try { Promise.resolve(n?.StatusBar?.setStyle?.({style: an ? 'DARK' : 'DEFAULT'})).catch(() => {}); } catch { /* ohne Plugin weiter */ }
}
function show(name) {
  current = name;
  einstiegRahmen(name === 'einstieg');
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.id !== 'v-' + name; });
  document.querySelectorAll('#tabs button').forEach(b => { if (b.dataset.view === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  const view = $('v-' + name);
  const frame = view.querySelector('iframe');
  if (frame && !frame.src) frame.src = config.contentOrigin + view.dataset.path;   // erst beim ersten Besuch laden
  if (name === 'watchlist') loadWatchlist();
  if (name === 'account') renderAccount();
  if (frame) { lastFrame = name; try { frame.contentWindow?.postMessage({type: 'vu:nav-query'}, config.contentOrigin); } catch { /* noch nicht geladen */ } }
  else panelState(name);
}
document.querySelectorAll('#tabs button, .back').forEach(b => b.addEventListener('click', () => show(b.dataset.view)));
$('skip-login').addEventListener('click', () => { gate = false; $('skip-login').hidden = true; show('start'); });

// ---- Einstieg (Startbildschirm und Führung, vor der Anmeldung) -----------
// Liegt im Bundle (ohne Netz) und steht bei jedem Start der App vorn (Owner 29.12.2026), auch mit Sitzung; Webadressen folgt die App hier nie.
$('einstieg')?.addEventListener('es:ziel', event => {
  event.preventDefault();
  const {signedIn} = auth.state();   // wer angemeldet ist, kommt mit jeder Wahl direkt auf Home
  if (!signedIn && (event.detail === 'anmelden' || event.detail === 'dabei')) { show('account'); return; }
  gate = false; $('skip-login').hidden = true;
  const frame = $('v-start').querySelector('iframe');
  if (event.detail === 'neu' && !signedIn && !frame.src) frame.src = config.contentOrigin + '/konto/registrieren/?plan=free';   // kostenloses Konto, Seite der Website im Rahmen
  show('start');
});

// ---- Verbindung ----------------------------------------------------------
function setOffline(off) { $('offline').hidden = !off; }
setOffline(globalThis.navigator ? !navigator.onLine : false);
addEventListener('online', () => { setOffline(false); if (current === 'watchlist') loadWatchlist(); });
addEventListener('offline', () => setOffline(true));

// ---- Konto ---------------------------------------------------------------
function text(id, value) { $(id).textContent = value ?? ''; }
async function renderAccount() {
  const s = auth.state();
  $('login').hidden = s.signedIn; $('account-info').hidden = !s.signedIn;
  if (!s.signedIn) return;
  $('biometric-setting').hidden = !biometric;
  $('biometric-enabled').checked = biometric?.enabled() || false;
  $('push-enabled').checked = push.enabled();
  text('acc-email', s.user.email); text('acc-plan', 'wird geladen'); text('acc-session', baseStore.kind === 'keychain' ? (biometric?.enabled() ? 'Keychain / Keystore mit Biometrie' : 'Keychain / Keystore') : 'nur Arbeitsspeicher (Entwicklung)');
  try { const me = await api.me(); text('acc-plan', me?.entitlements?.plan_id || 'free'); }
  catch (e) { text('acc-plan', e.code === OFFLINE ? 'offline' : 'nicht verfügbar'); }
}
$('login').addEventListener('submit', async ev => {
  ev.preventDefault();
  const err = $('login-error'); err.hidden = true;
  try { await auth.signIn($('email').value, $('password').value); $('password').value = '';
    if (biometric && !biometric.asked() && await biometric.available()) {
      const enabled = confirm('Künftig mit Face ID / Touch ID / Fingerabdruck anmelden?');
      await biometric.choose(enabled).catch(() => { text('settings-state', 'Biometrie konnte nicht aktiviert werden.'); });
    }
    await push.resume().catch(() => { text('settings-state', 'Benachrichtigungen konnten nicht synchronisiert werden.'); }); renderAccount();
    if (gate) { gate = false; $('skip-login').hidden = true; show('start'); }                 // Tor: danach die Willkommensseite
    else if (returnTo) { const back = returnTo; returnTo = null; show(back); } }             // von einer Webseite geschickt: dorthin zurueck
  catch (e) {
    err.textContent = {INVALID_CREDENTIALS: 'E-Mail oder Passwort stimmt nicht.', invalid_credentials: 'E-Mail oder Passwort stimmt nicht.',
      email_not_confirmed: 'Bitte zuerst die E-Mail-Adresse bestätigen.', [OFFLINE]: 'Keine Verbindung. Bitte später erneut versuchen.',
      NOT_CONFIGURED: 'Die App ist nicht konfiguriert.'}[e.code] || 'Anmeldung nicht möglich.';
    err.hidden = false;
  }
});
$('logout').addEventListener('click', async () => { try { await push.disable(); } catch { /* Serverbereinigung beim naechsten Anmelden wiederholen. */ }
  await auth.signOut(); renderWatchlist(null);
  if (native) { gate = true; returnTo = null; $('skip-login').hidden = false; show('account'); } else renderAccount(); });   // Abmelden: zurueck zur Maske
$('biometric-enabled').addEventListener('change', async ev => {
  try { await biometric.choose(ev.target.checked); } catch { ev.target.checked = biometric.enabled(); }
});
$('push-enabled').addEventListener('change', async ev => {
  try { if (ev.target.checked) await push.enable(); else await push.disable(); text('settings-state', 'Einstellung gespeichert.'); }
  catch { ev.target.checked = push.enabled(); text('settings-state', 'Benachrichtigungen konnten nicht geändert werden. Bitte Berechtigung und Verbindung prüfen.'); }
});
auth.onChange(() => { if (current === 'account') renderAccount(); });

// ---- Watchlist -----------------------------------------------------------
function renderWatchlist(data, note) {
  const list = $('wl-list'); list.replaceChildren();
  text('wl-state', note || '');
  for (const item of (data?.items || [])) {
    const li = document.createElement('li');
    const name = document.createElement('span'); name.textContent = item.ticker;
    const rm = document.createElement('button'); rm.type = 'button'; rm.textContent = 'Entfernen'; rm.setAttribute('aria-label', item.ticker + ' entfernen');
    rm.addEventListener('click', async () => {
      try { await api.removeFromWatchlist(item); await loadWatchlist(); }
      catch (e) { text('wl-state', e.code === OFFLINE ? 'Keine Verbindung. Änderung nicht gespeichert.' : 'Entfernen nicht möglich.'); }
    });
    li.append(name, rm); list.append(li);
  }
}
async function loadWatchlist() {
  if (!auth.state().signedIn) return renderWatchlist(null, 'Bitte unter „Konto“ anmelden.');
  text('wl-state', 'lädt …');
  try {
    const data = await api.watchlist();
    renderWatchlist(data, data.items.length ? '' : 'Noch keine Werte. Die Watchlist ist dieselbe wie im Web.');
  } catch (e) {
    renderWatchlist(null, e.code === OFFLINE ? 'Keine Verbindung. Die Watchlist wird nach der Wiederverbindung geladen.'
      : e.code === 'NOT_AUTHENTICATED' ? 'Bitte erneut anmelden.' : 'Watchlist nicht verfügbar.');
  }
}

// ---- Start ---------------------------------------------------------------
$('config-missing').hidden = config.configured;
(async () => {
  // Erst die Sitzung klaeren (Face ID/Keychain), dann der Einstieg; von dort Home oder die native Maske.
  const start = await startFlow({native, auth, biometricEnabled: Boolean(biometric?.enabled())});
  gate = start.gate;
  if (gate) $('skip-login').hidden = false;   // "Spaeter anmelden" fuehrt auf die Willkommensseite ohne Konto
  show(start.view);
  hideSplash();
  restoreDone();
  if (start.signedIn) await push.resume().catch(() => {});
  if (native) {
    const n = globalThis.VUNative || {};
    hideSplash();
    // Die Webseite darf Konto oder Watchlist der App oeffnen (z. B. aus ihrem Menue): {type:'vu:open', view:'account'|'watchlist'}
    addEventListener('message', event => {
      const frame = $('v-' + current)?.querySelector('iframe');
      if (event.origin !== config.contentOrigin || event.source !== frame?.contentWindow || event.data?.type !== 'vu:open') return;
      if (event.data.view === 'account' || event.data.view === 'watchlist') { if (event.data.view === 'account' && current !== 'account' && isFrameView(current)) returnTo = current; show(event.data.view); }
    });
    n.App?.addListener('backButton', () => {
      if (current === 'einstieg') { if ($('tour').hidden) n.App?.minimizeApp(); else globalThis.VUEinstieg?.start(); return; }
      const frame = currentFrame();
      if (!frame?.contentWindow) { show(lastFrame); return; }
      askBack(frame, () => n.App?.minimizeApp(), () => n.App?.minimizeApp());
    });
    try { n.App?.addListener('resume', () => { auth.accessToken().catch(() => {}); }); } catch { /* optional */ }
    try { n.Network?.addListener('networkStatusChange', st => setOffline(!st.connected)); } catch { /* optional */ }
  }
  globalThis.__vuReady = true;
})();
