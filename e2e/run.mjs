// End-to-end run against the production build, using the user's own floor-plan image and DWG.
import { createRequire } from "module"; const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.env.BASE ?? "http://localhost:3100";
const IMG = process.argv[2], DWG = process.argv[3];
const OUT = "/home/user/nightingale/e2e-screenshots";
const log = []; let fails = 0;
const check = (name, ok, detail = "") => { log.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`); if (!ok) fails++; };

process.on("uncaughtException", (e) => { console.log(log.join("\n")); console.log("ABORTED:", e.message.split("\n")[0]); process.exit(2); });
process.on("unhandledRejection", (e) => { console.log(log.join("\n")); console.log("ABORTED:", String(e?.message ?? e).split("\n").slice(0,3).join(" ")); process.exit(2); });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error" && !/favicon|Download the React DevTools/.test(m.text())) errors.push(m.text()); });
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });

// planToScreen: map plan mm -> page px via the SVG's CTM
const toScreen = (x, y) => page.evaluate(([x, y]) => {
  const svg = document.querySelector('[data-testid="plan-canvas"]'); const m = svg.getScreenCTM();
  const p = svg.createSVGPoint(); p.x = x; p.y = y; const r = p.matrixTransform(m); return { x: r.x, y: r.y };
}, [x, y]);
const voice = async (cmd) => {
  await page.getByTestId("voice-input").fill(cmd); await page.getByTestId("voice-input").press("Enter");
  await page.getByTestId("voice-result").waitFor(); await page.waitForTimeout(150);
  return (await page.getByTestId("voice-result").innerText()).replace(/\s+/g, " ").trim();
};
const roomColor = (name) => page.evaluate((n) => JSON.parse(localStorage.getItem("nightingale:plan:v1") ?? "null")?.rooms.find((r) => r.name === n), name);

// 1. Landing
await page.goto(BASE + "/", { waitUntil: "networkidle" });
await page.waitForTimeout(3200);
check("Landing: hero headline", await page.getByText("by talking to it").isVisible());
check("Landing: live plan preview renders", (await page.locator('[data-testid="hero-preview"] [data-room]').count()) === 16);
await shot("01-landing-hero");
await page.screenshot({ path: `${OUT}/02-landing-full.png`, fullPage: true });

// 2. Studio + sample (traced from the uploaded image)
await page.getByRole("link", { name: /Open the Studio/ }).first().click();
await page.waitForURL(/studio/);
await page.getByTestId("open-import").click();
await page.getByTestId("import-sample").click();
check("Sample plan: 16 rooms", (await page.locator('[data-testid="plan-canvas"] [data-room]').count()) === 16);
await page.waitForTimeout(800);

const cmds = [
  ["paint the living room sage green", (r) => /Living.*Sage Green/.test(r), async () => (await roomColor("Living"))?.wallColor === "sage-green"],
  ["kitchen ki deewar terracotta kar do", (r) => /Kitchen.*Terracotta/.test(r), async () => (await roomColor("Kitchen"))?.wallColor === "terracotta"],
  ["make the master bedroom floor walnut", (r) => /Master Bedroom.*Walnut/i.test(r), async () => /walnut/.test((await roomColor("Master Bedroom"))?.floor)],
  ["make bedroom 3 14 feet 6 inches wide", (r) => /Bedroom 3/.test(r) && /14'-6"/.test(r), async () => (await roomColor("Bedroom 3"))?.w === 4420],
  ["paint the bedroom blue", (r) => /Which bedroom/i.test(r), null],
  ["add a wardrobe to bedroom 2", (r) => /Wardrobe/i.test(r), null],
  ["what's the total cost", (r) => /₹/.test(r), null],
  ["make the kitchen 12", (r) => /What unit/.test(r) && !/✓/.test(r), null],
  ["make the kitchen 12 feet", (r) => /Width or length/.test(r) && !/✓/.test(r), null],
];
for (const [c, okText, okState] of cmds) {
  const r = await voice(c);
  await page.waitForTimeout(700); // autosave is 600 ms
  const st = okState ? await okState() : true;
  check(`Voice: “${c}”`, okText(r) && st, r.slice(0, 140));
  if (c.startsWith("paint the bedroom blue")) {
    await shot("04-voice-clarify");
    await page.getByTestId("voice-result").getByRole("button", { name: "Master Bedroom", exact: true }).click();
    await page.waitForTimeout(700);
    const mb = (await roomColor("Master Bedroom"))?.wallColor;
    check("Clarification: tap “Master Bedroom” applies blue", /blue/.test(mb ?? ""), mb);
  }
}
// select bedroom 3 to show exact dimension readout
const selR = await voice("select bedroom 3");
check("Voice: “select bedroom 3”", /Selected Bedroom 3/.test(selR), selR.slice(0, 80));
const w = await page.getByTestId("room-width").inputValue();
check("Bedroom 3 width field shows 14'-6\"", w === `14'-6"`, w);
const typed = await page.getByTestId("room-length");
await typed.fill("12"); await typed.press("Enter");
check("Bare number “12” rejected (unit never guessed)", (await typed.getAttribute("class")).includes("border-destructive"));
await typed.fill("12 ft 3 in"); await typed.press("Enter"); await page.waitForTimeout(700);
check("“12 ft 3 in” → 3734 mm", (await roomColor("Bedroom 3"))?.h === 3734, String((await roomColor("Bedroom 3"))?.h));
await shot("03-studio-voice-edits");
const voiceUndo = await voice("undo");
check("Voice undo", /undo|Undid/i.test(voiceUndo), voiceUndo.slice(0, 80));

await voice("show 3D");
await page.getByTestId("plan-3d").waitFor(); await page.waitForTimeout(2500);
await shot("05-studio-3d");
await page.getByTestId("view-2d").click();

// 3. Share via Supabase + WhatsApp
await page.getByTestId("open-share").click();
await page.getByTestId("create-share").click();
await page.getByTestId("share-url").waitFor({ timeout: 15000 });
const shareUrl = await page.getByTestId("share-url").inputValue();
check("Share link created in Supabase", /\/share\/[A-Za-z0-9]{16}$/.test(shareUrl), shareUrl);
await page.getByPlaceholder(/Phone number/).fill("98765 43210");
const wa = await page.getByTestId("wa-link").getAttribute("href");
check("WhatsApp link uses +91 and the share URL", wa.startsWith("https://wa.me/919876543210?text=") && decodeURIComponent(wa).includes(shareUrl), wa.slice(0, 60) + "…");
await shot("06-share-dialog");
await page.keyboard.press("Escape");

const share = await ctx.newPage();
share.on("pageerror", (e) => errors.push("share: " + e.message));
await share.goto(shareUrl.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "networkidle" });
check("Share page loads plan", (await share.locator('[data-room]').count()) === 16);
await share.locator('[data-room="kitchen"]').click({ force: true });
await share.getByTestId("comment-author").fill("Test client");
await share.getByTestId("comment-body").fill("Love the terracotta. Can the counter be granite?");
await share.getByTestId("comment-submit").click();
await share.getByTestId("comments").getByText("Love the terracotta").waitFor({ timeout: 15000 });
check("Comment saved and listed (on Kitchen)", await share.getByText("on Kitchen").isVisible());
await share.screenshot({ path: `${OUT}/07-share-page.png` });
await share.getByTestId("share-view-3d").click(); await share.waitForTimeout(2500);
await share.screenshot({ path: `${OUT}/08-share-3d.png` });
await share.close();

// 4. Uploaded image: import, calibrate on the 50'-0" edge, draw a room
await page.getByTestId("open-import").click();
await page.getByTestId("import-image").click();
await page.getByTestId("image-input").setInputFiles(IMG);
await page.getByTestId("cal-input").waitFor({ state: "detached" }).catch(() => {});
await page.getByTestId("tool-calibrate").click();
await page.waitForTimeout(300);
// plot edge in image pixels: (30,31) → (432,31); underlay is 10 mm/px before calibration
const a = await toScreen(300, 310), b = await toScreen(4320, 310);
await page.mouse.click(a.x, a.y); await page.mouse.click(b.x, b.y);
await page.getByTestId("cal-input").fill(`50'-0"`); await page.getByTestId("cal-input").press("Enter");
await page.waitForTimeout(700);
const up = await page.evaluate(() => JSON.parse(localStorage.getItem("nightingale:plan:v1")).underlay);
const plotMm = (402 / 447) * up.w; // 402 px span of 447 px image width
check("Calibration: 50'-0\" edge = 15240 mm", Math.abs(plotMm - 15240) < 40, `${plotMm.toFixed(0)} mm (click precision ±1 px)`);
await page.getByTestId("tool-room").click();
// draw the Living room roughly from its image px (124,131)-(283,286)
const k = up.w / 447;
const p1 = await toScreen(124 * k, 131 * k), p2 = await toScreen(283 * k, 286 * k);
await page.mouse.move(p1.x, p1.y); await page.mouse.down(); await page.mouse.move(p2.x, p2.y, { steps: 8 }); await page.mouse.up();
await page.keyboard.press("Escape"); await page.waitForTimeout(900);
const drawn = await page.evaluate(() => JSON.parse(localStorage.getItem("nightingale:plan:v1")).rooms.at(-1));
check("Drew a room over the image", !!drawn, drawn ? `${drawn.w} × ${drawn.h} mm` : "none");
await page.waitForTimeout(400);
await shot("09-image-calibrated-room");

// 5. Uploaded DWG
await page.getByTestId("open-import").click();
await page.getByTestId("import-cad").click();
await page.getByTestId("cad-input").setInputFiles(DWG);
await page.getByTestId("cad-views").waitFor({ timeout: 60000 });
const views = (await page.getByTestId("cad-views").innerText()).split("\n").slice(1);
check("DWG: 3 drawings found", views.length === 3, views.join(" | "));
const notes = await page.getByTestId("properties").innerText();
check("DWG: segments read, wall layer detected, mm units", /Read 8442 line segments/.test(notes) && /Wall layer: wall/.test(notes), notes.match(/Read[^\n]*/)?.[0]);
await page.waitForTimeout(600);
await shot("10-dwg-ground-floor");
await page.getByTestId("cad-views").getByRole("button").nth(1).click(); await page.waitForTimeout(500);
await shot("11-dwg-first-floor");
await page.getByTestId("cad-views").getByRole("button").nth(0).click();
await page.getByTestId("view-3d").click(); await page.getByTestId("plan-3d").waitFor(); await page.waitForTimeout(3000);
await shot("12-dwg-3d-walls");

// 6. Mobile landing
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const mp = await m.newPage(); await mp.goto(BASE + "/", { waitUntil: "networkidle" }); await mp.waitForTimeout(1500);
const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check("Mobile: no horizontal overflow", overflow <= 1, `${overflow}px`);
await mp.screenshot({ path: `${OUT}/13-mobile-landing.png` });

check("No page errors in console", errors.length === 0, errors.slice(0, 3).join(" / "));
console.log(log.join("\n")); console.log(`\n${log.length - fails}/${log.length} passed`);
await browser.close(); process.exit(fails ? 1 : 0);
