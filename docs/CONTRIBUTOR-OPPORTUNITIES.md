# Authentic Contributor Opportunities & Ecosystem Integration Ideas

This document lists scoped, genuinely useful future engineering tasks and realistic ecosystem integrations for GlitchMuseum. Items are kept locally for maintainer review before any public issue is opened.

## Part 1: 20 Authentic Future Contributor Tasks

| # | Task | Priority | Difficulty | Skills | Est. Time | Acceptance Criteria |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | SARIF 2.1.0 report exporter for GitHub Code Scanning | High | Medium | TypeScript, SARIF | 4–6h | Export allowlisted findings from `runAssertions` & `analyzeActionSafety` to valid SARIF 2.1.0 with zero raw payload leaks + schema test. |
| 2 | OpenTelemetry GenAI semantic conventions v1.30+ span attributes mapping | High | Medium | TypeScript, OTel | 3–5h | Support updated GenAI tool/agent attributes in `otlp.ts` with fixture tests and zero regressions. |
| 3 | Documented real-world incident exhibit (`sourceType: "documented-incident"`) | High | Easy | JSON, Research | 2–4h | Pair a verified public agent failure postmortem with HTTPS references, paired fixtures, passing `validate:exhibits`. |
| 4 | CrewAI trace importer adapter | High | Medium | TypeScript, Python | 4–6h | Verified fixture + `TraceAdapter` implementation + Compatibility Matrix row + canary leak test. |
| 5 | AutoGen / AG2 trace importer adapter | High | Medium | TypeScript, Python | 4–6h | Verified fixture + `TraceAdapter` + unit tests preserving anonymous correlation. |
| 6 | PydanticAI OTel trace fixture & verification example | Medium | Easy | Python, OTel | 2–3h | Runnable local example importing a PydanticAI OTel JSON export and checking a contract. |
| 7 | GitLab CI & CircleCI workflow templates in Toolkit | Medium | Easy | CI/CD, YAML | 2–3h | Add validated GitLab CI and CircleCI YAML examples alongside GitHub Actions. |
| 8 | Watch-mode debounce & batch summary tuning in CLI Sentinel | Medium | Medium | Node.js, fs.watch | 3–4h | Coalesce burst file writes within configurable debounce window; add deterministic unit test. |
| 9 | Sentinel Markdown diff between two scan snapshots | Medium | Medium | TypeScript | 3–4h | Compare two `.glitchmuseum/sentinel.store.json` reports to highlight newly introduced anomaly categories. |
| 10 | Custom `SafetyPolicy` file loading (`--policy safety.json`) in CLI | High | Easy | TypeScript, Zod | 2–3h | Validate user-supplied `SafetyPolicy` JSON with Zod in `glitchmuseum safety` and `sentinel`. |
| 11 | VS Code Problems panel integration for Sentinel anomalies | High | Medium | TypeScript, VS Code API | 4–6h | Map `glitchmuseum.analyzeTrace` findings directly to VS Code diagnostics with severity levels. |
| 12 | VS Code status bar indicator for last contract verdict | Low | Easy | TypeScript, VS Code API | 2–3h | Display concise pass/fail count in VS Code status bar without workspace telemetry. |
| 13 | Python SDK async wrapper (`AsyncGlitchMuseum`) | Medium | Medium | Python, asyncio | 3–4h | Add `asyncio.create_subprocess_exec` variant with identical timeout/4 MiB guardrails and unittest coverage. |
| 14 | Pytest plugin (`pytest-glitchmuseum`) starter package | High | Hard | Python, pytest | 6–10h | Expose `@pytest.mark.glitchmuseum` fixture helper calling the shared evaluator for Python agent repos. |
| 15 | Vitest / Jest custom matcher (`toPassGlitchSpec`) | High | Medium | TypeScript, Vitest | 3–5h | Publishable helper matcher wrapping `runAssertions` with readable assertion diff output. |
| 16 | Studio: import & inspect Sentinel session snapshot JSON | Medium | Easy | React, TypeScript | 3–4h | Allow loading a CLI `.glitchmuseum/sentinel.store.json` directly in `#/sentinel` with strict validation. |
| 17 | Agent Diff 2.0: side-by-side JSON key diff highlighter | Medium | Medium | React, CSS | 4–5h | Highlight exact changed JSON keys inside `EventDetail` with WCAG-compliant dark/light contrast. |
| 18 | Replay keyboard shortcut legend (`Space`, `←`, `→`, `Home`, `End`) | Low | Easy | React, A11y | 2h | Add accessible shortcut help disclosure without altering PR #33 scroll behavior. |
| 19 | Large trace stress benchmark (256 events × 100 runs) | Medium | Easy | Node.js, Vitest | 2–3h | Add reproducible performance benchmark script tracking memory and median latency under max GlitchSpec bounds. |
| 20 | Localized contributor quickstart & exhibit review checklist | Low | Easy | Documentation | 2h | Expand reviewer checklist for provenance, consent, and PII redaction verification. |

## Part 2: Open-Source Projects That Could Concretely Benefit from GlitchMuseum

*(Research-only shortlist for future community strategy. No automated outreach performed.)*

1. **FastMCP / MCP Server Repositories**: MCP servers frequently suffer from silent tool errors, malformed schemas, and retry storms. GlitchMuseum's `mcp-transcript` importer + MCP Chaos Lab 2.0 + `glitchmuseum verify` CI gate give MCP server authors deterministic offline regression tests with zero LLM API spend.
2. **LangGraph & LangChain Agent Templates**: Multi-node agent templates need CI checks that verify tool-call ordering and error handling without paying for live model calls on every PR. GlitchMuseum's `langgraph-events` + `langchain-v2` importers and Python SDK fit directly into existing pytest suites.
3. **EvalView Users**: Teams using EvalView for golden snapshot testing can pipe `evalview-trace` exports into GlitchMuseum's Failure-to-Test Engine 2.0 and Action Safety Analyzer to convert brittle snapshot diffs into explicit portable GlitchSpec invariants and post-hoc safety checks.
4. **AgentClash Users**: Teams benchmarking live agents in AgentClash sandboxes can import `agentclash-run` traces into GlitchMuseum to publish SHA-256 fingerprinted regression contracts that run offline in seconds on every developer laptop and PR.
5. **OpenTelemetry GenAI Instrumentation Projects**: Projects emitting OTLP GenAI spans can use `importOtlpTools` + `glitchmuseum verify` as a zero-dependency CI contract gate over recorded tool spans.
