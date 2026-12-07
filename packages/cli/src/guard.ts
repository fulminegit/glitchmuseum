import { access, mkdir, readFile, realpath, rename, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import {
  evaluateGuardBaseline,
  fingerprintBundle,
  importUniversalTrace,
  maxJsonBytes,
  parseJson,
  summarizeGuardReport,
  validateBundle,
  validateFixture,
  type Bundle,
  type Fixture,
  type GuardRunRecord,
} from "glitchmuseum-core";
import { readLocalJson, readLocalTrace } from "./files.js";

export interface GuardBaselineEntry {
  exhibitId: string;
  revision: number;
  fingerprint: string;
  contractPath: string;
  addedAt: string;
}

export interface GuardConfig {
  version: "1.0.0";
  contracts: GuardBaselineEntry[];
  maxHistory: number;
}

export interface GuardHistory {
  version: "1.0.0";
  runs: GuardRunRecord[];
}

const gmDirName = ".glitchmuseum";
const guardConfigName = "guard.json";
const guardHistoryName = "guard-history.json";
const contractsSubdir = "contracts";

async function guardPaths() {
  const root = await realpath(process.cwd());
  const dir = join(root, gmDirName);
  return {
    root,
    dir,
    contractsDir: join(dir, contractsSubdir),
    configPath: join(dir, guardConfigName),
    historyPath: join(dir, guardHistoryName),
  };
}

async function writeAtomic(dir: string, targetPath: string, content: string) {
  await mkdir(dir, { recursive: true });
  const tempPath = `${targetPath}.tmp.${process.pid}.${Date.now()}`;
  await writeFile(tempPath, content, "utf8");
  await rename(tempPath, targetPath);
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function readGuardConfig(configPath: string): Promise<GuardConfig | null> {
  try {
    const raw = await readFile(configPath, "utf8");
    const parsed = parseJson(raw) as Partial<GuardConfig>;
    if (!Array.isArray(parsed.contracts)) return null;
    return {
      version: "1.0.0",
      contracts: parsed.contracts,
      maxHistory:
        typeof parsed.maxHistory === "number" && parsed.maxHistory > 0
          ? Math.min(200, Math.floor(parsed.maxHistory))
          : 100,
    };
  } catch {
    return null;
  }
}

async function readGuardHistory(historyPath: string): Promise<GuardHistory> {
  try {
    const raw = await readFile(historyPath, "utf8");
    const parsed = parseJson(raw, 4 * maxJsonBytes) as Partial<GuardHistory>;
    return {
      version: "1.0.0",
      runs: Array.isArray(parsed.runs) ? parsed.runs : [],
    };
  } catch {
    return { version: "1.0.0", runs: [] };
  }
}

export async function guardInit(
  starterBundles: readonly Bundle[],
  options: { dryRun?: boolean | undefined; force?: boolean | undefined },
) {
  const { root, dir, contractsDir, configPath } = await guardPaths();
  if (!options.force && (await exists(configPath))) {
    throw new Error(
      "GlitchGuard baseline already exists (.glitchmuseum/guard.json). Pass --force to overwrite.",
    );
  }
  const gm001 =
    starterBundles.find((b) => b.exhibit.id === "GM-001") ?? starterBundles[0];
  if (!gm001) throw new Error("Bundled catalog is empty.");

  const fp = gm001.exhibit.fingerprint ?? fingerprintBundle(gm001);
  const contractRel = `${gmDirName}/${contractsSubdir}/${gm001.exhibit.id}.json`;
  const config: GuardConfig = {
    version: "1.0.0",
    maxHistory: 100,
    contracts: [
      {
        exhibitId: gm001.exhibit.id,
        revision: gm001.exhibit.revision,
        fingerprint: fp,
        contractPath: contractRel,
        addedAt: new Date().toISOString(),
      },
    ],
  };

  if (!options.dryRun) {
    await mkdir(contractsDir, { recursive: true });
    await writeAtomic(
      contractsDir,
      join(contractsDir, `${gm001.exhibit.id}.json`),
      JSON.stringify(gm001, null, 2) + "\n",
    );
    await writeAtomic(dir, configPath, JSON.stringify(config, null, 2) + "\n");
  }

  return {
    dryRun: Boolean(options.dryRun),
    configPath: relative(root, configPath).replaceAll("\\", "/"),
    contracts: config.contracts.length,
  };
}

export async function guardAddContract(bundleArg: string) {
  const { root, dir, contractsDir, configPath } = await guardPaths();
  const raw = await readLocalJson(bundleArg);
  const bundle = validateBundle(raw);
  const fp = bundle.exhibit.fingerprint ?? fingerprintBundle(bundle);
  const existingConfig = (await readGuardConfig(configPath)) ?? {
    version: "1.0.0" as const,
    contracts: [],
    maxHistory: 100,
  };

  const fileName = `${bundle.exhibit.id}-${fp.slice(7, 15)}.json`;
  const contractRel = `${gmDirName}/${contractsSubdir}/${fileName}`;
  await mkdir(contractsDir, { recursive: true });
  await writeAtomic(
    contractsDir,
    join(contractsDir, fileName),
    JSON.stringify(bundle, null, 2) + "\n",
  );

  const withoutDuplicate = existingConfig.contracts.filter(
    (entry) => entry.fingerprint !== fp,
  );
  withoutDuplicate.push({
    exhibitId: bundle.exhibit.id,
    revision: bundle.exhibit.revision,
    fingerprint: fp,
    contractPath: contractRel,
    addedAt: new Date().toISOString(),
  });
  existingConfig.contracts = withoutDuplicate;
  await writeAtomic(
    dir,
    configPath,
    JSON.stringify(existingConfig, null, 2) + "\n",
  );

  return {
    exhibitId: bundle.exhibit.id,
    fingerprint: fp,
    contractPath: contractRel,
    totalBaselineContracts: existingConfig.contracts.length,
    configPath: relative(root, configPath).replaceAll("\\", "/"),
  };
}

export async function guardCheck(
  inputArg: string,
  options: { format?: string | undefined; record?: boolean | undefined },
) {
  const { dir, configPath, historyPath } = await guardPaths();
  const config = await readGuardConfig(configPath);
  if (!config || !config.contracts.length) {
    throw new Error(
      "No GlitchGuard baseline configured. Run `glitchmuseum guard init` or `glitchmuseum guard add <bundle.json>`.",
    );
  }

  const bundles: Bundle[] = [];
  for (const entry of config.contracts) {
    const rawBundle = await readLocalJson(entry.contractPath);
    const validated = validateBundle(rawBundle);
    const actualFp = validated.exhibit.fingerprint ?? fingerprintBundle(validated);
    if (actualFp !== entry.fingerprint) {
      throw new Error(
        `Baseline contract integrity mismatch for ${entry.exhibitId}. Re-add the updated contract explicitly.`,
      );
    }
    bundles.push(validated);
  }

  // Accept either a GlitchSpec Fixture JSON or any Universal Trace format
  const rawText = await readLocalTrace(inputArg);
  let observedFixture: Fixture;
  try {
    const parsed = parseJson(rawText);
    const obj =
      typeof parsed === "object" && parsed !== null
        ? (parsed as Record<string, unknown>)
        : undefined;
    if (obj?.schemaVersion === "1.0.0" && obj.events) {
      observedFixture = validateFixture(parsed);
    } else {
      observedFixture = importUniversalTrace(
        rawText,
        bundles[0]!.exhibit.id,
        options.format ?? "auto",
      ).fixture;
    }
  } catch {
    observedFixture = importUniversalTrace(
      rawText,
      bundles[0]!.exhibit.id,
      options.format ?? "auto",
    ).fixture;
  }

  const history = await readGuardHistory(historyPath);
  const result = evaluateGuardBaseline(bundles, observedFixture, history.runs);

  if (options.record !== false) {
    const nextRuns = [...history.runs, result.run];
    history.runs =
      nextRuns.length > config.maxHistory
        ? nextRuns.slice(nextRuns.length - config.maxHistory)
        : nextRuns;
    await writeAtomic(
      dir,
      historyPath,
      JSON.stringify(history, null, 2) + "\n",
    );
  }

  return {
    result,
    safeReport: summarizeGuardReport(result),
  };
}

export async function guardHistorySummary() {
  const { configPath, historyPath } = await guardPaths();
  const config = await readGuardConfig(configPath);
  const history = await readGuardHistory(historyPath);
  return {
    configured: config !== null,
    baselineContracts: config?.contracts.length ?? 0,
    totalRuns: history.runs.length,
    latestRun: history.runs[history.runs.length - 1] ?? null,
    runs: history.runs.slice(-20),
  };
}
