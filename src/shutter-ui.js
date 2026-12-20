import { courseOval, LENGTH } from "./course.js";
import { horses } from "./data.js";
import { readPhotoRace } from "./game-save.js";
import { photoFrame } from "./photo-finish.js";
import { distance } from "./race.js";
import { lightForRace } from "./race-light.js";
import { createShutter, matchShutterRace, shutterSeries } from "./shutter.js";
import { shutterEffects } from "./shutter-effects.js";
import { surfaceOf } from "./turf-surface.js";

const $ = id => document.getElementById(id);
const bestKey = "turfline.shutter.best";
const number = i => String(i+1).padStart(2,"0");
const margin = image => image.missed ? "錯過" : (image.cm === 0 ? "正中" :
  (image.cm < 0 ? "早 " : "遲 ") + Math.abs(image.cm) + " cm");

function best(score = 0) {
  try {
    const n = Number(localStorage.getItem(bestKey));
    const previous = Number.isInteger(n) && n >= 0 && n <= 3000 ? n : 0;
    if (score > previous) localStorage.setItem(bestKey,String(score));
    return { high:Math.max(previous,score), record:score>previous };
  } catch { return null; }
}

export async function mountShutter(fixed) {
  const stage = $("photo-stage"), scene = $("photo-scene"), map = $("photo-map");
  const ui = $("shutter-ui").content;
  stage.append(ui.querySelector(".shot-overlay"));
  document.querySelector(".photo-pad").replaceWith(ui);
  document.title = "Turfline ｜ 壓線快門";
  document.querySelector(".photo-board").setAttribute("aria-label","壓線快門");
  document.querySelector(".sub-header h1").textContent = "壓線快門";
  const subtitle = document.querySelector(".sub-header p");
  const action = $("shot-action"), compare = $("shot-compare");
  const effects = shutterEffects();
  const practice = location.hash.startsWith("#race");
  const ranked = !practice && fixed === null;
  try {
    const prefs = JSON.parse(localStorage.getItem("turfline.interface"));
    if (prefs?.motion === "off") document.body.dataset.motion = "off";
    if (prefs?.size === "large") document.body.dataset.touch = "large";
  } catch { /* Default sizing. */ }
  let series, index, shot, camera, pair, answers, view, summary, guide, ready;
  let diagram, raf, previous, lastAction = -Infinity;
  const cursor = () => guide ? shot.crossing : answers[index]?.time ?? camera.cursor;
  function advance(dt) {
    if (!camera.running) return;
    camera.draw(dt);
    if (camera.result) queueMicrotask(reveal);
  }
  const state = {
    cam:"line", shutter:true, visible:true, time:0, speed:1,
    onShutterFrame: capturePrint,
    get staticPose() { return !camera.running; },
    get paused() { return !camera.running; },
    get selected() { return shot.target; },
    get photoPair() { return pair; },
    get finishReview() { return { other:shot.other }; },
    get oval() { return courseOval(shot.race); },
    get light() { return lightForRace(shot.race.number); },
    get wet() { return surfaceOf(shot.race).id === "wet"; },
    courseFrame(dt) {
      advance(dt);
      return photoFrame(shot.race,cursor());
    },
  };

  // The diagram and the camera share the same clock and centreline distances.
  function paint() {
    if (!diagram || !shot) return;
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio || 1,2);
    if (map.width !== Math.round(w*ratio) || map.height !== Math.round(h*ratio)) {
      map.width = Math.round(w*ratio);
      map.height = Math.round(h*ratio);
    }
    const line = .65*w, scale = Math.min(w/8.3,h/4.5);
    const ctx = diagram;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.fillStyle = "#143435";ctx.fillRect(0,0,w,h);
    for (let m=-8;m<6;m++) {
      ctx.fillStyle = m%2 ? "#fff1" : "#153d381a";
      ctx.fillRect(line+scale*m,0,scale,h);
    }
    for (const [lane,i] of pair.entries()) {
      const x = line+(distance(shot.race.plan[i],cursor())-LENGTH)*scale;
      const y = h*(lane ? .67 : .39), s = Math.min(1.4,w/320,h/210);
      ctx.fillStyle = "#ffffff30";ctx.fillRect(0,y-1,w,1);
      ctx.save();ctx.translate(x,y);ctx.scale(s,s);
      ctx.fillStyle = horses[i].color;
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-14,-17);ctx.lineTo(-69,-17);
      ctx.lineTo(-69,17);ctx.lineTo(-14,17);ctx.closePath();ctx.fill();
      ctx.fillStyle = "#071b1c";ctx.font = "bold 19px system-ui";ctx.textAlign = "center";
      ctx.fillText(number(i),-40,7);ctx.restore();
      if (!lane) {
        $("finish-nose").style.left = x+"px";
        $("finish-nose").style.top = y+"px";
      }
    }
    capturePrint(map);
  }
  // Copy the actual still once, before WebGL discards its drawing buffer.
  // No recorder or per-frame readback during a run.
  function capturePrint(source) {
    const image = answers[index];
    if (guide || !image || image.missed || image.print) return;
    const print = document.createElement("canvas");
    print.width = 240;
    print.height = 144;
    print.setAttribute("aria-hidden","true");
    const width = Math.min(source.width,source.height*5/3), height = width*3/5;
    const left = Math.min(source.width-width,source.width*.65-width*.6);
    const ctx = print.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(source,left,(source.height-height)/2,width,height,0,0,240,144);
    image.print = print;
    $("shot-roll").children[index].firstElementChild.prepend(print);
  }
  function drawMap(now) {
    if (!camera.running || document.hidden) return;
    advance(previous == null ? 0 : (now-previous)/1000);
    previous = now;
    paint();
    if (camera.running) raf = requestAnimationFrame(drawMap);
  }
  function fallback() {
    if (diagram) return;
    view?.stop();
    view = null;
    scene.hidden = true;
    map.hidden = false;
    stage.dataset.render = "2d";
    $("tracking-mark").hidden = $("rival-mark").hidden = true;
    $("finish-guide").hidden = $("finish-nose").hidden = false;
    $("finish-guide").style.left = "65%";
    diagram = map.getContext("2d");
    new ResizeObserver(paint).observe(stage);
    paint();
  }
  function redraw() {
    view?.cut();
    paint();
  }
  function message(title,tip,label) {
    $("shot-title").textContent = title;
    $("shot-tip").textContent = tip;
    $("shot-action-label").textContent = label;
  }
  function scorecard() {
    const total = answers.reduce((sum,im)=>sum+im.score,0);
    $("shot-count").textContent = practice ? "賽後練習 · R"+String(shot.race.number).padStart(2,"0") :
      (fixed !== null ? "試拍" : "第 "+(index+1)+"／3 鏡") + "　"+total+" 分";
    if (ranked) {
      const data = best(summary ? total : 0);
      $("shot-best").textContent = !data ? "本頁有效" : data.record ? "新紀錄！" : "最佳 "+data.high;
    } else $("shot-best").textContent = "不計紀錄";
    $("shot-roll").replaceChildren(...series.map((s,i)=>{
      const image = answers[i], item = document.createElement("li");
      const selectable = summary && !practice;
      const face = document.createElement(selectable ? "button" : "div");
      if (selectable) {
        face.type = "button";
        face.setAttribute("aria-label","重睇第 "+(i+1)+" 鏡，"+margin(image)+"，"+image.score+" 分");
        face.onclick = () => review(i);
      }
      if (i === index) item.setAttribute("aria-current","step");
      const title = document.createElement("strong"), info = document.createElement("span");
      title.textContent = image ? image.score+" 分" : number(i)+"　"+s.rate.toFixed(2)+"×";
      info.textContent = image ? margin(image) : (i===index ? "目標 "+number(s.target)+" 號" : "未開鏡");
      if (image?.print) face.append(image.print);
      face.append(title,info);
      item.append(face);
      return item;
    }));
    return total;
  }
  async function review(i) {
    if (!ready || !summary || i === index) return;
    ready = false;
    action.disabled = compare.disabled = true;
    index = i;
    shot = series[i];
    pair = [shot.target,shot.other];
    guide = false;
    compare.setAttribute("aria-pressed","false");
    compare.textContent = "正確壓線";
    $("photo-loading").hidden = false;
    try { await view?.setCourse(state.oval); } catch { fallback(); }
    identify();
    const image = answers[i];
    $("shot-stamp").textContent = image.missed ? "錯過快門" : "我影嘅";
    const total = answers.reduce((sum,im)=>sum+im.score,0);
    $("shot-count").textContent = (fixed !== null ? "試拍" : "第 "+(i+1)+"／3 鏡") + "　"+total+" 分";
    for (const [n,item] of [...$("shot-roll").children].entries()) {
      if (i === n) item.setAttribute("aria-current","step");
      else item.removeAttribute("aria-current");
    }
    $("shot-tip").textContent = "第 "+(i+1)+" 鏡 · "+margin(image)+" · "+image.score+" 分";
    redraw();
    $("photo-loading").hidden = true;
    action.disabled = compare.disabled = false;
    ready = true;
  }
  function identify() {
    const horse = horses[shot.target];
    $("shot-bib").textContent = number(shot.target);
    $("shot-bib").style.backgroundColor = horse.color;
    $("shot-name").textContent = horse.name;
    $("shot-rate").textContent = shot.rate.toFixed(2)+"×";
  }
  function pose(hint) {
    stage.dataset.shutter = "ready";
    $("shot-stamp").textContent = "準備";
    message("捉緊馬鼻碰線一刻",hint || "睇住光圈，碰到終點線就撳快門。","開鏡");
    redraw();
  }
  function interrupt() {
    if (!camera?.cancel()) return;
    effects.cancel();
    cancelAnimationFrame(raf);
    pose("鏡頭已暫停，重新開鏡唔扣分。");
  }
  async function present() {
    action.disabled = true;
    ready = guide = summary = false;
    compare.hidden = true;
    compare.setAttribute("aria-pressed","false");
    shot = series[index];
    pair = [shot.target,shot.other];
    camera = createShutter(shot);
    $("photo-loading").hidden = false;
    identify();
    scorecard();
    pose();
    try {
      if (view) await view.setCourse(state.oval);
      else if (!diagram) {
        const { startStage } = await import("./stage.js");
        view = await startStage(scene,state,()=>{});
        if (diagram) { view.stop(); view = null; }
        else stage.dataset.render = "3d";
      }
    } catch { fallback(); }
    identify();
    redraw();
    $("photo-loading").hidden = true;
    ready = true;
    action.disabled = false;
  }
  function start() {
    if (!ready || document.hidden || !camera.start()) return;
    effects.focus();
    stage.dataset.shutter = "running";
    $("shot-stamp").textContent = "追焦";
    message("睇準 "+number(shot.target)+" 號馬鼻","碰線就撳快門，或者直接點畫面。","快門");
    previous = null;
    if (diagram) raf = requestAnimationFrame(drawMap);
    else view.cut();
  }
  function reveal() {
    const image = camera.result;
    if (!image || answers[index]) return;
    answers.push(image);
    summary = answers.length === series.length;
    stage.dataset.shutter = "result";
    const total = scorecard();
    if (image.missed) effects.cancel();
    else effects.capture(image.score,summary);
    $("shot-stamp").textContent = image.missed ? "錯過快門" : "我影嘅";
    compare.hidden = false;
    compare.textContent = "正確壓線";
    const main = image.missed ? "錯過咗" : margin(image)+"　+"+image.score;
    const detail = image.missed ? "下次喺馬鼻碰線嗰刻撳快門。" :
      image.score>=800 ? "靚相！睇吓同正確壓線差幾多。" : image.cm<0 ? "下次等多一陣先撳。" : "下次早少少撳。";
    message(summary && !practice ? "三鏡合計　"+total+" 分" : main,
      summary && !practice ? "尾鏡 "+margin(image)+" · 撳上面三格重睇。" : detail, summary ? "再試一次" : "下一鏡");
    lastAction = performance.now();
    redraw();
  }
  function take() {
    if (camera.take()) reveal();
  }
  function press() {
    if (!ready || performance.now()-lastAction<260) return;
    if (camera.running) return take();
    lastAction = performance.now();
    if (!camera.result) start();
    else if (summary) begin();
    else { index++; present(); }
  }
  compare.onclick = () => {
    guide = !guide;
    compare.setAttribute("aria-pressed",String(guide));
    const own = answers[index].missed ? "錯過一刻" : "我影嘅";
    compare.textContent = guide ? own : "正確壓線";
    $("shot-stamp").textContent = guide ? "正確壓線" : own;
    redraw();
  };
  // A long press can release after the result appears. Ignore its synthetic
  // click without blocking an assistive click or the next pointer press.
  let held = false;
  action.onclick = event => {
    if (!held || !event.detail) press();
    held = false;
  };
  function trigger(event) {
    held = false;
    if (!camera?.running || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    held = true;
    take();
  }
  action.addEventListener("pointerdown",trigger);
  stage.addEventListener("pointerdown",trigger);
  document.addEventListener("keydown",event=>{
    if (event.code !== "Space" || !camera || event.target.closest("a,button:not(#shot-action)")) return;
    event.preventDefault();
    if (!event.repeat) press();
  });
  document.addEventListener("visibilitychange",()=>{ if (document.hidden) interrupt(); });
  window.addEventListener("pagehide",interrupt);
  window.addEventListener("resize",interrupt);
  scene.addEventListener("webglcontextlost",()=>{
    interrupt();fallback();identify();
  });
  let saved;
  async function begin() {
    series = saved ? [saved] : shutterSeries(fixed ?? crypto.getRandomValues(new Uint32Array(1))[0]);
    index = 0;
    answers = [];
    await present();
  }
  subtitle.textContent = practice ? "重拍今場 · 唔影響派彩" : "三鏡挑戰　滿分 3,000";
  if (practice) {
    const back = document.querySelector(".back-link");
    back.href = "./#race";
    back.setAttribute("aria-label","返回馬場");
    try { saved = matchShutterRace(await readPhotoRace(),location.hash); } catch { /* Unavailable save. */ }
    if (!saved) {
      $("photo-loading").textContent = "搵唔到呢場已結算嘅賽事。";
      message("呢場已經唔再開放","可以返馬場揀最新賽果，或者開一局三鏡挑戰。","三鏡挑戰");
      action.onclick = () => location.replace("./photo.html?mode=shutter");
      action.disabled = false;
      return;
    }
  }
  await begin();
}
