# GlitchGuard — Pre-Merge Regression Baseline Gate

**GlitchGuard** (`glitchmuseum guard`) checks whether a prompt edit, tool update, or model upgrade has reintroduced a previously fixed AI agent failure.

> **Capability boundary:** GlitchGuard performs `post-hoc-regression-detection` over recorded fixtures and traces prior to merge. It detects regressions in supplied evidence and does not intercept live runtime actions.

## Workflow

```sh
# 1. Initialize a workspace regression baseline (.glitchmuseum/guard.json)
glitchmuseum guard init

# 2. Pin additional reviewed or synthesized contracts into the baseline
glitchmuseum synthesize ./broken-run.json --out ./contracts/GM-900100.json
glitchmuseum guard add ./contracts/GM-900100.json

# 3. Check a new observed fixture or imported trace against every pinned contract
glitchmuseum guard check ./new-run-observed.json --json

# 4. In CI, check without mutating local history
glitchmuseum guard check ./new-run-observed.json --no-record --json

# 5. In PR CI, verify the PR did not silently remove or alter pinned contracts
glitchmuseum guard verify-baseline ./trusted-base-guard.json .glitchmuseum/guard.json --json

# 6. Inspect historical runs and recurring regression counts
glitchmuseum guard history --json
```

## Integrity, Baseline Tampering & Privacy Guarantees

- **SHA-256 content integrity (not a digital signature):** Every pinned contract stores its canonical SHA-256 fingerprint in `.glitchmuseum/guard.json`. If a baseline contract file is altered on disk, duplicated, or corrupted, `glitchmuseum guard check` fails closed with exit code `2`.
- **Preventing silent baseline weakening in PRs:** Because SHA-256 hashes alone are not cryptographic digital signatures, a PR author could otherwise edit both `.glitchmuseum/guard.json` and `.glitchmuseum/contracts/`. Use `glitchmuseum guard verify-baseline <trusted-guard.json> .glitchmuseum/guard.json` against the protected base branch (see [examples/guard-ci/glitchmuseum-guard.yml](../examples/guard-ci/glitchmuseum-guard.yml)) together with branch protection / `CODEOWNERS` and `permissions: contents: read`.
- **Allowlisted privacy-safe CI reports:** `--json` emits `glitchmuseum-guard-report-v1` (or `glitchmuseum-guard-baseline-diff-summary-v1`) containing only contract numbers, pass/fail booleans, counts, and transitions (`first-run`, `stable-pass`, `newly-regressed`, `fixed`, `persistent-fail`) — never raw trace payloads, filenames, or authored assertion IDs.
- **Exit codes:** `0` (all baseline contracts pass / baseline intact), `1` (regression or weakened baseline detected), `2` (invalid input, duplicate contract, corrupted config, or hash mismatch).
