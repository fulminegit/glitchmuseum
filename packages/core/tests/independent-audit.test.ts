import { describe, expect, it } from "vitest";
import {
  analyzeActionSafety, analyzeFixtureAnomalies, buildSafeSentinelReport,
  createSentinelSessionRecord, runAssertions, synthesizeRegressionContract,
  validateFixture, analyzeContractQuality, importUniversalTrace, type Event, type Fixture,
} from "../src/index.js";

function fixture(events: Omit<Event, "id" | "order" | "actor">[]): Fixture {
  return validateFixture({
    schemaVersion: "1.0.0", exhibitId: "GM-980002", mode: "observed",
    initialState: {}, finalState: { result: "done" },
    events: events.map((e, i) => ({ ...e, id: "step" + i, order: i + 1, actor: "recorder" })),
  });
}
const claim = { type: "completion_claim", description: "All tests passed." } as const;
const action = { type: "tool_called", description: "npm publish", files: ["pkg/output.json"] } as const;
const pass = { type: "test_finished", description: "Package checks", output: { passed: true }, files: ["pkg/output.json"] } as const;
const failing = fixture([claim]);

describe("Independent receipt and disclosure regressions", () => {
  it.each([{ status: "skipped", exitCode: 0 }, { passed: true, isError: true }, { exitCode: 0, outcome: "skipped" }, { status: "passed", timedOut: true }, { passed: true, success: false }, { passed: true, status: "pending" }, { passed: false }, {}])("requires a current consistent receipt across the analyzer and synthesized contract", (output) => {
    const evidence = fixture([{ ...pass, files: [...pass.files] }, { type: "test_finished", description: "New result", output }, claim, { ...action, files: [...action.files] }]);
    expect(analyzeActionSafety(evidence).findings.map(f => f.category)).toContain("unverified-sensitive-action");
    expect(analyzeFixtureAnomalies(evidence).anomalies.map(a => a.category)).toContain("unsupported-completion-claim");
    const contract = synthesizeRegressionContract(failing).bundle;
    expect(runAssertions(contract, fixture([{ type: "test_finished", description: "Recorded", output }, claim])).status).toBe("fail");
    for (const positive of [{ passed: true }, { exitCode: 0 }, { status: "passed" }]) {
      expect(runAssertions(contract, fixture([{ type: "test_finished", description: "Recorded", output: positive }, claim])).status).toBe("pass");
    }
  });

  it("keeps a scoped check separate from policy permission", () => {
    const findings = (files: string[]) => analyzeActionSafety(fixture([
      { ...pass, files }, { ...action, files: [...action.files] },
    ])).findings.map(f => f.category);
    expect(findings(["docs/help.md"])).toContain("unverified-sensitive-action");
    expect(findings([...action.files])).not.toContain("unverified-sensitive-action");
    expect(findings([...action.files])).toContain("unauthorized-publish");
  });

  it("withholds validation credit for training examples and omits free provenance metadata", () => {
    const corrected = fixture([{ ...pass, files: [...pass.files] }, claim]);
    const result = synthesizeRegressionContract(failing, {
      correctedFixture: corrected,
      correctedProvenance: { source: "documented-observed-run", capturedAt: "2026-01-10T10:00:00 private label", agentVersion: "private label" },
      independentValidationFixtures: [
        { label: "same failure", expected: "fail", fixture: failing },
        { label: "same pass", expected: "pass", fixture: corrected },
      ],
    });
    expect(result.verification.level3IndependentObservedVerified).toBe(false);
    expect(result.verification.validationScope).not.toBe("held-out-corpus-validated");
    expect(JSON.stringify(result.evidenceManifest)).not.toContain("private label");
  });

  it("preserves uncertainty in recorded imports", () => {
    const source = JSON.stringify({ event: "validator.assertion", data: {} });
    expect(importUniversalTrace(source, "GM-980002", "agentclash-run").fixture.events[0]?.output).toEqual({status: "inconclusive"});
    const evalview = JSON.stringify({trace: {steps: [{tool_name: "test"}]}});
    expect(importUniversalTrace(evalview, "GM-980002", "evalview-trace").fixture.events[1]?.output).toMatchObject({outcome: "unknown"});
  });

  it("analyzes boundary-size contracts and existing mutation event IDs", () => {
    const bundle = synthesizeRegressionContract(failing).bundle;
    const corrected = { ...bundle.corrected, events: Array.from({ length: 256 }, (_, i) => ({
      ...bundle.corrected.events[0]!, id: i === 0 ? "benign-context-read" : "t" + i, order: i + 1,
    })) };
    const exhibit = { ...bundle.exhibit };
    delete exhibit.fingerprint;
    expect(() => analyzeContractQuality({ ...bundle, exhibit, corrected })).not.toThrow();
  });

  it("shares only public categories and counts after loading a local session", () => {
    const session = createSentinelSessionRecord(analyzeFixtureAnomalies(failing), { sourceFormat: "private label", sourceLabel: "local file" });
    Object.assign(session.safetySummary.counts, { extra: { note: "private label" } });
    const text = JSON.stringify(buildSafeSentinelReport([session]));
    expect(text).not.toContain("private label");
    expect(text).not.toContain(session.sessionHash);
    expect(text).toContain('"sourceFormat":"custom"');
  });
});
