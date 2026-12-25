// Reihenfolge des ganzen Hefts, 120 Seiten nach heftplan.js. Seitenzahlen ergeben sich aus der Reihenfolge.
import fs from 'node:fs';
import path from 'node:path';
import { hier } from './bausteine.mjs';
import { auftaktTeil, marktTeil } from './teil-markt.mjs';
import { kiTeil } from './teil-ki.mjs';
import { robotikTeil } from './teil-robotik.mjs';
import { autoTeil } from './teil-auto.mjs';
import { bioTeil } from './teil-bio.mjs';
import { themenTeil } from './teil-themen.mjs';
import { listenTeil } from './teil-listen.mjs';
import { serviceTeil, APPSEITEN as A } from './teil-service.mjs';
import { KI } from './text-ki.mjs';
import { ROB } from './text-robotik.mjs';
export const QUELLEN = { ...JSON.parse(fs.readFileSync(path.join(hier, 'quellen.json'), 'utf8')), vu: { medium: 'Vision Universe', titel: 'Eigene Daten aus Kursen und SEC-Pflichtmeldungen', datum: '24.12.2026', url: 'https://research.visionuniverse.de/', status: 'geprueft' } };
export const SEITEN = [...auftaktTeil(A.investieren), ...marktTeil(A.mein), ...kiTeil(KI), ...robotikTeil({ ...ROB, app: A.discover }), ...autoTeil(), ...bioTeil(A.fundamental), ...themenTeil(A.technical), ...listenTeil(A.screener), ...serviceTeil(A.rueck)];
if (SEITEN.length !== 120) console.error(`ACHTUNG: ${SEITEN.length} statt 120 Seiten`);
