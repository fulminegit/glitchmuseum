import { runAssertions, type Report } from "./evaluate.js";
import { fingerprintBundle } from "./fingerprint.js";
import type { Bundle, Fixture } from "./schema.js";
import { validateBundle, validateFixture } from "./validate.js";

export interface GuardContractEvaluation {
  contractNumber: number;
  exhibitId: string;
  revision: number;
  fingerprint: string;
  status: Report["status"];
  passedChecks: number;
  totalChecks: number;
  previousStatus?: Report["status"] | undefined;
  transition: "newly-regressed" | "fixed" | "persistent-fail" | "stable-pass" | "first-run";
}

export interface GuardRunRecord {
  runId: string;
  timestamp: string;
  fixtureFingerprint: string;
  status: "pass" | "fail";
  counts: {
    contracts: number;
    passed: number;
    failed: number;
    newlyRegressed: number;
    persistentFailures: number;
    fixed: number;
  };
  contracts: GuardContractEvaluation[];
}

export interface GuardCheckResult {
  format: "glitchmuseum-guard-v1";
  capability: "post-hoc-regression-detection";
  disclaimer: string;
  run: GuardRunRecord;
  recurringRegressions: {
    exhibitId: string;
    failureCountInHistory: number;
  }[];
}

export interface SafeGuardReport {
  format: "glitchmuseum-guard-report-v1";
  capability: "post-hoc-regression-detection";
  status: "pass" | "fail";
  counts: GuardRunRecord["counts"];
  contracts: {
    number: number;
    status: "pass" | "fail";
    passedChecks: number;
    totalChecks: number;
    transition: GuardContractEvaluation["transition"];
  }[];
  recurringRegressionCount: number;
}

export interface GuardBaselineEntryRef {
  exhibitId: string;
  revision: number;
  fingerprint: string;
}

export interface GuardBaselineDiff {
  format: "glitchmuseum-guard-baseline-diff-v1";
  status: "ok" | "baseline-weakened";
  integrityModel: "sha256-content-hash-only";
  integrityDisclaimer: string;
  counts: {
    trusted: number;
    proposed: number;
    unchanged: number;
    added: number;
    removed: number;
    modified: number;
  };
  removed: GuardBaselineEntryRef[];
  modified: {
    exhibitId: string;
    trustedFingerprint: string;
    proposedFingerprint: string;
  }[];
  added: GuardBaselineEntryRef[];
  unchanged: GuardBaselineEntryRef[];
}

export interface SafeGuardBaselineDiffReport {
  format: "glitchmuseum-guard-baseline-diff-summary-v1";
  status: "ok" | "baseline-weakened";
  integrityModel: "sha256-content-hash-only";
  counts: GuardBaselineDiff["counts"];
}

/**
 * Compares a trusted reference baseline (e.g., from a protected base branch)
 * against a proposed baseline (e.g., from a pull request) to detect silent
 * contract removals or fingerprint mutations.
 */
export function compareGuardBaselines(
  trusted: readonly GuardBaselineEntryRef[],
  proposed: readonly GuardBaselineEntryRef[],
): GuardBaselineDiff {
  if (!trusted.length) throw new Error("Expected a non-empty trusted baseline.");
  function indexEntries(entries: readonly GuardBaselineEntryRef[]) {
    const byId = new Map<string, GuardBaselineEntryRef>();
    const fingerprints = new Set<string>();
    for (const entry of entries) {
      if (!entry || typeof entry.exhibitId !== "string" || !/^GM-[0-9]{3,8}$/.test(entry.exhibitId) ||
          !Number.isSafeInteger(entry.revision) || entry.revision < 1 ||
          typeof entry.fingerprint !== "string" || !/^sha256:[a-f0-9]{64}$/.test(entry.fingerprint)) {
        throw new Error("Invalid GlitchGuard baseline entry.");
      }
      if (byId.has(entry.exhibitId) || fingerprints.has(entry.fingerprint)) throw new Error("Duplicate GlitchGuard baseline entry.");
      byId.set(entry.exhibitId, entry);
      fingerprints.add(entry.fingerprint);
    }
    return byId;
  }
  const trustedById = indexEntries(trusted);
  const proposedById = indexEntries(proposed);

  const removed: GuardBaselineEntryRef[] = [];
  const modified: GuardBaselineDiff["modified"] = [];
  const unchanged: GuardBaselineEntryRef[] = [];
  const added: GuardBaselineEntryRef[] = [];

  for (const [id, trustedEntry] of trustedById.entries()) {
    const prop = proposedById.get(id);
    if (!prop) {
      removed.push(trustedEntry);
    } else if (prop.fingerprint !== trustedEntry.fingerprint || prop.revision !== trustedEntry.revision) {
      modified.push({
        exhibitId: id,
        trustedFingerprint: trustedEntry.fingerprint,
        proposedFingerprint: prop.fingerprint,
      });
    } else {
      unchanged.push(prop);
    }
  }

  for (const [id, prop] of proposedById.entries()) {
    if (!trustedById.has(id)) {
      added.push(prop);
    }
  }

  const weakened = removed.length > 0 || modified.length > 0;
  return {
    format: "glitchmuseum-guard-baseline-diff-v1",
    status: weakened ? "baseline-weakened" : "ok",
    integrityModel: "sha256-content-hash-only",
    integrityDisclaimer:
      "SHA-256 fingerprints verify content integrity only; they are not cryptographic digital signatures. Protect the trusted baseline via branch protection, CODEOWNERS, or signed commits.",
    counts: {
      trusted: trusted.length,
      proposed: proposed.length,
      unchanged: unchanged.length,
      added: added.length,
      removed: removed.length,
      modified: modified.length,
    },
    removed,
    modified,
    added,
    unchanged,
  };
}

export function summarizeGuardBaselineDiff(
  diff: GuardBaselineDiff,
): SafeGuardBaselineDiffReport {
  return {
    format: "glitchmuseum-guard-baseline-diff-summary-v1",
    status: diff.status,
    integrityModel: diff.integrityModel,
    counts: diff.counts,
  };
}

/**
 * GlitchGuard: evaluates a baseline set of approved GlitchSpec 1.0.0 contracts
 * against observed evidence and compares against historical runs to detect
 * newly reintroduced or recurring regressions before merge.
 */
export function evaluateGuardBaseline(
  contractsInput: readonly unknown[],
  observedInput: unknown,
  history: readonly GuardRunRecord[] = [],
  timestamp = new Date().toISOString(),
): GuardCheckResult {
  if (!contractsInput.length) {
    throw new Error("GlitchGuard requires at least one approved contract bundle.");
  }
  const contracts: Bundle[] = contractsInput.map(validateBundle);
  const seenFingerprints = new Set<string>();
  const seenExhibitIds = new Set<string>();
  for (const bundle of contracts) {
    const fp = bundle.exhibit.fingerprint ?? fingerprintBundle(bundle);
    if (seenFingerprints.has(fp)) {
      throw new Error(
        `Duplicate contract fingerprint (${fp.slice(0, 19)}...) in GlitchGuard baseline.`,
      );
    }
    if (seenExhibitIds.has(bundle.exhibit.id)) {
      throw new Error(
        `Duplicate contract exhibitId "${bundle.exhibit.id}" in GlitchGuard baseline.`,
      );
    }
    seenFingerprints.add(fp);
    seenExhibitIds.add(bundle.exhibit.id);
  }
  const rawFixture: Fixture = validateFixture(observedInput);

  if (rawFixture.events.at(-1)?.type === "tool_called" || rawFixture.events.at(-1)?.type === "test_started" ||
      rawFixture.events.every(e => e.type === "task_received" || e.type === "file_read")) {
    throw new Error("GlitchGuard needs completed observed evidence.");
  }
  const lastRun = history[history.length - 1];
  const lastByFingerprint = new Map(
    (lastRun?.contracts ?? []).map((c) => [c.fingerprint, c.status]),
  );

  const evaluated: GuardContractEvaluation[] = contracts.map((bundle, index) => {
    const fp = bundle.exhibit.fingerprint ?? fingerprintBundle(bundle);
    // Align exhibitId so one observed run can be evaluated across a multi-contract baseline
    const alignedFixture: Fixture = validateFixture({
      ...rawFixture,
      exhibitId: bundle.exhibit.id,
      mode: "observed",
    });
    const report = runAssertions(bundle, alignedFixture);
    const prev = lastByFingerprint.get(fp);
    const transition: GuardContractEvaluation["transition"] =
      prev === undefined
        ? "first-run"
        : prev === "pass" && report.status === "fail"
          ? "newly-regressed"
          : prev === "fail" && report.status === "pass"
            ? "fixed"
            : prev === "fail" && report.status === "fail"
              ? "persistent-fail"
              : "stable-pass";

    return {
      contractNumber: index + 1,
      exhibitId: bundle.exhibit.id,
      revision: bundle.exhibit.revision,
      fingerprint: fp,
      status: report.status,
      passedChecks: report.counts.passed,
      totalChecks: report.counts.total,
      ...(prev !== undefined && { previousStatus: prev }),
      transition,
    };
  });

  const passed = evaluated.filter((c) => c.status === "pass").length;
  const failed = evaluated.length - passed;
  const newlyRegressed = evaluated.filter(
    (c) => c.transition === "newly-regressed",
  ).length;
  const persistentFailures = evaluated.filter(
    (c) => c.transition === "persistent-fail",
  ).length;
  const fixed = evaluated.filter((c) => c.transition === "fixed").length;

  const firstReport = runAssertions(contracts[0]!, {
    ...rawFixture,
    exhibitId: contracts[0]!.exhibit.id,
    mode: "observed",
  });

  const run: GuardRunRecord = {
    runId: `guard-${firstReport.fixtureFingerprint.slice(7, 19)}-${history.length + 1}`,
    timestamp,
    fixtureFingerprint: firstReport.fixtureFingerprint,
    status: failed === 0 ? "pass" : "fail",
    counts: {
      contracts: evaluated.length,
      passed,
      failed,
      newlyRegressed,
      persistentFailures,
      fixed,
    },
    contracts: evaluated,
  };

  // Count recurring regressions across history + current run
  const failureCounts = new Map<string, number>();
  for (const past of [...history, run]) {
    for (const entry of past.contracts) {
      if (entry.status === "fail") {
        failureCounts.set(
          entry.exhibitId,
          (failureCounts.get(entry.exhibitId) ?? 0) + 1,
        );
      }
    }
  }
  const recurringRegressions = [...failureCounts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([exhibitId, failureCountInHistory]) => ({
      exhibitId,
      failureCountInHistory,
    }))
    .sort((a, b) => b.failureCountInHistory - a.failureCountInHistory);

  return {
    format: "glitchmuseum-guard-v1",
    capability: "post-hoc-regression-detection",
    disclaimer:
      "GlitchGuard verifies recorded evidence against approved baseline contracts using SHA-256 content hashes (not cryptographic signatures). It detects regressions prior to merge and does not prevent live runtime agent actions.",
    run,
    recurringRegressions,
  };
}

/** Privacy-safe allowlisted GlitchGuard report for CI logs/PR summaries (zero payloads or authored IDs). */
export function summarizeGuardReport(result: GuardCheckResult): SafeGuardReport {
  return {
    format: "glitchmuseum-guard-report-v1",
    capability: result.capability,
    status: result.run.status,
    counts: result.run.counts,
    contracts: result.run.contracts.map((c) => ({
      number: c.contractNumber,
      status: c.status,
      passedChecks: c.passedChecks,
      totalChecks: c.totalChecks,
      transition: c.transition,
    })),
    recurringRegressionCount: result.recurringRegressions.length,
  };
}
