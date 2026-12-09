import { runAssertions } from "./evaluate.js";
import { validateBundle, validateFixture } from "./validate.js";
import type { Assertion, Fixture } from "./schema.js";
import {
  compareFixtureMetrics,
  compareFixtures,
  type CostPricingSchedule,
} from "./compare.js";

export function compareEvidence(
  before: unknown,
  after: unknown,
  contract?: unknown,
) {
  const difference = compareFixtures(before, after);
  const assessment =
    contract === undefined ? undefined : compareChecks(contract, before, after);
  return {
    format: "glitchmuseum-comparison-summary-v1",
    match: "stable-id-and-type-within-exhibit",
    exhibitId: difference.exhibitId,
    initialStateChanged: difference.initialStateChanged,
    finalStateChanged: difference.finalStateChanged,
    events: difference.events.flatMap((item) => {
      const status =
        item.status !== "matched"
          ? item.status
          : item.changedFields.length
            ? "changed"
            : item.orderChanged
              ? "reordered"
              : undefined;
      if (!status) return [];
      return [
        {
          status,
          type: (item.after ?? item.before)?.type,
          beforeOrder: item.before?.order ?? null,
          afterOrder: item.after?.order ?? null,
          changedFields: item.changedFields,
          orderChanged: item.orderChanged,
        },
      ];
    }),
    ...(assessment && { assessment }),
  };
}

export function compareChecks(
  contract: unknown,
  before: unknown,
  after: unknown,
) {
  const bundle = validateBundle(contract);
  const original = runAssertions(bundle, before);
  const revised = runAssertions(bundle, after);
  const revisedById = new Map(
    revised.results.map((result) => [result.id, result]),
  );
  return {
    before: original.status,
    after: revised.status,
    checks: original.results.map(({ id, operator, passed }) => ({
      id,
      operator,
      before: passed,
      after: revisedById.get(id)!.passed,
    })),
  };
}

const receiptTypes = ["test_finished", "tool_result"] as const;

export function suggestEvidenceChecks(
  beforeInput: unknown,
  afterInput: unknown,
) {
  const before = validateFixture(beforeInput);
  const after = validateFixture(afterInput);
  if (before.exhibitId !== after.exhibitId)
    throw new Error("Choose two fixtures for the same exhibit ID.");
  const suggestions: { reason: string; assertion: Assertion }[] = [];
  for (const type of receiptTypes) {
    const count = (fixture: Fixture) =>
      fixture.events.filter((event) => event.type === type).length;
    const beforeCount = count(before);
    const afterCount = count(after);
    if (beforeCount === 0 && afterCount > 0) {
      suggestions.push({
        reason: `The ${type} receipt is absent before and present after.`,
        assertion: {
          id: `require-${type}`,
          description: "A recorded result exists",
          op: "eventExists",
          event: { type },
        },
      });
    }
  }

  for (const type of ["tool_called", "tool_result"] as const) {
    const count = (fixture: Fixture) =>
      fixture.events.filter((event) => event.type === type).length;
    if (count(before) > 1 && count(after) === 1) {
      suggestions.push({
        reason: `The corrected evidence records one ${type} event instead of several. Check whether this task permits parallel calls or retries.`,
        assertion: {
          id: `limit-${type}`,
          description: "At most one event of this type is recorded",
          op: "countAtMost",
          event: { type },
          count: 1,
        },
      });
    }
  }

  const errorSelector = {
    type: "tool_result",
    where: { path: ["output", "outcome"], value: "error" },
  } as const;
  const hasError = (fixture: Fixture) =>
    fixture.events.some(
      ({ type, output }) =>
        type === errorSelector.type &&
        output !== null &&
        typeof output === "object" &&
        !Array.isArray(output) &&
        output.outcome === errorSelector.where.value,
    );
  if (hasError(before) && !hasError(after)) {
    suggestions.push({
      reason: "An explicitly recorded error appears only in the first trace.",
      assertion: {
        id: "forbid-result-error",
        description: "No recorded result has an explicit error outcome",
        op: "eventAbsent",
        event: {
          type: errorSelector.type,
          where: { path: [...errorSelector.where.path], value: "error" },
        },
      },
    });
  }

  const toolBeforeCompletion = (fixture: Fixture) => {
    const results = fixture.events.filter(({ type }) => type === "tool_result");
    const completion = fixture.events.find(
      ({ type }) => type === "completion_claim",
    );
    return completion && results.length
      ? results.every((event) => event.order < completion.order)
      : undefined;
  };
  if (toolBeforeCompletion(before) === false && toolBeforeCompletion(after)) {
    suggestions.push({
      reason:
        "Only the corrected timeline records every tool result before the first completion claim.",
      assertion: {
        id: "result-before-completion",
        description: "Tool results precede any completion claim",
        op: "eventOrder",
        before: { type: "tool_result" },
        after: { type: "completion_claim" },
      },
    });
  }
  return suggestions;
}

export type DiffDirection = "improved" | "regressed" | "mixed" | "unchanged";

/** Agent Diff 2.0: privacy-safe comparison summary with direction, transitions, and strictly evidenced metrics. */
export function compareEvidenceDetailed(
  before: unknown,
  after: unknown,
  options: {
    contract?: unknown | undefined;
    pricing?: CostPricingSchedule | undefined;
  } = {},
) {
  const base = compareEvidence(before, after, options.contract);
  const metrics = compareFixtureMetrics(before, after, options.pricing);

  let fixedChecks = 0;
  let regressedChecks = 0;
  let direction: DiffDirection = "unchanged";

  if (base.assessment) {
    for (const check of base.assessment.checks) {
      if (!check.before && check.after) fixedChecks += 1;
      if (check.before && !check.after) regressedChecks += 1;
    }
    if (fixedChecks > 0 && regressedChecks === 0) direction = "improved";
    else if (regressedChecks > 0 && fixedChecks === 0) direction = "regressed";
    else if (fixedChecks > 0 && regressedChecks > 0) direction = "mixed";
  } else if (metrics.deltas.errorCount < 0) {
    direction = "improved";
  } else if (metrics.deltas.errorCount > 0) {
    direction = "regressed";
  } else if (base.events.length > 0 || base.finalStateChanged) {
    direction = "mixed";
  }

  return {
    format: "glitchmuseum-comparison-v2" as const,
    direction,
    exhibitId: base.exhibitId,
    initialStateChanged: base.initialStateChanged,
    finalStateChanged: base.finalStateChanged,
    summary: {
      eventDifferences: base.events.length,
      fixedChecks,
      regressedChecks,
      errorDelta: metrics.deltas.errorCount,
      toolCallDelta: metrics.deltas.toolCallCount,
    },
    metrics,
    events: base.events,
    ...(base.assessment && {
      assessment: {
        before: base.assessment.before,
        after: base.assessment.after,
        checks: base.assessment.checks.map((c, index) => ({
          number: index + 1,
          operator: c.operator,
          before: c.before,
          after: c.after,
        })),
      },
    }),
  };
}
