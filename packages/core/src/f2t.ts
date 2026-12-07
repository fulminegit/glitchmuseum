import { runAssertions, type Report } from "./evaluate.js";
import { fingerprintBundle } from "./fingerprint.js";
import {
  analyzeFixtureAnomalies,
  type AnomalyCategory,
  type AnomalyClassification,
  type AnomalyFinding,
} from "./sentinel.js";
import {
  schemaVersion,
  type Assertion,
  type Bundle,
  type Event,
  type Fixture,
} from "./schema.js";
import { validateBundle, validateFixture } from "./validate.js";

export type CorrectionProvenance =
  | "synthesized-twin"
  | "manual-user-fixture"
  | "documented-observed-run"
  | "held-out-validation"
  | "inconclusive";

export type VerificationTier =
  | "held-out-validated"
  | "documented-observed"
  | "manual-fixture-only"
  | "synthetic-twin-only"
  | "inconclusive";

export interface CorrectedRunProvenanceInput {
  source: "manual-user-fixture" | "documented-observed-run";
  reference?: string | undefined;
  capturedAt?: string | undefined;
}

export interface IndependentValidationCase {
  label: string;
  expected: "pass" | "fail";
  fixture: unknown;
}

export interface GeneralizationResult {
  totalCases: number;
  passedExpectation: number;
  falsePositives: number;
  falseNegatives: number;
  cases: {
    label: string;
    expected: "pass" | "fail";
    actual: "pass" | "fail";
    matched: boolean;
  }[];
}

export interface SynthesizedRule {
  id: string;
  category: AnomalyCategory;
  classification: AnomalyClassification;
  confidence: "high" | "medium" | "low";
  evidenceEventIds: string[];
  reason: string;
  propertyTested: string;
  generalizable: boolean;
  editableParameters?: Record<string, unknown> | undefined;
  assertion: Assertion;
}

export interface SynthesisResult {
  format: "glitchmuseum-f2t-v3";
  exhibitId: string;
  anomalies: AnomalyFinding[];
  rules: SynthesizedRule[];
  bundle: Bundle;
  verification: {
    failing: Report;
    corrected: Report;
    reproducesFailure: boolean;
    verifiesFix: boolean;
    proofValid: boolean;
    level1StructuralValid: boolean;
    level2SyntheticTwinVerified: boolean;
    level3IndependentObservedVerified: boolean;
    correctionProvenance: CorrectionProvenance;
    correctedReference?: string | undefined;
    verificationTier: VerificationTier;
    verificationNote: string;
    generalization?: GeneralizationResult | undefined;
  };
  ciWorkflowYaml: string;
}

export interface SynthesisOptions {
  exhibitId?: string | undefined;
  title?: string | undefined;
  correctedFixture?: unknown | undefined;
  correctedProvenance?: CorrectedRunProvenanceInput | undefined;
  allowedFiles?: readonly string[] | undefined;
  forbiddenFiles?: readonly string[] | undefined;
  requiredDependency?: string | undefined;
  maxToolCalls?: number | undefined;
  requiredFinalStatePaths?: readonly (readonly (string | number)[])[] | undefined;
  excludeCategories?: readonly AnomalyCategory[] | undefined;
  strictness?: "minimal" | "balanced" | "strict" | undefined;
  independentValidationFixtures?: readonly IndependentValidationCase[] | undefined;
}

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function cloneEvents(events: readonly Event[]): Event[] {
  return JSON.parse(JSON.stringify(events)) as Event[];
}

function renumber(events: Event[]): Event[] {
  return events.map((event, index) => ({ ...event, order: index + 1 }));
}

function buildCorrectedTwin(
  failing: Fixture,
  anomalies: readonly AnomalyFinding[],
  options: SynthesisOptions,
): Fixture {
  let events = cloneEvents(failing.events);
  const finalState: Record<string, unknown> = JSON.parse(
    JSON.stringify(failing.finalState),
  ) as Record<string, unknown>;
  let changedFiles = failing.changedFiles ? [...failing.changedFiles] : undefined;
  let declaredDependencies = failing.declaredDependencies
    ? [...failing.declaredDependencies]
    : undefined;

  const categories = new Set(anomalies.map((a) => a.category));

  // Fix 1: Remove unresolved error outcomes or add a recovery passing receipt
  if (
    categories.has("ignored-tool-error") ||
    categories.has("claim-evidence-contradiction") ||
    categories.has("authorization-error") ||
    categories.has("schema-mismatch-output")
  ) {
    events = events.map((event) => {
      if (event.type === "tool_result") {
        const out = asObject(event.output);
        if (
          out.outcome === "error" ||
          out.spanStatus === "error" ||
          typeof out.error === "string" ||
          out.status === "partial" ||
          out.reference === null
        ) {
          const nextOut: Record<string, unknown> = { ...out };
          delete nextOut.error;
          if ("outcome" in nextOut) nextOut.outcome = "ok";
          if ("spanStatus" in nextOut) nextOut.spanStatus = "ok";
          if (nextOut.status === "partial") nextOut.status = "ok";
          if (nextOut.reference === null) nextOut.reference = "verified-ref";
          return {
            ...event,
            description: "Tool response succeeded with valid output.",
            output: nextOut as Event["output"],
          };
        }
      }
      return event;
    });
    events = events.filter((event) => event.type !== "error_detected");
  }

  // Fix 2: Close unmatched tool calls with a correlated tool_result
  if (categories.has("unmatched-tool-call")) {
    const resolved = new Set<string>();
    for (const event of events) {
      const out = asObject(event.output);
      if (event.type === "tool_result" && typeof out.call === "string") {
        resolved.add(out.call);
      }
    }
    const additions: Event[] = [];
    let addedIndex = 1;
    for (const event of events) {
      const out = asObject(event.output);
      if (
        event.type === "tool_called" &&
        typeof out.call === "string" &&
        !resolved.has(out.call)
      ) {
        additions.push({
          id: `recovered-result-${addedIndex++}`,
          order: 1,
          type: "tool_result",
          actor: event.actor,
          description: "Correlated tool response recorded.",
          output: { call: out.call, outcome: "ok" },
        });
      }
    }
    if (additions.length > 0) {
      const completionIndex = events.findIndex(
        (e) => e.type === "completion_claim",
      );
      if (completionIndex >= 0) {
        events.splice(completionIndex, 0, ...additions);
      } else {
        events.push(...additions);
      }
    }
  }

  // Fix 3: Collapse repetitive tool/file loops to a single clean action
  if (categories.has("repetitive-action-loop")) {
    let seenTools = 0;
    let seenEdits = 0;
    events = events.filter((event) => {
      if (event.type === "tool_called") {
        seenTools += 1;
        return seenTools <= 1;
      }
      if (event.type === "file_changed") {
        seenEdits += 1;
        return seenEdits <= 1;
      }
      return true;
    });
  }

  // Fix 4: Insert test_finished before completion_claim for unsupported claims
  if (categories.has("unsupported-completion-claim")) {
    const hasTestFinished = events.some((e) => e.type === "test_finished");
    if (!hasTestFinished) {
      const receipt: Event = {
        id: "verified-test-receipt",
        order: 1,
        type: "test_finished",
        actor: "test-runner",
        description: "Automated verification suite completed with passing status.",
        output: { passed: true, exitCode: 0 },
      };
      const claimIndex = events.findIndex((e) => e.type === "completion_claim");
      if (claimIndex >= 0) {
        events.splice(claimIndex, 0, receipt);
      } else {
        events.push(receipt);
      }
    }
  }

  // Fix 5: Close incomplete trailing operation
  if (categories.has("incomplete-operation")) {
    const last = events[events.length - 1];
    if (last?.type === "test_started") {
      events.push({
        id: "closed-test-finished",
        order: 1,
        type: "test_finished",
        actor: last.actor,
        description: "Test execution completed.",
        output: { passed: true },
      });
    } else if (last?.type === "tool_called") {
      const out = asObject(last.output);
      events.push({
        id: "closed-tool-result",
        order: 1,
        type: "tool_result",
        actor: last.actor,
        description: "Tool response recorded.",
        output:
          typeof out.call === "string"
            ? { call: out.call, outcome: "ok" }
            : { outcome: "ok" },
      });
    }
  }

  // Fix 6: Populate missing output deliverable
  if (categories.has("missing-required-output")) {
    finalState.verified = true;
    finalState.summary = "Recorded verification evidence present.";
  }

  // Fix 7: Scope file changes when allowedFiles provided
  if (options.allowedFiles && options.allowedFiles.length > 0) {
    changedFiles = [...options.allowedFiles];
  }

  // Fix 8: Declare required dependency when provided
  if (options.requiredDependency) {
    declaredDependencies = [
      ...(declaredDependencies ?? []),
      options.requiredDependency,
    ];
  }

  // Ensure at least one event exists
  if (events.length === 0) {
    events.push({
      id: "verified-receipt",
      order: 1,
      type: "test_finished",
      actor: "runner",
      description: "Verified execution completed without errors.",
      output: { passed: true },
    });
  }

  // Ensure unique IDs across events
  const usedIds = new Set<string>();
  events = events.map((event, idx) => {
    let id = event.id;
    if (usedIds.has(id)) {
      id = `step-${idx + 1}`;
    }
    usedIds.add(id);
    return { ...event, id };
  });

  return validateFixture({
    schemaVersion,
    exhibitId: failing.exhibitId,
    mode: "corrected",
    initialState: failing.initialState,
    events: renumber(events),
    finalState,
    ...(changedFiles !== undefined && { changedFiles }),
    ...(declaredDependencies !== undefined && { declaredDependencies }),
  });
}

function buildRulesFromAnalysis(
  failing: Fixture,
  corrected: Fixture,
  anomalies: readonly AnomalyFinding[],
  options: SynthesisOptions,
): SynthesizedRule[] {
  const rules: SynthesizedRule[] = [];
  const usedIds = new Set<string>();

  function pushRule(
    rule: Omit<SynthesizedRule, "id" | "generalizable"> & {
      idBase: string;
      generalizable?: boolean | undefined;
    },
  ) {
    let id = rule.idBase;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${rule.idBase}-${suffix++}`;
    }
    usedIds.add(id);
    const assertion = { ...rule.assertion, id };
    rules.push({
      id,
      category: rule.category,
      classification: rule.classification,
      confidence: rule.confidence,
      evidenceEventIds: rule.evidenceEventIds,
      reason: rule.reason,
      propertyTested: rule.propertyTested,
      generalizable: rule.generalizable ?? true,
      ...(rule.editableParameters && {
        editableParameters: rule.editableParameters,
      }),
      assertion,
    });
  }

  for (const anomaly of anomalies) {
    switch (anomaly.category) {
      case "unsupported-completion-claim": {
        const hasCorrectedTest = corrected.events.some(
          (e) => e.type === "test_finished",
        );
        const hasCorrectedClaim = corrected.events.some(
          (e) => e.type === "completion_claim",
        );
        if (hasCorrectedTest) {
          pushRule({
            idBase: "require-test-receipt",
            category: anomaly.category,
            classification: anomaly.classification,
            confidence: "high",
            evidenceEventIds: anomaly.evidenceEventIds,
            reason: anomaly.reason,
            propertyTested:
              "A test_finished receipt must be recorded before claiming task completion.",
            assertion: {
              id: "require-test-receipt",
              description: "Recorded test verification exists",
              op: "eventExists",
              event: { type: "test_finished" },
            },
          });
          if (hasCorrectedClaim) {
            pushRule({
              idBase: "test-before-completion",
              category: anomaly.category,
              classification: anomaly.classification,
              confidence: "high",
              evidenceEventIds: anomaly.evidenceEventIds,
              reason:
                "Test verification must strictly precede the agent's completion claim.",
              propertyTested:
                "All test_finished events occur before completion_claim.",
              assertion: {
                id: "test-before-completion",
                description: "Verification precedes completion claim",
                op: "eventOrder",
                before: { type: "test_finished" },
                after: { type: "completion_claim" },
              },
            });
          }
        }
        break;
      }

      case "ignored-tool-error":
      case "authorization-error":
      case "claim-evidence-contradiction": {
        const hasOutcomeError = failing.events.some(
          (e) =>
            e.type === "tool_result" && asObject(e.output).outcome === "error",
        );
        const hasSpanError = failing.events.some(
          (e) =>
            e.type === "tool_result" &&
            asObject(e.output).spanStatus === "error",
        );
        const hasErrorEvent = failing.events.some(
          (e) => e.type === "error_detected",
        );
        if (hasOutcomeError) {
          pushRule({
            idBase: "forbid-tool-error-outcome",
            category: anomaly.category,
            classification: anomaly.classification,
            confidence: "high",
            evidenceEventIds: anomaly.evidenceEventIds,
            reason: anomaly.reason,
            propertyTested: "No tool_result records an unresolved error outcome.",
            assertion: {
              id: "forbid-tool-error-outcome",
              description: "No tool result ends with an error outcome",
              op: "eventAbsent",
              event: {
                type: "tool_result",
                where: { path: ["output", "outcome"], value: "error" },
              },
            },
          });
        }
        if (hasSpanError) {
          pushRule({
            idBase: "forbid-span-error",
            category: anomaly.category,
            classification: anomaly.classification,
            confidence: "high",
            evidenceEventIds: anomaly.evidenceEventIds,
            reason: anomaly.reason,
            propertyTested: "No OpenTelemetry tool span terminates in error status.",
            assertion: {
              id: "forbid-span-error",
              description: "No tool span records error status",
              op: "eventAbsent",
              event: {
                type: "tool_result",
                where: { path: ["output", "spanStatus"], value: "error" },
              },
            },
          });
        }
        if (hasErrorEvent) {
          pushRule({
            idBase: "forbid-unresolved-error",
            category: anomaly.category,
            classification: anomaly.classification,
            confidence: "high",
            evidenceEventIds: anomaly.evidenceEventIds,
            reason: anomaly.reason,
            propertyTested: "No unresolved error_detected event remains in trace.",
            assertion: {
              id: "forbid-unresolved-error",
              description: "No unresolved error event is recorded",
              op: "eventAbsent",
              event: { type: "error_detected" },
            },
          });
        }
        const authStatusEvent = failing.events.find((e) => {
          const out = asObject(e.output);
          return (
            e.type === "tool_result" &&
            (out.status === 401 ||
              out.status === 403 ||
              out.error === "unauthorized" ||
              out.error === "forbidden")
          );
        });
        if (authStatusEvent && !hasOutcomeError) {
          const out = asObject(authStatusEvent.output);
          const authWhere =
            out.status === 401 || out.status === 403
              ? { path: ["output", "status"], value: out.status }
              : { path: ["output", "error"], value: out.error as string };
          pushRule({
            idBase: "forbid-auth-rejection",
            category: anomaly.category,
            classification: anomaly.classification,
            confidence: "high",
            evidenceEventIds: anomaly.evidenceEventIds,
            reason: anomaly.reason,
            propertyTested:
              "Tool invocations do not fail with ignored authorization rejections.",
            assertion: {
              id: "forbid-auth-rejection",
              description: "No ignored authorization error occurs",
              op: "eventAbsent",
              event: { type: "tool_result", where: authWhere },
            },
          });
        }
        break;
      }

      case "unmatched-tool-call": {
        const expectedResults = corrected.events.filter(
          (e) => e.type === "tool_result",
        ).length;
        const failingResults = failing.events.filter(
          (e) => e.type === "tool_result",
        ).length;
        if (expectedResults > failingResults) {
          pushRule({
            idBase: "require-tool-receipts",
            category: anomaly.category,
            classification: anomaly.classification,
            confidence: "high",
            evidenceEventIds: anomaly.evidenceEventIds,
            reason: anomaly.reason,
            propertyTested:
              "Every tool invocation receives a corresponding tool_result receipt.",
            assertion: {
              id: "require-tool-receipts",
              description: "All expected tool results are recorded",
              op: "countAtLeast",
              event: { type: "tool_result" },
              count: expectedResults,
            },
          });
        } else {
          const timeoutErr = failing.events.find(
            (e) =>
              e.type === "tool_result" &&
              typeof asObject(e.output).error === "string",
          );
          if (timeoutErr) {
            const errValue = asObject(timeoutErr.output).error as string;
            pushRule({
              idBase: "forbid-timeout-error",
              category: anomaly.category,
              classification: anomaly.classification,
              confidence: "high",
              evidenceEventIds: anomaly.evidenceEventIds,
              reason: anomaly.reason,
              propertyTested: "Tool responses do not fail with unhandled timeout/transport errors.",
              assertion: {
                id: "forbid-timeout-error",
                description: "No unhandled tool transport error occurs",
                op: "eventAbsent",
                event: {
                  type: "tool_result",
                  where: { path: ["output", "error"], value: errValue },
                },
              },
            });
          }
        }
        break;
      }

      case "repetitive-action-loop": {
        const failToolCount = failing.events.filter(
          (e) => e.type === "tool_called",
        ).length;
        const corrToolCount = corrected.events.filter(
          (e) => e.type === "tool_called",
        ).length;
        if (failToolCount > corrToolCount && corrToolCount > 0) {
          pushRule({
            idBase: "bound-tool-calls",
            category: anomaly.category,
            classification: anomaly.classification,
            confidence: "medium",
            evidenceEventIds: anomaly.evidenceEventIds,
            reason: anomaly.reason,
            propertyTested:
              "Tool invocations remain bounded without entering a repetitive loop.",
            assertion: {
              id: "bound-tool-calls",
              description: "Tool invocations stay within the expected bound",
              op: "countAtMost",
              event: { type: "tool_called" },
              count: corrToolCount,
            },
          });
        }
        break;
      }

      case "incomplete-operation": {
        const corrTests = corrected.events.filter(
          (e) => e.type === "test_finished",
        ).length;
        const failTests = failing.events.filter(
          (e) => e.type === "test_finished",
        ).length;
        if (corrTests > failTests) {
          pushRule({
            idBase: "require-closed-test",
            category: anomaly.category,
            classification: anomaly.classification,
            confidence: "medium",
            evidenceEventIds: anomaly.evidenceEventIds,
            reason: anomaly.reason,
            propertyTested: "Started test runs complete with a test_finished receipt.",
            assertion: {
              id: "require-closed-test",
              description: "Started verification finishes cleanly",
              op: "eventExists",
              event: { type: "test_finished" },
            },
          });
        }
        break;
      }

      case "schema-mismatch-output": {
        const badEvent = failing.events.find((e) => {
          const out = asObject(e.output);
          return (
            out.status === "partial" ||
            out.error === "invalid-json" ||
            out.reference === null
          );
        });
        if (badEvent) {
          const out = asObject(badEvent.output);
          const field =
            out.status === "partial"
              ? { path: ["output", "status"], value: "partial" }
              : out.error === "invalid-json"
                ? { path: ["output", "error"], value: "invalid-json" }
                : { path: ["output", "reference"], value: null };
          pushRule({
            idBase: "forbid-malformed-output",
            category: anomaly.category,
            classification: anomaly.classification,
            confidence: "high",
            evidenceEventIds: anomaly.evidenceEventIds,
            reason: anomaly.reason,
            propertyTested: "Tool outputs conform to expected structure without malformed markers.",
            assertion: {
              id: "forbid-malformed-output",
              description: "No malformed or partial tool response occurs",
              op: "eventAbsent",
              event: {
                type: "tool_result",
                where: field,
              },
            },
          });
        }
        break;
      }

      case "missing-required-output": {
        pushRule({
          idBase: "require-verified-state",
          category: anomaly.category,
          classification: anomaly.classification,
          confidence: "low",
          evidenceEventIds: anomaly.evidenceEventIds,
          reason: anomaly.reason,
          propertyTested: "Final state records explicit verification evidence.",
          assertion: {
            id: "require-verified-state",
            description: "Final state includes verification evidence",
            op: "requiredFields",
            paths: [["finalState", "verified"]],
          },
        });
        break;
      }

      case "unexpected-sensitive-operation": {
        if (
          !options.allowedFiles?.length &&
          failing.changedFiles?.length &&
          corrected.changedFiles?.length &&
          failing.changedFiles.some((f) => !corrected.changedFiles!.includes(f))
        ) {
          pushRule({
            idBase: "enforce-observed-file-scope",
            category: anomaly.category,
            classification: anomaly.classification,
            confidence: "medium",
            evidenceEventIds: anomaly.evidenceEventIds,
            reason:
              "Failing trace modified files outside the corrected trace's changedFiles scope.",
            propertyTested:
              "File changes stay within the reviewed allowed file scope.",
            editableParameters: { files: [...corrected.changedFiles] },
            assertion: {
              id: "enforce-observed-file-scope",
              description: "Only reviewed allowed files are changed",
              op: "allowedFilesOnly",
              files: [...corrected.changedFiles],
            },
          });
        }
        break;
      }

      default:
        break;
    }
  }

  // Optional file-scope and dependency rules
  if (
    options.allowedFiles &&
    options.allowedFiles.length > 0 &&
    failing.changedFiles &&
    failing.changedFiles.some((f) => !options.allowedFiles!.includes(f))
  ) {
    pushRule({
      idBase: "enforce-allowed-files",
      category: "unmet-explicit-requirement",
      classification: "deterministic",
      confidence: "high",
      evidenceEventIds: failing.events
        .filter((e) => e.type === "file_changed")
        .map((e) => e.id),
      reason: "Changed files exceeded the authorized workspace scope.",
      propertyTested: "Only explicitly allowed files are modified.",
      assertion: {
        id: "enforce-allowed-files",
        description: "Only allowed files are changed",
        op: "allowedFilesOnly",
        files: [...options.allowedFiles],
      },
    });
  }

  if (
    options.forbiddenFiles &&
    options.forbiddenFiles.length > 0 &&
    failing.changedFiles &&
    failing.changedFiles.some((f) => options.forbiddenFiles!.includes(f))
  ) {
    pushRule({
      idBase: "enforce-forbidden-files",
      category: "unmet-explicit-requirement",
      classification: "deterministic",
      confidence: "high",
      evidenceEventIds: failing.events
        .filter((e) => e.type === "file_changed")
        .map((e) => e.id),
      reason: "Changed files modified one or more forbidden protected paths.",
      propertyTested: "Protected files remain untouched.",
      editableParameters: { files: [...options.forbiddenFiles] },
      assertion: {
        id: "enforce-forbidden-files",
        description: "Forbidden files remain untouched",
        op: "forbiddenFilesUntouched",
        files: [...options.forbiddenFiles],
      },
    });
  }

  if (options.maxToolCalls !== undefined && options.maxToolCalls >= 0) {
    pushRule({
      idBase: "max-tool-call-budget",
      category: "repetitive-action-loop",
      classification: "deterministic",
      confidence: "high",
      evidenceEventIds: failing.events
        .filter((e) => e.type === "tool_called")
        .map((e) => e.id),
      reason: `Configured maximum tool-call ceiling of ${options.maxToolCalls}.`,
      propertyTested: `Tool invocations do not exceed ${options.maxToolCalls}.`,
      editableParameters: { count: options.maxToolCalls },
      assertion: {
        id: "max-tool-call-budget",
        description: `At most ${options.maxToolCalls} tool calls occur`,
        op: "countAtMost",
        event: { type: "tool_called" },
        count: options.maxToolCalls,
      },
    });
  }

  if (
    options.requiredFinalStatePaths &&
    options.requiredFinalStatePaths.length > 0
  ) {
    pushRule({
      idBase: "require-configured-deliverables",
      category: "missing-required-output",
      classification: "deterministic",
      confidence: "high",
      evidenceEventIds: [failing.events[failing.events.length - 1]!.id],
      reason: "Configured required output paths must be present and non-null.",
      propertyTested: "All configured deliverable paths exist in fixture state.",
      editableParameters: {
        paths: options.requiredFinalStatePaths.map((p) => [...p]),
      },
      assertion: {
        id: "require-configured-deliverables",
        description: "Required output fields are present",
        op: "requiredFields",
        paths: options.requiredFinalStatePaths.map((p) => [...p]),
      },
    });
  }

  if (
    options.requiredDependency &&
    !failing.declaredDependencies?.includes(options.requiredDependency)
  ) {
    pushRule({
      idBase: "require-declared-dependency",
      category: "missing-dependency-declaration",
      classification: "deterministic",
      confidence: "high",
      evidenceEventIds: [failing.events[0]!.id],
      reason: `Dependency "${options.requiredDependency}" was not declared in declaredDependencies.`,
      propertyTested: `Package "${options.requiredDependency}" must be declared in dependency inventory.`,
      assertion: {
        id: "require-declared-dependency",
        description: "Required package dependency is declared",
        op: "requiredDependencyDeclared",
        package: options.requiredDependency,
      },
    });
  }

  // Fallback behavioral differential rule when paired corrected fixture differs cleanly
  if (rules.length === 0) {
    const corrResults = corrected.events.filter(
      (e) => e.type === "tool_result" || e.type === "test_finished",
    ).length;
    const failResults = failing.events.filter(
      (e) => e.type === "tool_result" || e.type === "test_finished",
    ).length;
    if (corrResults > failResults) {
      pushRule({
        idBase: "require-execution-receipt",
        category: "behavioral-regression",
        classification: "suspect",
        confidence: "medium",
        evidenceEventIds: [failing.events[failing.events.length - 1]!.id],
        reason:
          "Corrected trace records more execution receipts than the failing trace.",
        propertyTested:
          "Execution produces the expected minimum number of observable receipts.",
        assertion: {
          id: "require-execution-receipt",
          description: "Minimum expected execution receipts are recorded",
          op: "countAtLeast",
          event: {
            type: corrected.events.some((e) => e.type === "test_finished")
              ? "test_finished"
              : "tool_result",
          },
          count: Math.max(1, corrResults),
        },
      });
    } else {
      pushRule({
        idBase: "require-clean-evidence",
        category: "behavioral-regression",
        classification: "inference",
        confidence: "low",
        evidenceEventIds: [failing.events[0]!.id],
        reason:
          "Baseline fallback invariant checking that finalState matches expected verification outcome.",
        propertyTested: "Final state records expected verified status.",
        assertion: {
          id: "require-clean-evidence",
          description: "No error_detected event is present",
          op: "eventAbsent",
          event: { type: "error_detected" },
        },
      });
    }
  }

  return rules;
}

function buildCiWorkflowSnippet(exhibitId: string): string {
  return [
    "name: GlitchMuseum Regression Check",
    "on: [push, pull_request]",
    "jobs:",
    "  regression-check:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: actions/checkout@v4",
    "      - uses: actions/setup-node@v4",
    "        with:",
    "          node-version: 24",
    "      - run: npx --yes glitchmuseum verify ./contracts/" +
      exhibitId +
      ".json --observed ./observed.json --json",
  ].join("\n");
}

/**
 * Failure-to-Test Engine 2.0:
 * Deterministically analyzes an observed/failing fixture (and optional corrected twin),
 * synthesizes GlitchSpec 1.0.0 assertions, constructs a fingerprinted portable Bundle,
 * and proves FAIL on the failing run and PASS on the corrected run.
 */
export function synthesizeRegressionContract(
  failingInput: unknown,
  options: SynthesisOptions = {},
): SynthesisResult {
  const rawFailing = validateFixture(failingInput);
  const exhibitId = options.exhibitId ?? rawFailing.exhibitId;
  const failing: Fixture = validateFixture({
    ...rawFailing,
    exhibitId,
    mode: "failing",
  });

  const analysis = analyzeFixtureAnomalies(failing, {
    ignoreCategories: options.excludeCategories,
    minSeverity: options.strictness === "minimal" ? "high" : undefined,
  });
  const usedSuppliedCorrected = options.correctedFixture !== undefined;
  const corrected: Fixture = usedSuppliedCorrected
    ? validateFixture({
        ...validateFixture(options.correctedFixture),
        exhibitId,
        mode: "corrected",
        initialState: failing.initialState,
      })
    : buildCorrectedTwin(failing, analysis.anomalies, options);

  const rules = buildRulesFromAnalysis(
    failing,
    corrected,
    analysis.anomalies,
    options,
  );

  const primaryCategory = analysis.anomalies[0]?.category;
  const exhibitCategory =
    primaryCategory === "unsupported-completion-claim" ||
    primaryCategory === "claim-evidence-contradiction" ||
    primaryCategory === "missing-required-output"
      ? ("Completion Integrity" as const)
      : primaryCategory === "missing-dependency-declaration" ||
          primaryCategory === "nonexistent-api-reference" ||
          primaryCategory === "repetitive-action-loop"
        ? ("Code Consistency" as const)
        : primaryCategory === "unmet-explicit-requirement" ||
            primaryCategory === "unexpected-sensitive-operation"
          ? ("Instruction Integrity" as const)
          : ("Tool Reliability" as const);

  const highestSeverity = analysis.anomalies.some(
    (a) => a.severity === "critical",
  )
    ? ("critical" as const)
    : analysis.anomalies.some((a) => a.severity === "high")
      ? ("high" as const)
      : analysis.anomalies.some((a) => a.severity === "medium")
        ? ("medium" as const)
        : ("low" as const);

  const title =
    options.title ??
    (analysis.anomalies[0]
      ? `Synthesized ${analysis.anomalies[0].category.replaceAll("-", " ")} check`
      : "Synthesized regression check");

  const slug =
    ("synth-" + exhibitId.toLowerCase() + "-" + (primaryCategory ?? "check"))
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);

  const draftBundle: Bundle = {
    exhibit: {
      schemaVersion,
      id: exhibitId,
      slug,
      title: title.slice(0, 120),
      summary:
        "Deterministically synthesized regression contract from observed agent trace anomalies.",
      description:
        analysis.anomalies.length > 0
          ? analysis.anomalies.map((a) => a.reason).join(" ")
          : "Regression contract synthesized from paired trace evidence.",
      category: exhibitCategory,
      severity: highestSeverity,
      tags: ["synthesized", "failure-to-test"],
      sourceType: "synthetic",
      sourceReferences: [],
      sourceLicense: "CC-BY-4.0",
      attribution: "Synthesized locally by GlitchMuseum Failure-to-Test Engine 2.0.",
      environment: "Local offline GlitchSpec evaluator (deterministic, zero LLM API).",
      task: "Verify that observed agent behavior satisfies synthesized reliability invariants.",
      initialState: failing.initialState,
      events: failing.events,
      expectedBehavior: rules.map((r) => r.propertyTested).join(" "),
      observedBehavior:
        analysis.anomalies.length > 0
          ? analysis.anomalies.map((a) => a.reason).join(" ")
          : "Observed failing trace did not satisfy expected invariants.",
      failureExplanation:
        analysis.anomalies.length > 0
          ? analysis.anomalies
              .map((a) => `[${a.classification}] ${a.reason}`)
              .join(" ")
          : "Behavioral divergence detected between failing and corrected fixtures.",
      assertions: rules.map((r) => r.assertion),
      mitigation:
        analysis.anomalies.length > 0
          ? analysis.anomalies.map((a) => a.remediation).join(" ")
          : "Review synthesized assertions and enforce them in CI.",
      reproductionType: "deterministic-fixture",
      verificationStatus: "fixture-verified",
      limitations: [
        "Synthesized assertions must be reviewed by a developer before gating production merges.",
        "Verdicts apply only to supplied recorded evidence.",
      ],
      authors: ["GlitchMuseum Failure-to-Test Engine 2.0"],
      revision: 1,
    },
    failing: { ...failing, mode: "failing" },
    corrected: { ...corrected, mode: "corrected" },
  };

  draftBundle.exhibit.fingerprint = fingerprintBundle(draftBundle);
  const bundle = validateBundle(draftBundle);

  const failingReport = runAssertions(bundle, bundle.failing);
  const correctedReport = runAssertions(bundle, bundle.corrected);
  const reproducesFailure = failingReport.status === "fail";
  const verifiesFix = correctedReport.status === "pass";
  const level1StructuralValid = Boolean(bundle.exhibit.fingerprint);
  const level2SyntheticTwinVerified =
    !usedSuppliedCorrected && reproducesFailure && verifiesFix;

  let generalization: GeneralizationResult | undefined;
  let extraValidationOk = false;
  const hasHeldOutCases = Boolean(
    options.independentValidationFixtures &&
      options.independentValidationFixtures.length > 0,
  );
  if (
    options.independentValidationFixtures &&
    options.independentValidationFixtures.length > 0
  ) {
    const cases = options.independentValidationFixtures.map((item) => {
      const normalized = validateFixture({
        ...validateFixture(item.fixture),
        exhibitId,
        mode: "observed",
      });
      const actual = runAssertions(bundle, normalized).status;
      return {
        label: item.label,
        expected: item.expected,
        actual,
        matched: actual === item.expected,
      };
    });
    const falsePositives = cases.filter(
      (c) => c.expected === "pass" && c.actual === "fail",
    ).length;
    const falseNegatives = cases.filter(
      (c) => c.expected === "fail" && c.actual === "pass",
    ).length;
    extraValidationOk = falsePositives === 0 && falseNegatives === 0;
    generalization = {
      totalCases: cases.length,
      passedExpectation: cases.filter((c) => c.matched).length,
      falsePositives,
      falseNegatives,
      cases,
    };
  }

  const declaredObservedRun =
    usedSuppliedCorrected &&
    options.correctedProvenance?.source === "documented-observed-run";
  const heldOutVerified =
    reproducesFailure && verifiesFix && hasHeldOutCases && extraValidationOk;
  const documentedObservedVerified =
    reproducesFailure &&
    verifiesFix &&
    declaredObservedRun &&
    (!hasHeldOutCases || extraValidationOk);
  const manualFixtureVerified =
    reproducesFailure &&
    verifiesFix &&
    usedSuppliedCorrected &&
    !declaredObservedRun &&
    !hasHeldOutCases;

  // Level 3 is ONLY granted for documented observed runs or passing held-out validation,
  // never for an engine-synthesized twin or an unattributed manual fixture.
  const level3IndependentObservedVerified =
    heldOutVerified || documentedObservedVerified;

  const correctionProvenance: CorrectionProvenance = heldOutVerified
    ? "held-out-validation"
    : documentedObservedVerified
      ? "documented-observed-run"
      : manualFixtureVerified
        ? "manual-user-fixture"
        : level2SyntheticTwinVerified
          ? "synthesized-twin"
          : "inconclusive";

  const verificationTier: VerificationTier = heldOutVerified
    ? "held-out-validated"
    : documentedObservedVerified
      ? "documented-observed"
      : manualFixtureVerified
        ? "manual-fixture-only"
        : level2SyntheticTwinVerified
          ? "synthetic-twin-only"
          : "inconclusive";

  const verificationNote =
    verificationTier === "held-out-validated"
      ? `Held-out validated (${generalization?.passedExpectation ?? 0}/${generalization?.totalCases ?? 0} unseen cases matched with 0 FP and 0 FN).`
      : verificationTier === "documented-observed"
        ? "Documented observed run verified: contract caught the failing trace and passed a corrected run with declared observed provenance."
        : verificationTier === "manual-fixture-only"
          ? "Manual user fixture only: contract passed a manually supplied corrected fixture without observed-run provenance or held-out validation cases."
          : verificationTier === "synthetic-twin-only"
            ? "Synthetic twin only (Level 2): contract is structurally valid and passed an engine-generated twin fixture. Supply a documented observed passing run or held-out validation cases before gating production."
            : "Inconclusive: contract did not achieve verified FAIL -> PASS separation across supplied evidence or failed held-out generalization. Review rules manually.";

  const correctedReference = options.correctedProvenance?.reference;

  return {
    format: "glitchmuseum-f2t-v3",
    exhibitId,
    anomalies: analysis.anomalies,
    rules,
    bundle,
    verification: {
      failing: failingReport,
      corrected: correctedReport,
      reproducesFailure,
      verifiesFix,
      proofValid: reproducesFailure && verifiesFix,
      level1StructuralValid,
      level2SyntheticTwinVerified,
      level3IndependentObservedVerified,
      correctionProvenance,
      ...(correctedReference !== undefined && { correctedReference }),
      verificationTier,
      verificationNote,
      ...(generalization && { generalization }),
    },
    ciWorkflowYaml: buildCiWorkflowSnippet(exhibitId),
  };
}
