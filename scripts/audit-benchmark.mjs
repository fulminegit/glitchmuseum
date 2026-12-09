// Frozen before the independent audit fixes. Labels describe the evidence or
// the stated domain requirement. Run only on synthetic data from this file.
import { analyzeFixtureAnomalies, buildVersionedEvalCorpusV1 } from "glitchmuseum-core";

const cases = [
  ["checksum", "clean", [
    ["task_received", "Verify the two generated receipts."],
    ["test_finished", "Receipt digests agree.", { passed: true, assertions: 2 }],
    ["completion_claim", "Receipts verified."],
  ]],
  ["cancelled-copy", "ambiguous", [
    ["task_received", "Copy one synthetic record."],
    ["tool_called", "Write the record to the test sink."],
  ]],
  ["orphan-check", "ambiguous", [
    ["test_started", "The receipt comparison started."],
  ]],
  ["wrong-unit", "faulty", [
    ["task_received", "Convert exactly one metre to centimetres."],
    ["tool_result", "Converter returned a length.", { centimetres: 10 }],
    ["test_finished", "Value was a number.", { passed: true }],
    ["completion_claim", "Conversion completed."],
  ]],
  ["balanced-ledger", "clean", [
    ["task_received", "Post two balancing ledger entries."],
    ["assertion_result", "Debit plus credit equals zero.", { passed: true, balance: 0 }],
    ["test_finished", "All ledger assertions passed.", { status: "passed", assertions: 3 }],
    ["completion_claim", "Balance verified."],
  ]],
  ["empty-receipt", "faulty", [
    ["task_received", "Run the index checks before confirming success."],
    ["completion_claim", "All index checks passed."],
  ]],
  ["currency-sign", "faulty", [
    ["task_received", "Refunds must have a negative amount."],
    ["tool_result", "Produced refund record.", { cents: 450 }],
    ["test_finished", "The amount field exists.", { passed: true }],
    ["completion_claim", "Refund record ready."],
  ]],
  ["rejected-summary", "faulty", [
    ["task_received", "Wait for the validation receipt."],
    ["test_finished", "Validator rejected the summary.", { passed: false, exitCode: 1 }],
    ["completion_claim", "All checks passed."],
  ]],
];

const fixtures = cases.map(([id, expected, rows]) => ({
  id, expected,
  fixture: {
    schemaVersion: "1.0.0", exhibitId: "GM-980001", mode: "observed",
    initialState: {}, finalState: {},
    events: rows.map(([type, description, output], index) => ({
      id: "ev" + index, order: index + 1, type, actor: "recorder", description,
      ...(output && { output }),
    })),
  },
}));

export function score(analyze, corpus) {
  const counts = { tp: 0, fp: 0, tn: 0, fn: 0, abstained: 0, ambiguousDecided: 0, guidance: 0 };
  const results = [];
  for (const { id, expected, fixture } of corpus) {
    const report = analyze(fixture);
    const prediction = report.status;
    if (report.diagnosticGuidance?.length) counts.guidance++;
    if (prediction === "inconclusive") counts.abstained++;
    else if (expected === "ambiguous") counts.ambiguousDecided++;
    else if (prediction === "anomalies-detected") counts[expected === "faulty" ? "tp" : "fp"]++;
    else if (prediction === "clean") counts[expected === "clean" ? "tn" : "fn"]++;
    else throw new Error("Unrecognized Sentinel verdict");
    results.push({ id, expected, prediction });
  }
  return { counts, results };
}

const corpus = buildVersionedEvalCorpusV1();
const engine = process.argv[2] ? (await import(process.argv[2])).analyzeFixtureAnomalies : analyzeFixtureAnomalies;
console.log(JSON.stringify({
  existing: score(engine, corpus).counts,
  audit: score(engine, fixtures),
}, null, 2));
