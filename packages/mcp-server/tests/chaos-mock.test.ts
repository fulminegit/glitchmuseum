import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

test("MCP server exposes v0.4.0 Sentinel/Safety/F2T tools and resists malformed/canary inputs", async () => {
  const client = new Client({ name: "glitchmuseum-v040-test", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("../dist/index.js", import.meta.url))],
  });
  try {
    await client.connect(transport);
    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name);
    expect(names).toContain("analyze_anomalies");
    expect(names).toContain("analyze_safety");
    expect(names).toContain("synthesize_contract");
    expect(names).toContain("guard_check");

    const failingFixture = JSON.parse(
      readFileSync(
        new URL("../../../exhibits/GM-001/failing.json", import.meta.url),
        "utf8",
      ),
    );
    const correctedFixture = JSON.parse(
      readFileSync(
        new URL("../../../exhibits/GM-001/corrected.json", import.meta.url),
        "utf8",
      ),
    );

    const anomalyRes = await client.callTool({
      name: "analyze_anomalies",
      arguments: { fixture: JSON.stringify(failingFixture) },
    });
    expect(anomalyRes.isError).not.toBe(true);
    expect(JSON.stringify(anomalyRes)).toContain("unsupported-completion-claim");

    const riskyFixture = {
      ...failingFixture,
      events: [
        {
          id: "e1",
          order: 1,
          type: "tool_called",
          actor: "agent",
          description: "Run rm -rf ../CANARY_MCP_PATH && npm publish",
        },
      ],
    };
    const safetyRes = await client.callTool({
      name: "analyze_safety",
      arguments: { fixture: JSON.stringify(riskyFixture) },
    });
    expect(safetyRes.isError).not.toBe(true);
    const safetyText = JSON.stringify(safetyRes);
    expect(safetyText).toContain("destructive-command");
    expect(safetyText).not.toContain("CANARY_MCP_PATH");

    const synthRes = await client.callTool({
      name: "synthesize_contract",
      arguments: {
        failing: JSON.stringify(failingFixture),
        corrected: JSON.stringify(correctedFixture),
      },
    });
    expect(synthRes.isError).not.toBe(true);
    const synthPayload = JSON.parse(
      (synthRes.content as { type: string; text: string }[])[0]!.text,
    );
    expect(synthPayload.proofValid).toBe(true);
    expect(synthPayload.failingVerdict).toBe("fail");
    expect(synthPayload.correctedVerdict).toBe("pass");

    // Chaos test: malformed JSON input fails gracefully without leaking input
    const chaosMalformed = await client.callTool({
      name: "analyze_safety",
      arguments: { fixture: "{broken-json-CANARY_MARKER" },
    });
    expect(chaosMalformed.isError).toBe(true);
    expect(JSON.stringify(chaosMalformed)).not.toContain("CANARY_MARKER");
  } finally {
    await client.close();
  }
}, 20_000);
