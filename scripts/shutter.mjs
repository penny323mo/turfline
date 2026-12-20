import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

const env = process.env, base = env.TURFLINE_URL || "http://127.0.0.1:4174/";
const shots = env.TURFLINE_SHOTS, apple = env.TURFLINE_ENGINE === "webkit";
const browser = apple ? await webkit.launch() : await chromium.launch({
  channel: process.platform === "darwin" ? "chrome" : undefined, args: ["--enable-unsafe-swiftshader"],
});
const report = { url:base, engine:browser.version(), steps:[], errors:[] };
const context = await browser.newContext({ viewport:{width:390,height:844}, hasTouch:true, isMobile:true, deviceScaleFactor:2 });
const page = await context.newPage();
page.on("pageerror",err=>report.errors.push(err.message));
page.setDefaultTimeout(25000);
const one = selector => page.locator(selector).first();
const wait = selector => one(selector).waitFor();
const tap = selector => one(selector).tap();
const action = "#shot-action:enabled", stage = "#photo-stage";
const phase = name => wait(stage+'[data-shutter="'+name+'"]');
const pause = ms => page.waitForTimeout(ms);
const best = () => page.evaluate(()=>localStorage.getItem("turfline.shutter.best"));
const save = async () => {
  const state = await context.storageState({indexedDB:true});
  const db = state.origins.flatMap(o=>o.indexedDB ?? []).find(db=>db.name==="turfline-arcade");
  return db?.stores.find(s=>s.name==="save").records.find(r=>r.key==="player").value;
};
async function record(name) {
  await pause(310);
  const s = await page.evaluate(()=>{
    const $ = id=>document.getElementById(id);
    const dx = id=>{const r=$(id).getBoundingClientRect();return r.left+r.width/2;};
    const buttons = [...document.querySelectorAll(".shot-pad button:not([hidden])")].map(b=>{
      const r=b.getBoundingClientRect();
      return {name:b.textContent.trim(),width:r.width,height:r.height,hit:[.12,.5,.88].every(x=>[.12,.5,.88].every(y=>
        b.contains(document.elementFromPoint(r.left+x*r.width,r.top+y*r.height))))};
    });
    return {mode:$("photo-stage").dataset.render,phase:$("photo-stage").dataset.shutter,bib:$("shot-bib").textContent,
      delta:dx("finish-nose")-dx("finish-guide"),score:$("shot-count").textContent,cards:$("shot-roll").innerText,
      text:$("shot-title").textContent,buttons,overflow:document.documentElement.scrollWidth-innerWidth};
  });
  report.steps.push({name,...s});
  if (shots) await page.screenshot({path:shots+"/"+name+".jpg",type:"jpeg",quality:93,scale:"css"});
  assert.equal(s.overflow,0);
  assert(s.buttons.every(b=>b.hit && b.width>=44 && b.height>=44),JSON.stringify(s.buttons));
  assert(s.buttons.some(b=>b.height>=53));
  return s;
}

try {
  if (shots) await mkdir(shots,{recursive:true});
  await page.goto(base);
  await tap('[data-route="challenges"]');
  await tap("#shutter-link");
  await wait(action);
  const before = await save();
  for (let i=0;i<3;i++) {
    if (i) await tap(action);
    await wait(action);
    await phase("ready");
    const start = await record(i+"-ready");
    assert.equal(start.mode,"3d");
    assert(start.delta < -10);
    if (!i) {
      // Holding Space on the actual button must not also click on release.
      await one(action).focus();
      await page.keyboard.down("Space");
      await pause(350);
      await page.keyboard.down("Space");
      await page.keyboard.up("Space");
      assert.equal(await one(stage).getAttribute("data-shutter"),"running");
    } else await tap(action);
    await phase("running");
    if (!i) {
      await pause(170);
      await page.keyboard.down("Space");
      await pause(350);
      await page.keyboard.up("Space");
      assert.equal(await one(stage).getAttribute("data-shutter"),"result");
    } else if (i===1) {
      await page.waitForFunction(()=>{
        const rect=id=>document.getElementById(id).getBoundingClientRect();
        return rect("finish-nose").x+13>rect("finish-guide").x+7;
      });
      await tap(stage);
    }
    await phase("result");
    const result = await record(i+"-shot");
    if (i===0) assert(result.delta<0);
    if (i===1) assert(result.delta>0);
    if (i===2) assert.match(result.cards,/錯過/);
    if (i<2) assert.equal(await best(),null);
    await tap("#shot-compare");
    const ideal = await record(i+"-ideal");
    assert(Math.abs(ideal.delta)<=2);
    await tap("#shot-compare");
    const restored = await record(i+"-return");
    assert(Math.abs(restored.delta-result.delta)<.2);
    assert.equal(restored.score,result.score);
  }
  const high = await best();
  assert(+high>0 && +high<=2000);
  assert.equal(await page.locator("#shot-roll canvas").count(),2);
  for (const i of [1,0,2]) {
    const print = page.locator("#shot-roll button").nth(i);
    if (i === 1) await print.press("Space");
    else await print.tap();
    const item = await record(i+"-review");
    assert.equal(item.phase,"result");
    const shot = report.steps.find(s=>s.name===i+"-shot");
    assert.equal(item.bib,shot.bib);
    assert(Math.abs(item.delta-shot.delta)<.2);
    await tap("#shot-compare");
    const ideal = await record(i+"-check");
    assert(Math.abs(ideal.delta)<=2);
    assert.equal(await best(),high);
  }
  await tap(action);
  await phase("ready");
  assert.equal(await page.locator("#shot-roll canvas").count(),0);
  assert.deepEqual(await save(),before);
  await page.reload();await wait(action);
  assert.equal(await best(),high);
  await page.goto(base+"#race");
  await wait("#cup-open:enabled");
  assert.equal(await one("#battle-shutter").isVisible(),false);
  await tap("#cup-open");
  await tap("#cup-board [data-cell='4']");
  await tap("#cup-horses button");
  await tap("#cup-start");
  await wait('body[data-phase="running"]');
  const running = await save();
  assert.equal(running.race.phase,"running");
  await context.clock.setFixedTime(running.race.anchor+110000);
  await wait("#cup-recap");
  const settled = await save();
  assert.equal(settled.race.phase,"settled");
  await tap("#cup-recap");
  const expected = (await one("#cup-shutter").textContent()).match(/\d+/)[0];
  await tap("#cup-shutter");
  await wait(action);
  const old = page.url();
  assert(old.includes("#race/"));
  const practice = await record("cup-practice");
  assert.equal(practice.bib,expected);
  assert.match(practice.score,/練習/);
  await tap(action);await pause(640);await tap(action);
  await phase("result");
  await record("cup-practice-shot");
  assert.equal(await best(),high);
  assert.deepEqual(await save(),settled);
  await tap(".back-link");
  await wait("#battle-shutter");
  const chosen = await one("#battle-a").inputValue();
  await tap("#battle-shutter");
  await wait(action);
  const match = await record("race-practice");
  assert.equal(+match.bib,+chosen+1);
  assert.deepEqual(await save(),settled);
  await tap(".back-link");
  await tap("#next");
  await wait('body[data-phase="open"]');
  const next = await save();
  assert.equal(next.race.number,settled.race.number+1);
  await page.goto(old);
  await wait(action);
  assert.match(await one("#shot-title").innerText(),/唔再開放/);
  assert.deepEqual(await save(),next);
  assert.equal(await best(),high);
  await one(action).press("Space");
  await wait('#photo-stage[data-shutter="ready"][data-render]');
  assert.equal(new URL(page.url()).hash,"");
  assert.deepEqual(await save(),next);
  assert.equal(await best(),high);
  assert.deepEqual(report.errors,[]);
  console.log("PASS shutter · three shots, grades, photo review, personal best, settled practice and stale link");
} finally {
  if (shots) await writeFile(shots+"/shutter.json",JSON.stringify(report,null,2));
  await browser.close();
}
