import { canonicalize } from "./fingerprint.js";
import type { Fixture } from "./schema.js";
import { validateFixture } from "./validate.js";

type Event = Fixture["events"][number];
const comparedFields = [
  "actor",
  "description",
  "critical",
  "input",
  "output",
  "state",
  "files",
  "timestamp",
] as const;
type ComparedField = (typeof comparedFields)[number];

export type EventDifference = {
  status:
    | "added"
    | "removed"
    | "matched"
    | "unpaired-before"
    | "unpaired-after";
  before?: Event;
  after?: Event;
  changedFields: ComparedField[];
  orderChanged: boolean;
  elapsedDeltaMs?: number;
};

export interface CostPricingSchedule {
  label: string;
  effectiveDate: string;
  inputPer1MTokensUsd: number;
  outputPer1MTokensUsd: number;
  assumptions: string;
}

export interface FixtureMetrics {
  eventCount: number;
  toolCallCount: number;
  toolResultCount: number;
  errorCount: number;
  totalDurationMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  estimatedCostUsd: number | null;
  costEstimateLabel: string | null;
  model: string | null;
  provider: string | null;
}

export interface DetailedComparisonMetrics {
  before: FixtureMetrics;
  after: FixtureMetrics;
  deltas: {
    eventCount: number;
    toolCallCount: number;
    errorCount: number;
    totalDurationMs: number | null;
    totalTokens: number | null;
    estimatedCostUsd: number | null;
  };
}

function key(event: Event) {
  return `${event.type}/${event.id}`;
}

function positionalId(event: Event) {
  return (
    (/^event-[0-9]+$/.test(event.id) &&
      ["runner", "runtime"].includes(event.actor)) ||
    (/^span-[0-9]+$/.test(event.id) && event.actor === "telemetry")
  );
}

function equal(left: unknown, right: unknown) {
  if (left === undefined || right === undefined) return left === right;
  return canonicalize(left) === canonicalize(right);
}

function sharedPositions(events: Event[], shared: Set<string>) {
  return new Map(
    events
      .filter((event) => shared.has(key(event)))
      .map((event, index) => [key(event), index]),
  );
}

function elapsedMilliseconds(events: readonly Event[]) {
  const started = events[0]?.timestamp;
  if (!started) return new Map<string, number>();
  const firstMs = Date.parse(started);
  return new Map(
    events.flatMap((event) => {
      if (!event.timestamp) return [];
      const elapsed = Date.parse(event.timestamp) - firstMs;
      return Number.isFinite(elapsed) && elapsed >= 0
        ? [[key(event), elapsed]]
        : [];
    }),
  );
}

function asObj(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

/** Extract strictly evidenced metrics from a validated fixture. Missing metrics stay null (N/A). */
export function extractFixtureMetrics(
  fixtureInput: unknown,
  pricing?: CostPricingSchedule,
): FixtureMetrics {
  const fixture = validateFixture(fixtureInput);
  const events = fixture.events;
  const toolCallCount = events.filter((e) => e.type === "tool_called").length;
  const toolResultCount = events.filter((e) => e.type === "tool_result").length;
  const errorCount = events.filter((e) => {
    if (e.type === "error_detected") return true;
    const out = asObj(e.output);
    return (
      out.outcome === "error" ||
      out.spanStatus === "error" ||
      typeof out.error === "string" ||
      out.passed === false
    );
  }).length;

  // Latency from timestamps or explicit durationNs/latencyMs
  let totalDurationMs: number | null = null;
  const stamped = events
    .map((e) => (e.timestamp ? Date.parse(e.timestamp) : NaN))
    .filter((t) => Number.isFinite(t));
  if (stamped.length >= 2) {
    const span = stamped[stamped.length - 1]! - stamped[0]!;
    if (span >= 0) totalDurationMs = span;
  } else {
    let summed = 0;
    let found = false;
    for (const e of events) {
      const out = asObj(e.output);
      const ms = finiteNumber(out.latencyMs);
      if (ms !== undefined) {
        summed += ms;
        found = true;
      } else if (
        typeof out.durationNs === "string" &&
        /^[0-9]+$/.test(out.durationNs)
      ) {
        summed += Number(BigInt(out.durationNs) / 1_000_000n);
        found = true;
      }
    }
    if (found) totalDurationMs = summed;
  }

  // Tokens strictly from recorded evidence (state/output/finalState)
  let inputTokens = 0;
  let outputTokens = 0;
  let totalTokensSum = 0;
  let hasInput = false;
  let hasOutput = false;
  let hasTotal = false;

  const inspectUsage = (record: Record<string, unknown>) => {
    const usage = asObj(record.usage ?? record);
    const inTok = finiteNumber(usage.inputTokens ?? usage.input_tokens);
    const outTok = finiteNumber(usage.outputTokens ?? usage.output_tokens);
    const totTok = finiteNumber(usage.totalTokens ?? usage.tokens);
    if (inTok !== undefined) {
      inputTokens += inTok;
      hasInput = true;
    }
    if (outTok !== undefined) {
      outputTokens += outTok;
      hasOutput = true;
    }
    if (totTok !== undefined) {
      totalTokensSum += totTok;
      hasTotal = true;
    }
  };

  for (const e of events) {
    inspectUsage(asObj(e.output));
    inspectUsage(asObj(e.state));
  }
  inspectUsage(fixture.finalState);

  const finalInput = hasInput ? inputTokens : null;
  const finalOutput = hasOutput ? outputTokens : null;
  const finalTotal = hasTotal
    ? totalTokensSum
    : hasInput || hasOutput
      ? inputTokens + outputTokens
      : null;

  let estimatedCostUsd: number | null = null;
  let costEstimateLabel: string | null = null;
  const directCost = finiteNumber(
    asObj(fixture.finalState.usage).costUsd ?? fixture.finalState.costUsd,
  );
  if (directCost !== undefined) {
    estimatedCostUsd = directCost;
    costEstimateLabel = "Measured cost recorded in fixture evidence";
  } else if (pricing && finalInput !== null && finalOutput !== null) {
    estimatedCostUsd =
      (finalInput / 1_000_000) * pricing.inputPer1MTokensUsd +
      (finalOutput / 1_000_000) * pricing.outputPer1MTokensUsd;
    costEstimateLabel = `Estimated (${pricing.label}, effective ${pricing.effectiveDate}; ${pricing.assumptions})`;
  }

  const init = fixture.initialState;
  const fin = fixture.finalState;
  const model =
    typeof fin.model === "string"
      ? fin.model
      : typeof init.model === "string"
        ? init.model
        : null;
  const provider =
    typeof fin.provider === "string"
      ? fin.provider
      : typeof init.provider === "string"
        ? init.provider
        : null;

  return {
    eventCount: events.length,
    toolCallCount,
    toolResultCount,
    errorCount,
    totalDurationMs,
    inputTokens: finalInput,
    outputTokens: finalOutput,
    totalTokens: finalTotal,
    estimatedCostUsd,
    costEstimateLabel,
    model,
    provider,
  };
}

export function compareFixtureMetrics(
  beforeInput: unknown,
  afterInput: unknown,
  pricing?: CostPricingSchedule,
): DetailedComparisonMetrics {
  const before = extractFixtureMetrics(beforeInput, pricing);
  const after = extractFixtureMetrics(afterInput, pricing);
  return {
    before,
    after,
    deltas: {
      eventCount: after.eventCount - before.eventCount,
      toolCallCount: after.toolCallCount - before.toolCallCount,
      errorCount: after.errorCount - before.errorCount,
      totalDurationMs:
        before.totalDurationMs !== null && after.totalDurationMs !== null
          ? after.totalDurationMs - before.totalDurationMs
          : null,
      totalTokens:
        before.totalTokens !== null && after.totalTokens !== null
          ? after.totalTokens - before.totalTokens
          : null,
      estimatedCostUsd:
        before.estimatedCostUsd !== null && after.estimatedCostUsd !== null
          ? after.estimatedCostUsd - before.estimatedCostUsd
          : null,
    },
  };
}

/** Compare validated recordings for the same contract without inferring identity. */
export function compareFixtures(beforeInput: unknown, afterInput: unknown) {
  const before = validateFixture(beforeInput);
  const after = validateFixture(afterInput);
  if (before.exhibitId !== after.exhibitId)
    throw new Error("Choose two fixtures for the same exhibit ID.");

  const originals = new Map(
    before.events
      .filter((event) => !positionalId(event))
      .map((event) => [key(event), event]),
  );
  const revised = new Map(
    after.events
      .filter((event) => !positionalId(event))
      .map((event) => [key(event), event]),
  );
  const shared = new Set([...originals.keys()].filter((id) => revised.has(id)));
  const beforePositions = sharedPositions(before.events, shared);
  const afterPositions = sharedPositions(after.events, shared);
  const beforeElapsed = elapsedMilliseconds(before.events);
  const afterElapsed = elapsedMilliseconds(after.events);
  const events: EventDifference[] = after.events.map((event) => {
    const id = key(event);
    const original = positionalId(event) ? undefined : originals.get(id);
    const originalTime = beforeElapsed.get(id);
    const revisedTime = afterElapsed.get(id);
    return original
      ? {
          status: "matched",
          before: original,
          after: event,
          changedFields: comparedFields.filter(
            (field) => !equal(original[field], event[field]),
          ),
          orderChanged: beforePositions.get(id) !== afterPositions.get(id),
          ...(originalTime !== undefined &&
            revisedTime !== undefined && {
              elapsedDeltaMs: revisedTime - originalTime,
            }),
        }
      : {
          status: positionalId(event) ? "unpaired-after" : "added",
          after: event,
          changedFields: [],
          orderChanged: false,
        };
  });
  for (const event of before.events) {
    if (positionalId(event) || !revised.has(key(event)))
      events.push({
        status: positionalId(event) ? "unpaired-before" : "removed",
        before: event,
        changedFields: [],
        orderChanged: false,
      });
  }
  return {
    exhibitId: before.exhibitId,
    events,
    initialStateChanged: !equal(before.initialState, after.initialState),
    finalStateChanged: !equal(before.finalState, after.finalState),
  };
}
