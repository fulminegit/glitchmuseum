import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const examples = fileURLToPath(new URL("../../../examples/agent-integrations/", import.meta.url));

it("keeps oversized and invalid export diagnostics private in copied-agent workflows", () => {
  const cwd = mkdtempSync(join(tmpdir(), "gm-example-"));
  try {
    const name = "private-example-label.jsonl";
    writeFileSync(join(cwd, name), " ".repeat(1_048_577));
    const result = spawnSync(process.execPath, [join(examples, "codex-cli/check-codex-exec.mjs"), name], {
      cwd, encoding: "utf8", timeout: 5000,
    });
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("at most 1 MiB");
    expect(result.stderr).not.toContain(name);

    const hook = spawnSync(process.execPath, [join(examples, "claude-code/glitchmuseum-stop-check.mjs")], {
      cwd, input: JSON.stringify({ transcript_path: name }), encoding: "utf8", timeout: 5000,
    });
    expect(hook.status).toBe(0);
    expect(hook.stderr).toContain("Skipped");
    expect(hook.stderr).not.toContain(name);
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
});
