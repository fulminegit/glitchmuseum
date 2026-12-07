#!/usr/bin/env node
/**
 * Local opt-in helper for checking an OpenAI Codex `codex exec --json` JSONL file
 * against GlitchMuseum Sentinel anomaly detection without modifying Codex config.
 *
 * Usage:
 *   codex exec --json "..." > codex-run.jsonl
 *   node examples/agent-integrations/codex-cli/check-codex-exec.mjs ./codex-run.jsonl
 */
import { readFile } from "node:fs/promises";
import {
  analyzeFixtureAnomalies,
  importUniversalTrace,
  summarizeSafetyReport,
} from "../../../packages/core/dist/index.js";

const target = process.argv[2];
if (!target) {
  console.error("Usage: node check-codex-exec.mjs <codex-exec.jsonl>");
  process.exit(2);
}

const text = await readFile(target, "utf8");
const imported = importUniversalTrace(text, "GM-900001", "codex-exec");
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
