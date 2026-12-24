import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { duelWindow, relaySplits } from "../src/race.js";

const base = process.env.TURFLINE_URL || "http://127.0.0.1:4174/";
const realtime = process.env.TURFLINE_REALTIME === "1";
const localChrome =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const executablePath =
  process.env.TURFLINE_CHROME ||
  (process.platform === "darwin" && existsSync(localChrome)
    ? localChrome
    : undefined);
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const context = await browser.newContext({
  viewport: { width: 1400, height: 900 },
});
const faults = [];
const origin = new URL(base).origin;
const now = Date.now();
function observe(page) {
  page.on("pageerror", (e) => faults.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /THREE.WebGLProgram: Shader Error|GL_INVALID_OPERATION/.test(m.text()))
      faults.push(m.text().slice(0, 300));
    if (m.text().includes("3D rendering unavailable")) console.error(m.text());
  });
  page.on("response", (r) => {
    if (new URL(r.url()).origin === origin && r.status() >= 400)
      faults.push(r.status() + " " + r.url());
  });
}
const page = await context.newPage();
observe(page);
const waitText = (p, selector, value, timeout = 15000) =>
  p.waitForFunction(
    ([id, text]) => document.querySelector(id)?.textContent === text,
    [selector, value],
    { timeout, polling: 100 },
  );
async function panel(p, name) {
  await p.locator('#race-tabs [data-pane="' + name + '"]').click();
  await p.locator("#pane-" + name).waitFor();
}
async function enter(p) {
  await p.locator("#lobby").waitFor();
  assert(await p.locator("#race-app").isHidden());
  await p.locator("#enter-race").click();
}
async function chooseChallenge(p) {
  await p.locator("#to-lobby").click();
  await p.locator('[data-route="challenges"]').click();
  await p.locator("#challenges").waitFor();
}
async function ready(p, mode = "3d") {
  await p.waitForFunction(() => document.querySelector("#stage")?.dataset.render,
    undefined, { timeout: 60000, polling: 100 });
  assert.equal(
    await p.locator("#stage").getAttribute("data-render"),
    mode,
    "Expected the selected race renderer",
  );
}
const tickets = [];
async function prepare(p, market, first, second) {
  await p.locator('[data-market="' + market + '"]').click();
  await p.locator("#pick").selectOption(String(first));
  if (second !== undefined)
    await p.locator("#second").selectOption(String(second));
  await p.locator('[data-stake="10"]').click();
  const price = Number(
    (await p.locator("#price").innerText()).replace("×", ""),
  );
  const picks = second === undefined ? [first] : [first, second];
  tickets.push({ market, picks, price });
}
async function ticket(p, market, first, second) {
  await prepare(p, market, first, second);
  await p.locator("#confirm").click();
}
async function exerciseBudget(p, startTime, playerBalance) {
  await chooseChallenge(p);
  await p.locator("#budget-link").click();
  await ready(p);
  await waitText(p, "#balance", "300");
  assert(await p.locator("#mode-result").isHidden());

  assert(await p.locator("#relay-panel").isHidden());
  await p.locator("#budget-status").filter({ hasText: "第 1／6 場 · 餘額 300 枚／目標 360 枚" }).waitFor();
  await panel(p, "slip");
  assert.equal(await p.locator("#market-tabs button:visible").count(), 4);
  await p.locator('[data-stake="10"]').click();
  await p.locator("#confirm").click();
  await waitText(p, "#balance", "290");
  await p.locator("[data-cancel]").click();
  await waitText(p, "#balance", "300");
  assert.equal(await p.locator("#refill").isHidden(), true);
  assert(await p.evaluate(() => document.documentElement.scrollWidth === innerWidth));
  for (let round = 1; round <= 6; round++) {
    const at = startTime + (round - 1) * 110000;
    await context.clock.setFixedTime(at);
    await waitText(p, "#meet-number", "R0" + round);
    if (round === 5) {
      await panel(p, "slip");
      await p.locator("#compare-horses").click();
      await waitText(p, "#dialog-title", "馬房情報");
      assert.equal(await p.locator("#form-comparison .horse-form small").filter({ hasText: /末 400 米 .* 秒/ }).count(), 2);
      await p.locator("#form-comparison select").nth(1).selectOption("4");
      await p.locator("#form-comparison .form-bet").nth(1).click();
      assert.equal(await p.locator("#pick").inputValue(), "4");
      await waitText(p, "#ticket-count", "0 張");
    }
    if (round === 1 || round === 5) await panel(p, "track");
    await p.locator("#start").click();
    await waitText(p, "#phase", "賽事進行中");
    if (round === 1) {
      await context.clock.setFixedTime(at + 15000);
      await waitText(p, "#late-pick-title", "彎位競猜");
      const options = p.locator('#late-options button[data-kind="bend"]:enabled');
      await options.first().waitFor();
      assert.equal(await options.count(), 4);
      await options.first().click();
      await p.locator("#late-status").filter({ hasText: /估中得 \d+ 分/ }).waitFor();
      await context.clock.setFixedTime(at + 53000);
      await p.locator("#late-status").filter({ hasText: /入直路第 [1-6] 位/ }).waitFor();
      assert(await p.locator("#late-options").isHidden());
    }
    await context.clock.setFixedTime(at + 100000);
    await waitText(p, "#phase", "賽事完成");
    await waitText(p, "#balance", "300");
    await waitText(p, "#mode-label", round === 6 ? "挑戰未達標" : "限額 " + round + "／6");
    if (round === 1) {
      assert(await p.locator("#result").evaluate(el => el.getBoundingClientRect().top < document.querySelector("#budget-panel").getBoundingClientRect().top));
      await p.locator("#mode-result").click();
      assert(await p.locator("#budget-panel").evaluate(el => document.activeElement === el));
      await panel(p, "track");
      assert.equal(await p.locator("#pane-track").evaluate(el => el.scrollTop), 0);
      await p.locator("#review-pick").click();
      await waitText(p, "#phase", "揀馬回看");
      assert.equal(await p.locator("#mode-result:visible, #budget-panel:visible").count(), 0);
      await p.locator("#replay-pick-note").filter({ hasText: /入直路第 [1-6] 位/ }).waitFor();
      assert(await p.locator("#replay-line").isHidden());
      await p.locator("#replay-exit").click();
    }
    if (round < 6) await p.locator("#next").click();
  }
  await p.locator("#budget-status").filter({ hasText: "挑戰未達標" }).waitFor();
  await p.locator('#budget-verdict[data-goal="miss"]').filter({ hasText: "最終餘額 300 枚" }).waitFor();
  await p.locator("#next").filter({ hasText: "再挑戰一次" }).click();
  await waitText(p, "#meet-number", "R01");
  await p.locator("#budget-status").filter({ hasText: "競猜 0 分" }).waitFor();
  assert(await p.locator("#mode-result").isHidden());
  await p.locator("#to-lobby").click();
  await enter(p);
  await ready(p);
  await waitText(p, "#meet-number", "R02");
  await waitText(p, "#balance", playerBalance);
  assert(await p.locator("#budget-panel").isHidden());
  console.log("Six-race budget restart, bend pick and separate main wallet verified.");
}
try {
  if (!realtime) await context.clock.setFixedTime(now);
  await page.goto(base);
  assert.equal(await page.locator("#stage").getAttribute("data-render"), null);
  await page.locator('#lobby [data-route="settings"]').click();
  await page.locator('#touch-size').selectOption('large');
  assert.equal(await page.locator('body').getAttribute('data-touch'), 'large');
  await page.locator('#transitions').selectOption('off');
  await page.reload();
  await page.locator('#settings').waitFor();
  assert.equal(await page.locator('#touch-size').inputValue(), 'large');
  await page.locator('#touch-size').selectOption('normal');
  await page.locator('#transitions').selectOption('auto');
  await page.locator('#settings [data-back]').click();
  await enter(page);
  await ready(page);
  console.log("Primary 3D renderer:", await page.evaluate(() => {
    const gl = document.querySelector("#race-canvas").getContext("webgl2");
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  }));
  await waitText(page, "#subject-label", "亮相圈");
  await waitText(page, "#start", "不投注開跑　▶");
  await panel(page, "camera");
  await page.locator('.race-header [data-route="settings"]').click();
  await page.locator("#mix-options #audio-controls").waitFor();
  await page.locator("#settings [data-back]").click();
  await page.locator("#pane-camera #audio-controls").waitFor();
  const light = page.locator("#race-light");
  const surface = await page.locator("#ground-label").textContent();
  for (const mode of ["dusk", "night", "auto"]) {
    await light.selectOption(mode);
    assert.equal(await page.locator("#light-picker").getAttribute("data-light"), mode === "auto" ? "day" : mode);
    assert.equal(await page.locator("#ground-label").textContent(), surface);
  }
  await panel(page, "slip");
  await page.locator("#compare-horses").click();
  assert.equal(await page.locator(".rating-bars strong").count(), 8);
  assert.equal(await page.locator(".position-chart").count(), 0);
  const pin = page.locator(".form-pin").nth(1);
  await pin.click();
  await page.locator(".form-pin[aria-pressed=true]").waitFor();
  await pin.click();
  await page.locator(".form-pin[aria-pressed=true]").waitFor({ state: "hidden" });
  await page.locator("#close").click();
  await panel(page, "track");
  const parade = page.locator("#parade-field button");
  assert.equal(await parade.count(), 6);
  await waitText(page, "#music", "音樂 關");
  await page.evaluate(() => {
    // The first connection to the output in the paddock is the score bus.
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (output, ...args) {
      if (output instanceof AudioDestinationNode) {
        AudioNode.prototype.connect = connect;
        window.scoreMeter = this.context.createAnalyser();
        connect.call(this, window.scoreMeter);
      }
      return connect.call(this, output, ...args);
    };
  });
  await parade.nth(3).click();
  await waitText(page, "#music", "音樂 開");
  await waitText(page, "#sound", "音效 開");
  await page.waitForFunction(() => {
    const data = new Float32Array(2048);
    window.scoreMeter?.getFloatTimeDomainData(data);
    return data.some(sample => Math.abs(sample) > 0.01);
  }, undefined, { polling: 100, timeout: 15000 });
  await page.locator("#sound-master").click();
  await waitText(page, "#music", "音樂 關");
  await waitText(page, "#sound", "音效 關");
  await waitText(page, "#hero-bib", "04");
  assert.equal(await parade.nth(3).getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator("#pick").inputValue(), "0", "A camera change must not change the bet");
  assert(await page.locator("#course-inset").isHidden());
  assert(await page.locator("#ticket-start").isHidden());
  assert(await page.locator("#race-report").isHidden());
  await panel(page, "slip");
  await page.locator("#carry-confirm").click();
  await waitText(page, "#ticket-count", "1 張");
  assert.match(await page.locator("#ticket-list").innerText(), /過關券/);
  await page.locator("#carry-cancel").click();
  await waitText(page, "#ticket-count", "0 張");
  await waitText(page, "#balance", "1,000");
  await panel(page, "camera");
  await page.locator('[data-cam="radar"]').click();
  assert(await page.locator("#race-map").isVisible());
  await page.selectOption(".quick-focus","2");
  await waitText(page, "#hero-bib", "03");
  await page.locator('[data-cam="track"]').click();
  await page.selectOption(".quick-focus","0");
  await waitText(page, "#balance", "1,000");
  await panel(page, "slip");
  await page.locator("#bet-choice").filter({ hasText: /獨贏.*01/ }).waitFor();
  await page.locator("#stake").fill("1010");
  assert(await page.locator("#confirm").isDisabled());
  await page.locator('[data-stake="50"]').click();
  await page.locator("#confirm").click();
  await waitText(page, "#balance", "950");
  await waitText(page, "#ticket-start", "跟拍 1 號赤焰流星並開跑　▶");
  await page.locator("[data-cancel]").click();
  await waitText(page, "#balance", "1,000");
  assert(await page.locator("#ticket-start").isHidden());
  const peer = await context.newPage();
  observe(peer);
  // Exercise the same wallet across WebGL and the supported live-radar fallback.
  const dual = process.env.TURFLINE_DUAL_3D === "1";
  let treeRequests = 0;
  let horseRequests = 0;
  if (dual) {
    await peer.route("**/horse-ayan.glb*", route => {
      horseRequests++;
      return horseRequests === 1 ? route.abort("connectionreset") : route.continue();
    });
    await peer.route("**/scenery-oak.glb*", route => {
      treeRequests++;
      return route.abort();
    });
  }
  if (!dual)
    await peer.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === "webgl2" ? null : get.call(this, type, ...args);
      };
    });
  await peer.goto(base);
  await enter(peer);
  await ready(peer, dual ? "3d" : "2d");
  await panel(peer, "camera");
  assert.equal(await peer.locator("#race-light").isVisible(), dual);
  if (dual) {
    assert.equal(horseRequests, 2, "Recover from one dropped horse model request in 3D");
    assert.equal(treeRequests, 2, "Retry the tree model once, then keep racing in 3D");
  }
  await panel(peer, "more");
  await peer.locator("#player-card-button").click();
  await peer.locator(".card-runners button").nth(4).click();
  await waitText(peer, ".card-feedback", "第 1 場心水 · 紫夜追影");
  assert.deepEqual(await peer.locator(".card-distance").allTextContents(),
    ["1,200 米", "1,000 米", "1,400 米", "1,000 米", "1,200 米", "1,400 米"]);
  await peer.locator('[data-meet-round="2"]').click();
  await peer.locator(".card-runners button").first().click();
  await waitText(peer, ".card-feedback", "已預排第 2 場 · 赤焰流星");
  await peer.locator('[data-meet-round="1"]').click();
  assert(await peer.locator(".card-runners button").first().isDisabled());
  await peer.locator("#close").click();
  await waitText(page, "#start", "跟拍心水馬開跑　▶");
  console.log("Both race tabs loaded; second renderer:", dual ? "3d" : "2d");
  await page.locator('[data-market="trifecta"]').click();
  const slots = page.locator("#podium-slots button");
  const choices = page.locator("#podium-options button");
  await slots.nth(2).click();
  const swapQuote = (await choices.first().locator("b").innerText()).split(" ").at(-1);
  await choices.first().click();
  await waitText(page, "#price", swapQuote);
  assert.match(await slots.first().innerText(), /黃金時刻/);
  assert.match(await slots.nth(2).innerText(), /赤焰流星/);
  await page.locator('[data-market="trio"]').click();
  const trioQuote = await page.locator("#price").textContent();
  await choices.first().click();
  await waitText(page, "#price", trioQuote);
  await page.locator("#confirm").click();
  await waitText(peer, "#balance", "950");
  await panel(peer, "slip");
  await peer.locator("#ticket-list").filter({ hasText: "單T" }).waitFor();
  await peer.locator("[data-cancel]").click();
  await waitText(page, "#ticket-count", "0 張");
  await waitText(page, "#balance", "1,000");
  await prepare(page, "win", 0);
  await prepare(peer, "win", 1);
  await Promise.all([page.locator("#confirm").click(), peer.locator("#confirm").click()]);
  await waitText(page, "#balance", "980");
  await waitText(peer, "#ticket-count", "2 張");
  for (let i = 2; i < 6; i++) {
    await ticket(page, "win", i);
    await waitText(page, "#ticket-count", i + 1 + " 張");
  }
  await ticket(page, "place", 1);
  await waitText(page, "#ticket-count", "7 張");
  await prepare(page, "exacta", 0, 2);
  const originalQuote = await page.locator("#price").textContent();
  const reverseQuote = (await page.locator("#swap-order").innerText()).match(/[\d.]+×$/)[0];
  await page.locator("#swap-order").click();
  assert.equal(await page.getByLabel("第一名", {exact: true}).inputValue(), "2");
  assert.equal(await page.getByLabel("第二名", {exact: true}).inputValue(), "0");
  await waitText(page, "#price", reverseQuote);
  await page.locator("#swap-order").click();
  await waitText(page, "#price", originalQuote);
  await page.locator("#confirm").click();
  await waitText(page, "#ticket-start", "跟拍二重彩兩駒並開跑　▶");
  await prepare(page, "pair", 3, 1);
  const partners = page.locator("#pair-prices button:visible");
  assert.equal(await partners.count(), 5);
  const blue = partners.filter({ hasText: "02 藍岸疾風" });
  const pairPrice = await blue.locator("b").textContent();
  await partners.filter({ hasText: "01 赤焰流星" }).click();
  assert.equal(await page.locator("#second").inputValue(), "0");
  await blue.click();
  assert.equal(await page.locator("#second").inputValue(), "1");
  await waitText(page, "#price", pairPrice);
  await page.locator("#confirm").click();
  await waitText(page, "#balance", "910");
  console.log("Nine tickets posted across both tabs.");
  await waitText(page, "#ticket-start", "跟拍連贏兩駒並開跑　▶");
  await page.locator("#ticket-start").click();
  await waitText(page, "#sound", "音效 關");
  await waitText(page, "#hero-bib", "04");
  await page.locator('#stage[data-shot="duel"] #rival-mark:not([hidden])').filter({ hasText: "02" }).waitFor();
  assert(await page.locator("#ticket-start").isHidden());
  await waitText(peer, "#phase", "賽事進行中");
  await page.locator("#to-lobby").click();
  await waitText(page, "#entry-title", "繼續觀賽");
  await enter(page);
  await page.locator("#pane-track").waitFor();
  await waitText(page, "#balance", "910");
  await waitText(page, "#subject-label", "TRACKING");
  assert(await peer.locator("#bet-form").isHidden());
  assert.equal(await peer.locator("[data-cancel]").count(), 0);
  await page.locator("#speed").click();
  await waitText(page, "#speed", "轉播 2×");
  await panel(page, "camera");
  await page.locator('[data-cam="auto"]').click();
  await panel(page, "track");
  await page.locator('#order-runners [data-runner="4"]').click();
  await page.reload();
  await ready(page);
  await waitText(page, "#hero-bib", "05");
  assert.equal(await page.locator('[data-cam="auto"]').getAttribute("aria-pressed"), "true");
  await waitText(peer, "#hero-bib", "01");
  await waitText(page, "#balance", "910");
  await waitText(page, "#ticket-count", "9 張");
  if (!realtime) {
    assert.equal(await page.locator('#report-moments [data-reached="true"]').count(), 0);
    assert.equal(await page.locator('#report-moments button:enabled').count(), 0);
    await context.clock.setFixedTime(now + 11000);
    await page.locator("#stage").scrollIntoViewIfNeeded();
    await waitText(page, "#cam-label", "導播　/　FIELD WIDE");
    await page.locator("#live-caption").filter({ hasText: "開閘" }).waitFor();
    assert(await page.locator("#parade-field").isHidden());
    assert(await page.locator("#course-inset").isVisible());
    await waitText(page, "#late-pick-title", "彎位競猜");
    assert.equal(await page.locator('#late-options button[data-kind="bend"]:enabled').count(), 4);
    await context.clock.setFixedTime(now + 18000);
    await waitText(page, "#cam-label", "導播　/　TELEPHOTO");
    await page.locator("#live-chase").filter({ hasText: /第 [1-6] 位/ }).waitFor();
    assert.equal(await page.locator('#report-moments [data-reached="true"]').count(), 1);
    assert.match(await page.locator("#report-call").innerText(), /出閘搶位/);
  }
  await panel(page, "camera");
  for (const [cam, num] of [
    ["radar", 3],
    ["pack", 5],
    ["rider", 2],
    ["aerial", 3],
    ["tele", 6],
    ["track", 2],
  ]) {
    await page.locator('[data-cam="' + cam + '"]').click();
    await page.locator(".quick-focus").selectOption(String(num - 1));
    assert.equal(await page.locator("#race-map").isVisible(), cam === "radar");
    assert.equal(
      await page.locator("#hero-bib").innerText(),
      String(num).padStart(2, "0"),
    );
    assert.equal(
      await page
        .locator('[data-cam="' + cam + '"]')
        .getAttribute("aria-pressed"),
      "true",
    );
  }
  await page.locator("#full").click();
  assert(
    await page.evaluate(
      () =>
        !!document.fullscreenElement ||
        document.querySelector("#stage").classList.contains("expanded"),
    ),
  );
  await page.locator('#stage #order-runners [data-runner="3"]').click();
  await waitText(page, "#hero-bib", "04");
  await page.locator("#cinema").click();
  assert(await page.locator("#audio-controls").isHidden());
  assert(await page.locator("#order-strip").isHidden());
  assert(await page.locator("#bug-distance").isVisible());
  await page.locator("#cinema").click();
  assert(await page.locator("#audio-controls").isVisible());
  assert(await page.locator("#order-strip").isVisible());
  await page.locator("#live-position").filter({ hasText: "km/h" }).waitFor();
  if (!realtime) {
    const follow = page.locator("#stage #follow-ticket");
    await waitText(page, "#follow-ticket", "跟拍連贏兩駒");
    await page.selectOption("#fs-horse", "2");
    await follow.click();
    await waitText(page, "#hero-bib", "04");
    await page.locator('#stage[data-shot="duel"] #rival-mark:not([hidden])').filter({ hasText: "02" }).waitFor();
    await page.locator("#live-chase").filter({ hasText: /4 號第 [1-6] 位 ／ 2 號第 [1-6] 位/ }).waitFor();
    await follow.waitFor({ state: "hidden" });
  }
  const recording = page.waitForResponse(r => new URL(r.url()).pathname.endsWith("/audio/grandstand.mp3"));
  await page.locator("#stage #sound").click();
  assert((await recording).ok());
  await waitText(page, "#sound", "音效 開");
  await waitText(page, "#music", "音樂 關");
  await page.locator("#stage #music").click();
  await waitText(page, "#music", "音樂 開");
  assert.equal(await peer.locator("#sound").getAttribute("aria-pressed"), "false");
  await waitText(peer, "#hero-bib", "01");
  await page.locator("#full").click();
  await page.locator(".live-controls #sound").click();
  await waitText(page, "#sound", "音效 關");
  await waitText(page, "#music", "音樂 開");
  await page.locator("#sound-master").click();
  await waitText(page, "#music", "音樂 關");
  assert.equal(await page.locator("#field-body tr").count(), 6);
  let lateReward = 0;
  if (!realtime) {
    await context.clock.setFixedTime(now + 22000);
    await page.locator("#late-options").waitFor({ state: "hidden" });
    await context.clock.setFixedTime(now + 28000);
    const prediction = page.locator("#late-options button").nth(3);
    // A reloaded race can reach the window before the scene has finished loading.
    let releaseHorse;
    const horseReady = new Promise(resolve => { releaseHorse = resolve; });
    await page.route("**/models/horse-ayan.glb", async route => {
      await horseReady;
      await route.continue();
    });
    try {
      await page.reload({ waitUntil: "domcontentloaded" });
      await prediction.waitFor();
      assert(await prediction.isDisabled());
    } finally {
      releaseHorse();
    }
    await ready(page);
    await prediction.waitFor();
    lateReward = Number(await prediction.getAttribute("data-reward"));
    await prediction.click();
    const locked = new RegExp("翡翠之星.*估中得 " + lateReward + " 枚");
    await page.locator("#late-status").filter({ hasText: locked }).waitFor();
    await peer.locator("#late-status").filter({ hasText: locked }).waitFor();
    assert(await peer.locator("#late-options").isHidden());
  }
  await panel(peer, "more");
  await peer.locator("#meet-button").click();
  await waitText(peer, "#meet-summary", "已跑 0／6 場");
  if (!realtime) await context.clock.setFixedTime(now + 100000);
  await waitText(page, "#phase", "賽事完成", 80000);
  await waitText(peer, "#phase", "賽事完成", 80000);
  console.log("Finish received in both tabs.");
  const order = await page
    .locator("#field-body tr")
    .evaluateAll((rows) => rows.map((tr) => Number(tr.dataset.i)));
  assert.deepEqual(await page.locator("#order-runners button").evaluateAll(
    (buttons) => buttons.map((b) => Number(b.dataset.runner))), order);
  await waitText(peer, "#meet-summary", "已跑 1／6 場");
  const cardPoints = [10, 6, 4, 3, 2, 1][order.indexOf(4)];
  await waitText(peer, "#player-card-button", "六場心水卡 · " + cardPoints + " 分");
  const meetPoints = await peer.locator("#meet-rows td strong").allTextContents();
  assert.deepEqual(meetPoints, ["10", "6", "4", "3", "2", "1"]);
  assert.equal(await peer.locator("#meet-rows .number-tile").first().innerText(),
    String(order[0] + 1).padStart(2, "0"));
  await peer.locator("#close").click();
  const total = tickets.reduce((sum, t) => {
    const won =
      t.market === "win"
        ? order[0] === t.picks[0]
        : t.market === "exacta" ? t.picks.every((runner, rank) => order[rank] === runner)
        : t.picks.every((i) => order.slice(0, 2).includes(i));
    return sum + (won ? Math.round(t.price * 10) : 0);
  }, 0);
  const expected = (910 + total + (order[0] === 3 ? lateReward : 0)).toLocaleString("zh-HK");
  await waitText(page, "#balance", expected);
  await waitText(peer, "#balance", expected);
  await page.reload();
  await ready(page);
  await waitText(page, "#balance", expected);
  await waitText(page, "#hero-bib", "04");
  const pairReceipt = page.locator("#ticket-list .ticket").filter({ hasText: "連贏" });
  await page.locator("#compare-result").click();
  await waitText(page, "#dialog-title", "賽後拆局");
  assert.equal(await page.locator(".position-chart circle").count(), 8);
  assert.equal(await page.locator(".chart-replay button").count(), 4);
  const compared = await page.locator(".horse-compare select").evaluateAll(items => items.map(el => Number(el.value)));
  const finishes = await page.locator(".position-chart g text:last-child").allTextContents();
  assert.deepEqual(finishes, compared.map(i => String(order.indexOf(i) + 1)));
  await page.locator("#close").click();
  await panel(page, "slip");
  await pairReceipt.locator(".ticket-finish").filter({ hasText: "4 號第 " + (order.indexOf(3) + 1) +
    " 名 · 2 號第 " + (order.indexOf(1) + 1) + " 名" }).waitFor();
  await pairReceipt.getByRole("button").click();
  await waitText(page, "#phase", "終點重播");
  await page.locator('#stage[data-shot="duel"] #rival-mark:not([hidden])').filter({ hasText: "02" }).waitFor();
  await page.locator("#replay-exit").click();
  await page.selectOption("#battle-a", String(order[0]));
  await page.selectOption("#battle-b", String(order[1]));
  await page.locator("#review-battle").click();
  await waitText(page, "#phase", "交鋒重溫");
  await page.locator("#freeze-battle").click();
  await page.locator('#stage[data-shot="duel"] #rival-nose').waitFor();
  await waitText(page, "#rival-mark", String(order[1] + 1).padStart(2, "0"));
  await page.locator("#battle-post").click();
  await waitText(page, "#replay-play", "再播");
  await waitText(page, "#replay-time", await page.locator('[data-gap="' + order[0] + '"]').innerText());
  await page.locator("#replay-exit").click();
  await page.locator("#rival-nose").waitFor({ state: "hidden" });
  await waitText(page, "#balance", expected);
  await waitText(peer, "#live-status", "RESULT");
  const moments = page.locator("#report-moments button");
  assert.equal(await page.locator("#report-moments button:enabled").count(), 4);
  const stretchLeader = await moments.nth(1).locator(".moment-leader").innerText();
  await moments.nth(1).click();
  await waitText(page, "#phase", "分段精華");
  await waitText(page, "#hero-name", stretchLeader);
  assert.equal(await page.locator("#stage").getAttribute("data-shot"), "aerial");
  const scrub = page.locator("#replay-scrub");
  assert.equal(Number(await scrub.getAttribute("max")) - Number(await scrub.getAttribute("min")), 5);
  await page.locator("#moment-picker").selectOption("3");
  await waitText(page, "#hero-bib", String(order[0] + 1).padStart(2, "0"));
  await waitText(page, "#cam-label", "CAM 01　/　TRACKSIDE");
  await waitText(peer, "#live-status", "RESULT");
  await page.locator("#replay-exit").click();
  await waitText(page, "#hero-bib", "04");
  await waitText(page, "#balance", expected);
  await page.locator("#watch-replay").click();
  await waitText(page, "#live-status", "REPLAY");
  assert(await page.locator("#live-story").isHidden());
  await waitText(peer, "#live-status", "RESULT");
  await page.locator("#replay-rate").selectOption("0.25");
  await page.locator("#replay-line").click();
  await waitText(page, "#replay-play", "播放");
  await waitText(page, "#hero-bib", String(order[0] + 1).padStart(2, "0"));
  await waitText(page, "#cam-label", "CAM 04　/　FINISH LINE");
  assert.equal(await page.locator("#replay-time").innerText(),
    await page.locator('[data-gap="' + order[0] + '"]').innerText());
  await page.selectOption("#crossing-rank",String(order[1]));
  await waitText(page, "#bug-distance", "第 2 名過線");
  await waitText(page, "#hero-bib", String(order[1]+1).padStart(2,"0"));
  assert.equal(await page.locator("#replay-time").innerText(),await page.locator('[data-gap="'+order[1]+'"]').innerText());
  await page.locator("#finish-nose").waitFor({state:"visible"});
  await waitText(peer, "#balance", expected);
  await page.locator("#replay-scrub").focus();
  await page.keyboard.press("Home");
  await page.locator("#replay-play").click();
  await waitText(page, "#replay-play", "暫停");
  await page.locator("#full").click();
  assert(await page.locator("#stage #replay-exit").isVisible());
  await page.locator("#replay-scope").selectOption("opening");
  await waitText(page, "#phase", "開閘慢鏡");
  assert(await page.locator("#replay-scope").evaluate(select => {
    const { left, right, top, bottom, height } = select.getBoundingClientRect();
    const time = document.getElementById("replay-time").getBoundingClientRect();
    const points = [[left + 6, top + 6], [right - 6, top + 6], [left + 6, bottom - 6],
      [right - 6, bottom - 6], [time.x + time.width / 2, time.y + time.height / 2]];
    return height >= 44 && points.every(([x, y]) => document.elementFromPoint(x, y) === select);
  }));
  const scopePicker = page.locator("#replay-scope");
  await scopePicker.press("PageDown");
  await waitText(page, "#phase", "全場重播");
  await scopePicker.press("PageUp");
  await waitText(page, "#phase", "開閘慢鏡");
  await page.locator("#replay-gate").click();
  assert.equal(Number(await page.locator("#replay-scrub").inputValue()), 0.28);
  assert(await page.locator("#replay-line").isHidden());
  await page.locator("#replay-gate").click();
  assert.equal(Number(await page.locator("#replay-scrub").inputValue()), -0.5);
  await page.locator("#replay-scope").selectOption("stride");
  assert(await page.locator("#replay-gate").isHidden());
  await waitText(page, "#phase", "步姿慢鏡");
  await page.locator("#next-hoof").click();
  await page.selectOption("#replay-change","0");
  await waitText(page, "#subject-label", "右前蹄着地 · 換右腳");
  await page.selectOption("#replay-change","1");
  await waitText(page, "#subject-label", "左前蹄着地 · 換左腳");
  const footTime = await page.locator("#replay-time").innerText();
  await page.locator("#previous-hoof").click();
  assert.notEqual(await page.locator("#replay-time").innerText(), footTime);
  await page.locator("#next-hoof").click();
  await waitText(page, "#replay-time", footTime);
  await page.locator("#hoof-mark").waitFor({ state: "visible" });
  await page.locator("#replay-scope").selectOption("full");
  await waitText(page, "#phase", "全場重播");
  const fieldDeck = page.locator("#replay-deck.field-playback");
  assert(await fieldDeck.isVisible());
  assert(await page.locator("#replay-line").isVisible());
  await page.locator("#replay-line").click();
  await page.locator("#crossing-rank").waitFor({ state: "visible" });
  assert(await fieldDeck.isHidden());
  assert.equal(await page.locator("#replay-scrub").getAttribute("min"), "-3");
  await page.locator("#replay-scrub").focus();
  await page.keyboard.press("Home");
  await waitText(page, "#replay-time", "−0:03.00");
  assert(await fieldDeck.isVisible());
  assert(await page.locator("#replay-line").isVisible());
  await waitText(page, "#countdown", "3");
  await page.locator("#replay-scope").selectOption("pullup");
  await waitText(page, "#phase", "過線收步");
  await page.locator("#replay-scrub").focus();
  await page.keyboard.press("End");
  await waitText(page, "#replay-play", "再播");
  await page.selectOption("#fs-camera", "chase", { force:true });
  await page.locator('#stage[data-shot="chase"]').waitFor();
  const newFocus = (Number(await page.inputValue("#fs-horse")) + 1) % 6;
  await page.selectOption("#fs-horse", String(newFocus), { force:true });
  await waitText(page, "#hero-bib", String(newFocus + 1).padStart(2,"0"));
  assert.equal(await page.locator("#stage").getAttribute("data-shot"),"chase");
  assert.match(await page.locator("#cam-label").textContent(),/PURSUIT/);
  await waitText(peer, "#live-status", "RESULT");
  await page.locator("#replay-exit").click();
  await waitText(page, "#live-status", "RESULT");
  await waitText(page, "#hero-bib", "04");
  await page.locator("#full").click();
  await waitText(page, "#balance", expected);
  await panel(page, "more");
  await page.locator('[data-action="history-button"]').click();
  assert.equal(await page.locator(".history-row").count(), 1);
  await page.locator(".history-row summary").click();
  await page.locator(".history-row p").filter({ hasText: "二重彩" }).filter({ hasText: "1 赤焰流星 → 3 黃金時刻" }).waitFor();
  await page.locator("#close").click();
  await peer.locator("#report-moments button").nth(2).click();
  await waitText(peer, "#phase", "分段精華");
  await waitText(peer, "#subject-label", "最後 200 米");
  assert.equal(await peer.locator("#race-map").isVisible(), !dual);
  await peer.locator("#replay-exit").click();
  await peer.locator("#watch-replay").click();
  await peer.locator("#replay-scope").selectOption("full");
  await peer.locator("#replay-line").click();
  await waitText(peer, "#replay-play", "播放");
  await panel(page, "track");
  await page.locator("#next").click();
  await waitText(page, "#meet-number", "R02");
  await waitText(page, "#ticket-count", "0 張");
  await waitText(peer, "#meet-number", "R02");
  await waitText(peer, "#meet-round-label", "第 2／6 場");
  await waitText(peer, "#meet-distance", "1,000 米");
  await waitText(page, "#meet-day-label", "銀灣馬場 · 第 1 個賽日");
  await page.locator('#stage[data-render="3d"][data-venue="bay"]').waitFor({ timeout: 60000 });
  await peer.locator('#stage[data-venue="bay"]').waitFor({ timeout: 60000 });
  await waitText(page, "#start", "跟拍心水馬開跑　▶");
  await panel(peer, "more");
  await peer.locator("#player-card-button").click();
  assert(await peer.locator(".card-runners button").nth(4).isDisabled());
  assert.equal(await peer.locator(".card-runners button").first().getAttribute("aria-pressed"), "true");
  await peer.locator("#close").click();
  await waitText(page, "#pace-name", "快步速");
  assert(await page.locator("#late-pick").isHidden());
  assert(await page.locator("#order-strip").isHidden());
  assert(await page.locator("#race-report").isHidden());
  assert(await peer.locator("#replay-deck").isHidden());
  await panel(page, "field");
  await page.locator('[data-price="place"][data-runner="4"]').click();
  assert.equal(await page.locator("#pick").inputValue(), "4");
  assert.equal(await page.locator('[data-market="place"]').getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator("#form-guide .form-rank").innerText(), String(order.indexOf(4) + 1));
  await waitText(page, "#ticket-count", "0 張");
  await page.setViewportSize({ width: 390, height: 844 });
  await panel(page, "track");
  await page.locator("#open-slip").click();
  assert(await page.locator("#pick").evaluate(el => el === document.activeElement));
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth === innerWidth,
    ),
  );
  await page.locator('[data-market="pair"]').click();
  await page.locator("#pick").selectOption("4");
  assert.notEqual(await page.locator("#second").inputValue(), "4");
  assert.equal(await page.locator("#form-guide .form-rank").count(), 2);
  await panel(page, "more");
  await page.locator('[data-action="rules-button"]').click();
  assert(await page.locator("#dialog").isVisible());
  const soundHelp = await page.locator("#dialog-body li").filter({ hasText: "直播聲音" }).innerText();
  assert(soundHelp.includes("粵語現場短評") && soundHelp.includes("裝置朗讀字幕"));
  assert(await page.locator('#dialog a[href="https://freesound.org/people/Canukfa/sounds/143306/"]').isVisible());
  await page.locator("#close").click();
  await panel(page, "track");
  await page.locator("#full").click();
  await page.locator("#stage #start").click();
  await waitText(page, "#phase", "賽事進行中");
  await page.locator("#stage #speed").click();
  await waitText(page, "#speed", "轉播 2×");
  await waitText(peer, "#balance", expected);
  await waitText(peer, "#ticket-count", "0 張");
  await page.locator("#full").click();
  assert(await page.locator(".broadcast-strip #speed").isVisible());
  await peer.close();
  if (!realtime) {
    const challengeStart = now + 100000;
    await chooseChallenge(page);
    await page.locator("#challenge-link").click();
    await ready(page);
    assert(await page.locator("#bet-form").isHidden());
    await panel(page, "track");
    await page.locator("#start").click();
    await waitText(page, "#phase", "賽事進行中");
    await page.locator("#bug-distance").filter({ hasText: /彎位/ }).waitFor();
    await page.locator("#full").click();
    await context.clock.setFixedTime(challengeStart + 7000);
    const choice = page.locator("#stage #late-options button").first();
    await choice.waitFor();
    assert.match(await page.locator("#late-clock").innerText(), /餘 \d+ 秒/);
    await page.locator("#late-collapse").click();
    assert(await page.locator("#late-options").isHidden());
    assert(await page.locator("#late-clock").isVisible());
    await page.locator("#late-collapse").click();
    await choice.waitFor();
    assert.equal(await page.locator("#late-options .pick-trend[data-trend]").count(), 6);
    await page.locator("#order-runners button").first().click();
    await page.waitForFunction(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const marker = box("#tracking-mark");
      return marker.height > 0 && marker.top >= box("#late-pick").bottom &&
        marker.bottom <= box("#stage .lower-third").top;
    });
    for (const [width, height] of [[568, 320], [667, 375], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => {
        const panel = document.querySelector("#late-pick").getBoundingClientRect();
        const marker = document.querySelector("#tracking-mark").getBoundingClientRect();
        const controls = document.querySelectorAll(
          "#speed, #fs-horse, #fs-camera, #full, #late-collapse, #order-runners button, #late-options button",
        );
        return marker.width > 0 && marker.left >= 0 && marker.right < panel.left &&
          [...controls].every(el => {
            const { x, y, width, height } = el.getBoundingClientRect();
            return width && height && el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
          });
      });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await choice.filter({ hasText: /\+\d+ 分/ }).click();
    await page.locator("#late-status").filter({ hasText: /估中得 \d+ 分/ }).waitFor();
    await page.locator('#stage[data-shot="duel"] #rival-mark').waitFor();
    await page.locator("#full").click();
    await context.clock.setFixedTime(challengeStart + 90000);
    await page.locator("#challenge-score").filter({ hasText: /挑戰得分 (0|20|40|80) 分/ }).waitFor();
    await page.reload();
    await ready(page);
    assert(await page.locator("#start").isHidden());
    assert(await page.locator("#challenge-score").isVisible());
    assert(await page.locator("#challenge-score").evaluate(el => el.getBoundingClientRect().top < document.querySelector("#challenge-card").getBoundingClientRect().top));
    assert(await page.locator("#next").isHidden());
    await page.locator("#review-pick").click();
    await waitText(page, "#phase", "揀馬回看");
    assert.equal(await page.locator("#challenge-score:visible, #challenge-card:visible").count(), 0);
    await waitText(page, "#hero-bib", "01");
    await waitText(page, "#replay-play", "播放");
    await page.waitForFunction(() => {
      const rival = document.querySelector('#stage[data-shot="duel"] #rival-mark:not([hidden])');
      const order = [...document.querySelectorAll("#order-runners button b")].map(b => b.textContent);
      const rank = order.indexOf("01");
      return rival && rival.textContent === order[rank === 0 ? 1 : rank - 1];
    });
    assert.match(await page.locator("#replay-pick-note").innerText(), /揀馬時第 [1-6] 位.*近 3 秒.*最終第 [1-6] 名/);
    await page.locator("#replay-exit").click();
    await page.locator("#to-lobby").click();
    await enter(page);
    await ready(page);
    await waitText(page, "#meet-number", "R02");
    await waitText(page, "#ticket-count", "0 張");
    assert(await page.locator("#challenge-card").isHidden());
    await exerciseBudget(page, challengeStart + 90000, expected);
    await page.locator("#to-lobby").click();
    await page.locator("#season-link").click();
    await ready(page);
    await waitText(page, "#balance", "1,000");
    await page.locator("#season-panel").click();
    await page.locator('[data-lead="1"]').click();
    await page.locator('[data-double="2"]').click();
    await page.locator('[data-double="2"][aria-pressed="true"]').waitFor();
    await page.locator('[data-tab="1"]').click();
    assert.equal(await page.locator(".season-table tbody tr").count(), 24);
    await page.locator('[data-tab="0"]').click();
    await page.locator("[data-season-back]").click();
    await waitText(page, "#hero-name", "海風奏鳴");
    assert.equal(await page.locator("#pick").inputValue(), "0");
    await waitText(page, "#ticket-count", "0 張");
    await page.locator("#relay-join").click();
    const relayLegs = page.locator("#relay-legs button");
    const relayChoices = page.locator("#relay-options button");
    await relayLegs.first().click();
    await relayChoices.nth(1).click();
    await relayLegs.first().filter({ hasText: "海風奏鳴" }).waitFor();
    await panel(page, "slip");
    await page.locator('[data-market="trifecta"]').click();
    await page.locator("#podium-slots button").nth(1).filter({ hasText: "海風奏鳴" }).waitFor();
    assert.equal(await page.locator("#podium-slots .silk:visible").count(), 3);
    await page.locator("#confirm").click();
    await waitText(page, "#balance", "950");
    await panel(page, "track");
    await page.locator("#start").click();
    await waitText(page, "#phase", "賽事進行中");
    await waitText(page, "#podium-verdict", "等待開閘");
    const { origins } = await context.storageState({ indexedDB: true });
    const db = origins.find(item => item.origin === origin).indexedDB.find(item => item.name === "turfline-arcade");
    const race = db.stores.find(store => store.name === "save").records.find(row => row.key === "season").value.race;
    const { opens, pair } = duelWindow(race);
    const splits = relaySplits(race);
    await context.clock.setFixedTime(race.anchor + 12000);
    await page.locator("#relay-status").filter({ hasText: "換中棒" }).waitFor();
    assert(await relayChoices.nth(1).isDisabled());
    await relayChoices.nth(3).click();
    await relayLegs.nth(1).filter({ hasText: "青峰快馬" }).waitFor();
    await page.locator("#relay-follow").click();
    await waitText(page, "#hero-bib", "02");
    await context.clock.setFixedTime(Math.ceil(race.anchor + (splits[0].official + 1) * 1000));
    await waitText(page, "#hero-bib", "04");
    assert(await relayChoices.nth(3).isDisabled());
    await relayChoices.nth(2).click();
    await relayLegs.nth(2).filter({ hasText: "琥珀之光" }).waitFor();
    await context.clock.setFixedTime(Math.ceil(race.anchor + (splits[1].official + 1) * 1000));
    await waitText(page, "#hero-bib", "03");
    assert(await page.locator("#relay-options").isHidden());
    await context.clock.setFixedTime(Math.ceil(race.anchor + (opens + 1) * 1000));
    await waitText(page, "#podium-market", "三重彩 · 直播");
    await page.locator("#podium-runners button").nth(2).click();
    await waitText(page, "#hero-bib", "03");
    const lock = page.locator("#lock-battle");
    await lock.waitFor();
    const opponent = await page.locator("#battle-rival").textContent();
    await lock.click();
    await waitText(page, "#lock-battle", "解除鎖定");
    await waitText(page, "#rival-mark", opponent);
    await lock.click();
    await waitText(page, "#lock-battle", "鎖定兩駒");
    await lock.click();
    await waitText(page, "#lock-battle", "解除鎖定");
    const duel = page.locator("#duel-options button:enabled");
    await duel.first().waitFor();
    assert.deepEqual(await duel.evaluateAll(items => items.map(b => Number(b.dataset.runner))), pair);
    await duel.first().click();
    await waitText(page, "#duel-clock", "已鎖定");
    await waitText(page, "#hero-bib", String(pair[0] + 1).padStart(2, "0"));
    await lock.waitFor({ state: "hidden" });
    await waitText(page, "#rival-mark", String(pair[1] + 1).padStart(2, "0"));
    await context.clock.setFixedTime(race.anchor + 100000);
    await waitText(page, "#phase", "賽事完成");
    await waitText(page, "#podium-market", "三重彩 · 賽果");
    const top = race.plan.map((_, i) => i).sort((a, b) => race.plan[a].finish - race.plan[b].finish).slice(0, 3);
    const hits = top.filter((runner, i) => runner === i).length;
    assert.equal(await page.locator('#podium-runners [data-hit="true"]').count(), hits);
    const paid = hits === 3 ? 5 * Math.round(10 * race.tickets[0].price) : 0;
    await waitText(page, "#balance", (950 + paid).toLocaleString("zh-HK"));
    const won = race.plan[pair[0]].finish < race.plan[pair[1]].finish;
    await page.locator("#duel-outcome").filter({ hasText: won ? "估中 +10" : "未中" }).waitFor();
    await page.locator("#review-duel").click();
    await waitText(page, "#phase", "單挑重播");
    await waitText(page, "#podium-market", "三重彩 · 重播走位");
    assert(Math.abs(Number(await page.locator("#replay-scrub").getAttribute("min")) - opens) < 0.0001);
    await page.locator("#replay-exit").click();
    await relayLegs.nth(1).click();
    await waitText(page, "#phase", "接力重播");
    await waitText(page, "#hero-bib", "04");
    assert(Math.abs(Number(await page.locator("#replay-scrub").getAttribute("min")) - splits[1].starts[3]) < 0.0001);
    await page.locator("#replay-exit").click();
    await waitText(page, "#balance", (950 + paid).toLocaleString("zh-HK"));
    console.log("Season relay handovers, auto-follow, trifecta, finish duel and replays verified.");
  }
  await page.locator("#to-lobby").click();
  await page.locator('#lobby a[href*="studio.html"]').click();
  await page.waitForSelector("#stage[data-ready=true]", {
    state: "attached",
    timeout: 60000,
  });
  for (const name of ["asset-cards", "venues", "compare"]) {
    await page.locator(`.collection-tabs [aria-controls="${name}"]`).click();
    await page.locator(`#${name} > :first-child`).waitFor();
  }
  await page.locator('.collection-tabs [aria-controls="venues"]').click();
  await page.locator('button[data-venue="gate"]').click();
  await waitText(page, "#hero-name", "起步馬閘");
  await page.locator("#gate-toggle").click();
  await waitText(page, "#gate-toggle", "六駒入閘");
  await page.locator(".view-zoom").click();
  await waitText(page, ".view-zoom", "1.4×");
  await page.locator("#nav-library").click();
  await page.locator('.collection-tabs [aria-controls="asset-cards"]').click();
  await page.locator('a[data-venue="gate"]').click();
  await page.locator('#stage[data-view="gate"]').waitFor();
  await waitText(page, "#gate-toggle", "睇空閘");
  await waitText(page, ".view-zoom", "1×");
  await page.locator("#nav-library").click();
  await page.locator('.collection-tabs [aria-controls="compare"]').click();
  await page.locator('[data-model-key="ranch"]').click();
  await page.waitForSelector('#stage[data-model="ranch"]', { timeout: 40000 });
  assert.equal(await page.locator("#hero-bib").innerText(), "01");
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === "webgl2" ? null : get.call(this, type, ...args);
    };
  });
  await page.goto(new URL("photo.html?case=12345", base).href);
  await page.locator('#photo-stage[data-render="2d"]').waitFor();
  await page.locator("#photo-forward").click();
  await page.locator("#photo-frame-label").filter({ hasText: /第 2／/ }).waitFor();
  assert.equal(await page.locator("[data-winner]").count(), 0);
  await page.locator("#photo-answers button").first().click();
  await page.locator("#photo-verdict").filter({ hasText: /先過線，快 0\.\d{3} 秒/ }).waitFor();
  await page.locator(".back-link").click();
  await page.locator("#challenges").waitFor();
  await page.locator("#challenges [data-back]").click();
  await page.locator("#enter-race").waitFor();
  assert.deepEqual(faults, []);
  console.log(
    "PASS: 3D, concurrent bets, official settlement, independent finish replay, freeze at winning time, fullscreen playback, race-card odds, form, cross-tab next race, mobile, model studio and photo judgement.",
    JSON.stringify({
      order: order.map((i) => i + 1),
      stake: 90,
      paid: total,
      balance: expected,
      realtime,
    }),
  );
} catch (error) {
  for (const p of context.pages()) {
    const state = await p.evaluate(() => ({
      title: document.title, visibility: document.visibilityState,
      renderer: document.querySelector("#stage")?.dataset.render,
      phase: document.querySelector("#phase")?.textContent,
      tickets: document.querySelector("#ticket-count")?.textContent,
      balance: document.querySelector("#balance")?.textContent,
    })).catch(() => ({}));
    console.error("Last visible race state:", state);
  }
  const screenshot = path.join(os.tmpdir(), "turfline-smoke-failure.png");
  await page.screenshot({ path: screenshot, timeout: 5000 }).catch(() => {});
  console.error(
    "Smoke failure screenshot:",
    screenshot,
    "Browser errors:",
    faults,
  );
  throw error;
} finally {
  await browser.close();
}
