import { defineConfig, devices } from "@playwright/test";

const channel = process.env.PLAYWRIGHT_CHANNEL;
const basePath =
  process.env.GLITCHMUSEUM_TEST_BASE === "/" ? "/" : "/glitchmuseum/";
const port = basePath === "/" ? 4184 : 4183;
const localUrl = "http://127.0.0.1:" + port + basePath;
const configuredUrl = process.env.GLITCHMUSEUM_PUBLIC_URL;
const publicUrl = configuredUrl ? new URL(configuredUrl) : undefined;
if (publicUrl) {
  if (
    publicUrl.protocol !== "https:" ||
    publicUrl.username ||
    publicUrl.password ||
    publicUrl.search ||
    publicUrl.hash
  )
    throw new Error(
      "GLITCHMUSEUM_PUBLIC_URL must be a public HTTPS site root.",
    );
  if (!publicUrl.pathname.endsWith("/")) publicUrl.pathname += "/";
}
const baseURL = publicUrl?.href ?? localUrl;

export default defineConfig({
  testDir: "./apps/web/e2e",
  use: { baseURL, trace: "retain-on-failure", ...(channel ? { channel } : {}) },
  ...(!publicUrl && {
    webServer: {
      cwd: "./apps/web",
      command: "node ../../node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port " + port + " --strictPort --base " + basePath,
      url: localUrl,
      reuseExistingServer: false,
    },
  }),
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 1220 },
      },
    },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
