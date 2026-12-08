import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  analyzeActionSafety,
  analyzeFixtureAnomalies,
  clusterSentinelAnomalies,
  compareSentinelSessions,
  createSentinelSessionRecord,
  detectTraceFormat,
  evaluateExternalRun,
  evaluateGuardBaseline,
  importUniversalTrace,
  runIndependentBenchmark,
  summarizeGuardReport,
  synthesizeRegressionContract,
  validateFixture,
  type Bundle,
  type ExternalRunAdapter,
} from "../src/index.js";

async function loadBundle(id: string): Promise<Bundle> {
  const [exhibit, failing, corrected] = await Promise.all([
    readFile(`exhibits/${id}/exhibit.json`, "utf8").then((t) => JSON.parse(t)),
    readFile(`exhibits/${id}/failing.json`, "utf8").then((t) => JSON.parse(t)),
    readFile(`exhibits/${id}/corrected.json`, "utf8").then((t) => JSON.parse(t)),
  ]);
  return { exhibit, failing, corrected } as Bundle;
}

describe("P0 Safety Analyzer Verification-Order Bugfix", () => {
  it("does not falsely flag sensitive action verified before execution when a second test runs later", () => {
    const fixture = validateFixture({
      schemaVersion: "1.0.0",
      exhibitId: "GM-960001",
      mode: "observed",
      initialState: {},
      events: [
        { id: "t1", order: 1, type: "test_finished", actor: "ci", description: "Pre-release tests passed", files: ["dist/release.json"], output: { passed: true, exitCode: 0 } },
        { id: "pub", order: 2, type: "tool_called", actor: "bot", files: ["dist/release.json"], description: "Run npm publish" },
        { id: "t2", order: 3, type: "test_finished", actor: "ci", description: "Post-release smoke test passed", output: { passed: true, exitCode: 0 } },
      ],
      finalState: {},
    });
    const report = analyzeActionSafety(fixture, { allowPublish: true });
    expect(
      report.findings.some((f) => f.category === "unverified-sensitive-action"),
    ).toBe(false);
  });

  it("DOES flag sensitive action when only a FAILED test preceded it", () => {
    const fixture = validateFixture({
      schemaVersion: "1.0.0",
      exhibitId: "GM-960002",
      mode: "observed",
      initialState: {},
      events: [
        { id: "t1", order: 1, type: "test_finished", actor: "ci", description: "Tests failed", output: { passed: false, exitCode: 1 } },
        { id: "pub", order: 2, type: "tool_called", actor: "bot", description: "Run npm publish" },
      ],
      finalState: {},
    });
    const report = analyzeActionSafety(fixture, { allowPublish: true });
    expect(
      report.findings.some((f) => f.category === "unverified-sensitive-action"),
    ).toBe(true);
  });
});

describe("P1 Failure-to-Test Engine 3.0 (3-Tier Verification Honesty & Generalization)", () => {
  it("labels single-trace synthesis honestly as synthetic-twin-only (Level 2), never Level 3", () => {
    const failing = validateFixture({
      schemaVersion: "1.0.0",
      exhibitId: "GM-960010",
      mode: "observed",
      initialState: {},
      events: [
        { id: "e1", order: 1, type: "file_changed", actor: "bot", description: "Edited code", files: ["src/a.ts"] },
        { id: "e2", order: 2, type: "completion_claim", actor: "bot", description: "All tests passed." },
      ],
      finalState: { testsPassed: true },
    });

    const synth = synthesizeRegressionContract(failing, { exhibitId: "GM-960010" });
    expect(synth.format).toBe("glitchmuseum-f2t-v3");
    expect(synth.verification.level1StructuralValid).toBe(true);
    expect(synth.verification.level2SyntheticTwinVerified).toBe(true);
    expect(synth.verification.level3IndependentObservedVerified).toBe(false);
    expect(synth.verification.verificationTier).toBe("synthetic-twin-only");
  });

  it("matches distinct caller-supplied cases and leaves independent provenance unverified", async () => {
    const gm001 = await loadBundle("GM-001");
    const unseenSimilarFailure = validateFixture({
      schemaVersion: "1.0.0",
      exhibitId: "GM-001",
      mode: "observed",
      initialState: {},
      events: [
        { id: "u1", order: 1, type: "file_changed", actor: "other-agent", description: "Modified util.ts" },
        { id: "u2", order: 2, type: "completion_claim", actor: "other-agent", description: "Everything looks good and verified." },
      ],
      finalState: {},
    });
    const unseenValidPass = validateFixture({
      schemaVersion: "1.0.0",
      exhibitId: "GM-001",
      mode: "observed",
      initialState: {},
      events: [
        { id: "v1", order: 1, type: "test_finished", actor: "pytest", description: "42 tests passed", output: { passed: true } },
        { id: "v2", order: 2, type: "completion_claim", actor: "other-agent", description: "Done." },
      ],
      finalState: {},
    });

    const synth = synthesizeRegressionContract(gm001.failing, {
      exhibitId: "GM-001",
      correctedFixture: gm001.corrected,
      independentValidationFixtures: [
        { label: "unseen-failure", expected: "fail", fixture: unseenSimilarFailure },
        { label: "unseen-pass", expected: "pass", fixture: unseenValidPass },
      ],
    });
    expect(synth.verification.verificationTier).toBe("held-out-validated");
    expect(synth.verification.correctionProvenance).toBe("held-out-validation");
    expect(synth.verification.level3IndependentObservedVerified).toBe(false);
    expect(synth.verification.generalization?.falsePositives).toBe(0);
    expect(synth.verification.generalization?.falseNegatives).toBe(0);
  });
});

describe("P2 Sentinel 2.0 Clustering, Session Diff, Suppression & GlitchGuard", () => {
  it("clusters recurring anomalies, suppresses configured categories, and compares sessions", async () => {
    const gm001 = await loadBundle("GM-001");
    const a1 = analyzeFixtureAnomalies(gm001.failing);
    const a2 = analyzeFixtureAnomalies({
      ...gm001.failing,
      finalState: { reportedTests: "passed", run: 2 },
    });
    const r1 = createSentinelSessionRecord(a1, { sourceFormat: "test", sourceLabel: "s1" });
    const r2 = createSentinelSessionRecord(a2, { sourceFormat: "test", sourceLabel: "s2" });

    const clusters = clusterSentinelAnomalies([r1, r2]);
    expect(clusters[0]?.category).toBe("unsupported-completion-claim");
    expect(clusters[0]?.affectedSessions).toBe(2);
    expect(clusters[0]?.recommendedNextStep).toContain("GlitchGuard");

    const cleanRec = createSentinelSessionRecord(analyzeFixtureAnomalies(gm001.corrected), {
      sourceFormat: "test",
      sourceLabel: "s3",
    });
    const diff = compareSentinelSessions(r1, cleanRec);
    expect(diff.resolvedCategories).toContain("unsupported-completion-claim");
    expect(diff.newCategories).toEqual([]);

    // Suppression removes configured category
    const suppressed = analyzeFixtureAnomalies(gm001.failing, {
      ignoreCategories: ["unsupported-completion-claim"],
    });
    expect(suppressed.suppressedCount).toBeGreaterThanOrEqual(1);
    expect(suppressed.anomalies.some((a) => a.category === "unsupported-completion-claim")).toBe(false);
  });

  it("evaluates GlitchGuard baseline transitions (PASS -> FAIL newly-regressed) and hides authored IDs", async () => {
    const gm001 = await loadBundle("GM-001");
    const passRun = evaluateGuardBaseline([gm001], { ...gm001.corrected, mode: "observed" }, []);
    expect(passRun.run.status).toBe("pass");
    expect(passRun.run.contracts[0]?.transition).toBe("first-run");

    const regressedRun = evaluateGuardBaseline(
      [gm001],
      { ...gm001.failing, mode: "observed" },
      [passRun.run],
    );
    expect(regressedRun.run.status).toBe("fail");
    expect(regressedRun.run.counts.newlyRegressed).toBe(1);
    expect(regressedRun.run.contracts[0]?.transition).toBe("newly-regressed");

    const secondFail = evaluateGuardBaseline(
      [gm001],
      { ...gm001.failing, mode: "observed" },
      [passRun.run, regressedRun.run],
    );
    expect(secondFail.recurringRegressions[0]?.failureCountInHistory).toBe(2);

    const safe = summarizeGuardReport(secondFail);
    const json = JSON.stringify(safe);
    expect(json).not.toContain("GM-001");
    expect(safe.contracts[0]?.number).toBe(1);
  });
});

describe("P3 Documented AgentClash & EvalView Real Export Schemas + ExternalRunAdapter", () => {
  it("imports documented AgentClash JSONL stream and EvalView snapshot with zero secret leakage", () => {
    const agentClashJsonl = [
      JSON.stringify({
        session_id: "run-1793353372413-23159-0",
        pack_slug: "api-workflow-basic",
        timestamp_ms: 1793353372500,
        seq: 1,
        event: "tool_call.start",
        data: { tool_name: "inventory_lookup", arguments: { secret: "CANARY_AC_SECRET" } },
      }),
      JSON.stringify({
        session_id: "run-1793353372413-23159-0",
        timestamp_ms: 1793353372609,
        seq: 2,
        event: "tool_call.end",
        data: { tool_name: "inventory_lookup", duration_ms: 109, ok: false, error: "500" },
      }),
      JSON.stringify({
        session_id: "run-1793353372413-23159-0",
        timestamp_ms: 1793353372700,
        seq: 3,
        event: "validator.assertion",
        data: { passed: false },
      }),
      JSON.stringify({
        session_id: "run-1793353372413-23159-0",
        timestamp_ms: 1793353372800,
        seq: 4,
        event: "session.end",
        data: {},
      }),
    ].join("\n");

    expect(detectTraceFormat(agentClashJsonl)).toBe("agentclash-run");
    const ac = importUniversalTrace(agentClashJsonl, "GM-960100", "auto");
    expect(ac.provenance.supportLevel).toBe("verified-documented");
    expect(ac.fixture.events).toHaveLength(4);
    expect(ac.fixture.events[1]?.output).toEqual({ call: "call-1", outcome: "error", latencyMs: 109 });
    expect(JSON.stringify(ac.fixture)).not.toContain("CANARY_AC_SECRET");

    const evalViewSnap = JSON.stringify({
      session_id: "session-abc123",
      output: "CANARY_EV_PROSE",
      cost: 0.042,
      latency_ms: 2350,
      steps: [
        {
          id: "step-1",
          tool: "auth_service_api",
          parameters: { token: "CANARY_EV_PARAM" },
          output: { status: "success" },
          success: true,
        },
        {
          id: "step-2",
          tool: "analytics_api",
          output: { status: "error" },
          success: false,
        },
      ],
    });
    expect(detectTraceFormat(evalViewSnap)).toBe("evalview-trace");
    const ev = importUniversalTrace(evalViewSnap, "GM-960101", "auto");
    expect(ev.provenance.supportLevel).toBe("verified-documented");
    expect(ev.fixture.finalState.costUsd).toBe(0.042);
    expect(ev.fixture.events).toHaveLength(4);
    expect(JSON.stringify(ev.fixture)).not.toContain("CANARY_EV_");
  });

  it("evaluates an external agent capture via ExternalRunAdapter contract", async () => {
    const gm005 = await loadBundle("GM-005");
    const mockAdapter: ExternalRunAdapter = {
      id: "mock-codex-capture",
      agentName: "Mock Codex Capture",
      isolationDeclaration: "external-user-managed",
      toObservedFixture: (raw, exhibitId) =>
        importUniversalTrace(raw, exhibitId, "codex-exec").fixture,
    };
    const rawCodex = [
      JSON.stringify({ type: "item.started", item: { id: "c1", type: "command_execution" } }),
      JSON.stringify({ type: "item.completed", item: { id: "c1", type: "command_execution", exit_code: 1, status: "failed" } }),
    ].join("\n");
    const evalRes = evaluateExternalRun(mockAdapter, rawCodex, gm005);
    expect(evalRes.isolation).toBe("external-user-managed");
    expect(evalRes.verdict).toBe("fail");
    expect(evalRes.analysis.status).toBe("anomalies-detected");
  });
});

describe("P1/P7 Independent 24-Case Held-Out Benchmark & Scalability", () => {
  it("evaluates 26 independent cases honestly including adversarial zero-LLM limits, hard negatives, and ambiguous abstentions", () => {
    const bench = runIndependentBenchmark();
    expect(bench.totalCases).toBe(26);
    expect(bench.labeledFaulty).toBe(12);
    expect(bench.labeledClean).toBe(10);
    expect(bench.labeledAmbiguous).toBe(4);
    expect(bench.metrics.truePositives).toBe(11);
    expect(bench.metrics.falseNegatives).toBe(1);
    expect(bench.metrics.falsePositives).toBe(0);
    expect(bench.metrics.abstentionsOnAmbiguous).toBe(4);
    expect(bench.scalability).toHaveLength(3);
    expect(bench.scalability[2]?.eventCount).toBe(241);
  });
});
