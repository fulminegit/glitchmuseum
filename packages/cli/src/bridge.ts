import {
  analyzeActionSafety,
  analyzeFixtureAnomalies,
  compareEvidence,
  compareEvidenceDetailed,
  evaluateGuardBaseline,
  importUniversalTrace,
  maxJsonBytes,
  parseJson,
  runAssertions,
  runIndependentBenchmark,
  summarizeGuardReport,
  synthesizeRegressionContract,
  validateBundle,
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
    case "synthesize":
      return synthesizeRegressionContract(request.failing, {
        exhibitId:
          typeof request.exhibitId === "string" ? request.exhibitId : undefined,
        correctedFixture: request.corrected,
      });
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
    case "independent_benchmark":
      return runIndependentBenchmark();
    default:
      throw new Error("Unknown bridge operation.");
  }
}
