# Plugin & Trace Adapter Extension Guide

GlitchMuseum v0.4.0 exposes a lightweight, type-safe in-process adapter API in `glitchmuseum-core` so external tools (including AgentClash, EvalView, and custom agent harnesses) can reuse GlitchSpec contracts without adopting a heavy plugin runtime.

## Security Model

- GlitchMuseum **never** auto-discovers or dynamically `import()`s untrusted plugin files from disk.
- Adapters are explicitly registered in-process by host code via `registerTraceAdapter`.
- Built-in adapter IDs cannot be overwritten.
- Every adapter output is validated through `validateFixture` and bounded by `maxJsonBytes` (1 MiB).

## Implementing a Custom Adapter

```ts
import {
  importUniversalTrace,
  registerTraceAdapter,
  validateFixture,
  type TraceAdapter,
} from "glitchmuseum-core";

const myHarnessAdapter: TraceAdapter = {
  id: "my-harness-v1",
  name: "My Agent Harness",
  formatVersion: "1.0.0",
  supportLevel: "experimental",
  description: "Converts My Harness JSON logs into GlitchSpec observed fixtures.",
  limitations: ["Drops prompt text and raw arguments."],
  detect(text) {
    return text.includes('"harness":"my-harness"');
  },
  parse(text, exhibitId) {
    const raw = JSON.parse(text) as { calls: { ok: boolean }[] };
    const events = raw.calls.flatMap((call, idx) => [
      {
        id: `event-${idx * 2 + 1}`,
        order: idx * 2 + 1,
        type: "tool_called" as const,
        actor: "runtime",
        description: "Harness tool called.",
        output: { call: `call-${idx + 1}` },
      },
      {
        id: `event-${idx * 2 + 2}`,
        order: idx * 2 + 2,
        type: "tool_result" as const,
        actor: "runtime",
        description: "Harness tool finished.",
        output: { call: `call-${idx + 1}`, outcome: call.ok ? "ok" : "error" },
      },
    ]);
    return {
      fixture: validateFixture({
        schemaVersion: "1.0.0",
        exhibitId,
        mode: "observed",
        initialState: {},
        events,
        finalState: {},
      }),
      provenance: {
        sourceFormat: "my-harness-v1",
        formatVersion: "1.0.0",
        supportLevel: "experimental",
        reconstructedFields: ["event.id", "event.actor"],
        droppedFields: ["raw_args"],
        warnings: [],
        records: raw.calls.length,
        skippedRecords: 0,
      },
    };
  },
};

registerTraceAdapter(myHarnessAdapter);
const imported = importUniversalTrace('{"harness":"my-harness","calls":[{"ok":true}]}', "GM-900500", "auto");
```

See [examples/interop-adapter/](../examples/interop-adapter/) for a complete runnable script covering EvalView, AgentClash, and custom adapters.
