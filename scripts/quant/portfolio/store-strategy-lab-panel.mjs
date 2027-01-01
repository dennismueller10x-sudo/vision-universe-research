#!/usr/bin/env node
// Strategie-Labor: legt das Panel in der privaten Ablage ab und liest es zur Gegenprobe zurueck. Gibt nie Inhalte aus.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createS3DriverFromEnv } from "../../market/storage/s3-driver.mjs";
import { PANEL_KEY } from "../../../workers/vu-account/src/backtests.mjs";

const bytes = readFileSync(process.argv[2]), doc = JSON.parse(bytes), sha = (b) => createHash("sha256").update(b).digest("hex");
if (doc.state !== "OK" || doc.schemaVersion !== "strategy-lab-package-1.0.0" || doc.certification !== "NOT_CERTIFIED") throw new Error("PACKAGE_INVALID");
const s3 = createS3DriverFromEnv(process.env);
await s3.put(PANEL_KEY, bytes, { contentType: "application/json; charset=utf-8" });
const back = await s3.get(PANEL_KEY);
if (!back || sha(Buffer.isBuffer(back) ? back : back.buffer) !== sha(bytes)) throw new Error("READBACK_MISMATCH");
console.log(JSON.stringify({ stored: PANEL_KEY, bytes: bytes.length, asOf: doc.asOf }));
