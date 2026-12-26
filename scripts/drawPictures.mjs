// Draws the pictures that chats and phones can't show as SVG. Run it after changing one in assets/.
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const font = readFileSync(
  "node_modules/@fontsource-variable/gabarito/files/gabarito-latin-wght-normal.woff2",
  "base64",
);

const browser = await chromium.launch();

async function draw(source, file, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<style>
    @font-face {
      font-family: "Gabarito Variable";
      font-weight: 400 900;
      src: url(data:font/woff2;base64,${font});
    }
    body { margin: 0 }
    svg { display: block; width: 100vw; height: 100vh }
  </style>${readFileSync(source, "utf8")}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file });
  await page.close();
}

await draw("assets/preview.svg", "public/preview.png", 1200, 630);
// Phones round the corners themselves.
await draw("assets/icon.svg", "public/apple-touch-icon.png", 180, 180);
await browser.close();
