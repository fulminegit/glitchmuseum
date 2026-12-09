# Trace Importer Compatibility Matrix (v0.4.0)

GlitchMuseum imports recorded execution traces strictly offline through a structural allowlist. Raw model prose, prompts, and arbitrary tool arguments are omitted by default unless explicitly present in validated GlitchSpec fixtures.

## Support Levels

- **Verified complete (`verified-complete`)**: Verified against authentic captured recordings or formal wire protocols with automated unit tests; correlation and explicit outcomes preserved.
- **Verified documented (`verified-documented`)**: Verified against the tool's publicly documented export JSON/JSONL schema with automated fixture and canary tests, not yet re-verified against live cloud exports in this workspace.
- **Experimental (`experimental`)**: Documented fallback adapter for custom agents or platforms whose native local storage format is proprietary or undocumented.
- **Not supported (`unsupported`)**: Proprietary binary/encrypted logs are never bypassed or reverse-engineered.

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
| **MCP JSON-RPC 2.0** | `mcp-transcript` | `jsonrpc-2.0` | Verified complete | `event.id`, `event.actor`, `output.call` | Imports line-delimited JSON-RPC 2.0 `tools/call` requests and matched responses (`isError` / `error`). |
| **EvalView** | `evalview-trace` | `evalview-snapshot-v1` | Verified documented | `event.id`, `event.actor`, paired call/result | Imports documented EvalView snapshot JSON (`steps`, `tool_calls`, `success`, `cost`, `latency_ms`); omits prompts, arguments, and raw output prose. |
| **AgentClash** | `agentclash-run` | `agentclash-events-v1` | Verified documented | `event.id`, `event.actor`, `output.call` | Imports documented AgentClash JSONL event streams (`tool_call.start`/`end`, `validator.assertion`, `session.end`) and envelope JSON; omits thoughts, arguments, and sandbox stdout. |
| **Cursor** | `generic-jsonl` | `glitchmuseum-generic-v1` | Experimental | `event.id`, `event.actor`, `event.description` | Native editor internal databases are not a publicly stable export format. Export normalized events to Generic JSONL or MCP transcripts. |
| **Google Antigravity** | `mcp-transcript` / `generic-jsonl` | `jsonrpc-2.0` / `glitchmuseum-generic-v1` | Experimental | `event.id`, `event.actor`, `output.call` | Native internal transcripts are workspace-private; use MCP JSON-RPC logs or normalized Generic JSONL exports. |

## CLI Usage

```sh
glitchmuseum adapters
glitchmuseum import-universal ./trace.jsonl GM-900001 --format auto --json
```

### Public artifacts inspected in the independent audit

EvalView's EvaluationResult nests ExecutionTrace under `trace`. The adapter accepts one strict JSON trace or one result with a trace. Upstream dogfood files contain multiple results and non-standard Infinity values. Export one trace using a strict JSON serializer. Importing the complete upstream result arrays directly is unsupported. [Upstream types](https://github.com/hidai25/eval-view/blob/e1ed9cfe4e200f962a65049af524417a97ffa4e3/evalview/core/types.py) · [Public results](https://github.com/hidai25/eval-view/blob/e1ed9cfe4e200f962a65049af524417a97ffa4e3/dogfood/.evalview/results/20260224_082254.json)

AgentClash supports the tool-call subset of the 2026-03-15 run envelope and the previously documented simplified event stream. Missing or ambiguous call identifiers can leave results uncorrelated. Unknown outcomes retain uncertainty. Other event types can be skipped. [Upstream envelope](https://github.com/agentclash/agentclash/blob/81175562e557d506172bd40c110e1c2e08be00a2/runtime/runevents/envelope.go)
