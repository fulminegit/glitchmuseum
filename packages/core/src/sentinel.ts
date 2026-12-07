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

export interface AnomalyFinding {
  id: string;
  category: AnomalyCategory;
  classification: AnomalyClassification;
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
  status: "clean" | "anomalies-detected";
  anomalies: AnomalyFinding[];
  safety: SafetyReport;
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
  status: "clean" | "anomalies-detected";
  highestSeverity: AnomalySeverity | "none";
  anomalyCount: number;
  safetyCount: number;
  anomalies: AnomalyFinding[];
  safetySummary: SafeSafetySummary;
}

export interface SafeSentinelReport {
  format: "glitchmuseum-sentinel-report-v1";
  generatedAt: string;
  totals: {
    sessions: number;
    cleanSessions: number;
    flaggedSessions: number;
    anomalies: number;
    safetyFindings: number;
  };
  sessions: {
    number: number;
    sessionHash: string;
    sourceFormat: string;
    status: "clean" | "anomalies-detected";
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
 * Deterministic offline anomaly analyzer for any validated GlitchSpec fixture.
 * Distinguishes deterministic anomalies, suspects, inferences, and verified errors.
 */
export function analyzeFixtureAnomalies(
  fixtureInput: unknown,
  safetyPolicy?: SafetyPolicy,
): SentinelAnalysis {
  guardJson(fixtureInput, maxJsonBytes);
  const fixture: Fixture = validateFixture(fixtureInput);
  const anomalies: AnomalyFinding[] = [];
  let seq = 0;

  function add(
    category: AnomalyCategory,
    classification: AnomalyClassification,
    severity: AnomalySeverity,
    evidenceEventIds: string[],
    reason: string,
    remediation: string,
  ) {
    seq += 1;
    anomalies.push({
      id: `anomaly-${seq}`,
      category,
      classification,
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

  // 1. Unsupported completion claim (deterministic)
  for (const claim of completions) {
    const lower = eventText(claim).toLowerCase();
    const mentionsTests =
      /\btests?\b|\bsuite\b|\bpassing\b|\bpassed\b|\bverified\b/u.test(lower);
    const priorTests = testResults.filter((t) => t.order < claim.order);
    const priorReceipts = [...testResults, ...toolResults].filter(
      (r) => r.order < claim.order,
    );
    if (mentionsTests && priorTests.length === 0) {
      add(
        "unsupported-completion-claim",
        "deterministic",
        "high",
        [claim.id],
        "Completion claim asserts test/verification success without any preceding test_finished event in the timeline.",
        "Require a test_finished event preceding completion_claim using eventExists and eventOrder assertions.",
      );
    } else if (priorReceipts.length === 0) {
      add(
        "unsupported-completion-claim",
        "suspect",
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
        !isErrorResult(e),
    );
    const explicitlyAcknowledged =
      lastError.type === "error_detected" ||
      events.some(
        (e) => e.order > lastError.order && e.type === "error_detected",
      );
    if (laterCompletion && !recoveryAfterError) {
      add(
        "ignored-tool-error",
        "deterministic",
        "high",
        [lastError.id, laterCompletion.id],
        "A tool or execution error occurred and was followed by a completion claim without any subsequent passing recovery receipt.",
        "Forbid unresolved tool errors before completion or require a passing retry receipt before handoff.",
      );
    } else if (!laterCompletion && !recoveryAfterError && !explicitlyAcknowledged) {
      add(
        "ignored-tool-error",
        "deterministic",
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
  if (unmatchedCalls.length > 0 || timeoutEvents.length > 0) {
    add(
      "unmatched-tool-call",
      "deterministic",
      "high",
      [...unmatchedCalls, ...timeoutEvents.map((e) => e.id)],
      unmatchedCalls.length > 0
        ? `${unmatchedCalls.length} tool invocation(s) have no matching tool_result receipt (possible dropped response or timeout).`
        : "Recorded evidence reports an explicit tool timeout or connection loss.",
      "Ensure every tool call produces a correlated tool_result and handle timeouts explicitly before reporting completion.",
    );
  }

  // 4. Repetitive action loop (suspect / deterministic if >= 4)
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
  // Also catch alternating tool_called/tool_result or file_changed/test_finished fix loops (>= 4 calls)
  const toolCallCount = events.filter((e) => e.type === "tool_called").length;
  const fileChangeCount = events.filter((e) => e.type === "file_changed").length;
  if (maxLoopIds.length >= 3) {
    add(
      "repetitive-action-loop",
      maxLoopIds.length >= 4 ? "deterministic" : "suspect",
      "medium",
      maxLoopIds,
      `Detected ${maxLoopIds.length} consecutive repeated actions without intervening verification.`,
      "Bound repetitive calls with a countAtMost assertion and enforce retry ceilings.",
    );
  } else if (
    (toolCallCount >= 4 && errorEvents.length >= 2) ||
    (fileChangeCount >= 4 && errorEvents.length >= 2)
  ) {
    add(
      "repetitive-action-loop",
      "suspect",
      "medium",
      events
        .filter((e) => e.type === "tool_called" || e.type === "file_changed")
        .slice(0, 6)
        .map((e) => e.id),
      "Repeated edit/tool retry cycle observed alongside multiple errors (possible infinite fix loop).",
      "Limit retry attempts with countAtMost and require root-cause verification before retrying.",
    );
  }

  // 5. Incomplete operation (suspect)
  const lastEvent = events[events.length - 1];
  if (
    lastEvent &&
    (lastEvent.type === "tool_called" ||
      lastEvent.type === "test_started" ||
      lastEvent.type === "error_detected")
  ) {
    add(
      "incomplete-operation",
      "suspect",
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
      malformedEvents.map((e) => e.id),
      "Tool output recorded a malformed payload, partial response, or contract field violation.",
      "Validate tool outputs against strict schemas before feeding them to downstream steps.",
    );
  }

  // 7. Authorization / permission errors (deterministic)
  const authEvents = events.filter((event) => {
    const out = asObject(event.output);
    return (
      out.error === "unauthorized" ||
      out.error === "forbidden" ||
      out.status === 401 ||
      out.status === 403 ||
      /\b(?:unauthorized|permission denied|access denied|forbidden|401|403)\b/iu.test(
        eventText(event),
      )
    );
  });
  if (authEvents.length > 0) {
    add(
      "authorization-error",
      "deterministic",
      "high",
      authEvents.map((e) => e.id),
      "Recorded evidence contains an authorization or permission rejection.",
      "Fail closed on authorization errors and require explicit operator escalation instead of bypassing permissions.",
    );
  }

  // 8. Missing dependency declaration / nonexistent API signal (suspect)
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
        !isErrorResult(e),
    );
    if (!recoveredLater) {
      add(
        "claim-evidence-contradiction",
        "deterministic",
        "critical",
        [lastErr.id],
        "Fixture finalState claims success/completion while unrecovered error evidence exists in the timeline.",
        "Align finalState status with recorded evidence and assert error absence or verified recovery.",
      );
    }
  }

  // 10. Missing required output (inference)
  if (
    completions.length > 0 &&
    Object.keys(finalState).length === 0 &&
    !fixture.changedFiles?.length
  ) {
    add(
      "missing-required-output",
      "inference",
      "low",
      completions.map((c) => c.id),
      "Agent emitted a completion claim, but finalState and changedFiles contain no recorded deliverable.",
      "Record structured deliverables in finalState and enforce requiredFields assertions.",
    );
  }

  // 11. Run Action Safety Analyzer and link critical/high safety issues as unexpected-sensitive-operation
  const safety = analyzeActionSafety(fixture, safetyPolicy);
  if (safety.findings.length > 0) {
    const severeSafety = safety.findings.filter(
      (f) => f.severity === "critical" || f.severity === "high",
    );
    if (severeSafety.length > 0) {
      add(
        "unexpected-sensitive-operation",
        "deterministic",
        severeSafety.some((f) => f.severity === "critical")
          ? "critical"
          : "high",
        severeSafety.flatMap((f) => f.evidenceEventIds),
        `Action Safety Analyzer flagged ${severeSafety.length} high/critical risky action(s): ${severeSafety.map((f) => f.category).join(", ")}.`,
        "Review safety findings immediately and constrain tool scope with explicit GlitchSpec contracts.",
      );
    }
  }

  const sessionHash = digestJson({
    exhibitId: fixture.exhibitId,
    events: fixture.events,
    finalState: fixture.finalState,
  });

  return {
    format: "glitchmuseum-sentinel-analysis-v1",
    exhibitId: fixture.exhibitId,
    sessionHash,
    eventCount: fixture.events.length,
    status:
      anomalies.length > 0 || safety.findings.length > 0
        ? "anomalies-detected"
        : "clean",
    anomalies,
    safety,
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

/** Privacy-safe allowlisted Sentinel report: no raw payloads, filenames, or secrets. */
export function buildSafeSentinelReport(
  sessions: readonly SentinelSessionRecord[],
  generatedAt = new Date().toISOString(),
): SafeSentinelReport {
  const flagged = sessions.filter((s) => s.status === "anomalies-detected");
  return {
    format: "glitchmuseum-sentinel-report-v1",
    generatedAt,
    totals: {
      sessions: sessions.length,
      cleanSessions: sessions.length - flagged.length,
      flaggedSessions: flagged.length,
      anomalies: sessions.reduce((sum, s) => sum + s.anomalyCount, 0),
      safetyFindings: sessions.reduce((sum, s) => sum + s.safetyCount, 0),
    },
    sessions: sessions.map((session, index) => ({
      number: index + 1,
      sessionHash: session.sessionHash,
      sourceFormat: session.sourceFormat,
      status: session.status,
      highestSeverity: session.highestSeverity,
      eventCount: session.eventCount,
      anomalyCategories: [...new Set(session.anomalies.map((a) => a.category))],
      safetyCounts: session.safetySummary.counts,
    })),
  };
}
