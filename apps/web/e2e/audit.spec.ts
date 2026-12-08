import { expect, test } from "@playwright/test";

test("changing the comparison candidate invalidates its verdict and handoff is one-use", async ({ page }) => {
  await page.goto("./#/sentinel");
  await page.getByRole("button", { name: /Load synthetic demo/ }).click();
  await page.getByRole("button", { name: /Synthesize regression/ }).click();
  const region = page.getByRole("region", { name: "Synthesized regression contract" });
  await region.getByRole("button", { name: "Compare & run GlitchGuard" }).click();
  await expect(region.getByRole("status").filter({ hasText: "Candidate" })).toContainText("GlitchGuard");
  await region.getByLabel("Candidate run").selectOption({ index: 1 });
  await expect(region.getByRole("status").filter({ hasText: "GlitchGuard" })).toHaveCount(0);
  await region.getByRole("button", { name: /Open in Agent Diff/ }).click();
  await expect(page.getByText(/Sentinel handoff:/)).toBeVisible();
  expect(page.url()).toMatch(/#\/studio\/compare$/);
  expect(JSON.stringify(await page.evaluate(() => history.state))).not.toContain("events");
  await page.goBack();
  await expect(page.getByRole("heading", { name: "GlitchMuseum Sentinel" })).toBeVisible();
  await page.goForward();
  await expect(page.getByText(/Sentinel handoff:/)).toHaveCount(0);
});

test("the header controls leave the full wordmark visible at 320 pixels", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("./");
  await page.evaluate(() => document.fonts.ready);
  const brand = await page.locator("header .brand").boundingBox();
  const search = await page.getByRole("button", { name: "Search site" }).boundingBox();
  expect(brand && search && brand.x + brand.width <= search.x).toBe(true);
});

test("clipboard denial leaves selectable text and honest keyboard feedback", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => { throw new Error("Denied"); } } });
    document.execCommand = () => false;
  });
  await page.goto("./");
  const button = page.locator(".copy-code-btn").first();
  await button.focus();
  await button.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: /Select the snippet/ })).toBeVisible();
  await expect(button).toBeFocused();
  expect(await page.evaluate(() => window.getSelection()?.toString().length)).toBeGreaterThan(0);
});
