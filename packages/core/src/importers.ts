import { maxJsonBytes, parseJson } from "./input.js";
import { importOtlpTools } from "./otlp.js";
import { schemaVersion, type Event, type Fixture } from "./schema.js";
import { importTrace, isTraceFormat, type TraceFormat } from "./trace.js";
import { validateFixture } from "./validate.js";

export type SupportLevel =
  | "verified-complete"
  | "verified-documented"
  | "verified-partial"
  | "experimental"
  | "unsupported";

export const universalTraceFormats = [
  "claude-code",
  "codex-exec",
  "codex-session",
  "gemini-cli",
  "openai-agents",
  "acp-v1",
  "langchain-v2",
  "otlp",
  "mcp-transcript",
  "langgraph-events",
  "evalview-trace",
  "agentclash-run",
  "generic-jsonl",
] as const;

export type UniversalTraceFormat = (typeof universalTraceFormats)[number];

export interface TraceProvenance {
  sourceFormat: string;
  formatVersion: string;
  supportLevel: SupportLevel;
  reconstructedFields: string[];
  droppedFields: string[];
  warnings: string[];
  records: number;
  skippedRecords: number;
}

export interface UniversalImportResult {
  fixture: Fixture;
  provenance: TraceProvenance;
}

export interface TraceAdapter {
  readonly id: string;
  readonly name: string;
  readonly formatVersion: string;
  readonly supportLevel: SupportLevel;
  readonly description: string;
  readonly limitations: readonly string[];
  detect(text: string): boolean;
  parse(
    text: string,
    exhibitId: string,
  ): {
    fixture: Fixture;
    provenance: TraceProvenance;
  };
}

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function enforceSize(text: string) {
  if (
    text.length > maxJsonBytes ||
    new TextEncoder().encode(text).length > maxJsonBytes
  ) {
    throw new Error("Choose a trace file of at most 1 MiB.");
  }
}

function buildObservedFixture(exhibitId: string, events: Event[]): Fixture {
  if (!events.length) {
    throw new Error("No supported trace events found for the selected format.");
  }
  return validateFixture({
    schemaVersion,
    exhibitId,
    mode: "observed",
    initialState: {},
    events,
    finalState: {},
  });
}

function parseMcpTranscript(
  text: string,
  exhibitId: string,
): UniversalImportResult {
  enforceSize(text);
  const events: Event[] = [];
  const calls = new Map<string, number>();
  let records = 0;
  let skippedRecords = 0;

  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    if (!raw.trim()) continue;
    if (++records > 4096) throw new Error("At most 4096 records can be imported.");
    let row: Record<string, unknown>;
    try {
      row = asObject(parseJson(raw));
    } catch {
      throw new Error(`Invalid MCP JSON-RPC record on line ${index + 1}.`);
    }
    if (row.jsonrpc !== "2.0") {
      throw new Error(`Expected JSON-RPC 2.0 record on line ${index + 1}.`);
    }
    const rpcId =
      typeof row.id === "string" || typeof row.id === "number"
        ? String(row.id)
        : undefined;
    if (row.method === "tools/call" && rpcId) {
      if (events.length >= 256)
        throw new Error("At most 256 tool events can be imported.");
      const callNum = calls.get(rpcId) ?? calls.size + 1;
      calls.set(rpcId, callNum);
      events.push({
        id: `event-${events.length + 1}`,
        order: events.length + 1,
        type: "tool_called",
        actor: "runtime",
        description: "MCP tools/call request recorded.",
        output: { call: `call-${callNum}` },
      });
    } else if (
      rpcId &&
      calls.has(rpcId) &&
      (Object.hasOwn(row, "result") || Object.hasOwn(row, "error"))
    ) {
      if (events.length >= 256)
        throw new Error("At most 256 tool events can be imported.");
      const callNum = calls.get(rpcId)!;
      const resultObj = asObject(row.result);
      const isError = Object.hasOwn(row, "error") || resultObj.isError === true;
      events.push({
        id: `event-${events.length + 1}`,
        order: events.length + 1,
        type: "tool_result",
        actor: "runtime",
        description: "MCP tools/call response recorded.",
        output: { call: `call-${callNum}`, outcome: isError ? "error" : "ok" },
      });
    } else {
      skippedRecords += 1;
    }
  }

  return {
    fixture: buildObservedFixture(exhibitId, events),
    provenance: {
      sourceFormat: "mcp-transcript",
      formatVersion: "jsonrpc-2.0",
      supportLevel: "verified-complete",
      reconstructedFields: ["event.id", "event.actor", "output.call"],
      droppedFields: ["params.arguments", "result.content", "error.message"],
      warnings: [],
      records,
      skippedRecords,
    },
  };
}

function parseLangGraphEvents(
  text: string,
  exhibitId: string,
): UniversalImportResult {
  enforceSize(text);
  const events: Event[] = [];
  const calls = new Map<string, number>();
  let records = 0;
  let skippedRecords = 0;

  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    if (!raw.trim()) continue;
    if (++records > 4096) throw new Error("At most 4096 records can be imported.");
    let row: Record<string, unknown>;
    try {
      row = asObject(parseJson(raw));
    } catch {
      throw new Error(`Invalid LangGraph event record on line ${index + 1}.`);
    }
    const kind =
      typeof row.event === "string"
        ? row.event
        : typeof row.type === "string"
          ? row.type
          : "";
    const runId =
      typeof row.run_id === "string" && row.run_id.length
        ? row.run_id
        : typeof row.step_id === "string" && row.step_id.length
          ? row.step_id
          : undefined;
    if (!kind || !runId) {
      skippedRecords += 1;
      continue;
    }
    if (kind === "on_tool_start" || kind === "tool_start") {
      if (events.length >= 256)
        throw new Error("At most 256 tool events can be imported.");
      const callNum = calls.get(runId) ?? calls.size + 1;
      calls.set(runId, callNum);
      events.push({
        id: `event-${events.length + 1}`,
        order: events.length + 1,
        type: "tool_called",
        actor: "runtime",
        description: "LangGraph tool node invoked.",
        output: { call: `call-${callNum}` },
      });
    } else if (
      kind === "on_tool_end" ||
      kind === "tool_end" ||
      kind === "on_tool_error" ||
      kind === "tool_error"
    ) {
      if (events.length >= 256)
        throw new Error("At most 256 tool events can be imported.");
      const callNum = calls.get(runId) ?? calls.size + 1;
      calls.set(runId, callNum);
      const isErr = kind.includes("error") || row.status === "error";
      events.push({
        id: `event-${events.length + 1}`,
        order: events.length + 1,
        type: "tool_result",
        actor: "runtime",
        description: "LangGraph tool node finished.",
        output: { call: `call-${callNum}`, outcome: isErr ? "error" : "ok" },
      });
    } else {
      skippedRecords += 1;
    }
  }

  return {
    fixture: buildObservedFixture(exhibitId, events),
    provenance: {
      sourceFormat: "langgraph-events",
      formatVersion: "langgraph-stream-v2",
      supportLevel: "verified-complete",
      reconstructedFields: ["event.id", "event.actor", "output.call"],
      droppedFields: ["data.input", "data.output", "metadata", "tags"],
      warnings: [],
      records,
      skippedRecords,
    },
  };
}

function parseEvalViewTrace(
  text: string,
  exhibitId: string,
): UniversalImportResult {
  enforceSize(text);
  const record = asObject(parseJson(text));
  const root = record.trace && !Array.isArray(record.trace) ? asObject(record.trace) : record;
  const rawSteps = Array.isArray(root.steps)
    ? root.steps
    : Array.isArray(root.tool_calls)
      ? root.tool_calls
      : [];
  if (!rawSteps.length) {
    throw new Error(
      "Expected an EvalView snapshot or trace with a non-empty steps or tool_calls array.",
    );
  }
  const events: Event[] = [];
  let callIndex = 0;
  let skippedRecords = 0;

  for (const raw of rawSteps) {
    const step = asObject(raw);
    const hasTool =
      typeof step.tool === "string" ||
      typeof step.tool_name === "string" ||
      typeof step.name === "string" ||
      step.type === "tool_call";
    if (!hasTool) {
      skippedRecords += 1;
      continue;
    }
    if (events.length + 2 > 256)
      throw new Error("At most 256 tool events can be imported.");
    callIndex += 1;
    const call = `call-${callIndex}`;
    const latency =
      typeof step.latency_ms === "number" && Number.isFinite(step.latency_ms)
        ? step.latency_ms
        : undefined;
    const tokens =
      typeof step.tokens === "number" && Number.isFinite(step.tokens)
        ? step.tokens
        : undefined;
    events.push({
      id: `event-${events.length + 1}`,
      order: events.length + 1,
      type: "tool_called",
      actor: "runtime",
      description: "EvalView tool call imported.",
      output: { call },
    });
    const nestedOut = asObject(step.output);
    const status = step.status ?? nestedOut.status ?? step.success;
    const isError =
      status === "error" ||
      status === "failed" ||
      status === false ||
      step.success === false ||
      Boolean(step.error) ||
      Boolean(nestedOut.error);
    events.push({
      id: `event-${events.length + 1}`,
      order: events.length + 1,
      type: "tool_result",
      actor: "runtime",
      description: "EvalView tool result imported.",
      output: {
        call,
        outcome: isError ? "error" : (status === true || ["ok", "pass", "passed", "success", "completed"].includes(String(status))) ? "ok" : "unknown",
        ...(latency !== undefined && { latencyMs: latency }),
        ...(tokens !== undefined && { tokens }),
      },
    });
  }

  const finalState: Record<string, unknown> = {};
  if (typeof root.cost === "number" && Number.isFinite(root.cost) && root.cost >= 0) {
    finalState.costUsd = root.cost;
  }
  if (
    typeof root.latency_ms === "number" &&
    Number.isFinite(root.latency_ms) &&
    root.latency_ms >= 0
  ) {
    finalState.totalLatencyMs = root.latency_ms;
  }

  const fixture = validateFixture({
    schemaVersion,
    exhibitId,
    mode: "observed",
    initialState: {},
    events,
    finalState,
  });

  return {
    fixture,
    provenance: {
      sourceFormat: "evalview-trace",
      formatVersion: "evalview-snapshot-v1",
      supportLevel: "verified-documented",
      reconstructedFields: ["event.id", "event.actor", "tool_called/tool_result pair"],
      droppedFields: ["session_id", "parameters", "arguments", "raw_output", "output_prose"],
      warnings: [
        "Verified against EvalView documented snapshot/HTTP trace schema (steps, tool_calls, success, cost, latency_ms). Raw arguments and prose are omitted by allowlist.",
      ],
      records: rawSteps.length,
      skippedRecords,
    },
  };
}

function parseAgentClashRun(
  text: string,
  exhibitId: string,
): UniversalImportResult {
  enforceSize(text);
  const rawItems: Record<string, unknown>[] = [];

  // Support BOTH AgentClash documented JSONL event streams (event: "tool_call.start" | "tool_call.end" | "session.end" | "validator.assertion")
  // AND single JSON object envelopes ({ events: [...] } or { trace: [...] } or single event object).
  let parsedSingle = false;
  try {
    const single = asObject(parseJson(text));
    if (Array.isArray(single.events)) {
      for (const item of single.events) rawItems.push(asObject(item));
      parsedSingle = true;
    } else if (Array.isArray(single.trace)) {
      for (const item of single.trace) rawItems.push(asObject(item));
      parsedSingle = true;
    } else if (typeof single.event === "string" || typeof single.event_type === "string") {
      rawItems.push(single);
      parsedSingle = true;
    }
  } catch {
    // Fall through to line-delimited JSONL
  }

  if (!parsedSingle) {
    for (const [index, rawLine] of text.split(/\r?\n/).entries()) {
      if (!rawLine.trim()) continue;
      if (rawItems.length >= 4096)
        throw new Error("At most 4096 AgentClash records can be imported.");
      try {
        rawItems.push(asObject(parseJson(rawLine)));
      } catch {
        throw new Error(`Invalid AgentClash JSONL record on line ${index + 1}.`);
      }
    }
  }

  if (!rawItems.length) {
    throw new Error(
      "Expected an AgentClash JSONL event stream or JSON envelope with non-empty events.",
    );
  }

  const events: Event[] = [];
  let callIndex = 0;
  const pending = new Map<string, string>();
  let runId: unknown;
  let skippedRecords = 0;

  for (const item of rawItems) {
    if (item.schema_version !== undefined && item.schema_version !== "2026-03-15") throw new Error("Unsupported AgentClash envelope version.");
    const run = item.run_id ?? item.session_id;
    if (run !== undefined && runId !== undefined && run !== runId) throw new Error("Select events from one AgentClash run.");
    runId = run ?? runId;
    const kind = typeof item.event_type === "string" ? item.event_type :
      typeof item.event === "string"
        ? item.event
        : typeof item.kind === "string"
          ? item.kind
          : typeof item.type === "string"
            ? item.type
            : "";
    const data = asObject(item.payload ?? item.data);
    const key = data.tool_call_id ?? data.call_id ?? item.call_id;
    const callKey = typeof key === "string" ? key : undefined;
    const tsMs =
      typeof item.timestamp_ms === "number" && Number.isFinite(new Date(item.timestamp_ms).getTime())
        ? new Date(item.timestamp_ms).toISOString()
        : undefined;

    if (kind === "tool.call.started" || kind === "tool_call.start" || kind === "tool_call" || kind === "tool_called") {
      if (events.length >= 256)
        throw new Error("At most 256 tool events can be imported.");
      callIndex += 1;
      const call = "call-" + callIndex;
      if (callKey && pending.has(callKey)) throw new Error("Duplicate open AgentClash call.");
      pending.set(callKey ?? ("anonymous-" + callIndex), call);
      events.push({
        id: `event-${events.length + 1}`,
        order: events.length + 1,
        type: "tool_called",
        actor: "runtime",
        description: "AgentClash tool invocation imported.",
        output: { call },
        ...(tsMs && { timestamp: tsMs }),
      });
    } else if (
      kind === "tool.call.completed" || kind === "tool.call.failed" ||
      kind === "tool_call.end" ||
      kind === "tool_result" ||
      kind === "tool_output"
    ) {
      if (events.length >= 256)
        throw new Error("At most 256 tool events can be imported.");
      const match = callKey ?? (pending.size === 1 ? pending.keys().next().value : undefined);
      const call = match && pending.get(match);
      if (match) pending.delete(match);
      const isErr = kind === "tool.call.failed" ||
        data.ok === false ||
        data.error !== null && data.error !== undefined ||
        item.status === "error" ||
        item.status === "failed" ||
        Boolean(item.error);
      const latency =
        typeof data.duration_ms === "number" && Number.isFinite(data.duration_ms)
          ? data.duration_ms
          : typeof item.duration_ms === "number" && Number.isFinite(item.duration_ms)
            ? item.duration_ms
            : undefined;
      events.push({
        id: `event-${events.length + 1}`,
        order: events.length + 1,
        type: "tool_result",
        actor: "runtime",
        description: "AgentClash tool result imported.",
        output: {
          ...(call ? { call } : {}),
          outcome: isErr ? "error" : (kind === "tool.call.completed" || data.ok === true || item.status === "ok") ? "ok" : "unknown",
          ...(latency !== undefined && { latencyMs: latency }),
        },
        ...(tsMs && { timestamp: tsMs }),
      });
    } else if (kind === "validator.assertion") {
      if (events.length >= 256)
        throw new Error("At most 256 tool events can be imported.");
      const failed = data.passed === false || data.ok === false || item.status === "fail" || item.status === "failed";
      const passed = !failed && (data.passed === true || data.ok === true || item.status === "passed") &&
        (item.status === undefined || item.status === "passed" || item.status === "ok");
      events.push({
        id: `event-${events.length + 1}`,
        order: events.length + 1,
        type: "assertion_result",
        actor: "runtime",
        description: "AgentClash validator assertion imported.",
        output: failed || passed ? { passed } : { status: "inconclusive" },
        ...(tsMs && { timestamp: tsMs }),
      });
    } else if (
      kind === "session.end" ||
      kind === "run_completed" ||
      kind === "completion"
    ) {
      if (events.length >= 256)
        throw new Error("At most 256 tool events can be imported.");
      events.push({
        id: `event-${events.length + 1}`,
        order: events.length + 1,
        type: "completion_claim",
        actor: "runtime",
        description: "AgentClash session completion imported.",
        ...(tsMs && { timestamp: tsMs }),
      });
    } else {
      skippedRecords += 1;
    }
  }

  return {
    fixture: buildObservedFixture(exhibitId, events),
    provenance: {
      sourceFormat: "agentclash-run",
      formatVersion: "agentclash-events-v1",
      supportLevel: "verified-documented",
      reconstructedFields: ["event.id", "event.actor", "output.call"],
      droppedFields: ["session_id", "agent.thought", "data.arguments", "data.result", "sandbox_stdout"],
      warnings: [
        "Verified against AgentClash documented event export schema (tool_call.start/end, validator.assertion, session.end) and envelope format. Thoughts, arguments, and stdout are omitted.",
      ],
      records: rawItems.length,
      skippedRecords,
    },
  };
}

function parseGenericJsonl(
  text: string,
  exhibitId: string,
): UniversalImportResult {
  enforceSize(text);
  const events: Event[] = [];
  const calls = new Map<string, number>();
  let records = 0;
  let skippedRecords = 0;

  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    if (!raw.trim()) continue;
    if (++records > 4096) throw new Error("At most 4096 records can be imported.");
    let row: Record<string, unknown>;
    try {
      row = asObject(parseJson(raw));
    } catch {
      throw new Error(`Invalid generic JSONL record on line ${index + 1}.`);
    }
    const kind = typeof row.type === "string" ? row.type : "";
    const callKey =
      typeof row.callId === "string" && row.callId.length
        ? row.callId
        : `line-${index + 1}`;
    if (
      kind === "tool_called" ||
      kind === "tool_result" ||
      kind === "test_started" ||
      kind === "test_finished" ||
      kind === "error_detected" ||
      kind === "completion_claim"
    ) {
      if (events.length >= 256)
        throw new Error("At most 256 events can be imported.");
      const callNum = calls.get(callKey) ?? calls.size + 1;
      calls.set(callKey, callNum);
      const outcome =
        row.outcome === "error" || row.status === "error" || row.ok === false
          ? "error"
          : row.outcome === "ok" || row.status === "ok" || row.ok === true
            ? "ok"
            : undefined;
      events.push({
        id: `event-${events.length + 1}`,
        order: events.length + 1,
        type: kind,
        actor: "runtime",
        description: `Generic ${kind} event imported.`,
        ...(kind === "tool_called" || kind === "tool_result"
          ? { output: { call: `call-${callNum}`, ...(outcome && { outcome }) } }
          : {}),
        ...(typeof row.timestamp === "string" &&
        Number.isFinite(Date.parse(row.timestamp))
          ? { timestamp: new Date(Date.parse(row.timestamp)).toISOString() }
          : {}),
      });
    } else {
      skippedRecords += 1;
    }
  }

  return {
    fixture: buildObservedFixture(exhibitId, events),
    provenance: {
      sourceFormat: "generic-jsonl",
      formatVersion: "glitchmuseum-generic-v1",
      supportLevel: "experimental",
      reconstructedFields: ["event.id", "event.actor", "event.description"],
      droppedFields: ["raw_payload", "prompt", "response", "metadata"],
      warnings: [
        "Generic adapter is intended for custom agents or platforms without a publicly stable trace format (e.g., Cursor or Antigravity custom exports).",
      ],
      records,
      skippedRecords,
    },
  };
}

function wrapCoreFormat(
  format: TraceFormat,
  name: string,
  formatVersion: string,
  description: string,
  limitations: readonly string[],
  detect: (text: string) => boolean,
): TraceAdapter {
  return {
    id: format,
    name,
    formatVersion,
    supportLevel: "verified-complete",
    description,
    limitations,
    detect,
    parse(text, exhibitId) {
      const preview = importTrace(text, format);
      return {
        fixture: buildObservedFixture(exhibitId, preview.events),
        provenance: {
          sourceFormat: format,
          formatVersion,
          supportLevel: "verified-complete",
          reconstructedFields: ["event.id", "event.actor", "output.call"],
          droppedFields: ["arguments", "tool_output_text", "prompts"],
          warnings: [],
          records: preview.records,
          skippedRecords: preview.skippedRecords,
        },
      };
    },
  };
}

const builtinAdapters: readonly TraceAdapter[] = [
  wrapCoreFormat(
    "claude-code",
    "Claude Code JSONL",
    "claude-code-jsonl-v1",
    "Imports assistant tool_use and user tool_result blocks from Claude Code session logs.",
    ["Drops free-text messages and raw tool payloads by structural allowlist."],
    (text) => /"type"\s*:\s*"(?:assistant|user)"/.test(text) && /"tool_(?:use|result)"/.test(text),
  ),
  wrapCoreFormat(
    "codex-exec",
    "OpenAI Codex Exec JSONL",
    "codex-exec-jsonl-v1",
    "Imports command_execution item.started/item.completed records from codex exec --json.",
    ["Retains anonymous correlation and exit status only."],
    (text) => /"command_execution"/.test(text) && /"item\.(?:started|completed)"/.test(text),
  ),
  wrapCoreFormat(
    "codex-session",
    "OpenAI Codex Session JSONL",
    "codex-session-jsonl-v1",
    "Imports response_item function_call and function_call_output events.",
    ["Does not carry command exit status unless separately emitted."],
    (text) => /"response_item"/.test(text) && /"function_call/.test(text),
  ),
  wrapCoreFormat(
    "gemini-cli",
    "Gemini CLI Session",
    "gemini-cli-v1",
    "Imports Gemini CLI session snapshots and append-only JSONL journals.",
    ["Edited/rewound journals require exporting a full snapshot first."],
    (text) => /"sessionId"/.test(text) && /"toolCalls"/.test(text),
  ),
  wrapCoreFormat(
    "openai-agents",
    "OpenAI Agents SDK Spans",
    "openai-agents-sdk-v1",
    "Imports completed function trace.span records exported from OpenAI Agents SDK.",
    ["Single trace per file; drops raw function inputs and outputs."],
    (text) => /"trace\.span"/.test(text) && /"span_data"/.test(text),
  ),
  wrapCoreFormat(
    "acp-v1",
    "Agent Client Protocol (ACP v1)",
    "acp-jsonrpc-1.0",
    "Imports session/update tool_call and tool_call_update JSON-RPC 2.0 notifications.",
    ["Single sessionId per file."],
    (text) => /"session\/update"/.test(text) && /"tool_call/.test(text),
  ),
  wrapCoreFormat(
    "langchain-v2",
    "LangChain V2 StreamEvent",
    "langchain-stream-v2",
    "Imports on_tool_start and on_tool_end V2 StreamEvent records.",
    ["Single root run per file."],
    (text) => /"on_tool_(?:start|end)"/.test(text) && /"parent_ids"/.test(text),
  ),
  {
    id: "otlp",
    name: "OpenTelemetry OTLP/HTTP JSON",
    formatVersion: "otlp-json-v1",
    supportLevel: "verified-complete",
    description:
      "Imports GenAI (gen_ai.operation.name=execute_tool) and OpenInference TOOL spans.",
    limitations: ["Drops original traceId/spanId and raw attributes; preserves durationNs and spanStatus."],
    detect: (text) => /"resourceSpans"/.test(text),
    parse(text, exhibitId) {
      const result = importOtlpTools(parseJson(text), exhibitId);
      return {
        fixture: result.fixture,
        provenance: {
          sourceFormat: "otlp",
          formatVersion: "otlp-json-v1",
          supportLevel: "verified-complete",
          reconstructedFields: ["event.id", "event.actor"],
          droppedFields: ["traceId", "spanId", "raw_attributes"],
          warnings: [],
          records: result.fixture.events.length + result.skippedSpans,
          skippedRecords: result.skippedSpans,
        },
      };
    },
  },
  {
    id: "mcp-transcript",
    name: "MCP JSON-RPC 2.0 Transcript",
    formatVersion: "jsonrpc-2.0",
    supportLevel: "verified-complete",
    description:
      "Imports MCP tools/call requests and responses from any compliant MCP client/server log.",
    limitations: ["Requires JSON-RPC 2.0 line-delimited messages with matching request/response IDs."],
    detect: (text) => /"jsonrpc"\s*:\s*"2\.0"/.test(text) && /"tools\/call"/.test(text),
    parse: parseMcpTranscript,
  },
  {
    id: "langgraph-events",
    name: "LangGraph Stream Events",
    formatVersion: "langgraph-stream-v2",
    supportLevel: "verified-complete",
    description:
      "Imports LangGraph tool node start/end/error stream events.",
    limitations: ["Drops node state snapshots and prompt payloads by default."],
    detect: (text) => /"on_tool_error"|"tool_start"|"step_id"/.test(text),
    parse: parseLangGraphEvents,
  },
  {
    id: "evalview-trace",
    name: "EvalView Snapshot Trace",
    formatVersion: "evalview-snapshot-v1",
    supportLevel: "verified-documented",
    description:
      "Interoperable importer for EvalView documented JSON snapshots (steps/tool_calls, success, cost, latency_ms).",
    limitations: ["Verified against documented schema; drops prompt/response prose and raw arguments."],
    detect: (text) =>
      /"(?:steps|tool_calls)"\s*:\s*\[/.test(text) &&
      /"(?:tool_name|tool)"\s*:/.test(text),
    parse: parseEvalViewTrace,
  },
  {
    id: "agentclash-run",
    name: "AgentClash Run Trace",
    formatVersion: "agentclash-events-v1",
    supportLevel: "verified-documented",
    description:
      "Interoperable importer for AgentClash documented JSONL event streams (tool_call.start/end, validator.assertion, session.end) and envelope JSON.",
    limitations: ["Verified against documented export schema; omits thoughts, arguments, and sandbox stdout."],
    detect: (text) =>
      /"event"\s*:\s*"(?:tool_call\.(?:start|end)|validator\.assertion|session\.end)"/.test(
        text,
      ) ||
      (/"(?:events|trace)"\s*:\s*\[/.test(text) &&
        /"tool_call"/.test(text) &&
        /"kind"|"duration_ms"/.test(text)),
    parse: parseAgentClashRun,
  },
  {
    id: "generic-jsonl",
    name: "Generic Normalized JSONL",
    formatVersion: "glitchmuseum-generic-v1",
    supportLevel: "experimental",
    description:
      "Documented fallback JSONL adapter for custom agents, Cursor exports, or Google Antigravity normalized exports.",
    limitations: [
      "Does not read proprietary/undocumented local editor databases; expects normalized JSONL event lines.",
    ],
    detect: (text) => /"type"\s*:\s*"(?:tool_called|tool_result|test_finished|completion_claim)"/.test(text),
    parse: parseGenericJsonl,
  },
];

const customAdapters = new Map<string, TraceAdapter>();

/**
 * Register a custom in-process trace adapter.
 * GlitchMuseum never dynamically loads untrusted plugin files from disk.
 */
export function registerTraceAdapter(adapter: TraceAdapter): void {
  if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(adapter.id)) {
    throw new Error("Adapter ID must be lowercase alphanumeric with hyphens (2-48 chars).");
  }
  if (builtinAdapters.some((b) => b.id === adapter.id)) {
    throw new Error(`Cannot override built-in trace adapter "${adapter.id}".`);
  }
  customAdapters.set(adapter.id, adapter);
}

export function unregisterTraceAdapter(id: string): boolean {
  return customAdapters.delete(id);
}

export function listTraceAdapters(): readonly TraceAdapter[] {
  return [...builtinAdapters, ...customAdapters.values()];
}

export function detectTraceFormat(text: string): string | undefined {
  enforceSize(text);
  for (const adapter of listTraceAdapters()) {
    if (adapter.detect(text)) return adapter.id;
  }
  return undefined;
}

export function importUniversalTrace(
  text: string,
  exhibitId: string,
  format: string = "auto",
): UniversalImportResult {
  enforceSize(text);
  const resolvedFormat = format === "auto" ? detectTraceFormat(text) : format;
  if (!resolvedFormat) {
    throw new Error(
      "Could not auto-detect trace format. Specify an explicit format from: " +
        listTraceAdapters()
          .map((a) => a.id)
          .join(", "),
    );
  }
  const adapter = listTraceAdapters().find((a) => a.id === resolvedFormat);
  if (!adapter) {
    if (isTraceFormat(resolvedFormat)) {
      const preview = importTrace(text, resolvedFormat);
      return {
        fixture: buildObservedFixture(exhibitId, preview.events),
        provenance: {
          sourceFormat: resolvedFormat,
          formatVersion: "1.0.0",
          supportLevel: "verified-complete",
          reconstructedFields: ["event.id", "event.actor"],
          droppedFields: ["raw_payload"],
          warnings: [],
          records: preview.records,
          skippedRecords: preview.skippedRecords,
        },
      };
    }
    throw new Error(
      `Unknown trace format "${resolvedFormat}". Supported formats: ` +
        listTraceAdapters()
          .map((a) => a.id)
          .join(", "),
    );
  }
  return adapter.parse(text, exhibitId);
}
