/* Refresh-SLO ohne lesbaren Vollumfang-Bericht (Steuerung 05.12.2026): WARNING statt Dauer-CRITICAL, solange der letzte Takt jung und die Produktion verifiziert ist. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {applyMissingReport,MISSING_REPORT_MAX_BUILD_HOURS} from '../backlog-slo.mjs';
const stamp=(over={})=>({status:'CRITICAL',exitCode:1,refreshSLO:'CRITICAL',buildSLO:'HEALTHY',publicationSLO:'HEALTHY',productionState:'VERIFIED',consumerBuildAgeHours:2,...over});
test('MR-1 junger Takt, verifizierte Produktion: WARNING mit Basis AUDIT_REPORT_MISSING, strenges Urteil bleibt sichtbar',()=>{
 const v=stamp(),r=applyMissingReport(v);
 assert.equal(r.refreshSLO,'WARNING');assert.equal(r.status,'WARNING');assert.equal(r.exitCode,0);
 assert.equal(r.refreshBasis,'AUDIT_REPORT_MISSING');assert.equal(r.stampRefreshSLO,'CRITICAL');
 assert.equal(v.refreshSLO,'CRITICAL','Eingabe unveraendert');
});
test('MR-2 Takt zu alt, Produktion nicht verifiziert, Build oder Publication CRITICAL: strenges Urteil bleibt',()=>{
 for(const over of [{consumerBuildAgeHours:MISSING_REPORT_MAX_BUILD_HOURS+0.1},{consumerBuildAgeHours:null},{consumerBuildAgeHours:-1},{productionState:'MISMATCH'},{productionState:undefined},{buildSLO:'CRITICAL'},{publicationSLO:'CRITICAL'}]){
  const v=stamp(over);assert.strictEqual(applyMissingReport(v),v,JSON.stringify(over));
 }
});
test('MR-3 nur ein CRITICAL-Stempelurteil wird gemildert; ein Bericht-Urteil oder ein gesundes Urteil bleibt',()=>{
 for(const over of [{refreshSLO:'HEALTHY'},{refreshSLO:'WARNING'},{refreshBasis:'BACKLOG_RATIO_FULL_SCOPE'}]){const v=stamp(over);assert.strictEqual(applyMissingReport(v),v);}
 assert.strictEqual(applyMissingReport(null),null);
});
test('MR-4 Grenze: genau 12 h gilt noch, danach nicht',()=>{
 assert.equal(applyMissingReport(stamp({consumerBuildAgeHours:12})).refreshSLO,'WARNING');
 assert.equal(applyMissingReport(stamp({consumerBuildAgeHours:12.01})).refreshSLO,'CRITICAL');
});
