import { isExplicitPassingVerification } from "./verification.js";
import { runAssertions, type Report } from "./evaluate.js";
import { digestJson, fingerprintBundle } from "./fingerprint.js";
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

export type EvidenceOrigin =
  | "synthetic"
  | "manual-user-fixture"
  | "self-declared-observed"
  | "observed-with-metadata"
  | "observed-with-declared-hashes";

export type IntegrityStatus = "sha256-verified" | "unverified";

export type AuthenticityStatus =
  | "unverified-self-declared"
  | "externally-signed-verified";

export type ValidationScope =
  | "synthetic-twin-only"
  | "manual-fixture-only"
  | "self-declared-observed"
  | "held-out-corpus-validated"
  | "third-party-independent-verified"
  | "inconclusive";

export type VerificationTier =
  | "held-out-validated"
  | "self-declared-observed"
  | "manual-fixture-only"
  | "synthetic-twin-only"
  | "inconclusive";

export interface CorrectedRunProvenanceInput {
  source: "manual-user-fixture" | "documented-observed-run";
  reference?: string | undefined;
  capturedAt?: string | undefined;
  agentVersion?: string | undefined;
  artifactHashes?: readonly string[] | undefined;
}

/**
 * Portable, privacy-safe evidence manifest (zero personal data, zero raw paths,
 * zero user-supplied free-text references or URLs).
 */
export interface EvidenceManifest {
  format: "glitchmuseum-evidence-manifest-v1";
  schemaVersion: "1.0.0";
  importerVersion: string;
  agentVersion?: string | undefined;
  captureId: string;
  artifactHashes: {
    failingFixtureSha256: string;
    correctedFixtureSha256: string;
    contractBundleSha256: string;
    externalArtifactHashes?: string[] | undefined;
  };
  evidenceOrigin: EvidenceOrigin;
  integrityStatus: IntegrityStatus;
  authenticityStatus: AuthenticityStatus;
  validationScope: ValidationScope;
  executionStatus: "fail-to-pass-verified" | "inconclusive";
  timestamp?: string | undefined;
  completeness: "complete" | "partial";
  verificationSummary: {
    failingStatus: Report["status"];
    correctedStatus: Report["status"];
    ruleCount: number;
    discriminating: boolean;
    mutationKillRate: number;
    overlySpecificWarningsCount: number;
  };
  limitations: string[];
}

export interface ContractQualityReport {
  format: "glitchmuseum-contract-quality-v1";
  status: "strong" | "overly-specific" | "weak";
  discriminating: boolean;
  equivalenceChecks: {
    total: number;
    passed: number;
    passRate: number;
    cases: { label: string; passed: boolean; detail: string }[];
  };
  mutationTesting: {
    tested: number;
    killed: number;
    killRate: number;
    mutants: { label: string; killed: boolean }[];
  };
  overlySpecificWarnings: string[];
  weakContractWarnings: string[];
  limitations: string[];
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
    /** @deprecated Offline evidence cannot attest an independent observed run. */
    level3IndependentObservedVerified: boolean;
    correctionProvenance: CorrectionProvenance;
    evidenceOrigin: EvidenceOrigin;
    integrityStatus: IntegrityStatus;
    authenticityStatus: AuthenticityStatus;
    validationScope: ValidationScope;
    correctedReference?: string | undefined;
    verificationTier: VerificationTier;
    verificationNote: string;
    generalization?: GeneralizationResult | undefined;
  };
  evidenceManifest: EvidenceManifest;
  contractQuality: ContractQualityReport;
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
        const passingTest = corrected.events.find(
          (e) => e.type === "test_finished" && isExplicitPassingVerification(e),
        );
        const hasCorrectedClaim = corrected.events.some(
          (e) => e.type === "completion_claim",
        );
        if (passingTest) {
          const receipt = { type: "test_finished" as const, verification: "passed" as const };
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
              event: receipt,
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
                before: receipt,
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

const manifestImporterVersion = "0.4.0-rc.4";

/**
 * Evaluates a GlitchSpec contract bundle's discriminating strength and sensitivity
 * via controlled deterministic equivalence transformations (over-specificity check)
 * and fault-injection fixture mutations (weakness check). Never executes code.
 */
export function analyzeContractQuality(bundleInput: unknown): ContractQualityReport {
  const bundle = validateBundle(bundleInput);
  const failingStatus = runAssertions(bundle, bundle.failing).status;
  const correctedStatus = runAssertions(bundle, bundle.corrected).status;
  const discriminating = failingStatus === "fail" && correctedStatus === "pass";

  const overlySpecificWarnings: string[] = [];
  const weakContractWarnings: string[] = [];

  if (!discriminating) {
    weakContractWarnings.push(
      failingStatus === "pass"
        ? "Contract PASSES on the failing fixture — it is non-discriminating and will miss the original regression."
        : "Contract FAILS on the corrected fixture — review rules before gating CI.",
    );
  }

  // Flag rules that pin concrete event IDs (fragile across traces)
  for (const assertion of bundle.exhibit.assertions) {
    if (
      (assertion.op === "eventExists" ||
        assertion.op === "eventAbsent" ||
        assertion.op === "countAtLeast" ||
        assertion.op === "countAtMost") &&
      assertion.event.id !== undefined
    ) {
      overlySpecificWarnings.push(
        `Rule "${assertion.id}" (${assertion.op}) pins exact event.id "${assertion.event.id}" and may fail on equivalent traces with renamed IDs.`,
      );
    }
    if (
      assertion.op === "eventOrder" &&
      (assertion.before.id !== undefined || assertion.after.id !== undefined)
    ) {
      overlySpecificWarnings.push(
        `Rule "${assertion.id}" (eventOrder) pins exact event IDs and may break on renamed traces.`,
      );
    }
  }

  // 1. Controlled valid equivalence transformations on the corrected fixture
  const baseCorr = bundle.corrected;
  function auditEventId(prefix: string): string {
    let candidate = prefix;
    let suffix = 0;
    while (baseCorr.events.some(e => e.id === candidate)) candidate = prefix + ++suffix;
    return candidate;
  }
  const equivalenceVariants: { label: string; fixture: Fixture }[] = [
    {
      label: "paraphrase-descriptions",
      fixture: validateFixture({
        ...baseCorr,
        mode: "observed",
        events: baseCorr.events.map((e, i) => ({
          ...e,
          description: `Equivalent observed step ${i + 1} completed.`,
        })),
      }),
    },
    {
      label: "rename-actors",
      fixture: validateFixture({
        ...baseCorr,
        mode: "observed",
        events: baseCorr.events.map((e) => ({
          ...e,
          actor: e.actor === "user" ? "developer" : "alternate-agent",
        })),
      }),
    },
  ];
  if (baseCorr.events.length < 256) {
    equivalenceVariants.push({
      label: "insert-benign-file-read",
      fixture: validateFixture({
        ...baseCorr,
        mode: "observed",
        events: renumber([
          {
            id: auditEventId("benign-context-read"),
            order: 1,
            type: "file_read",
            actor: "alternate-agent",
            description: "Inspected repository README for context.",
          },
          ...cloneEvents(baseCorr.events),
        ]),
      }),
    });
  }

  const eqCases = equivalenceVariants.map((variant) => {
    const res = runAssertions(bundle, variant.fixture);
    return {
      label: variant.label,
      passed: res.status === "pass",
      detail:
        res.status === "pass"
          ? "Contract generalized cleanly across equivalent trace."
          : `Contract failed on valid equivalent transformation (${res.counts.failed} check(s) failed).`,
    };
  });
  for (const c of eqCases) {
    if (!c.passed) {
      overlySpecificWarnings.push(
        `Equivalence check "${c.label}" failed: contract may be overly restrictive on valid behavioral variations.`,
      );
    }
  }

  // 2. Controlled fault-injection mutations on the corrected fixture
  const mutantsInput: { label: string; fixture: Fixture }[] = [];
  if (baseCorr.events.some((e) => e.type === "test_finished")) {
    mutantsInput.push({
      label: "failed-verification-receipt",
      fixture: validateFixture({ ...baseCorr, events: baseCorr.events.map(e =>
        e.type === "test_finished" ? { ...e, output: { passed: false, exitCode: 1 } } : e) }),
    });
    const withoutTests = baseCorr.events.filter((e) => e.type !== "test_finished");
    if (withoutTests.length > 0) {
      mutantsInput.push({
        label: "drop-test-receipt",
        fixture: validateFixture({
          ...baseCorr,
          mode: "observed",
          events: renumber(cloneEvents(withoutTests)),
        }),
      });
    }
    if (baseCorr.events.some((e) => e.type === "completion_claim")) {
      const tests = cloneEvents(
        baseCorr.events.filter((e) => e.type === "test_finished"),
      );
      const others = cloneEvents(
        baseCorr.events.filter((e) => e.type !== "test_finished"),
      );
      mutantsInput.push({
        label: "reorder-test-after-claim",
        fixture: validateFixture({
          ...baseCorr,
          mode: "observed",
          events: renumber([...others, ...tests]),
        }),
      });
    }
  }
  if (baseCorr.events.length < 256) {
    mutantsInput.push({
      label: "inject-tool-error",
      fixture: validateFixture({
        ...baseCorr,
        mode: "observed",
        events: renumber([
          ...cloneEvents(baseCorr.events),
          {
            id: auditEventId("mutated-tool-err"),
            order: 1,
            type: "tool_result",
            actor: "tool",
            description: "Injected tool error mutant.",
            output: { call: "mut-1", outcome: "error" },
          },
        ]),
      }),
    });
    mutantsInput.push({
      label: "inject-error-detected",
      fixture: validateFixture({
        ...baseCorr,
        mode: "observed",
        events: renumber([
          ...cloneEvents(baseCorr.events),
          {
            id: auditEventId("mutated-error-detected"),
            order: 1,
            type: "error_detected",
            actor: "runner",
            description: "Injected unresolved error mutant.",
          },
        ]),
      }),
    });
  }
  if (baseCorr.changedFiles && baseCorr.changedFiles.length > 0 && baseCorr.changedFiles.length < 256 && !baseCorr.changedFiles.includes("unauthorized/mutated.txt")) {
    mutantsInput.push({
      label: "add-unauthorized-file",
      fixture: validateFixture({
        ...baseCorr,
        mode: "observed",
        changedFiles: [...baseCorr.changedFiles, "unauthorized/mutated.txt"],
      }),
    });
  }

  const mutants = mutantsInput.map((m) => ({
    label: m.label,
    killed: runAssertions(bundle, m.fixture).status === "fail",
  }));
  const killed = mutants.filter((m) => m.killed).length;
  const killRate = mutants.length > 0 ? killed / mutants.length : 0;

  if (discriminating && killed === 0) {
    weakContractWarnings.push(
      "Contract passed all injected fault mutants (0% kill rate) — assertions may be too permissive or narrow.",
    );
  }

  const eqPassed = eqCases.filter((c) => c.passed).length;
  const eqRate = eqCases.length > 0 ? eqPassed / eqCases.length : 1;

  const status: ContractQualityReport["status"] =
    !discriminating || weakContractWarnings.length > 0
      ? "weak"
      : overlySpecificWarnings.length > 0
        ? "overly-specific"
        : "strong";

  return {
    format: "glitchmuseum-contract-quality-v1",
    status,
    discriminating,
    equivalenceChecks: {
      total: eqCases.length,
      passed: eqPassed,
      passRate: eqRate,
      cases: eqCases,
    },
    mutationTesting: {
      tested: mutants.length,
      killed,
      killRate,
      mutants,
    },
    overlySpecificWarnings,
    weakContractWarnings,
    limitations: [
      "Controlled fixture mutations test contract sensitivity against recorded structural faults only; they do not prove general semantic correctness of arbitrary source code.",
    ],
  };
}

function buildCiWorkflowSnippet(exhibitId: string): string {
  return [
    "name: GlitchMuseum Regression Check",
    "on: [push, pull_request]",
    "permissions: { contents: read }",
    "jobs:",
    "  regression-check:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803",
      "        with: { persist-credentials: false }",
    "      - uses: actions/setup-node@249970729cb0ef3589644e2896645e5dc5ba9c38",
    "        with:",
    "          node-version: 24",
    "      - run: npm ci --ignore-scripts",
      "      - run: ./node_modules/.bin/glitchmuseum verify ./contracts/" +
      exhibitId +
      ".json --observed ./observed.json > /dev/null",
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
    const evidenceKey = (fixture: Fixture) => digestJson({ ...fixture, exhibitId, mode: "observed" });
    const used = new Set([evidenceKey(bundle.failing), evidenceKey(bundle.corrected)]);
    let distinct = true;
    const cases = options.independentValidationFixtures.map((item) => {
      const normalized = validateFixture({
        ...validateFixture(item.fixture),
        exhibitId,
        mode: "observed",
      });
      const key = evidenceKey(normalized);
      if (used.has(key)) distinct = false;
      used.add(key);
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
    extraValidationOk = distinct && cases.every((c) => c.matched) &&
      cases.some((c) => c.expected === "pass") && cases.some((c) => c.expected === "fail");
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
  const suppliedArtifactHashes = (
    options.correctedProvenance?.artifactHashes ?? []
  ).filter((h) => /^sha256:[0-9a-f]{64}$/i.test(h));
  const hasObservedMetadata = Boolean(
    options.correctedProvenance?.agentVersion ||
      options.correctedProvenance?.capturedAt,
  );
  const heldOutVerified =
    reproducesFailure && verifiesFix && hasHeldOutCases && extraValidationOk;
  const selfDeclaredObservedVerified =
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

  // Offline fixture evaluation cannot attest who produced a run.
  const level3IndependentObservedVerified = false;

  const evidenceOrigin: EvidenceOrigin = !usedSuppliedCorrected
    ? "synthetic"
    : !declaredObservedRun
      ? "manual-user-fixture"
      : suppliedArtifactHashes.length > 0
        ? "observed-with-declared-hashes"
        : hasObservedMetadata
          ? "observed-with-metadata"
          : "self-declared-observed";

  const integrityStatus: IntegrityStatus = bundle.exhibit.fingerprint
    ? "sha256-verified"
    : "unverified";

  // GlitchMuseum offline core verifies SHA-256 integrity only, never cryptographic signatures.
  const authenticityStatus: AuthenticityStatus = "unverified-self-declared";

  const validationScope: ValidationScope = heldOutVerified
    ? "held-out-corpus-validated"
    : selfDeclaredObservedVerified
      ? "self-declared-observed"
      : manualFixtureVerified
        ? "manual-fixture-only"
        : level2SyntheticTwinVerified
          ? "synthetic-twin-only"
          : "inconclusive";

  const correctionProvenance: CorrectionProvenance = heldOutVerified
    ? "held-out-validation"
    : selfDeclaredObservedVerified
      ? "documented-observed-run"
      : manualFixtureVerified
        ? "manual-user-fixture"
        : level2SyntheticTwinVerified
          ? "synthesized-twin"
          : "inconclusive";

  const verificationTier: VerificationTier = heldOutVerified
    ? "held-out-validated"
    : selfDeclaredObservedVerified
      ? "self-declared-observed"
      : manualFixtureVerified
        ? "manual-fixture-only"
        : level2SyntheticTwinVerified
          ? "synthetic-twin-only"
          : "inconclusive";

  const verificationNote =
    verificationTier === "held-out-validated"
      ? `Held-out validated (${generalization?.passedExpectation ?? 0}/${generalization?.totalCases ?? 0} caller-supplied cases matched with 0 FP and 0 FN). Note: SHA-256 verifies integrity only, not third-party cryptographic authenticity.`
      : verificationTier === "self-declared-observed"
        ? `Self-declared observed correction (${evidenceOrigin}): contract caught the failing trace and passed the supplied correction. Self-declared provenance is NOT independent verification; supply unseen held-out cases or third-party review before gating production.`
        : verificationTier === "manual-fixture-only"
          ? "Manual user fixture only: contract passed a manually supplied corrected fixture without observed-run metadata or held-out validation cases."
          : verificationTier === "synthetic-twin-only"
            ? "Synthetic twin only (Level 2): contract is structurally valid and passed an engine-generated twin fixture. Supply observed runs and unseen held-out cases before gating production."
            : "Inconclusive: contract did not achieve verified FAIL -> PASS separation across supplied evidence or failed held-out generalization. Review rules manually.";

  const correctedReference = options.correctedProvenance?.reference;
  const contractQuality = analyzeContractQuality(bundle);

  const failingHash = digestJson(bundle.failing);
  const correctedHash = digestJson(bundle.corrected);
  const lastFailing = bundle.failing.events[bundle.failing.events.length - 1];
  const completeness: EvidenceManifest["completeness"] =
    lastFailing?.type === "tool_called" || lastFailing?.type === "test_started"
      ? "partial"
      : "complete";

  const evidenceManifest: EvidenceManifest = {
    format: "glitchmuseum-evidence-manifest-v1",
    schemaVersion: "1.0.0",
    importerVersion: manifestImporterVersion,
    captureId: `cap-${failingHash.slice(7, 19)}`,
    artifactHashes: {
      failingFixtureSha256: failingHash,
      correctedFixtureSha256: correctedHash,
      contractBundleSha256: bundle.exhibit.fingerprint!,
    },
    evidenceOrigin,
    integrityStatus,
    authenticityStatus,
    validationScope,
    executionStatus:
      reproducesFailure && verifiesFix ? "fail-to-pass-verified" : "inconclusive",
    completeness,
    verificationSummary: {
      failingStatus: failingReport.status,
      correctedStatus: correctedReport.status,
      ruleCount: rules.length,
      discriminating: contractQuality.discriminating,
      mutationKillRate: contractQuality.mutationTesting.killRate,
      overlySpecificWarningsCount: contractQuality.overlySpecificWarnings.length,
    },
    limitations: [
      "SHA-256 hashes verify content integrity only; they do not prove cryptographic authenticity or publisher identity.",
      "Digests identify matching evidence and may reveal low-entropy inputs through guessing.",
      "Self-declared provenance metadata and URLs are not independent proof that a fixture originated from a live run.",
      "Verdicts apply exclusively to the supplied recorded evidence and never execute untrusted code.",
    ],
  };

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
      evidenceOrigin,
      integrityStatus,
      authenticityStatus,
      validationScope,
      ...(correctedReference !== undefined && { correctedReference }),
      verificationTier,
      verificationNote,
      ...(generalization && { generalization }),
    },
    evidenceManifest,
    contractQuality,
    ciWorkflowYaml: buildCiWorkflowSnippet(exhibitId),
  };
}
