import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { newGame, wager, start, settle, leaderTimeAt, LENGTH } from "../src/race.js";

const env = process.env, base = env.TURFLINE_URL || "http://127.0.0.1:4174/";
const shots = env.TURFLINE_SHOTS, apple = env.TURFLINE_ENGINE === "webkit";
const browser = apple ? await webkit.launch() : await chromium.launch({
  channel: process.platform === "darwin" ? "chrome" : undefined, args: ["--enable-unsafe-swiftshader"],
});
const view = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
const ctx = await browser.newContext(view);
const report = { engine: browser.version(), errors: [], steps: [] };
const page = await ctx.newPage(), second = await ctx.newPage();
const monitor = p => p.on("pageerror", err => report.errors.push(err.message));
monitor(page);
monitor(second);
const tap = (p, selector) => p.locator(selector).first().tap();
const wait = (p, selector) => p.locator(selector).first().waitFor({ timeout: 45000 });
async function save(context = ctx) {
  const data = await context.storageState({ indexedDB:true });
  const db = data.origins.flatMap(o => o.indexedDB ?? []).find(db => db.name === "turfline-arcade");
  assert.equal(db.version,14);
  return db.stores.find(s => s.name === "save").records.find(r => r.key === "player").value;
}
async function record(name) {
  const state = await save();
  report.steps.push({ name, phase:state.race.phase, number:state.race.number, grid:state.race.grid, cup:state.gridCup, balance:state.balance });
  if (shots) await page.screenshot({ path: shots + "/" + name + ".jpg", type:"jpeg", quality:94, scale:"css" });
}
async function previousSave(second, game, version) {
  // A real previous-version writer must receive versionchange before new races start.
  const fixture = new URL("__previous_player",base).href;
  await second.route(fixture,r => r.fulfill({contentType:"text/html",body:"<title>Previous save</title>"}));
  await second.goto(fixture);
  await second.evaluate(([g,version]) => new Promise((resolve,reject) => {
    const req=indexedDB.open("turfline-arcade",version);
    req.onupgradeneeded=()=>req.result.createObjectStore("save");
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result, tx=db.transaction("save","readwrite");
      db.onversionchange=()=>{db.close();window.previousClosed=true;};
      tx.objectStore("save").put(g,"player");
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error);
    };
  }),[game,version]);
}

async function counterWithOldSave() {
  // A settled race can otherwise mask a stale writer that skipped a new rule.
  const other = await browser.newContext(view);
  const [player,peer] = await Promise.all([other.newPage(),other.newPage()]);
  monitor(player);
  monitor(peer);
  seed = 142;
  const baseline = newGame(rng);
  wager(baseline,{market:"place",picks:[3],stake:50,id:"counter-control"});
  start(baseline,mark,rng);
  const previous = structuredClone(baseline);
  previous.race.grid = { cell:4,runner:0,route:6 };
  const r = previous.race;
  const now = left => r.anchor + 1000 * leaderTimeAt(r.plan,LENGTH-left) + 20;
  await other.clock.setFixedTime(now(595));
  await previousSave(peer,previous,12);
  await player.goto(base+"#race");
  await wait(player,"#cup-counter:enabled");
  assert.match(await player.locator("#cup-live-title").innerText(),/失5 守1.*300米/);
  assert.match(await player.locator("#cup-counter").getAttribute("aria-label"),/第 5 格同第 1 格/);
  assert.equal(await peer.evaluate(()=>window.previousClosed),true);
  await peer.goto(base+"#race");
  await wait(peer,"#cup-counter:enabled");
  assert.deepEqual(await save(other),previous);
  await tap(player,'#cup-picks [data-guard="0"]');
  await wait(peer,'#cup-picks [data-guard="0"][aria-pressed=true]');
  const before = await save(other);
  await tap(player,"#cup-counter");
  await wait(peer,'#cup-counter[aria-pressed="true"]');
  await wait(peer,"#cup-shield:disabled");
  assert.equal((await save(other)).race.grid.counter,true);
  await tap(peer,"#cup-counter");
  await wait(player,'#cup-counter[aria-pressed="false"]');
  assert.deepEqual(await save(other),before);
  await tap(peer,"#cup-counter");
  await wait(player,'#cup-counter[aria-pressed="true"]');
  await player.reload();
  await wait(player,'#cup-picks [data-guard="3"][aria-pressed=true]');
  await wait(player,'#cup-counter[aria-pressed="true"]');
  await other.clock.setFixedTime(now(298));
  await wait(player,'#cup-live[data-phase="locked"]');
  assert.equal(await player.locator("#cup-counter").isVisible(),false);
  await other.clock.setFixedTime(now(125));
  await wait(player,'#cup-other:text("睇單挑")');
  assert.match(await player.locator("#cup-live-title").innerText(),/反攻 5、1 · 兩格同輸贏/);
  assert.match(await player.locator("#cup-detail").innerText(),/04 對 01/);
  await tap(player,"#cup-other");
  await wait(player,"#duel-options button:enabled");
  await tap(player,"#cup-other");
  await wait(player,"#cup-follow");
  assert.equal(await player.locator("#duel-options").isVisible(),false);
  await other.clock.setFixedTime(r.anchor+100000);
  for (const tab of [player,peer]) await wait(tab,"#cup-recap");
  settle(baseline,r.anchor+100000);
  const done = await save(other);
  assert.deepEqual(done.race.settlement,baseline.race.settlement);
  assert.equal(done.balance,baseline.balance);
  assert.deepEqual(done.gridCup.cells,[1,0,0,0,1,0,0,0,0]);
  assert.equal(done.gridCup.shieldUsed,true);
  assert.equal(done.gridCup.round,1);
  await tap(player,"#cup-recap");
  await wait(player,"#cup-summary");
  assert.match(await player.locator("#cup-summary").innerText(),/04 號反攻贏/);
  report.steps.push({name:"counter",grid:done.race.grid,cup:done.gridCup});
  if (shots) await player.screenshot({path:shots+"/05-counter.jpg",type:"jpeg",quality:94,scale:"css"});
  await other.close();
}

async function callWithOldSave() {
  const other = await browser.newContext(view);
  const [a,b] = await Promise.all([other.newPage(),other.newPage()]);
  monitor(a);
  monitor(b);
  seed = 142;
  const baseline = newGame(rng);
  wager(baseline,{market:"place",picks:[3],stake:50,id:"call-control"});
  start(baseline,mark,rng);
  const initial = structuredClone(baseline);
  const r = initial.race;
  r.grid = { cell:4,runner:0,route:6 };
  const at = left => other.clock.setFixedTime(r.anchor+1000*leaderTimeAt(r.plan,LENGTH-left)+12);
  await at(865);
  await previousSave(b,initial,13);
  await a.addInitScript(() => {
    localStorage.setItem("turfline.interface",JSON.stringify({size:"large"}));
    sessionStorage.setItem("turfline.spectator-view",JSON.stringify({horse:3,cam:"auto"}));
  });
  await a.goto(base+"#race");
  await wait(a,"#cup-call-open:enabled");
  assert.equal(await b.evaluate(()=>window.previousClosed),true);
  await b.goto(base+"#race");
  await wait(b,"#cup-call-open:enabled");
  const pick = '[data-call-cell="8"]', runner = '[data-call-runner="5"]';
  const viewBefore = await a.locator("#fs-horse").inputValue();
  await tap(a,"#cup-call-open");
  await tap(a,pick);
  assert.equal(await a.locator('[data-call-cell="0"]').count(),0);
  assert.equal(await a.locator('[data-call-cell="4"]').count(),0);
  await wait(a,'#stage[data-render="3d"]');
  assert.equal(await a.locator("#fs-camera").inputValue(),"auto");
  assert.equal(viewBefore,"3");
  const preview = await a.locator("#fs-horse").inputValue();
  assert.equal(preview,"1");
  for (const [width,height] of [[568,320],[320,568],[390,844]]) {
    await a.setViewportSize({width,height});
    await a.waitForFunction(() => {
      const targets = document.querySelectorAll("#cup-change button:enabled");
      return targets.length === 10 && [...targets].every(button => {
        const {x,y,width:w,height:h} = button.getBoundingClientRect();
        const points = [.09,.5,.91];
        return w >= 53 && h >= 53 && points.every(u => points.every(v =>
          button.contains(document.elementFromPoint(x+w*u,y+h*v))));
      });
    },null,{timeout:5000});
    if (shots) await a.screenshot({path:shots+"/call-"+width+".jpg",type:"jpeg",quality:94,scale:"css"});
  }
  await tap(a,"#full");
  await wait(a,"#cinema");
  await tap(a,"#cinema");
  assert.equal(await a.locator("#fs-horse").inputValue(),viewBefore);
  await tap(a,"#cinema");
  assert.equal(await a.locator("#fs-horse").inputValue(),preview);
  await tap(a,"#full");
  await wait(a,pick);
  assert.deepEqual(await save(other),initial);
  assert.equal(await b.locator("#cup-change").isVisible(),false);
  await tap(a,"#cup-call-back");
  assert.equal(await a.locator("#fs-horse").inputValue(),viewBefore);
  await tap(a,"#cup-call-open");
  await tap(a,pick);
  await tap(b,"#cup-call-open");
  await tap(a,runner);
  await wait(b,"#cup-call-undo:enabled");
  assert.equal(await b.locator("#cup-change").isVisible(),false);
  assert.deepEqual((await save(other)).race.grid.call,{target:8,runner:5});
  await tap(b,"#cup-call-undo");
  await wait(a,"#cup-call-open:enabled");
  assert.deepEqual(await save(other),initial);
  await tap(a,"#cup-call-open");
  await tap(a,pick);
  await tap(a,runner);
  await wait(b,"#cup-call-undo:enabled");
  await b.reload();
  await wait(b,"#cup-call-undo:enabled");
  await at(595);
  for (const page of [a,b]) {
    await wait(page,'#cup-live[data-phase="locked"]');
    for (const key of ["cup-change","cup-call-undo","cup-call-open","cup-match","cup-counter"])
      assert.equal(await page.locator("#"+key).isVisible(),false);
  }
  await other.clock.setFixedTime(r.anchor+100000);
  for (const page of [a,b]) await wait(page,"#cup-recap");
  const done = await save(other);
  settle(baseline,r.anchor+100000);
  assert.deepEqual(done.race.settlement,baseline.race.settlement);
  assert.deepEqual(done.history,baseline.history);
  assert.equal(done.balance,baseline.balance);
  assert.deepEqual(done.gridCup.cells,[0,0,0,0,2,0,0,0,1]);
  assert.equal(done.gridCup.round,1);
  await tap(a,"#cup-recap");
  assert.match(await a.locator("#cup-review").innerText(),/06 號叫陣贏第 9 格/);
  if (shots) await a.screenshot({path:shots+"/06-call.jpg",type:"jpeg",quality:94,scale:"css"});
  await tap(a,"#cup-review");
  await wait(a,'body[data-phase="replay"]');
  assert.equal(await a.locator("#replay-scope").inputValue(),"battle");
  assert.equal(await a.locator("#battle-a").inputValue(),"5");
  assert.equal(await a.locator("#battle-b").inputValue(),"1");
  await tap(a,"#freeze-battle");
  await tap(a,"#replay-exit");
  assert.deepEqual(await save(other),done);
  report.steps.push({name:"call",grid:done.race.grid,cup:done.gridCup});
  await other.close();
}

let seed = 142;
const rng = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)+.5)/4294967296;
const normal = newGame(rng);
wager(normal,{ market:"place", picks:[3], stake:50, id:"grid-control" });
const mark = 1780000000000;
try {
  if (shots) await mkdir(shots,{recursive:true});
  await ctx.clock.setFixedTime(mark);
  await previousSave(second,normal,11);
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
  const label = async id => assert.equal(await page.locator("#late-pick").getAttribute("aria-labelledby"),id);
  await wait(page,"#relay-options");
  await label("relay-title");
  await tap(page,"#relay-switch");
  await wait(page,"#late-pick:not(.relay-playing)");
  await label("late-pick-title");
  await tap(page,"#cup-other");
  await wait(page,"#late-pick.cup-playing");
  await label("cup-live-title");
  await tap(page,"#cup-follow");
  const focused = async (runner, rival) => {
    await record("follow-" + runner + "-" + rival + "-" + report.steps.length);
    assert.equal(await page.locator("#fs-horse").inputValue(),String(runner));
    assert.equal(await page.locator("#order-runners .ticket-partner").getAttribute("data-runner"),String(rival));
    assert.equal(await page.locator("#cup-follow").textContent(),"停止跟拍");
    assert.equal(await page.locator("#cup-follow").getAttribute("aria-pressed"),"true");
  };
  await focused(3,0);
  await tap(page,"#speed");
  await wait(page,"#speed:text('2×')");
  const fast=(await save()).race;
  assert.equal(fast.speed,2);
  const time = remaining => fast.anchor+(leaderTimeAt(fast.plan,LENGTH-remaining)-fast.elapsed)*500;
  await ctx.clock.setFixedTime(time(575));
  await wait(page,"#cup-shield:enabled");
  await wait(second,"#cup-shield:enabled");
  await focused(0,3);
  // Read both hit targets before either tap. Once a tab spends the shield, the
  // other one can legitimately disable it before Playwright's next action check.
  const tabs = [page,second];
  const targets = await Promise.all(tabs.map(p => p.locator("#cup-shield").evaluate(b => {
    const rect = b.getBoundingClientRect(), x = rect.x + rect.width/2, y = rect.y + rect.height/2;
    return { x,y,active: !b.disabled && b.contains(document.elementFromPoint(x,y)) };
  })));
  assert.ok(targets.every(t => t.active));
  await Promise.all(tabs.map((p,i) => p.touchscreen.tap(targets[i].x,targets[i].y)));
  await wait(page,"#cup-shield:disabled");
  await wait(second,"#cup-shield:disabled");
  await tap(page,'#cup-picks [data-guard="3"]');
  await wait(second,'#cup-picks [data-guard="3"][aria-pressed=true]');
  await focused(3,0);
  await record("02-defence");
  await tap(page,'#order-runners [data-runner="5"]');
  await tap(page,'#cup-picks [data-guard="0"]');
  await tap(page,'#cup-picks [data-guard="3"]');
  assert.equal(await page.locator("#fs-horse").inputValue(),"5");
  assert.equal(await page.locator("#cup-follow").getAttribute("aria-pressed"),"false");
  await tap(page,"#cup-follow");
  await focused(3,0);
  await tap(page,"#full");
  await wait(page,"#fs-camera");
  await page.locator("#fs-camera").selectOption("tele");
  await wait(page,'#cup-follow[aria-pressed="false"]');
  const verifyReleased = async name => {
    await record(name);
    assert.equal(await page.locator("#order-runners .ticket-partner").count(),0);
  };
  await verifyReleased("manual-lens");
  await tap(page,'#cup-picks [data-guard="0"]');
  await tap(page,'#cup-picks [data-guard="3"]');
  assert.equal(await page.locator("#fs-camera").inputValue(),"tele");
  assert.equal(await page.locator("#cup-follow").getAttribute("aria-pressed"),"false");
  await verifyReleased("manual-retained");
  await tap(page,"#full");
  await tap(page,"#cup-follow");
  await focused(3,0);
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
  await verifyReleased("settled-no-partner");
  assert.equal(await page.locator("#fs-camera").inputValue(),"tele");
  await tap(page,"#watch-replay");
  await wait(page,'body[data-phase="replay"]');
  assert.equal(await page.locator("#cup-live").isVisible(),false);
  await verifyReleased("replay-no-partner");
  await tap(page,"#replay-exit");
  await wait(page,"#cup-recap");
  await verifyReleased("exited-no-partner");
  assert.deepEqual(await save(),result);
  await tap(second,"#cup-recap");
  await wait(second,"#cup-summary");
  await page.bringToFront();
  await tap(page,"#next");
  await wait(page,"#cup-board");
  await tap(page,"#close");
  await wait(second,"#cup-open:enabled");
  assert.equal(await second.locator("#dialog").isVisible(),false);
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
  await ctx.close();
  await counterWithOldSave();
  await callWithOldSave();
  assert.deepEqual(report.errors,[]);
  console.log("PASS grid cup · v11/12/13 migration, two tabs, relay, manual lens, 2× shield, call, counter, ticket, replay and skip");
} finally {
  if (shots) await writeFile(shots+"/grid.json",JSON.stringify(report,null,2));
  await browser.close();
}
