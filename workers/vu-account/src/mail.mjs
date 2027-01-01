// Transaktions-E-Mails ueber Brevo (v3 REST, wie landing/server/newsletter.mjs).
// Ohne BREVO_API_KEY oder Absender wird nichts versendet: send() meldet dann
// "not_configured", der Aufrufer haelt das fest, der Betrieb holt es nach.

import {plainText, LEGAL_BASE, LEGAL_VERSION, COMPANY} from './legal/texts.mjs';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// Eingaben Dritter landen in einer E-Mail an eine Adresse, die jeder eintragen
// kann. Links daraus werden entfernt, damit der Versand nicht fuer Phishing taugt.
export const neutralize = s => String(s ?? '').replace(/(https?:\/\/|www\.)\S*/gi, '[Link entfernt]').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').slice(0, 500);

export function createMailer({apiKey, apiBase = 'https://api.brevo.com', sender, senderName = 'Vision Universe', fetchImpl}) {
  const configured = Boolean(apiKey && sender);
  return {
    configured,
    async send({to, subject, text, html, replyTo, headers, tag}) {
      if (!configured) return 'not_configured';
      try {
        const res = await fetchImpl(`${apiBase}/v3/smtp/email`, {method: 'POST',
          headers: {'api-key': apiKey, Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'VisionUniverse-Account/1.0'},
          body: JSON.stringify({sender: {email: sender, name: senderName}, to: [{email: to}], ...(replyTo ? {replyTo: {email: replyTo}} : {}), subject, textContent: text, htmlContent: html,
            ...(headers ? {headers} : {}), tags: [tag || 'vu-account']})});
        return res.ok ? 'sent' : 'failed';
      } catch { return 'failed'; }
    },
  };
}

const berlin = iso => new Date(iso).toLocaleString('de-DE', {timeZone: 'Europe/Berlin', dateStyle: 'long', timeStyle: 'short'}) + ' Uhr';
const dateOnly = iso => new Date(iso).toLocaleDateString('de-DE', {timeZone: 'Europe/Berlin', dateStyle: 'long'});

// Kuendigungsbestaetigung (§ 312k Abs. 4 BGB): Inhalt der Erklaerung, Datum und
// Uhrzeit des Eingangs, Zeitpunkt der Beendigung (sobald feststehend).
export function cancellationConfirmation({confirmationId, receivedAt, email, fullName, reference, kind, reason, planName, endsAt, status, provider}) {
  const kindText = kind === 'extraordinary' ? 'außerordentliche (fristlose) Kündigung' : 'ordentliche Kündigung zum nächstmöglichen Zeitpunkt';
  let endText;
  if (endsAt) endText = `Dein Vertrag endet am ${dateOnly(endsAt)}. Bis dahin bleibt dein Zugang erhalten; danach wird nichts mehr abgebucht.`;
  else if (provider === 'apple' || provider === 'google') endText = 'Dein Abonnement wurde über den App Store bzw. Google Play abgeschlossen. Den Beendigungszeitpunkt bestätigen wir, sobald der Anbieter die Kündigung meldet; du kannst sie dort auch direkt auslösen.';
  else if (status === 'no_contract') endText = 'Zu dieser Adresse haben wir kein laufendes Abonnement gefunden. Falls du ein Abonnement mit einer anderen Adresse abgeschlossen hast, antworte bitte mit der Rechnungsnummer.';
  else endText = 'Deine Kündigung ist wirksam eingegangen. Wir ordnen sie deinem Vertrag zu und teilen dir den Zeitpunkt der Beendigung unverzüglich in einer weiteren E-Mail mit.';
  const rows = [
    ['Bestätigungsnummer', confirmationId],
    ['Eingang', berlin(receivedAt)],
    ['Art', kindText],
    ['Name', fullName ? neutralize(fullName) : '–'],
    ['E-Mail', email],
    ['Vertrag', [planName, reference ? neutralize(reference) : null].filter(Boolean).join(' · ') || '–'],
    ...(kind === 'extraordinary' ? [['Grund', reason ? neutralize(reason) : '–']] : []),
  ];
  const subject = `Eingangsbestätigung deiner Kündigung (${confirmationId.slice(0, 8)})`;
  const text = ['Hallo,', '', 'wir haben deine Kündigung erhalten. Das ist der Inhalt deiner Erklärung:', '',
    ...rows.map(([k, v]) => `${k}: ${v}`), '', endText, '',
    'Bitte bewahre diese E-Mail als Nachweis auf. Du hast nicht gekündigt? Dann antworte auf diese E-Mail oder setze dein Abonnement unter https://research.visionuniverse.de/konto/abo/ fort.',
    '', 'Vision Universe'].join('\n');
  const html = `<!doctype html><html lang="de"><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>Hallo,</p><p>wir haben deine Kündigung erhalten. Das ist der Inhalt deiner Erklärung:</p>
<table cellpadding="6" style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="color:#555">${esc(k)}</td><td><strong>${esc(v)}</strong></td></tr>`).join('')}</table>
<p>${esc(endText)}</p>
<p style="color:#555">Bitte bewahre diese E-Mail als Nachweis auf. Du hast nicht gekündigt? Dann antworte auf diese E-Mail oder setze dein Abonnement in deinem Konto unter „Abonnement“ fort.</p>
<p>Vision Universe</p></body></html>`;
  return {subject, text, html};
}

// Zweite Nachricht, sobald die Kuendigung ausgefuehrt ist: Zeitpunkt der Beendigung.
export function cancellationFinal({confirmationId, receivedAt, email, planName, endsAt, status}) {
  const subject = `Deine Kündigung ist ausgeführt (${confirmationId.slice(0, 8)})`;
  const endText = status === 'no_contract'
    ? 'Zu deiner Kündigung haben wir kein laufendes Abonnement gefunden. Es wird nichts abgebucht. Falls du ein Abonnement mit einer anderen Adresse abgeschlossen hast, antworte bitte mit der Rechnungsnummer.'
    : `Dein Vertrag${planName ? ' ' + planName : ''} endet am ${dateOnly(endsAt)}. Bis dahin bleibt dein Zugang erhalten; danach wird nichts mehr abgebucht.`;
  const rows = [['Bestätigungsnummer', confirmationId], ['Eingang der Kündigung', berlin(receivedAt)], ['E-Mail', email]];
  const text = ['Hallo,', '', endText, '', ...rows.map(([k, v]) => `${k}: ${v}`), '',
    'Du hast nicht gekündigt? Dann antworte bitte auf diese E-Mail; du kannst dein Abonnement bis zum Laufzeitende in deinem Konto unter „Abonnement“ fortsetzen.',
    '', 'Vision Universe'].join('\n');
  const html = `<!doctype html><html lang="de"><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>Hallo,</p><p><strong>${esc(endText)}</strong></p>
<table cellpadding="6" style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="color:#555">${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>
<p style="color:#555">Du hast nicht gekündigt? Dann antworte bitte auf diese E-Mail; du kannst dein Abonnement bis zum Laufzeitende in deinem Konto unter „Abonnement“ fortsetzen.</p>
<p>Vision Universe</p></body></html>`;
  return {subject, text, html};
}

// Betriebsalarm ohne personenbezogene Daten (nur Zahlen).
export function opsAlert(health) {
  const lines = [`Offene Kündigungen: ${health.open}`, `Davon überfällig (> 24 h): ${health.overdue}`,
    `Bestätigungen seit > 30 min nicht zugestellt: ${health.mails_unsent_30min}`, `Endgültig nicht zustellbar: ${health.mails_dead}`];
  const text = ['Vision Universe – Kündigungen brauchen Bearbeitung.', '', ...lines, '',
    'Bearbeiten: node scripts/account/cancellations.mjs list (bzw. Workflow „Konten — Kündigungen bearbeiten“).'].join('\n');
  return {subject: 'Alarm: Kündigungen brauchen Bearbeitung', text,
    html: `<pre style="font-family:system-ui,sans-serif">${esc(text)}</pre>`};
}

// Eingangsbestaetigung des Widerrufs (§ 356a Abs. 4 BGB): Inhalt der Erklaerung, Datum und Uhrzeit des Eingangs.
export function withdrawalConfirmation({confirmationId, receivedAt, email, fullName, reference}) {
  const statement = `Hiermit widerrufe ich den von mir abgeschlossenen Vertrag über die Erbringung der folgenden Dienstleistung: ${neutralize(reference || 'Vision Universe Pro')}.`;
  const rows = [['Bestätigungsnummer', confirmationId], ['Eingang', berlin(receivedAt)], ['Name', fullName ? neutralize(fullName) : '–'], ['E-Mail', email]];
  const next = 'Wir beenden Pro und erstatten erhaltene Zahlungen nach Maßgabe der Widerrufsbelehrung unverzüglich, spätestens binnen 14 Tagen. Dein Konto bleibt als Free bestehen. Wir melden uns, falls wir deinen Vertrag nicht eindeutig zuordnen können.';
  const subject = `Eingangsbestätigung deines Widerrufs (${confirmationId.slice(0, 8)})`;
  const text = ['Hallo,', '', 'wir haben deinen Widerruf erhalten. Deine Erklärung:', '', statement, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', next, '',
    'Du hast nicht widerrufen? Dann antworte bitte auf diese E-Mail.', '', 'Vision Universe', `${COMPANY.name}, ${COMPANY.street}, ${COMPANY.city}`].join('\n');
  const html = `<!doctype html><html lang="de"><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>Hallo,</p><p>wir haben deinen Widerruf erhalten. Deine Erklärung:</p><blockquote>${esc(statement)}</blockquote>
<table cellpadding="6" style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="color:#555">${esc(k)}</td><td><strong>${esc(v)}</strong></td></tr>`).join('')}</table>
<p>${esc(next)}</p><p style="color:#555">Du hast nicht widerrufen? Dann antworte bitte auf diese E-Mail.</p><p>Vision Universe</p></body></html>`;
  return {subject, text, html};
}

// Vertragsbestaetigung (§ 312f Abs. 2 BGB) mit dem Vertragsinhalt, den Bedingungen und der Widerrufsbelehrung
// samt Muster-Formular als Text (dauerhafter Datentraeger).
export function contractConfirmation({email, subscriptionRef, amount, currency, interval, confirmedAt, concludedAt, paymentPending}) {
  const price = new Intl.NumberFormat('de-DE', {style: 'currency', currency: currency || 'EUR'}).format((amount ?? 100) / 100);
  const rows = [
    ['Vertragspartner', `${COMPANY.name}, ${COMPANY.street}, ${COMPANY.city}`],
    ['Produkt', 'Vision Universe Pro (Abonnement)'],
    ['Preis', `${price} pro ${interval === 'year' ? 'Jahr' : 'Monat'} inkl. gesetzlicher Umsatzsteuer`],
    ['Laufzeit', '1 Monat, verlängert sich automatisch um jeweils 1 Monat; kündbar jederzeit zum Ende des bezahlten Monats'],
    ['Vertragsschluss', berlin(concludedAt || new Date().toISOString())],
    ...(confirmedAt ? [['Sofortiger Beginn verlangt', berlin(confirmedAt)]] : []),
    ['Abo-Kennung', subscriptionRef],
    ['Konto', email],
    ['Fassung der Bedingungen', LEGAL_VERSION],
  ];
  const pending = paymentPending ? 'Deine Zahlung (z. B. SEPA-Lastschrift) wird noch bestätigt. Pro gilt, sobald sie bestätigt ist; bis dahin nutzt du Free.' : '';
  const subject = 'Vertragsbestätigung: Vision Universe Pro';
  const legal = ['NUTZUNGS- UND VERTRAGSBEDINGUNGEN', plainText('agb'), '', 'WIDERRUFSBELEHRUNG', plainText('widerrufsbelehrung'), '', 'MUSTER-WIDERRUFSFORMULAR', plainText('widerrufsformular')].join('\n');
  const text = ['Hallo,', '', 'vielen Dank für deine Bestellung. Hiermit bestätigen wir deinen Vertrag:', '', ...rows.map(([k, v]) => `${k}: ${v}`), '',
    ...(pending ? [pending, ''] : []),
    `Kündigen: ${LEGAL_BASE}/kuendigen · Widerrufen: ${LEGAL_BASE}/widerrufen · Abonnement verwalten: https://research.visionuniverse.de/konto/abo/`, '',
    'Bitte bewahre diese E-Mail auf. Sie enthält die Bedingungen und die Widerrufsbelehrung in der bei Vertragsschluss geltenden Fassung.', '',
    legal, '', 'Vision Universe'].join('\n');
  const html = `<!doctype html><html lang="de"><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>Hallo,</p><p>vielen Dank für deine Bestellung. Hiermit bestätigen wir deinen Vertrag:</p>
<table cellpadding="6" style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="color:#555">${esc(k)}</td><td><strong>${esc(v)}</strong></td></tr>`).join('')}</table>
${pending ? `<p><strong>${esc(pending)}</strong></p>` : ''}
<p><a href="${LEGAL_BASE}/kuendigen">Verträge hier kündigen</a> · <a href="${LEGAL_BASE}/widerrufen">Vertrag widerrufen</a> · <a href="https://research.visionuniverse.de/konto/abo/">Abonnement verwalten</a></p>
<p style="color:#555">Bitte bewahre diese E-Mail auf. Sie enthält die Bedingungen und die Widerrufsbelehrung in der bei Vertragsschluss geltenden Fassung.</p>
<pre style="white-space:pre-wrap;font-family:system-ui,sans-serif;font-size:13px;color:#333">${esc(legal)}</pre><p>Vision Universe</p></body></html>`;
  return {subject, text, html};
}

// Kontaktformular (/kontakt): Nachricht an die Impressumsadresse, Antwort ueber Reply-To an die angegebene Adresse.
// Eingaben bleiben reiner Text (keine Links im HTML), damit die Mail nicht fuer Phishing taugt.
export function contactMessage({name, email, message, receivedAt}) {
  const clean = s => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ');
  const rows = [['Eingang', berlin(receivedAt)], ['Name', clean(name)], ['E-Mail', email]];
  const subject = `Kontaktformular: ${clean(name).slice(0, 60)}`;
  const text = ['Neue Nachricht über konto.visionuniverse.de/kontakt', '', ...rows.map(([k, v]) => `${k}: ${v}`), '', clean(message), '',
    'Antworten: einfach auf diese E-Mail antworten (Antwort geht an die angegebene Adresse). Zusage auf der Seite: in der Regel innerhalb von 1–2 Werktagen.'].join('\n');
  const html = `<!doctype html><html lang="de"><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>Neue Nachricht über konto.visionuniverse.de/kontakt</p>
<table cellpadding="6" style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="color:#555">${esc(k)}</td><td><strong>${esc(v)}</strong></td></tr>`).join('')}</table>
<pre style="white-space:pre-wrap;font-family:system-ui,sans-serif">${esc(clean(message))}</pre>
<p style="color:#555">Antworten: einfach auf diese E-Mail antworten. Zusage auf der Seite: in der Regel innerhalb von 1–2 Werktagen.</p></body></html>`;
  return {subject, text, html};
}

// ---------------------------------------------------------------------------------------------------------------
// Sammelmail der Watchlist-Alarme (src/alerts.mjs): eine Mail je Konto und Tag mit allen Ereignissen der eigenen
// Watchlist. Transaktionale Benachrichtigung auf ausdruecklichen Wunsch des Kontos (Zustellweg E-Mail je Alarm-Art),
// kein Newsletter und keine Werbung (docs/accounts/BREVO.md Abschnitt C). Jede Mail traegt Stichtag, Link zur Aktie,
// den Pflicht-Hinweis und den Abmeldelink. Texte beschreiben, was eine Regel festgestellt hat (docs/legal/WORTWAHL.md).
// ---------------------------------------------------------------------------------------------------------------
// Wortgleich mit assets/legal-notices.json (notices.footer.text); workers/vu-account/tests/alerts.test.mjs vergleicht beide.
export const ALERT_LEGAL_NOTICE = 'Vision Universe ist eine Software zur Analyse von Aktien. Die Ergebnisse entstehen automatisch nach beschriebenen Regeln und sind für alle gleich. Keine Anlageberatung, keine Anlageempfehlung, keine Kauf- oder Verkaufsempfehlung. Aktien können bis zum Totalverlust fallen. Frühere und simulierte Ergebnisse sind kein verlässlicher Hinweis auf die Zukunft.';
export const ALERT_MAIL_LINES = 60;
const SITE = 'https://research.visionuniverse.de';
const RESEARCH_LABEL = 'Regel-Ergebnis, keine Prognose';
const deDate = iso => (/^\d{4}-\d{2}-\d{2}/.test(String(iso || '')) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '–');
const deNumber = n => new Intl.NumberFormat('de-DE', {minimumFractionDigits: 2, maximumFractionDigits: 4}).format(Number(n));
const percent = n => `${n > 0 ? '+' : ''}${new Intl.NumberFormat('de-DE', {minimumFractionDigits: 1, maximumFractionDigits: 1}).format(n * 100)} %`;
export const stockUrl = ticker => `${SITE}/aktie/#/${encodeURIComponent(ticker)}`;

// Ein Satz je Ereignis. Unbekannte Unterarten ergeben keinen Satz (und damit keine Zeile).
export function alertEventText(e) {
  const ev = e.evidence || {};
  const research = ev.released === true ? '' : ' · ' + RESEARCH_LABEL;
  switch (`${e.type}/${e.subtype}`) {
    case 'PRICE_MOVE/DAILY_UP_5': case 'PRICE_MOVE/DAILY_DOWN_5':
      return 'Tagesbewegung von mindestens 5 %' + (typeof ev.change === 'number' && Number.isFinite(ev.change) ? ` (${percent(ev.change)} gegenüber dem Vortag)` : '');
    case 'PRICE_EVENT/NEW_52W_HIGH': return 'Neues 52-Wochen-Hoch';
    case 'PRICE_EVENT/VOLUME_SPIKE': return 'Volumen mindestens doppelt so hoch wie üblich';
    case 'EARNINGS/QUARTERLY_REPORT': return 'Neuer Quartalsbericht bei der SEC eingereicht';
    case 'EARNINGS/ANNUAL_REPORT': return 'Neuer Jahresbericht bei der SEC eingereicht';
    case 'FUND_13F/NEW_POSITION': return 'Ein großer Fonds meldet eine neue Position (13F)';
    case 'ELLIOTT_CHANGE/READING_CHANGED': return 'Elliott-Lesart hat gewechselt (experimentelles Strukturmodell)';
    case 'ELLIOTT_CHANGE/WAVE_CONFIRMED': return 'Elliott: laufende Welle bestätigt (experimentelles Strukturmodell)';
    case 'SUPERTRADER_SIGNAL/VALID_SIGNAL': return 'Erfüllt die Regel einer Methode' + research;
    case 'SUPERTRADER_SIGNAL/VALID_SIGNAL_ENDED': return 'Erfüllt die Regel einer Methode nicht mehr' + research;
    case 'SUPERTRADER_SIGNAL/STATE_CHANGED': return 'Zustand bei einer Methode hat gewechselt' + research;
    case 'QUANT_CHANGE/FACTOR_BAND_UP': case 'QUANT_CHANGE/FACTOR_BAND_DOWN': return 'Eine Quant-Eigenschaft hat sich um mindestens zwei Stufen verändert';
    case 'QUANT_CHANGE/DATA_QUALITY_CHANGED': return 'Datenqualität in Quant hat gewechselt';
    default: return null;
  }
}
export function alertThresholdText(t) {
  const cur = /^[A-Z]{3}$/.test(String(t.currency || '')) ? ' ' + t.currency : '';
  return `Tagesschluss ${deNumber(t.close)}${cur} liegt ${t.direction === 'below' ? 'unter' : 'über'} deiner Schwelle ${deNumber(t.threshold)}${cur}`;
}

// events: validierte Ereignisse (ticker, type, subtype, asOf, evidence); thresholds: ausgeloeste Kursschwellen
// ({ticker, direction, threshold, currency, close, date}); day: Versandtag (JJJJ-MM-TT); unsubscribeUrl: signierter Link.
// -> {subject, text, html, lines} oder null, wenn nichts Zeigbares uebrig bleibt.
export function alertDigest({events = [], thresholds = [], day, unsubscribeUrl}) {
  const TICKER = /^[A-Z0-9.\-]{1,24}$/;
  const rows = [];
  for (const t of thresholds) {
    if (TICKER.test(String(t.ticker || '')) && Number(t.close) > 0 && Number(t.threshold) > 0)
      rows.push({ticker: t.ticker, text: alertThresholdText(t), asOf: String(t.date || '')});
  }
  for (const e of events) {
    const text = TICKER.test(String(e.ticker || '')) ? alertEventText(e) : null;
    if (text) rows.push({ticker: e.ticker, text, asOf: String(e.asOf || '')});
  }
  if (!rows.length || !/^https:\/\//.test(String(unsubscribeUrl || ''))) return null;
  rows.sort((a, b) => (a.ticker < b.ticker ? -1 : a.ticker > b.ticker ? 1 : 0));
  const shown = rows.slice(0, ALERT_MAIL_LINES), more = rows.length - shown.length;
  const groups = new Map();
  for (const r of shown) groups.set(r.ticker, [...(groups.get(r.ticker) || []), r]);
  const settingsUrl = `${SITE}/konto/einstellungen/#alarme`, watchlistUrl = `${SITE}/konto/watchlist/`;
  const subject = `Watchlist: ${rows.length} ${rows.length === 1 ? 'Ereignis' : 'Ereignisse'} · ${deDate(day)}`;
  const intro = `das ist deine Sammelmail vom ${deDate(day)} mit den Ereignissen zu Titeln deiner Watchlist. Jede Zeile beschreibt, was eine Regel festgestellt hat, mit dem Stichtag der Daten.`;
  const why = 'Du bekommst diese E-Mail, weil du in deinem Konto bei Vision Universe den Zustellweg E-Mail für Alarme eingeschaltet hast. Sie kommt höchstens einmal am Tag und ist kein Newsletter.';
  const moreText = more > 0 ? `Weitere ${more} Ereignisse stehen in deiner Watchlist: ${watchlistUrl}` : '';
  const company = `${COMPANY.name}, ${COMPANY.street}, ${COMPANY.city}`;
  const text = ['Hallo,', '', intro, '',
    ...[...groups].flatMap(([ticker, list]) => [`${ticker} · ${stockUrl(ticker)}`, ...list.map(r => `  - ${r.text} (Stand ${deDate(r.asOf)})`), '']),
    ...(moreText ? [moreText, ''] : []),
    ALERT_LEGAL_NOTICE, '',
    why, `Alarm-Arten ändern: ${settingsUrl}`, `Alle E-Mail-Alarme abmelden: ${unsubscribeUrl}`, '',
    'Vision Universe', company, `Impressum: ${LEGAL_BASE}/rechtliches/impressum · Datenschutz: ${LEGAL_BASE}/rechtliches/datenschutz · Risikohinweise: ${LEGAL_BASE}/rechtliches/risikohinweise`].join('\n');
  const html = `<!doctype html><html lang="de"><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>Hallo,</p><p>${esc(intro)}</p>
${[...groups].map(([ticker, list]) => `<p style="margin:14px 0 4px"><a href="${esc(stockUrl(ticker))}"><strong>${esc(ticker)}</strong></a></p>
<ul style="margin:0;padding-left:20px">${list.map(r => `<li>${esc(r.text)} <span style="color:#555">(Stand ${esc(deDate(r.asOf))})</span></li>`).join('')}</ul>`).join('\n')}
${moreText ? `<p>Weitere ${more} Ereignisse stehen in deiner <a href="${watchlistUrl}">Watchlist</a>.</p>` : ''}
<p style="color:#555;font-size:13px">${esc(ALERT_LEGAL_NOTICE)}</p>
<p style="color:#555;font-size:13px">${esc(why)}<br><a href="${settingsUrl}">Alarm-Arten ändern</a> · <a href="${esc(unsubscribeUrl)}">Alle E-Mail-Alarme abmelden</a></p>
<p style="color:#555;font-size:13px">Vision Universe · ${esc(company)}<br><a href="${LEGAL_BASE}/rechtliches/impressum">Impressum</a> · <a href="${LEGAL_BASE}/rechtliches/datenschutz">Datenschutz</a> · <a href="${LEGAL_BASE}/rechtliches/risikohinweise">Risikohinweise</a></p>
</body></html>`;
  return {subject, text, html, lines: rows.length};
}
