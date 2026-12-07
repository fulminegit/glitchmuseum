#!/usr/bin/env node
/**
 * Optional project-local Claude Code Stop hook template.
 * Reads the official hook JSON payload from stdin (`transcript_path`),
 * copies nothing to external services, and runs GlitchMuseum offline analysis.
 *
 * Official docs caveat: Claude Code writes JSONL transcripts asynchronously;
 * the last turn may still be flushing when Stop fires. This script fails open
 * (exit 0) on partial writes and logs a concise local summary to stderr.
 */
import { readFile } from "node:fs/promises";
import {
  analyzeFixtureAnomalies,
  importUniversalTrace,
  summarizeSafetyReport,
} from "../../../packages/core/dist/index.js";

let rawStdin = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) rawStdin += chunk;
rawStdin = rawStdin.trim();
if (!rawStdin) process.exit(0);

try {
  const payload = JSON.parse(rawStdin);
  const transcriptPath = payload?.transcript_path;
  if (typeof transcriptPath !== "string" || !transcriptPath.endsWith(".jsonl")) {
    process.exit(0);
  }
  const text = await readFile(transcriptPath, "utf8");
  const imported = importUniversalTrace(text, "GM-900001", "claude-code");
  const analysis = analyzeFixtureAnomalies(imported.fixture);
  const safeSafety = summarizeSafetyReport(analysis.safety);
  console.error(
    `[GlitchMuseum] status=${analysis.status} events=${analysis.eventCount} anomalies=${analysis.counts.anomalies} safety=${safeSafety.counts.total}`,
  );
} catch {
  // Never leak raw transcript contents into stderr
  console.error("[GlitchMuseum] Skipped incomplete or unsupported transcript.");
}
