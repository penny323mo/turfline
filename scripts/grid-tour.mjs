import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { tourKey } from "../src/grid-tour.js";

const env = process.env, url = env.TURFLINE_URL ?? "http://127.0.0.1:4174/";
const shots = env.TURFLINE_SHOTS;
const browser = env.TURFLINE_ENGINE === "webkit" ? await webkit.launch() : await chromium.launch({
  channel:process.platform === "darwin" ? "chrome" : undefined, args:["--enable-unsafe-swiftshader"],
});
const size = {width:390,height:844}, side = {width:568,height:320};
const context = await browser.newContext({
  viewport:size, hasTouch:true, isMobile:true, deviceScaleFactor:2,
  ...(shots && env.TURFLINE_VIDEO ? {recordVideo:{dir:env.TURFLINE_VIDEO,size}} : {}),
});
const page = await context.newPage(), errors = [], steps = [];
page.setDefaultTimeout(45000);
page.on("pageerror",e => errors.push(e.message));
page.on("console",m => { if (m.type() === "error") errors.push(m.text()); });
const find = s => page.locator(s).first(), tap = s => find(s).tap({timeout:6500});
const phase = s => find("body[data-phase=" + s + "]").waitFor();
const cell = i => tap('[data-cell="' + i + '"]');
const horse = n => tap("#horses button:nth-child(" + n + ")");
const result = async stage => {
  await phase("result");
  await find("#again:enabled").waitFor();
  const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)),tourKey);
  assert.equal(stored.stage,stage);
  return stored;
};
const again = async () => { await tap("#again"); await phase("plan"); };
const plan = async (i,n) => { await cell(i); await phase("run"); await horse(n); };
async function record(name) {
  await page.waitForTimeout(420);
  const data = await page.evaluate(() => {
    const el = id => document.getElementById(id), issues = [];
    for (const item of document.querySelectorAll("button:enabled,a,#order,#ladder,#notice,#ticker,#court")) {
      const r = item.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (r.left < -.1 || r.top < -.1 || r.right > innerWidth+.1 || r.bottom > innerHeight+.1 ||
          item.scrollWidth > item.clientWidth+2) issues.push([item.id,"bounds"]);
      if (item.matches("button:enabled,a")) {
        if (Math.min(r.width,r.height) < 43.99) issues.push([item.id,"size"]);
        for (const x of [.2,.5,.8]) for (const y of [.2,.5,.8])
          if (!item.contains(document.elementFromPoint(r.left+x*r.width,r.top+y*r.height)))
            issues.push([item.id,"occluded"]);
      }
    }
    return {phase:document.body.dataset.phase,stage:document.body.dataset.round,order:el("order").innerText,
      notice:el("notice").innerText,bibs:el("bibs").innerText,ladder:el("ladder").innerText,issues};
  });
  steps.push({name,...data});
  console.log(name,data.order.replaceAll("\n"," / "));
  if (shots) await page.screenshot({path:shots + "/" + name + ".jpg",quality:94,scale:"css"});
  assert.deepEqual(data.issues,[],name);
}

try {
  if (shots) await mkdir(shots,{recursive:true});
  // Fix only the draw. Real clock, taps and match outcomes drive the entire cup.
  await context.addInitScript(() => {
    if (!new URLSearchParams(location.search).has("cup")) return;
    const native = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = array => {
      if (!(array instanceof Uint32Array) || array.length !== 1) return native(array);
      array[0] = Number(sessionStorage.testDraw ?? 142);
      sessionStorage.testDraw = array[0]+1;
      return array;
    };
  });
  await page.goto(url + "grid.html");
  await phase("plan");
  await record("00-entry");
  await tap("#circuit");
  await phase("plan");
  await record("01-eagle");
  await plan(4,1);
  await record("02-choice");
  await horse(2);
  await record("03-swapped");
  assert.equal(await page.locator("#horses button:enabled").count(),0);
  await phase("plan");
  await plan(1,1);
  assert.equal(await page.locator("#board button:enabled").count(),0);
  assert.equal((await result(1)).defeats,0);
  await record("04-win");

  await page.reload();
  await phase("plan");
  assert.equal(await find("body").getAttribute("data-round"),"1");
  if (!env.TURFLINE_VIDEO) await page.setViewportSize(side);
  await record("05-wall");
  await plan(0,1);
  await phase("plan");
  await plan(3,2);
  await cell(6);
  assert.equal(await page.locator("#horses button:enabled").count(),0);
  await record("06-risk");
  await cell(6);
  assert.equal(await page.locator("#horses button:enabled").count(),1);
  await cell(6);
  assert.equal((await result(1)).defeats,1);
  await record("07-retry");

  await again();
  await page.setViewportSize(size);
  await plan(1,1);
  await phase("plan");
  await plan(3,2);
  await cell(6);
  await record("08-break");
  await result(2);
  await again();
  await record("09-night");
  await tap("#help");
  assert.match(await find("#rules").innerText(),/決賽例外/);
  await tap("#resume");
  await phase("plan");
  await plan(0,1);
  await phase("plan");
  await plan(3,1);
  await cell(6);
  await record("10-point");
  assert.deepEqual(await result(0),{stage:0,defeats:0,crowns:1,perfect:0,revision:4});
  await record("11-cup");
  await again();
  await record("12-defend");
  await tap("#home");
  await phase("plan");
  assert.equal(await find("#circuit").isVisible(),true);
  assert.equal(await page.evaluate(() => localStorage.getItem("turfline.grid-sprint.v1")),null);
  assert.deepEqual(errors,[]);
  console.log("Tour PASS",browser.version(),"swap, lock, reload, retry, championship, new cup and back");
} catch (error) {
  if (shots) await page.screenshot({path:shots + "/error.jpg",scale:"css"});
  throw error;
} finally {
  if (shots) await writeFile(shots + "/report.json",JSON.stringify({url,engine:browser.version(),errors,steps},null,2));
  const video = page.video();
  await context.close();
  if (video) await video.saveAs(shots + "/game.webm");
  await browser.close();
}
