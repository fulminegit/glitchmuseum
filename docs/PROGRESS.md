# Progress

## 0.1.0 MVP · 2026-12-02

| Area        | Completed work                                                                                          | Main files                                                            |
| ----------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Foundation  | Initialized Git on `main`, researched the landscape, and fixed the LTS baseline                         | `AGENTS.md`, `docs/LANDSCAPE.md`, `package.json`, `package-lock.json` |
| Core        | Strict GlitchSpec parsing, canonical SHA-256, 10 operators, and repeatable JSON reports                 | `packages/core/`, `packages/spec/`, `scripts/schema.mjs`              |
| Catalog     | Eight synthetic pairs checked against the exact intended failing conditions, and four reusable packs    | `exhibits/`, `packs/`, `scripts/validate.mjs`                         |
| Museum      | Responsive homepage, filterable collection, direct routes, interactive replay, local lab, and downloads | `apps/web/`, `docs/assets/`                                           |
| Integration | CLI and API, verified package tarballs, independent consumer, and external CI workflow example          | `packages/cli/`, `examples/`                                          |
| Open source | Contribution and maintainer guides, licensure, publication preparation, and Pages workflow              | `README.md`, `LICENSE`, `NOTICE`, `.github/`, `docs/`                 |

Decisions include Node 24 as the supported baseline with Node 26 also supported, hash routing and relative assets for Pages, Apache-2.0 for software and schema files, and CC BY 4.0 for original exhibits and documentation. Fingerprints cover both paired fixtures and all present exhibit content except the fingerprint itself. The web build self-hosts fonts and bundles the same validator and evaluator as the CLI.

## Executed checks

- On Windows and Node 26.13.1, `npm run check` passed lint, strict type checking, 23 Vitest tests, the production build, validation of eight paired exhibits and four packs, and eight Playwright tests in Chrome. The browser checks covered desktop and emulated mobile, including touch and keyboard replay, hash links under a Pages-style subpath, downloads, and same-origin assets.
- In a clean temporary Windows copy on Node 24.23.0, installed the lockfile and passed the full quality gate. The development smoke test uncovered a missing npm argument separator. After correcting the port forwarding, the clean quick start loaded the homepage in Chrome, opened the lab, and produced the expected failing report.
- `npm pack -w glitchmuseum-core -w glitchmuseum-spec -w glitchmuseum` generated all three archives. An independent temporary install used the resulting tarballs and resolved the schema export. The consumer example produced exit codes 0 and 1 for the healthy and regressed evidence. The packaged CLI verified a pack and returned exit code 1 for the expected failing exhibit.
- `npm audit --json` reported zero known dependency vulnerabilities. The public file scan found zero matching credential patterns. Catalog validation also scanned exhibit data for possible credentials and email addresses. Sanitization still requires source review.
- Reviewed actual browser captures of the desktop and mobile homepage and the lab. Shortened the autonomous artwork animation and retained reduced-motion support.

## Status at the end of local development

Hosted CI, Pages, publication and downstream adoption were pending at this milestone.

## Public launch preparation · 2026-12-02

- Reran the baseline, reviewed the repository and repeated the browser and distribution checks. The audit fixed a production font policy error, keyboard and heading issues, and direct API validation of non-JSON array properties.
- Added a direct Lab bundle download, matching browser and API reports, a standalone schema asset, and a Pages deployment verification job. Added a public tutorial, contributor instructions and draft release notes.
- Latest complete gate: 24 Vitest and 10 Playwright tests passed. Rechecked eight routes at both desktop and mobile widths using axe-core. Inspected and installed all three local tarballs in an independent project. Verified runtime behavior with Node 24.23.0 and 26.13.1.
- Prepared the material for launch and an evidence-based shortlist of possible downstream projects. Public repository, Pages, and registry checks remain pending. [Launch audit](LAUNCH-AUDIT.md)
- Rechecked all 126 staged paths and scanned staged text for credential patterns, personal account identifiers, local user paths, and contact addresses. The only email string was synthetic. The private dossier was ignored and there were no reachable commits before the initial release. All three prepared archives contained their license and notice files.

## Public release · 2026-12-02

- Published [v0.1.0](https://github.com/fulminegit/glitchmuseum/releases/tag/v0.1.0) with the inspected Core, Spec and CLI archives. An independent project installed their public downloads and passed the schema, API and CLI checks on Node 26.13.1.
- The [deployed museum](https://fulminegit.github.io/glitchmuseum/) passed all ten hosted browser tests. The release commit passed CI on Ubuntu, Windows and macOS. A follow-up audit of all eight exhibits and the seven other routes covered desktop and mobile with no findings in the selected axe rules, console and layout checks. [Pages run](https://github.com/fulminegit/glitchmuseum/actions/runs/46895782110) · [CI matrix](https://github.com/fulminegit/glitchmuseum/actions/runs/46894873862)
- Opened [five scoped first contributions](https://github.com/fulminegit/glitchmuseum/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22). The consumer tutorial passed on Node 24.23.0 after installing from the public Core URL and repeating installation from its lockfile.

## Explorer filter correction · 2026-12-02

A follow-up Linux CI run exposed a race when two filter changes occurred before the router rendered the first one. A targeted browser test reproduced the dropped selection. The explorer now composes changes from the current hash URL. The complete local gate passed 24 code tests and 12 desktop/mobile browser tests. The change affects the website and its tests. The v0.1.0 package archives still match their release digests.

The public asset check now waits for the header logo to decode before measuring its intrinsic width. An early measurement on the hosted runner returned zero while the asset was loading. The hosted explorer passed the full external browser suite and repeated rapid-input scenarios. Downloads of all eight published bundles and four packs matched their expected verdicts.

GitHub reported repeated hosted-runner capacity cancellations in the macOS ARM queue before any test steps ran. The release tag already passed on macOS ARM. The main CI matrix now uses the standard macOS 26 Intel runner to retain a macOS check on every push. The Linux and Windows jobs and the Pages deployment passed on the preceding revision.

During a GitHub Actions and Webhooks incident, the push event did not promptly start CI. Maintainers can also dispatch the same matrix on demand. A first cross-repository pull request was opened against issue #4. The project impact log links the proposal.

## v0.2.0 release candidate · 2026-12-03

- Added local Claude Code and Codex JSONL import with a structural allowlist, anonymous correlation, event omission and explicit review. Added the visual paired-timeline builder and editable rule suggestions. Provenance for the ninth exhibit links to the original public CI incident and fix.
- The full local gate passed lint, strict TypeScript, 31 Vitest cases, the production build, validation of nine exhibits and four packs, and 16 browser tests. The action driver passed, detected a regression and rejected missing input in a separate consumer workspace. Its GitHub-hosted run remains pending.
- Installed all three v0.2.0 archives into a clean consumer. Verified both API verdicts, schema imports, the trace import export and the CLI's corrected GM-009 case. The standalone FastMCP example returned a real tool error and verified both local handoff outcomes.
- The release notes and installation guides are prepared. Publication and hosted checks are the next milestone.

## Publication checks

- The initial v0.2.0 branch passed hosted CI on Linux, Windows and macOS, including its composite Action smoke test.
- Added local contract and observed fixture evaluation in the Lab, a minimal Markdown share report and an Action generator gated on a verified release commit. The Integration Kit pairs TypeScript and Python evidence emitters with the same portable contract.

- The local Lab and generator checks passed in desktop and mobile Chromium. PR #7 passed CI on all three platforms and was merged with its original attribution.

- Published [v0.2.0](https://github.com/fulminegit/glitchmuseum/releases/tag/v0.2.0) at 8b2d727. The hosted release matrix passed on Linux, Windows and macOS. Installed the three release assets in a clean consumer and verified the API, schema, CLI and TypeScript/Python evidence outcomes. Published ten additional contributor issues.

- Hosted release CI ran 32 Vitest tests and 20 Chromium tests. A follow-up audit of the published site ran the new Lab and generator tests on desktop and mobile, and checked 34 page/device combinations with no findings in the selected axe rules, console and layout checks. The exact two-archive quick start produced 3/3 PASS checks and the expected 0/3 FAIL result in a fresh directory.

- Checked the public YAML generator pins the v0.2.0 commit, copies valid YAML, and downloads it. The generated workflow passed actionlint. The repository social card is active.

## npm distribution · 2026-12-03

- Published Core, Spec and CLI 0.2.0. Checked the public registry versions and SHA-512 integrity against the inspected GitHub release archives.
- Installed from the public registry in an independent project. The CLI quick start returned 0 for the corrected fixture and 1 for the failing fixture. The package imports, observed evidence outcomes and invalid-input exit code passed on Node 24.23.0 and 26.13.1. A clean lockfile install passed.
- Updated the public README, Toolkit and integration guides with the pinned npm commands. The GitHub release archives remain available.

## Organic discovery · 2026-12-03

- Verified the repository description and all 20 public topics. The unassigned good first issue queue contains #2, #5 and #17. Pinned #17 and marked #10 and #14 as help wanted.
- Added canonical metadata, the homepage sitemap, and contributor links. The sitemap lists the canonical homepage because exhibits use fragment routes on that document.
- Verified the production candidate with lint, type checks, 32 unit tests, 20 Playwright desktop and mobile tests, and validation of 9 paired exhibits and 4 packs.

## Next Generation Foundation · 2026-12-03

- Started from public commit 375ece3 on codex/next-generation-foundation in an isolated checkout. The latest tagged release and the three npm packages are 0.2.0.
- Rebuilt the home around the existing GM-001 Lab, moved the custom-fixture Lab and optional artwork to on-demand chunks, and linked the existing builder through Studio. Browser tests exercise the Studio URL and the original builder route.
- The Lab starts at 694 px on the 390 px viewport, down from 2771 px on the public homepage. On the 1440 px viewport it starts at 312 px, down from 2021 px. The initial JS file shrank from 448918 to 444398 bytes, or from 133871 to 132358 bytes under the same gzip command.
- Checked layout at 375, 390, 768, 1024, 1440 and 1920 px. No horizontal overflow or JavaScript page errors in the homepage sweep. Desktop and mobile screenshots were inspected. Axe reported no violations in the selected WCAG rules on five routes at two viewport sizes.
- Passed lint, TypeScript, production build, 32 unit tests, 20 Playwright desktop/mobile tests, and validation of 9 exhibit pairs and 4 packs. Installed the published CLI with the homepage npm command in an independent project and verified it reports 0.2.0.

## Agent Diff first local slice · 2026-12-03

- Added a strict fixture comparator to Core and a lazy-loaded Studio comparison route. The route supports local file selection, synchronized before/after inspection, next/previous difference, and export of a summary without event payloads.
- Added deterministic checks for exact matches, unmatched event types, object key order, true relative reordering, invalid input and unrelated exhibit IDs. Browser tests exercised the bundled case, locally selected files, safe JSON summary, and an eventExists candidate that fails on the failing fixture and passes on corrected evidence.
- Passed lint, TypeScript, production build, 36 unit tests, 24 desktop/mobile browser tests, and validation of 9 exhibit pairs and 4 packs. Axe found no violations in the selected WCAG rules on six routes across two sizes.

## Next Generation ecosystem · 2026-12-03

- Agent Diff can evaluate a single GlitchSpec contract against two fixtures and report individual assertion transitions. The CLI suggests receipt, count, error and ordering checks from paired evidence. The test suite checks that generated rules fail and pass on the expected sides.
- Studio added local Gemini CLI snapshot and append-only journal import, drag and drop, event filtering and manual review. The OTLP JSON adapter supports GenAI and OpenInference tool spans and drops original identifiers and raw attributes.
- Added a searchable developer portal, catalog registry, in-memory run history with export and clearing, and a synthetic Chaos Lab built on the existing evaluator. The automated checks cover all five fault scenarios and verify their fingerprints and paired outcomes.
- The official MCP SDK client exercised the local stdio server. A Python wheel installed into a clean target directory passed the shared evaluator integration test. The VS Code VSIX installed into an isolated extensions directory. The editor commands still need an extension host run.
- Local production build and validation of 9 exhibit pairs and 4 packs passed. All 28 Chromium desktop and mobile cases and 44 Vitest cases passed. The local benchmark detected regression and correction in all 9 paired cases. These results describe the fixtures and this machine.

## Next Generation workflows and verification · 2026-12-03

- Studio now supports editable local project files, undo and redo, timeline search and OTLP JSON review. Agent Diff filters event types and checks elapsed timing when both fixtures record timestamps. Locally assigned event numbers stay unpaired.
- Validated a versioned registry manifest with nine exhibit bundles and four packs. The production build emits the manifest, nine static case pages with self-canonical links and a sitemap. Benchmark Lab runs the same nine checks as the CLI and reports 9/9 regression and correction pairs.
- Expanded the synthetic Chaos Lab to 12 scenarios and checked their fixture verdicts and fingerprints. Re-ran the separate FastMCP example over real local stdio. Its recorded error was detected and the corrected handoff passed.
- A clean consumer exercised the composite Action driver with exit codes 0, 1 and 2, valid JUnit files for both evaluated outcomes, and a count-only job summary. The npm audit registry reported zero production advisories in the checked lockfile.
- Lint, strict TypeScript, 46 Vitest cases, the production build, catalog validation and 32 Chromium tests on desktop and mobile passed. The local axe sweep found no violations in the selected rules, horizontal overflow or JavaScript exceptions across 20 page/viewport combinations.
- The VS Code extension host registered all four commands. Its validation command produced zero diagnostics for a valid bundle and one for invalid evidence. Package icons and bundled dependency licenses are included in the VSIX build. Full dialog-based verification and import tests remain open.

## Next Generation release candidate · 2026-12-03

- Aligned the Core, Spec, CLI and MCP package versions and dependency pins to 0.3.0-rc.1. Generated the standalone registry schema and included it in the Spec package.
- Ran a clean lockfile install, lint, strict TypeScript, 46 Vitest cases, the production build, catalog validation and 32 desktop/mobile Chromium cases on Windows with Node 26.
- Inspected all four local npm archives and installed them together into an empty consumer directory. Verified the Core verdicts, a Spec subpath import, CLI registry and verification commands, and MCP requests from the official client over stdio. The candidate archives are local.

## Next Generation candidate 0.3.0-rc.2 · 2026-12-04

- Added editable count rules, event inspection, OTLP reconstruction and ACP v1 import. Generated local recordings with OpenAI Agents SDK 0.26.2 and LangGraph 1.2.25 with LangChain Core 1.6.6. The importers retain anonymous tool evidence without copying inputs, outputs, or model text.
- The standalone AutoEvals 0.6.0 pilot returns output score 1 for both runs. The shared evaluator passes the recorded receipt and fails the missing receipt. This is a maintainer-run example.
- Passed lint, TypeScript, 50 Vitest cases, the production build, validation of nine exhibit pairs and four packs, and 36 Chromium cases on desktop and mobile. The axe sweep covered 20 page and viewport combinations without violations in the selected rules, horizontal overflow, or page exceptions.
- Inspected and installed candidate archives for Core, Spec, CLI and MCP in a clean Node 26 consumer. Verified both regression outcomes, the registry import, OpenAI span import, OTLP reconstruction and the MCP stdio request. The catalog benchmark also detects 9/9 pairs on Node 24.23.0.
- Rebuilt and installed the final local VSIX and wheel. The Python SDK conformance test passed after installation. Validated the unpublished MCP Registry metadata against the official JSON schema and checked that it matches the npm package name, namespace and candidate version.

## Final release staging

- Opened draft PR #21 and started the hosted compatibility matrix. The first run passed Linux and Windows. The Intel macOS job exceeded Vitest's default per-test timeout while one CLI test launched seven Node processes. Split the checks into two tests and kept the individual subprocess limits.
- A root build is tested separately from the historical GitHub Pages subpath. Desktop and mobile Chromium followed the legacy exhibit URL, retained its query and fragment, and found the new sitemap and static exhibit page. Page metadata follows the configured HTTPS site URL. Production retains the existing host until the migration is verified.

- Added a keyboard-searchable exhibit and page index, compact mobile navigation, a revised application palette, and a readable benchmark table. Split catalog routes and search into on-demand chunks. The initial gzip JS bundle fell from 138.59 kB in RC2 to 133.60 kB in the production preview.
- The Lab now exports a count-only JSON summary alongside the detailed local report. Browser tests verify that it contains only fixed fields and numbered assertion outcomes.
- The visual sweep covered 16 routes at six widths. Axe checked 32 desktop/mobile combinations using selected WCAG rules. Six focused desktop/mobile tests verified search navigation, schema download and real reports.

- The Python 0.3.0 distribution now includes both license files and a manually dispatched Trusted Publisher workflow with isolated upload permissions. A locally built wheel and its source archive passed inspection. The installed wheel passed the shared-evaluator test on Python 3.12. The hosted matrix covers the supported floor and two newer Python versions.
- Staged stable npm workspace versions and kept the production domain on its current configuration during DNS preparation. The draft's layout and routing check passed on Linux, Windows, and macOS before version staging.

- The stable staging commit passed [all six hosted jobs](https://github.com/fulminegit/glitchmuseum/actions/runs/47228115453), including Linux, Windows, macOS, and Python 3.10, 3.12 and 3.14. A fresh consumer installed the four inspected npm archives and verified Core, Spec, CLI and MCP stdio on Node 24 and 26. The CLI returned 0 for corrected evidence and 1 for the regression. The production dependency audit reported zero known vulnerabilities at the time of the check.

- Published Core, Spec, CLI and MCP 0.3.0 to npm in dependency order. The four registry archive integrity values match the inspected archives. A new consumer verified all four packages on Node 24 and 26 after installing from the public registry and repeating the lockfile install. The desktop and mobile production preview passed 38 browser checks. The two root-only cases ran separately in the hosted Linux job.

- Installed the VSIX in an isolated VS Code profile. The editor's file dialogs selected a contract and two fixtures, then opened reports with 3/3 and 0/3 checks passed. The import dialog validated the exhibit ID and produced an editable observed fixture from OTLP JSON. Checked invalid data, cancellation, and built-in exhibit selection through the editor.

- Google and Cloudflare resolved the new GitHub Pages DNS records. GitHub accepted the verified custom domain and approved its certificate for both hostnames. A live request verified HTTPS for [glitchmuseum.eu](https://glitchmuseum.eu/), the redirect from www, and the historical GitHub Pages URL.

- A Linux runner stalled during the browser and OS dependencies installation. Both workflows now use the Chrome distribution installed on GitHub's Ubuntu runners and run the existing Playwright suite with a bounded job duration.

## Default branch protection

- Enabled the [Protect main ruleset](https://github.com/fulminegit/glitchmuseum/rules/28709007) on the public repository. GitHub reports that `main` is protected. The ruleset blocks branch deletion and force pushes, requires a pull request and checks the current base against all six GitHub Actions CI jobs. Required approvals are set to zero for the single-maintainer workflow.
- Verified that the v0.3.0 tag points to the release commit and contains a single root Action definition. The composite Action uses the pinned v0.3.0 CLI and the published release matrix verified its execution.

## Timeline keyboard reordering

- Reviewed PR #19 with both original commits. The accessible names start with the visible button text and include the event position. Resolved the Builder conflict while retaining timeline filtering and evidence inspection from main. The browser test covers reordering in both directions, focus at the boundaries, and a keyboard move while the timeline is filtered.

## Required evidence example

- Documented missing, null, and false values for `requiredFields`. Added three regression cases. The original contribution passed 27 Vitest tests and TypeScript checks before the branch was updated.

## MCP Registry publishing

- Validated the v0.3.0 manifest with the official publisher. The public npm archive matches the manifest and passes its SHA-512 integrity check. Reinstalled the npm server in a separate consumer and verified stdio on Node 24 and 26.
- Added a manually dispatched publisher limited to protected `main`. It validates the requested npm version against the manifest and uses GitHub OIDC for the registry namespace.
- The [official publisher run](https://github.com/fulminegit/glitchmuseum/actions/runs/47427910065) registered v0.3.0. The [public Registry endpoint](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.fulminegit%2Fglitchmuseum/versions/0.3.0) returned HTTP 200 and confirmed the active npm distribution over stdio.

## PyPI distribution

- Published [GlitchMuseum v0.3.0](https://pypi.org/project/glitchmuseum/0.3.0/) from the release tag using [Trusted Publishing](https://github.com/fulminegit/glitchmuseum/actions/runs/47429500912). PyPI lists the wheel and source distribution with Apache-2.0 metadata. Installed both directly from PyPI in separate Python 3.12 environments. The wheel validated a contract and reproduced both expected verdicts against the npm CLI.

## Open VSX distribution

- Inspected the released v0.3.0 VSIX and matched its SHA-256 digest. The archive contains the GlitchMuseum icon, description, README and license files. Prepared a manual workflow restricted to protected `main` to publish that exact archive.

- The [Open VSX publishing run](https://github.com/fulminegit/glitchmuseum/actions/runs/47432322652) created the namespace and published [GlitchMuseum v0.3.0](https://open-vsx.org/extension/glitchmuseum/glitchmuseum-vscode). The public API and download returned HTTP 200 after publication. The registry VSIX SHA-256 matched the GitHub release archive, and a clean VS Code profile installed and listed `glitchmuseum.glitchmuseum-vscode@0.3.0`. The temporary GitHub environment secret was removed. Open VSX reports the namespace as unverified.


## Public v0.3.0 distribution links

- Added the verified npm, GitHub Marketplace, PyPI, MCP Registry, and Open VSX channels to the developer toolkit and README. Corrected the toolkit's Core and Spec commands to v0.3.0 and documented the direct VSIX install.
- Ran `npm run check`. The 54 unit tests and 40 applicable desktop/mobile browser tests passed. The two root-only browser cases were skipped in the local project-path run. Checked all 10 URLs on the public sitemap separately. Each returned HTTP 200 with a self-referencing canonical.


## Visual Studio Marketplace distribution

- Microsoft made the [GlitchMuseum v0.3.0 listing](https://marketplace.visualstudio.com/items?itemName=glitchmuseum.glitchmuseum-vscode) public after its verification step. The Marketplace VSIX SHA-256 matches the GitHub release. A clean VS Code profile installed the extension directly from the Marketplace by ID and version and listed `glitchmuseum.glitchmuseum-vscode@0.3.0`.
- Updated the developer toolkit and repository documentation with the working Marketplace listing and kept the Open VSX and offline VSIX installation options.


## v0.4.0-rc.1 local release candidate · 2026-12-07

- Developed on isolated branch `antigravity/v0.4.0` from verified `origin/main` base `3c3fada` while leaving v0.3.0 and open external PRs (#18, #32, #33) intact.
- Added **GlitchMuseum Sentinel** (opt-in workspace-scoped CLI watcher `init|scan|start|status|pause|resume|stop|report|purge`, SHA-256 deduplication, deterministic anomaly engine, privacy-safe allowlisted reports, and offline browser dashboard `#/sentinel`).
- Added **Failure-to-Test Engine 2.0** (`glitchmuseum synthesize`, `synthesizeRegressionContract`) synthesizing fingerprinted GlitchSpec 1.0.0 bundles with verified `FAIL → PASS` proofs and CI YAML from single or paired traces.
- Added **Action Safety Analyzer** (`glitchmuseum safety`, `analyzeActionSafety`) with explicit `post-hoc-detection` capability labeling and synthetic canary zero-leak tests.
- Added **Universal Trace Importer 2.0 & Adapter Registry** (`mcp-transcript`, `langgraph-events`, `evalview-trace`, `agentclash-run`, `generic-jsonl`, auto-detection, provenance metadata, `registerTraceAdapter`) and published [Compatibility Matrix](COMPATIBILITY-MATRIX.md).
- Upgraded **Agent Diff 2.0** (direction verdict, assertion transitions, strictly evidenced latency/token/cost metrics with explicit `N/A`), **MCP Chaos Lab 2.0** (20 seeded scenarios + 20 clean controls with TP/FP/TN/FN/F1 scoring), and added the free **Deterministic Agent Runner** (`glitchmuseum run-suite`, `in-process-simulated` isolation) with [Sandbox Security documentation](SANDBOX-SECURITY.md).
- Added sub-5-minute onboarding (`glitchmuseum demo`, `glitchmuseum init --ci`), Museum 2.0 exhibits (`GM-010`, `GM-011`, `GM-012`), Dark/Light theme switching, privacy-hardened numbered Markdown Lab summaries, and expanded MCP, Python SDK, and VS Code support.
- Verification on Windows (Node 26.13.1, npm 11.20.0, Python 3.12.10): ESLint PASS, strict TypeScript PASS across all workspaces, 71/71 Vitest tests across 12 files PASS, 12 paired exhibits & 4 packs validated, Python SDK bridge tests PASS, 46/46 applicable Playwright desktop/mobile Chrome checks PASS (2 root-only skipped), `npm audit --omit=dev` 0 vulnerabilities, and initial gzip JS reduced to 132.62 kB via `"sideEffects": false` tree-shaking.
- Independent local consumer smoke test installed all four `0.4.0-rc.1` tarballs (`core`, `spec`, `cli`, `mcp`) into an empty temp directory, completed `npm init` + install + `glitchmuseum demo` in 7.72 s with `proofValid: true`, and verified standalone ESM imports. Local candidate only; nothing pushed or published.


## v0.4.0-rc.2 hardening & independent validation candidate · 2026-12-07

- **Hostile self-audit fixes & Sentinel 2.0:** Fixed `unverified-sensitive-action` in `safety.ts` to require an earlier *passing* verification event rather than the latest verification event regardless of pass/fail status. Hardened CLI Sentinel (`packages/cli/src/sentinel.ts`) with race-resistant `open(..., O_NOFOLLOW)` + `fstat` bounded reads, Windows junction/symlink rejection, SHA-256 `contentHash` cursors (catching same-size/same-mtime edits), partial-write JSONL deferral, atomic temp+rename persistence, recurring anomaly clustering (`sentinel clusters`), cross-session diffs (`sentinel diff`), and `ignoreCategories`/`minSeverity` suppression rules.
- **GlitchGuard (`packages/core/src/guard.ts`, `packages/cli/src/guard.ts`):** Added pre-merge baseline regression gate (`glitchmuseum guard init|add|check|history`) with SHA-256 baseline tamper detection, `newly-regressed`/`fixed`/`persistent-fail` transition tracking, allowlisted CI reports, MCP `guard_check` tool, and Python SDK `guard_check()`.
- **Failure-to-Test Engine 3.0 & Independent 26-Case Benchmark:** Explicitly separated Level 1 (`structural-only`), Level 2 (`synthetic-twin-only`), and Level 3 (`independent-observed`) verification tiers with cross-run generalization tests (`independentValidationFixtures`). Added a non-circular 26-case held-out benchmark (`runIndependentBenchmark`, `glitchmuseum benchmark --independent`, and Benchmark Lab UI) including 10 independent failures, 2 adversarial zero-LLM limit cases, 10 hard-negative clean runs, and 4 ambiguous/incomplete traces: measured **Precision 1.000, Recall 0.833, F1 0.909, FP 0, FN 2 (documented adversarial limits), Abstention 15% (4/4 ambiguous)**, and scalability up to 241 events (import 4.69 ms, analysis 16.99 ms, synthesis 138.83 ms).
- **Documented Interop, Coding Agents & GlitchPacks 2.0:** Upgraded `agentclash-run` and `evalview-trace` adapters to match documented JSONL/snapshot export schemas (`verified-documented`), added `glitchmuseum doctor`, `ExternalRunAdapter` contract, opt-in Claude Code / Codex / Gemini CLI local integration recipes (`examples/agent-integrations/`), two new portable packs (`agent-safety`, `mcp-reliability`; total 6 packs), [Threat Model](THREAT-MODEL.md), and interactive Homepage Failure → GlitchGuard pipeline walkthrough.
- **Verification on Windows (Node 26.13.1, npm 11.20.0, Python 3.12.10, Chrome):** `npm audit` 0 vulnerabilities, ESLint PASS, strict TypeScript PASS, **82/82 Vitest tests across 14 files PASS**, **12 paired exhibits & 6 packs validated**, Python SDK bridge tests PASS (10 operations), **46/46 applicable Playwright desktop/mobile Chrome tests PASS** (2 root-only skipped), web `index-*.js` 447.05 kB raw (zero Vite chunk warnings). Clean isolated 4-tarball `0.4.0-rc.2` npm consumer smoke test passed (`INSTALL_MS=5995`, `FIRST_WORKFLOW_MS=7300`, `TOTAL_ONBOARDING_MS=13295`, `doctor=healthy`, `guard=pass`, ESM imports verified). Local candidate only; nothing pushed or published.


## v0.4.0-rc.3 final hardening, real-world validation & production readiness candidate · 2026-12-07

- **P0 Security & Correctness Hardening:**
  - **Action Safety Analyzer (`packages/core/src/safety.ts`):** Enforced fresh explicit passing verification receipts before sensitive actions (invalidating stale pre-edit tests after `file_changed`, rejecting skipped/inconclusive/empty-output `test_finished` events, and noting explicitly that passing tests never equal authorization). Added safe static `obfuscated-command-signal` indicators (`base64 -d | sh`, `powershell -EncodedCommand`, `eval "$(...)"`, hex `printf | bash`) without ever decoding or executing payloads.
  - **Sentinel 2.1 (`packages/cli/src/sentinel.ts`):** Added full ancestor-segment `lstat` walk (`assertNoSymlinkAncestors`) to catch intermediate symlinks/junctions across Windows and POSIX, post-open `fstat` `dev`/`ino` identity checks, exclusive `.glitchmuseum/sentinel.lock` concurrency coordination, temp-file cleanup on error, and corrupted-store `.corrupt.<ts>` backup recovery (`recoveredFromCorruption: true`). Documented exact Windows vs. Linux/macOS residual TOCTOU boundaries in [Threat Model](THREAT-MODEL.md).
  - **GlitchGuard CI Hardening (`packages/core/src/guard.ts`, `packages/cli/src/guard.ts`):** Rejected duplicate contracts, corrupted `guard.json`, and unsupported schema versions with exit code `2`; added `compareGuardBaselines` and `glitchmuseum guard verify-baseline <trusted> <proposed>` plus `--no-record` and minimal-permission CI example `examples/guard-ci/glitchmuseum-guard.yml`; explicitly distinguished SHA-256 content hashes from cryptographic digital signatures across CLI, GlitchGuard, and GlitchPacks docs.
- **P1 Failure-to-Test Engine 3.1 Provenance Alignment:** Added five explicit verification provenance states (`synthesized-twin`, `manual-user-fixture`, `documented-observed-run`, `held-out-validation`, `inconclusive`) consistently across TypeScript, CLI (`--provenance`, `--provenance-ref`), Bridge, MCP (`synthesize_contract`), Python SDK (`corrected_provenance`), and Web UI (`Sentinel.tsx`, `PipelineDemo.tsx`)—never granting Level 3 to unattributed manual fixtures.
- **P2 Versioned 100-Case Evaluation Corpus & Stress Testing:** Added `runVersionedEvalCorpusV1` (`packages/core/src/eval-corpus-v1.ts`, `glitchmuseum benchmark --corpus`, Benchmark Lab UI) with 100 pre-declared cases across 6 frozen splits (explicitly author-constructed, not third-party validation): **Precision 1.000, Strict Recall 0.922, Specificity 1.000, F1 0.959, 0 FP, 4 documented FN adversarial zero-LLM limits (`ADV-05`–`ADV-08`), 10/10 ambiguous abstentions, median 0.27 ms / p95 1.26 ms**. Added 205-session (4,100+ event) Sentinel stress verification enforcing the 200-session retention cap in <1 s.
- **P3 Museum 3.0 Documented Incidents & ExternalRunManifest:** Added three real publicly documented incident reconstructions (`GM-013` `modelcontextprotocol/servers#5039`, `GM-014` `openai/codex#66216`, `GM-015` `google-gemini/gemini-cli#30415`) expanding the catalog to **15 paired exhibits** (`GM-001`–`GM-009` and `packages/spec/*.schema.json` untouched), updated `mcp-reliability` (v1.1.0) and `tool-reliability` (v1.2.0) packs, and refined `ExternalRunAdapter` with `ExternalRunManifest` (`exitCode`, `timedOut`, `incomplete`, `captureFingerprint`, `provenance`).
- **Verification on Windows (Node 26.13.1, npm 11.20.0, Python 3.12.10, Chrome):** `npm audit --omit=dev` 0 advisories, ESLint PASS, strict TypeScript PASS, **98/98 Vitest tests across 16 files PASS**, **15 paired exhibits & 6 packs validated**, Python SDK bridge tests PASS (12 operations), **48/48 Playwright Chrome tests PASS** (46 standard subpath desktop/mobile + **2 local root-domain `domain.spec.ts` desktop/mobile tests** with `VITE_SITE_URL=https://preview.example/` and `GLITCHMUSEUM_TEST_BASE=/`), web initial `index-*.js` **465.70 kB raw / 136.72 kB gzip** (zero Vite chunk warnings), desktop/tablet/mobile Dark & Light screenshots verified. Isolated 4-tarball `0.4.0-rc.3` npm consumer smoke test passed (`INSTALL_MS=5485`, `WORKFLOW_MS=8733`, `TOTAL_ONBOARDING_MS=14218`, `DEMO_PROOF=True`, `DOCTOR_STATUS=healthy`, `CORPUS_CASES=100`, ESM & schema OK). Upstream PRs #18 (merged `664eefc`), #33 (merged `7b2a99d`), draft #32, and community issues #34/#35 preserved cleanly without interference. Local candidate only; nothing pushed or published.


## v0.4.0-rc.4 world-class hardening, complete isolated packaging & longitudinal validation · 2026-12-08

- **Hostile RC.3 Audit Fixes (P0):**
  - **Sentinel Lockfile & Complete Purge (`packages/cli/src/sentinel.ts`):** Added `{ pid, nonce, startedAt }` ownership and `isPidAlive(pid)` checks to `.glitchmuseum/sentinel.lock` so locks held by active live processes are never broken, while dead-PID locks recover cleanly. Fixed `sentinelPurge` to acquire the lock and delete `sentinel.store.json`, ALL `.corrupt.*` recovery backups, and ALL leftover `.tmp.*` files.
  - **Rigorous Provenance & Portable `EvidenceManifest` (`packages/core/src/f2t.ts`):** Added `evidenceOrigin`, `integrityStatus`, `authenticityStatus` (`unverified-self-declared`), `validationScope`, and privacy-safe `EvidenceManifest` (`glitchmuseum-evidence-manifest-v1`, canary-verified against URL/path/secret leaks). Fixed over-promotion so self-declared `--provenance documented-observed-run` never sets `level3IndependentObservedVerified: true`.
  - **GlitchGuard Trusted Two-Ref CI (`examples/guard-ci/`):** Upgraded the CI example and guide to check out `.glitchmuseum/guard.json`, `.glitchmuseum/contracts/`, and pinned CLI strictly from the protected base branch (`permissions: contents: read`) and verify PR traces data-only.
  - **Manifest Drift & VSIX License Fixes:** Synced `packages/mcp-server/server.json` to `0.4.0-rc.4` with an automated manifest consistency test (`rc4-excellence.test.ts`), added `LICENSE` and `NOTICE` to `packages/vscode/` eliminating `vsce` warnings, and exposed `glitchmuseum.__version__` in the Python SDK.
- **Contract Quality, Advanced Analysis & Benchmark Rigor (P2):**
  - Added `analyzeContractQuality` (controlled equivalence transformations + fault-injection fixture mutation testing) across Core, F2T, MCP, Python SDK, and Web UI.
  - Added opt-in in-process `CustomTraceValidator` hooks (zero auto-loading) and structured `diagnosticGuidance` advisories (`opaque-script-execution`, `weak-verification-evidence`, `insufficient-trace-evidence`) in `sentinel.ts`.
  - Upgraded internal evaluation corpus to **v1.1.0 (116 cases / 7 frozen splits, including 16 pre-tuning `rc4-frozen-new` scenarios)**, fixed coverage reporting by separating `nonAmbiguousCoverage` (`100%`), `totalCoverage` (`89.7%`), and `totalAbstentionRate` (`10.3%`), added 95% Wilson CIs and per-category metrics, and measured longitudinal **RC.1 → RC.2 → RC.3 → RC.4** progression on the identical 116-case corpus (F1: `0.7934` → `0.8972` → `0.9464` → `0.9464`, FP: `14` → `0` → `0` → `0`, actionable guidance advisories: `0` → `0` → `0` → `35`).
- **Unified Regression Workspace & Ecosystem Docs (P3–P5):** Integrated inline Agent Diff 2.0 + GlitchGuard verification and `EvidenceManifest` export directly into `#/sentinel` (`Sentinel.tsx`) without re-uploading traces; added [Competitive Proof Lab](COMPETITIVE-PROOF-LAB.md) and [External Evaluation Guide](EXTERNAL-EVALUATION-GUIDE.md).
- **Complete Isolated Packaging & Verification on Windows (Node 26.13.1, npm 11.20.0, Python 3.12.10, VS Code 1.148.0, Chrome):**
  - `npm audit --omit=dev`: `0` advisories; ESLint PASS; strict TypeScript PASS; **106/106 Vitest tests across 18 files PASS**; **15 exhibits & 6 packs validated**; **48/48 Playwright Chrome tests PASS** (46 subpath + 2 local root-domain `domain.spec.ts`); web initial `index-*.js` **465.73 kB raw / 136.73 kB gzip** (0 chunk warnings).
  - **4 npm tarballs (`0.4.0-rc.4`) isolated consumer test:** PASS (`INSTALL_MS=5897`, `WORKFLOW_MS=8120`, `TOTAL_ONBOARDING_MS=14017`, `DEMO_PROOF=True`, `DOCTOR_STATUS=healthy`, `CORPUS_CASES=116`, ESM/schema/`server.json` verified).
  - **Python wheel & sdist (`0.4.0rc4`) isolated venv build & clean consumer test:** PASS (`glitchmuseum-0.4.0rc4-py3-none-any.whl` `8.02 kB`, `glitchmuseum-0.4.0rc4.tar.gz` `8.25 kB`, all 13 bridge ops against installed npm CLI tarball + error handling + clean uninstall verified).
  - **VS Code `.vsix` (`0.4.0`) isolated packaging & clean profile install/uninstall:** PASS via pinned `@vscode/vsce@3.7.1` (`glitchmuseum-vscode-0.4.0.vsix` `163.14 kB`, 0 warnings, 10 files including license/notice/catalog, isolated `code --user-data-dir` install/list/uninstall verified; interactive GUI palette click remains manual pre-release check). Local candidate only; nothing pushed or published.


## v0.4.0-rc.4 Product Experience Candidate (Design, UX & DX transformation) · 2026-12-08

- **Art Direction & Design System ("Precision Archival Instrument"):** Rebuilt `apps/web/src/styles.css` around unified Dark (`#0b0f14` Obsidian Instrument) and Light (`#fafaf7` Archival Paper) semantic tokens with a single disciplined copper-amber accent across both modes, repaired KPI semantic color specificity (`.kpi-card strong.pass`/`.fail`/`.warn`), eliminated hardcoded dark overrides in Light mode, calibrated inner-page display typography (`clamp(1.95rem, 3.5vw, 2.8rem)`), aligned lazy route fallbacks inside `.shell` (`main { min-height: 68vh }`), added `CopyCode` one-click copy micro-interactions, added `Ctrl K` visual hint and Sentinel indexing to `SiteSearch`, and introduced a structured 3-column footer.
- **Homepage & Live Reliability Pipeline (`Home.tsx`, `PipelineDemo.tsx`):** Surfaced the 6-stage regression loop (`Failure → Evidence → Analysis → Contract → Verify → CI Gate`), elevated the live `glitchmuseum-core` 4-stage `Failure → Sentinel → Contract → GlitchGuard` workbench out of its collapsed `<details>` toggle while preserving lazy loading, replaced the repetitive 4-card pillar wall with an asymmetrical editorial architecture list paired with interactive quickstart tabs honestly distinguishing published `v0.3.0` npm commands from local `v0.4.0-rc.4` checkout commands, and featured both synthetic (`GM-001`, `GM-010`) and documented incident reconstruction (`GM-013`) specimens.
- **Unified Sentinel Workspace & Agent Diff Handoff (`Sentinel.tsx`, `Compare.tsx`, `workspaceBridge.ts`):** Added a 4-step workflow progress stepper (`Ingest → Triage → Synthesize & trust → Verify & export CI`), structured the Failure-to-Test 3.1 provenance & mutation metrics into a 6-cell **Trust & Provenance Matrix** preserving every RC.4 scientific boundary (`verificationTier`, `evidenceOrigin`, `unverified-self-declared`, `contractQuality`, equivalence checks, mutants killed), added in-memory one-click **"Open in Agent Diff"** handoff (never persisting private traces to `localStorage`), and added calm `N/A` evidence styling in Agent Diff.
- **Developer Portal, Glitch Packs, Museum, Benchmark Lab & README (`Portal.tsx`, `Resources.tsx`, `Museum.tsx`, `ExhibitCard.tsx`, `Exhibit.tsx`, `Benchmark.tsx`, `README.md`):** Redesigned `#/docs` with a sticky sidebar (reordered cleanly below main content on mobile), categorized guide cards (fixing stale `2.0` label to `3.1`), 7-runtime tabbed quickstart with `CopyCode`, color-coded Trace Importer Compatibility Matrix, and Troubleshooting & Security Boundaries accordion; upgraded `#/packs` with exhibit counts, `CopyCode` verify commands, and `CC BY 4.0 · SHA-256 content-hashed` metadata; added Museum quick source chips and visual distinction for documented incident reconstructions without modifying `Replay.tsx` (0 overlap with PR #33); added accessible zero-dependency 0–100% linear metric bars in Benchmark Lab exposing the 60.0% adversarial split recall and 6 FN limits honestly; refreshed `README.md` and presentation screenshots in `docs/assets/`.
- **Verification on Windows (Node 26.13.1, npm 11.20.0, Python 3.12.10, Chrome):**
  - ESLint PASS; strict TypeScript PASS across all workspaces; `validate:exhibits` PASS (15 exhibits, 6 packs); **106/106 Vitest tests across 18 files PASS**; Python SDK `unittest` PASS.
  - **50/50 Playwright Chrome tests PASS** (48 standard subpath desktop + mobile tests including new automated First-Use Scenarios A–F + **2 local root-domain `domain.spec.ts` tests**).
  - Visual BEFORE vs. AFTER audit inspected across 16 desktop/mobile Dark & Light screenshots plus `320px` overflow audit across 7 routes (`scrollWidth === 320`, 0 JS console/page errors); web CSS `48.40 kB` raw / `9.85 kB` gzip, initial `index-*.js` `474.18 kB` raw / `139.12 kB` gzip (`+2.39 kB` gzip vs RC.4 baseline, zero external UI dependencies added).
  - Preservation verified: `0` lines changed vs `3c3fada` in `exhibits/GM-001..GM-009`, `packages/spec/*.schema.json`, and `apps/web/src/components/Replay.tsx`. Local candidate only; nothing pushed or published.

## Independent integration audit — local candidate

Integrated public main at `7b2a99d` into a separate branch. The frozen independent suite precedes the core corrections (`684cfb9`). The 116-case RC4 benchmark reproduced 53 TP, 45 TN, 6 FN, 0 FP and 12 abstentions. The additional eight synthetic cases produced one detection and seven abstentions. Implemented defensive fixes in `f5f8d6d` and browser, packaging and CI checks in `b8b73f2`. A 320 px screenshot exposed header overlap despite a passing page-width check. The new browser assertion compares the actual control and wordmark bounds.

## Stable manifest validation

Local distribution manifests now use 0.4.0. The independent eight-case suite retains its original labels and detector. See the draft release notes for the seven abstentions. The CI matrix includes the status contexts required by the protected main branch.

The first stable CI run at `e1234f8` passed packaging, all nine Python jobs and four Linux/Windows Node jobs. Both macOS Node jobs hit the 20-minute limit during browser tests, with Chrome display and context shutdown errors. macOS now uses the Playwright-pinned Chromium headless shell for the full browser suite. Stable local smoke tests passed on four installed npm tarballs, both Python distributions, the VSIX and six portable packs. All 15 artifact digests verified.

The macOS Node 26 job passed with the pinned browser. A separate macOS Node 24 stress test measured 2.189 seconds against its 2-second limit during concurrent Vitest execution on the hosted runner. CI now runs test files serially within each independent matrix job. The stress workload and timing assertion are unchanged.

The v0.4.0 pull request exposed a Windows error when concurrent Sentinel scans opened a lock file that was pending deletion. The CLI now retries Windows EPERM from exclusive lock opens within the existing limit. Lock creation remains exclusive, and ownership and recovery checks still apply. The concurrent scan test injects a transient Windows lock-open error and checks that every scan observes the same session count and the lock is released.

## Stable release distribution

- PR #37 merged the package source at `90c1811`. Its 22-job matrix passed. The post-merge matrix at `ac69724` passed after rerunning one macOS timing failure, with the original 2-second assertion and workload. The website deployment was skipped.
- The four npm 0.4.0 tarballs matched the reviewed SHA-256 and public npm integrity values. Clean installs verified the schemas, shared evaluator, CLI exit codes and MCP stdio. The [official MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.fulminegit%2Fglitchmuseum/versions/0.4.0) lists the verified npm server.
- The composite Action lockfile now pins the published CLI and core. The published packages produced exit codes 0, 1 and 2 through the pinned Action runner locally. The Python and Open VSX jobs pin the exact checked release assets before publishing.

## Verified stable channels

- [GitHub Release v0.4.0](https://github.com/fulminegit/glitchmuseum/releases/tag/v0.4.0) points to `7daacf7`. All ten public assets matched their SHA-256 digests. The package source remains `90c1811`.
- Separate PyPI installs of the wheel and sdist passed the bridge test with the public npm CLI. Both extension registries supplied the same verified VSIX and passed clean VS Code installs.
- Public Quickstarts and integration links now use 0.4.0. The independent synthetic evaluation and internal regression corpus remain clearly identified in the release notes.
