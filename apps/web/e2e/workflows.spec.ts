import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

test("the published workflows have a searchable local portal and registry", async ({
  page,
}) => {
  await page.goto("./#/docs");
  await page.getByLabel("Search documentation").fill("registry");
  await page.getByRole("link", { name: "Curated fixture registry" }).click();
  await page.getByLabel("Search fixtures and packs").fill("GM-001");
  await expect(
    page.getByRole("button", { name: "Download bundle" }),
  ).toHaveCount(1);
});

test("synthetic tool faults generate a paired regression and real session counts", async ({
  page,
}) => {
  await page.goto("./#/lab/chaos");
  await page.getByLabel("Synthetic scenario").selectOption("duplicate");
  await page.getByRole("button", { name: "Run checks" }).click();
  await expect(page.getByRole("status")).toContainText("2 failed");
  await page.getByRole("button", { name: "Corrected mode" }).click();
  await page.getByRole("button", { name: "Run checks" }).click();
  await expect(page.getByRole("status")).toContainText("2 passed");
  await page.goto("./#/docs");
  await page.getByRole("link", { name: "Session history" }).click();
  await expect(page.getByRole("status")).toContainText("2 runs");
  await page.getByRole("button", { name: "Clear session" }).click();
  await expect(page.getByRole("status")).toContainText("0 runs");
});

test("Studio saves an editable project and restores it with undo and redo", async ({
  page,
}) => {
  await page.goto("./#/studio");
  await page.getByLabel("Title", { exact: true }).fill("Restored draft");
  await page.getByRole("button", { name: "Undo edit" }).click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
    "Missing tool receipt",
  );
  await page.getByRole("button", { name: "Redo edit" }).click();
  await page
    .getByText("Open or save a Studio project", { exact: true })
    .click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download editable project" }).click();
  const path = await (await download).path();
  expect(path).toBeTruthy();
  await page.getByLabel("Title", { exact: true }).fill("Other draft");
  await page.getByLabel("Studio project file").setInputFiles(path!);
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
    "Restored draft",
  );
});

test("the browser benchmark measures each checked-in pair", async ({
  page,
}) => {
  await page.goto("./#/lab/benchmark");
  await page.getByRole("button", { name: "Run catalog benchmark" }).click();
  await expect(page.getByRole("status")).toContainText("15/15 pairs detected");
  await expect(page.getByRole("rowheader", { name: "GM-001" })).toBeVisible();
});

test("Studio builds and checks an editable minimum count rule", async ({
  page,
}) => {
  await page.goto("./#/studio");
  await page
    .getByRole("combobox", { name: /Condition/ })
    .selectOption("min-count");
  await page.getByLabel("Event count").fill("1");
  await page.getByRole("button", { name: "Validate both timelines" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Corrected timeline: pass",
  );
  await page.getByText("Inspect the complete export").click();
  await expect(
    page.locator("pre").filter({ hasText: "countAtLeast" }),
  ).toBeVisible();
});

test("Studio reviews a local OTLP JSON fixture and omits the original identifiers", async ({
  page,
}) => {
  await page.goto("./#/studio");
  await page.getByLabel("Trace format").selectOption("otlp");
  await page
    .getByLabel(/Local trace file/)
    .setInputFiles(
      fileURLToPath(
        new URL("../../../examples/traces/otlp-tool.json", import.meta.url),
      ),
    );
  const preview = page.getByRole("group", { name: "Anonymized preview" });
  await expect(
    preview.getByText("1 tool events retained", { exact: false }),
  ).toBeVisible();
  await expect(preview.locator("pre")).toContainText('"spanStatus": "error"');
  await expect(preview.locator("pre")).not.toContainText("1234567890abcdef");
});
