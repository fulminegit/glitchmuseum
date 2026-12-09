import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const consumer = realpathSync(resolve(process.argv[2]));
const local = createRequire(join(consumer, "package.json"));
const json = file => JSON.parse(readFileSync(file, "utf8"));
const version = json(new URL("../package.json", import.meta.url)).version;
const results = [];
for (const name of ["glitchmuseum-core", "glitchmuseum-spec", "glitchmuseum", "glitchmuseum-mcp"]) {
  const pkg = realpathSync(join(consumer, "node_modules", name));
  assert.ok(relative(consumer, pkg).startsWith("node_modules" + sep), "Expected an isolated installation");
  const manifest = json(join(pkg, "package.json"));
  assert.equal(manifest.version, version);
  assert.equal(manifest.license, "Apache-2.0");
  assert.match(readFileSync(join(pkg, "LICENSE"), "utf8"), /Apache License/);
  assert.ok(readFileSync(join(pkg, "NOTICE"), "utf8").length);
  results.push({ name, version, dependencies: manifest.dependencies ?? {} });
}
const entry = spawnSync(process.execPath, ["--input-type=module", "--eval",
  'console.log(import.meta.resolve("glitchmuseum-core"))',
], { cwd: consumer, encoding: "utf8", timeout: 15000 });
assert.equal(entry.status, 0, entry.stderr);
const coreUrl = entry.stdout.trim();
assert.ok(relative(consumer, realpathSync(fileURLToPath(coreUrl))).startsWith("node_modules" + sep));
const core = await import(coreUrl);
for (const name of ["bundle", "exhibit", "fixture", "pack", "portable-pack", "registry"]) {
  assert.ok(json(local.resolve("glitchmuseum-spec/" + name + ".schema.json")).$schema);
}
const cli = join(consumer, "node_modules/glitchmuseum/dist/index.js");
function invoke(expected, ...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { cwd: consumer, encoding: "utf8", timeout: 15000 });
  assert.equal(result.status, expected, result.stderr);
  return result.stdout;
}
assert.equal(invoke(0, "--version").trim(), version);
const sample = JSON.parse(invoke(0, "export", "GM-001"));
assert.equal(core.runAssertions(sample, sample.corrected).status, "pass");
invoke(0, "verify", "GM-001", "--fixture", "corrected");
invoke(1, "verify", "GM-001", "--fixture", "failing");
invoke(2, "validate", "absent.json");
invoke(0, "doctor", "--json");
const mcp = new Client({ name: "packed-consumer", version: "1.0.0" });
try {
  await mcp.connect(new StdioClientTransport({command: process.execPath, args: [join(consumer, "node_modules/glitchmuseum-mcp/dist/index.js")], cwd: consumer}));
  assert.ok((await mcp.listTools()).tools.some(t => t.name === "verify_evidence"));
  const out = await mcp.callTool({ name: "verify_evidence", arguments: { bundle: JSON.stringify(sample), fixture: JSON.stringify(sample.failing) } });
  assert.match(JSON.stringify(out.content), /fail/);
  assert.ok(!out.isError);
} finally {
  await mcp.close();
}
console.log(JSON.stringify(results, null, 2));
