# Ecosystem Integration Proposals (Maintainer Review Drafts)

> **Status:** Prepared locally for future maintainer evaluation. **No PRs, issues, or outreach messages have been sent.** Local examples in `examples/` are maintainer verifications, not claims of external adoption.

## 1. FastMCP / MCP Server Repositories
- **Concrete problem:** MCP server changes frequently regress error flags (`isError`), malformed JSON outputs, or retry loops without breaking unit tests that mock the transport layer.
- **Technical fit:** GlitchMuseum's `mcp-transcript` importer + `mcp-reliability` Glitch Pack + `glitchmuseum guard check` run offline in Node CI with zero LLM keys.
- **Alternative currently used:** Manual integration scripts or ad-hoc JSON assertions per server.
- **Adoption hurdle & maintenance:** Teams must record a short JSON-RPC transcript fixture per regression; minimal maintenance once pinned in CI.
- **Runnable local prototype:** [examples/mcp/](../examples/mcp/) + `packs/mcp-reliability.json`.
- **Draft pitch:** Offer a lightweight offline GitHub Actions check that verifies MCP tool error handling and retry bounds directly on recorded JSON-RPC transcripts with zero API spend.

## 2. EvalView Users & Templates
- **Concrete problem:** Golden snapshot diffs catch drift, but teams still need explicit portable invariants (e.g., "never claim completion after a failed tool call") and post-hoc safety checks that survive benign output wording changes.
- **Technical fit:** `evalview-trace` adapter imports EvalView's documented JSON snapshot schema (`steps`, `tool_calls`, `success`, `cost`, `latency_ms`) directly into Failure-to-Test Engine 3.0 and Action Safety Analyzer.
- **Alternative currently used:** Manual snapshot updates (`evalview snapshot`) or custom Python evaluators.
- **Adoption hurdle:** Extra CLI step in CI; mitigated by Python SDK (`GlitchMuseum.import_universal` + `guard_check`).
- **Runnable local prototype:** [examples/interop-adapter/verify.mjs](../examples/interop-adapter/verify.mjs).

## 3. AgentClash Users & Challenge Packs
- **Concrete problem:** Re-running full Firecracker/E2B microVM sandboxes on every minor PR is slow and incurs LLM API costs.
- **Technical fit:** Export an AgentClash JSONL run (`tool_call.start`/`end`, `validator.assertion`, `session.end`), synthesize a SHA-256 fingerprinted GlitchSpec contract, and run it offline in milliseconds on developer laptops and fast PR checks before triggering full cloud evals.
- **Runnable local prototype:** [examples/interop-adapter/verify.mjs](../examples/interop-adapter/verify.mjs) + `agentclash-run` adapter.

## 4. LangGraph / LangChain Agent Templates
- **Concrete problem:** Multi-node tool loops can silently swallow tool errors or enter infinite retry cycles in CI unless live models are called.
- **Technical fit:** `langgraph-events` + `langchain-v2` importers + Python SDK bridge let Python teams test recorded V2 stream events deterministically inside `unittest`/`pytest` with zero LLM judge costs.
- **Adoption hurdle:** Requires Node 24/26 available alongside Python for the canonical shared evaluator bridge.

## 5. OpenTelemetry GenAI Instrumentation Projects
- **Concrete problem:** Teams emit OTLP/HTTP GenAI tool spans for observability (Arize Phoenix, Langfuse, Jaeger), but lack a portable contract verifier that fails CI when recorded spans show unhandled tool errors.
- **Technical fit:** `importOtlpTools` + `glitchmuseum guard check` turns OTLP JSON exports into deterministic CI gates while preserving round-trip reconstructed OTLP export (`exportOtlpTools`).
