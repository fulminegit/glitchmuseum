# Changelog

## v0.4.0-rc.2 (Unreleased)

- **Sentinel 2.0 Hardening:** Replaced `stat`+`readFile` with race-resistant `open(..., O_NOFOLLOW)` + `fstat` bounded reads, added SHA-256 `contentHash` cursor detection (catching same-size/same-mtime edits), deferred truncated partial JSONL writes cleanly, added atomic store writes, added recurring anomaly clustering (`sentinel clusters`), cross-session diffs (`sentinel diff`), and false-positive category suppression (`ignoreCategories`, `minSeverity`).
- **GlitchGuard Pre-Merge Baseline Gate:** Added `glitchmuseum guard init|add|check|history` and `evaluateGuardBaseline` with SHA-256 baseline tamper checks, `newly-regressed`/`fixed`/`persistent-fail` transition tracking, allowlisted CI reports, MCP `guard_check` tool, and Python SDK `guard_check()`.
- **Failure-to-Test Engine 3.0:** Explicitly separated Level 1 (`structural-only`), Level 2 (`synthetic-twin-only`), and Level 3 (`independent-observed`) verification tiers with optional cross-run `independentValidationFixtures` generalization testing and parameterizable rule controls.
- **Safety Analyzer Bugfix:** Fixed `unverified-sensitive-action` to require an earlier *passing* verification receipt rather than comparing against the last verification event regardless of pass/fail status.
- **Independent Held-Out Benchmark (26 cases) & Scalability Suite:** Added `runIndependentBenchmark` (`glitchmuseum benchmark --independent` and Benchmark Lab UI) measuring Precision, Recall, F1, FP, FN, Abstention Rate, and 5/49/241-event scalability including 2 honest adversarial zero-LLM limit cases.
- **Documented Interop & Coding Agent Integration Kits:** Updated `agentclash-run` and `evalview-trace` adapters to match documented JSONL/snapshot export schemas, added `glitchmuseum doctor`, `ExternalRunAdapter` contract, opt-in Claude Code / Codex / Gemini CLI local integration scripts, GlitchPacks 2.0 (`agent-safety`, `mcp-reliability`), Threat Model (`docs/THREAT-MODEL.md`), and interactive Homepage Failure → GlitchGuard pipeline walkthrough.

## v0.4.0-rc.1 (Unreleased)

- **GlitchMuseum Sentinel**: Added opt-in, workspace-scoped local session watcher (`glitchmuseum sentinel init|scan|start|status|pause|resume|stop|report|purge`), SHA-256 deduplication, deterministic anomaly engine (10+ reliability categories with `deterministic`/`suspect`/`inference`/`verified-error` classifications), allowlisted privacy-safe reporting, and an offline browser Sentinel dashboard (`#/sentinel`).
- **Failure-to-Test Engine 2.0**: Added deterministic single-trace and paired-trace regression contract synthesis (`glitchmuseum synthesize`, `synthesizeRegressionContract`) that builds SHA-256 fingerprinted GlitchSpec 1.0.0 bundles with verified `FAIL → PASS` proofs and CI workflow YAML.
- **Action Safety Analyzer**: Added post-hoc deterministic safety detection (`glitchmuseum safety`, `analyzeActionSafety`) covering workspace escapes, credential exposure, destructive commands, unexpected external network transfers, unauthorized publish/deploy, excessive permissions, unverified sensitive actions, prompt-injection signals, and file-boundary policy violations.
- **Universal Trace Importer 2.0 & Adapter Registry**: Added in-process `TraceAdapter` registry (`registerTraceAdapter`, `listTraceAdapters`), auto-detection, provenance metadata, and new adapters (`mcp-transcript`, `langgraph-events`, `evalview-trace`, `agentclash-run`, `generic-jsonl`) plus a published Compatibility Matrix.
- **Agent Diff 2.0**: Added direction classification (`improved`/`regressed`/`mixed`/`unchanged`), tool-call and error deltas, assertion transition counts, and strictly evidenced latency/token/cost metrics with explicit `N/A` and labeled cost schedules.
- **MCP Chaos Lab 2.0**: Expanded from 12 to 20 synthetic MCP fault scenarios and added seeded deterministic suite evaluation (`glitchmuseum chaos`, `runChaosSuite`) with clean control cases and confusion-matrix metrics (TP/FP/TN/FN/F1).
- **Deterministic Agent Runner**: Added free, zero-API simulated profile runner (`glitchmuseum run-suite`, `runDeterministicSuite`) with explicit `in-process-simulated` sandbox boundary documentation.
- **Onboarding & Museum 2.0**: Added `glitchmuseum demo` and `glitchmuseum init --ci` for sub-5-minute onboarding, plus three clearly labeled synthetic exhibits (`GM-010`, `GM-011`, `GM-012`), expanded MCP/Python/VS Code support, Dark & Light UI themes, and privacy-hardened numbered Markdown Lab reports.

Existing GlitchSpec 1.0.0 contracts, exhibit IDs (`GM-001`–`GM-009`), and v0.3.0 CLI/API/MCP/Python consumers remain compatible. See [docs/MIGRATE-0.4.md](docs/MIGRATE-0.4.md).

## v0.3.0

- Added local trace import, evidence review, portable Studio projects, and paired comparisons against one GlitchSpec contract.
- Expanded the Museum with searchable evidence, static exhibit pages, fixture registry, and a reproducible benchmark.
- Added deterministic MCP fault fixtures and a read-only stdio server. The VS Code extension and Python SDK use the same evaluator as the CLI.
- Added anonymous JSON summaries, JUnit output for CI, and local session history.
- Added keyboard search, mobile navigation improvements, and root domain compatibility for legacy exhibit links.

Existing GlitchSpec 1.0.0 contracts and evidence work with the same CLI commands. See the [migration guide](docs/MIGRATE-0.3.md) and [release notes](docs/RELEASE-v0.3.0.md).

## v0.2.0

- Added the local Builder, Codex and Claude Code trace imports, the reusable GitHub Action, and evidence producers for TypeScript, Python, and FastMCP.

[Full v0.2.0 notes](docs/RELEASE-v0.2.0.md)

## v0.1.0

- Released the Museum, GlitchSpec, portable fixtures and packs, and the offline regression CLI.

[Full v0.1.0 notes](docs/RELEASE-v0.1.0.md)
