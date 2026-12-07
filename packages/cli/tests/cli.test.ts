import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const command = fileURLToPath(new URL("../dist/index.js", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "glitchmuseum-test-"));
const outside = mkdtempSync(join(tmpdir(), "glitchmuseum-external-"));

function cli(...args: string[]) {
  return spawnSync(process.execPath, [command, ...args], {
    encoding: "utf8",
    cwd: root,
    timeout: 8000,
  });
}

afterAll(() => {
  rmSync(root, { force: true, recursive: true });
  rmSync(outside, { force: true, recursive: true });
});

describe("CLI entry point", () => {
  it("returns the three verification exit codes", () => {
    const result = cli("verify", "GM-001", "--fixture", "failing", "--json");
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout).counts.failed).toBe(3);
    expect(cli("verify", "GM-001", "--fixture", "corrected").status).toBe(0);
    expect(cli("verify", "GM-001", "--fixture", "unknown").status).toBe(2);
    expect(cli("verify", "GM-001", "--observed", "").status).toBe(2);
  });

  it("reports the catalog, help, and installed version", () => {
    expect(JSON.parse(cli("list", "--json").stdout)).toHaveLength(12);
    expect(cli("--help").stdout).toContain("--observed");
    const { version } = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    );
    expect(cli("--version").stdout.trim()).toBe(version);
  });

  it("imports a local Gemini journal into an observed fixture", () => {
    writeFileSync(
      join(root, "gemini.jsonl"),
      [
        JSON.stringify({ sessionId: "private-session" }),
        JSON.stringify({
          type: "gemini",
          id: "private-message",
          toolCalls: [
            { id: "private-tool", name: "private-name", status: "success" },
          ],
        }),
      ].join("\n"),
    );
    const result = cli("import-trace", "gemini-cli", "gemini.jsonl", "GM-001");
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain("private-");
    expect(JSON.parse(result.stdout)).toMatchObject({
      mode: "observed",
      exhibitId: "GM-001",
      events: [{ type: "tool_called" }, { type: "tool_result" }],
    });
  });
  it("explains where a missing observed file is resolved", () => {
    const result = cli(
      "verify",
      "GM-001",
      "--observed",
      "./missing.json",
      "--json",
    );
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stderr)).toEqual({
      error: 'Cannot find "./missing.json" in the current working directory.',
    });
    expect(cli("--help").stdout).toContain("--observed ./observed.json");
  });

  it("round-trips an exported exhibit and evaluates observed evidence", () => {
    const exported = cli("export", "GM-001");
    const bundle = JSON.parse(exported.stdout);
    writeFileSync(join(root, "export.json"), exported.stdout);
    writeFileSync(
      join(root, "observed.json"),
      JSON.stringify({ ...bundle.failing, mode: "observed" }),
    );
    const validation = cli("validate", "./export.json", "--json");
    expect(validation.status).toBe(0);
    expect(JSON.parse(validation.stdout).fingerprintChecked).toBe(true);
    expect(
      cli("verify", "./export.json", "--observed", "./observed.json").status,
    ).toBe(1);
    writeFileSync(
      join(root, "observed.json"),
      JSON.stringify({ ...bundle.corrected, mode: "observed" }),
    );
    expect(
      cli("verify", "./export.json", "--observed", "./observed.json").status,
    ).toBe(0);
  });

  it("evaluates a downloaded pack without resolving paths from its data", () => {
    const exported = cli("pack", "export", "completion-integrity");
    expect(exported.status).toBe(0);
    writeFileSync(join(root, "pack.json"), exported.stdout);
    expect(cli("pack", "verify", "./pack.json").status).toBe(0);
    expect(
      cli("pack", "verify", "./pack.json", "--fixture", "failing").status,
    ).toBe(1);
  });

  it("rejects malformed and oversized files and paths outside the working directory", () => {
    writeFileSync(join(root, "broken.json"), "{");
    writeFileSync(join(root, "large.json"), " ".repeat(8 * 1024 * 1024 + 1));
    expect(cli("validate", "broken.json").status).toBe(2);
    expect(cli("validate", "large.json").stderr).toContain("8 MiB");
    expect(cli("validate", "../outside.json").stderr).toContain(
      "inside the working directory",
    );
  });

  it("rejects a local directory link that points outside the working directory", () => {
    writeFileSync(
      join(outside, "exhibit.json"),
      cli("show", "GM-001", "--json").stdout,
    );
    symlinkSync(
      outside,
      join(root, "outside"),
      process.platform === "win32" ? "junction" : "dir",
    );
    expect(cli("validate", "outside/exhibit.json").stderr).toContain(
      "resolved JSON file must stay inside",
    );
  });
});
