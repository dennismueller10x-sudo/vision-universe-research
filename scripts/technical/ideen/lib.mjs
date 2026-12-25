/* Technical Ideen-Engine: Node-Zugang zum Rechenkern technical/engine/ideen.js (UMD, auch im Browser). */
import { createRequire } from "node:module";
const E = createRequire(import.meta.url)("../../../technical/engine/ideen.js");
export const { VERSION, RULE, pctRank, fundamentals, momentum, select, zones, techCheck, lage } = E;
