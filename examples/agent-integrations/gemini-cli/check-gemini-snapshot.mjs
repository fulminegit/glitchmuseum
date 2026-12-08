#!/usr/bin/env node
/**
 * Local opt-in helper for checking an exported Gemini CLI session snapshot
 * against GlitchMuseum Sentinel anomaly detection without modifying Gemini config.
 *
 * Usage:
 *   node examples/agent-integrations/gemini-cli/check-gemini-snapshot.mjs ./gemini-session.json
 */
import { checkExport } from "../analyze-export.mjs";

checkExport("gemini-cli");
