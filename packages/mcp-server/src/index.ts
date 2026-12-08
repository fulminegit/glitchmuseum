#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import {
  analyzeActionSafety,
  analyzeFixtureAnomalies,
  compareEvidence,
  evaluateGuardBaseline,
  parseJson,
  runAssertions,
  summarizeGuardReport,
  summarizeSafetyReport,
  suggestEvidenceChecks,
  synthesizeRegressionContract,
  validateBundle,
} from "glitchmuseum-core";
import type { Bundle } from "glitchmuseum-core";

const metadata = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
) as { version: string };

const bundledCatalog = JSON.parse(
  await readFile(new URL("./catalog.json", import.meta.url), "utf8"),
) as { bundles: Bundle[] };
const catalog = bundledCatalog.bundles.map(({ exhibit }) => ({
  id: exhibit.id,
  title: exhibit.title,
  category: exhibit.category,
  sourceType: exhibit.sourceType,
  verificationStatus: exhibit.verificationStatus,
}));
const jsonText = z.string().max(1_048_576);
const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: false,
} as const;

function json(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
}
function checked(operation: () => unknown) {
  try {
    return json(operation());
  } catch {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: "Invalid or incompatible GlitchSpec data. Check JSON format, exhibit IDs, and input limits.",
        },
      ],
    };
  }
}

serveStdio(() => {
  const server = new McpServer({
    name: "glitchmuseum",
    version: metadata.version,
  });
  server.registerTool(
    "search_exhibits",
    {
      description: "Search the public exhibits bundled with the local server.",
      inputSchema: z.strictObject({ query: z.string().max(120).optional() }),
      annotations,
    },
    async ({ query }) => {
      const term = query?.trim().toLowerCase() ?? "";
      return json(
        catalog.filter((item) =>
          Object.values(item).some((value) =>
            value.toLowerCase().includes(term),
          ),
        ),
      );
    },
  );
  server.registerTool(
    "validate_contract",
    {
      description:
        "Validate supplied portable bundle JSON and check its fingerprint when present.",
      inputSchema: z.strictObject({ bundle: jsonText }),
      annotations,
    },
    async ({ bundle }) =>
      checked(() => {
        const { exhibit } = validateBundle(parseJson(bundle));
        return {
          valid: true,
          id: exhibit.id,
          revision: exhibit.revision,
          fingerprintChecked: Boolean(exhibit.fingerprint),
        };
      }),
  );
  server.registerTool(
    "verify_evidence",
    {
      description:
        "Run the local evaluator on supplied bundle and fixture JSON. Returns counts without report text or payload values.",
      inputSchema: z.strictObject({ bundle: jsonText, fixture: jsonText }),
      annotations,
    },
    async ({ bundle, fixture }) =>
      checked(() => {
        const { exhibitId, status, counts } = runAssertions(
          parseJson(bundle),
          parseJson(fixture),
        );
        return { exhibitId, status, counts };
      }),
  );
  const pairInput = z.strictObject({ before: jsonText, after: jsonText });
  server.registerTool(
    "compare_evidence",
    {
      description:
        "Compare two supplied fixtures. Returns a summary without event payloads.",
      inputSchema: pairInput,
      annotations,
    },
    async ({ before, after }) =>
      checked(() => compareEvidence(parseJson(before), parseJson(after))),
  );
  server.registerTool(
    "suggest_checks",
    {
      description:
        "Propose reviewable regression rules from two supplied fixtures.",
      inputSchema: pairInput,
      annotations,
    },
    async ({ before, after }) =>
      checked(() => suggestEvidenceChecks(parseJson(before), parseJson(after))),
  );
  server.registerTool(
    "analyze_anomalies",
    {
      description:
        "Run deterministic Sentinel anomaly detection on a supplied fixture. Returns privacy-safe counts and anomaly categories.",
      inputSchema: z.strictObject({ fixture: jsonText }),
      annotations,
    },
    async ({ fixture }) =>
      checked(() => {
        const analysis = analyzeFixtureAnomalies(parseJson(fixture));
        return {
          format: analysis.format,
          exhibitId: analysis.exhibitId,
          status: analysis.status,
          counts: analysis.counts,
          anomalies: analysis.anomalies.map((a, index) => ({
            number: index + 1,
            category: a.category,
            classification: a.classification,
            severity: a.severity,
            evidenceCount: a.evidenceEventIds.length,
          })),
          safety: summarizeSafetyReport(analysis.safety),
        };
      }),
  );
  server.registerTool(
    "analyze_safety",
    {
      description:
        "Run post-hoc Action Safety analysis on a supplied fixture. Returns allowlisted severity counts without raw payloads.",
      inputSchema: z.strictObject({ fixture: jsonText }),
      annotations,
    },
    async ({ fixture }) =>
      checked(() => summarizeSafetyReport(analyzeActionSafety(parseJson(fixture)))),
  );
  server.registerTool(
    "synthesize_contract",
    {
      description:
        "Synthesize a GlitchSpec regression contract from a failing fixture and return FAIL/PASS verification summary.",
      inputSchema: z.strictObject({
        failing: jsonText,
        corrected: jsonText.optional(),
        correctedProvenance: z
          .enum(["manual-user-fixture", "documented-observed-run"])
          .optional(),
        exhibitId: z.string().regex(/^GM-[0-9]{3,8}$/).optional(),
      }),
      annotations,
    },
    async ({ failing, corrected, correctedProvenance, exhibitId }) =>
      checked(() => {
        const synth = synthesizeRegressionContract(parseJson(failing), {
          exhibitId,
          correctedFixture: corrected ? parseJson(corrected) : undefined,
          ...(correctedProvenance && {
            correctedProvenance: { source: correctedProvenance },
          }),
        });
        return {
          format: synth.format,
          exhibitId: synth.exhibitId,
          ruleCount: synth.rules.length,
          proofValid: synth.verification.proofValid,
          correctionProvenance: synth.verification.correctionProvenance,
          evidenceOrigin: synth.verification.evidenceOrigin,
          integrityStatus: synth.verification.integrityStatus,
          authenticityStatus: synth.verification.authenticityStatus,
          validationScope: synth.verification.validationScope,
          verificationTier: synth.verification.verificationTier,
          verificationNote: synth.verification.verificationNote,
          contractQualityStatus: synth.contractQuality.status,
          mutationKillRate: synth.contractQuality.mutationTesting.killRate,
          level1StructuralValid: synth.verification.level1StructuralValid,
          level2SyntheticTwinVerified: synth.verification.level2SyntheticTwinVerified,
          level3IndependentObservedVerified:
            synth.verification.level3IndependentObservedVerified,
          failingVerdict: synth.verification.failing.status,
          correctedVerdict: synth.verification.corrected.status,
          fingerprint: synth.bundle.exhibit.fingerprint,
          rules: synth.rules.map((r, index) => ({
            number: index + 1,
            category: r.category,
            classification: r.classification,
            operator: r.assertion.op,
          })),
        };
      }),
  );
  server.registerTool(
    "guard_check",
    {
      description:
        "Evaluate an observed fixture against one or more approved baseline contract bundles. Returns a privacy-safe allowlisted GlitchGuard summary.",
      inputSchema: z.strictObject({
        contracts: z.array(jsonText).min(1).max(32),
        fixture: jsonText,
      }),
      annotations,
    },
    async ({ contracts, fixture }) =>
      checked(() =>
        summarizeGuardReport(
          evaluateGuardBaseline(
            contracts.map((c) => parseJson(c)),
            parseJson(fixture),
          ),
        ),
      ),
  );
  return server;
});
