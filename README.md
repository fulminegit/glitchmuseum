<img src="apps/web/public/mark.svg" width="56" alt="GlitchMuseum mark" />

# GlitchMuseum

GlitchMuseum is an open-source, local-first AI agent reliability platform that turns observed agent failures into SHA-256 content-hashed regression contracts. Replay evidence in the browser, monitor local trace directories opt-in with **Sentinel**, synthesize portable **FAIL → PASS** contracts with **Failure-to-Test Engine 3.1**, run post-hoc **Action Safety** checks, and guard merges offline with **GlitchGuard**—with zero paid LLM APIs.

![GlitchMuseum homepage showing a local regression verdict](docs/assets/home-desktop.png)

## Quick start

[Open the live museum](https://glitchmuseum.eu/) · [Try the Failure-to-Fix Lab](https://glitchmuseum.eu/#/lab) · [Integration kit](docs/INTEGRATION-KIT.md) · [Download v0.3.0](https://github.com/fulminegit/glitchmuseum/releases/tag/v0.3.0)

Install the CLI in an empty directory with Node.js 24 or 26.

```sh
npm init -y
npm install --save-dev --save-exact glitchmuseum@0.3.0
npx --no-install glitchmuseum verify GM-001 --fixture corrected
npx --no-install glitchmuseum verify GM-001 --fixture failing
```

The first run passes all three rules. The second reports missing test evidence and exits 1. See the [integration kit](docs/INTEGRATION-KIT.md) to check evidence emitted by your own project.

For the TypeScript API and JSON schemas, install the pinned npm packages.

```sh
npm install --save-exact glitchmuseum-core@0.3.0 glitchmuseum-spec@0.3.0
```

### Run the website locally

Use Node.js 24 LTS or 26 LTS, npm, and Git. From a checkout:

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. Try **The Phantom Test** in the Failure-to-Fix Lab. The same rules return FAIL for the unsupported claim and PASS for the corrected record. Both outcomes are calculated in the browser. Use **Download test bundle** to take the exact contract to your terminal or CI.

![The Failure-to-Fix Lab showing a passing report with three assertions](docs/assets/lab.png)

## What's new in v0.4.0-rc.4 (Local Release Candidate)

- **GlitchMuseum Sentinel 2.1 & Unified Regression Workspace:** Opt-in, workspace-scoped local trace watcher (`glitchmuseum sentinel init|scan|start|status|clusters|diff|report|purge`) with full ancestor-segment `lstat` symlink/junction rejection, `dev`/`ino` handle checks, PID-alive/nonce-verified lockfile protection, complete `purge` (primary store + `.corrupt.*` + `.tmp.*`), actionable `diagnosticGuidance`, opt-in `CustomTraceValidator` hooks, and an end-to-end offline browser Regression Workspace (`#/sentinel`) supporting inline Agent Diff + GlitchGuard verification without re-uploading. See [docs/SENTINEL.md](docs/SENTINEL.md).
- **Failure-to-Test Engine 3.1, Portable `EvidenceManifest` & Mutation Diagnostics:** Deterministically synthesizes GlitchSpec 1.0.0 bundles (`glitchmuseum synthesize`) with rigorous provenance (`evidenceOrigin`, `integrityStatus`, `authenticityStatus`, `validationScope` — never promoting self-declared flags to independent verification), privacy-safe portable `EvidenceManifest`, and controlled equivalence + fault-injection mutation testing (`analyzeContractQuality`).
- **GlitchGuard Trusted Two-Ref CI:** Pre-merge baseline regression gate (`glitchmuseum guard init|add|check|verify-baseline|history`) with SHA-256 content-hash checks (distinguished from digital signatures), duplicate/corrupted config exit-2 rejection, PR baseline weakening detection, and a Trusted Two-Ref CI workflow ([examples/guard-ci/](examples/guard-ci/)) with `permissions: contents: read`. See [docs/GLITCHGUARD.md](docs/GLITCHGUARD.md).
- **Action Safety Analyzer:** Post-hoc deterministic risk detector (`glitchmuseum safety`) explicitly scoped to `post-hoc-detection`, invalidating stale pre-edit or skipped tests before sensitive actions and detecting static obfuscation patterns (`obfuscated-command-signal`) without decoding or executing payloads. See [docs/SANDBOX-SECURITY.md](docs/SANDBOX-SECURITY.md) and [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md).
- **Universal Trace Importer 2.0 (13 formats) & `ExternalRunManifest`:** Supports `mcp-transcript`, `langgraph-events`, `evalview-trace` (`verified-documented`), `agentclash-run` (`verified-documented`), `generic-jsonl`, auto-detection, in-process `registerTraceAdapter`, and post-hoc `ExternalRunManifest` capture metadata. See [docs/COMPATIBILITY-MATRIX.md](docs/COMPATIBILITY-MATRIX.md) and [docs/COMPETITIVE-PROOF-LAB.md](docs/COMPETITIVE-PROOF-LAB.md).
- **Versioned 116-Case Corpus v1.1.0 & External Evaluation Guide:** Run `glitchmuseum demo`, `glitchmuseum init --ci`, `glitchmuseum doctor`, `glitchmuseum chaos`, and `glitchmuseum benchmark --corpus` (7 frozen splits with separate non-ambiguous coverage, total coverage, abstention rate, and 95% Wilson CIs—explicitly author-constructed, not third-party validation). See [docs/EXTERNAL-EVALUATION-GUIDE.md](docs/EXTERNAL-EVALUATION-GUIDE.md).
- **Museum 3.0 & GlitchPacks 2.0:** 15 paired exhibits (`GM-001`–`GM-015`, including documented-incident reconstructions `GM-009` and `GM-013`–`GM-015` from `modelcontextprotocol/servers#5039`, `openai/codex#66216`, and `google-gemini/gemini-cli#30415`) and 6 portable content-addressed packs. See [docs/GLITCHPACKS.md](docs/GLITCHPACKS.md) and [docs/MIGRATE-0.4.md](docs/MIGRATE-0.4.md).

## Run and export cases

```sh
npm run build
npm run cli -- list
npm run cli -- show GM-001
npm run cli -- verify GM-001 --fixture failing
npm run cli -- verify GM-001 --fixture corrected --json
npm run cli -- pack verify completion-integrity --fixture corrected
npm run --silent cli -- export GM-001 > GM-001.json
npm run cli -- validate ./GM-001.json
```

The failing command is expected to exit 1. Success exits 0. Invalid input or an operational error exits 2. CLI input files must be inside the current directory. The packs page and exhibit pages can also download the JSON directly.

## Verify your own recorded evidence

The demo fixtures illustrate the contract. For a regression check in your project, instrument your producer to emit one observed fixture per run and pass it to the core API.

```ts
import { reportJson, runAssertions } from "glitchmuseum-core";

const report = runAssertions(bundle, observedFixture);
process.stdout.write(reportJson(report));
process.exitCode = report.status === "pass" ? 0 : 1;
```

Follow the [first regression tutorial](docs/FIRST-REGRESSION.md) for a complete consumer and a deliberate CI failure. The [CI example](examples/ci-integration/) exercises evidence generated in the consumer.

## GlitchSpec and Glitch Packs

[GlitchSpec 1.0.0](docs/GLITCHSPEC.md) specifies JSON exhibits, events, assertion operators, fixtures, and packs. The [schema workspace](packages/spec/) ships JSON Schema documents. A stable accession ID identifies the case, while a SHA-256 fingerprint identifies the exact paired bundle version.

Glitch Packs group reusable contracts and fixtures for Completion Integrity, Tool Reliability, Instruction Integrity, and Code Consistency. Each exported pack contains the data needed to run it offline. Programmatic consumers can load a pack or verify it through the core package.

## Project map

- `packages/core` validates GlitchSpec, hashes canonical data, and evaluates assertions.
- `packages/cli` runs the core with local files, bundled data, and CI-friendly exit codes.
- `apps/web` is a static React site using the shared evaluator.
- `exhibits/` and `packs/` are versioned source data.
- `packages/spec` ships generated schemas for other tools.

[Architecture](docs/ARCHITECTURE.md) · [Development and deployment](docs/DEVELOPMENT.md) · [Testing](docs/TESTING.md) · [Landscape](docs/LANDSCAPE.md) · [Roadmap](docs/ROADMAP.md) · [Impact](docs/IMPACT.md)

## Contributing

Start with the [contribution guide](CONTRIBUTING.md) or the [step-by-step exhibit guide](docs/ADD-AN-EXHIBIT.md). Review the [code of conduct](CODE_OF_CONDUCT.md) and [security policy](SECURITY.md) before sharing traces.

Browse [unassigned good first issues](https://github.com/fulminegit/glitchmuseum/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22+no%3Aassignee) for a scoped first contribution or [help wanted issues](https://github.com/fulminegit/glitchmuseum/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22+no%3Aassignee) for examples and compatibility work. Check the issue for existing pull requests and ask if the scope is unclear.

## Scope and licenses

The first eight exhibits (`GM-001`–`GM-008`) and `GM-010`–`GM-012` are synthetic. `GM-009` documents a public CI incident, and `GM-013`–`GM-015` are deterministic fixture reconstructions modeled on publicly merged upstream bug-fix pull requests (`modelcontextprotocol/servers#5039`, `openai/codex#66216`, `google-gemini/gemini-cli#30415`) with no raw private session logs. Verdicts apply to supplied evidence, and a passing corrected fixture demonstrates satisfaction of the declared assertions. The evaluator has no model inference, shell execution, or OS agent sandbox. It needs no account or API key. Trace authors must remove sensitive data and verify permission before publication. See [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md) for mitigated and residual risks.

Software and schemas use the [Apache License 2.0](LICENSE). Original exhibits, fixtures, and documentation use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [NOTICE](NOTICE) for scope and third-party notices.

## Author and run your own regression

Open Studio to [import and review a local trace](docs/TRACE-TO-TEST.md)
and edit its contract. [Evaluate it in GitHub Actions](docs/GITHUB-ACTION.md)
or adapt the [FastMCP example](examples/mcp/).

## Integrations

| Integration                    | Install or browse                                                                                                                                                                                                                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Node CLI and TypeScript        | [CLI](https://www.npmjs.com/package/glitchmuseum/v/0.3.0), [Core](https://www.npmjs.com/package/glitchmuseum-core/v/0.3.0), and [Spec](https://www.npmjs.com/package/glitchmuseum-spec/v/0.3.0) on npm                                                                                                                               |
| GitHub Actions                 | [GlitchMuseum regression check](https://github.com/marketplace/actions/glitchmuseum-regression-check)                                                                                                                                                                                                                                |
| Python                         | [GlitchMuseum on PyPI](https://pypi.org/project/glitchmuseum/0.3.0/). Run `python -m pip install glitchmuseum==0.3.0` and install the Node CLI above.                                                                                                                                                                                |
| MCP                            | [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.fulminegit%2Fglitchmuseum/versions/0.3.0) and [npm](https://www.npmjs.com/package/glitchmuseum-mcp/v/0.3.0). Run `npx --yes glitchmuseum-mcp@0.3.0` for local stdio.                                                                                  |
| VS Code and compatible editors | [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=glitchmuseum.glitchmuseum-vscode), [Open VSX](https://open-vsx.org/extension/glitchmuseum/glitchmuseum-vscode/0.3.0), and [direct VSIX download](https://github.com/fulminegit/glitchmuseum/releases/download/v0.3.0/glitchmuseum-vscode-0.3.0.vsix) |

Explore [Studio projects and Agent Diff](docs/NEXT-GENERATION.md), install
the [local MCP server](packages/mcp-server/), or use the shared evaluator
from the [Python SDK](sdk/python/) or the [VS Code extension](packages/vscode/).
See the [migration guide](docs/MIGRATE-0.3.md) when upgrading from v0.2.0.
