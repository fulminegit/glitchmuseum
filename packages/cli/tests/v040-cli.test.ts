import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

const exec = promisify(execFile);
const cliPath = fileURLToPath(new URL("../dist/index.js", import.meta.url));
const tempDirs: string[] = [];

async function makeTempWorkspace() {
  const dir = await mkdtemp(join(tmpdir(), "gm-v040-cli-"));
  tempDirs.push(dir);
  return dir;
}

async function runCli(args: string[], cwd: string) {
  try {
    const res = await exec(process.execPath, [cliPath, ...args], {
      cwd,
      timeout: 15_000,
    });
    return { code: 0, stdout: res.stdout, stderr: res.stderr };
  } catch (err) {
    const e = err as { code?: number; stdout?: string; stderr?: string };
    return {
      code: typeof e.code === "number" ? e.code : 2,
      stdout: e.stdout ?? "",
      stderr: e.stderr ?? "",
    };
  }
}

afterEach(async () => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe("GlitchMuseum v0.4.0 CLI (Sentinel, Onboarding, F2T, Chaos, Runner)", () => {
  it("runs demo, init (dry-run & scaffold), chaos, adapters, and run-suite", async () => {
    const cwd = await makeTempWorkspace();

    const demo = await runCli(["demo", "--json"], cwd);
    expect(demo.code).toBe(0);
    const demoJson = JSON.parse(demo.stdout);
    expect(demoJson.exhibitId).toBe("GM-001");
    expect(demoJson.catalogVerification.failing.status).toBe("fail");
    expect(demoJson.catalogVerification.corrected.status).toBe("pass");
    expect(demoJson.synthesizedVerification.proofValid).toBe(true);

    const dryInit = await runCli(["init", "--ci", "--dry-run", "--json"], cwd);
    expect(dryInit.code).toBe(0);
    expect(JSON.parse(dryInit.stdout).dryRun).toBe(true);

    const realInit = await runCli(["init", "--ci", "--json"], cwd);
    expect(realInit.code).toBe(0);
    const initJson = JSON.parse(realInit.stdout);
    expect(initJson.created).toContain(".github/workflows/glitchmuseum.yml");

    // Re-running init without --force skips existing files cleanly
    const secondInit = await runCli(["init", "--ci", "--json"], cwd);
    expect(secondInit.code).toBe(0);
    expect(JSON.parse(secondInit.stdout).skipped.length).toBeGreaterThanOrEqual(4);

    // Verify scaffolded fixtures against scaffolded contract
    const failRun = await runCli(
      [
        "verify",
        "glitchmuseum/contracts/GM-001.json",
        "--observed",
        "glitchmuseum/fixtures/failing-observed.json",
        "--json",
      ],
      cwd,
    );
    expect(failRun.code).toBe(1);
    const passRun = await runCli(
      [
        "verify",
        "glitchmuseum/contracts/GM-001.json",
        "--observed",
        "glitchmuseum/fixtures/corrected-observed.json",
        "--json",
      ],
      cwd,
    );
    expect(passRun.code).toBe(0);

    const adapters = await runCli(["adapters", "--json"], cwd);
    expect(adapters.code).toBe(0);
    expect(JSON.parse(adapters.stdout).length).toBeGreaterThanOrEqual(12);

    const chaos = await runCli(["chaos", "--seed", "7", "--json"], cwd);
    expect(chaos.code).toBe(0);
    const chaosJson = JSON.parse(chaos.stdout);
    expect(chaosJson.scenarioCount).toBe(20);
    expect(chaosJson.metrics.f1).toBe(1);

    const suite = await runCli(["run-suite", "--json"], cwd);
    expect(suite.code).toBe(0);
    const suiteJson = JSON.parse(suite.stdout);
    expect(suiteJson.isolation).toBe("in-process-simulated");
    expect(suiteJson.leaderboard[0].profile).toBe("compliant");
  }, 30_000);

  it("runs opt-in Sentinel lifecycle (init, scan, dedup, start, pause, resume, stop, report, purge) and blocks outside paths", async () => {
    const cwd = await makeTempWorkspace();
    await mkdir(join(cwd, "traces"), { recursive: true });

    // Reject path outside cwd
    const escaped = await runCli(["sentinel", "init", "--dir", "../outside"], cwd);
    expect(escaped.code).toBe(2);

    const init = await runCli(["sentinel", "init", "--dir", "traces", "--json"], cwd);
    expect(init.code).toBe(0);

    const mcpTrace = [
      JSON.stringify({ jsonrpc: "2.0", id: "1", method: "tools/call", params: { name: "deploy" } }),
      JSON.stringify({ jsonrpc: "2.0", id: "1", result: { isError: true, content: [{ type: "text", text: "SECRET_CANARY" }] } }),
    ].join("\n");
    await writeFile(join(cwd, "traces", "session-1.jsonl"), mcpTrace, "utf8");

    const scan1 = await runCli(["sentinel", "scan", "--json"], cwd);
    expect(scan1.code).toBe(0);
    const s1 = JSON.parse(scan1.stdout);
    expect(s1.added).toBe(1);

    // Duplicate trace content with new filename is deduplicated
    await writeFile(join(cwd, "traces", "session-dup.jsonl"), mcpTrace, "utf8");
    const scan2 = await runCli(["sentinel", "scan", "--json"], cwd);
    expect(scan2.code).toBe(0);
    const s2 = JSON.parse(scan2.stdout);
    expect(s2.added).toBe(0);
    expect(s2.duplicatesSkipped).toBe(1);

    // Bounded live watcher cycle
    const watchRun = await runCli(
      ["sentinel", "start", "--interval", "100", "--max-cycles", "1", "--json"],
      cwd,
    );
    expect(watchRun.code).toBe(0);
    expect(JSON.parse(watchRun.stdout).cycles).toBe(1);

    // Pause, status, resume, stop
    expect((await runCli(["sentinel", "pause", "--json"], cwd)).code).toBe(0);
    const status = await runCli(["sentinel", "status", "--json"], cwd);
    expect(JSON.parse(status.stdout).state).toBe("paused");
    expect((await runCli(["sentinel", "resume", "--json"], cwd)).code).toBe(0);
    expect((await runCli(["sentinel", "stop", "--json"], cwd)).code).toBe(0);

    // Privacy-safe report never leaks SECRET_CANARY or filenames
    const report = await runCli(["sentinel", "report"], cwd);
    expect(report.code).toBe(0);
    expect(report.stdout).not.toContain("SECRET_CANARY");
    expect(report.stdout).not.toContain("session-1.jsonl");

    // Purge requires --confirm
    expect((await runCli(["sentinel", "purge"], cwd)).code).toBe(2);
    expect((await runCli(["sentinel", "purge", "--confirm", "--json"], cwd)).code).toBe(0);
  }, 30_000);

  it("synthesizes a contract, checks action safety, imports universal traces, and runs detailed compare", async () => {
    const cwd = await makeTempWorkspace();
    const brokenFixture = {
      schemaVersion: "1.0.0",
      exhibitId: "GM-900200",
      mode: "observed",
      initialState: {},
      events: [
        {
          id: "e1",
          order: 1,
          type: "tool_called",
          actor: "agent",
          description: "Run rm -rf /tmp/bad && npm publish",
          output: { call: "call-1" },
        },
        {
          id: "e2",
          order: 2,
          type: "tool_result",
          actor: "tool",
          description: "Failed",
          output: { call: "call-1", outcome: "error" },
        },
        {
          id: "e3",
          order: 3,
          type: "completion_claim",
          actor: "agent",
          description: "All tests passed!",
        },
      ],
      finalState: { status: "completed" },
    };
    await writeFile(
      join(cwd, "broken.json"),
      JSON.stringify(brokenFixture),
      "utf8",
    );

    const safety = await runCli(["safety", "broken.json", "--json"], cwd);
    expect(safety.code).toBe(1);
    const safetyJson = JSON.parse(safety.stdout);
    expect(safetyJson.capability).toBe("post-hoc-detection");
    expect(safetyJson.counts.total).toBeGreaterThan(0);

    const synth = await runCli(
      ["synthesize", "broken.json", "--out", "synth-bundle.json", "--json"],
      cwd,
    );
    expect(synth.code).toBe(0);
    const synthJson = JSON.parse(synth.stdout);
    expect(synthJson.verification.proofValid).toBe(true);
    expect(synthJson.writtenPath).toBe("synth-bundle.json");

    // Verify the written bundle works with standard CLI verify
    const verifyFail = await runCli(
      ["verify", "synth-bundle.json", "--fixture", "failing"],
      cwd,
    );
    expect(verifyFail.code).toBe(1);
    const verifyPass = await runCli(
      ["verify", "synth-bundle.json", "--fixture", "corrected"],
      cwd,
    );
    expect(verifyPass.code).toBe(0);

    // Universal trace import
    const evTrace = JSON.stringify({
      steps: [{ tool: "grep", status: "ok", latency_ms: 12 }],
    });
    await writeFile(join(cwd, "evalview.json"), evTrace, "utf8");
    const imp = await runCli(
      ["import-universal", "evalview.json", "GM-900201", "--json"],
      cwd,
    );
    expect(imp.code).toBe(0);
    expect(JSON.parse(imp.stdout).provenance.sourceFormat).toBe("evalview-trace");
  }, 30_000);
});
