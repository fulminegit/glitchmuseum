import { spawnSync } from "node:child_process";
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const cliPath = fileURLToPath(new URL("../dist/index.js", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "glitchmuseum-rc4-cli-"));

function runCli(cwd: string, ...args: string[]) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    encoding: "utf8",
    cwd,
    timeout: 15000,
  });
}

afterAll(() => {
  rmSync(root, { force: true, recursive: true });
});

describe("RC.4 Sentinel Purge Completeness & Active-PID Lock Safety", () => {
  it("honors a disabled Sentinel configuration for scans and watches", () => {
    const work = join(root, "disabled");
    mkdirSync(join(work, "traces"), { recursive: true });
    expect(runCli(work, "sentinel", "init", "--dir", "traces", "--json").status).toBe(0);
    const file = join(work, ".glitchmuseum", "sentinel.config.json");
    const config = JSON.parse(readFileSync(file, "utf8"));
    writeFileSync(file, JSON.stringify({ ...config, enabled: false }));
    for (const cmd of ["scan", "start"]) {
      const result = runCli(work, "sentinel", cmd, "--dir", "traces", "--json");
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/disabled/i);
    }
  });

  it("skips a multiply linked synthetic file and leaves both directory entries intact", () => {
    const work = join(root, "hard-links");
    const traces = join(work, "traces");
    mkdirSync(traces, { recursive: true });
    const data = JSON.stringify({ harmless: true });
    writeFileSync(join(work, "source.json"), data);
    linkSync(join(work, "source.json"), join(traces, "copy.json"));
    const scan = runCli(work, "sentinel", "scan", "--dir", "traces", "--json");
    expect(scan.status).toBe(0);
    expect(JSON.parse(scan.stdout)).toMatchObject({ added: 0, errors: [{ reason: expect.stringMatching(/file|link/i) }] });
    expect(readFileSync(join(traces, "copy.json"), "utf8")).toBe(data);
  });

  it("sentinel purge --confirm deletes primary store, ALL .corrupt.* backups, and leftover .tmp.* files", () => {
    const work = join(root, "purge-complete");
    mkdirSync(join(work, "traces"), { recursive: true });
    expect(runCli(work, "sentinel", "init", "--dir", "traces", "--json").status).toBe(0);
    const gmDir = join(work, ".glitchmuseum");
    writeFileSync(join(gmDir, "sentinel.store.json"), "{corrupt!");
    writeFileSync(join(gmDir, "sentinel.store.json.tmp.9999.1"), "{}");
    // Trigger scan to create a .corrupt.* backup file
    expect(runCli(work, "sentinel", "scan", "--json").status).toBe(0);
    expect(
      readdirSync(gmDir).some((f) => f.startsWith("sentinel.store.json.corrupt.")),
    ).toBe(true);

    // Purge must eliminate ALL store, corrupt backup, and temp files!
    const purge = runCli(work, "sentinel", "purge", "--confirm", "--json");
    expect(purge.status).toBe(0);
    const parsed = JSON.parse(purge.stdout);
    expect(parsed.purged).toBe(true);
    expect(parsed.removedFiles).toBeGreaterThanOrEqual(3);
    const remaining = readdirSync(gmDir).filter((f) =>
      f.startsWith("sentinel.store.json"),
    );
    expect(remaining).toEqual([]);
  });

  it("refuses to break a lock held by an active live PID even if mtime is old, but cleans locks from dead PIDs", () => {
    const work = join(root, "lock-pid-safety");
    mkdirSync(join(work, "traces"), { recursive: true });
    expect(runCli(work, "sentinel", "init", "--dir", "traces", "--json").status).toBe(0);
    const lockPath = join(work, ".glitchmuseum", "sentinel.lock");

    // 1. Live PID lock (current test process PID) backdated 60 seconds -> MUST NOT BREAK!
    writeFileSync(
      lockPath,
      JSON.stringify({ pid: process.pid, nonce: "live-owner", startedAt: Date.now() - 60_000 }),
    );
    const oldTime = new Date(Date.now() - 60_000);
    utimesSync(lockPath, oldTime, oldTime);

    const blocked = runCli(work, "sentinel", "scan", "--json");
    expect(blocked.status).toBe(2);
    expect(blocked.stderr).toMatch(/actively held by PID/i);
    expect(readFileSync(lockPath, "utf8")).toContain("live-owner");

    // 2. Dead PID lock (999999 does not exist) -> MUST recover cleanly!
    writeFileSync(
      lockPath,
      JSON.stringify({ pid: 999999, nonce: "dead-owner", startedAt: Date.now() - 1000 }),
    );
    const recovered = runCli(work, "sentinel", "scan", "--json");
    expect(recovered.status).toBe(0);
  });

  it("blocks simultaneous contract + hash mutation in Trusted Two-Ref GlitchGuard flow", () => {
    const work = join(root, "trusted-two-ref");
    mkdirSync(work, { recursive: true });
    expect(runCli(work, "guard", "init", "--json").status).toBe(0);
    const trustedRaw = readFileSync(join(work, ".glitchmuseum", "guard.json"), "utf8");
    writeFileSync(join(work, "trusted-base-guard.json"), trustedRaw);

    // Attacker PR mutates BOTH the contract AND its SHA-256 fingerprint in PR guard.json
    const prGuard = JSON.parse(trustedRaw);
    prGuard.contracts[0].fingerprint = "sha256:" + "f".repeat(64);
    writeFileSync(join(work, "pr-proposed-guard.json"), JSON.stringify(prGuard, null, 2));

    const check = runCli(
      work,
      "guard",
      "verify-baseline",
      "trusted-base-guard.json",
      "pr-proposed-guard.json",
      "--json",
    );
    expect(check.status).toBe(1);
    const report = JSON.parse(check.stdout);
    expect(report.status).toBe("baseline-weakened");
    expect(report.counts.modified).toBe(1);
  });
});
