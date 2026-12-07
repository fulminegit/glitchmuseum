# GlitchMuseum Sentinel & Failure-to-Test Engine 2.0

## Sentinel (Opt-In Local Session Watcher)

Sentinel is an opt-in, workspace-scoped reliability monitor that ingests supported AI agent traces, deduplicates sessions by canonical SHA-256 hash, detects deterministic reliability anomalies and post-hoc action safety risks, and converts observed failures into verifiable GlitchSpec 1.0.0 regression contracts.

### Privacy & Security Guarantees

1. **Opt-in only**: Sentinel never watches directories or reads private user folders automatically.
2. **Workspace boundary enforcement**: Watched directories must resolve via `realpath` inside the current working directory (`process.cwd()`). Path traversal (`../`), drive-prefixed escapes, and symlinks pointing outside the workspace are rejected.
3. **Zero network egress**: All parsing, anomaly detection, deduplication, and reporting run locally offline without external APIs.
4. **Static web honesty**: The web dashboard (`#/sentinel`) runs entirely in browser memory on files you explicitly select or built-in synthetic demos. Static hosts such as GitHub Pages cannot monitor your local filesystem.
5. **Allowlisted reports**: `glitchmuseum sentinel report` omits raw file paths, trace payloads, tool arguments, and secrets.
6. **Full lifecycle control**: Pause, resume, stop, inspect retention usage, or purge all stored session history at any time.

### CLI Commands

```sh
# 1. Opt in to watching a local workspace subdirectory
glitchmuseum sentinel init --dir traces

# 2. One-shot incremental scan (deduplicates unchanged/duplicate traces)
glitchmuseum sentinel scan

# 3. Live bounded local watch mode (Ctrl+C to stop)
glitchmuseum sentinel start --interval 1500

# 4. Control & inspect
glitchmuseum sentinel status
glitchmuseum sentinel pause
glitchmuseum sentinel resume
glitchmuseum sentinel stop

# 5. Export privacy-safe report (JSON or Markdown)
glitchmuseum sentinel report --markdown

# 6. Delete all stored Sentinel history
glitchmuseum sentinel purge --confirm
```

## Failure-to-Test Engine 2.0

Failure-to-Test Engine 2.0 deterministically transforms observed anomalies into portable, SHA-256 fingerprinted GlitchSpec 1.0.0 regression bundles and verifies `FAIL` on the broken trace and `PASS` on the corrected trace.

### Classification Levels

- `deterministic`: Proven directly from recorded timeline structure (for example, a completion claim claiming tests passed with zero `test_finished` events).
- `suspect`: Strong structural signal requiring human confirmation (for example, repetitive tool retries or an open trailing event).
- `inference`: Plausible missing evidence inferred from empty state or missing deliverables.
- `verified-error`: Confirmed regression after evaluating a reviewed contract.

### CLI Synthesis

```sh
glitchmuseum synthesize ./broken-observed.json --out ./contracts/GM-900001.json --json
glitchmuseum verify ./contracts/GM-900001.json --fixture failing
glitchmuseum verify ./contracts/GM-900001.json --fixture corrected
```
