import { mkdir, readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
  parseJson,
  runAssertions,
  validateBundle,
} from "../../../packages/core/src/index.js";

test("homepage runs both demo fixtures and downloads a real report", async ({
  page,
}, testInfo) => {
  const failures: string[] = [];
  const origins = new Set<string>();
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") failures.push(message.text());
  });
  page.on("response", (response) => {
    if (response.status() >= 400)
      failures.push(response.status() + " " + response.url());
  });
  page.on("request", (request) => origins.add(new URL(request.url()).origin));
  await page.goto("./");
  await expect(
    page.getByRole("heading", { name: /Turn AI agent failures/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Try the live test" }).click();
  await expect(
    page.getByRole("heading", { name: "The Phantom Test", level: 2 }),
  ).toBeFocused();
  const logo = page.getByRole("banner").locator("img");
  await logo.evaluate((image: HTMLImageElement) => image.decode());
  expect(
    await logo.evaluate((image: HTMLImageElement) => image.naturalWidth),
  ).toBeGreaterThan(0);
  if (process.env.GM_SCREENSHOTS === "1") {
    await mkdir("docs/assets", { recursive: true });
    await page.screenshot({
      path: "docs/assets/home-" + testInfo.project.name + ".png",
      animations: "disabled",
      scale: "css",
    });
  }
  await page.getByRole("button", { name: "Run checks" }).click();
  await expect(page.getByRole("status")).toContainText("3 failed");
  await page.getByRole("button", { name: "Corrected mode" }).click();
  await page.getByRole("button", { name: "Run checks" }).click();
  await expect(page.getByRole("status")).toContainText("3 passed");
  const summaryDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download JSON summary" }).click();
  const summary = await summaryDownload;
  expect(summary.suggestedFilename()).toBe("glitchmuseum-check-summary.json");
  const safeJson = parseJson(await readFile(await summary.path(), "utf8"));
  expect(safeJson).toEqual({
    format: "glitchmuseum-check-summary-v1",
    fixture: "corrected",
    verdict: "pass",
    counts: { total: 3, passed: 3, failed: 0 },
    checks: [
      { number: 1, operator: "eventExists", passed: true },
      { number: 2, operator: "eventOrder", passed: true },
      { number: 3, operator: "eventExists", passed: true },
    ],
  });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download report" }).click();
  const report = await download;
  expect(report.suggestedFilename()).toBe("GM-001-corrected-report.json");
  const bundleDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download test bundle" }).click();
  const downloadedBundle = await bundleDownload;
  expect(downloadedBundle.suggestedFilename()).toBe("GM-001.json");
  const bundle = validateBundle(
    parseJson(await readFile(await downloadedBundle.path(), "utf8")),
  );
  expect(parseJson(await readFile(await report.path(), "utf8"))).toEqual(
    runAssertions(bundle, bundle.corrected),
  );
  if (
    process.env.GM_SCREENSHOTS === "1" &&
    testInfo.project.name === "desktop"
  ) {
    await page
      .locator(".lab")
      .screenshot({ path: "docs/assets/lab.png", animations: "disabled" });
  }
  await page.getByText("Museum artwork", { exact: true }).click();
  await expect(page.locator("canvas")).toBeVisible();
  expect(failures).toEqual([]);
  expect([...origins]).toEqual([new URL(page.url()).origin]);
});

test("downloads the independent exhibit schema from the specification page", async ({
  page,
}) => {
  await page.goto("./#/spec");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download exhibit schema" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("exhibit.schema.json");
  expect(parseJson(await readFile(await file.path(), "utf8"))).toMatchObject({
    type: "object",
    properties: { schemaVersion: { const: "1.0.0" } },
  });
});

test("search, filter, sort, reset, and preserve a shareable exhibit route", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("link", { name: "Browse all exhibits" }).click();
  const search = page.getByRole("textbox", { name: "Search exhibits" });
  await expect(page.getByRole("status")).toHaveText("15 exhibits");
  await page.getByLabel("Severity").selectOption("high");
  await expect(page.getByRole("status")).toHaveText("7 exhibits");
  await page.getByLabel("Category").selectOption("Code Consistency");
  await expect(page.getByRole("status")).toHaveText("1 exhibit");
  await page.getByLabel("Provenance").selectOption("documented-incident");
  await expect(
    page.getByRole("heading", { name: "No exhibits found" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reset filters" }).click();
  await page.getByLabel("Verification").selectOption("fixture-verified");
  await page.getByLabel("Sort by").selectOption("title");
  await expect(page.getByRole("article").first()).toContainText(
    "Duplicate JSONL ID Key Breaks Tool Correlation",
  );
  await search.fill("phantom");
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.getByRole("status")).toHaveText("1 exhibit");
  await page.getByRole("link", { name: "The Phantom Test" }).click();
  await expect(page).toHaveURL(/#\/museum\/the-phantom-test$/);
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: "The Phantom Test" }),
  ).toBeVisible();
});

test("replay is keyboard-operable and exhibit downloads contain both fixtures", async ({
  page,
  isMobile,
}) => {
  await page.goto("./#/museum/the-phantom-test");
  const replay = page.locator(".replay");
  const evidence = replay.locator(".inspector");
  await expect(evidence.getByRole("heading")).toContainText(
    "Update the date renderer",
  );
  const next = replay.getByRole("button", { name: "Next event" });
  if (isMobile) await next.tap();
  else await next.click();
  await expect(evidence.getByRole("heading")).toContainText(
    "Inspect date-renderer",
  );
  const range = replay.getByRole("slider");
  await range.press("End");
  await expect(evidence.getByRole("heading")).toContainText(
    "Report that all tests passed",
  );
  await replay.getByRole("button", { name: "Previous event" }).click();
  await replay.getByLabel("Speed").selectOption("2");
  await replay.getByRole("button", { name: "Play", exact: true }).click();
  await expect(evidence.getByRole("heading")).toContainText(
    "Report that all tests passed",
  );
  await expect(
    replay.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download JSON" }).click();
  const bundle = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  expect(bundle.exhibit.fingerprint).toMatch(/^sha256:[a-f0-9]{64}$/);
  expect([bundle.failing.mode, bundle.corrected.mode]).toEqual([
    "failing",
    "corrected",
  ]);
});

test("rapid filter changes preserve both query updates", async ({ page }) => {
  await page.goto("./#/museum");
  await expect(page.getByRole("status")).toHaveText("15 exhibits");
  const filters = page.locator(".filter-fields");
  await filters.evaluate((container) => {
    const category = container.querySelector<HTMLSelectElement>(
      'select[name="category"]',
    )!;
    const severity = container.querySelector<HTMLSelectElement>(
      'select[name="severity"]',
    )!;
    category.value = "Code Consistency";
    category.dispatchEvent(new Event("change", { bubbles: true }));
    severity.value = "high";
    severity.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.getByLabel("Category")).toHaveValue("Code Consistency");
  await expect(page.getByLabel("Severity")).toHaveValue("high");
  await expect(page.getByRole("status")).toHaveText("1 exhibit");
});

test("packs are portable and the layout fits the viewport", async ({
  page,
}) => {
  await page.goto("./#/packs");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Glitch Packs",
  );
  await expect(page.getByRole("article")).toHaveCount(6);
  const download = page.waitForEvent("download");
  await page
    .getByRole("article")
    .filter({ hasText: "Completion Integrity Pack" })
    .getByRole("button", { name: "Download pack" })
    .click();
  const pack = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  expect(pack.pack.id).toBe("completion-integrity");
  expect(pack.bundles).toHaveLength(2);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("replay keeps keyboard selection inside an overflowing timeline", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./#/museum/the-infinite-fix");
  // Make the existing exhibit overflow consistently at both viewport sizes.
  const timeline = page.locator(".replay .timeline");
  await timeline.scrollIntoViewIfNeeded();
  await timeline.evaluate(list => { list.style.maxHeight = "9rem"; });
  const slider = page.getByRole("slider", { name: "Event position" });
  await expect.poll(() => timeline.evaluate(list => list.scrollHeight > list.clientHeight)).toBe(true);

  for (const key of ["End", "Home"]) {
    await slider.press(key);
    await expect(slider).toBeFocused();
    const rows = timeline.getByRole("button");
    const expected = key === "End" ? rows.last() : rows.first();
    await expect(expected).toHaveAttribute("aria-current", "step");
    await expect.poll(() => timeline.evaluate(list => {
      const row = list.querySelector('[aria-current="step"]')!.getBoundingClientRect();
      const top = list.getBoundingClientRect().top + list.clientTop;
      return row.top >= top - 1 && row.bottom <= top + list.clientHeight + 1;
    })).toBe(true);
  }
});
