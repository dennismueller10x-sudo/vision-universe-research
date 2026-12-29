// Startablauf der Shell (Strang AA): erst die Sitzung klaeren, dann die erste Ansicht waehlen.
// Die App oeffnet immer mit dem Einstieg; von dort geht es mit Sitzung (Face ID/Keychain) auf Home, ohne in die native Anmeldemaske (das "Tor").
// Die Website im Rahmen wird erst danach geladen, damit nie zuerst eine Web-Anmeldeseite zu sehen ist.

// Capacitor setzt appendUserAgent "VUApp/1" (capacitor.config.json): auch ohne Capacitor-Global gilt das als App.
export function isNativeApp(g = globalThis) {
  return Boolean(g.Capacitor?.isNativePlatform?.()) || /VUApp\/1/.test(g.navigator?.userAgent || '');
}

export async function startFlow({native, auth, biometricEnabled = false, timeoutMs = 4000}) {
  let timer;
  try {
    // Ohne Biometrie darf ein haengender Speicher den Start nicht blockieren; mit Biometrie werden Pruefung und Refresh abgewartet.
    if (biometricEnabled) await auth.restore({forceRefresh: true});
    else await Promise.race([auth.restore(), new Promise(resolve => { timer = setTimeout(resolve, timeoutMs); })]);
  } catch { /* ohne gespeicherte Sitzung weiter */ } finally { clearTimeout(timer); }
  const signedIn = auth.state().signedIn;
  const gate = Boolean(native) && !signedIn;
  // Startbildschirm und Führung stehen in der App bei jedem Start vorn, mit und ohne Sitzung (Owner 29.12.2026).
  return {signedIn, gate, view: native ? 'einstieg' : 'start'};
}
