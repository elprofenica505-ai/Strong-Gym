import { chromium } from "playwright-core";

const base = "http://127.0.0.1:3000";
const out = process.argv[2] ?? "/home/user/Strong-Gym/arm-captura-mobile.png";

const browser = await chromium.launch({
  executablePath:
    "/home/user/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome",
});
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
});
const page = await ctx.newPage();
await page.goto(`${base}/es`, { waitUntil: "networkidle", timeout: 30000 });
await page.waitForTimeout(2500);

// 1) Widget flotante (burbuja) en estado inactivo.
await page.screenshot({ path: out, fullPage: false });

// 2) Abrir chat (toque el robot) y capturar.
await page.locator("button[aria-label]").first().click({ timeout: 5000 }).catch(() => {});
await page.waitForTimeout(1500);
await page.screenshot({ path: out.replace(".png", "-chat.png"), fullPage: false });

await browser.close();
console.log("capturas guardadas:", out);
