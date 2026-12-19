import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, webkit } from "playwright-core";
import { analystPick } from "../src/analyst.js";
import { pointsByRank } from "../src/meet.js";

const env = process.env;
const base = env.TURFLINE_URL || "http://127.0.0.1:4174/";
const directory = env.TURFLINE_SHOTS;
const useWebKit = env.TURFLINE_ENGINE === "webkit";
const browser = useWebKit ? await webkit.launch() : await chromium.launch({
  channel: process.platform === "darwin" ? "chrome" : undefined,
  args: ["--enable-unsafe-swiftshader"],
});
const viewport = useWebKit ? { width: 382, height: 580 } : { width: 952, height: 586 };
const context = await browser.newContext({
  viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
  ...(env.TURFLINE_VIDEO ? { recordVideo: { dir: env.TURFLINE_VIDEO, size: viewport } } : {}),
});
const report = { engine: browser.version(), viewport, rounds: [], errors: [] };
const page = await context.newPage();
const el = selector => page.locator(selector);
const tap = selector => el(selector).tap();
const clock = time => context.clock.setFixedTime(Math.ceil(time));
function monitor(p) {
  p.on("pageerror", error => report.errors.push(error.message));
  p.on("console", message => { if (message.type() === "error") report.errors.push(message.text().slice(0,220)); });
  p.setDefaultTimeout(12000);
}
monitor(page);
async function read() {
  const { origins } = await context.storageState({ indexedDB: true });
  const db = origins.find(o => o.origin === new URL(base).origin).indexedDB.find(d => d.name === "turfline-arcade");
  return db.stores.find(s => s.name === "save").records.find(r => r.key === "player").value;
}
async function snap(name) {
  if (!directory) return;
  await page.waitForTimeout(440);
  await page.screenshot({ path: directory + "/" + name + ".jpg", type: "jpeg", quality: 95, scale: "css" });
}
const focus = i => tap("#parade-field button:nth-child(" + (i + 1) + ")");
async function selected(p, runner) {
  await p.waitForFunction(i => {
    const buttons = [...document.querySelectorAll("#parade-field button")];
    return buttons.length === 6 && buttons.findIndex(b => b.classList.contains("is-entered")) === i;
  }, runner);
}
async function checkScore(id, mine, theirs) {
  const totals = (await el(id + " .analyst-score b").allTextContents()).map(Number);
  assert.deepEqual(totals, [mine, theirs]);
}
try {
  if (directory) await mkdir(directory, { recursive: true });
  await clock(Date.now());
  await page.goto(base + "#race");
  await el('#stage[data-render="3d"]').waitFor({ timeout: 60000 });
  let mine = 0, theirs = 0;
  const spent = new Set();
  for (let i = 0; i < 6; i++) {
    await el('#analyst-choose:enabled').waitFor();
    const first = await read();
    assert.equal(first.race.number, i+1);
    assert.equal(first.race.phase, "open");
    assert.equal(first.balance, 1000);
    await checkScore("#analyst-board", mine, theirs);
    const other = analystPick(first).runner;
    assert.equal(Number(await el("#analyst-rival b").textContent()), other + 1);
    assert(!spent.has(other));
    spent.add(other);
    if (!i) {
      await snap("R1-card");
      await focus(2);
      await tap("#analyst-choose");
      await selected(page, 2);
      const second = await context.newPage();
      monitor(second);
      await second.goto(base + "#race");
      await selected(second, 2);
      await focus(1);
      await tap("#analyst-choose");
      await selected(second, 1);
      await tap("#analyst-choose");
      await selected(second, -1);
      await second.close();
      await page.bringToFront();
      assert.equal((await read()).meetPicks[1], undefined);
    } else {
      await focus(i - 1);
      assert.equal(await el("#analyst-choose").textContent(), "睇心水卡");
    }
    if (i === 5 && env.TURFLINE_SKIP_CLOSER === "1") {
      await tap("#start");
      await el('body[data-phase="running"]').waitFor();
      const running = await read();
      assert.equal(running.race.versus, undefined);
      await clock(running.race.anchor + 100000);
      await el('body[data-phase="settled"]').waitFor();
      assert(await el("#analyst-result").isVisible(), "a skipped finale should still show the day total");
      await checkScore("#analyst-result", mine, theirs);
      assert.match(await el("#analyst-result").textContent(), /參加 5 場/);
      await snap("R6-skip");
      await tap("#next");
      await el('body[data-phase="open"] #analyst-board').waitFor();
      report.finale = "skipped";
      break;
    }
    await focus(i);
    await tap("#analyst-choose");
    await selected(page, i);
    await focus((i+1)%6);
    assert.equal((await read()).meetPicks[i+1], i);
    assert.equal(Number(await el("#analyst-rival b").textContent()), other + 1);
    if (!i) {
      await snap("R1-changed-focus");
      await tap("#analyst-board");
      await checkScore("#analyst-day", 0, 0);
      await el("#player-card[open]").waitFor();
      await snap("R1-planning");
      await tap("#close");
    }
    await tap("#start");
    await el('body[data-phase="running"] #analyst-live').waitFor();
    const running = await read();
    assert.deepEqual(running.race.versus, { player: i, opponent: other });
    assert(await el("#analyst-choose").isHidden());
    await clock(running.race.anchor + 24000);
    await tap("#analyst-live");
    if (other !== i) {
      await el("#analyst-live").filter({ hasText: "解除鎖定" }).waitFor();
      if (!i) await snap("R1-head-to-head");
      await tap("#analyst-live");
      await el("#analyst-live").filter({ hasText: "跟拍兩駒" }).waitFor();
    } else assert.match(await el("#analyst-live").textContent(), /同選打和/);
    await clock(running.race.anchor + 100000);
    await el('body[data-phase="settled"] #analyst-result').waitFor();
    const result = await read(), order = result.race.settlement.order;
    mine += pointsByRank[order.indexOf(i)];
    theirs += pointsByRank[order.indexOf(other)];
    assert.equal(result.balance, 1000);
    await checkScore("#analyst-result", mine, theirs);
    assert.deepEqual(result.history[0].versus, running.race.versus);
    if (!i || i === 5) await snap("R" + (i+1) + "-result");
    if (!i && i !== other) {
      await tap("#analyst-review");
      await el('body[data-phase="replay"]').waitFor();
      assert.equal(await el("#replay-scope").inputValue(), "battle");
      assert.deepEqual(await Promise.all(["a","b"].map(x => el("#battle-" + x).inputValue())), [String(i),String(other)]);
      await snap("R1-review");
      await tap("#replay-exit");
      await el("#analyst-result").waitFor();
      assert.deepEqual(await read(), result);
      report.replayUnchanged = true;
    }
    if (i === 5) {
      await tap(".analyst-summary");
      await checkScore("#analyst-day", mine, theirs);
      assert.equal(await el(".analyst-legs [data-result]").count(), 6);
      await snap("R6-score");
      await tap("#close");
    }
    report.rounds.push({ number:i+1, order, ...running.race.versus, mine, theirs, balance:result.balance });
    console.log("R" + (i+1), mine, theirs);
    await tap("#next");
    await el('body[data-phase="open"] #analyst-board').waitFor();
  }
  assert.equal((await read()).race.number, 7);
  await checkScore("#analyst-board", 0, 0);
  assert.match(await el("#analyst-rival").textContent(), /近況派/);
  await snap("R7-new-meet");
  assert.deepEqual(report.errors, []);
  console.log("PASS six races, two tabs, free play, locked pair and new meeting");
} catch (error) {
  await snap("failure").catch(() => {});
  console.error(report.errors);
  throw error;
} finally {
  if (directory) await writeFile(directory + "/report.json", JSON.stringify(report, null, 2));
  await context.close();
  if (env.TURFLINE_VIDEO) await page.video().saveAs(env.TURFLINE_VIDEO + "/meeting.webm");
  await browser.close();
}
