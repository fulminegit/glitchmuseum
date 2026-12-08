# GlitchGuard Trusted Two-Ref CI Guide

## Why a Single-Checkout PR Workflow Is Not Enough

If a CI job checks out only the PR head (`actions/checkout@v4` default) and runs `glitchmuseum guard check`, a malicious or accidental PR can bypass regression gating in several ways:

| What a PR Modifies | Single-Checkout Risk | Mitigated by Trusted Two-Ref Pattern? | Remaining Trust Boundary |
| --- | --- | --- | --- |
| Contract JSON inside `.glitchmuseum/contracts/` | Hash mismatch caught by `guard check` (exit 2) | **Yes** — base-branch contracts are used directly | None unless base branch itself is modified |
| Contract JSON **AND** its SHA-256 hash in `.glitchmuseum/guard.json` | Single-checkout passes silently! | **Yes** — `guard verify-baseline` compares base `guard.json` vs. PR `guard.json` and exits `1` (`baseline-weakened`) | Intentional updates require maintainer approval via `CODEOWNERS` |
| Check script or `package.json` inside PR | PR could swap the CLI invocation or fake exit 0 | **Yes** — CLI is installed pinned inside `trusted-base/` with `--ignore-scripts`; PR scripts are never executed | Base branch lockfile / registry pin must be reviewed |
| `.github/workflows/glitchmuseum-guard.yml` | On `pull_request`, GitHub runs the PR's modified workflow! | **Partially** — requires GitHub **CODEOWNERS** + **Required Status Checks** + **Rulesets** on `.github/workflows/` | GitHub workflow trust relies on branch protection rulesets |
| Observed trace fixture data (`artifacts/observed-trace.json`) | PR can supply an artificially passing static JSON file if traces are committed rather than freshly produced | **Requires CI trace producer** — generate `observed-trace.json` inside the CI test job itself rather than trusting a committed static trace | Operator must ensure the test harness emits fresh evidence |
| Repo admin disables required checks | Any CI check can be bypassed by a repo admin | **No (accepted platform limit)** | Never claim CI protects against an authorized admin who can alter branch protection |

## Intentional Baseline Update Procedure

When a maintainer **intentionally** revises or retires a baseline contract:

1. Generate or edit the revised GlitchSpec bundle and bump `exhibit.revision`.
2. Re-pin it locally with `glitchmuseum guard add ./contracts/<id>.json`.
3. Open a pull request touching `.glitchmuseum/guard.json` and `.glitchmuseum/contracts/`.
4. Require review from a maintainer listed in `CODEOWNERS` for `.glitchmuseum/` and `.github/workflows/`.
5. Once merged to `main`, the updated baseline becomes the new trusted base reference automatically.
