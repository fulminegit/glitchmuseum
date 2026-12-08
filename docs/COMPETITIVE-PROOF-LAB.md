# Competitive Proof Lab — Objective Comparison Across Real Engineering Scenarios

> **Methodology & Honesty Boundary:**
> - **GlitchMuseum measurements** below were executed locally on Windows 11 (Node 26.13.1, zero external API calls, €0 cost) and are directly reproducible from this repository.
> - **Other tools (AgentClash, EvalView, Agentest, Promptfoo)** are compared strictly via their **publicly documented architectures and CLI workflows** (documentary comparison, not live cloud benchmarks executed in this workspace).
> - No arbitrary aggregate score is assigned. When a tool is built for a different primary job (for example, live multi-agent sandboxed arena runs or prompt/LLM output evaluation), that scope is stated plainly rather than penalized.

---

## Scenario 1: Turn a Failed Agent Session into a Portable Deterministic Regression Test

| Dimension | GlitchMuseum (`v0.4.0-rc.4`) — **Measured** | EvalView — **Documented** | AgentClash — **Documented** | Promptfoo — **Documented** | Agentest — **Documented** |
| --- | --- | --- | --- | --- | --- |
| **Primary design fit** | Purpose-built for `Failure Trace → GlitchSpec Contract → FAIL/PASS Proof` | Golden snapshot & trajectory diffing for Python agents | Live sandboxed multi-agent challenge arena (E2B / Firecracker) | Declarative LLM prompt/red-team/eval matrix | Agent trajectory testing & assertions |
| **Prerequisites** | Node 24/26 (offline); zero API keys | Python + agent runtime/LLM for live capture; snapshot diff offline | Cloud/sandbox infrastructure + LLM provider API keys | Node + LLM provider API keys (or custom JS/Python provider) | Agent runtime / test harness setup |
| **Steps required** | 1. `glitchmuseum import-universal trace.jsonl GM-900001`<br>2. `glitchmuseum synthesize observed.json --out contract.json`<br>3. Review `contractQuality` & `evidenceManifest` | 1. Record baseline with `evalview snapshot`<br>2. Compare subsequent runs with `evalview check` | Not primarily designed to synthesize offline portable JSON contracts from a single local trace | Author YAML assertions (`promptfooconfig.yaml`) manually against outputs/tool calls | Author test assertions against recorded or replayed agent trajectories |
| **Measured / expected speed** | **< 25 ms** per trace import + synthesis + mutation check (measured locally) | Seconds–minutes for live agent replay; fast for snapshot comparison | Minutes (sandbox boot + live LLM execution) | Seconds–minutes depending on model/judge calls | Depends on mock vs. live model mode |
| **Marginal API cost per check** | **€0** (100% deterministic offline) | €0 for local diffs; LLM cost for live replays / LLM judges | Paid LLM + cloud sandbox compute | Paid LLM / judge costs unless custom deterministic assertions only | €0 offline deterministic; paid if live LLM |
| **Reproducibility & portability** | Single SHA-256 content-hashed JSON bundle (`GlitchSpec 1.0.0`) runnable identically in Browser, CLI, MCP, Python, VS Code | Golden snapshots tied to EvalView schema | Re-running non-deterministic LLMs has natural variance | Deterministic for code assertions; variable for LLM-as-judge | Good for deterministic mocks |
| **Known limitations** | Cannot verify arbitrary business logic without domain assertions or custom validators | Snapshot diffs can be brittle to benign prose drift unless tuned | High cost & latency for fast per-PR laptop/CI checks | Focused on prompt/LLM eval rather than standardized multi-tool trace contracts | Smaller cross-surface ecosystem (no static browser lab/MCP/VS Code shared core) |

---

## Scenario 2: Integrate a Zero-API Regression Gate into Pull Request CI

| Dimension | GlitchMuseum (`GlitchGuard`) — **Measured** | EvalView — **Documented** | AgentClash — **Documented** | Promptfoo — **Documented** |
| --- | --- | --- | --- | --- |
| **CI setup** | Trusted Two-Ref workflow ([examples/guard-ci/glitchmuseum-guard.yml](../examples/guard-ci/glitchmuseum-guard.yml)): pins base-branch `.glitchmuseum/guard.json`, blocks silent PR baseline weakening (`guard verify-baseline`), checks trace (`guard check --no-record --json`) | GitHub Actions running `evalview check` against snapshots | Cloud/API-triggered benchmark runs for release gates | `promptfoo eval` in GitHub Actions with provider secrets |
| **Secrets required in PR CI** | **None** (`permissions: contents: read`) — safe for forked/external PRs | Requires API keys if re-executing live agents; none if checking pre-recorded traces | Requires sandbox + LLM API secrets (unsafe for untrusted fork PRs) | Requires LLM API keys for live evals |
| **Measured consumer onboarding** | Four local tarballs installed into an isolated consumer. Reproduce package checks with `scripts/check-packed.mjs`. Installation time depends on the network and cache. | Python installation; live test runtime depends on agent | Requires sandbox provisioning + secrets | npm installation; eval time depends on provider |
| **Shareable PR summary privacy** | Allowlisted numbered JSON / JUnit (`0` raw payloads, filenames, or authored IDs — canary-tested) | Configurable output | Dashboard / JSONL logs | Configurable HTML/JSON output |
| **Limitations** | Post-hoc check on recorded traces; requires your test job to emit fresh observed traces rather than static committed mocks | Requires Python runtime and snapshot maintenance | Overkill for millisecond pre-merge smoke gates | Not designed as a baseline contract tamper-detection gate |

---

## Scenario 3: Analyze a Sensitive Agent Trace Locally Without External Egress

| Dimension | GlitchMuseum (`Sentinel` + `Action Safety`) — **Measured** | Cloud Observability / Cloud Eval Platforms — **Documented** |
| --- | --- | --- |
| **Network egress during analysis** | **Zero** (static web enforces `connect-src 'none'` CSP; CLI/MCP/Python run strictly offline) | Requires uploading spans/prompts/traces to hosted backend (or self-hosting DB + server stack) |
| **Setup footprint** | Single npm devDependency (`glitchmuseum`) or zero-install static web page | Self-hosting requires Docker/Postgres/ClickHouse/collector infrastructure |
| **Privacy controls** | Opt-in workspace-scoped `cwd` containment, structural allowlist dropping raw prompts/args during import, complete `sentinel purge --confirm` (including `.corrupt.*` & `.tmp.*`) | Depends on PII redaction pipelines configured before ingest |
| **What GlitchMuseum does NOT replace** | **Does not replace** live production APM dashboards, distributed tracing databases, or OS/microVM agent sandboxes | Full live fleet observability, latency dashboards, online prompt experiments |

---

## How GlitchMuseum Complements Existing Tools (Not Either/Or)

- **With EvalView:** Use EvalView for Python snapshot recording and live agent evals; pipe EvalView JSON snapshots into GlitchMuseum (`evalview-trace`) to enforce portable behavioral invariants and Action Safety checks that survive wording changes.
- **With AgentClash:** Use AgentClash for full cloud microVM arena runs before major releases; export failing AgentClash JSONL runs (`agentclash-run`) into GlitchMuseum contracts so developers catch regressions locally in milliseconds on every commit.
- **With Promptfoo:** Use Promptfoo for prompt matrices and LLM red-teaming; use GlitchMuseum (`GlitchSpec` + `GlitchGuard`) to verify tool-call sequencing, file boundaries, and completion integrity deterministically in zero-secret PR CI.

## Reproduce GlitchMuseum's Measured Results Locally

```sh
npm run build
node packages/cli/dist/index.js demo --json
node packages/cli/dist/index.js benchmark --corpus
node examples/interop-adapter/verify.mjs
```
