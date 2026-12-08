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
import { Buffer } from "node:buffer";
import { analyzeExport } from "../analyze-export.mjs";

async function onStop() {
  const chunks = [];
  let length = 0;
  for await (const chunk of process.stdin) {
    length += chunk.length;
    if (length > 32 * 1024) return;
    chunks.push(chunk);
  }
  if (!length) return;
  const { transcript_path: path } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (typeof path !== "string" || !path.endsWith(".jsonl")) return;
  const result = analyzeExport(path, "claude-code", process.env.GLITCHMUSEUM_TRANSCRIPT_DIR || process.cwd());
  console.error(`[GlitchMuseum] status=${result.status} events=${result.eventCount} anomalies=${result.counts.anomalies} safety=${result.safety.counts.total}`);
}

try {
  await onStop();
} catch {
  console.error("[GlitchMuseum] Skipped incomplete or unsupported transcript.");
}
