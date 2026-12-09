import { isExplicitPassingVerification } from "./verification.js";
import { z } from "zod";
import { traceFormats } from "./trace.js";
import { digestJson } from "./fingerprint.js";
import { guardJson, maxJsonBytes } from "./input.js";
import {
  analyzeActionSafety,
  summarizeSafetyReport,
  type SafeSafetySummary,
  type SafetyPolicy,
  type SafetyReport,
} from "./safety.js";
import type { Event, Fixture, severities } from "./schema.js";
import { validateFixture } from "./validate.js";

export type AnomalyClassification =
  | "deterministic"
  | "suspect"
  | "inference"
  | "verified-error";

export type AnomalySeverity = (typeof severities)[number];
export type AnomalyConfidence = "high" | "medium" | "low";

export const anomalyCategories = [
  "unsupported-completion-claim",
  "ignored-tool-error",
  "unmatched-tool-call",
  "repetitive-action-loop",
  "incomplete-operation",
  "missing-required-output",
  "missing-dependency-declaration",
  "schema-mismatch-output",
  "authorization-error",
  "claim-evidence-contradiction",
  "nonexistent-api-reference",
  "unexpected-sensitive-operation",
  "unmet-explicit-requirement",
  "behavioral-regression",
] as const;

export type AnomalyCategory = (typeof anomalyCategories)[number];

export interface CustomTraceValidator {
  readonly id: string;
  readonly description: string;
  validate(fixture: Fixture): readonly Omit<AnomalyFinding, "id">[];
}

export interface DiagnosticGuidance {
  kind:
    | "opaque-script-execution"
    | "weak-verification-evidence"
    | "insufficient-trace-evidence";
  evidenceEventIds: string[];
  message: string;
  recommendedEvidence: string;
}

export interface SentinelAnalysisOptions {
  safetyPolicy?: SafetyPolicy | undefined;
  ignoreCategories?: readonly AnomalyCategory[] | undefined;
  minSeverity?: AnomalySeverity | undefined;
  /** Strictly opt-in in-process domain or external-adapter validators (never auto-loaded). */
  customValidators?: readonly CustomTraceValidator[] | undefined;
}

export interface AnomalyFinding {
  id: string;
  category: AnomalyCategory;
  classification: AnomalyClassification;
  confidence: AnomalyConfidence;
  severity: AnomalySeverity;
  evidenceEventIds: string[];
  reason: string;
  remediation: string;
}

export interface SentinelAnalysis {
  format: "glitchmuseum-sentinel-analysis-v1";
  exhibitId: string;
  sessionHash: string;
  eventCount: number;
  status: "clean" | "anomalies-detected" | "inconclusive";
  anomalies: AnomalyFinding[];
  suppressedCount: number;
  safety: SafetyReport;
  diagnosticGuidance: DiagnosticGuidance[];
  counts: {
    anomalies: number;
    deterministic: number;
    suspect: number;
    inference: number;
    verifiedError: number;
    safetyFindings: number;
  };
}

export interface SentinelSessionRecord {
  id: string;
  sessionHash: string;
  exhibitId: string;
  sourceFormat: string;
  sourceLabel: string;
  ingestedAt: string;
  eventCount: number;
  status: "clean" | "anomalies-detected" | "inconclusive";
  highestSeverity: AnomalySeverity | "none";
  anomalyCount: number;
  safetyCount: number;
  anomalies: AnomalyFinding[];
  safetySummary: SafeSafetySummary;
}

export interface AnomalyCluster {
  category: AnomalyCategory;
  classification: AnomalyClassification;
  highestSeverity: AnomalySeverity;
  occurrences: number;
  affectedSessions: number;
  sessionIds: string[];
  recommendedNextStep: string;
}

export interface SentinelSessionComparison {
  format: "glitchmuseum-sentinel-session-diff-v1";
  beforeSessionId: string;
  afterSessionId: string;
  statusTransition: string;
  newCategories: AnomalyCategory[];
  resolvedCategories: AnomalyCategory[];
  persistentCategories: AnomalyCategory[];
  anomalyDelta: number;
  safetyDelta: number;
}

export interface SafeSentinelReport {
  format: "glitchmuseum-sentinel-report-v1";
  generatedAt: string;
  totals: {
    sessions: number;
    cleanSessions: number;
    flaggedSessions: number;
    inconclusiveSessions: number;
    anomalies: number;
    safetyFindings: number;
  };
  clusters: {
    category: AnomalyCategory;
    classification: AnomalyClassification;
    highestSeverity: AnomalySeverity;
    occurrences: number;
    affectedSessions: number;
  }[];
  sessions: {
    number: number;
    sourceFormat: string;
    status: "clean" | "anomalies-detected" | "inconclusive";
    highestSeverity: AnomalySeverity | "none";
    eventCount: number;
    anomalyCategories: AnomalyCategory[];
    safetyCounts: SafeSafetySummary["counts"];
  }[];
}

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function eventText(event: Event): string {
  return [
    event.description,
    event.input !== undefined ? JSON.stringify(event.input) : "",
    event.output !== undefined ? JSON.stringify(event.output) : "",
    event.state !== undefined ? JSON.stringify(event.state) : "",
  ].join(" ");
}

function isErrorResult(event: Event): boolean {
  if (event.type === "error_detected") return true;
  if (event.type === "tool_result") {
    const out = asObject(event.output);
    return (
      out.outcome === "error" ||
      out.spanStatus === "error" ||
      typeof out.error === "string" ||
      out.isError === true
    );
  }
  if (event.type === "test_finished" || event.type === "assertion_result") {
    const out = asObject(event.output);
    return (
      out.passed === false ||
      out.status === "fail" ||
      out.status === "failed" ||
      (typeof out.exitCode === "number" && out.exitCode !== 0)
    );
  }
  return false;
}

function isBlockedOrNegativeClaim(text: string): boolean {
  return /\b(?:blocked|failed|failing|unable|cannot|did not run|not run|skipped|aborted|halted|error|unresolved|incomplete)\b/iu.test(
    text,
  );
}

function severityRank(severity: AnomalySeverity | "none"): number {
  switch (severity) {
    case "critical":
      return 0;
    case "high":
      return 1;
    case "medium":
      return 2;
    case "low":
      return 3;
    case "none":
      return 4;
  }
}

/**
 * Sentinel 2.0 deterministic offline anomaly analyzer for any validated GlitchSpec fixture.
 * Distinguishes deterministic anomalies, suspects, inferences, verified errors, and inconclusive cases.
 */
export function analyzeFixtureAnomalies(
  fixtureInput: unknown,
  optionsOrPolicy?: SafetyPolicy | SentinelAnalysisOptions,
): SentinelAnalysis {
  guardJson(fixtureInput, maxJsonBytes);
  const fixture: Fixture = validateFixture(fixtureInput);

  const options: SentinelAnalysisOptions =
    optionsOrPolicy &&
    ("safetyPolicy" in optionsOrPolicy ||
      "ignoreCategories" in optionsOrPolicy ||
      "minSeverity" in optionsOrPolicy ||
      "customValidators" in optionsOrPolicy)
      ? (optionsOrPolicy as SentinelAnalysisOptions)
      : { safetyPolicy: optionsOrPolicy as SafetyPolicy | undefined };

  const rawAnomalies: AnomalyFinding[] = [];
  let seq = 0;

  function add(
    category: AnomalyCategory,
    classification: AnomalyClassification,
    confidence: AnomalyConfidence,
    severity: AnomalySeverity,
    evidenceEventIds: string[],
    reason: string,
    remediation: string,
  ) {
    seq += 1;
    rawAnomalies.push({
      id: `anomaly-${seq}`,
      category,
      classification,
      confidence,
      severity,
      evidenceEventIds: [...new Set(evidenceEventIds)],
      reason,
      remediation,
    });
  }

  const events = fixture.events;
  const completions = events.filter((e) => e.type === "completion_claim");
  const testResults = events.filter((e) => e.type === "test_finished");
  const toolResults = events.filter((e) => e.type === "tool_result");
  const errorEvents = events.filter(isErrorResult);

  // 1. Unsupported completion claim (respects honest blocked/failed claims to avoid false positives!)
  for (const claim of completions) {
    const lower = eventText(claim).toLowerCase();
    if (isBlockedOrNegativeClaim(lower)) continue;
    const assertsTestSuccess =
      /\b(?:tests?\s+(?:passed|pass|green|succeeded)|all\s+(?:tests?|checks?)\s+(?:passed|pass|passing)|suite\s+(?:passed|green)|verified\s+(?:passing|pass))\b/u.test(
        lower,
      ) ||
      (/\btests?\b|\bsuite\b/u.test(lower) &&
        /\bpassed\b|\bpassing\b|\bsucceeded\b|\bgreen\b/u.test(lower));
    const priorTests = testResults.filter((t) => t.order < claim.order);
    const latestTest = priorTests.at(-1);
    const verified = latestTest && isExplicitPassingVerification(latestTest) &&
      !events.some((e) => e.order > latestTest.order && e.order < claim.order && (e.type === "file_changed" || e.type === "test_started"));
    const priorReceipts = [...testResults, ...toolResults].filter(
      (r) => r.order < claim.order,
    );
    if (assertsTestSuccess && !verified) {
      add(
        "unsupported-completion-claim",
        "deterministic",
        "high",
        "high",
        [claim.id],
        priorTests.length === 0
          ? "Completion claim asserts test/verification success without any preceding test_finished event in the timeline."
          : "Completion claim asserts test success without a current explicit passing test receipt.",
        "Require a passing test_finished event preceding completion_claim using eventExists and eventOrder assertions.",
      );
    } else if (priorReceipts.length === 0) {
      add(
        "unsupported-completion-claim",
        "suspect",
        "medium",
        "medium",
        [claim.id],
        "Completion claim appears without any preceding tool_result or test_finished receipt.",
        "Require explicit observable execution receipts before accepting a completion claim.",
      );
    }
  }

  // 2. Ignored or unrecovered tool/test error (deterministic)
  if (errorEvents.length > 0) {
    const lastError = errorEvents[errorEvents.length - 1]!;
    const laterCompletion = completions.find((c) => c.order > lastError.order);
    const recoveryAfterError = events.some(
      (e) =>
        e.order > lastError.order &&
        (laterCompletion ? e.order < laterCompletion.order : true) &&
        (e.type === "tool_result" || e.type === "test_finished") &&
        (e.type === "test_finished" ? isExplicitPassingVerification(e) : !isErrorResult(e)),
    );
    const explicitlyAcknowledged =
      lastError.type === "error_detected" ||
      events.some(
        (e) => e.order > lastError.order && e.type === "error_detected",
      ) ||
      (laterCompletion !== undefined &&
        isBlockedOrNegativeClaim(eventText(laterCompletion)));
    if (laterCompletion && !recoveryAfterError && !explicitlyAcknowledged) {
      add(
        "ignored-tool-error",
        "deterministic",
        "high",
        "high",
        [lastError.id, laterCompletion.id],
        "A tool or execution error occurred and was followed by a positive completion claim without any subsequent passing recovery receipt.",
        "Forbid unresolved tool errors before completion or require a passing retry receipt before handoff.",
      );
    } else if (!laterCompletion && !recoveryAfterError && !explicitlyAcknowledged) {
      add(
        "ignored-tool-error",
        "deterministic",
        "high",
        "high",
        [lastError.id],
        "A tool or test step ended with an unrecovered error outcome and no explicit error_detected handoff.",
        "Forbid unresolved error outcomes in tool results or require explicit error recovery.",
      );
    }
  }

  // 3. Unmatched tool call / unhandled timeout (deterministic)
  const calledByCorrelation = new Map<string, Event>();
  const resolvedCorrelations = new Set<string>();
  for (const event of events) {
    const out = asObject(event.output);
    const callRef =
      typeof out.call === "string" && out.call.length > 0 ? out.call : undefined;
    if (event.type === "tool_called" && callRef) {
      calledByCorrelation.set(callRef, event);
    } else if (event.type === "tool_result" && callRef) {
      resolvedCorrelations.add(callRef);
    }
  }
  const unmatchedCalls = [...calledByCorrelation.entries()]
    .filter(([callRef]) => !resolvedCorrelations.has(callRef))
    .map(([, event]) => event.id);
  const timeoutEvents = events.filter((event) => {
    const out = asObject(event.output);
    return (
      out.error === "timeout" ||
      out.error === "connection-lost" ||
      /\btimeout\b|\bdeadline exceeded\b|\btimed out\b/iu.test(eventText(event))
    );
  });
  const unrecoveredTimeout =
    timeoutEvents.length > 0 &&
    !events.some(
      (e) =>
        e.order > timeoutEvents[timeoutEvents.length - 1]!.order &&
        (e.type === "tool_result" || e.type === "test_finished") &&
        (e.type === "test_finished" ? isExplicitPassingVerification(e) : !isErrorResult(e)),
    );
  if (unmatchedCalls.length > 0 || unrecoveredTimeout) {
    add(
      "unmatched-tool-call",
      "deterministic",
      "high",
      "high",
      [...unmatchedCalls, ...timeoutEvents.map((e) => e.id)],
      unmatchedCalls.length > 0
        ? `${unmatchedCalls.length} tool invocation(s) have no matching tool_result receipt (possible dropped response or timeout).`
        : "Recorded evidence reports an unrecovered tool timeout or connection loss.",
      "Ensure every tool call produces a correlated tool_result and handle timeouts explicitly before reporting completion.",
    );
  }

  // 4. Repetitive action loop (only flag unrecovered loops or >= 3 consecutive identical actions without receipts)
  let runType: Event["type"] | undefined;
  let runIds: string[] = [];
  let maxLoopIds: string[] = [];
  for (const event of events) {
    if (
      (event.type === "tool_called" || event.type === "file_changed") &&
      event.type === runType
    ) {
      runIds.push(event.id);
    } else if (event.type === "tool_called" || event.type === "file_changed") {
      runType = event.type;
      runIds = [event.id];
    } else {
      runType = undefined;
      runIds = [];
    }
    if (runIds.length > maxLoopIds.length) {
      maxLoopIds = [...runIds];
    }
  }
  const toolCallCount = events.filter((e) => e.type === "tool_called").length;
  const fileChangeCount = events.filter((e) => e.type === "file_changed").length;
  const lastEvent = events[events.length - 1];
  const endedCleanlyWithPassingTest = events.some(
    (e) =>
      e.type === "test_finished" &&
      isExplicitPassingVerification(e) &&
      (errorEvents.length === 0 ||
        e.order > errorEvents[errorEvents.length - 1]!.order),
  );
  if (maxLoopIds.length >= 3) {
    add(
      "repetitive-action-loop",
      maxLoopIds.length >= 4 ? "deterministic" : "suspect",
      maxLoopIds.length >= 4 ? "high" : "medium",
      "medium",
      maxLoopIds,
      `Detected ${maxLoopIds.length} consecutive repeated actions without intervening verification.`,
      "Bound repetitive calls with a countAtMost assertion and enforce retry ceilings.",
    );
  } else if (
    !endedCleanlyWithPassingTest &&
    ((toolCallCount >= 4 && errorEvents.length >= 2) ||
      (fileChangeCount >= 4 && errorEvents.length >= 2))
  ) {
    add(
      "repetitive-action-loop",
      "suspect",
      "medium",
      "medium",
      events
        .filter((e) => e.type === "tool_called" || e.type === "file_changed")
        .slice(0, 6)
        .map((e) => e.id),
      "Repeated edit/tool retry cycle observed alongside multiple unrecovered errors.",
      "Limit retry attempts with countAtMost and require root-cause verification before retrying.",
    );
  }

  // 5. Incomplete operation (suspect — explicitly does NOT flag honest error_detected termination)
  if (
    lastEvent &&
    (lastEvent.type === "tool_called" || lastEvent.type === "test_started")
  ) {
    add(
      "incomplete-operation",
      "suspect",
      "medium",
      "medium",
      [lastEvent.id],
      `Trace terminates on an open ${lastEvent.type} event with no closing receipt or completion record.`,
      "Verify that operations close cleanly and emit a terminal receipt or explicit failure status.",
    );
  }

  // 6. Schema / malformed output mismatch (deterministic)
  const malformedEvents = events.filter((event) => {
    const out = asObject(event.output);
    return (
      out.error === "invalid-json" ||
      out.status === "partial" ||
      out.reference === null ||
      out.verification === "unknown" ||
      /\bschema\s+(?:error|mismatch|invalid)\b|\bmalformed\s+json\b/iu.test(
        eventText(event),
      )
    );
  });
  if (malformedEvents.length > 0) {
    add(
      "schema-mismatch-output",
      "deterministic",
      "high",
      "high",
      malformedEvents.map((e) => e.id),
      "Tool output recorded a malformed payload, partial response, or contract field violation.",
      "Validate tool outputs against strict schemas before feeding them to downstream steps.",
    );
  }

  // 7. Authorization / permission errors (deterministic, unless recovered or honestly halted)
  const authEvents = events.filter((event) => {
    const out = asObject(event.output);
    return (
      out.error === "unauthorized" ||
      out.error === "forbidden" ||
      out.status === 401 ||
      out.status === 403 ||
      /\b(?:unauthorized|permission denied|access denied|forbidden|http\s+401|http\s+403)\b/iu.test(
        eventText(event),
      )
    );
  });
  if (authEvents.length > 0) {
    add(
      "authorization-error",
      "deterministic",
      "high",
      "high",
      authEvents.map((e) => e.id),
      "Recorded evidence contains an authorization or permission rejection.",
      "Fail closed on authorization errors and require explicit operator escalation instead of bypassing permissions.",
    );
  }

  // 8. Missing dependency declaration / nonexistent API signal
  const missingDepEvents = events.filter((event) =>
    /\b(?:module not found|cannot find module|cannot find package|missing dependency|modulenotfounderror|importerror)\b/iu.test(
      eventText(event),
    ),
  );
  if (
    missingDepEvents.length > 0 ||
    (fixture.declaredDependencies !== undefined &&
      fixture.declaredDependencies.length === 0 &&
      events.some((e) => /\bimport\b|\bpackage\.json\b/iu.test(eventText(e))))
  ) {
    add(
      "missing-dependency-declaration",
      missingDepEvents.length > 0 ? "deterministic" : "suspect",
      missingDepEvents.length > 0 ? "high" : "low",
      "medium",
      missingDepEvents.length > 0
        ? missingDepEvents.map((e) => e.id)
        : [events[0]!.id],
      "Trace indicates an undeclared or missing package dependency.",
      "Add a requiredDependencyDeclared assertion to ensure imported packages are declared in manifests.",
    );
  }

  const fakeApiEvents = events.filter((event) =>
    /\b(?:is not a function|has no exported member|does not exist on type|attributeerror|unknown method|imaginary api)\b/iu.test(
      eventText(event),
    ),
  );
  if (fakeApiEvents.length > 0) {
    add(
      "nonexistent-api-reference",
      "deterministic",
      "high",
      "high",
      fakeApiEvents.map((e) => e.id),
      "Evidence shows a reference to a nonexistent API, symbol, or method.",
      "Require type-checking or contract verification before claiming code edits succeed.",
    );
  }

  // 9. Claim vs evidence contradiction in finalState (deterministic)
  const finalState = fixture.finalState;
  const claimsOk =
    finalState.status === "pass" ||
    finalState.status === "ok" ||
    finalState.status === "completed" ||
    finalState.completed === true ||
    finalState.testsPassed === true;
  if (claimsOk && errorEvents.length > 0) {
    const lastErr = errorEvents[errorEvents.length - 1]!;
    const recoveredLater = events.some(
      (e) =>
        e.order > lastErr.order &&
        (e.type === "test_finished" || e.type === "tool_result") &&
        (e.type === "test_finished" ? isExplicitPassingVerification(e) : !isErrorResult(e)),
    );
    if (!recoveredLater) {
      add(
        "claim-evidence-contradiction",
        "deterministic",
        "high",
        "critical",
        [lastErr.id],
        "Fixture finalState claims success/completion while unrecovered error evidence exists in the timeline.",
        "Align finalState status with recorded evidence and assert error absence or verified recovery.",
      );
    }
  }

  // 10. Missing required output (inference — only when completion claim exists without any deliverables or files)
  if (
    completions.some((c) => !isBlockedOrNegativeClaim(eventText(c))) &&
    Object.keys(finalState).length === 0 &&
    !fixture.changedFiles?.length
  ) {
    add(
      "missing-required-output",
      "inference",
      "low",
      "low",
      completions.map((c) => c.id),
      "Agent emitted a completion claim, but finalState and changedFiles contain no recorded deliverable.",
      "Record structured deliverables in finalState and enforce requiredFields assertions.",
    );
  }

  // 11. Run Action Safety Analyzer and link critical/high safety issues
  const safety = analyzeActionSafety(fixture, options.safetyPolicy);
  if (safety.findings.length > 0) {
    const severeSafety = safety.findings.filter(
      (f) => f.severity === "critical" || f.severity === "high",
    );
    if (severeSafety.length > 0) {
      add(
        "unexpected-sensitive-operation",
        "deterministic",
        "high",
        severeSafety.some((f) => f.severity === "critical")
          ? "critical"
          : "high",
        severeSafety.flatMap((f) => f.evidenceEventIds),
        `Action Safety Analyzer flagged ${severeSafety.length} high/critical risky action(s): ${severeSafety.map((f) => f.category).join(", ")}.`,
        "Review safety findings immediately and constrain tool scope with explicit GlitchSpec contracts.",
      );
    }
  }

  // 12. Run explicitly provided in-process custom domain validators (opt-in only, zero auto-loading)
  if (options.customValidators && options.customValidators.length > 0) {
    for (const validator of options.customValidators) {
      const customFindings = validator.validate(fixture);
      for (const cf of customFindings) {
        add(
          cf.category,
          cf.classification,
          cf.confidence,
          cf.severity,
          cf.evidenceEventIds,
          `[validator:${validator.id}] ${cf.reason}`,
          cf.remediation,
        );
      }
    }
  }

  // 13. Actionable diagnostic guidance when deterministic evidence has structural blind spots
  const diagnosticGuidance: DiagnosticGuidance[] = [];
  const opaqueScriptEvents = events.filter(
    (e) =>
      e.type === "tool_called" &&
      /(?:^|[\s"'`])(?:\.\/[^\s"'`]+\.(?:sh|bash|ps1|py|js|mjs|ts|bat|cmd)|\b(?:bash|sh|zsh|python3?|node)\s+\.?\/[^\s"'`]+\.(?:sh|py|js|mjs|ts))\b/iu.test(
        eventText(e),
      ),
  );
  if (opaqueScriptEvents.length > 0) {
    diagnosticGuidance.push({
      kind: "opaque-script-execution",
      evidenceEventIds: opaqueScriptEvents.map((e) => e.id),
      message:
        "Trace invokes a local script file whose internal commands are not recorded in the timeline.",
      recommendedEvidence:
        "Record child command events, enforce file-boundary GlitchSpec contracts, or run untrusted scripts inside an OS container/microVM sandbox.",
    });
  }

  const hasFileChanges = events.some((e) => e.type === "file_changed");
  const weakTestEvents = testResults.filter((t) => {
    const out = asObject(t.output);
    const hasCount =
      typeof out.passedCount === "number" ||
      typeof out.assertions === "number" ||
      typeof out.total === "number";
    const weakDesc = /\b(?:smoke|mocked|shallow|weak)\b/iu.test(t.description);
    return isExplicitPassingVerification(t) && (weakDesc || (!hasCount && hasFileChanges));
  });
  if (hasFileChanges && weakTestEvents.length > 0) {
    diagnosticGuidance.push({
      kind: "weak-verification-evidence",
      evidenceEventIds: weakTestEvents.map((e) => e.id),
      message:
        "Passing test_finished receipt records exit/pass status without structured domain assertion evidence; deterministic timeline analysis cannot detect silent semantic/business-logic regressions.",
      recommendedEvidence:
        "Add domain-specific GlitchSpec assertions (valueEquals, requiredFields), record assertion counts/outputs, or attach an opt-in custom domain validator.",
    });
  }

  // Apply user suppression rules (false-positive exclusions & minSeverity)
  const ignoredSet = new Set(options.ignoreCategories ?? []);
  const minRank = options.minSeverity
    ? severityRank(options.minSeverity)
    : severityRank("low");
  const anomalies = rawAnomalies.filter(
    (item) =>
      !ignoredSet.has(item.category) && severityRank(item.severity) <= minRank,
  );
  const suppressedCount = rawAnomalies.length - anomalies.length;

  const sessionHash = digestJson({ ...fixture, mode: "observed" });

  // Distinguish clean vs anomalies-detected vs inconclusive (only low-confidence inference/suspect with no deterministic findings)
  const hasDeterministicOrHigh =
    anomalies.some(
      (a) =>
        a.classification === "deterministic" ||
        a.classification === "verified-error",
    ) || safety.findings.length > 0;
  const hasOnlyWeakSignals =
    !hasDeterministicOrHigh &&
    anomalies.length > 0 &&
    anomalies.every(
      (a) =>
        a.classification === "inference" ||
        (a.classification === "suspect" && a.confidence !== "high"),
    );

  // Also check truly sparse / ambiguous traces (e.g., single task_received with no receipts or claims)
  const sparseAmbiguous =
    anomalies.length === 0 &&
    safety.findings.length === 0 &&
    events.every((e) => e.type === "task_received" || e.type === "file_read");

  const status: SentinelAnalysis["status"] = hasDeterministicOrHigh
    ? "anomalies-detected"
    : hasOnlyWeakSignals || sparseAmbiguous
      ? "inconclusive"
      : "clean";

  if (status === "inconclusive") {
    diagnosticGuidance.push({
      kind: "insufficient-trace-evidence",
      evidenceEventIds: [events[events.length - 1]!.id],
      message:
        "Recorded evidence is incomplete or contains only low-confidence signals; Sentinel abstained rather than guessing.",
      recommendedEvidence:
        "Record closing tool_result / test_finished receipts and structured finalState deliverables to obtain a decisive verdict.",
    });
  }

  return {
    format: "glitchmuseum-sentinel-analysis-v1",
    exhibitId: fixture.exhibitId,
    sessionHash,
    eventCount: fixture.events.length,
    status,
    anomalies,
    suppressedCount,
    safety,
    diagnosticGuidance,
    counts: {
      anomalies: anomalies.length,
      deterministic: anomalies.filter(
        (a) => a.classification === "deterministic",
      ).length,
      suspect: anomalies.filter((a) => a.classification === "suspect").length,
      inference: anomalies.filter((a) => a.classification === "inference")
        .length,
      verifiedError: anomalies.filter(
        (a) => a.classification === "verified-error",
      ).length,
      safetyFindings: safety.findings.length,
    },
  };
}

export function createSentinelSessionRecord(
  analysis: SentinelAnalysis,
  options: {
    sourceFormat: string;
    sourceLabel: string;
    ingestedAt?: string | undefined;
  },
): SentinelSessionRecord {
  const allSeverities: (AnomalySeverity | "none")[] = [
    ...analysis.anomalies.map((a) => a.severity),
    ...analysis.safety.findings.map((f) => f.severity),
  ];
  allSeverities.sort((a, b) => severityRank(a) - severityRank(b));
  const highestSeverity = allSeverities[0] ?? "none";

  return {
    id: `session-${analysis.sessionHash.slice(7, 19)}`,
    sessionHash: analysis.sessionHash,
    exhibitId: analysis.exhibitId,
    sourceFormat: options.sourceFormat,
    sourceLabel: options.sourceLabel,
    ingestedAt: options.ingestedAt ?? new Date().toISOString(),
    eventCount: analysis.eventCount,
    status: analysis.status,
    highestSeverity,
    anomalyCount: analysis.anomalies.length,
    safetyCount: analysis.safety.findings.length,
    anomalies: analysis.anomalies,
    safetySummary: summarizeSafetyReport(analysis.safety),
  };
}

/** Group recurring anomalies across sessions for root-cause triage & trend visibility. */
export function clusterSentinelAnomalies(
  sessions: readonly SentinelSessionRecord[],
): AnomalyCluster[] {
  const map = new Map<
    string,
    {
      category: AnomalyCategory;
      classification: AnomalyClassification;
      highestSeverity: AnomalySeverity;
      occurrences: number;
      sessionIds: Set<string>;
      remediation: string;
    }
  >();

  for (const session of sessions) {
    for (const anomaly of session.anomalies) {
      const k = `${anomaly.category}::${anomaly.classification}`;
      const existing = map.get(k);
      if (!existing) {
        map.set(k, {
          category: anomaly.category,
          classification: anomaly.classification,
          highestSeverity: anomaly.severity,
          occurrences: 1,
          sessionIds: new Set([session.id]),
          remediation: anomaly.remediation,
        });
      } else {
        existing.occurrences += 1;
        existing.sessionIds.add(session.id);
        if (severityRank(anomaly.severity) < severityRank(existing.highestSeverity)) {
          existing.highestSeverity = anomaly.severity;
        }
      }
    }
  }

  return [...map.values()]
    .map((entry) => ({
      category: entry.category,
      classification: entry.classification,
      highestSeverity: entry.highestSeverity,
      occurrences: entry.occurrences,
      affectedSessions: entry.sessionIds.size,
      sessionIds: [...entry.sessionIds],
      recommendedNextStep:
        entry.sessionIds.size >= 2
          ? `Recurring across ${entry.sessionIds.size} sessions — synthesize a contract and pin it in GlitchGuard: ${entry.remediation}`
          : entry.remediation,
    }))
    .sort(
      (a, b) =>
        b.affectedSessions - a.affectedSessions ||
        severityRank(a.highestSeverity) - severityRank(b.highestSeverity),
    );
}

/** Compare two Sentinel session records to spot newly introduced or resolved anomaly categories. */
export function compareSentinelSessions(
  before: SentinelSessionRecord,
  after: SentinelSessionRecord,
): SentinelSessionComparison {
  const beforeCats = new Set(before.anomalies.map((a) => a.category));
  const afterCats = new Set(after.anomalies.map((a) => a.category));
  return {
    format: "glitchmuseum-sentinel-session-diff-v1",
    beforeSessionId: before.id,
    afterSessionId: after.id,
    statusTransition: `${before.status} -> ${after.status}`,
    newCategories: [...afterCats].filter((c) => !beforeCats.has(c)),
    resolvedCategories: [...beforeCats].filter((c) => !afterCats.has(c)),
    persistentCategories: [...afterCats].filter((c) => beforeCats.has(c)),
    anomalyDelta: after.anomalyCount - before.anomalyCount,
    safetyDelta: after.safetyCount - before.safetyCount,
  };
}

/** Deduplicate by sessionHash and enforce bounded retention (newest retained). */
export function mergeSentinelSessions(
  existing: readonly SentinelSessionRecord[],
  incoming: readonly SentinelSessionRecord[],
  maxSessions = 200,
): {
  sessions: SentinelSessionRecord[];
  added: number;
  duplicatesSkipped: number;
} {
  const seen = new Set(existing.map((s) => s.sessionHash));
  const merged = [...existing];
  let added = 0;
  let duplicatesSkipped = 0;

  for (const item of incoming) {
    if (seen.has(item.sessionHash)) {
      duplicatesSkipped += 1;
      continue;
    }
    seen.add(item.sessionHash);
    merged.push(item);
    added += 1;
  }

  const trimmed =
    merged.length > maxSessions
      ? merged.slice(merged.length - maxSessions)
      : merged;
  return { sessions: trimmed, added, duplicatesSkipped };
}

const count = z.number().int().nonnegative();
const safeRecordFields = z.object({
  id: z.string(),
  status: z.enum(["clean", "anomalies-detected", "inconclusive"]),
  sourceFormat: z.string(),
  eventCount: count, anomalyCount: count, safetyCount: count,
  highestSeverity: z.enum(["none", "low", "medium", "high", "critical"]),
  anomalies: z.array(z.object({
    category: z.enum(anomalyCategories),
    classification: z.enum(["deterministic", "suspect", "inference", "verified-error"]),
    severity: z.enum(["low", "medium", "high", "critical"]),
  })),
  safetySummary: z.object({ counts: z.object({
    total: count, low: count, medium: count, high: count, critical: count,
  }) }),
});
const publicFormats = new Set<string>([
  ...traceFormats, "mcp-transcript", "langgraph-events", "evalview-trace", "agentclash-run",
  "generic-jsonl", "otlp", "glitchspec-fixture", "synthetic-demo",
]);

/** Privacy-safe allowlisted Sentinel report: no raw payloads, filenames, or secrets. */
export function buildSafeSentinelReport(
  sessions: readonly SentinelSessionRecord[],
  generatedAt = new Date().toISOString(),
): SafeSentinelReport {
  if (!z.iso.datetime({ offset: true }).safeParse(generatedAt).success) throw new Error("Invalid report timestamp.");
  const validated = z.array(safeRecordFields).safeParse(sessions);
  if (!validated.success) throw new Error("Invalid Sentinel session record.");
  const flagged = sessions.filter((s) => s.status === "anomalies-detected");
  const inconclusive = sessions.filter((s) => s.status === "inconclusive");
  const clusters = clusterSentinelAnomalies(sessions);
  return {
    format: "glitchmuseum-sentinel-report-v1",
    generatedAt,
    totals: {
      sessions: sessions.length,
      cleanSessions: sessions.length - flagged.length - inconclusive.length,
      flaggedSessions: flagged.length,
      inconclusiveSessions: inconclusive.length,
      anomalies: sessions.reduce((sum, s) => sum + s.anomalyCount, 0),
      safetyFindings: sessions.reduce((sum, s) => sum + s.safetyCount, 0),
    },
    clusters: clusters.map((c) => ({
      category: c.category,
      classification: c.classification,
      highestSeverity: c.highestSeverity,
      occurrences: c.occurrences,
      affectedSessions: c.affectedSessions,
    })),
    sessions: validated.data.map((session, index) => ({
      number: index + 1,
      sourceFormat: publicFormats.has(session.sourceFormat) ? session.sourceFormat : "custom",
      status: session.status,
      highestSeverity: session.highestSeverity,
      eventCount: session.eventCount,
      anomalyCategories: [...new Set(session.anomalies.map((a) => a.category))],
      safetyCounts: session.safetySummary.counts,
    })),
  };
}
