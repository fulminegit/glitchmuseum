<img src="apps/web/public/mark.svg" width="52" alt="GlitchMuseum mark" />

# GlitchMuseum

[![Stable release](https://img.shields.io/github/v/release/fulminegit/glitchmuseum)](https://github.com/fulminegit/glitchmuseum/releases/tag/v0.4.0)

**Turn AI agent failures into reproducible regression tests.**

GlitchMuseum is an open-source, local-first AI agent reliability platform built around one shared strict TypeScript evaluator (`glitchmuseum-core`) running identically in the browser, CLI, MCP server, Python SDK, VS Code, and CI—offline and with zero paid LLM APIs.

```text
Observed Agent Failure ─▶ Allowlisted Evidence ─▶ Sentinel Analysis & Action Safety
                                                            │
CI Gate (exit 0/1/2) ◀─ GlitchGuard (FAIL → PASS) ◀─ Failure-to-Test 3.1 (GlitchSpec 1.0.0)
```

[Open the live museum (v0.4.0)](https://glitchmuseum.eu/) · [Try the Failure-to-Fix Lab](https://glitchmuseum.eu/#/lab) · [GlitchSpec 1.0.0](docs/GLITCHSPEC.md) · [Integration kit](docs/INTEGRATION-KIT.md) · [Threat model](docs/THREAT-MODEL.md)

![GlitchMuseum homepage showing the live Failure-to-Fix evaluator](docs/assets/home-desktop.png)

---

## Why GlitchMuseum

- **Deterministic, not prompt-graded:** Assertions evaluate recorded tool calls, state transitions, and ordering using typed JSON operators (`GlitchSpec 1.0.0`) without calling external models or executing untrusted trace payloads.
- **Honest provenance & trust boundaries:** SHA-256 content hashes identify exact bundle versions and detect tampering relative to a pinned baseline; they are explicitly distinguished from cryptographic publisher signatures (`authenticityStatus: unverified-self-declared` until signed).
- **Local-first by design:** The static web app runs strictly in browser memory (`connect-src 'none'`). Trace importers apply structural allowlists before retaining events.
- **Provider-independent & €0 to run:** Works with traces from Claude Code, OpenAI Codex, Gemini CLI, MCP transcripts, OTLP, LangGraph, EvalView, AgentClash, and generic JSONL.

---

## Quick start

### Option 1 — Published stable release (`v0.4.0` on npm, PyPI, MCP Registry, VS Code)

Install the pinned CLI in an empty directory with Node.js 24 or 26:

```sh
npm init -y
npm install --save-dev --save-exact glitchmuseum@0.4.0
npx --no-install glitchmuseum verify GM-001 --fixture corrected
npx --no-install glitchmuseum verify GM-001 --fixture failing
```

The first command passes all three checks and exits `0`. The second catches the missing `test_finished` evidence and exits `1`. Invalid JSON, schema violations, or operational errors exit `2`.

```sh
# TypeScript Core & JSON Schema (v0.4.0)
npm install --save-exact glitchmuseum-core@0.4.0 glitchmuseum-spec@0.4.0
```

### Option 2 — Run from a source checkout

To build and run the verified v0.4.0 source locally, check out the release tag and run:

```sh
npm ci
npm run build
npm run cli -- demo
npm run cli -- doctor
npm run cli -- sentinel scan --dir examples/traces --json
npm run cli -- benchmark --corpus
```

To explore the interactive website locally (Homepage Live Pipeline, Sentinel Regression Workspace, Agent Diff 2.0, Benchmark Lab, Developer Portal):

```sh
npm run dev
```

![The Failure-to-Fix Lab showing verified assertions](docs/assets/lab.png)

---

## What's new in v0.4.0

- **GlitchMuseum Sentinel 2.1 & Unified Regression Workspace (`#/sentinel`):** Opt-in, workspace-scoped local trace watcher (`sentinel init|scan|start|status|clusters|diff|report|purge`) with ancestor-segment `lstat` symlink/junction rejection, `dev`/`ino` handle verification, PID-alive/nonce-checked lockfiles, complete `purge`, `diagnosticGuidance`, and an end-to-end offline browser Regression Workspace with one-click in-memory handoff to Agent Diff. See [docs/SENTINEL.md](docs/SENTINEL.md).
- **Failure-to-Test Engine 3.1 & Mutation Diagnostics:** Synthesizes GlitchSpec 1.0.0 regression contracts (`synthesize`) with explicit provenance (`verificationTier`, `evidenceOrigin`, `integrityStatus`, `authenticityStatus`), privacy-safe `EvidenceManifest`, and equivalence + fault-injection mutation testing (`analyzeContractQuality`).
- **GlitchGuard Trusted Two-Ref CI:** Pre-merge baseline regression gate (`guard init|add|check|verify-baseline|history`) with SHA-256 content-hash checks, exit-2 rejection on duplicate/corrupted config, PR baseline weakening checks, and least-privilege `permissions: contents: read` CI templates ([examples/guard-ci/](examples/guard-ci/)). See [docs/GLITCHGUARD.md](docs/GLITCHGUARD.md).
- **Post-Hoc Action Safety Analyzer:** Deterministic risk analysis (`safety`) explicitly scoped to `post-hoc-detection` (not a runtime sandbox). Invalidates stale pre-edit or skipped tests before sensitive actions and flags static obfuscation signals without decoding or executing payloads. See [docs/SANDBOX-SECURITY.md](docs/SANDBOX-SECURITY.md) and [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md).
- **Universal Trace Importer 2.0 (13 formats):** Supports Claude Code, Codex, Gemini CLI, MCP transcripts, OTLP, LangGraph events, EvalView (`verified-documented`), AgentClash (`verified-documented`), and generic JSONL with strict allowlists and in-process `registerTraceAdapter`. See [docs/COMPATIBILITY-MATRIX.md](docs/COMPATIBILITY-MATRIX.md).
- **Versioned 116-Case Internal Corpus v1.1.0 (`#/lab/benchmark`):** Author-constructed evaluation across 7 frozen splits with Wilson 95% CIs, separate total vs. non-ambiguous coverage, abstention rate, and explicit documentation of adversarial recall (60%) and all 6 false-negative limits—explicitly labeled internal, not third-party validation. See [docs/EXTERNAL-EVALUATION-GUIDE.md](docs/EXTERNAL-EVALUATION-GUIDE.md).
- **Museum 3.0 & GlitchPacks 2.0:** 15 paired exhibits (`GM-001`–`GM-015`, including `GM-009` and deterministic reconstructions `GM-013`–`GM-015` modeled on publicly merged PRs `modelcontextprotocol/servers#5039`, `openai/codex#66216`, `google-gemini/gemini-cli#30415`) and 6 portable content-addressed packs. See [docs/GLITCHPACKS.md](docs/GLITCHPACKS.md) and [docs/MIGRATE-0.4.md](docs/MIGRATE-0.4.md).

---

## Verify your own recorded evidence

Instrument your agent runner to emit one observed fixture per run and evaluate it offline:

```ts
import { reportJson, runAssertions } from "glitchmuseum-core";

const report = runAssertions(bundle, observedFixture);
process.stdout.write(reportJson(report));
process.exitCode = report.status === "pass" ? 0 : 1;
```

CLI commands from a local checkout:

```sh
npm run cli -- list
npm run cli -- show GM-001
npm run cli -- verify GM-001 --fixture failing
npm run cli -- verify GM-001 --fixture corrected --json
npm run cli -- pack verify completion-integrity --fixture corrected
npm run --silent cli -- export GM-001 > GM-001.json
npm run cli -- validate ./GM-001.json
```

Follow the [first regression tutorial](docs/FIRST-REGRESSION.md) or inspect the [CI example](examples/ci-integration/).

---

## Integrations

See the [stable release and SHA-256 checksums](https://github.com/fulminegit/glitchmuseum/releases/tag/v0.4.0). The separate eight-case synthetic evaluation detected one of four labeled faults and abstained on seven cases. The [release notes](docs/RELEASE-v0.4.0.md#evaluation) explain the scope and limits.

| Integration | Published stable (`v0.4.0`) | Source and examples |
| --- | --- | --- |
| **Node CLI & TypeScript** | [CLI](https://www.npmjs.com/package/glitchmuseum/v/0.4.0), [Core](https://www.npmjs.com/package/glitchmuseum-core/v/0.4.0), [Spec](https://www.npmjs.com/package/glitchmuseum-spec/v/0.4.0) | `packages/cli`, `packages/core`, `packages/spec` |
| **GitHub Actions** | [Pinned GlitchMuseum Action v0.4.0](https://github.com/fulminegit/glitchmuseum/tree/7daacf70950141b12e25e7612f6b5fd1da0fb006) | `examples/guard-ci/` (Trusted Two-Ref CI) |
| **Python SDK** | [PyPI `glitchmuseum==0.4.0`](https://pypi.org/project/glitchmuseum/0.4.0/) (requires Node CLI) | `sdk/python/` (13 bridge operations) |
| **MCP Server** | [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.fulminegit%2Fglitchmuseum/versions/0.4.0) / `npx --yes glitchmuseum-mcp@0.4.0` | `packages/mcp-server/` |
| **VS Code / Open VSX** | [VS Marketplace](https://marketplace.visualstudio.com/items?itemName=glitchmuseum.glitchmuseum-vscode), [Open VSX](https://open-vsx.org/extension/glitchmuseum/glitchmuseum-vscode/0.4.0), [VSIX](https://github.com/fulminegit/glitchmuseum/releases/download/v0.4.0/glitchmuseum-vscode-0.4.0.vsix) | `packages/vscode/` |

---

## Project map

- `packages/core` — strict TypeScript evaluator, canonical SHA-256 hashing, Sentinel, Failure-to-Test 3.1, Action Safety, GlitchGuard, 13 trace adapters, internal evaluation corpus.
- `packages/cli` — local file CLI with path-boundary guards and CI exit codes `0` / `1` / `2`.
- `apps/web` — zero-network static React site sharing `glitchmuseum-core`.
- `exhibits/` & `packs/` — 15 versioned exhibit pairs (`GM-001`–`GM-015`) and 6 Glitch Packs.
- `packages/spec` — generated JSON Schema documents for `GlitchSpec 1.0.0`.
- `packages/mcp-server`, `packages/vscode`, `sdk/python` — editor, agent, and Python integrations.

[Architecture](docs/ARCHITECTURE.md) · [Development](docs/DEVELOPMENT.md) · [Testing](docs/TESTING.md) · [Landscape](docs/LANDSCAPE.md) · [Roadmap](docs/ROADMAP.md) · [Migration (0.3 → 0.4)](docs/MIGRATE-0.4.md)

---

## Scope, safety, and licenses

- Exhibits `GM-001`–`GM-008` and `GM-010`–`GM-012` are synthetic. `GM-009` documents a public CI incident, and `GM-013`–`GM-015` are deterministic fixture reconstructions modeled on publicly merged upstream bug-fix PRs (`modelcontextprotocol/servers#5039`, `openai/codex#66216`, `google-gemini/gemini-cli#30415`) with no raw private session logs.
- GlitchMuseum never runs model inference, never executes untrusted trace payloads, and is not an OS runtime sandbox. Trace authors must remove sensitive data and verify permission before sharing traces. See [SECURITY.md](SECURITY.md) and [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md).
- Software and schemas use the [Apache License 2.0](LICENSE). Original exhibits, fixtures, and documentation use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [NOTICE](NOTICE) for third-party notices.

## Contributing

Start with [CONTRIBUTING.md](CONTRIBUTING.md) or [docs/ADD-AN-EXHIBIT.md](docs/ADD-AN-EXHIBIT.md), review [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and browse [unassigned good first issues](https://github.com/fulminegit/glitchmuseum/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22+no%3Aassignee) or [help wanted issues](https://github.com/fulminegit/glitchmuseum/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22+no%3Aassignee).
