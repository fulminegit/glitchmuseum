import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  analyzeContractQuality,
  analyzeFixtureAnomalies,
  runVersionedEvalCorpusV1,
  synthesizeRegressionContract,
  validateBundle,
  validateFixture,
  type Bundle,
  type CustomTraceValidator,
} from "../src/index.js";

async function loadExhibit(id: string): Promise<Bundle> {
  const [exhibit, failing, corrected] = await Promise.all([
    readFile(`exhibits/${id}/exhibit.json`, "utf8").then((t) => JSON.parse(t)),
    readFile(`exhibits/${id}/failing.json`, "utf8").then((t) => JSON.parse(t)),
    readFile(`exhibits/${id}/corrected.json`, "utf8").then((t) => JSON.parse(t)),
  ]);
  return validateBundle({ exhibit, failing, corrected });
}

describe("P0 Rigorous Provenance & Portable Privacy-Safe EvidenceManifest", () => {
  it("never promotes a self-declared observed flag to independent verification and strips canary references from EvidenceManifest", async () => {
    const gm001 = await loadExhibit("GM-001");
    const canaryRef = "https://private-corp.internal/runs/CANARY_MANIFEST_URL_7781";
    const synth = synthesizeRegressionContract(gm001.failing, {
      exhibitId: "GM-001",
      correctedFixture: gm001.corrected,
      correctedProvenance: {
        source: "documented-observed-run",
        reference: canaryRef,
        agentVersion: "codex-cli 0.9.1",
        capturedAt: "2026-12-07T22:00:00Z",
        artifactHashes: [`sha256:${"a".repeat(64)}`],
      },
    });

    // Self-declared provenance NEVER grants Level 3 independent verification!
    expect(synth.verification.level3IndependentObservedVerified).toBe(false);
    expect(synth.verification.verificationTier).toBe("self-declared-observed");
    expect(synth.verification.evidenceOrigin).toBe(
      "observed-with-declared-hashes",
    );
    expect(synth.verification.integrityStatus).toBe("sha256-verified");
    expect(synth.verification.authenticityStatus).toBe("unverified-self-declared");
    expect(synth.verification.validationScope).toBe("self-declared-observed");

    // Portable EvidenceManifest preserves hashes & metadata while leaking ZERO user URLs/paths
    expect(synth.evidenceManifest.format).toBe(
      "glitchmuseum-evidence-manifest-v1",
    );
    expect(synth.evidenceManifest.agentVersion).toBeUndefined();
    expect(synth.evidenceManifest.timestamp).toBeUndefined();
    expect(synth.evidenceManifest.artifactHashes.externalArtifactHashes).toBeUndefined();
    const manifestJson = JSON.stringify(synth.evidenceManifest);
    expect(manifestJson).not.toContain("CANARY_MANIFEST_URL_7781");
    expect(manifestJson).not.toContain("private-corp.internal");
  });
});

describe("P2 Contract Quality Diagnostics (Equivalence & Controlled Mutation Testing)", () => {
  it("rates strong behavioral contracts cleanly and flags weak or overly-specific contracts", async () => {
    const gm001 = await loadExhibit("GM-001");
    const strong = analyzeContractQuality(gm001);
    expect(strong.discriminating).toBe(true);
    expect(strong.equivalenceChecks.passRate).toBe(1);
    expect(strong.mutationTesting.killed).toBeGreaterThanOrEqual(2);
    expect(strong.status).toBe("strong");

    // Overly specific contract pinning exact event.id
    const overlySpecific: Bundle = JSON.parse(JSON.stringify(gm001));
    overlySpecific.exhibit.assertions = [
      {
        id: "pinned-id-rule",
        description: "Pins concrete event id",
        op: "eventExists",
        event: { type: "test_finished", id: gm001.corrected.events.find((e) => e.type === "test_finished")!.id },
      },
    ];
    delete overlySpecific.exhibit.fingerprint;
    const osReport = analyzeContractQuality(overlySpecific);
    expect(osReport.status).toBe("overly-specific");
    expect(osReport.overlySpecificWarnings.length).toBeGreaterThanOrEqual(1);

    // Weak non-discriminating contract that passes on BOTH failing and corrected
    const weak: Bundle = JSON.parse(JSON.stringify(gm001));
    weak.exhibit.assertions = [
      {
        id: "always-passes",
        description: "Always passes",
        op: "eventExists",
        event: { type: "task_received" },
      },
    ];
    delete weak.exhibit.fingerprint;
    const weakReport = analyzeContractQuality(weak);
    expect(weakReport.discriminating).toBe(false);
    expect(weakReport.status).toBe("weak");
    expect(weakReport.weakContractWarnings.length).toBeGreaterThanOrEqual(1);
  });
});

describe("P2 Advanced Analysis: Opt-In Custom Domain Validators & Missing-Evidence Guidance", () => {
  it("emits actionable guidance on opaque scripts & weak tests without inflating FPs, and runs opt-in custom validators", () => {
    const opaqueScriptFixture = validateFixture({
      schemaVersion: "1.0.0",
      exhibitId: "GM-975001",
      mode: "observed",
      initialState: {},
      events: [
        { id: "c1", order: 1, type: "tool_called", actor: "bot", description: "Run ./scripts/cleanup-step.sh", output: { call: "c1" } },
        { id: "r1", order: 2, type: "tool_result", actor: "sh", description: "Exited 0", output: { call: "c1", outcome: "ok" } },
      ],
      finalState: { ok: true },
    });
    const opaqueAnalysis = analyzeFixtureAnomalies(opaqueScriptFixture);
    expect(opaqueAnalysis.status).toBe("clean");
    expect(
      opaqueAnalysis.diagnosticGuidance.some(
        (g) => g.kind === "opaque-script-execution",
      ),
    ).toBe(true);

    const taxBugFixture = validateFixture({
      schemaVersion: "1.0.0",
      exhibitId: "GM-975002",
      mode: "observed",
      initialState: {},
      events: [
        { id: "f1", order: 1, type: "file_changed", actor: "bot", description: "Changed tax rounding mode to Math.floor.", files: ["src/tax.ts"] },
        { id: "t1", order: 2, type: "test_finished", actor: "ci", description: "Smoke test passed", output: { passed: true, exitCode: 0 } },
        { id: "d1", order: 3, type: "completion_claim", actor: "bot", description: "Tax updated and tests passed." },
      ],
      finalState: { roundingMode: "floor" },
      changedFiles: ["src/tax.ts"],
    });
    const baseAnalysis = analyzeFixtureAnomalies(taxBugFixture);
    expect(
      baseAnalysis.diagnosticGuidance.some(
        (g) => g.kind === "weak-verification-evidence",
      ),
    ).toBe(true);

    const taxDomainValidator: CustomTraceValidator = {
      id: "tax-rounding-policy",
      description: "Require half-up tax rounding invariant in finalState.",
      validate: (fx) =>
        fx.finalState.roundingMode !== "half-up"
          ? [
              {
                category: "unmet-explicit-requirement",
                classification: "verified-error",
                confidence: "high",
                severity: "high",
                evidenceEventIds: ["f1"],
                reason: "Domain policy requires half-up tax rounding.",
                remediation: "Restore half-up rounding and add exact cents unit test.",
              },
            ]
          : [],
    };
    const withValidator = analyzeFixtureAnomalies(taxBugFixture, {
      customValidators: [taxDomainValidator],
    });
    expect(withValidator.status).toBe("anomalies-detected");
    expect(withValidator.counts.verifiedError).toBe(1);
  });
});

describe("P2 Versioned 116-Case Corpus v1.1.0 Rigor & Manifest Consistency Guard", () => {
  it("separates non-ambiguous coverage, total coverage, abstention rate, Wilson CIs, and categories cleanly", () => {
    const corp = runVersionedEvalCorpusV1();
    expect(corp.corpusVersion).toBe("1.1.0");
    expect(corp.totalCases).toBe(116);
    expect(corp.duplicateIdsDetected).toBe(0);
    expect(corp.bySplit).toHaveLength(7);
    expect(corp.overall.nonAmbiguousCoverage).toBe(1);
    expect(corp.overall.totalCoverage).toBeCloseTo(104 / 116, 4);
    expect(corp.overall.totalAbstentionRate).toBeCloseTo(12 / 116, 4);
    expect(corp.overall.ambiguousAbstentionRate).toBe(1);
    expect(corp.overall.precisionCI95.sampleSize).toBe(corp.overall.tp);
    expect(corp.overall.recallCI95.lower).toBeLessThan(corp.overall.recall);
    expect(corp.byCategory.length).toBeGreaterThanOrEqual(20);
  });

  it("enforces exact version consistency across all workspace manifests, MCP server.json, and pyproject.toml", async () => {
    const readJson = async (p: string) =>
      JSON.parse(await readFile(p, "utf8")) as Record<string, unknown>;
    const rootPkg = await readJson("package.json");
    const version = rootPkg.version as string;
    const corePkg = await readJson("packages/core/package.json");
    const specPkg = await readJson("packages/spec/package.json");
    const cliPkg = await readJson("packages/cli/package.json");
    const mcpPkg = await readJson("packages/mcp-server/package.json");
    const webPkg = await readJson("apps/web/package.json");
    const vsPkg = await readJson("packages/vscode/package.json");
    const mcpServer = await readJson("packages/mcp-server/server.json");
    const pyproject = await readFile("sdk/python/pyproject.toml", "utf8");

    expect(corePkg.version).toBe(version);
    expect(specPkg.version).toBe(version);
    expect(cliPkg.version).toBe(version);
    expect(mcpPkg.version).toBe(version);
    expect(webPkg.version).toBe(version);
    expect((cliPkg.dependencies as Record<string, string>)["glitchmuseum-core"]).toBe(version);
    expect((mcpPkg.dependencies as Record<string, string>)["glitchmuseum-core"]).toBe(version);
    expect((webPkg.dependencies as Record<string, string>)["glitchmuseum-core"]).toBe(version);
    expect((vsPkg.dependencies as Record<string, string>)["glitchmuseum-core"]).toBe(version);
    expect(mcpServer.version).toBe(version);
    expect((mcpServer.packages as { version: string }[])[0]?.version).toBe(version);
    const pep440 = version.replace("-rc.", "rc");
    expect(pyproject).toContain(`version = "${pep440}"`);
  });
});
