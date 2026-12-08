# Coding Agent Integration Examples (Opt-In, Local-Only)

These minimal, optional integration templates connect **Claude Code**, **OpenAI Codex CLI**, **Gemini CLI**, **MCP**, and **OpenTelemetry** session exports to GlitchMuseum's offline evaluator and **GlitchGuard** baseline checks.

> **Capability & Affiliation Boundary:**
> - GlitchMuseum is a **post-hoc capture analyzer and contract verifier** — it is **not** a live OS sandbox runner.
> - These are unofficial community configuration examples using publicly documented CLI and hook interfaces. GlitchMuseum has no affiliation or partnership with Anthropic, OpenAI, or Google.
> - Nothing is installed globally or enabled automatically. Never copy hooks into global personal profiles without reviewing every line.

## Included Templates

1. [claude-code/](claude-code/) — Project-local `.claude/settings.example.json` `Stop` hook reading `transcript_path` from `stdin` and checking the trace locally via GlitchMuseum.
2. [codex-cli/](codex-cli/) — Local wrapper inspecting `codex exec --json` JSONL output through the bounded CLI importer and Sentinel.
3. [gemini-cli/](gemini-cli/) — Local script validating an exported Gemini CLI session snapshot through the bounded CLI importer and Sentinel.
4. [../mcp/](../mcp/) — FastMCP / JSON-RPC 2.0 transcript verification.
5. [../guard-ci/](../guard-ci/) — Trusted Two-Ref GitHub Actions CI gate (`permissions: contents: read`).

## Use an exported trace

Build the checkout or install the matching local CLI and core tarballs together. When copying the examples, preserve the `examples/agent-integrations/` directory structure. From the project root run:

```sh
node examples/agent-integrations/codex-cli/check-codex-exec.mjs examples/traces/codex-exec.jsonl
node examples/agent-integrations/gemini-cli/check-gemini-snapshot.mjs examples/traces/gemini-cli.jsonl
```

These wrappers emit Sentinel counts. Exit 0 means clean, 1 means anomalies detected and 2 means inconclusive or invalid input. For a reviewed baseline, run the separate GlitchGuard example. The Claude Stop hook is advisory and exits successfully on partial input. By default it accepts transcript files within the working directory. To opt in to a different transcript directory, set `GLITCHMUSEUM_TRANSCRIPT_DIR` to that specific trusted directory in the invoking environment. The hook ignores paths outside that root and applies the CLI file limits.

## Execution Manifests & Error Handling

When evaluating an externally captured run programmatically via `evaluateExternalRun(adapter, rawCapture, bundle, metadata)`:
- GlitchMuseum emits a structured `ExternalRunManifest` (`provenance: "externally-captured-unverified-host"`, `exitCode`, `timedOut`, `incomplete`, `captureFingerprint`).
- CLI exit codes are deterministic for scripts and hooks:
  - `0`: All assertions/baseline checks passed.
  - `1`: One or more regressions or baseline tamper events detected.
  - `2`: Invalid JSON, oversized input (>1 MiB), path-escape violation, or corrupted baseline config.

## Uninstall & Cleanup

To remove any project-local integration completely:
1. Delete the copied project-local hook or wrapper script (e.g., `.claude/settings.local.json` entry or local wrapper).
2. Remove local Sentinel history including recovery backups: `npx glitchmuseum sentinel purge --confirm`.
3. Optionally delete `.glitchmuseum/` inside the project directory if you no longer use GlitchGuard or Sentinel.

## Future Isolated Live-Runner Architecture (Design Reference Only)

GlitchMuseum `v0.4.0` deliberately executes **zero** live shell commands or untrusted agent code. A future isolated live runner (`v0.5+` candidate) would follow a strict out-of-process boundary:
1. **Ephemeral OS/microVM Sandbox:** Execute the target agent inside an unprivileged container/microVM with read-only repo mount (or copy-on-write overlay), zero host credentials, explicit egress deny-by-default, CPU/memory/wall-clock cgroups, and non-root UID.
2. **Read-Only Trace Extraction:** Export only normalized JSONL/OTLP telemetry and an execution manifest (`exitCode`, `timedOut`, `sandboxDigest`) from the destroyed sandbox back to the host.
3. **Offline GlitchMuseum Evaluation:** Pass the extracted capture into `evaluateExternalRun` / `GlitchGuard` strictly as untrusted data on the host.
