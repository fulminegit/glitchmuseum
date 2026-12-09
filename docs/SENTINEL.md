# GlitchMuseum Sentinel & Failure-to-Test Engine 3.1

## Sentinel (Opt-In Local Session Watcher)

Sentinel is an opt-in, workspace-scoped reliability monitor that ingests supported AI agent traces, deduplicates sessions by canonical SHA-256 hash, clusters recurring anomalies, detects deterministic reliability anomalies and post-hoc action safety risks, and converts observed failures into verifiable GlitchSpec 1.0.0 regression contracts.

### Privacy & Security Guarantees

1. **Opt-in only**: Sentinel never watches directories or reads private user folders automatically.
2. **Workspace boundary enforcement**: Watched directories and files must resolve inside `process.cwd()`. Every ancestor path segment is checked with `lstat` to reject symlinks and NTFS directory junctions, paired with `realpath` containment, `O_NOFOLLOW` on POSIX, and `fstat` `dev`/`ino` verification.
3. **Concurrency & corruption resilience**: Store reads/writes coordinate via `.glitchmuseum/sentinel.lock` (`O_CREAT | O_EXCL` with bounded retries) and atomic temp-file renames. Corrupted `sentinel.store.json` files are preserved as `.corrupt.<ts>` backups and reported via `recoveredFromCorruption: true` rather than silently discarded.
4. **Zero network egress**: All parsing, anomaly detection, deduplication, clustering, and reporting run locally offline without external APIs.
5. **Static web honesty**: The web dashboard (`#/sentinel`) runs entirely in browser memory on files you explicitly select or built-in synthetic demos. Static hosts such as GitHub Pages cannot monitor your local filesystem.
6. **Allowlisted reports**: `glitchmuseum sentinel report` omits raw file paths, trace payloads, tool arguments, and secrets.

### CLI Commands

```sh
# 1. Opt in to watching a local workspace subdirectory
glitchmuseum sentinel init --dir traces

# 2. One-shot incremental scan (contentHash cursor, partial-write deferral, dedup)
glitchmuseum sentinel scan

# 3. Live bounded local watch mode (Ctrl+C to stop)
glitchmuseum sentinel start --interval 1500

# 4. Control, cluster, and diff sessions
glitchmuseum sentinel status
glitchmuseum sentinel clusters
glitchmuseum sentinel diff <session-a> <session-b>
glitchmuseum sentinel pause
glitchmuseum sentinel resume
glitchmuseum sentinel stop

# 5. Export privacy-safe report (JSON or Markdown)
glitchmuseum sentinel report --markdown

# 6. Delete all stored Sentinel history
glitchmuseum sentinel purge --confirm
```

## Failure-to-Test Engine 3.1

Failure-to-Test Engine 3.1 deterministically transforms observed anomalies into portable, SHA-256 content-hashed GlitchSpec 1.0.0 regression bundles and explicitly tracks **verification provenance** across TypeScript, CLI, MCP, Python SDK, and Web UI.

### Five Explicit Verification Provenance States

| `correctionProvenance` | `verificationTier` | `level3IndependentObservedVerified` | Meaning |
| --- | --- | --- | --- |
| `synthesized-twin` | `synthetic-twin-only` | `false` | Contract passed an engine-generated corrected twin only (Level 2). Review and test against real observed runs before gating production. |
| `manual-user-fixture` | `manual-fixture-only` | `false` | Contract passed a user-supplied `--corrected` file without observed-run provenance metadata or held-out validation cases. |
| `documented-observed-run` | `self-declared-observed` | `false` | Contract caught the failing trace and passed a corrected trace with explicitly declared observed-run provenance (`--provenance documented-observed-run`). |
| `held-out-validation` | `held-out-validated` | `false` | Contract passed `FAIL -> PASS` and matched all distinct caller-supplied positive and negative validation fixtures with 0 FP and 0 FN. |
| `inconclusive` | `inconclusive` | `false` | Contract did not cleanly separate failing vs. corrected evidence or failed held-out generalization; manual review required. |

### Anomaly Classification Levels

- `deterministic`: Proven directly from recorded timeline structure (for example, a completion claim asserting tests passed with zero `test_finished` events).
- `suspect`: Strong structural signal requiring human confirmation (for example, repetitive retries or an open trailing event).
- `inference`: Plausible missing evidence inferred from empty state or missing deliverables.
- `verified-error`: Confirmed regression after evaluating a reviewed contract.

### CLI Synthesis

```sh
# Single-trace synthesis (honestly labeled synthetic-twin-only)
glitchmuseum synthesize ./broken-observed.json --out ./contracts/GM-900001.json --json

# Manual user fixture (labeled manual-fixture-only)
glitchmuseum synthesize ./broken-observed.json --corrected ./fixed.json --json

# Documented observed correction (labeled documented-observed)
glitchmuseum synthesize ./broken-observed.json \
  --corrected ./observed-fixed.json \
  --provenance documented-observed-run \
  --provenance-ref ci-build-4821 \
  --out ./contracts/GM-900001.json --json
```

Sensitive operations need a positive receipt covering all explicitly recorded action files. An unscoped test, an unfinished subsequent test, an intervening edit or a contradictory receipt leaves the action unverified. Publication policy applies independently. Opaque command bodies remain outside post-hoc analysis.
