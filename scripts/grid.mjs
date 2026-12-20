import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { newGame, wager, start, settle, leaderTimeAt, LENGTH } from "../src/race.js";

const env = process.env, base = env.TURFLINE_URL || "http://127.0.0.1:4174/";
const shots = env.TURFLINE_SHOTS, apple = env.TURFLINE_ENGINE === "webkit";
const browser = apple ? await webkit.launch() : await chromium.launch({
  channel: process.platform === "darwin" ? "chrome" : undefined, args: ["--enable-unsafe-swiftshader"],
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const report = { engine: browser.version(), errors: [], steps: [] };
const page = await ctx.newPage(), second = await ctx.newPage();
const monitor = p => p.on("pageerror", err => report.errors.push(err.message));
monitor(page);
monitor(second);
const tap = (p, selector) => p.locator(selector).first().tap();
const wait = (p, selector) => p.locator(selector).first().waitFor({ timeout: 45000 });
async function save() {
  const data = await ctx.storageState({ indexedDB:true });
  const db = data.origins.flatMap(o => o.indexedDB ?? []).find(db => db.name === "turfline-arcade");
  assert.equal(db.version,12);
  return db.stores.find(s => s.name === "save").records.find(r => r.key === "player").value;
}
async function record(name) {
  const state = await save();
  report.steps.push({ name, phase:state.race.phase, number:state.race.number, grid:state.race.grid, cup:state.gridCup, balance:state.balance });
  if (shots) await page.screenshot({ path: shots + "/" + name + ".jpg", type:"jpeg", quality:94, scale:"css" });
}
let seed = 142;
const rng = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)+.5)/4294967296;
const normal = newGame(rng);
wager(normal,{ market:"place", picks:[3], stake:50, id:"grid-control" });
const mark = 1780000000000;
try {
  if (shots) await mkdir(shots,{recursive:true});
  await ctx.clock.setFixedTime(mark);
  // A real previous-version writer must receive versionchange before new races start.
  const fixture = new URL("__previous_player",base).href;
  await second.route(fixture,r => r.fulfill({contentType:"text/html",body:"<title>Previous save</title>"}));
  await second.goto(fixture);
  await second.evaluate(g => new Promise((resolve,reject) => {
    const req=indexedDB.open("turfline-arcade",11);
    req.onupgradeneeded=()=>req.result.createObjectStore("save");
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result, tx=db.transaction("save","readwrite");
      db.onversionchange=()=>{db.close();window.previousClosed=true;};
      tx.objectStore("save").put(g,"player");
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error);
    };
  }),normal);
  await page.goto(base);
  await wait(page,"#cup-entry");
  assert.equal(await second.evaluate(()=>window.previousClosed),true);
  assert.deepEqual(await save(),normal);
  await tap(page,"#cup-entry");
  await wait(page,"#cup-deploy");
  await tap(page,"#cup-book");
  await tap(page,'#cup-routes [data-path="6"]');
  await tap(page,'#cup-board [data-cell="4"]');
  await tap(page,'#cup-horses [data-grid-runner="3"]');
  await second.goto(base+"#race");
  await tap(second,"#cup-open:enabled");
  await tap(second,"#cup-horses button");
  await tap(page,"#cup-save");
  await page.locator("#dialog").waitFor({state:"hidden"});
  const entered=await save();
  assert.deepEqual(entered.race.grid,{runner:3,cell:4,route:6});
  await tap(second,"#cup-save");
  await wait(second,"#cup-warning:not(:empty)");
  assert.deepEqual(await save(),entered);
  await tap(second,"#close");
  await page.bringToFront();
  await record("01-stale-rejected");
  await tap(page,"#relay-join");
  await wait(page,'#relay-join[aria-expanded="true"]');
  await page.evaluate(state => {
    const original=crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues=bytes=>{
      if (!(bytes instanceof Uint32Array && bytes.length===1)) return original(bytes);
      bytes[0]=state=(Math.imul(state,1664525)+1013904223)>>>0;
      return bytes;
    };
  },seed);
  await tap(page,"#start");
  await wait(page,'body[data-phase="running"]');
  const {race:r} = await save();
  start(normal,mark,rng);
  assert.deepEqual(r.plan,normal.race.plan);
  await wait(second,'body[data-phase="running"]');
  await ctx.clock.setFixedTime(r.anchor+5100);
  await tap(page,"#cup-other");
  await wait(page,"#relay-options");
  await tap(page,"#relay-switch");
  await wait(page,"#late-pick:not(.relay-playing)");
  await tap(page,"#cup-other");
  await wait(page,"#late-pick.cup-playing");
  await tap(page,"#speed");
  await wait(page,"#speed:text('2×')");
  const fast=(await save()).race;
  assert.equal(fast.speed,2);
  const time = remaining => fast.anchor+(leaderTimeAt(fast.plan,LENGTH-remaining)-fast.elapsed)*500;
  await ctx.clock.setFixedTime(time(575));
  await wait(page,"#cup-shield:enabled");
  await wait(second,"#cup-shield:enabled");
  await Promise.all([tap(page,"#cup-shield"),tap(second,"#cup-shield")]);
  await wait(page,"#cup-shield:disabled");
  await wait(second,"#cup-shield:disabled");
  await tap(page,'#cup-picks [data-guard="3"]');
  await wait(second,'#cup-picks [data-guard="3"][aria-pressed=true]');
  await record("02-defence");
  const locked = await save();
  assert.equal(locked.race.grid.guard,3);
  assert.equal(locked.race.grid.shield,true);
  await ctx.clock.setFixedTime(time(280));
  await wait(page,'#cup-live[data-phase="locked"]');
  assert.equal(await page.locator("#cup-picks").isVisible(),false);
  await ctx.clock.setFixedTime(fast.anchor+100000);
  await wait(page,"#cup-recap");
  await wait(second,"#cup-recap");
  settle(normal,mark+100000);
  const result = await save();
  assert.deepEqual(result.race.settlement,normal.race.settlement);
  assert.equal(result.balance,normal.balance);
  assert.equal(result.gridCup.round,1);
  assert.equal(result.gridCup.shieldUsed,true);
  assert.ok(result.race.relay.results);
  await record("03-settled-once");
  await tap(page,"#watch-replay");
  await wait(page,'body[data-phase="replay"]');
  assert.equal(await page.locator("#cup-live").isVisible(),false);
  await tap(page,"#replay-exit");
  await wait(page,"#cup-recap");
  assert.deepEqual(await save(),result);
  await tap(page,"#next");
  await wait(page,"#cup-board");
  await tap(page,"#close");
  await wait(second,"#cup-open:enabled");
  assert.deepEqual((await save()).gridCup,result.gridCup);
  await tap(page,"#start");
  await wait(second,'body[data-phase="running"]');
  assert.equal((await save()).race.grid,undefined);
  await ctx.clock.setFixedTime((await save()).race.anchor+100000);
  await wait(page,"#cup-next");
  assert.deepEqual((await save()).gridCup,result.gridCup);
  await tap(page,"#cup-next");
  await wait(page,"#cup-board");
  assert.equal((await save()).race.number,3);
  await record("04-skip-and-resume");
  assert.deepEqual(report.errors,[]);
  console.log("PASS grid cup · v11 migration, two tabs, stale plan, relay, 2x shield, ticket, replay and skip");
} finally {
  if (shots) await writeFile(shots+"/grid.json",JSON.stringify(report,null,2));
  await browser.close();
}
