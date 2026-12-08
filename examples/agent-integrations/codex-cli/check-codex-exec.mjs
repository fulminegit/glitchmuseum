#!/usr/bin/env node
/**
 * Local opt-in helper for checking an OpenAI Codex `codex exec --json` JSONL file
 * against GlitchMuseum Sentinel anomaly detection without modifying Codex config.
 *
 * Usage:
 *   codex exec --json "..." > codex-run.jsonl
 *   node examples/agent-integrations/codex-cli/check-codex-exec.mjs ./codex-run.jsonl
 */
import { checkExport } from "../analyze-export.mjs";

checkExport("codex-exec");
