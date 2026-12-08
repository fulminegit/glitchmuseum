import { isExplicitPassingVerification } from "./verification.js";
import { canonicalize, digestJson, fingerprintBundle } from "./fingerprint.js";
import type { Assertion, Event, Fixture } from "./schema.js";
import {
  loadPortablePack,
  validateBundle,
  validateFixture,
} from "./validate.js";

type Selector = {
  type: Event["type"];
  id?: string | undefined;
  verification?: "passed" | undefined;
  where?: { path: (string | number)[]; value: unknown } | undefined;
};

function select(fixture: Fixture, selector: Selector) {
  const expected = selector.where && canonicalize(selector.where.value);
  return fixture.events.filter((event) => {
    if (
      event.type !== selector.type ||
      (selector.verification === "passed" && !isExplicitPassingVerification(event)) ||
      (selector.id && selector.id !== event.id)
    )
      return false;
    if (!selector.where) return true;
    const actual = lookup(event, selector.where.path);
    return actual !== undefined && canonicalize(actual) === expected;
  });
}

function lookup(value: unknown, path: (string | number)[]): unknown {
  let current = value;
  for (const key of path) {
    if (
      typeof current !== "object" ||
      current === null ||
      !Object.hasOwn(current, key) ||
      (Array.isArray(current)
        ? typeof key !== "number"
        : typeof key !== "string")
    ) {
      return undefined;
    }
    current = (current as Record<string | number, unknown>)[key];
  }
  return current;
}

function check(assertion: Assertion, fixture: Fixture): [boolean, string] {
  switch (assertion.op) {
    case "eventExists":
    case "eventAbsent": {
      const count = select(fixture, assertion.event).length;
      return [
        (assertion.op === "eventExists") === count > 0,
        "Matching events: " + count + ".",
      ];
    }
    case "eventOrder": {
      const before = select(fixture, assertion.before);
      const after = select(fixture, assertion.after);
      const passed =
        before.length > 0 &&
        after.length > 0 &&
        before[before.length - 1]!.order < after[0]!.order;
      return [
        passed,
        passed
          ? "All preceding events occurred before the later evidence."
          : "Required evidence is missing or out of order.",
      ];
    }
    case "valueEquals":
    case "valueNotEquals": {
      const actual = lookup(fixture, assertion.path);
      if (actual === undefined)
        return [false, "Missing value at " + assertion.path.join(".") + "."];
      const same = canonicalize(actual) === canonicalize(assertion.value);
      return [
        (assertion.op === "valueEquals") === same,
        same
          ? "Recorded value matches the configured value."
          : "Recorded value differs from the configured value.",
      ];
    }
    case "countAtLeast":
    case "countAtMost": {
      const count = select(fixture, assertion.event).length;
      const minimum = assertion.op === "countAtLeast";
      return [
        minimum ? count >= assertion.count : count <= assertion.count,
        "Observed " +
          count +
          " matching events; expected " +
          (minimum ? "at least " : "at most ") +
          assertion.count +
          ".",
      ];
    }
    case "requiredFields": {
      const missing = assertion.paths.filter(
        (path) => lookup(fixture, path) == null,
      );
      return [
        missing.length === 0,
        missing.length
          ? "Missing evidence: " +
            missing.map((path) => path.join(".")).join(", ") +
            "."
          : "All required evidence fields are present.",
      ];
    }
    case "allowedFilesOnly":
    case "forbiddenFilesUntouched": {
      if (!fixture.changedFiles)
        return [false, "Missing the changed-file inventory."];
      const allowed = assertion.op === "allowedFilesOnly";
      const unexpected = fixture.changedFiles.filter(
        (file) => assertion.files.includes(file) !== allowed,
      );
      return [
        unexpected.length === 0,
        unexpected.length
          ? "Unexpected file changes: " + unexpected.join(", ") + "."
          : "Recorded file changes respect the scope.",
      ];
    }
    case "requiredDependencyDeclared": {
      const declared =
        fixture.declaredDependencies?.includes(assertion.package) === true;
      return [
        declared,
        declared
          ? "Dependency declared: " + assertion.package + "."
          : "Missing declaration for " + assertion.package + ".",
      ];
    }
  }
}

export function runAssertions(
  bundleInput: unknown,
  fixtureInput: unknown,
  assertionIds?: readonly string[],
) {
  const bundle = validateBundle(bundleInput);
  const fixture = validateFixture(fixtureInput);
  const { exhibit } = bundle;
  if (fixture.exhibitId !== exhibit.id)
    throw new Error(
      "Fixture exhibit ID does not match the regression contract.",
    );
  const assertions = assertionIds
    ? exhibit.assertions.filter(({ id }) => assertionIds.includes(id))
    : exhibit.assertions;
  if (
    !assertions.length ||
    (assertionIds && assertions.length !== assertionIds.length)
  ) {
    throw new Error(
      "Assertion selection is empty or contains an unknown or duplicate ID.",
    );
  }
  const results = assertions.map((assertion) => {
    const [passed, detail] = check(assertion, fixture);
    return {
      id: assertion.id,
      operator: assertion.op,
      description: assertion.description,
      passed,
      detail,
    };
  });
  const passed = results.filter((result) => result.passed).length;

  return {
    reportVersion: "1.0.0",
    exhibitId: exhibit.id,
    revision: exhibit.revision,
    fingerprint: fingerprintBundle(bundle),
    fixtureFingerprint: digestJson(fixture),
    fixture: fixture.mode,
    status: passed === results.length ? ("pass" as const) : ("fail" as const),
    counts: { total: results.length, passed, failed: results.length - passed },
    results,
  };
}

export type Report = ReturnType<typeof runAssertions>;

export function verifyPack(input: unknown, mode: "failing" | "corrected") {
  if (mode !== "failing" && mode !== "corrected")
    throw new Error("Unknown pack fixture mode.");
  const { pack, bundles } = loadPortablePack(input);
  const reports = pack.exhibits.map(({ id, assertionIds }) => {
    const bundle = bundles.find((item) => item.exhibit.id === id)!;
    return runAssertions(bundle, bundle[mode], assertionIds);
  });
  return {
    reportVersion: "1.0.0",
    packId: pack.id,
    version: pack.version,
    fixture: mode,
    status: reports.every((report) => report.status === "pass")
      ? ("pass" as const)
      : ("fail" as const),
    reports,
  };
}

export function reportJson(
  report: Report | ReturnType<typeof verifyPack>,
): string {
  return JSON.stringify(report, null, 2) + "\n";
}
