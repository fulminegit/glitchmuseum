import { mkdir, readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("Sentinel dashboard ingests sessions, synthesizes FAIL -> PASS contracts, and exports privacy-safe reports", async ({
  page,
}, testInfo) => {
  await page.goto("./#/sentinel");
  await expect(
    page.getByRole("heading", { level: 1, name: "GlitchMuseum Sentinel" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /Load synthetic demo sessions/ })
    .click();
  await expect(page.getByText("Loaded 5 labeled synthetic demo")).toBeVisible();

  await expect(
    page.getByRole("region", { name: "Recurring anomaly clusters" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /Synthesize regression test/ })
    .click();
  await expect(
    page.getByRole("region", { name: "Synthesized regression contract" }),
  ).toContainText("synthetic-twin-only");
  await expect(
    page.getByRole("region", { name: "Synthesized regression contract" }),
  ).toContainText("VERIFIED (FAIL → PASS)");

  // Inline Regression Workspace: compare clean session & run GlitchGuard without leaving page
  const inlineSection = page.getByLabel("Inline regression verification");
  await inlineSection.locator("select").selectOption({ index: 3 });
  await inlineSection
    .getByRole("button", { name: /Compare & run GlitchGuard/ })
    .click();
  await expect(inlineSection.getByRole("status")).toContainText("PASS");

  const manifestDownload = page.waitForEvent("download");
  await page
    .getByRole("button", { name: /Download evidence manifest/ })
    .click();
  const manifest = JSON.parse(
    await readFile(await (await manifestDownload).path(), "utf8"),
  );
  expect(manifest.format).toBe("glitchmuseum-evidence-manifest-v1");
  expect(manifest.authenticityStatus).toBe("unverified-self-declared");

  if (process.env.GM_V040_SHOTS === "1") {
    await mkdir("docs/assets", { recursive: true });
    await page.screenshot({
      path: `docs/assets/v040-sentinel-${testInfo.project.name}.png`,
      animations: "disabled",
      fullPage: false,
    });
  }

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export safe report/ }).click();
  const report = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  expect(report.format).toBe("glitchmuseum-sentinel-report-v1");
  expect(report.totals.sessions).toBe(5);
  expect(JSON.stringify(report)).not.toContain("synthetic)");

  // Layout check: zero horizontal overflow
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("Theme switcher toggles Light and Dark mode cleanly and persists across reload", async ({
  page,
}, testInfo) => {
  await page.goto("./");
  if (process.env.GM_V040_SHOTS === "1") {
    await mkdir("docs/assets", { recursive: true });
    await page.screenshot({
      path: `docs/assets/v040-home-${testInfo.project.name}.png`,
      animations: "disabled",
      fullPage: false,
    });
  }
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  if (
    process.env.GM_V040_SHOTS === "1" &&
    testInfo.project.name === "desktop"
  ) {
    await page.screenshot({
      path: "docs/assets/v040-home-light-desktop.png",
      animations: "disabled",
      fullPage: false,
    });
    // Also capture tablet viewport (768x1024) in light mode and verify zero horizontal overflow
    await page.setViewportSize({ width: 768, height: 1024 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: "docs/assets/v040-home-light-tablet.png",
      animations: "disabled",
      fullPage: false,
    });
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("Agent Diff 2.0, MCP Chaos Lab 2.0, and Compatibility Matrix work end-to-end", async ({
  page,
}) => {
  await page.goto("./#/studio/compare");
  await page.getByRole("button", { name: "Try The Phantom Test" }).click();
  await expect(page.getByText("IMPROVED", { exact: true })).toBeVisible();
  const diff2 = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Diff 2.0 report" }).click();
  const diffJson = JSON.parse(
    await readFile(await (await diff2).path(), "utf8"),
  );
  expect(diffJson.format).toBe("glitchmuseum-comparison-v2");
  expect(diffJson.direction).toBe("improved");

  await page.goto("./#/lab/chaos");
  await page.getByLabel("Synthetic scenario").selectOption("retryStorm");
  await page.getByRole("button", { name: /Run full chaos suite/ }).click();
  await expect(
    page.getByRole("region", { name: "Chaos suite metrics" }),
  ).toContainText("1.000");

  await page.goto("./#/docs");
  await expect(page.getByRole("rowheader", { name: "mcp-transcript" })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "evalview-trace" })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "agentclash-run" })).toBeVisible();

  // Homepage live Failure -> Sentinel -> Contract -> GlitchGuard pipeline
  await page.goto("./");
  await page
    .getByText(/Walk through the live Failure/)
    .click();
  await page.getByRole("tab", { name: /2\. Sentinel Detection/ }).click();
  await expect(page.getByRole("tabpanel")).toContainText(
    "unsupported-completion-claim",
  );
  await page.getByRole("tab", { name: /4\. Fix & GlitchGuard/ }).click();
  await expect(page.getByRole("tabpanel")).toContainText("glitchmuseum guard");

  // Benchmark Lab 116-case Versioned Corpus & 26-case Scalability Suite
  await page.goto("./#/lab/benchmark");
  await page
    .getByRole("button", { name: /Run 116-case corpus \(v1\.1\.0\)/ })
    .click();
  await expect(
    page.getByRole("region", { name: "Versioned evaluation corpus" }),
  ).toContainText("0.946");
  await expect(
    page.getByRole("region", { name: "Versioned evaluation corpus" }),
  ).toContainText("90%");
  await page
    .getByRole("button", { name: /Run 26-case scalability suite/ })
    .click();
  await expect(
    page.getByRole("region", { name: "Internal 26-case scalability suite" }),
  ).toContainText("0.957");

  // Museum 3.0 documented-incident provenance filter shows 4 exhibits (existing + GM-013, GM-014, GM-015)
  await page.goto("./#/museum");
  await page.getByLabel("Provenance").selectOption("documented-incident");
  await expect(page.getByRole("status")).toHaveText("4 exhibits");
});
