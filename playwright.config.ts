import { defineConfig, devices } from "@playwright/test";

// Not "localhost": it can mean IPv4 or IPv6, and the server listens on only one of them.
const HOST = "127.0.0.1";
const PORT = 4173;
const ORIGIN = `http://${HOST}:${PORT}`;
/**
 * A separate address for each parallel worker. From a single one, all tests together would run into
 * the limit per address. Cloudflare sets this header itself, so real visitors cannot choose it.
 */
const ADDRESS = `10.0.0.${Number(process.env.TEST_PARALLEL_INDEX ?? 0) + 1}`;

/** Runs the built Worker in its real runtime. Start it with `npm run test:e2e`. */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: ORIGIN,
    extraHTTPHeaders: { "CF-Connecting-IP": ADDRESS },
    // Screenshots made every WebKit step take over a second on two cores. Page snapshots remain.
    trace: { mode: "retain-on-failure", screenshots: false },
  },
  webServer: {
    command: `npx vite preview --host ${HOST} --port ${PORT} --strictPort`,
    url: `${ORIGIN}/healthz`,
  },
  // A new one also belongs in .github/workflows/check.yml, which divides them between machines.
  projects: [
    { name: "iphone", use: devices["iPhone 15"] },
    { name: "android", use: devices["Pixel 7"] },
    { name: "small-phone", use: { ...devices["Pixel 7"], viewport: { width: 320, height: 640 } } },
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 1024 } } },
    { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } } },
  ],
});
