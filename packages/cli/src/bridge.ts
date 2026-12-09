import {
  analyzeActionSafety,
  analyzeContractQuality,
  analyzeFixtureAnomalies,
  compareEvidence,
  compareEvidenceDetailed,
  compareGuardBaselines,
  evaluateGuardBaseline,
  importUniversalTrace,
  maxJsonBytes,
  parseJson,
  runAssertions,
  runIndependentBenchmark,
  runVersionedEvalCorpusV1,
  summarizeGuardBaselineDiff,
  summarizeGuardReport,
  synthesizeRegressionContract,
  validateBundle,
  type CorrectedRunProvenanceInput,
  type GuardBaselineEntryRef,
} from "glitchmuseum-core";

export async function exchange() {
  const maxBytes = 4 * maxJsonBytes;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += data.length;
    if (size > maxBytes) throw new Error("Bridge request exceeds 4 MiB.");
    chunks.push(data);
  }
  const input = parseJson(
    new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    maxBytes,
  );
  if (!input || typeof input !== "object")
    throw new Error("Expected a JSON bridge request.");
  const request = input as Record<string, unknown>;
  switch (request.operation) {
    case "validate": {
      const { exhibit } = validateBundle(request.bundle);
      return { valid: true, exhibitId: exhibit.id, revision: exhibit.revision };
    }
    case "verify":
      return runAssertions(request.bundle, request.fixture);
    case "compare":
      return compareEvidence(request.before, request.after, request.bundle);
    case "compare_detailed":
      return compareEvidenceDetailed(request.before, request.after, {
        contract: request.bundle,
      });
    case "analyze_anomalies":
      return analyzeFixtureAnomalies(request.fixture);
    case "analyze_safety":
      return analyzeActionSafety(request.fixture);
    case "synthesize": {
      const provRaw =
        request.correctedProvenance &&
        typeof request.correctedProvenance === "object" &&
        !Array.isArray(request.correctedProvenance)
          ? (request.correctedProvenance as Record<string, unknown>)
          : undefined;
      const correctedProvenance: CorrectedRunProvenanceInput | undefined =
        provRaw &&
        (provRaw.source === "manual-user-fixture" ||
          provRaw.source === "documented-observed-run")
          ? {
              source: provRaw.source,
              ...(typeof provRaw.reference === "string" && {
                reference: provRaw.reference,
              }),
            }
          : undefined;
      return synthesizeRegressionContract(request.failing, {
        exhibitId:
          typeof request.exhibitId === "string" ? request.exhibitId : undefined,
        correctedFixture: request.corrected,
        ...(correctedProvenance && { correctedProvenance }),
      });
    }
    case "import_universal":
      if (
        typeof request.text !== "string" ||
        typeof request.exhibitId !== "string"
      ) {
        throw new Error("import_universal requires text and exhibitId.");
      }
      return importUniversalTrace(
        request.text,
        request.exhibitId,
        typeof request.format === "string" ? request.format : "auto",
      );
    case "guard_check":
      if (!Array.isArray(request.contracts)) {
        throw new Error("guard_check requires a contracts array.");
      }
      return summarizeGuardReport(
        evaluateGuardBaseline(request.contracts, request.fixture),
      );
    case "guard_verify_baseline":
      if (!Array.isArray(request.trusted) || !Array.isArray(request.proposed)) {
        throw new Error(
          "guard_verify_baseline requires trusted and proposed baseline entry arrays.",
        );
      }
      return summarizeGuardBaselineDiff(
        compareGuardBaselines(
          request.trusted as GuardBaselineEntryRef[],
          request.proposed as GuardBaselineEntryRef[],
        ),
      );
    case "independent_benchmark":
      return runIndependentBenchmark();
    case "eval_corpus":
      return runVersionedEvalCorpusV1();
    case "contract_quality":
      return analyzeContractQuality(request.bundle);
    default:
      throw new Error("Unknown bridge operation.");
  }
}
