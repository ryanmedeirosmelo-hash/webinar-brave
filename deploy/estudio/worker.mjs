import { chromium, firefox } from "playwright";
import { instagramControl } from "./controls.mjs";
import { prepareLive } from "./prepare.mjs";
import { runWorker } from "./run-worker.mjs";

const profile = process.env.ESTUDIO_PROFILE_DIR || "/profile";
const browser = process.env.ESTUDIO_BROWSER === "firefox" ? firefox : chromium;
const context = await browser.launchPersistentContext(profile, {
  headless: false, viewport: { width: 1440, height: 1000 },
});
context.on("close", () => process.exit(1));
const page = context.pages()[0] ?? await context.newPage();
page.on("crash", () => process.exit(1));

await runWorker("ESTUDIO_WORKER_TOKEN", () => ({
  async prepare(details) {
    await page.goto("https://www.instagram.com/", { waitUntil: "domcontentloaded", timeout: 30000 });
    if (/^\/(accounts\/login|challenge|checkpoint)(\/|$)/.test(new URL(page.url()).pathname)) return "login-required";
    return page.evaluate(prepareLive, details);
  },
  control: (action, details) => page.evaluate(instagramControl, { action, details }),
}));
