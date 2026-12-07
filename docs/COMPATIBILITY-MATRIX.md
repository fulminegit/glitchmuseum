# Trace Importer Compatibility Matrix (v0.4.0)

GlitchMuseum imports recorded execution traces strictly offline through a structural allowlist. Raw model prose, prompts, and arbitrary tool arguments are omitted by default unless explicitly present in validated GlitchSpec fixtures.

## Support Levels

- **Verified complete**: Format schema verified with automated fixtures and unit tests; correlation and explicit outcomes preserved.
- **Verified partial**: Interoperable format verified with fixtures; documented subset of fields imported and reconstructed fields explicitly listed in provenance metadata.
- **Experimental**: Documented normalized adapter or fallback for platforms whose native local storage format is proprietary or unstable.
- **Not supported**: Proprietary binary/encrypted logs are never bypassed or reverse-engineered.

## Matrix

| Platform / Format | Adapter ID | Format Version | Support Level | Reconstructed Fields | Limitations & Prerequisites |
| --- | --- | --- | --- | --- | --- |
| **Claude Code** | `claude-code` | `claude-code-jsonl-v1` | Verified complete | `event.id`, `event.actor`, `output.call` | Expects JSONL `assistant`/`user` records with `tool_use` and `tool_result` blocks; drops raw message text and payloads. |
| **OpenAI Codex (exec)** | `codex-exec` | `codex-exec-jsonl-v1` | Verified complete | `event.id`, `event.actor`, `output.call` | Imports `command_execution` `item.started` / `item.completed` JSONL from `codex exec --json`; retains anonymous call ID and exit status. |
| **OpenAI Codex (session)** | `codex-session` | `codex-session-jsonl-v1` | Verified complete | `event.id`, `event.actor`, `output.call` | Imports `response_item` `function_call` / `function_call_output`; does not infer exit code unless separately emitted. |
| **Gemini CLI** | `gemini-cli` | `gemini-cli-v1` | Verified complete | `event.id`, `event.actor`, `output.call` | Reads session snapshots and append-only JSONL journals. Journals containing `$patch` or `$rewindTo` edits require exporting a full snapshot first. |
| **OpenAI Agents SDK** | `openai-agents` | `openai-agents-sdk-v1` | Verified complete | `event.id`, `event.actor`, `output.call` | Imports completed `function` `trace.span` records; single trace per file. |
| **LangChain (V2)** | `langchain-v2` | `langchain-stream-v2` | Verified complete | `event.id`, `event.actor`, `output.call` | Imports `on_tool_start` and `on_tool_end` V2 `StreamEvent` records; single root run per file. |
| **LangGraph** | `langgraph-events` | `langgraph-stream-v2` | Verified complete | `event.id`, `event.actor`, `output.call` | Imports `on_tool_start`, `on_tool_end`, `on_tool_error`, `tool_start`, `tool_end`, `tool_error` stream events. |
| **ACP v1** | `acp-v1` | `acp-jsonrpc-1.0` | Verified complete | `event.id`, `event.actor`, `output.call` | Imports JSON-RPC 2.0 `session/update` `tool_call` / `tool_call_update` notifications; single `sessionId` per file. |
| **OpenTelemetry (OTLP/HTTP)** | `otlp` | `otlp-json-v1` | Verified complete | `event.id`, `event.actor` | Imports `gen_ai.operation.name=execute_tool` and `openinference.span.kind=TOOL` spans; drops original `traceId`/`spanId` and raw attributes; supports round-trip reconstructed export via `exportOtlpTools`. |
| **MCP JSON-RPC 2.0** | `mcp-transcript` | `jsonrpc-2.0` | Verified complete | `event.id`, `event.actor`, `output.call` | Imports line-delimited JSON-RPC 2.0 `tools/call` requests and matched responses (`isError` / `error`). Works across any compliant MCP client or server log. |
| **EvalView** | `evalview-trace` | `evalview-snapshot-v1` | Verified partial | `event.id`, `event.actor`, paired call/result | Imports `steps[]` or `tool_calls[]` with `status`, `latency_ms`, and `tokens`; omits raw prompts, tool arguments, and prose. |
| **AgentClash** | `agentclash-run` | `agentclash-run-v1` | Verified partial | `event.id`, `event.actor`, `output.call` | Imports `events[]` / `trace[]` `tool_call`, `tool_result`, `run_completed` records and `duration_ms`; omits sandbox stdout and model thoughts. |
| **Cursor** | `generic-jsonl` | `glitchmuseum-generic-v1` | Experimental | `event.id`, `event.actor`, `event.description` | Native editor SQLite/internal session stores are not publicly specified as a stable trace export format. Export normalized events to Generic JSONL or MCP transcripts instead. |
| **Google Antigravity** | `mcp-transcript` / `generic-jsonl` | `jsonrpc-2.0` / `glitchmuseum-generic-v1` | Experimental | `event.id`, `event.actor`, `output.call` | Native internal transcripts are workspace-private; use MCP JSON-RPC logs or normalized Generic JSONL exports. |

## CLI Usage

```sh
glitchmuseum adapters
glitchmuseum import-universal ./trace.jsonl GM-900001 --format auto --json
```
