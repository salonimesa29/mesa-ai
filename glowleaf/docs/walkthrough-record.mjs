// Records a walkthrough of the live Glowleaf app, scene timings matched to the voiceover segments.
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";

const BASE = "https://glowleaf-creator-desk-ten.vercel.app";
const CAMPAIGN = `${BASE}/c/c7f7b29d-3a87-4d78-b524-a3ddb08cba92`;
const SEG = JSON.parse(process.argv[2]); // seconds per narration segment
const GAP = 0.35;

const browser = await chromium.launch({ channel: "msedge", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: "raw", size: { width: 1280, height: 720 } } });
const t_ctx = Date.now();
const page = await ctx.newPage();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const smooth = (y) => page.evaluate((y) => window.scrollTo({ top: y, behavior: "smooth" }), y);

// warm up: load home fully before the clock starts
await page.goto(BASE, { waitUntil: "networkidle" });
await sleep(800);
const t0 = Date.now();
let at = 0;
const sceneEnd = async (i) => {
  at += SEG[i] + GAP;
  const wait = t0 + at * 1000 - Date.now();
  if (wait > 0) await sleep(wait);
};

// 0 · hero
await page.mouse.move(640, 300);
await sleep(2500);
await page.mouse.move(900, 420, { steps: 25 });
await sceneEnd(0);

// 1 · upload + validation preview (dry run only, nothing is sent)
await page.getByRole("button", { name: /Demo roster/ }).click();
await page.getByRole("button", { name: /Launch outreach/ }).waitFor();
await sleep(1500);
await page.getByRole("button", { name: /Launch outreach/ }).hover();
await sceneEnd(1);

// 2 · finished campaign room
await page.goto(CAMPAIGN, { waitUntil: "networkidle" });
await page.getByText("Glow Serum Launch").first().waitFor();
await sleep(500);
await page.mouse.move(700, 150, { steps: 20 });
await sceneEnd(2);

// 3 · the board
await smooth(560);
await sleep(3500);
await page.mouse.move(420, 520, { steps: 30 });
await sceneEnd(3);

// 4 · Kabir's thread + decision trace
await page.getByText("Kabir Sethi").first().click();
await sleep(4200);
await page.getByRole("button", { name: /Why it did that/ }).click();
await sceneEnd(4);

// 5 · manager inbox + summary
await page.keyboard.press("Escape");
await sleep(400);
await page.getByRole("button", { name: /Manager inbox/ }).click();
await sleep(4600);
await smooth(0);
await sceneEnd(5);
await sleep(600);

const offset = (t0 - t_ctx) / 1000;
await ctx.close();
const video = await page.video().path();
await browser.close();
writeFileSync("meta.json", JSON.stringify({ video, offset }));
console.log("video", video, "offset", offset.toFixed(2));
