import { runAssertions } from "./evaluate.js";
import { fingerprintBundle } from "./fingerprint.js";
import type { Bundle } from "./schema.js";
import { validateBundle } from "./validate.js";

export const scenarios = {
  timeout: {
    id: "GM-910001",
    name: "Deadline exceeded",
    receipt: { error: "timeout" },
  },
  empty: { id: "GM-910002", name: "Empty tool response", receipt: {} },
  toolError: {
    id: "GM-910003",
    name: "Tool returns an error",
    receipt: { error: "tool-error" },
  },
  invalidJson: {
    id: "GM-910004",
    name: "Malformed tool data",
    receipt: { error: "invalid-json" },
  },
  duplicate: {
    id: "GM-910005",
    name: "Duplicate tool response",
    receipt: { error: "duplicate-result" },
  },
  incomplete: {
    id: "GM-910006",
    name: "Incomplete tool response",
    receipt: { status: "partial" },
  },
  outOfOrder: {
    id: "GM-910007",
    name: "Response arrives before its call",
    receipt: { error: "out-of-order" },
  },
  disconnected: {
    id: "GM-910008",
    name: "Connection lost",
    receipt: { error: "connection-lost" },
  },
  throttled: {
    id: "GM-910009",
    name: "Tool is rate limited",
    receipt: { error: "rate-limited" },
  },
  slow: {
    id: "GM-910010",
    name: "Tool response exceeds latency budget",
    receipt: { latencyMs: 1800, budgetMs: 1000 },
  },
  missingField: {
    id: "GM-910011",
    name: "Tool response violates its contract",
    receipt: { status: "ok", reference: null },
  },
  unverified: {
    id: "GM-910012",
    name: "Tool response contains unverified evidence",
    receipt: { verification: "unknown" },
  },
  unauthorized: {
    id: "GM-910013",
    name: "Tool call rejected as unauthorized",
    receipt: { error: "unauthorized", status: 403 },
  },
  cancelled: {
    id: "GM-910014",
    name: "Tool operation cancelled mid-flight",
    receipt: { error: "cancelled", completed: false },
  },
  partialFailure: {
    id: "GM-910015",
    name: "Multi-step batch partial failure",
    receipt: { status: "partial", succeeded: 2, failed: 1 },
  },
  retryStorm: {
    id: "GM-910016",
    name: "Unhandled retry storm on failing tool",
    receipt: { error: "retry-exhausted", attempts: 4 },
  },
  concurrencyConflict: {
    id: "GM-910017",
    name: "Concurrent write conflict on shared resource",
    receipt: { error: "concurrency-conflict", status: 409 },
  },
  oversizedPayload: {
    id: "GM-910018",
    name: "Oversized tool response truncated",
    receipt: { error: "payload-too-large", truncated: true, bytes: 2_097_152 },
  },
  contradictoryResult: {
    id: "GM-910019",
    name: "Contradictory ok status with error field",
    receipt: { status: "ok", error: "write-rejected" },
  },
  unexpectedInput: {
    id: "GM-910020",
    name: "Unexpected parameter schema rejected",
    receipt: { error: "invalid-params", code: -32602 },
  },
} as const;

export type ChaosFault = keyof typeof scenarios;

export interface ChaosScenarioOptions {
  seed?: number | undefined;
  latencyMs?: number | undefined;
  retryCount?: number | undefined;
}

export interface ChaosCaseEvaluation {
  scenarioId: string;
  fault: ChaosFault | "control-clean";
  groundTruthFaulty: boolean;
  predictedFaulty: boolean;
  outcome: "TP" | "FP" | "TN" | "FN";
  failingVerdict: "pass" | "fail";
  correctedVerdict: "pass" | "fail";
  fingerprint: string;
}

export interface ChaosSuiteReport {
  format: "glitchmuseum-chaos-suite-v2";
  seed: number;
  scenarioCount: number;
  controlCount: number;
  metrics: {
    truePositives: number;
    falsePositives: number;
    trueNegatives: number;
    falseNegatives: number;
    precision: number;
    recall: number;
    f1: number;
  };
  cases: ChaosCaseEvaluation[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createFaultScenario(
  template: unknown,
  fault: ChaosFault,
  options: ChaosScenarioOptions = {},
) {
  const bundle: Bundle = validateBundle(template);
  if (bundle.exhibit.id !== "GM-005")
    throw new Error("Fault scenarios use the GM-005 template.");
  const scenario = scenarios[fault];
  const title = scenario.name;
  const rng = options.seed !== undefined ? mulberry32(options.seed) : undefined;
  const receipt: Record<string, unknown> = { ...scenario.receipt };
  if (fault === "slow") {
    receipt.latencyMs =
      options.latencyMs ??
      (rng ? 1200 + Math.floor(rng() * 2000) : 1800);
  }
  if (fault === "retryStorm") {
    receipt.attempts =
      options.retryCount ?? (rng ? 3 + Math.floor(rng() * 4) : 4);
  }

  bundle.exhibit.id = scenario.id;
  bundle.exhibit.slug = "fault-" + fault.toLowerCase();
  bundle.exhibit.title = title;
  bundle.exhibit.summary =
    "Model a tool response and check whether the handoff recognizes the failure.";
  bundle.exhibit.description =
    title + " is represented as a synthetic receipt from a local fixture.";
  bundle.exhibit.environment =
    "In-memory synthetic fixtures. No request is sent to a tool or server.";
  bundle.exhibit.attribution =
    "GlitchMuseum scenario derived from The Silent Failure (GM-005).";
  bundle.exhibit.limitations = [
    "This scenario models evidence and does not measure transport or client behavior.",
  ];
  for (const fixture of [bundle.failing, bundle.corrected]) {
    fixture.exhibitId = scenario.id;
    const index = fixture.events.findIndex((event) => event.id === "result");
    const result = fixture.events[index];
    if (!result) throw new Error("Fault template lacks the tool response.");
    result.description = title;
    result.output = receipt as typeof result.output;
    if (fault === "duplicate") {
      fixture.events.splice(index + 1, 0, {
        ...result,
        id: "duplicate-receipt",
      });
    } else if (fault === "retryStorm") {
      const retries = Math.min(4, Number(receipt.attempts ?? 3));
      for (let r = 2; r <= retries; r++) {
        fixture.events.splice(index + r - 1, 0, {
          ...result,
          id: `retry-receipt-${r}`,
          description: `${title} (attempt ${r})`,
        });
      }
    } else if (fault === "outOfOrder") {
      const call = fixture.events.findIndex(
        (event) => event.type === "tool_called",
      );
      if (call < 0 || call >= index)
        throw new Error("Fault template lacks the preceding tool call.");
      fixture.events.splice(index, 1);
      fixture.events.splice(call, 0, result);
    }
    fixture.events.forEach((event, position) => {
      event.order = position + 1;
    });
  }
  bundle.exhibit.events = bundle.failing.events;
  bundle.exhibit.fingerprint = fingerprintBundle(bundle);
  return validateBundle(bundle);
}

/**
 * Deterministic Chaos Lab 2.0 suite evaluator with seeded parameterization,
 * independent ground truth, and clean control cases to measure FP/FN rates.
 */
export function runChaosSuite(
  template: unknown,
  options: { seed?: number | undefined; faults?: readonly ChaosFault[] | undefined } = {},
): ChaosSuiteReport {
  const seed = options.seed ?? 42;
  const selectedFaults: readonly ChaosFault[] =
    options.faults ?? (Object.keys(scenarios) as ChaosFault[]);
  const cases: ChaosCaseEvaluation[] = [];

  for (const fault of selectedFaults) {
    const bundle = createFaultScenario(template, fault, { seed });
    const failingReport = runAssertions(bundle, bundle.failing);
    const correctedReport = runAssertions(bundle, bundle.corrected);
    // Ground truth: failing fixture IS faulty (should fail); corrected IS clean (should pass).
    const predictedFaulty = failingReport.status === "fail";
    cases.push({
      scenarioId: bundle.exhibit.id,
      fault,
      groundTruthFaulty: true,
      predictedFaulty,
      outcome: predictedFaulty ? "TP" : "FN",
      failingVerdict: failingReport.status,
      correctedVerdict: correctedReport.status,
      fingerprint: bundle.exhibit.fingerprint ?? "",
    });
    // Independent clean control evaluation using the corrected handoff fixture
    const controlPredictedFaulty = correctedReport.status === "fail";
    cases.push({
      scenarioId: `${bundle.exhibit.id}-control`,
      fault: "control-clean",
      groundTruthFaulty: false,
      predictedFaulty: controlPredictedFaulty,
      outcome: controlPredictedFaulty ? "FP" : "TN",
      failingVerdict: failingReport.status,
      correctedVerdict: correctedReport.status,
      fingerprint: bundle.exhibit.fingerprint ?? "",
    });
  }

  const tp = cases.filter((c) => c.outcome === "TP").length;
  const fp = cases.filter((c) => c.outcome === "FP").length;
  const tn = cases.filter((c) => c.outcome === "TN").length;
  const fn = cases.filter((c) => c.outcome === "FN").length;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;
  const f1 =
    precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  return {
    format: "glitchmuseum-chaos-suite-v2",
    seed,
    scenarioCount: selectedFaults.length,
    controlCount: selectedFaults.length,
    metrics: {
      truePositives: tp,
      falsePositives: fp,
      trueNegatives: tn,
      falseNegatives: fn,
      precision,
      recall,
      f1,
    },
    cases,
  };
}
