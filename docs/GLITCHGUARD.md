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

# 4. Inspect historical runs and recurring regression counts
glitchmuseum guard history --json
```

## Integrity & Privacy Guarantees

- Every pinned contract stores its canonical SHA-256 fingerprint in `.glitchmuseum/guard.json`. If a baseline file is altered on disk without explicitly re-adding it, `glitchmuseum guard check` fails closed with exit code `2`.
- `--json` emits an allowlisted `glitchmuseum-guard-report-v1` summary containing only contract numbers, pass/fail booleans, check counts, and transitions (`first-run`, `stable-pass`, `newly-regressed`, `fixed`, `persistent-fail`)—never raw trace payloads or authored assertion IDs.
- Exit codes follow standard CI semantics: `0` (all baseline contracts pass), `1` (one or more regressions detected), `2` (invalid input or integrity error).
