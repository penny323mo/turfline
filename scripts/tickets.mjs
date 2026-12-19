import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, webkit } from "playwright-core";
import { ticketGoal } from "../src/ticket-watch.js";
import { leaderTimeAt, snapshotAt } from "../src/race.js";

const env = process.env, base = env.TURFLINE_URL || "http://127.0.0.1:4174/";
const folder = env.TURFLINE_SHOTS, wk = env.TURFLINE_ENGINE === "webkit";
const browser = wk ? await webkit.launch() : await chromium.launch({
  channel:process.platform === "darwin" ? "chrome" : undefined,
  args:["--enable-unsafe-swiftshader"],
});
const viewport = wk ? {width:385,height:571} : {width:594,height:368};
const context = await browser.newContext({viewport,hasTouch:true,isMobile:true,deviceScaleFactor:2});
const report = {version:browser.version(),viewport,steps:[],errors:[]};
const page = await context.newPage(), peer = await context.newPage();
const el = s => page.locator(s);
const tap = s => el(s).tap();
const read = async () => {
  const {origins} = await context.storageState({indexedDB:true});
  const db = origins.find(o=>o.origin===new URL(base).origin).indexedDB.find(d=>d.name==="turfline-arcade");
  return db.stores.find(s=>s.name==="save").records.find(r=>r.key==="player").value;
};
async function capture(name) {
  const g = await read();
  report.steps.push({name,count:g.race.tickets.length,balance:g.balance});
  if (!folder) return;
  await page.waitForTimeout(280);
  await page.screenshot({path:folder+"/"+name+".jpg",type:"jpeg",quality:95,scale:"css"});
}
async function count(n, balance) {
  await Promise.all([page,peer].map(p=>p.waitForFunction(expected=>
    document.getElementById("ticket-count").textContent===expected+" 張",n)));
  const g=await read();
  assert.equal(g.race.tickets.length,n);
  assert.equal(g.balance,balance);
}
async function checkVisible(s) {
  const ok = await el(s).evaluate(node => {
    const box = node.getBoundingClientRect(), {left,top,width,height}=box;
    const to = document.elementFromPoint(left+width/2,top+height/2);
    return node.contains(to) && left>=0 && top>=0 && box.right<=innerWidth+1 &&
      box.bottom<=innerHeight+1 && node.scrollWidth<=node.clientWidth+1;
  });
  assert.equal(ok,true,s+" should be fully visible and touchable");
}
try {
  if (folder) await mkdir(folder,{recursive:true});
  await context.clock.setFixedTime(Date.now());
  for (const p of [page,peer]) {
    p.setDefaultTimeout(13500);
    p.on("pageerror",e=>report.errors.push(e.message));
    await p.goto(base+"#race");
    await p.locator('#stage[data-render="3d"]').waitFor({timeout:60000});
    await p.locator('#race-tabs [data-pane="field"]').tap();
    await p.locator('[data-price="place"][data-runner="3"]').tap();
  }
  await Promise.all([tap("#confirm"),peer.locator("#confirm").tap()]);
  await count(1,950);
  for (const p of [page,peer]) {
    await p.locator('#confirm[data-repeat="true"]').waitFor();
    if (await p.locator("#dialog").isVisible()) await p.locator("#repeat-back").tap();
  }
  await capture("same-draft");
  await tap("#confirm");
  await checkVisible("#repeat-back");
  await checkVisible("#repeat-accept");
  await capture("confirm-again");
  await tap("#repeat-back");
  await count(1,950);
  await tap("#confirm");
  await peer.locator("[data-cancel]").tap();
  await count(0,1000);
  await tap("#repeat-accept");
  await el("#message").filter({hasText:/餘額|注單/}).waitFor();
  await count(0,1000);
  await capture("stale");
  await tap("#confirm");
  await count(1,950);
  await tap("#confirm");
  await tap("#repeat-accept");
  await count(2,900);
  await capture("intentional");
  await el("[data-cancel]").last().tap();
  await count(1,950);
  await tap('[data-market="pair"]');
  await el("#pick").selectOption("0");
  await el("#second").selectOption("5");
  await tap("#confirm");
  await count(2,900);
  await tap('[data-market="trifecta"]');
  await tap("#confirm");
  await count(3,850);
  await tap("#ticket-start");
  await el('body[data-phase="running"]').waitFor();
  const started=await read();
  await context.clock.setFixedTime(started.race.anchor+34000);
  await el("#ticket-follow").filter({hasText:"三重彩"}).waitFor();
  await checkVisible("#ticket-follow");
  await checkVisible("#ticket-cycle");
  await capture("trifecta");
  await tap("#ticket-cycle");
  await tap("#ticket-follow");
  assert.match(await el("#ticket-follow").textContent(),/位置/);
  assert.equal(await el("#hero-bib").textContent(),"04");
  await tap("#ticket-cycle");
  await tap("#ticket-follow");
  await el('#stage[data-shot="duel"]').waitFor();
  assert.equal(await el("#hero-bib").textContent(),"01");
  await el("#rival-mark:not([hidden])").filter({hasText:"06"}).waitFor();
  await capture("follow-pair");
  await tap('#race-tabs [data-pane="slip"]');
  await tap('[data-watch-ticket="0"]');
  await el('body[data-pane="track"]').waitFor();
  assert.equal(await el("#hero-bib").textContent(),"04");
  // Look away from the slip at the leaders, then take the camera back after
  // the first nose crosses. A runner still out on the course must be reachable.
  const {plan, anchor} = started.race;
  const now = Math.ceil(leaderTimeAt(plan,1070)*1000);
  await context.clock.setFixedTime(anchor+now);
  await el('#race-call:enabled').waitFor();
  const home = await el("#fs-camera").inputValue();
  await checkVisible("#race-call");
  await tap("#race-call");
  await el('#race-call[aria-pressed="true"]').waitFor();
  const pair = snapshotAt(started.race,now/1000).order.slice(0,2);
  assert.ok(pair.includes(Number(await el("#hero-bib").textContent())-1));
  await capture("leaders");
  const times = plan.map(h=>h.finish);
  const mid = Math.round(500*(Math.min(...times)+Math.max(...times)));
  await context.clock.setFixedTime(anchor+mid);
  await el('#race-call[data-mark="0"]:enabled').waitFor();
  await tap("#race-call");
  await el('#race-call:disabled').waitFor();
  assert.equal(await el("#hero-bib").textContent(),"04");
  assert.equal(await el("#fs-camera").inputValue(),home);
  await capture("take-back");
  assert.deepEqual(await read(),started);
  await context.clock.setFixedTime(started.race.anchor+100000);
  await el('body[data-phase="settled"] #ticket-grade').waitFor();
  const final = await read(), order = final.race.settlement.order;
  assert.deepEqual(await el("#result .podium strong").allTextContents(),
    order.slice(0,3).map(i=>String(i+1).padStart(2,"0")));
  for (const [i,ticket] of final.race.tickets.entries()) {
    const {runner, rival, won}=ticketGoal(ticket,order);
    assert.equal(won,!!ticket.paid);
    assert.equal(await el("#ticket-audit").getAttribute("data-hit"),won?"yes":"no");
    await checkVisible("#ticket-decision");
    await checkVisible("#ticket-more");
    await capture("result-"+ticket.market);
    await tap("#ticket-decision");
    await el('body[data-phase="replay"]').waitFor();
    assert.equal(await el("#replay-scope").inputValue(),"battle");
    assert.deepEqual(await Promise.all(["#battle-a","#battle-b"].map(s=>el(s).inputValue())),[String(runner),String(rival)]);
    if (!i) await capture("decision");
    await tap("#replay-exit");
    await el('body[data-phase="settled"]').waitFor();
    assert.deepEqual(await read(),final);
    await tap("#ticket-more");
  }
  await tap("#next");
  await el('body[data-phase="open"]').waitFor();
  assert.ok(await el("#ticket-pulse").isHidden());
  assert.ok(await el("#ticket-audit").isHidden());
  assert.equal((await read()).balance,final.balance);
  assert.deepEqual(report.errors,[]);
  console.log("PASS simultaneous duplicate, cancellation, stale consent, repeat, three markets, cameras and replay invariants.");
} catch(err) {
  if (folder) await capture("failure").catch(()=>{});
  throw err;
} finally {
  await browser.close();
  if (folder) await writeFile(folder+"/report.json",JSON.stringify(report,null,2));
}
