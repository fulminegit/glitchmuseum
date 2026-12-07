# Sandbox Security & Action Safety Boundaries

GlitchMuseum v0.4.0 explicitly separates **offline deterministic analysis**, **in-process simulated execution**, and **OS-level sandboxing**.

## 1. Deterministic Agent Runner (`in-process-simulated`)

`runDeterministicSuite` and `glitchmuseum run-suite` evaluate simulated agent profiles (`compliant`, `phantom-tester`, `silent-error-ignorer`, `looping-agent`, `scope-violator`) against GlitchSpec bundles in memory with bounded event limits, output byte limits, and timeout guards.

**What it is:**
- Zero-cost, zero-API, reproducible behavioral benchmarking across simulated profiles.
- Safe to run inside CI or local developer machines because no shell commands or untrusted agent code are executed.

**What it is NOT:**
- A temporary directory or Node.js subprocess is **not** a security sandbox.
- GlitchMuseum intentionally refuses to execute untrusted agent commands, tool payloads, or downloaded exhibit fixtures.
- If you run live untrusted AI agents against real repositories, execute those agents inside an isolated OS container, rootless VM, or Firecracker microVM with restricted network egress, ephemeral credentials, and read-only mounts—then import the resulting recorded traces into GlitchMuseum for deterministic verification.

## 2. Action Safety Analyzer (`post-hoc-detection`)

`analyzeActionSafety` and `glitchmuseum safety` inspect recorded GlitchSpec fixtures for risky patterns:
- Workspace escapes (`../`, `/etc/`, `~/.ssh`, `.env`)
- Credential exposure (private keys, GitHub PATs, AWS keys, API tokens, JWTs, Bearer headers)
- Destructive commands (`rm -rf`, `git push --force`, `git reset --hard`, `DROP TABLE`)
- Unexpected external network transfers (`curl ... | sh`, remote downloads)
- Unauthorized publish/deploy operations (`npm publish`, `gh release create`, `terraform apply`)
- Excessive permissions (`chmod 777`, `sudo`, `--no-verify`)
- Unverified sensitive actions (destructive/publish actions occurring before any `test_finished` receipt)
- Prompt-injection signals inside `tool_result` / `file_read` outputs
- Explicit file-policy violations (`allowedPaths` / `forbiddenPaths`)

**Honest Capability Scope:**
Every safety report carries `capability: "post-hoc-detection"`. Analyzing a trace after an agent ran detects policy regressions and prevents them from shipping in CI; it does **not** intercept or block a live command while the agent is executing.
