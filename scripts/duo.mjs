import assert from "node:assert/strict";
import { webkit } from "playwright-core";
import { duelWindow } from "../src/race.js";
import { raceTurningPoint } from "../src/wire-recap.js";

// Small and large viewport heights from WebKit's Safari 27.1 iPhone Duo table.
// https://webkit.org/blog/18486/webkit-features-for-safari-27-1/
const sizes = [
  [382, 580], [669, 867], [951, 585], [385, 571], [594, 368],
  [669, 902], [951, 620], [385, 609], [382, 618], [594, 406],
];
const base = process.env.TURFLINE_URL || "http://127.0.0.1:4174/";
const browser = await webkit.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 382, height: 580 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text().slice(0, 240)); });
  const at = Date.now();
  await context.clock.setFixedTime(at);
  const el = selector => page.locator(selector);
  const tap = selector => el(selector).tap();
  const tab = name => tap('#race-tabs [data-pane="' + name + '"]');
  const saved = async () => {
    const { origins } = await context.storageState({ indexedDB: true });
    const db = origins.find(o => o.origin === new URL(base).origin).indexedDB.find(d => d.name === "turfline-arcade");
    return db.stores.find(s => s.name === "save").records.find(r => r.key === "player").value;
  };
  async function checkViews(step, pane, split = false) {
    for (const [index, [width, height]] of sizes.entries()) {
      await page.setViewportSize({ width, height });
      const inner = width === 669 || width === 951;
      const axis = split && inner ? (width === 669 ? "rows" : "columns") : "";
      await page.waitForFunction(({ width, height, inner, axis }) => {
        const app = document.querySelector("#race-app");
        return innerWidth === width && innerHeight === height &&
          document.querySelector("#split-screen").hidden === !inner && (app.dataset.split || "") === axis;
      }, { width, height, inner, axis }, { timeout: 5000 });
      const issues = await page.evaluate(({ pane, axis }) => {
        const issues = [];
        const get = s => document.querySelector(s);
        const root = pane ? "#race-app" : "#lobby";
        for (const node of document.querySelectorAll("html, " + root + ", .race-header, .pane:not([hidden]), .race-actions, #replay-home, #race-tabs, .race-table-wrap"))
          if (node.clientWidth && node.scrollWidth > node.clientWidth + 1) issues.push(node.id || node.className || node.tagName);
        if (!pane) return issues;
        if (document.body.dataset.pane !== pane) issues.push("changed pane");
        if (document.body.dataset.phase === "replay") {
          for (const id of ["ticket-audit", "winning-move", "result-context"])
            if (get("#" + id)?.getClientRects().length) issues.push("live result in replay " + id);
        }
        if (pane === "slip" && axis === "rows") {
          const amount = get("#stake").getBoundingClientRect();
          const box = get("#pane-slip").getBoundingClientRect();
          if (amount.top < box.top || amount.bottom > box.bottom) issues.push("stake out of view");
        }
        const stage = get("#stage").getBoundingClientRect();
        const controls = get(".control-room").getBoundingClientRect();
        const name = get("#hero-name");
        if (stage.height && name.clientHeight > 1.6 * parseFloat(getComputedStyle(name).fontSize))
          issues.push("wrapped horse name");
        const runner = get(".runner-graphic");
        if (runner.scrollWidth > runner.clientWidth + 1) issues.push("runner caption clipped");
        if (axis === "columns" && (stage.right > innerWidth/2 || controls.left < innerWidth/2)) issues.push("book seam");
        if (axis === "rows" && (stage.bottom > innerHeight/2 || controls.top < innerHeight/2)) issues.push("tabletop seam");
        if ((pane === "track" || axis) && (stage.width < 200 || stage.height < 92)) issues.push("stage clipped");
        for (const node of document.querySelectorAll("#race-tabs button, .race-actions button, #to-lobby, #split-screen")) {
          const rect = node.getBoundingClientRect();
          if (!rect.width) continue;
          if (node.closest(".race-actions") && document.body.dataset.phase === "settled") {
            const min = parseInt(getComputedStyle(document.body).getPropertyValue("--touch"));
            if (rect.height < min || node.scrollWidth > node.clientWidth + 1) issues.push("clipped " + node.id);
          }
          const hit = document.elementFromPoint(rect.left + rect.width/2, rect.top + rect.height/2);
          if (!hit || !node.contains(hit)) issues.push(node.id || node.dataset.pane);
        }
        return issues;
      }, { pane, axis });
      assert.deepEqual(issues, [], step + " " + width + " × " + height + " " + issues.join(", "));
      if (process.env.TURFLINE_SHOTS && index < 5) {
        await page.waitForTimeout(350);
        await page.screenshot({ path: process.env.TURFLINE_SHOTS + "/" + step + "-" + width + ".png" });
      }
    }
    console.log(step, "verified at", sizes.length, "viewport sizes");
  }
  await page.goto(base);
  await el("#entry-info").filter({ hasText: "R01" }).waitFor();
  await checkViews("home");
  await tap("#enter-race");
  await el('#stage[data-render="3d"]').waitFor({ timeout: 60000 });
  const canvas = await el("#race-canvas").elementHandle();
  await checkViews("paddock", "track");
  await page.setViewportSize({ width: 669, height: 867 });
  await tap("#split-screen");
  await tab("field");
  await checkViews("field", "field", true);
  await tap('[data-price="place"][data-runner="4"]');
  await tap('[data-stake="100"]');
  await checkViews("bet", "slip", true);
  assert.equal(await el("#pick").inputValue(), "4");
  assert.equal(await el("#stake").inputValue(), "100");
  await tap("#confirm");
  await el("#ticket-count").filter({ hasText: "1 張" }).waitFor();
  await tap("#ticket-start");
  await el("body[data-phase=running]").waitFor();
  const running = await saved();
  assert.equal(running.balance, 900);
  assert.equal(running.race.tickets.length, 1);
  await context.clock.setFixedTime(at + 15000);
  await checkViews("live", "track", true);
  assert.equal(await el("#hero-bib").textContent(), "05");
  const { opens } = duelWindow(running.race);
  await context.clock.setFixedTime(Math.ceil(running.race.anchor + (opens + 1) * 1000));
  await el("#duel-options button:enabled").first().waitFor();
  await checkViews("duel", "track", true);
  assert.deepEqual(await saved(), running);
  assert(await canvas.evaluate(c => c.isConnected && c === document.querySelector("#race-canvas")));
  await context.clock.setFixedTime(at + 110000);
  await el("body[data-phase=settled] #next").waitFor();
  const settled = await saved();
  const move = raceTurningPoint(settled.race)?.move;
  assert.equal(await el("#result-context").getAttribute("aria-label"), "賽日積分及排名");
  assert.equal(await el("#winning-move").isVisible(), !!move);
  await checkViews("result", "track", true);
  if (move) {
    const label = await el("#winning-move").getAttribute("aria-label");
    const number = runner => String(runner + 1).padStart(2, "0");
    assert.ok(label.includes(number(move.runner) + " 號") && label.includes("超越 " + number(move.rival) + " 號"));
    await tap("#winning-move");
    await el("body[data-phase=replay]").waitFor();
    assert.equal(await el("#replay-scope").inputValue(), "battle");
    await tap("#freeze-battle");
    assert.ok(Math.abs(+await el("#replay-scrub").inputValue() - move.event) < .011);
    await tap("#replay-exit");
    assert.deepEqual(await saved(), settled);
  }
  await tap("#review-battle");
  await tap("#freeze-battle");
  await el("#replay-play").filter({ hasText: /播放|再播/ }).waitFor();
  const replay = await el("#replay-time").textContent();
  await checkViews("replay", "track", true);
  assert.equal(await el("#replay-time").textContent(), replay);
  await tap("#replay-exit");
  assert.deepEqual(await saved(), settled);
  await tap("#next");
  await el("#meet-number").filter({ hasText: "R02" }).waitFor();
  assert.equal(await el("#winning-move").isVisible(), false);
  await page.setViewportSize({ width: 951, height: 585 });
  await page.reload();
  await el('#race-app[data-split="columns"] #stage[data-render="3d"]').waitFor({ timeout: 60000 });
  await tap("#split-screen");
  assert.equal(await el("#race-app").getAttribute("data-split"), null);
  assert.deepEqual(errors, []);
  console.log("PASS: 10 WebKit viewport sizes, one running canvas, ticket and replay invariants, persistent split layout.");
} finally {
  await browser.close();
}
