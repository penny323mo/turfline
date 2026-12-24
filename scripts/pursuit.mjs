import assert from "node:assert/strict";
import { chromium, webkit } from "playwright-core";
import { mkdir, writeFile } from "node:fs/promises";
import { pursuit } from "../src/pursuit.js";

const env = process.env, apple = env.TURFLINE_ENGINE === "webkit";
const base = env.TURFLINE_URL || "http://127.0.0.1:4174/", dir = env.TURFLINE_SHOTS;
const browser = apple ? await webkit.launch() : await chromium.launch({
  executablePath: env.TURFLINE_CHROME,
  channel: !env.TURFLINE_CHROME && process.platform === "darwin" ? "chrome" : undefined,
  args:["--enable-unsafe-swiftshader", ...(env.TURFLINE_SOFTWARE ? ["--use-angle=swiftshader"] : [])],
});
const context = await browser.newContext({
  viewport:{width:390,height:844}, isMobile:true, hasTouch:true, deviceScaleFactor:2,
});
const page = await context.newPage();
const stepped = env.TURFLINE_STEP_CLOCK === "1";
if (stepped) await page.clock.install();
const report = { url:base, engine:browser.version(), stepped, errors:[], screens:[] };
page.on("pageerror",e => report.errors.push(e.message));
page.on("console",msg => { if (msg.type() === "error") report.errors.push(msg.text()); });
page.setDefaultTimeout(process.env.CI || env.TURFLINE_SOFTWARE ? 120000 : 24000);
const get = id => page.locator("#"+id);
const tap = id => get(id).tap();
// Software WebGL can take longer to dispatch a sequence of taps than a
// whole prediction window. Advance only between actions on that runner.
// Keep the real animation loop, hit testing and split/score calculations.
let manual = false;
async function tick() {
  await page.clock.fastForward(200);
  await page.waitForTimeout(35);
}
async function until(selector) {
  const target = page.locator(selector);
  if (!manual) return target.waitFor();
  const deadline = Date.now()+120000;
  while (!await target.isVisible()) {
    if (Date.now()>deadline) throw new Error("Timed out advancing to "+selector);
    await tick();
  }
}
const phase = name => until('body[data-phase="'+name+'"]');
const state = name => until('#live[data-status="'+name+'"]');
async function expectPick() {
  // A missed tap must fail on this leg, not wait for another horse or
  // spend the rest of a software-rendered race waiting for a stale state.
  await page.waitForFunction(() => document.querySelector("#live").dataset.status !== "open"
    || document.body.dataset.phase !== "playing", null, {timeout:5000});
  await phase("playing");
  assert.equal(await get("live").getAttribute("data-status"),"locked");
}
async function save() {
  const { origins } = await context.storageState({indexedDB:true});
  const db = origins.find(o=>o.origin===new URL(base).origin).indexedDB.find(d=>d.name==="turfline-arcade");
  return db.stores.find(s=>s.name==="save").records.find(r=>r.key==="player").value;
}
async function capture(label) {
  const snap = await page.evaluate(() => {
    const target = [...document.querySelectorAll("button:enabled, a")].filter(el=>el.getClientRects().length);
    const hits = target.map(el=>{
      const {x,y,width,height} = el.getBoundingClientRect();
      let count = 0;
      for (const u of [.15,.5,.85]) for (const v of [.15,.5,.85])
        if (el.contains(document.elementFromPoint(x+u*width,y+v*height))) count++;
      return {id:el.id,width,height,count};
    });
    return { width:innerWidth,height:innerHeight,hits,overflow:document.querySelector(".hud").scrollWidth-innerWidth,
      call:document.getElementById("question").textContent, focus:document.getElementById("focus").textContent };
  });
  report.screens.push({label,...snap});
  if (dir) await page.screenshot({path:dir+"/"+label+".jpg",quality:94,scale:"css"});
  assert.equal(snap.overflow,0,label);
  for (const hit of snap.hits)
    assert.ok(hit.count === 9 && Math.min(hit.width,hit.height)>=44,label+" "+JSON.stringify(hit));
}
try {
  if (dir) await mkdir(dir,{recursive:true});
  // Select a repeatable card without changing any race frame or result.
  const seed = 1456, { legs } = pursuit(seed);
  await context.addInitScript(value=>{
    if (!location.pathname.endsWith("/pursuit.html")) return;
    const native = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = a => {
      if (!(a instanceof Uint32Array && a.length === 1)) return native(a);
      a[0] = value++;
      return a;
    };
  },seed);
  await page.goto(base);
  await get("entry-info").filter({hasText:"R01"}).waitFor();
  const before = await save();
  await tap("pursuit-link");
  await phase("ready");
  await page.evaluate(() => {
    window.touchTrace = [];
    for (const type of ["touchstart","touchend","click"]) addEventListener(type, event => {
      window.touchTrace.push([Math.round(performance.now()),type,event.target.closest("button,a")?.id,
        document.body.dataset.phase,document.querySelector("#live").dataset.status,
        document.querySelector("#value").textContent]);
    },true);
  });
  await page.waitForTimeout(450);
  await capture("ready");
  if (stepped) {
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()+3000)));
    manual = true;
  }
  await tap("launch");
  await state("open");
  if (manual) { await tick(); await tick(); }
  await capture("first");
  for (const [i,leg] of legs.entries()) {
    if (i) await state("open");
    assert.equal(await get("left").locator("b").textContent(),String(leg.pair[0]+1).padStart(2,"0"));
    if (i !== 1) {
      const slot = leg.pair.indexOf(leg.winner) ^ (i===2 ? 1 : 0);
      const button = ["left","right"][slot];
      await tap(button);
      await expectPick();
      assert.ok((await get("focus").textContent()).startsWith(String(leg.pair[slot]+1).padStart(2,"0")));
      assert.ok(await get("left").isDisabled() && await get("right").isDisabled());
    } else {
      await state("expired");
      assert.ok(await get("left").isDisabled() && await get("right").isDisabled());
    }
    if (!i) {
      await tap("pause");
      await phase("paused");
      const frozen = await get("value").textContent();
      if (manual) { await tick(); await tick(); await tick(); }
      await page.waitForTimeout(450);
      assert.equal(await get("value").textContent(),frozen);
      await capture("paused");
      await tap("resume");
      await state("locked");
      await page.setViewportSize({width:844,height:390});
      if (manual) await tick();
      await page.waitForTimeout(350);
      await tap("angle");
      if (manual) await tick();
      assert.equal(await get("angle").getAttribute("aria-pressed"),"true");
      await page.waitForTimeout(380);
      await capture("duel");
      await tap("angle");
      if (manual) await tick();
      assert.equal(await get("angle").getAttribute("aria-pressed"),"false");
    }
    await capture("leg-"+i);
    await state("settled");
    await capture("line-"+i);
  }
  await phase("result");
  await capture("result");
  assert.match(await get("summary").textContent(),/估中 1 關/);
  assert.match(await get("splits").innerText(),/未揀/);
  assert.ok(Number(await get("points").textContent())>=100);
  const result = await get("splits").innerText();
  await get("splits").locator("button").nth(1).tap();
  await phase("review");
  await tap("pass");
  if (manual) await tick();
  assert.equal(await get("review-gap").textContent(),"並排");
  assert.equal(await get("original").textContent(),"開段");
  await capture("pass");
  await tap("cross");
  if (manual) await tick();
  assert.equal(await get("review-gap").textContent(),"04 快 0.236 秒");
  await tap("back");
  await phase("result");
  assert.equal(await get("splits").innerText(),result);
  await tap("again");
  await state("open");
  assert.equal(await get("points").textContent(),"0");
  await tap("sound");
  assert.equal(await get("sound").getAttribute("aria-pressed"),"false");
  await capture("again");
  await tap("left");
  await expectPick();
  assert.match(await get("question").textContent(),/已揀 \d+　·　1\d\d 分/);
  await tap("change");
  assert.ok(await get("change").isHidden());
  assert.match(await get("question").textContent(),/已改揀 \d+　·　100 分/);
  assert.equal(await get("right").getAttribute("aria-pressed"),"true");
  await capture("changed");
  await tap("home");
  await get("entry-info").filter({hasText:"R01"}).waitFor();
  assert.deepEqual(await save(),before);
  assert.deepEqual(report.errors,[]);
  report.passed = true;
  console.log("Pursuit PASS",browser.version(),report.screens.length,"views, save unchanged");
} catch (error) {
  report.failure = await page.evaluate(() => ({
    phase:document.body.dataset.phase, status:document.getElementById("live")?.dataset.status,
    question:document.getElementById("question")?.textContent, value:document.getElementById("value")?.textContent,
    trace:window.touchTrace,
  })).catch(() => null);
  console.error("Pursuit failed after",report.screens.at(-1)?.label,report.failure,report.errors);
  throw error;
} finally {
  if (dir) await writeFile(dir+"/report.json",JSON.stringify(report,null,2));
  await browser.close();
}
