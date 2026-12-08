# Top 3 Maintainer-Ready Ecosystem Integration Proposals

> **Status:** Prepared locally for future founder/maintainer review. **No external PRs, issues, or outreach messages have been sent.** Local prototypes in `examples/` are maintainer verifications, not claims of external adoption. EvalView and AgentClash adapters carry `verified-documented` status (tested against publicly documented JSON/JSONL schemas, not live external CLI binaries in this workspace).

---

For the candidate examples, install the locally packed CLI and core together in the consumer project. Initialize and review a matching contract with `glitchmuseum guard add ./reviewed-bundle.json` before running a gate. Source-specific examples use synthetic data.

## Proposal 1 — FastMCP & MCP Server Repositories (Primary Recommended Target)

- **Target audience:** Maintainers of TypeScript/Python MCP servers (e.g., `modelcontextprotocol/servers`, FastMCP server templates).
- **Concrete problem:** Unit tests mock tool handlers directly, so wire-level JSON-RPC regressions — unhandled `isError: true` responses, dropped request IDs, path-resolution failures (see documented incident `GM-013`), or infinite retry loops (`GM-012`) — slip into production agents undetected.
- **Why GlitchMuseum fits natively:** Zero LLM API keys, zero cloud signup, and built-in `mcp-transcript` importer (`verified-complete` against JSON-RPC 2.0) + `mcp-reliability` Glitch Pack v1.1.0.
- **Concrete GitHub Actions snippet:**
```yaml
- name: Verify MCP transcript regressions offline
  run: |
    npx --no-install glitchmuseum import-universal ./tests/fixtures/mcp-session.jsonl GM-900100 --format mcp-transcript > observed.json
    npx --no-install glitchmuseum guard check ./observed.json --no-record --json
```
- **Reproducible local verification command:**
  `node packages/cli/dist/index.js pack verify mcp-reliability --fixture failing` (exit 1) and `--fixture corrected` (exit 0), plus [examples/mcp/](../examples/mcp/).
- **Likely maintainer objections & honest answers:**
  - *"Another CI dependency to maintain?"* — Runs via pinned `npx glitchmuseum@<version>` or devDependency with the shared core evaluator and Apache-2.0 license.
  - *"Does it replace live MCP client tests?"* — No; it provides fast, zero-cost deterministic regression gates on recorded transcripts alongside live integration tests.
- **Estimated maintenance cost:** Low (commit 1 JSON-RPC fixture per fixed bug + pin contract in `.glitchmuseum/guard.json`).

---

## Proposal 2 — EvalView Golden-Snapshot Companion Gate

- **Target audience:** Teams using EvalView for Python agent trajectory snapshots who want portable, behavioral CI invariants that survive benign LLM prose changes.
- **Concrete problem:** Snapshot diffs flag benign wording drift while missing structural regressions (e.g., a failed step masked by positive final text or an unverified destructive command).
- **Why GlitchMuseum fits:** `evalview-trace` (`verified-documented` against the ExecutionTrace.steps subset of EvalView's schema) strips prompts/prose and emits normalized GlitchSpec fixtures into Failure-to-Test Engine 3.1, Action Safety Analyzer, and GlitchGuard via the Python SDK.
- **Concrete Python snippet:**
```python
from glitchmuseum import GlitchMuseum
gm = GlitchMuseum("./node_modules/glitchmuseum/dist/index.js")
from pathlib import Path
imported = gm.import_universal(Path("strict-single-execution-trace.json").read_text(encoding="utf-8"), "GM-900200", fmt="evalview-trace")
anomalies = gm.analyze_anomalies(imported["fixture"])
safety = gm.analyze_safety(imported["fixture"])
```
- **Reproducible local verification command:**
  `node examples/interop-adapter/verify.mjs` (imports documented EvalView snapshot, synthesizes contract, proves FAIL -> PASS).
- **Likely maintainer objections & honest answers:**
  - *"Requires Node alongside Python?"* — Yes; the Python SDK delegates to the canonical Node CLI bridge to guarantee one shared evaluator. That prerequisite is stated upfront.
  - *"Tested against live EvalView CLI?"* — Currently `verified-documented` against EvalView's public schema; live CLI round-trip verification is the natural first step for a joint PR.
- **Estimated maintenance cost:** Low-to-medium (keep `evalview-trace` aligned if EvalView bumps snapshot schema fields).

---

## Proposal 3 — AgentClash Offline Pre-Sandbox Regression Filter

- **Target audience:** AgentClash challenge authors and CI pipelines evaluating coding agents inside cloud microVMs.
- **Concrete problem:** Spinning up cloud sandboxes and calling paid LLMs on every PR push is slow and expensive; teams want an instant offline check for known failure modes before triggering full sandbox runs.
- **Why GlitchMuseum fits:** `agentclash-run` (`verified-documented` against the 2026-03-15 run envelope, including `tool.call.started`, `tool.call.completed` and `tool.call.failed`) converts a recorded failing challenge run into a SHA-256 content-hashed GlitchSpec contract runnable offline.
- **Concrete CLI snippet:**
```sh
npx --no-install glitchmuseum import-universal ./agentclash-run.jsonl GM-900300 --format agentclash-run > observed.json
npx --no-install glitchmuseum synthesize ./observed.json --out ./contracts/GM-900300.json --json
```
- **Reproducible local verification command:**
  `node examples/interop-adapter/verify.mjs` + `npm test -- packages/core/tests/rc2-hardening.test.ts`.
- **Likely maintainer objections & honest answers:**
  - *"We already score runs inside AgentClash."* — GlitchMuseum is strictly complementary: it converts past failing runs into portable offline unit-speed regression specs for local dev and pre-sandbox PR checks.
  - *"Does GlitchMuseum run live agents in microVMs?"* — No; GlitchMuseum's built-in runner is strictly simulated, and `ExternalRunAdapter` performs post-hoc ingestion of externally captured traces only.
- **Estimated maintenance cost:** Low (track upstream AgentClash JSONL event field changes).
