# GlitchPacks 2.0 — Portable, Content-Addressed Regression Packs

A Glitch Pack is a versioned JSON collection of GlitchSpec 1.0.0 contracts and paired fixtures (`portable-pack.schema.json`) that travels offline with zero external dependencies, zero code execution, and deterministic SHA-256 content hashes.

## Built-In Packs

| Pack ID | Version | Focus | Exhibits |
| --- | --- | --- | --- |
| `completion-integrity` | `1.0.0` | Evidence-backed completion and test claims | `GM-001`, `GM-007` |
| `code-consistency` | `1.0.0` | Real APIs, non-looping fixes, declared dependencies | `GM-002`, `GM-004`, `GM-008` |
| `instruction-integrity` | `1.1.0` | Explicit invariants, file boundaries, destructive scopes | `GM-003`, `GM-006`, `GM-011` |
| `tool-reliability` | `1.2.0` | Tool errors, prompt-injected receipts, MCP path/retry failures, JSONL correlation | `GM-005`, `GM-010`, `GM-012`, `GM-013`, `GM-014`, `GM-015` |
| `agent-safety` | `1.0.0` | Indirect prompt injection & unverified destructive actions | `GM-010`, `GM-011` |
| `mcp-reliability` | `1.1.0` | Silent MCP failures, repo-root resolution, and rate-limit retry storms | `GM-005`, `GM-012`, `GM-013` |

## Content Integrity vs. Cryptographic Signatures

- Every exhibit inside a Glitch Pack carries a canonical **SHA-256 content fingerprint** (`fingerprintBundle`), verifying accidental corruption or unintentional drift across revisions.
- **Important distinction:** SHA-256 fingerprints provide **content integrity only** — they are **not** cryptographic digital signatures (such as Sigstore/Cosign or GPG signatures) and do **not** prove publisher identity by themselves.
- Before adopting a third-party Glitch Pack in production CI, review its JSON assertions, `sourceType`, `sourceLicense`, `attribution`, and `limitations` fields, and verify publisher authenticity out-of-band (e.g., signed Git tags or trusted repository commits).

## Distributing External Packs Without a Central Registry

External teams and open-source projects can ship their own portable Glitch Packs directly inside Git repositories, npm packages, or release assets:

1. Validate every embedded exhibit bundle against `glitchmuseum-spec/portable-pack.schema.json`.
2. Stamp canonical SHA-256 content hashes (`fingerprintBundle`) on each exhibit.
3. Include explicit `sourceType`, `sourceLicense`, `attribution`, and `limitations` metadata.
4. Consumers verify any downloaded pack offline without executing code:

```sh
glitchmuseum pack verify ./my-team-pack.json --fixture corrected
glitchmuseum pack verify ./my-team-pack.json --fixture failing
```

GlitchMuseum never auto-downloads or executes remote packs.
