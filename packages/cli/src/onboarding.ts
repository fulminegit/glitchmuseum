import { assertNoSymlinkAncestors, writeAtomic } from "./workspace-fs.js";
import { access, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  analyzeFixtureAnomalies,
  runAssertions,
  synthesizeRegressionContract,
  type Bundle,
} from "glitchmuseum-core";

function within(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export function runInteractiveDemo(bundles: readonly Bundle[]) {
  const demoBundle = bundles.find((b) => b.exhibit.id === "GM-001") ?? bundles[0];
  if (!demoBundle) {
    throw new Error("Bundled catalog is empty.");
  }
  const analysis = analyzeFixtureAnomalies(demoBundle.failing);
  const synthesis = synthesizeRegressionContract(demoBundle.failing, {
    exhibitId: demoBundle.exhibit.id,
    correctedFixture: demoBundle.corrected,
  });
  const catalogFailing = runAssertions(demoBundle, demoBundle.failing);
  const catalogCorrected = runAssertions(demoBundle, demoBundle.corrected);

  return {
    format: "glitchmuseum-demo-v1" as const,
    exhibitId: demoBundle.exhibit.id,
    title: demoBundle.exhibit.title,
    detectedAnomalies: analysis.anomalies.map((a) => ({
      category: a.category,
      classification: a.classification,
      severity: a.severity,
      reason: a.reason,
    })),
    synthesizedRuleCount: synthesis.rules.length,
    catalogVerification: {
      failing: {
        status: catalogFailing.status,
        counts: catalogFailing.counts,
      },
      corrected: {
        status: catalogCorrected.status,
        counts: catalogCorrected.counts,
      },
    },
    synthesizedVerification: {
      failing: synthesis.verification.failing.status,
      corrected: synthesis.verification.corrected.status,
      proofValid: synthesis.verification.proofValid,
    },
    nextCommands: [
      "glitchmuseum init --ci",
      "glitchmuseum verify GM-001 --fixture failing",
      "glitchmuseum verify GM-001 --fixture corrected",
      "glitchmuseum sentinel init --dir traces",
    ],
  };
}

export async function scaffoldProject(
  bundles: readonly Bundle[],
  options: {
    dir?: string | undefined;
    withCi?: boolean | undefined;
    dryRun?: boolean | undefined;
    force?: boolean | undefined;
  },
) {
  const root = await realpath(process.cwd());
  const baseDir = options.dir ? resolve(root, options.dir) : root;
  if (!within(root, baseDir)) {
    throw new Error("Target directory must stay inside the current working directory.");
  }
  const gm001 = bundles.find((b) => b.exhibit.id === "GM-001") ?? bundles[0];
  if (!gm001) throw new Error("Bundled catalog is empty.");

  const plannedFiles: { path: string; content: string }[] = [
    {
      path: join(baseDir, ".glitchmuseum", "sentinel.config.json"),
      content:
        JSON.stringify(
          {
            version: "1.0.0",
            enabled: true,
            watchedDirs: ["traces"],
            format: "auto",
            maxSessions: 200,
            maxFileBytes: 1_048_576,
            exhibitIdPrefix: "GM-900001",
          },
          null,
          2,
        ) + "\n",
    },
    {
      path: join(baseDir, "glitchmuseum", "contracts", "GM-001.json"),
      content: JSON.stringify(gm001, null, 2) + "\n",
    },
    {
      path: join(baseDir, "glitchmuseum", "fixtures", "failing-observed.json"),
      content:
        JSON.stringify({ ...gm001.failing, mode: "observed" }, null, 2) + "\n",
    },
    {
      path: join(baseDir, "glitchmuseum", "fixtures", "corrected-observed.json"),
      content:
        JSON.stringify({ ...gm001.corrected, mode: "observed" }, null, 2) + "\n",
    },
  ];

  if (options.withCi) {
    plannedFiles.push({
      path: join(baseDir, ".github", "workflows", "glitchmuseum.yml"),
      content:
        [
          "name: GlitchMuseum Regression Check",
          "on:",
          "  push:",
          "  pull_request:",
          "permissions: { contents: read }",
          "jobs:",
          "  verify-agent-evidence:",
          "    runs-on: ubuntu-latest",
          "    steps:",
          "      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803",
          "        with: { persist-credentials: false }",
          "      - uses: actions/setup-node@249970729cb0ef3589644e2896645e5dc5ba9c38",
          "        with:",
          "          node-version: 24",
          "      - name: Verify corrected observed evidence",
          "        run: npx --yes glitchmuseum@0.3.0 verify ./glitchmuseum/contracts/GM-001.json --observed ./glitchmuseum/fixtures/corrected-observed.json > /dev/null",
          "",
        ].join("\n"),
    });
  }

  const created: string[] = [];
  const skipped: string[] = [];

  for (const file of plannedFiles) await assertNoSymlinkAncestors(root, file.path);
  for (const file of plannedFiles) {
    const rel = relative(root, file.path).replaceAll("\\", "/");
    if (!options.force && (await exists(file.path))) {
      skipped.push(rel);
      continue;
    }
    if (!options.dryRun) {
      await writeAtomic(root, resolve(file.path, ".."), file.path, file.content);
    }
    created.push(rel);
  }

  return {
    dryRun: Boolean(options.dryRun),
    created,
    skipped,
    nextSteps: [
      "glitchmuseum verify ./glitchmuseum/contracts/GM-001.json --observed ./glitchmuseum/fixtures/failing-observed.json",
      "glitchmuseum verify ./glitchmuseum/contracts/GM-001.json --observed ./glitchmuseum/fixtures/corrected-observed.json",
    ],
  };
}
