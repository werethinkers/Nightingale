// End-to-end run against the production build: landing, generator (form + voice), voice edits that
// must keep the plan gap-free, views (2D/ISO/3D/Walk), exports, share + comment + approval, the
// user's DWG, and the secondary pages. Usage: node e2e/run.mjs <dwg>
import { createRequire } from "module"; const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
const BASE = process.env.BASE ?? "http://localhost:3100";
const DWG = process.argv[2];
const OUT = resolve(process.env.E2E_SCREENSHOTS ?? "e2e-screenshots"); mkdirSync(OUT, { recursive: true });
const DL = resolve(process.env.E2E_DOWNLOADS ?? "e2e-downloads"); mkdirSync(DL, { recursive: true });
const log = []; let fails = 0;
const check = (name, ok, detail = "") => { const l = `${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  · " + detail : ""}`; log.push(l); console.error(l); if (!ok) fails++; };
const done = (code) => { console.log(log.join("\n")); console.log(`\n${log.length - fails}/${log.length} passed`); process.exit(code); };
process.on("uncaughtException", (e) => { log.push("ABORTED: " + e.message.split("\n").slice(0, 14).join(" ")); done(2); });
process.on("unhandledRejection", (e) => { log.push("ABORTED: " + String(e?.message ?? e).split("\n").slice(0, 14).join(" ")); done(2); });

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true });
// The tier override only works in a build made with NEXT_PUBLIC_E2E=1. A free user is checked first.
await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("e2e:free")) localStorage.setItem("nightingale:tier", "firm"); else localStorage.removeItem("nightingale:tier"); } catch {} });
ctx.setDefaultTimeout(30_000);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error" && !/favicon|DevTools|WebGL|GPU stall|404|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 200)); });
const shot = (n, full = false) => page.screenshot({ path: `${OUT}/${n}.png`, fullPage: full });
const stored = () => page.evaluate(async () => {
  const key = "nightingale:plan:v2";
  const fallback = localStorage.getItem(key);
  if (fallback) return JSON.parse(fallback);
  try {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("nightingale", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      const text = await new Promise((resolve, reject) => {
        const req = db.transaction("kv").objectStore("kv").get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      return JSON.parse(text ?? "null");
    } finally { db.close(); }
  } catch { return null; }
});
// tiling check in the browser: every pair of rooms disjoint, and room areas add up to the footprint's
const tiling = async () => { await page.waitForTimeout(800); const p = await stored(); if (!p) return { ok: false, why: "no plan" };
  const R = p.rooms; let over = 0;
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const ox = Math.min(R[i].x + R[i].w, R[j].x + R[j].w) - Math.max(R[i].x, R[j].x), oy = Math.min(R[i].y + R[i].h, R[j].y + R[j].h) - Math.max(R[i].y, R[j].y);
    if (ox > 1 && oy > 1) over++;
  }
  const fp = p.footprint ?? (() => { const x = Math.min(...R.map((r) => r.x)), y = Math.min(...R.map((r) => r.y)); return { x, y, w: Math.max(...R.map((r) => r.x + r.w)) - x, h: Math.max(...R.map((r) => r.y + r.h)) - y }; })();
  const gap = fp.w * fp.h - R.reduce((s, r) => s + r.w * r.h, 0);
  return { ok: over === 0 && Math.abs(gap) < 1000, why: `overlaps ${over}, uncovered ${(gap / 1e6).toFixed(3)} m²`, rooms: R.length, p };
};
const voice = async (cmd) => {
  await page.getByTestId("voice-input").fill(cmd); await page.getByTestId("voice-input").press("Enter");
  await page.waitForTimeout(500);
  return (await page.getByTestId("voice-result").innerText().catch(() => "")).replace(/\s+/g, " ").trim();
};
const download = async (testId) => {
  const [d] = await Promise.all([page.waitForEvent("download", { timeout: 90_000 }), page.getByTestId(testId).click()]);
  const path = `${DL}/${d.suggestedFilename()}`; await d.saveAs(path); return { name: d.suggestedFilename(), size: statSync(path).size, path };
};

// 1. Landing
await page.goto(BASE + "/?ref=TESTREF", { waitUntil: "networkidle" });
await page.waitForTimeout(2500);
check("Landing: 9 feature cards", (await page.locator("#features [id]").count()) >= 9, `${await page.locator("#features [id]").count()} cards`);
check("Landing: live voice preview", await page.getByTestId("hero-preview").isVisible());
check("Landing: referral remembered", (await page.evaluate(() => localStorage.getItem("nightingale:ref"))) === "TESTREF");
await shot("01-landing"); await shot("02-landing-full", true);

// 2. Generator by form (usability questions)
await page.goto(BASE + "/studio", { waitUntil: "networkidle" });
await page.getByTestId("plan-canvas").waitFor();
for (let i = 0; i < 5 && !(await page.getByTestId("generate").isVisible()); i++) { await page.getByTestId("open-new").click(); await page.waitForTimeout(1000); }
await page.getByTestId("generate").waitFor({ timeout: 20_000 });
await shot("03-generator-form");
await page.getByTestId("generate").click();
await page.waitForTimeout(1500);
let t = await tiling();
check("Form generator: plan drawn", (t.rooms ?? 0) >= 6, `${t.rooms} rooms`);
check("Form generator: no gaps, no overlaps", t.ok, t.why);
await shot("04-generated-plan");

// 3. Generator by voice
await page.getByTestId("open-new").click();
await page.getByTestId("new-voice").click();
await page.getByTestId("brief-text").fill("3 BHK on a 30 by 50 feet plot, east facing, 2 floors, with a puja room and a study");
await page.waitForTimeout(400);
await shot("05-generator-voice");
await page.getByTestId("generate-voice").click();
await page.waitForTimeout(1500);
t = await tiling();
check("Voice generator: plan drawn, tiles exactly", t.ok && t.rooms >= 6, `${t.rooms} rooms · ${t.why}`);

// 4. Sample plan + voice edits
await page.getByTestId("view-2d").click(); await page.waitForTimeout(500);
await page.getByTestId("open-import").click(); await page.getByTestId("import-sample").click(); await page.waitForTimeout(800);
const roomBy = async (n) => { await page.waitForTimeout(800); return (await stored()).rooms.find((r) => r.name === n); };
const living0 = await roomBy("Living");
let r = await voice("paint the living room sage green and make its floor walnut");
check("Voice: two edits in one sentence", (await page.getByTestId("voice-chips").locator("> *").count()) >= 2, r.slice(0, 90));
const lv = await roomBy("Living"); check("Voice: living walls + floor applied", lv.wallColor === "sage-green" && /walnut/.test(lv.floor));
await shot("06-voice-multi-edit");
r = await voice("make the living room 2 feet narrower");
check("Voice: asks which wall moves (no guessing)", await page.getByTestId("voice-clarify").isVisible(), r.slice(0, 90));
await page.getByTestId("voice-clarify").getByRole("button").first().click(); await page.waitForTimeout(700);
t = await tiling(); const living1 = await roomBy("Living");
check("Voice: living room 610 mm narrower", living0.w - living1.w === 610, `${living0.w} → ${living1.w}`);
check("Voice: neighbour grew, no gap", t.ok, t.why);
await shot("07-voice-resize-no-gap");
r = await voice("move the wardrobe in master bedroom to the corner");
if (await page.getByTestId("voice-clarify").isVisible()) { await page.getByTestId("voice-clarify").getByRole("button").first().click(); await page.waitForTimeout(600); }
check("Voice: wardrobe moved to a corner", /corner/i.test(await page.getByTestId("voice-result").innerText()));
r = await voice("split the living room in two");
t = await tiling();
check("Voice: split room, still tiled", t.ok && /Living A/.test(JSON.stringify(t.p.rooms.map((x) => x.name))), t.why);
await shot("08-voice-split");
r = await voice("kitchen ki deewar terracotta kar do");
check("Voice: Hinglish", (await roomBy("Kitchen")).wallColor === "terracotta", r.slice(0, 80));
r = await voice("undo");
check("Voice: one undo per command", (await roomBy("Kitchen")).wallColor !== "terracotta");
r = await voice("paint the bedroom blue");
check("Voice: ambiguous room → clarify", await page.getByTestId("voice-clarify").isVisible());
await page.getByTestId("downstream-toggle").click().catch(() => {});
await shot("09-voice-clarify");
// half commands: a fragment gets options, and a short spoken answer finishes it
r = await voice("move the");
check("Voice: half command offers choices, not glued to the last question", (await page.getByTestId("voice-clarify").getByRole("button").count()) >= 2 && !/bedroom blue/.test(r), r.slice(0, 80));
r = await voice("sofa");
check("Voice: short answer completes the half command", await page.getByTestId("voice-clarify").isVisible() && /sofa/i.test(r), r.slice(0, 80));

// 4b. Furniture details card with real products
await page.keyboard.press("Escape");
await page.locator('[data-furniture="sofa"]').first().click(); await page.waitForTimeout(500);
check("Furniture card opens on click", await page.getByTestId("furniture-card").isVisible());
const nProducts = await page.getByTestId("furniture-card").getByTestId("real-product").count();
check("Furniture card: real products listed", nProducts >= 3, `${nProducts} products`);
await page.getByTestId("furniture-card").getByTestId("use-product").first().click(); await page.waitForTimeout(700);
const sofaNow = (await stored()).furniture.find((f) => f.kind === "sofa");
check("Furniture card: picking a product updates the plan", !!sofaNow?.sku?.brand, sofaNow?.sku ? `${sofaNow.sku.brand} ${sofaNow.sku.price}` : "no sku");
await shot("09b-furniture-card");
await page.keyboard.press("Escape"); await page.waitForTimeout(300);
check("Shopping list in project panel", await page.getByTestId("shopping-list").isVisible().catch(() => false));

// 4c. Options page: room → category → product → estimate, by voice and by clicking
r = await voice("show AC options for master bedroom");
check("Options: voice opens the page at room + category", await page.getByTestId("options-page").isVisible() && /Air conditioner for Master Bedroom/.test(await page.getByTestId("options-products").innerText()), r.slice(0, 80));
check("Options: URL can reopen it", /options=browse/.test(page.url()) && /cat=ac/.test(page.url()), page.url());
await page.getByTestId("option-choose").first().click(); await page.waitForTimeout(400);
await page.getByTestId("options-cat-paint").click(); await page.waitForTimeout(300);
check("Options: paint quantity from wall area", /L/.test(await page.getByTestId("options-need").innerText()), await page.getByTestId("options-need").innerText());
await page.getByTestId("option-choose").first().click(); await page.waitForTimeout(1200); // autosave is debounced 600 ms
const picks = (await stored()).picks ?? [];
check("Options: picks saved in the plan", picks.length === 2, picks.map((x) => `${x.category}:${x.productId}`).join(", "));
await shot("09c-options");
await page.getByTestId("options-tab-estimate").click(); await page.waitForTimeout(400);
const picked = await page.getByTestId("estimate-picked").innerText();
check("Options: estimate totals the picks", /₹[1-9]/.test(picked) && (await page.getByTestId("estimate-room").count()) > 5, `picked ${picked} · full ${await page.getByTestId("estimate-full").innerText()}`);
await shot("09d-estimate");
await page.getByTestId("options-close").click(); await page.waitForTimeout(300);
check("Options: closes back to the studio", !(await page.getByTestId("options-page").isVisible().catch(() => false)));

// 5. Drag a room edge keeps tiling (2D)
await page.getByTestId("view-2d").click();
t = await tiling(); check("2D: tiled before drag", t.ok, t.why);
// overlays
for (const o of ["clearance", "lux", "dims"]) await page.getByTestId(`overlay-${o}`).click().catch(() => {});
await page.waitForTimeout(400); await shot("10-2d-overlays");
for (const o of ["clearance", "lux"]) await page.getByTestId(`overlay-${o}`).click().catch(() => {});

// 6. Views
for (const [v, n] of [["iso", "11-iso"], ["3d", "12-3d"], ["walk", "13-walk"]]) {
  await page.getByTestId(`view-${v}`).click(); await page.waitForTimeout(3500);
  check(`View ${v.toUpperCase()} renders a canvas`, (await page.locator('[data-testid="plan-3d"] canvas').count()) === 1);
  if (v === "walk") { check("Walk: controls hint", await page.getByTestId("walk-help").isVisible()); await page.keyboard.down("w"); await page.waitForTimeout(700); await page.keyboard.up("w"); }
  await shot(n);
}
await page.getByTestId("view-2d").click(); await page.waitForTimeout(600);

// 7. Plan gate: a free user asking for DXF gets the upgrade dialog
await page.evaluate(() => sessionStorage.setItem("e2e:free", "1")); await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(1500);
await page.getByTestId("open-export").click(); await page.getByTestId("export-dxf").click(); await page.waitForTimeout(800);
check("Plan gate: free user → upgrade dialog for DXF", await page.getByTestId("upgrade-tiers").isVisible().catch(() => false));
await shot("14a-upgrade-gate");
await page.evaluate(() => sessionStorage.removeItem("e2e:free")); await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(1500);

// 7. Exports
await page.getByTestId("open-export").click(); await page.waitForTimeout(400); await shot("14-export-menu");
for (const k of ["export-pdf", "export-dxf", "export-boq-xlsx", "export-boq-pdf", "shop-pdf", "shop-dxf"]) {
  try { const d = await download(k); check(`Export ${k}`, d.size > 1500, `${d.name} ${(d.size / 1024).toFixed(1)} KB`); }
  catch (e) { check(`Export ${k}`, false, e.message.split("\n")[0]); }
}
await page.keyboard.press("Escape"); await page.waitForTimeout(300);

// 8. Share → comment → approve
await page.getByTestId("open-share").click();
await page.getByTestId("create-share").click();
await page.getByTestId("share-url-client").waitFor({ timeout: 20_000 });
const url = await page.getByTestId("share-url-client").inputValue();
check("Share: client link created", /\/share\//.test(url));
await shot("15-share-dialog");
const sp = await ctx.newPage();
await sp.goto(url.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "networkidle" }); await sp.waitForTimeout(1500);
check("Share view: client price visible", await sp.getByTestId("share-cost").isVisible().catch(() => false));
await sp.getByTestId("comment-author").fill("Client"); await sp.getByTestId("comment-body").fill("Can the sofa be 2 seater?");
await sp.getByTestId("comment-submit").click();
check("Share view: comment posted", await sp.getByTestId("comments").getByText("2 seater").waitFor({ timeout: 15_000 }).then(() => true, () => false));
await sp.getByTestId("approve-name").fill("Test Client"); await sp.getByTestId("approve-btn").click(); await sp.waitForTimeout(2000);
const ap = await sp.getByTestId("approval").innerText();
check("Share view: approval stamp with SHA-256", /[0-9a-f]{16}/i.test(ap) && /IST/.test(ap), ap.replace(/\s+/g, " ").slice(0, 120));
await sp.screenshot({ path: `${OUT}/16-share-approved.png`, fullPage: true }); await sp.close();
await page.keyboard.press("Escape");

// 9. The user's DWG → walls → rooms
if (DWG) {
  await page.getByTestId("open-import").click(); await page.getByTestId("import-cad").click();
  await page.getByTestId("cad-input").setInputFiles(DWG);
  await page.waitForTimeout(9000);
  await shot("17-dwg-imported");
  const cad = await stored();
  check("DWG: read at true scale", !!cad?.cad && cad.cad.segs.length > 100, `${cad?.cad?.segs.length / 5} segments`);
  if (await page.getByTestId("cad-to-rooms").isVisible().catch(() => false)) {
    await page.getByTestId("cad-to-rooms").click(); await page.waitForTimeout(2500);
    const after = await stored();
    check("DWG: walls turned into rooms", after.rooms.length >= 10, `${after.rooms.length} rooms, ${Math.round(after.rooms.reduce((a, r) => a + r.w * r.h, 0) / 1e6)} m²`);
    await shot("18-dwg-rooms");
    await page.getByTestId("view-3d").click(); await page.waitForTimeout(3500); await shot("19-dwg-3d");
  } else check("DWG: walls → rooms button", false);
}

// 10. Other pages
for (const [path, n, id] of [["/materials", "20-materials", "material-grid"], ["/pricing", "21-pricing", null], ["/ar", "22-ar", "ar-status"], ["/projects", "23-projects", null], ["/admin", "24-admin-gate", "admin-gate"], ["/auth/callback?error_description=Link+expired", "25-auth-error", "auth-callback"]]) {
  await page.goto(BASE + path, { waitUntil: "networkidle" }); await page.waitForTimeout(2500);
  check(`Page ${path} loads`, id ? await page.getByTestId(id).isVisible().catch(() => false) : (await page.title()).length > 0);
  await shot(n);
}
check("No page errors", errors.length === 0, errors.slice(0, 4).join(" | "));
await browser.close();
done(fails ? 1 : 0);
