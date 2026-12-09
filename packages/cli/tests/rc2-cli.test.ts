import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

const exec = promisify(execFile);
const cliPath = fileURLToPath(new URL("../dist/index.js", import.meta.url));
const tempDirs: string[] = [];

async function makeTempDir(prefix: string) {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function runCli(args: string[], cwd: string) {
  try {
    const res = await exec(process.execPath, [cliPath, ...args], {
      cwd,
      timeout: 20_000,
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

describe("GlitchMuseum v0.4.0-rc.2 CLI (Doctor, GlitchGuard, Sentinel 2.0 Hardening, Independent Benchmark)", () => {
  it("runs doctor, independent benchmark, and GlitchGuard baseline lifecycle with tamper protection", async () => {
    const cwd = await makeTempDir("gm-rc2-guard-");

    const doc = await runCli(["doctor", "--json"], cwd);
    expect(doc.code).toBe(0);
    const docJson = JSON.parse(doc.stdout);
    expect(docJson.format).toBe("glitchmuseum-doctor-v1");
    expect(docJson.checks.some((c: { name: string }) => c.name === "node-version")).toBe(true);

    const bench = await runCli(["benchmark", "--independent", "--json"], cwd);
    expect(bench.code).toBe(0);
    const benchJson = JSON.parse(bench.stdout);
    expect(benchJson.totalCases).toBe(26);
    expect(benchJson.scalability).toHaveLength(3);

    // Initialize workspace fixtures via init + guard init
    expect((await runCli(["init", "--json"], cwd)).code).toBe(0);
    expect((await runCli(["guard", "init", "--json"], cwd)).code).toBe(0);

    // Passing observed fixture -> exit 0
    const passCheck = await runCli(
      ["guard", "check", "glitchmuseum/fixtures/corrected-observed.json", "--json"],
      cwd,
    );
    expect(passCheck.code).toBe(0);
    expect(JSON.parse(passCheck.stdout).status).toBe("pass");

    // Failing observed fixture -> exit 1 with newly-regressed transition & privacy-safe JSON
    const failCheck = await runCli(
      ["guard", "check", "glitchmuseum/fixtures/failing-observed.json", "--json"],
      cwd,
    );
    expect(failCheck.code).toBe(1);
    const failJson = JSON.parse(failCheck.stdout);
    expect(failJson.status).toBe("fail");
    expect(failJson.counts.newlyRegressed).toBe(1);
    expect(failCheck.stdout).not.toContain("GM-001");

    const hist = await runCli(["guard", "history", "--json"], cwd);
    expect(hist.code).toBe(0);
    expect(JSON.parse(hist.stdout).totalRuns).toBe(2);

    // Tampering with pinned baseline contract fails closed with exit 2
    const pinnedPath = join(cwd, ".glitchmuseum", "contracts", "GM-001.json");
    await writeFile(pinnedPath, '{"tampered":true}', "utf8");
    const tampered = await runCli(
      ["guard", "check", "glitchmuseum/fixtures/corrected-observed.json"],
      cwd,
    );
    expect(tampered.code).toBe(2);
  }, 30_000);

  it("handles same-size/same-mtime edits, partial writes, symlink/junction escapes, clusters, and session diff in Sentinel 2.0", async () => {
    const cwd = await makeTempDir("gm-rc2-sentinel-");
    const outsideDir = await makeTempDir("gm-rc2-outside-");
    await mkdir(join(cwd, "traces"), { recursive: true });

    // Reject Windows directory junction / symlink pointing outside cwd
    const linkPath = join(cwd, "linked-outside");
    await symlink(
      outsideDir,
      linkPath,
      process.platform === "win32" ? "junction" : "dir",
    );
    const linkInit = await runCli(["sentinel", "init", "--dir", "linked-outside"], cwd);
    expect(linkInit.code).toBe(2);

    expect((await runCli(["sentinel", "init", "--dir", "traces", "--json"], cwd)).code).toBe(0);

    // 1. Partial write deferral: truncated JSONL line is deferred without erroring out
    const partialPath = join(cwd, "traces", "live.jsonl");
    await writeFile(
      partialPath,
      '{"jsonrpc":"2.0","id":"1","method":"tools/call"}\n{"jsonrpc":"2.0","id":"1","res',
      "utf8",
    );
    const partialScan = await runCli(["sentinel", "scan", "--json"], cwd);
    expect(partialScan.code).toBe(0);
    const partialJson = JSON.parse(partialScan.stdout);
    expect(partialJson.deferredPartialWrites).toContain("traces/live.jsonl");
    expect(partialJson.added).toBe(0);

    // 2. Complete the file -> Sentinel now ingests it cleanly!
    const traceOk = [
      JSON.stringify({ jsonrpc: "2.0", id: "1", method: "tools/call", params: { name: "build" } }),
      JSON.stringify({ jsonrpc: "2.0", id: "1", result: { isError: false } }),
    ].join("\n");
    await writeFile(partialPath, traceOk, "utf8");
    const fixedTime = new Date("2026-12-07T10:00:00.000Z");
    await utimes(partialPath, fixedTime, fixedTime);

    const scan1 = await runCli(["sentinel", "scan", "--json"], cwd);
    expect(scan1.code).toBe(0);
    const s1 = JSON.parse(scan1.stdout);
    expect(s1.added).toBe(1);
    const firstId = s1.newRecords[0].id;

    // 3. Same-size + SAME-mtime edit (replace `false` -> `true `) must NOT be missed!
    const traceErrSameLen = [
      JSON.stringify({ jsonrpc: "2.0", id: "1", method: "tools/call", params: { name: "build" } }),
      '{"jsonrpc":"2.0","id":"1","result":{"isError":true }}',
    ].join("\n");
    expect(Buffer.byteLength(traceErrSameLen)).toBe(Buffer.byteLength(traceOk));
    await writeFile(partialPath, traceErrSameLen, "utf8");
    await utimes(partialPath, fixedTime, fixedTime);

    const scan2 = await runCli(["sentinel", "scan", "--json"], cwd);
    expect(scan2.code).toBe(0);
    const s2 = JSON.parse(scan2.stdout);
    expect(s2.added).toBe(1);
    const secondId = s2.newRecords[0].id;

    // 4. Clusters & cross-session diff
    const clusters = await runCli(["sentinel", "clusters", "--json"], cwd);
    expect(clusters.code).toBe(0);
    expect(JSON.parse(clusters.stdout).clusters.length).toBeGreaterThanOrEqual(1);

    const diff = await runCli(["sentinel", "diff", firstId, secondId, "--json"], cwd);
    expect(diff.code).toBe(0);
    expect(JSON.parse(diff.stdout).newCategories).toContain("ignored-tool-error");
  }, 30_000);
});
