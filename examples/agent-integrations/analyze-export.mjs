import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { analyzeFixtureAnomalies, summarizeSafetyReport } from "glitchmuseum-core";

const cli = fileURLToPath(import.meta.resolve("glitchmuseum/dist/index.js"));

export function analyzeExport(file, format, directory = process.cwd()) {
  const imported = spawnSync(process.execPath, [
    cli, "import-universal", "--format", format, "--", file, "GM-900001",
  ], { cwd: directory, timeout: 15_000, maxBuffer: 8 * 1024 * 1024, encoding: "utf8" });
  if (imported.status !== 0) throw new Error("Unable to import this export.");
  const analysis = analyzeFixtureAnomalies(JSON.parse(imported.stdout));
  return {
    sourceFormat: format,
    status: analysis.status,
    counts: analysis.counts,
    eventCount: analysis.eventCount,
    safety: summarizeSafetyReport(analysis.safety),
  };
}

export function checkExport(format) {
  try {
    if (process.argv.length !== 3) throw new Error("Select one export.");
    const report = analyzeExport(process.argv[2], format);
    console.log(JSON.stringify(report, null, 2));
    if (report.status !== "clean") process.exitCode = report.status === "anomalies-detected" ? 1 : 2;
  } catch {
    console.error("Choose a supported export of at most 1 MiB inside the working directory.");
    process.exitCode = 2;
  }
}
