#!/usr/bin/env node
/**
 * Local opt-in helper for checking an exported Gemini CLI session snapshot
 * against GlitchMuseum Sentinel anomaly detection without modifying Gemini config.
 *
 * Usage:
 *   node examples/agent-integrations/gemini-cli/check-gemini-snapshot.mjs ./gemini-session.json
 */
import { readFile } from "node:fs/promises";
import {
  analyzeFixtureAnomalies,
  importUniversalTrace,
  summarizeSafetyReport,
} from "../../../packages/core/dist/index.js";

const target = process.argv[2];
if (!target) {
  console.error("Usage: node check-gemini-snapshot.mjs <gemini-session.json>");
  process.exit(2);
}

const text = await readFile(target, "utf8");
const imported = importUniversalTrace(text, "GM-900001", "gemini-cli");
const analysis = analyzeFixtureAnomalies(imported.fixture);
console.log(
  JSON.stringify(
    {
      sourceFormat: imported.provenance.sourceFormat,
      status: analysis.status,
      counts: analysis.counts,
      safety: summarizeSafetyReport(analysis.safety),
    },
    null,
    2,
  ),
);
process.exitCode = analysis.status === "anomalies-detected" ? 1 : 0;
