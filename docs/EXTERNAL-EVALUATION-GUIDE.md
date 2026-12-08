# Independent External Evaluation Guide

GlitchMuseum's built-in 116-case corpus (`glitchmuseum benchmark --corpus`) is **author-constructed** and intended strictly for internal regression tracking—never as third-party proof of real-world recall. This guide explains how OpenAI Codex, researchers, and engineering teams can evaluate GlitchMuseum on **their own unseen traces** without touching GlitchMuseum's development fixtures.

## 1. Prepare Your Own Unseen Trace Directory

Place your own JSON/JSONL traces (Claude Code, Codex CLI, Gemini CLI, MCP JSON-RPC, OTLP, LangGraph, EvalView, AgentClash, or Generic JSONL) in a fresh local directory outside GlitchMuseum's `exhibits/` folder, e.g. `./my-eval-traces/`, alongside a pre-declared ground-truth CSV/JSON mapping each filename to `faulty`, `clean`, or `ambiguous` **before** running GlitchMuseum.

## 2. Run Offline Evaluation Without Tuning

```sh
# Initialize workspace-scoped Sentinel on your unseen directory
npx glitchmuseum sentinel init --dir my-eval-traces

# Scan every trace offline (zero network calls)
npx glitchmuseum sentinel scan --json > sentinel-results.json

# Export privacy-safe aggregate report
npx glitchmuseum sentinel report --markdown
```

Or evaluate programmatically in TypeScript against your own labels:

```ts
import {
  analyzeFixtureAnomalies,
  importUniversalTrace,
} from "glitchmuseum-core";

// Import each unseen trace (drops raw prose/args via structural allowlist)
const { fixture } = importUniversalTrace(rawTraceText, "GM-990001", "auto");
const analysis = analyzeFixtureAnomalies(fixture);
// analysis.status: "anomalies-detected" | "clean" | "inconclusive"
// analysis.diagnosticGuidance: actionable missing-evidence advisories
```

## 3. Recommended Metric Definitions (No Inflated Coverage)

Compute and report **all** of the following separately:
- **Precision:** `TP / (TP + FP)`
- **Strict Recall:** `TP / (TP + FN + abstentionsOnFaulty)` (do not drop abstentions on faulty traces from the denominator)
- **Specificity:** `TN / (TN + FP + abstentionsOnClean)`
- **Non-Ambiguous Coverage:** `(TP + TN + FP + FN) / (faulty + clean)`
- **Total Coverage:** `(TP + TN + FP + FN) / totalCases`
- **Total Abstention Rate:** `totalAbstentions / totalCases`
- **Ambiguous Abstention Rate:** `abstentionsOnAmbiguous / totalAmbiguous`
- **95% Wilson Confidence Intervals** alongside sample size `n`.

## 4. Cleanup After Local Evaluation

```sh
# Removes sentinel.store.json AND any .corrupt.* / .tmp.* files cleanly
npx glitchmuseum sentinel purge --confirm
```
