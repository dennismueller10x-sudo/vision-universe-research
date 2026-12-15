/* Zeitbudget der Live-QA (universe-browser-qa.mjs --live), gesetzt von refresh-live-verify.mjs (realQa).
   WARUM: Am 13.12.2026 (Refresh 49091761553) lief die Live-QA bei langsamem Hosting (HTTP 503 auf Snapshots, ein Fall-Timeout) in das
   Zeitlimit von 10 min. Sie wurde ohne Bericht beendet, die Gegenprobe zeigte denselben Stand, Ergebnis SAME_STATE_REAL_FAILURE,
   Rollback und Abschaltung. Gesunde Laeufe brauchen gemessen 6,5-9,3 min, das Limit war also knapp.
   Darum kennt die QA ihre Frist (Umgebungsvariable VU_QA_DEADLINE_AT, absolute ms) und endet vorher selbst mit einem Bericht
   (error.name QaBudgetExhausted) und der Zahl belegter Hosting-Wiederholungen. Nur MIT belegtem Hosting-Fehler (429/5xx oder
   Netzfehler beim Lesen, 5xx in einem Browserfall) darf refresh-live-verify wiederholen; ein reines Timeout bleibt REAL (fail-closed).
   Rein, ohne Netz und ohne Browser. */
export const QA_DEADLINE_ENV='VU_QA_DEADLINE_AT';
export const QA_BUDGET_ERROR='QaBudgetExhausted';
/* Vorlauf vor dem harten Abbruch durch refresh-live-verify: Bericht schreiben und Browser schliessen (wenige Sekunden).
   60 -> 45 s (15.12.2026); nutzbare Zeit = qaTimeoutMs - Reserve muss mindestens das fruehere Limit von 600 s sein (Test QB-11). */
export const QA_REPORT_RESERVE_MS=45000;
/* Darunter startet kein neuer Fall und keine Wiederholung (ein Fall braucht gemessen 3-15 s, ein Warte-Schritt hoechstens 90 s). */
export const QA_CASE_MIN_MS=30000;
/* Sicherheitsabstand zur Frist fuer jedes einzelne Warten. */
export const QA_SAFETY_MS=5000;

/** Frist aus der Umgebung; fehlt oder ungueltig: keine Frist (Kandidaten-QA, lokale Laeufe). */
export function qaDeadline(env=process.env){
 const v=Number(env?.[QA_DEADLINE_ENV]);
 return Number.isFinite(v)&&v>0?v:null;
}
/** Frist fuer einen QA-Lauf mit hartem Limit timeoutMs: so frueh, dass der Bericht vor dem Abbruch steht. */
export const deadlineFor=(startMs,timeoutMs)=>startMs+Math.max(0,timeoutMs-QA_REPORT_RESERVE_MS);

export function budgetError(stage){
 const e=new Error('QA_BUDGET_EXHAUSTED: '+stage);e.name=QA_BUDGET_ERROR;e.code=String(stage).replace(/[^A-Z_]/g,'').slice(0,40)||'QA';return e;
}
export const isBudgetError=e=>e?.name===QA_BUDGET_ERROR;

/** Restzeit bis zur Frist (Infinity ohne Frist). */
export const remainingMs=(deadline,now=Date.now())=>deadline==null?Infinity:deadline-now;

/** Vor einem Fall/einer Wiederholung: zu wenig Zeit -> Budgetfehler (Bericht statt Abbruch). */
export function assertCaseBudget(deadline,stage,now=Date.now()){
 if(remainingMs(deadline,now)<QA_CASE_MIN_MS)throw budgetError(stage);
}
/** Wartezeit eines Schritts: hoechstens want, nie ueber die Frist hinaus. */
export function waitBudget(deadline,want,now=Date.now()){
 const left=remainingMs(deadline,now)-QA_SAFETY_MS;
 return Math.max(1000,Math.floor(Math.min(want,left)));
}
/** Eine Pause beim Lesen, die die Frist ueberschreiten wuerde, endet mit dem Budgetfehler. */
export function assertPauseFits(deadline,pauseMs,stage,now=Date.now()){
 if(deadline!=null&&now+pauseMs>deadline-QA_SAFETY_MS)throw budgetError(stage);
}

/** Belegter Hosting-Fehler: nur 429/5xx oder ein Netzfehler beim Lesen, oder 5xx in einem Browserfall. Timeouts zaehlen nicht. */
export function hostingEvidence(hosting){
 if(!hosting||typeof hosting!=='object')return false;
 const n=v=>Number.isInteger(v)&&v>0;
 return n(hosting.assetHostingRetries)||n(hosting.caseHostingRetries);
}
/** Lese-Wiederholung als Hosting-Beleg: HTTP 429/5xx oder Netzfehler (status 0). 404/HTML-Fallback (Ausbreitung) zaehlt nicht. */
export const isHostingRetry=r=>r?.status===0||r?.status===429||(r?.status>=500&&r?.status<600);

/* Fruehwarnung (Steuerung 15.12.2026): Ein bestandener Lauf, der mehr als 85 % seiner nutzbaren Zeit braucht, ist ein Vorbote der
   naechsten Abschaltung (die Fallzahl waechst). Nur Warnung im Lauf; Ergebnis und fail-closed bleiben unveraendert. */
export const QA_BUDGET_WARN_SHARE=0.85;
/** Laufzeit gegen die Frist; null ohne Frist. Hochrechnung: so viele Faelle passen beim gemessenen Tempo bis zur Frist. */
export function budgetTiming({startedAt,deadline,endedAt,completedCases,totalCases}){
 if(deadline==null||!Number.isFinite(startedAt)||!Number.isFinite(endedAt))return null;
 const budgetMs=deadline-startedAt,elapsedMs=endedAt-startedAt;
 if(!(budgetMs>0)||!(elapsedMs>=0))return null;
 const done=Number.isInteger(completedCases)&&completedCases>0?completedCases:null;
 return {elapsedMs,budgetMs,share:Math.round(elapsedMs/budgetMs*1000)/1000,completedCases:done,totalCases:Number.isInteger(totalCases)?totalCases:null,
  casesAtDeadline:done&&elapsedMs>0?Math.floor(done*budgetMs/elapsedMs):null};
}
/** Warntext fuer einen Bericht, dessen Laufzeit die Warnschwelle erreicht; sonst null. */
export function budgetWarning(report,share=QA_BUDGET_WARN_SHARE){
 const t=report&&typeof report==='object'?report.timing:null;
 if(!t||!(t.share>=share))return null;
 const s=v=>Math.round(v/1000);
 return `Live-QA brauchte ${s(t.elapsedMs)} s von ${s(t.budgetMs)} s (${Math.round(t.share*100)} Prozent)`+
  (t.totalCases?`, ${t.totalCases} Faelle`:'')+(t.casesAtDeadline?`, bis zur Frist passen etwa ${t.casesAtDeadline}`:'')+
  ' - Limit (refresh-live-verify LIMITS.qaTimeoutMs) oder Fallzahl pruefen, bevor ein gesunder Lauf abgeschnitten wird.';
}

