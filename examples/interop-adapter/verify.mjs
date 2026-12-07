import {
  analyzeFixtureAnomalies,
  importUniversalTrace,
  registerTraceAdapter,
  synthesizeRegressionContract,
  unregisterTraceAdapter,
  validateFixture,
} from "../../packages/core/dist/index.js";

// 1. Import an EvalView-style failing trace and synthesize a verified GlitchSpec contract
const evalViewTrace = JSON.stringify({
  steps: [
    { tool: "fetch_schema", status: "ok", latency_ms: 35, tokens: 140 },
    { tool: "apply_migration", status: "error", latency_ms: 90, tokens: 210 },
  ],
});
const ev = importUniversalTrace(evalViewTrace, "GM-900601", "auto");
const evSynth = synthesizeRegressionContract(ev.fixture, {
  exhibitId: "GM-900601",
});

// 2. Import an AgentClash-style run trace and run Sentinel anomaly analysis
const agentClashRun = JSON.stringify({
  events: [
    { kind: "tool_call", tool: "run_tests" },
    { kind: "tool_result", status: "error", duration_ms: 420 },
    { kind: "run_completed" },
  ],
});
const ac = importUniversalTrace(agentClashRun, "GM-900602", "auto");
const acAnalysis = analyzeFixtureAnomalies(ac.fixture);

// 3. Register a custom in-process adapter
registerTraceAdapter({
  id: "example-custom-v1",
  name: "Example Custom Harness",
  formatVersion: "1.0.0",
  supportLevel: "experimental",
  description: "Minimal custom harness adapter.",
  limitations: ["Demo only."],
  detect: (text) => text.startsWith("EXAMPLE_V1:"),
  parse: (_text, exhibitId) => ({
    fixture: validateFixture({
      schemaVersion: "1.0.0",
      exhibitId,
      mode: "observed",
      initialState: {},
      events: [
        {
          id: "event-1",
          order: 1,
          type: "tool_result",
          actor: "runtime",
          description: "Custom tool completed.",
          output: { call: "call-1", outcome: "ok" },
        },
      ],
      finalState: {},
    }),
    provenance: {
      sourceFormat: "example-custom-v1",
      formatVersion: "1.0.0",
      supportLevel: "experimental",
      reconstructedFields: ["event.id"],
      droppedFields: [],
      warnings: [],
      records: 1,
      skippedRecords: 0,
    },
  }),
});
const custom = importUniversalTrace("EXAMPLE_V1:ok", "GM-900603", "auto");
unregisterTraceAdapter("example-custom-v1");

console.log(
  JSON.stringify(
    {
      evalView: {
        format: ev.provenance.sourceFormat,
        proofValid: evSynth.verification.proofValid,
        rules: evSynth.rules.length,
      },
      agentClash: {
        format: ac.provenance.sourceFormat,
        anomalies: acAnalysis.anomalies.map((a) => a.category),
      },
      custom: {
        format: custom.provenance.sourceFormat,
        events: custom.fixture.events.length,
      },
    },
    null,
    2,
  ),
);
