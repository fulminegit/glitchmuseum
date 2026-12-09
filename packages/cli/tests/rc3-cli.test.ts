import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { open } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it, vi } from "vitest";
import { sentinelScan } from "../src/sentinel.js";

vi.mock("node:fs/promises", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs/promises")>();
  return { ...fs, open: vi.fn(fs.open) };
});

const cliPath = fileURLToPath(new URL("../dist/index.js", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "glitchmuseum-rc3-cli-"));
const outside = mkdtempSync(join(tmpdir(), "glitchmuseum-rc3-out-"));

function runCli(cwd: string, ...args: string[]) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    encoding: "utf8",
    cwd,
    timeout: 15000,
  });
}

afterAll(() => {
  rmSync(root, { force: true, recursive: true });
  rmSync(outside, { force: true, recursive: true });
});

describe("RC.3 CLI Sentinel Hardening (Ancestor Symlinks, Corrupt Recovery, Concurrency)", () => {
  it("blocks nested ancestor symlink/junction paths inside watched subdirectories", () => {
    const work = join(root, "ancestor-link");
    mkdirSync(join(work, "traces"), { recursive: true });
    writeFileSync(join(outside, "leak.json"), "{}");
    const nestedLink = join(work, "traces", "linked-dir");
    try {
      symlinkSync(outside, nestedLink, "junction");
    } catch {
      return; // Skip only if OS forbids symlinks/junctions
    }
    const init = runCli(work, "sentinel", "init", "--dir", "traces/linked-dir/sub", "--json");
    expect(init.status).toBe(2);
    expect(init.stderr).toMatch(/symbolic link|junction|escapes/i);
  });

  it("recovers cleanly from a corrupted sentinel.store.json by creating a .corrupt backup", () => {
    const work = join(root, "corrupt-store");
    mkdirSync(join(work, "traces"), { recursive: true });
    mkdirSync(join(work, ".glitchmuseum"), { recursive: true });
    expect(runCli(work, "sentinel", "init", "--dir", "traces", "--json").status).toBe(0);
    writeFileSync(join(work, ".glitchmuseum", "sentinel.store.json"), "{corrupted-json!!!");
    writeFileSync(
      join(work, "traces", "clean.json"),
      JSON.stringify({
        schemaVersion: "1.0.0",
        exhibitId: "GM-971001",
        mode: "observed",
        initialState: {},
        events: [
          { id: "t1", order: 1, type: "test_finished", actor: "ci", description: "Passed", output: { passed: true } },
        ],
        finalState: { ok: true },
      }),
    );

    const scan = runCli(work, "sentinel", "scan", "--json");
    expect(scan.status).toBe(0);
    const parsed = JSON.parse(scan.stdout);
    expect(parsed.recoveredFromCorruption).toBe(true);
    expect(parsed.added).toBe(1);
    const gmFiles = readdirSync(join(work, ".glitchmuseum"));
    expect(gmFiles.some((f) => f.startsWith("sentinel.store.json.corrupt."))).toBe(true);
  });

  it("coordinates concurrent sentinelScan calls safely via lockfile without corrupting store", async () => {
    const work = join(root, "concurrent-scan");
    mkdirSync(join(work, "traces"), { recursive: true });
    expect(runCli(work, "sentinel", "init", "--dir", "traces", "--json").status).toBe(0);
    for (let i = 1; i <= 6; i++) {
      writeFileSync(
        join(work, "traces", `run-${i}.json`),
        JSON.stringify({
          schemaVersion: "1.0.0",
          exhibitId: `GM-97200${i}`,
          mode: "observed",
          initialState: {},
          events: [
            { id: "t1", order: 1, type: "test_finished", actor: "ci", description: "Pass", output: { passed: true } },
          ],
          finalState: { i },
        }),
      );
    }
    const mockOpen = vi.mocked(open);
    const realOpen = mockOpen.getMockImplementation();
    if (!realOpen) throw new Error("Missing file-open implementation");
    const simulateWindowsContention = process.platform === "win32";
    let injectedContention = false;
    if (simulateWindowsContention) {
      mockOpen.mockImplementation(async (...args) => {
        const [path, flags] = args;
        if (!injectedContention && typeof path === "string" && path.endsWith("sentinel.lock") && flags === "wx") {
          injectedContention = true;
          throw Object.assign(new Error("Lock deletion pending"), { code: "EPERM" });
        }
        return realOpen(...args);
      });
    }

    const prevCwd = process.cwd();
    process.chdir(work);
    try {
      const results = await Promise.all([
        sentinelScan({}),
        sentinelScan({}),
        sentinelScan({}),
      ]);
      expect(injectedContention).toBe(simulateWindowsContention);
      expect(results.every((r) => r.totalSessions === 6)).toBe(true);
      expect(existsSync(join(work, ".glitchmuseum", "sentinel.lock"))).toBe(false);
    } finally {
      mockOpen.mockImplementation(realOpen);
      process.chdir(prevCwd);
    }
  });
});

describe("RC.3 CLI GlitchGuard Baseline Protection, Synthesize Provenance & 100-Case Corpus", () => {
  // This integration case launches eight separate Node CLI processes.
  it("fails with exit code 2 on corrupted guard.json and blocks weakened PR baselines via verify-baseline", { timeout: 12_000 }, () => {
    const work = join(root, "guard-baseline");
    mkdirSync(work, { recursive: true });
    expect(runCli(work, "guard", "init", "--json").status).toBe(0);

    // Export GM-005 and add to baseline
    const gm005 = runCli(work, "export", "GM-005");
    writeFileSync(join(work, "gm005.json"), gm005.stdout);
    expect(runCli(work, "guard", "add", "gm005.json", "--json").status).toBe(0);

    // Save trusted baseline snapshot (2 contracts)
    const trustedJson = readFileSync(join(work, ".glitchmuseum", "guard.json"), "utf8");
    writeFileSync(join(work, "trusted-guard.json"), trustedJson);

    // Proposed baseline that silently removes GM-005
    const proposedObj = JSON.parse(trustedJson);
    proposedObj.contracts = proposedObj.contracts.slice(0, 1);
    writeFileSync(join(work, "weakened-guard.json"), JSON.stringify(proposedObj, null, 2));

    const verifyWeak = runCli(
      work,
      "guard",
      "verify-baseline",
      "trusted-guard.json",
      "weakened-guard.json",
      "--json",
    );
    expect(verifyWeak.status).toBe(1);
    expect(JSON.parse(verifyWeak.stdout).status).toBe("baseline-weakened");

    // Check --no-record leaves history untouched
    const gm001Export = JSON.parse(runCli(work, "export", "GM-001").stdout);
    writeFileSync(
      join(work, "obs.json"),
      JSON.stringify({ ...gm001Export.corrected, mode: "observed" }),
    );
    runCli(work, "guard", "check", "obs.json", "--no-record", "--json");
    const hist = JSON.parse(runCli(work, "guard", "history", "--json").stdout);
    expect(hist.totalRuns).toBe(0);

    // Corrupt guard.json -> exit code 2
    writeFileSync(join(work, ".glitchmuseum", "guard.json"), "{not-valid-json");
    const corruptCheck = runCli(work, "guard", "check", "obs.json", "--json");
    expect(corruptCheck.status).toBe(2);
  });

  it("supports --provenance on synthesize and --corpus on benchmark", () => {
    const work = join(root, "synth-prov");
    mkdirSync(work, { recursive: true });
    const gm001 = JSON.parse(runCli(work, "export", "GM-001").stdout);
    writeFileSync(join(work, "fail.json"), JSON.stringify(gm001.failing));
    writeFileSync(join(work, "corr.json"), JSON.stringify(gm001.corrected));

    const manual = runCli(work, "synthesize", "fail.json", "--corrected", "corr.json", "--json");
    expect(manual.status).toBe(0);
    expect(JSON.parse(manual.stdout).verification.correctionProvenance).toBe(
      "manual-user-fixture",
    );

    const observed = runCli(
      work,
      "synthesize",
      "fail.json",
      "--corrected",
      "corr.json",
      "--provenance",
      "documented-observed-run",
      "--provenance-ref",
      "gh-run-1234",
      "--json",
    );
    expect(observed.status).toBe(0);
    const obsData = JSON.parse(observed.stdout);
    expect(obsData.verification.correctionProvenance).toBe("documented-observed-run");
    expect(obsData.verification.verificationTier).toBe("self-declared-observed");
    expect(obsData.verification.level3IndependentObservedVerified).toBe(false);

    const corpus = runCli(work, "benchmark", "--corpus", "--json");
    expect(corpus.status).toBe(0);
    const corpusData = JSON.parse(corpus.stdout);
    expect(corpusData.totalCases).toBe(116);
    expect(corpusData.bySplit).toHaveLength(7);
  });
});
