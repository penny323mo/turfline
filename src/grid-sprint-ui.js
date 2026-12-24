import { sprint, threats, canDouble, playCell, chooseRunner, tickSprint } from "./grid-sprint.js";
import { momentum, changeLimit } from "./pursuit.js";
import { pairLabels } from "./pursuit-bibs.js";
import { horses } from "./data.js";
import { courseOval, LENGTH } from "./course.js";
import { photoFrame } from "./photo-finish.js";
import { icon } from "./icons.js";
import { raceAudio } from "./race-audio.js";

const $ = id => document.getElementById(id);
const text = (node,v) => { if (node.textContent !== v) node.textContent = v; };
const tag = i => String(i+1).padStart(2,"0");
const mark = l => l.left ? l.left + " 米牌" : "終點";
const create = () => sprint(crypto.getRandomValues(new Uint32Array(1))[0]);
const buttons = [...$("horses").children], labels = [...$("bibs").children];
const rules = $("rules"), audio = raceAudio(() => {});
const statsKey = "turfline.grid-sprint.v1";
let sound = true, reduced = matchMedia("(prefers-reduced-motion:reduce)").matches;
function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
}
const pref = read("turfline-sound"), ui = read("turfline.interface"), stats = read(statsKey);
if (pref?.muted || pref?.effects === false) sound = false;
if (ui?.size === "large") document.body.dataset.large = "";
reduced ||= ui?.motion === "off";
let best = 0, streak = 0, saved = true;
if (Number.isSafeInteger(stats?.streak) && stats.streak >= 0 &&
    Number.isSafeInteger(stats.best) && stats.best >= stats.streak) ({best,streak} = stats);
document.body.toggleAttribute("data-reduced",reduced);

let match = create(), view, frame, failed, loading = true, manual, startFrame, previous;
const leg = () => match.legs[match.index];
const visibleLeg = () => match.phase === "run" ? leg() : match.last ?? leg();
const board = Array.from({length:9},(_,i) => {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.cell = i;
  b.disabled = true;
  b.onclick = () => move(i);
  $("board").append(b);
  return b;
});

const state = {
  cam:"chase", time:0, speed:1, visible:true, paused:true, reducedMotion:reduced,
  prepareDuel:true, directDuel:true, pairChase:true, light:"dusk", selected:leg().back,
  get oval() { return courseOval(match.race); },
  get ticketPartner() { return visibleLeg().pair.find(i => i !== this.selected); },
  onPairFrame:pairLabels((w,h) => ({left:26,right:w-26,top:76,bottom:h-64})),
  courseFrame(dt) {
    const racing = match.phase === "run" && !this.paused;
    if (racing && !startFrame) tickSprint(match,dt);
    startFrame = false;
    frame = photoFrame(match.race,match.t);
    const l = visibleLeg(), left = metres(l);
    this.speed = !reduced && left < 17 ? .55 : 1;
    const cam = manual ?? (!reduced && left <= 45 ? "duel" : "chase");
    if (cam !== this.cam) {
      this.cam = cam;
      $("angle").setAttribute("aria-pressed",String(cam === "duel"));
    }
    if (racing && match.phase !== "run") crossed();
    else if (racing && sound) audio.step(match.race,this.selected,match.t,this.speed,
      l.end,false,frame,1,false,cam,view.screenSeparation);
    return frame;
  },
};

function metres(l) {
  return Math.max(0,LENGTH - l.left - Math.max(...l.pair.map(i => frame.ds[i])));
}
function indicator() {
  $("sound").innerHTML = icon(sound ? "speaker" : "muted");
  $("sound").setAttribute("aria-pressed",String(sound));
  $("sound").setAttribute("aria-label",sound ? "關閉現場聲" : "開啟現場聲");
}
async function mix() {
  try { await audio.setChannels(false,sound && !rules.open && !failed); }
  catch { sound = false; indicator(); }
}
function silenceRace() {
  if (audio.active) audio.step(match.race,state.selected,match.t,0,0,false,frame);
}
function crossed() {
  state.paused = true;
  silenceRace();
  if (match.done) {
    streak = match.result.winner === 1 ? streak+1 : 0;
    best = Math.max(best,streak);
    try {
      localStorage.setItem(statsKey,JSON.stringify({streak,best}));
      saved = true;
    }
    catch { saved = false; }
  }
  if (sound) audio.grid(match.done ? match.result.winner === 1 ? "victory" : "loss" :
    match.last.hit ? "claim" : "loss");
  draw();
}
function move(i) {
  if (loading || failed || rules.open) return;
  const before = match.phase;
  if (!playCell(match,i)) return;
  if (before === "plan") {
    manual = null;
    state.selected = leg().back;
    state.speed = 1;
    frame = photoFrame(match.race,match.t);
    startFrame = true;
    state.paused = false;
    mix();
    view.cut();
  } else if (before === "reply" && match.done) return crossed();
  else if (sound) audio.grid(before === "reply" ? "claim" : leg().extra == null ? "withdraw" : "counter");
  draw();
}

function drawBoard() {
  const l = leg(), moving = match.phase === "run", extra = canDouble(match);
  const win = threats(match.cells,1), block = threats(match.cells,2);
  const preview = match.cells.slice();
  if (extra) preview[l.target] = 1;
  const combos = extra ? threats(preview,1) : [];
  delete $("board").dataset.ahead;
  for (const [i,b] of board.entries()) {
    const side = match.cells[i], target = moving && i === l.target, second = moving && i === l.extra;
    b.disabled = loading || failed || match.done || !!side || moving && (!extra || target);
    b.toggleAttribute("data-new",!!side && b.dataset.side === "0");
    b.dataset.side = side;
    text(b,side ? "" : String(i+1));
    if (target || second) b.dataset.aim = target ? "target" : "extra";
    else delete b.dataset.aim;
    const hint = win.includes(i) ? "win" : block.includes(i) ? "block" : "";
    if (combos.includes(i) && !second) b.dataset.hint = "win";
    else if (hint && !moving && !b.disabled) b.dataset.hint = hint;
    else delete b.dataset.hint;
    const role = side ? side === 1 ? "你" : "對手" : target ? "目標" : second ?
      (extra ? "取消雙押" : "已雙押") : extra ? "雙押" : hint === "win" ? "連線" : hint ? "阻截" : "空格";
    b.setAttribute("aria-label","第 " + (i+1) + " 格，" + role);
  }
  const line = match.result?.line, strike = $("strike");
  strike.toggleAttribute("hidden",!line?.length);
  if (line?.length) {
    const pos = i => (i%3*100+50) + "," + (Math.floor(i/3)*100+50);
    strike.querySelector("path").setAttribute("d","M" + pos(line[0]) + " L" + pos(line[2]));
    strike.style.color = match.result.winner === 1 ? "var(--mint)" : "var(--hot)";
  }
  if (extra) {
    if (win.includes(l.target) || combos.includes(l.extra)) return "估中即連線";
    return combos.length ? "加押 " + (combos[0]+1) + " 可連線" : "";
  }
  return win.length ? "第 " + (win[0]+1) + " 格可連線" :
    block.length ? "小心對手連第 " + (block[0]+1) + " 格" : "";
}

function prompt(step,action,tip,power = "") {
  text($("step"),step);
  text($("action"),action);
  text($("tip"),tip);
  text($("power"),power);
  $("power").hidden = !power;
}
function notice(first,second) {
  text($("notice").firstElementChild,first);
  text($("notice").lastElementChild,second);
}
function resultText(l) {
  const won = tag(l.winner) + " 先到";
  const claim = l.extra != null ? [l.target+1,l.extra+1].join("、") : l.target+1;
  const outcome = (l.hit ? "你搶 " : "對手搶 ") + claim;
  return won + " · " + outcome + (l.reply == null ? "" : (l.hit ? "，對手 " : "，你補 ") + (l.reply+1));
}
function status() {
  const l = leg();
  return match.phase !== "run" ? match.phase : l.pick == null ?
    match.t < l.close ? "open" : "miss" : canDouble(match) ? "double" : "locked";
}

function draw() {
  const { phase, last, hits, result, index } = match;
  const active = phase === "run", l = leg(), live = visibleLeg();
  document.body.dataset.phase = rules.open ? "paused" : phase;
  document.body.dataset.status = previous = status();
  $("pause").hidden = !active;
  $("help").hidden = active;
  $("horses").hidden = !active;
  $("notice").hidden = active;
  $("again").hidden = !match.done;
  const hint = drawBoard();
  for (const [i,b] of [...$("legs").children].entries()) {
    const item = match.legs[i];
    b.dataset.status = item.hit != null ? item.hit ? "won" : "lost" : index === i ? "current" : "";
    const name = i === 2 ? "終點" : item.left + " M";
    text(b,(item.hit == null ? "" : item.hit ? "✓ " : "× ") + name);
  }
  const tracking = [state.selected,state.ticketPartner];
  labels.forEach((el,i) => el.toggleAttribute("data-picked",tracking[i] === live.pick));
  text($("station"),active ? mark(l) : last ? mark(last) : "TURFLINE");
  if (!active) {
    $("tape").firstElementChild.style.transform = "scaleX(0)";
    text($("distance"),last ? tag(last.winner) + " 先到" : "最後 450 米");
    text($("delta"),last ? (last.margin < .001 ? "<0.001" : last.margin.toFixed(3)) + " 秒" : state.oval.name);
    if (match.done) {
      const won = result.winner === 1, line = result.line;
      prompt(line.length ? "三格連線" : "估中次數決勝",won ? "你贏咗！" : "對手勝出",
        line.length ? line.map(i => i+1).join(" － ") : "你 " + hits + "　對手 " + (3-hits),
        streak + " 連勝 · 最佳 " + best);
      notice(resultText(last),saved ? "估中 " + hits + " / " + (index+1) + " 段" : "今次紀錄未能儲存");
    } else if (phase === "reply") {
      prompt(last.pick == null ? "揀馬超時" : "失去第 " + (l.target+1) + " 格","補一格",
        hint || "點另一個空格補位，連線照贏。","補位唔使估馬");
      notice(resultText(last),"輪到你落一子");
    } else {
      prompt("第 " + (index+1) + " 段 · " + mark(l),"點空格開跑",hint || "估中搶走呢格，先連三格就贏。",
        match.doubled ? "雙押已用" : index ? "可雙押一次" : "");
      if (last) notice(resultText(last),last.tactic ? "對手" + last.tactic + " · 輪到你揀目標" :
        last.extra != null ? "雙押結算 · 下一段" : "補位完成 · 輪到你揀目標");
      else notice("你執綠圈，對手執紅叉",streak ? "挑戰 " + (streak+1) + " 連勝" : "三段無人連線，估中兩段就贏。");
    }
    return;
  }
  for (const [i,b] of buttons.entries()) {
    const horse = horses[l.pair[i]];
    b.disabled = previous !== "open";
    b.setAttribute("aria-pressed",String(l.pick === l.pair[i]));
    b.style.setProperty("--silk",horse.color);
    text(b.firstElementChild,tag(l.pair[i]));
    text(b.querySelector("strong"),horse.name);
  }
  const aim = "爭第 " + (l.target+1) + " 格";
  if (previous === "open") prompt(aim,"邊匹先到？","點下面馬號，估邊匹先到" + mark(l) + "。");
  else if (previous === "miss") prompt(aim,"未揀到馬","對手搶格後，你有一次補位。");
  else if (previous === "double") prompt("已揀 " + tag(l.pick) + " 號",l.extra == null ? "雙押一格？" : "押 " + (l.target+1) + "、" + (l.extra+1),
    l.extra == null ? "再點一格，兩格同輸贏。" : "點橙格取消，估錯失兩格。",
    (hint ? hint + " · " : "") + changeLimit + " 米截止");
  else prompt(aim,tag(l.pick) + " 號",l.extra == null ? "先到就搶格" : "雙押鎖定 · 兩格同輸贏");
  refresh();
}

function refresh() {
  if (!frame || match.phase !== "run" || state.paused) return;
  if (status() !== previous) return draw();
  const l = leg(), [a,b] = l.pair;
  const gap = frame.ds[a]-frame.ds[b], ahead = gap >= 0 ? a : b;
  const m = momentum(match.race.plan,l.pair,match.t);
  text($("distance"),"餘 " + Math.ceil(metres(l)) + " 米");
  text($("delta"),Math.abs(gap)<.05 ? "並排" : tag(ahead) + " 領先 " + Math.abs(gap).toFixed(1) + " 米");
  const left = Math.max(0,l.close-match.t);
  $("tape").toggleAttribute("data-late",left<2);
  $("tape").firstElementChild.style.transform = "scaleX(" + left/(l.close-l.open) + ")";
  if (previous === "open") text($("step"),"搶 " + (l.target+1) + " 格 · " + left.toFixed(1) + " 秒");
  if (l.pick != null) {
    const side = Math.abs(gap)<.05 ? "level" : ahead === l.pick ? "you" : "rival";
    if ($("board").dataset.ahead !== side) {
      $("board").dataset.ahead = side;
      const call = side === "level" ? "並排" : side === "you" ? "暫領" : "落後";
      text($("step"),tag(l.pick) + " 號 · " + call);
      if (previous === "locked") {
        text($("action"),side === "level" ? "爭持中" : side === "you" ? "你暫佔" : "對手暫佔");
        text($("tip"),(l.extra == null ? "第 " + (l.target+1) + " 格" :
          "雙押 " + (l.target+1) + "、" + (l.extra+1)) + " · " + mark(l) + " 定勝負");
      }
    }
  }
  for (const [i,button] of buttons.entries()) {
    const runner = l.pair[i], faster = m.runner === runner;
    text(button.querySelector("small"),Math.round(frame.speeds[runner]*3.6) + " km/h" +
      (m.gain < .08 ? "" : faster ? m.closing ? " 追緊" : " 拉開" : ""));
  }
}
buttons.forEach((b,i) => b.onclick = () => {
  if (rules.open || !chooseRunner(match,leg().pair[i])) return;
  if (sound) audio.cue();
  draw();
});

function pause() {
  if (rules.open || failed || loading) return;
  state.paused = true;
  silenceRace();
  document.body.dataset.phase = "paused";
  const live = match.phase === "run";
  text($("rule-title"),live ? "已暫停" : "九格快戰");
  text($("resume"),live ? "繼續比賽" : "明白");
  rules.showModal();
  rules.scrollTop = 0;
}
rules.onclose = () => {
  if (failed || document.hidden && match.phase === "run") return;
  if (match.phase === "run") {
    startFrame = true;
    state.paused = false;
    view.cut();
    mix();
  }
  draw();
};
$("resume").onclick = () => rules.close();
$("help").onclick = $("pause").onclick = pause;
document.addEventListener("visibilitychange",() => {
  if (document.hidden && match.phase === "run") pause();
});
$("home").innerHTML = icon("back");
$("angle").innerHTML = icon("camera");
$("help").innerHTML = icon("help");
$("pause").innerHTML = icon("pause");
$("angle").onclick = () => {
  manual = state.cam === "chase" ? "duel" : "chase";
  view?.cut();
};
$("sound").onclick = () => {
  sound = !sound;
  indicator();
  if (match.phase === "run" || audio.active) mix();
};
indicator();
function fail() {
  failed = true;
  state.paused = true;
  view?.stop();
  mix();
  rules.close();
  document.body.dataset.phase = "failed";
  prompt("載入中斷","未能開啟馬場","請重試，或返回大堂。");
  $("again").hidden = false;
  text($("again"),"重新載入");
  $("notice").hidden = $("horses").hidden = $("pause").hidden = true;
  board.forEach(b => b.disabled = true);
}
$("scene").addEventListener("webglcontextlost",fail);
$("again").onclick = async () => {
  if (failed) return location.reload();
  if (loading || !match.done) return;
  loading = true;
  $("again").disabled = true;
  try {
    const fresh = create();
    await view.setCourse(courseOval(fresh.race));
    if (failed) return;
    match = fresh;
    state.selected = leg().back;
    manual = null;
    view.cut();
    loading = false;
    draw();
  } catch { fail(); }
  finally { $("again").disabled = false; }
};
async function open() {
  const [{startStage},{pursuitMarkers}] = await Promise.all([import("./stage.js"),import("./pursuit-markers.js")]);
  state.courseMarkers = pursuitMarkers();
  view = await startStage($("scene"),state,refresh);
  if (failed) return view.stop();
  loading = false;
  draw();
}
open().catch(fail);
