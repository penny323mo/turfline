import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

const env = process.env, url = env.TURFLINE_URL ?? "http://127.0.0.1:4174/";
const shots = env.TURFLINE_SHOTS;
const browser = env.TURFLINE_ENGINE === "webkit" ? await webkit.launch() : await chromium.launch({
  channel:process.platform === "darwin" ? "chrome" : undefined, args:["--enable-unsafe-swiftshader"],
});
const context = await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2});
const page = await context.newPage(), errors = [], steps = [];
page.setDefaultTimeout(45000);
page.on("pageerror",e => errors.push(e.message));
page.on("console",m => { if (m.type() === "error") errors.push(m.text()); });
const first = selector => page.locator(selector).first();
const tap = s => first(s).tap();
const phase = name => first("body[data-phase=" + name + "]").waitFor();
const cell = i => tap('[data-cell="' + i + '"]');
const bib = i => page.locator("#horses button").filter({hasText:i}).tap();
async function save() {
  const data = await context.storageState({indexedDB:true});
  const db = data.origins.flatMap(o => o.indexedDB ?? []).find(d => d.name === "turfline-arcade");
  assert.equal(db.version,14);
  return db.stores.find(s => s.name === "save").records.find(r => r.key === "player").value;
}
async function record(name) {
  const data = await page.evaluate(() => {
    const hits = [...document.querySelectorAll("button:enabled,a")].flatMap(button => {
      const r = button.getBoundingClientRect();
      if (!r.width || !r.height) return [];
      const visible = r.left >= 0 && r.top >= 0 && r.right <= innerWidth+.1 && r.bottom <= innerHeight+.1;
      let n = 0;
      for (const x of [.2,.5,.8]) for (const y of [.2,.5,.8])
        if (button.contains(document.elementFromPoint(r.left+r.width*x,r.top+r.height*y))) n++;
      return [{id:button.id || button.dataset.cell || button.innerText,visible,n,w:r.width,h:r.height}];
    });
    return {phase:document.body.dataset.phase,hits,order:document.getElementById("order").innerText,
      cells:[...document.querySelectorAll("[data-cell]")].map(b => +b.dataset.side)};
  });
  steps.push({name,...data});
  if (shots) await page.screenshot({path:shots + "/" + name + ".jpg",quality:93,scale:"css"});
  for (const hit of data.hits)
    assert.ok(hit.visible && hit.n === 9 && Math.min(hit.w,hit.h)>=44,name + " " + JSON.stringify(hit));
  return data;
}

try {
  if (shots) await mkdir(shots,{recursive:true});
  // Seed just the exhibitions, with a damaged preference and one failed write.
  await context.addInitScript(value => {
    if (!location.pathname.endsWith("/grid.html")) return;
    const native = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = a => a instanceof Uint32Array && a.length === 1 ? (a[0]=value++,a) : native(a);
    localStorage.setItem("turfline.grid-sprint.v1",JSON.stringify({best:4,streak:1}));
    localStorage.setItem("turfline.interface","bad");
    const write = Storage.prototype.setItem;
    let full = true;
    Storage.prototype.setItem = function(key,data) {
      if (key === "turfline.grid-sprint.v1" && full) {
        full = false;
        throw new DOMException("Full","QuotaExceededError");
      }
      return write.call(this,key,data);
    };
  },142);
  await page.goto(url);
  await first("#cup-entry").waitFor();
  const before = await save();
  await tap("#sprint-link");
  await phase("plan");
  assert.deepEqual((await record("01-plan")).cells,[0,0,0,0,0,0,2,1,0]);
  await cell(4);
  await phase("run");
  await tap("#pause");
  await phase("paused");
  const clock = await first("#distance").textContent();
  await page.waitForTimeout(350);
  assert.equal(await first("#distance").textContent(),clock);
  await tap("#resume");
  await phase("run");
  await bib("04");
  await first("#board[data-ahead]").waitFor();
  await record("02-live");
  await phase("plan");
  assert.deepEqual((await record("03-block")).cells,[0,2,0,0,1,0,2,1,0]);
  await cell(3);
  await bib("01");
  await cell(5);
  await cell(5);
  assert.equal(await page.locator('[data-aim="extra"]').count(),0);
  await cell(5);
  await record("04-double");
  await phase("result");
  assert.deepEqual((await record("05-line")).cells,[0,2,0,1,1,1,2,1,0]);
  assert.ok(await first("#strike").isVisible());
  assert.match(await first("#notice").innerText(),/未能儲存/);
  await tap("#again");
  await phase("plan");
  await page.setViewportSize({width:568,height:320});
  await record("06-side");
  await cell(4);
  await bib("01");
  await phase("plan");
  await cell(1);
  await bib("06");
  await phase("reply");
  await record("07-reply");
  await cell(2);
  await phase("plan");
  assert.match(await first("#notice").innerText(),/補位完成/);
  await cell(3);
  await bib("05");
  await phase("result");
  const end = await record("08-finish");
  assert.deepEqual(end.cells,[2,2,1,1,1,2,0,2,1]);
  assert.match(end.order,/估中次數決勝/);
  assert.match(end.order,/3 連勝/);
  assert.doesNotMatch(await first("#notice").innerText(),/未能儲存/);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("turfline.grid-sprint.v1"))),
    {streak:3,best:4});
  assert.equal(await first("#strike").isVisible(),false);
  assert.deepEqual(await save(),before);
  await page.evaluate(() => localStorage.removeItem("turfline.interface"));
  await tap("#home");
  await first("#cup-entry").waitFor();
  assert.deepEqual(await save(),before);
  assert.deepEqual(errors,[]);
  console.log("Grid sprint PASS",browser.version(),"pause, double, reply, three calls, streak recovery and main save");
} finally {
  if (shots) await writeFile(shots + "/report.json",JSON.stringify({errors,steps},null,2));
  await browser.close();
}
