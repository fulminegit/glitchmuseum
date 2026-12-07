# Coding Agent Integration Examples (Opt-In, Local-Only)

These minimal, optional integration templates connect **Claude Code**, **OpenAI Codex CLI**, and **Gemini CLI** session exports to GlitchMuseum's offline evaluator and **GlitchGuard** baseline checks.

> **Disclaimer:** These are unofficial community configuration examples using publicly documented CLI and hook interfaces. GlitchMuseum has no official affiliation or partnership with Anthropic, OpenAI, or Google. Nothing is installed globally or enabled automatically.

## Included Templates

1. [claude-code/](claude-code/) — Project-local `.claude/settings.example.json` `Stop` hook reading `transcript_path` from `stdin` and checking the trace locally via GlitchMuseum.
2. [codex-cli/](codex-cli/) — Local wrapper inspecting `codex exec --json` JSONL output through `glitchmuseum import-universal` and `glitchmuseum guard check`.
3. [gemini-cli/](gemini-cli/) — Local script validating an exported Gemini CLI session snapshot through `glitchmuseum import-universal` and `glitchmuseum guard check`.

## Privacy & Safety Guarantees

- All scripts run 100% locally offline with zero external API calls.
- Raw prompts, tool arguments, and model prose are dropped by GlitchMuseum's structural allowlist during import.
- Hooks are strictly project-local and opt-in; never copy them into global user profiles without reviewing every line.
