import { chromium } from "playwright";

const context = await chromium.launchPersistentContext(process.env.ESTUDIO_PROFILE_DIR || "/profile", {
  headless: false, viewport: { width: 1440, height: 1000 },
});
const page = context.pages()[0] ?? await context.newPage();
await page.goto("https://www.instagram.com/", { waitUntil: "domcontentloaded" });
process.on("SIGTERM", () => { void context.close(); });
process.on("SIGINT", () => { void context.close(); });
