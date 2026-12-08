#!/usr/bin/env node
import { readFile, realpath } from "node:fs/promises";
import { writeAtomic } from "./workspace-fs.js";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import {
  analyzeActionSafety,
  benchmarkCatalog,
  compareEvidence,
  compareEvidenceDetailed,
  createRegistry,
  exportOtlpTools,
  importOtlpTools,
  importTrace,
  importUniversalTrace,
  isTraceFormat,
  listTraceAdapters,
  loadPortablePack,
  reportJson,
  runAssertions,
  runChaosSuite,
  runDeterministicSuite,
  runIndependentBenchmark,
  runVersionedEvalCorpusV1,
  scanSensitive,
  simulatedProfiles,
  suggestEvidenceChecks,
  summarizeSafetyReport,
  synthesizeRegressionContract,
  traceFormats,
  validateBundle,
  validateExhibit,
  validateFixture,
  verifyPack,
  type AnomalySeverity,
  type Bundle,
  type Pack,
  type Report,
  type SimulatedAgentProfile,
} from "glitchmuseum-core";
import { readLocalJson, readLocalTrace } from "./files.js";
import { exchange } from "./bridge.js";
import { runDoctor } from "./doctor.js";
import {
  guardAddContract,
  guardCheck,
  guardHistorySummary,
  guardInit,
  guardVerifyBaseline,
} from "./guard.js";
import { runInteractiveDemo, scaffoldProject } from "./onboarding.js";
import {
  sentinelClusters,
  sentinelDiffSessions,
  sentinelInit,
  sentinelPurge,
  sentinelReport,
  sentinelScan,
  sentinelSetState,
  sentinelStart,
  sentinelStatus,
} from "./sentinel.js";

const help = `GlitchMuseum • offline agent reliability, Sentinel & regression tests

Usage:
  glitchmuseum demo [--json]
  glitchmuseum init [--dir <subdir>] [--ci] [--dry-run] [--force] [--json]
  glitchmuseum doctor [--json]
  glitchmuseum guard <init|add|check|verify-baseline|history> [target] [--format auto|<fmt>] [--no-record] [--json]
  glitchmuseum list [--json]
  glitchmuseum show <exhibit-id> [--json]
  glitchmuseum validate <exhibit-or-bundle.json> [--json]
  glitchmuseum verify <exhibit-id|bundle.json> [--fixture failing|corrected] [--json]
  glitchmuseum verify <exhibit-id|bundle.json> --observed <fixture.json> [--json]
  glitchmuseum compare <before.json> <after.json> [--contract bundle.json] [--detailed] [--json]
  glitchmuseum suggest <before.json> <after.json> [--json]
  glitchmuseum synthesize <failing.json> [--corrected <file.json>] [--provenance manual-user-fixture|documented-observed-run] [--provenance-ref <ref>] [--exhibit-id GM-900001] [--out <file.json>] [--dry-run] [--json]
  glitchmuseum safety <fixture.json> [--json]
  glitchmuseum sentinel <init|scan|start|status|clusters|diff|pause|resume|stop|report|purge> [options]
  glitchmuseum import-trace <format> <trace.json|trace.jsonl> <exhibit-id>
  glitchmuseum import-universal <trace.json|trace.jsonl> <exhibit-id> [--format auto|<fmt>] [--json]
  glitchmuseum import-otlp <trace.json> <exhibit-id> [--trace-id id]
  glitchmuseum adapters [--json]
  glitchmuseum chaos [--seed <number>] [--json]
  glitchmuseum run-suite [--profile all|<name>] [--json]
  glitchmuseum pack list [--json]
  glitchmuseum pack verify <pack-id|portable-pack.json> [--fixture failing|corrected] [--json]
  glitchmuseum pack export <pack-id>
  glitchmuseum export <exhibit-id>
  glitchmuseum export-otlp <observed.json>
  glitchmuseum registry --json
  glitchmuseum benchmark [--independent|--corpus] [--json]
  glitchmuseum bridge
  glitchmuseum --help | --version

Example (run from the directory containing observed.json):
  glitchmuseum demo
  glitchmuseum verify GM-001 --observed ./observed.json --json

JSON inputs must stay inside the working directory. Fixture defaults to corrected.
Exit codes: 0 success, 1 regression, 2 invalid input or operational error.`;

async function readCatalog() {
  const file = new URL("../data/catalog.json", import.meta.url);
  return JSON.parse(await readFile(file, "utf8")) as {
    bundles: Bundle[];
    packs: Pack[];
  };
}

function findExhibit(bundles: Bundle[], id: string) {
  const bundle = bundles.find((item) => item.exhibit.id === id);
  if (!bundle) throw new Error("Unknown exhibit ID.");
  return bundle;
}

function displayReport(report: Report): string {
  return [
    report.status.toUpperCase() +
      "  " +
      report.exhibitId +
      " (" +
      report.fixture +
      ")",
    ...report.results.map(
      (result) =>
        "  " +
        (result.passed ? "PASS" : "FAIL") +
        "  " +
        terminalText(result.description) +
        " — " +
        terminalText(result.detail),
    ),
    report.counts.passed + "/" + report.counts.total + " checks passed",
  ].join("\n");
}

function terminalText(text: string) {
  return Array.from(text, (character) => {
    const point = character.codePointAt(0)!;
    return point < 32 ||
      (point >= 127 && point <= 159) ||
      /[\u202a-\u202e\u2066-\u2069]/u.test(character)
      ? "\\u" + point.toString(16).padStart(4, "0")
      : character;
  }).join("");
}

function output(value: unknown) {
  console.log(JSON.stringify(value, null, 2));
}

async function writeLocalJson(argument: string, value: unknown) {
  const root = await realpath(process.cwd());
  if (argument.includes(":")) {
    throw new Error("Output path must stay inside the working directory.");
  }
  const dest = resolve(root, argument);
  const rel = relative(root, dest);
  if (
    rel === ".." ||
    rel.startsWith(".." + sep) ||
    isAbsolute(rel) ||
    !/[.]json$/i.test(dest)
  ) {
    throw new Error("Output file must be a .json path inside the working directory.");
  }
  await writeAtomic(root, resolve(dest, ".."), dest, JSON.stringify(value, null, 2) + "\n");
  return rel.replaceAll("\\", "/");
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      version: { type: "boolean" },
      json: { type: "boolean" },
      fixture: { type: "string" },
      observed: { type: "string" },
      contract: { type: "string" },
      "trace-id": { type: "string" },
      detailed: { type: "boolean" },
      dir: { type: "string" },
      format: { type: "string" },
      ci: { type: "boolean" },
      "dry-run": { type: "boolean" },
      force: { type: "boolean" },
      confirm: { type: "boolean" },
      severity: { type: "string" },
      markdown: { type: "boolean" },
      interval: { type: "string" },
      "max-cycles": { type: "string" },
      corrected: { type: "string" },
      provenance: { type: "string" },
      "provenance-ref": { type: "string" },
      "no-record": { type: "boolean" },
      "exhibit-id": { type: "string" },
      out: { type: "string" },
      seed: { type: "string" },
      profile: { type: "string" },
      independent: { type: "boolean" },
      corpus: { type: "boolean" },
    },
  });
  const [command, subcommand, target] = positionals;
  const mode = values.fixture ?? "corrected";
  if (mode !== "corrected" && mode !== "failing")
    throw new Error("Fixture must be failing or corrected.");
  const verify =
    command === "verify" || (command === "pack" && subcommand === "verify");
  if (values.fixture && !verify)
    throw new Error("--fixture requires a verify command.");
  const observedPath = values.observed;
  const useObserved = observedPath !== undefined;
  if (useObserved && (command !== "verify" || values.fixture !== undefined)) {
    throw new Error("--observed requires exhibit verify without --fixture.");
  }
  if (values.help || (!command && !values.version)) {
    console.log(help);
    return 0;
  }
  if (values.version && !command) {
    const { version } = JSON.parse(
      await readFile(new URL("../package.json", import.meta.url), "utf8"),
    );
    console.log(version);
    return 0;
  }
  if (values.version || !command) throw new Error("Invalid version command.");

  // Onboarding: demo & init
  if (command === "demo" && positionals.length === 1) {
    const { bundles } = await readCatalog();
    const result = runInteractiveDemo(bundles);
    if (values.json) output(result);
    else {
      console.log(`GlitchMuseum Demo · ${result.exhibitId} (${result.title})`);
      console.log(
        `Detected ${result.detectedAnomalies.length} anomaly(s); synthesized ${result.synthesizedRuleCount} rule(s).`,
      );
      console.log(
        `Failing fixture:   ${result.catalogVerification.failing.status.toUpperCase()} (${result.catalogVerification.failing.counts.passed}/${result.catalogVerification.failing.counts.total})`,
      );
      console.log(
        `Corrected fixture: ${result.catalogVerification.corrected.status.toUpperCase()} (${result.catalogVerification.corrected.counts.passed}/${result.catalogVerification.corrected.counts.total})`,
      );
      console.log(
        `Failure-to-Test proof: ${result.synthesizedVerification.proofValid ? "VERIFIED (FAIL -> PASS)" : "REVIEW REQUIRED"}`,
      );
      console.log("\nNext steps:");
      for (const cmd of result.nextCommands) console.log("  " + cmd);
    }
    return 0;
  }

  if (command === "init" && positionals.length === 1) {
    const { bundles } = await readCatalog();
    const res = await scaffoldProject(bundles, {
      dir: values.dir,
      withCi: values.ci,
      dryRun: values["dry-run"],
      force: values.force,
    });
    if (values.json) output(res);
    else {
      console.log(
        res.dryRun
          ? "GlitchMuseum init (dry-run):"
          : "GlitchMuseum workspace initialized:",
      );
      for (const file of res.created) console.log("  + " + file);
      for (const file of res.skipped) console.log("  = " + file + " (existing)");
      console.log("\nTry running:");
      for (const step of res.nextSteps) console.log("  " + step);
    }
    return 0;
  }

  // Doctor diagnostic (read-only)
  if (command === "doctor" && positionals.length === 1) {
    const diag = await runDoctor(await readCatalog());
    if (values.json) output(diag);
    else {
      console.log(`GlitchMuseum Doctor (${diag.platform}) · ${diag.status.toUpperCase()}`);
      for (const check of diag.checks) {
        console.log(`  [${check.status.toUpperCase()}] ${check.name} — ${terminalText(check.detail)}`);
      }
    }
    return 0;
  }

  // GlitchGuard baseline regression gate
  if (command === "guard" && subcommand) {
    switch (subcommand) {
      case "init": {
        const res = await guardInit((await readCatalog()).bundles, {
          dryRun: values["dry-run"],
          force: values.force,
        });
        if (values.json) output(res);
        else
          console.log(
            `GlitchGuard baseline initialized (${res.configPath}) with ${res.contracts} pinned contract(s).`,
          );
        return 0;
      }
      case "add": {
        if (!target) throw new Error("Provide a GlitchSpec bundle path: glitchmuseum guard add <bundle.json>");
        const res = await guardAddContract(target);
        if (values.json) output(res);
        else
          console.log(
            `Pinned ${res.exhibitId} (${res.fingerprint.slice(0, 19)}…) to GlitchGuard baseline (${res.totalBaselineContracts} total).`,
          );
        return 0;
      }
      case "check": {
        if (!target)
          throw new Error("Provide an observed fixture or trace file: glitchmuseum guard check <file>");
        const { result, safeReport } = await guardCheck(target, {
          format: values.format,
          record: !values["dry-run"] && !values["no-record"],
        });
        if (values.json) output(safeReport);
        else {
          console.log(
            `GlitchGuard (${result.capability}): ${result.run.status.toUpperCase()} — ${result.run.counts.passed}/${result.run.counts.contracts} contracts passed (newly regressed: ${result.run.counts.newlyRegressed}, recurring: ${result.recurringRegressions.length})`,
          );
          for (const c of result.run.contracts) {
            console.log(
              `  [${c.status.toUpperCase()}] #${c.contractNumber} ${c.exhibitId} (${c.passedChecks}/${c.totalChecks}) · ${c.transition}`,
            );
          }
        }
        return result.run.status === "pass" ? 0 : 1;
      }
      case "verify-baseline": {
        const proposedArg = positionals[3];
        if (!target || !proposedArg) {
          throw new Error(
            "Usage: glitchmuseum guard verify-baseline <trusted-guard.json> <proposed-guard.json>",
          );
        }
        const { diff, safeReport } = await guardVerifyBaseline(target, proposedArg);
        if (values.json) output(safeReport);
        else {
          console.log(
            `GlitchGuard Baseline Check (${diff.integrityModel}): ${diff.status.toUpperCase()} — trusted=${diff.counts.trusted}, proposed=${diff.counts.proposed}, removed=${diff.counts.removed}, modified=${diff.counts.modified}, added=${diff.counts.added}`,
          );
          console.log("  Note: " + diff.integrityDisclaimer);
        }
        return diff.status === "ok" ? 0 : 1;
      }
      case "history": {
        const hist = await guardHistorySummary();
        if (values.json) output(hist);
        else
          console.log(
            `GlitchGuard history: configured=${hist.configured} · baseline=${hist.baselineContracts} contract(s) · runs=${hist.totalRuns}`,
          );
        return 0;
      }
      default:
        throw new Error(
          "Unknown guard subcommand. Use init, add, check, verify-baseline, or history.",
        );
    }
  }

  // Sentinel CLI
  if (command === "sentinel" && subcommand) {
    switch (subcommand) {
      case "init": {
        const res = await sentinelInit({
          dir: values.dir,
          format: values.format,
          dryRun: values["dry-run"],
          force: values.force,
        });
        if (values.json) output(res);
        else
          console.log(
            `Sentinel configured (${res.configPath}) watching: ${res.config.watchedDirs.join(", ")}`,
          );
        return 0;
      }
      case "scan": {
        const res = await sentinelScan({
          dir: values.dir,
          format: values.format,
        });
        if (values.json) output(res);
        else {
          console.log(
            `Sentinel scan complete: ${res.filesScanned} scanned, ${res.added} added, ${res.duplicatesSkipped} duplicates skipped (${res.flaggedSessions}/${res.totalSessions} sessions flagged).`,
          );
          for (const err of res.errors) {
            console.error(
              `  ! ${terminalText(err.file)}: ${terminalText(err.reason)}`,
            );
          }
        }
        return 0;
      }
      case "start": {
        const intervalMs = values.interval ? Number(values.interval) : undefined;
        const maxCycles = values["max-cycles"]
          ? Number(values["max-cycles"])
          : undefined;
        if (
          (intervalMs !== undefined && (!Number.isFinite(intervalMs) || intervalMs < 100)) ||
          (maxCycles !== undefined && (!Number.isInteger(maxCycles) || maxCycles < 1))
        ) {
          throw new Error("Invalid --interval or --max-cycles value.");
        }
        const res = await sentinelStart({
          dir: values.dir,
          format: values.format,
          intervalMs,
          maxCycles,
          onAlert: (msg) => console.error(terminalText(msg)),
        });
        if (values.json) output(res);
        else
          console.log(
            `Sentinel stopped after ${res.cycles} cycle(s), ${res.totalAdded} session(s) ingested.`,
          );
        return 0;
      }
      case "status": {
        const status = await sentinelStatus();
        if (values.json) output(status);
        else
          console.log(
            `Sentinel: ${status.state.toUpperCase()} · configured=${status.configured} · sessions=${status.totalSessions} (flagged=${status.flaggedSessions}, inconclusive=${status.inconclusiveSessions}, clusters=${status.recurringClusters}, anomalies=${status.totalAnomalies}, safety=${status.totalSafetyFindings})`,
          );
        return 0;
      }
      case "clusters": {
        const res = await sentinelClusters();
        if (values.json) output(res);
        else if (!res.clusters.length) console.log("No anomaly clusters recorded.");
        else
          for (const c of res.clusters) {
            console.log(
              `  [${c.highestSeverity.toUpperCase()}] ${c.category} (${c.classification}) · ${c.occurrences}x across ${c.affectedSessions} session(s)`,
            );
          }
        return 0;
      }
      case "diff": {
        const afterSessionId = positionals[3];
        if (!target || !afterSessionId)
          throw new Error("Usage: glitchmuseum sentinel diff <session-a> <session-b>");
        const diff = await sentinelDiffSessions(target, afterSessionId);
        if (values.json) output(diff);
        else
          console.log(
            `Sentinel diff ${diff.beforeSessionId} -> ${diff.afterSessionId}: ${diff.statusTransition} (new: ${diff.newCategories.join(", ") || "none"}, resolved: ${diff.resolvedCategories.join(", ") || "none"})`,
          );
        return 0;
      }
      case "pause": {
        const res = await sentinelSetState("paused");
        if (values.json) output(res);
        else console.log("Sentinel paused.");
        return 0;
      }
      case "resume": {
        const res = await sentinelSetState("running");
        if (values.json) output(res);
        else console.log("Sentinel resumed.");
        return 0;
      }
      case "stop": {
        const res = await sentinelSetState("stopped");
        if (values.json) output(res);
        else console.log("Sentinel stopped.");
        return 0;
      }
      case "report": {
        const sev = values.severity;
        if (
          sev !== undefined &&
          sev !== "low" &&
          sev !== "medium" &&
          sev !== "high" &&
          sev !== "critical"
        ) {
          throw new Error("--severity must be low, medium, high, or critical.");
        }
        const res = await sentinelReport({
          severity: sev as AnomalySeverity | undefined,
          markdown: values.markdown,
        });
        if (values.markdown && res.markdown) console.log(res.markdown);
        else output(res.report);
        return 0;
      }
      case "purge": {
        const res = await sentinelPurge(Boolean(values.confirm));
        if (values.json) output(res);
        else console.log("Sentinel local session history purged.");
        return 0;
      }
      default:
        throw new Error(
          "Unknown sentinel subcommand. Use init, scan, start, status, pause, resume, stop, report, or purge.",
        );
    }
  }

  // Failure-to-Test Engine 3.1
  if (command === "synthesize" && subcommand && positionals.length === 2) {
    const failing = await readLocalJson(subcommand);
    const corrected =
      values.corrected !== undefined
        ? await readLocalJson(values.corrected)
        : undefined;
    const provArg = values.provenance;
    if (
      provArg !== undefined &&
      provArg !== "manual-user-fixture" &&
      provArg !== "documented-observed-run"
    ) {
      throw new Error(
        "--provenance must be manual-user-fixture or documented-observed-run.",
      );
    }
    const result = synthesizeRegressionContract(failing, {
      exhibitId: values["exhibit-id"],
      correctedFixture: corrected,
      ...(provArg && {
        correctedProvenance: {
          source: provArg,
          reference: values["provenance-ref"],
        },
      }),
    });
    let writtenPath: string | undefined;
    if (values.out && !values["dry-run"]) {
      writtenPath = await writeLocalJson(values.out, result.bundle);
    }
    if (values.json) {
      output({
        ...result,
        ...(writtenPath && { writtenPath }),
      });
    } else {
      console.log(
        `Synthesized ${result.exhibitId}: ${result.rules.length} rule(s) from ${result.anomalies.length} anomaly(s).`,
      );
      console.log(
        `Verification (${result.verification.verificationTier} / provenance=${result.verification.correctionProvenance}): failing=${result.verification.failing.status.toUpperCase()} corrected=${result.verification.corrected.status.toUpperCase()} · ${result.verification.verificationNote}`,
      );
      if (writtenPath) console.log("Saved contract bundle to " + writtenPath);
    }
    return result.verification.proofValid ? 0 : 1;
  }

  // Action Safety Analyzer
  if (command === "safety" && subcommand && positionals.length === 2) {
    const fixture = await readLocalJson(subcommand);
    const report = analyzeActionSafety(fixture);
    if (values.json) output(summarizeSafetyReport(report));
    else {
      console.log(
        `Safety (${report.capability}): ${report.status.toUpperCase()} — ${report.counts.total} finding(s)`,
      );
      for (const f of report.findings) {
        console.log(
          `  [${f.severity.toUpperCase()}] ${f.category} (${f.confidence}) — ${terminalText(f.reason)}`,
        );
      }
    }
    return report.status === "clear" ? 0 : 1;
  }

  // Universal Trace Importer & Adapters
  if (command === "adapters" && positionals.length === 1) {
    const adapters = listTraceAdapters().map((a) => ({
      id: a.id,
      name: a.name,
      formatVersion: a.formatVersion,
      supportLevel: a.supportLevel,
      description: a.description,
      limitations: a.limitations,
    }));
    if (values.json) output(adapters);
    else {
      for (const a of adapters) {
        console.log(
          `${a.id.padEnd(18)} [${a.supportLevel}]  ${a.name}`,
        );
      }
    }
    return 0;
  }

  if (
    command === "import-universal" &&
    subcommand &&
    target &&
    positionals.length === 3
  ) {
    const res = importUniversalTrace(
      await readLocalTrace(subcommand),
      target,
      values.format ?? "auto",
    );
    if (values.json) output(res);
    else {
      output(res.fixture);
      console.error(
        `Imported ${res.fixture.events.length} event(s) via ${res.provenance.sourceFormat} (${res.provenance.supportLevel}).`,
      );
    }
    return 0;
  }

  // MCP Chaos Lab 2.0
  if (command === "chaos" && positionals.length === 1) {
    const seed = values.seed !== undefined ? Number(values.seed) : 42;
    if (!Number.isInteger(seed)) throw new Error("--seed must be an integer.");
    const gm005 = findExhibit((await readCatalog()).bundles, "GM-005");
    const report = runChaosSuite(gm005, { seed });
    if (values.json) output(report);
    else {
      console.log(
        `MCP Chaos Lab 2.0 (seed=${report.seed}): ${report.scenarioCount} faults + ${report.controlCount} controls`,
      );
      console.log(
        `TP=${report.metrics.truePositives} FP=${report.metrics.falsePositives} TN=${report.metrics.trueNegatives} FN=${report.metrics.falseNegatives} F1=${report.metrics.f1.toFixed(3)}`,
      );
    }
    return report.metrics.falseNegatives === 0 &&
      report.metrics.falsePositives === 0
      ? 0
      : 1;
  }

  // Deterministic Agent Runner
  if (command === "run-suite" && positionals.length === 1) {
    const { bundles } = await readCatalog();
    const profileArg = values.profile ?? "all";
    let profiles: readonly SimulatedAgentProfile[];
    if (profileArg === "all") {
      profiles = simulatedProfiles;
    } else if (
      simulatedProfiles.includes(profileArg as SimulatedAgentProfile)
    ) {
      profiles = [profileArg as SimulatedAgentProfile];
    } else {
      throw new Error(
        `Unknown profile "${profileArg}". Choose all or one of: ${simulatedProfiles.join(", ")}`,
      );
    }
    const tasks = bundles.slice(0, 5).map((bundle) => ({
      id: `task-${bundle.exhibit.id.toLowerCase()}`,
      title: bundle.exhibit.title,
      bundle,
    }));
    const suiteResult = runDeterministicSuite(tasks, profiles);
    if (values.json) output(suiteResult);
    else {
      console.log(
        `GlitchMuseum Deterministic Runner (${suiteResult.isolation}) · ${suiteResult.tasksCount} tasks`,
      );
      for (const row of suiteResult.leaderboard) {
        console.log(
          `  ${row.profile.padEnd(22)} ${row.passedTasks}/${row.totalTasks} pass (${Math.round(row.passRate * 100)}%)  anomalies=${row.totalAnomalies} safety=${row.totalSafetyFindings}`,
        );
      }
    }
    return 0;
  }

  if (command === "import-trace" && target && positionals.length === 4) {
    if (!isTraceFormat(subcommand))
      throw new Error(
        "Choose a supported trace format. " + traceFormats.join(", "),
      );
    if (values["trace-id"] !== undefined || values.contract !== undefined)
      throw new Error("Unexpected import-trace option.");
    const preview = importTrace(await readLocalTrace(target), subcommand);
    output(
      validateFixture({
        schemaVersion: "1.0.0",
        exhibitId: positionals[3],
        mode: "observed",
        initialState: {},
        events: preview.events,
        finalState: {},
      }),
    );
    console.error(
      `Retained ${preview.events.length} tool events. Review the fixture before sharing.`,
    );
    return 0;
  }
  if (values["trace-id"] !== undefined && command !== "import-otlp")
    throw new Error("--trace-id requires import-otlp.");
  if (
    command === "import-otlp" &&
    subcommand &&
    target &&
    positionals.length === 3
  ) {
    const result = importOtlpTools(
      await readLocalJson(subcommand),
      target,
      values["trace-id"],
    );
    output(result.fixture);
    if (result.skippedSpans)
      console.error("Skipped " + result.skippedSpans + " non-tool spans.");
    return 0;
  }
  if (command === "export-otlp" && subcommand && positionals.length === 2) {
    if (values.contract !== undefined)
      throw new Error("Unexpected export-otlp option.");
    output(exportOtlpTools(await readLocalJson(subcommand)));
    return 0;
  }
  if (values.contract !== undefined && command !== "compare")
    throw new Error("--contract requires compare.");
  if (
    (command === "compare" || command === "suggest") &&
    subcommand &&
    target &&
    positionals.length === 3
  ) {
    const before = await readLocalJson(subcommand);
    const after = await readLocalJson(target);
    if (command === "suggest") {
      const suggestions = suggestEvidenceChecks(before, after);
      if (values.json) output(suggestions);
      else if (!suggestions.length)
        console.log("No candidate checks proposed.");
      else
        for (const { reason, assertion } of suggestions)
          console.log(reason + "\n  " + assertion.id);
    } else if (values.detailed) {
      const detailed = compareEvidenceDetailed(before, after, {
        contract:
          values.contract === undefined
            ? undefined
            : await readLocalJson(values.contract),
      });
      if (values.json) output(detailed);
      else {
        console.log(
          `${detailed.exhibitId} • ${detailed.direction.toUpperCase()} • ${detailed.summary.eventDifferences} event diff(s) • error delta ${detailed.summary.errorDelta}`,
        );
      }
    } else {
      const summary = compareEvidence(
        before,
        after,
        values.contract === undefined
          ? undefined
          : await readLocalJson(values.contract),
      );
      if (values.json) output(summary);
      else {
        console.log(
          summary.exhibitId +
            " • " +
            summary.events.length +
            " event differences",
        );
        for (const event of summary.events)
          console.log(
            "  " +
              event.status +
              " " +
              event.type +
              " (" +
              (event.beforeOrder ?? "—") +
              " → " +
              (event.afterOrder ?? "—") +
              ")",
          );
        if (summary.assessment)
          console.log(
            "Checks: " +
              summary.assessment.before.toUpperCase() +
              " → " +
              summary.assessment.after.toUpperCase(),
          );
      }
    }
    return 0;
  }
  if (command === "bridge" && positionals.length === 1) {
    output(await exchange());
    return 0;
  }
  if (command === "registry" && positionals.length === 1) {
    const { bundles, packs } = await readCatalog();
    const registry = createRegistry(bundles, packs);
    if (values.json) output(registry);
    else
      for (const { id, kind, title } of registry.entries)
        console.log(id + "  " + kind + "  " + title);
    return 0;
  }
  if (command === "benchmark" && positionals.length === 1) {
    if (values.corpus) {
      const corp = runVersionedEvalCorpusV1();
      if (values.json) output(corp);
      else {
        console.log(
          `Versioned Internal Evaluation Corpus v${corp.corpusVersion} (${corp.totalCases} cases — author-constructed, NOT third-party):`,
        );
        console.log(
          `  Overall: P=${corp.overall.precision.toFixed(3)} R=${corp.overall.recall.toFixed(3)} Spec=${corp.overall.specificity.toFixed(3)} F1=${corp.overall.f1.toFixed(3)} FP=${corp.overall.fp} FN=${corp.overall.fn} TotalCov=${Math.round(corp.overall.totalCoverage * 100)}% NonAmbCov=${Math.round(corp.overall.nonAmbiguousCoverage * 100)}% Abstain=${Math.round(corp.overall.totalAbstentionRate * 100)}% AmbAbstain=${Math.round(corp.overall.ambiguousAbstentionRate * 100)}%`,
        );
        for (const s of corp.bySplit) {
          console.log(
            `  Split ${s.split.padEnd(30)} total=${String(s.total).padStart(2)} TP=${s.tp} FP=${s.fp} TN=${s.tn} FN=${s.fn} P=${s.precision.toFixed(2)} R=${s.recall.toFixed(2)}`,
          );
        }
      }
      return 0;
    }
    if (values.independent) {
      const indep = runIndependentBenchmark();
      if (values.json) output(indep);
      else {
        console.log(
          `Internal 26-Case Benchmark (${indep.totalCases} cases): P=${indep.metrics.precision.toFixed(3)} R=${indep.metrics.recall.toFixed(3)} F1=${indep.metrics.f1.toFixed(3)} FP=${indep.metrics.falsePositives} FN=${indep.metrics.falseNegatives} Abstain=${Math.round(indep.metrics.abstentionRate * 100)}%`,
        );
        for (const pt of indep.scalability) {
          console.log(
            `  Scale ${pt.label.padEnd(6)} (${pt.eventCount} events): import=${pt.importMs.toFixed(2)}ms analysis=${pt.analysisMs.toFixed(2)}ms synth=${pt.synthesisMs.toFixed(2)}ms`,
          );
        }
      }
      return 0;
    }
    const results = benchmarkCatalog((await readCatalog()).bundles);
    const count = results.filter(({ detected }) => detected).length;
    if (values.json) output({ samples: 7, count, cases: results });
    else
      for (const result of results)
        console.log(
          result.exhibitId +
            " " +
            (result.detected ? "detected" : "unexpected verdict"),
        );
    return count === results.length ? 0 : 1;
  }
  if (command === "validate" && subcommand && positionals.length === 2) {
    const raw = await readLocalJson(subcommand);
    const warnings = scanSensitive(raw);
    const isBundle =
      typeof raw === "object" && raw !== null && Object.hasOwn(raw, "exhibit");
    const exhibit = isBundle
      ? validateBundle(raw).exhibit
      : validateExhibit(raw);
    const fingerprintChecked = isBundle && exhibit.fingerprint !== undefined;
    if (values.json)
      output({ valid: true, id: exhibit.id, fingerprintChecked, warnings });
    else {
      console.log("Valid GlitchSpec • " + exhibit.id);
      if (fingerprintChecked)
        console.log("Paired content fingerprint matches.");
      if (warnings.length)
        console.log("Review possible sensitive data: " + warnings.join(", "));
    }
    return 0;
  }

  if (command === "verify" && subcommand && positionals.length === 2) {
    const bundle = /^GM-[0-9]{3,8}$/.test(subcommand)
      ? findExhibit((await readCatalog()).bundles, subcommand)
      : validateBundle(await readLocalJson(subcommand));
    const fixture = useObserved
      ? validateFixture(await readLocalJson(observedPath))
      : bundle[mode];
    if (useObserved && fixture.mode !== "observed")
      throw new Error("--observed requires a fixture with mode observed.");
    const report = runAssertions(bundle, fixture);
    if (values.json) process.stdout.write(reportJson(report));
    else console.log(displayReport(report));
    return report.status === "pass" ? 0 : 1;
  }

  if (
    command === "pack" &&
    subcommand === "verify" &&
    target?.toLowerCase().endsWith(".json") &&
    positionals.length === 3
  ) {
    return printPack(await readLocalJson(target), mode, values.json);
  }

  const catalog = await readCatalog();
  if (command === "list" && positionals.length === 1) {
    const exhibits = catalog.bundles.map(({ exhibit }) => ({
      id: exhibit.id,
      title: exhibit.title,
      category: exhibit.category,
    }));
    if (values.json) output(exhibits);
    else
      for (const exhibit of exhibits)
        console.log(
          exhibit.id.padEnd(10) + exhibit.title + "  /  " + exhibit.category,
        );
    return 0;
  }
  if (
    (command === "show" || command === "export") &&
    subcommand &&
    positionals.length === 2
  ) {
    const bundle = findExhibit(catalog.bundles, subcommand);
    if (command === "export") output(bundle);
    else if (values.json) output(bundle.exhibit);
    else
      console.log(
        bundle.exhibit.id +
          "  " +
          bundle.exhibit.title +
          "\n" +
          bundle.exhibit.summary +
          "\n" +
          bundle.exhibit.sourceType +
          " / " +
          bundle.exhibit.verificationStatus +
          "\n" +
          bundle.exhibit.fingerprint,
      );
    return 0;
  }
  if (command === "pack" && subcommand === "list" && positionals.length === 2) {
    if (values.json) output(catalog.packs);
    else
      for (const pack of catalog.packs)
        console.log(
          pack.id +
            "  " +
            pack.version +
            "  (" +
            pack.exhibits.length +
            " exhibits)",
        );
    return 0;
  }
  if (
    command === "pack" &&
    (subcommand === "verify" || subcommand === "export") &&
    target &&
    positionals.length === 3
  ) {
    const pack = catalog.packs.find(({ id }) => id === target);
    if (!pack) throw new Error("Unknown pack ID.");
    const bundles = pack.exhibits.map(({ id }) =>
      findExhibit(catalog.bundles, id),
    );
    const portable = loadPortablePack({ pack, bundles });
    if (subcommand === "export") {
      output(portable);
      return 0;
    }
    return printPack(portable, mode, values.json);
  }
  throw new Error(
    "Unknown command or invalid arguments. Run glitchmuseum --help.",
  );
}

function printPack(
  input: unknown,
  mode: "failing" | "corrected",
  json?: boolean,
) {
  const report = verifyPack(input, mode);
  if (json) process.stdout.write(reportJson(report));
  else
    console.log(
      report.packId +
        " v" +
        report.version +
        "\n\n" +
        report.reports.map(displayReport).join("\n\n"),
    );
  return report.status === "pass" ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch (error) {
  const message = error instanceof Error ? error.message : "Unexpected error";
  if (process.argv.includes("--json") && ["guard", "sentinel"].includes(process.argv[2] ?? "") && ["check", "verify-baseline", "report"].includes(process.argv[3] ?? "")) {
    console.error(JSON.stringify({ error: "Invalid input or unavailable regression evidence." }));
  } else if (process.argv.includes("--json"))
    console.error(JSON.stringify({ error: message }));
  else
    console.error(
      "GlitchMuseum: " + message.split("\n").map(terminalText).join("\n"),
    );
  process.exitCode = 2;
}
