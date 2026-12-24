import { advance, lockPick, pursuit, resultsHold } from "./pursuit.js";
import { horses } from "./data.js";
import { courseOval, LENGTH } from "./course.js";
import { photoFrame } from "./photo-finish.js";
import { icon } from "./icons.js";
import { raceAudio } from "./race-audio.js";

const $ = id => document.getElementById(id);
const buttons = [$("left"), $("right")], flags = [...$("progress").children];
const pad = i => String(i + 1).padStart(2,"0");
const mark = leg => leg.left ? leg.left + " 米牌" : "終點";
const create = () => pursuit(crypto.getRandomValues(new Uint32Array(1))[0]);
const text = (el, value) => { if (el.textContent !== String(value)) el.textContent = value; };
const audio = raceAudio(() => {});
let sound = true, reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
try {
  const pref = JSON.parse(localStorage.getItem("turfline-sound"));
  if (pref?.muted || pref?.effects === false) sound = false;
  const ui = JSON.parse(localStorage.getItem("turfline.interface"));
  reduced ||= ui?.motion === "off";
  if (ui?.size === "large") document.body.dataset.large = "";
} catch { /* Local settings are optional. */ }

let session = create(), view, frame, phase, lastLeg, lastStatus, justStarted;
const current = () => session.legs[session.index];
const total = () => session.legs.reduce((n, l) => n + (l.points ?? 0), 0);
const state = {
  cam:"chase", time:0, speed:1, visible:true, paused:true, reducedMotion:reduced, prepareDuel:true,
  selected: current().back,
  get ticketPartner() { return current().pair.find(i => i !== this.selected); },
  get oval() { return courseOval(session.race); },
  light:"dusk",
  courseFrame(dt) {
    if (phase === "playing" && !justStarted) advance(session, dt);
    justStarted = false;
    const leg = current();
    const changed = lastLeg !== leg;
    if (changed) {
      lastLeg = leg;
      this.selected = leg.back;
      view?.cut();
      showPair(leg);
    }
    frame = photoFrame(session.race, session.t);
    const metres = LENGTH - leg.left - Math.max(...leg.pair.map(i => frame.ds[i]));
    // Hold the last strides long enough to see the noses change order.
    this.speed = !reduced && session.t >= leg.close && metres < 17 && metres > -3 ? .55 : 1;
    if (phase === "playing") {
      if (changed) refresh();
      if (session.done) result();
      else if (sound) audio.step(session.race, this.selected, session.t, this.speed,
        session.legs.at(-1).end + resultsHold, false, frame, 1, false, this.cam, view.screenSeparation);
    }
    return frame;
  },
};

function indicator() {
  $("sound").innerHTML = icon(sound ? "speaker" : "muted");
  $("sound").setAttribute("aria-label", sound ? "關閉現場聲" : "開啟現場聲");
  $("sound").setAttribute("aria-pressed", String(sound));
}
async function mix() {
  try { await audio.setChannels(false, phase === "playing" && sound); }
  catch {
    sound = false;
    indicator();
    text($("announce"), "未能打開現場聲，仍然可以繼續遊玩。");
  }
}

function screen(next) {
  phase = document.body.dataset.phase = next;
  state.paused = phase !== "playing";
  justStarted = !state.paused;
  $("intro").hidden = !["loading","ready","failed"].includes(phase);
  $("launch").disabled = phase === "loading";
  $("readout").hidden = $("live").hidden = phase !== "playing";
  $("stopped").hidden = phase !== "paused";
  $("result").hidden = phase !== "result";
  $("sound").disabled = $("angle").disabled = !["ready","playing","paused"].includes(phase);
  $("pause").disabled = phase !== "playing";
  if (phase === "playing" || audio.active || phase === "paused" || phase === "failed" || phase === "result") mix();
  if (phase === "playing") {
    lastStatus = "";
    refresh();
    view.cut();
  }
}
function showPair(leg) {
  for (const [i, button] of buttons.entries()) {
    const horse = horses[leg.pair[i]];
    button.style.setProperty("--shirt", horse.color);
    text(button.querySelector("b"), pad(leg.pair[i]));
    text(button.querySelector("strong"), horse.name);
  }
  for (const [i, flag] of flags.entries()) {
    const l = session.legs[i];
    flag.dataset.state = i === session.index ? "active" : i > session.index ? "next" : l.points ? "hit" : "miss";
    text(flag, i < session.index ? "+" + l.points : l.left ? l.left + " M" : "終點");
  }
  lastStatus = "";
}

function margin(leg) {
  return leg.margin < .001 ? "少於 0.001 秒" : leg.margin.toFixed(3) + " 秒";
}

function refresh() {
  if (!frame || phase !== "playing") return;
  const leg = current(), selected = state.selected;
  const status = leg.points != null ? "settled" : leg.pick != null ? "locked" :
    session.t >= leg.close ? "expired" : "open";
  const left = Math.max(0, leg.close - session.t);
  const [a,b] = leg.pair;
  const gap = frame.ds[a] - frame.ds[b];
  const leader = gap >= 0 ? a : b;
  const distance = Math.max(0, Math.ceil(LENGTH - leg.left - frame.ds[leader]));
  const ratio = left / (leg.close - leg.open);
  if (lastStatus !== status) {
    lastStatus = $("live").dataset.status = status;
    for (const [i,button] of buttons.entries()) {
      button.disabled = status !== "open";
      button.setAttribute("aria-pressed", String(leg.pair[i] === leg.pick));
    }
    const verdict = leg.points ? "估中　+" + leg.points : leg.pick == null ? "未揀馬" : "未估中";
    const prompt = status === "open" ? "邊匹先到" + (leg.left ? " " : "") + mark(leg) + "？" :
      status === "settled" ? verdict : status === "locked" ? "已揀 " + pad(selected) + "　·　" + mark(leg) : "已截止　·　" + mark(leg);
    text($("question"),prompt);
    text($("announce"), status === "open" ? "第 " + (session.index+1) + " 關，" +
      horses[a].name + " 同 " + horses[b].name + "，" + prompt : prompt);
  }
  text($("focus"),pad(selected) + "　" + horses[selected].name);
  text($("speed"),Math.round(frame.speeds[selected] * 3.6));
  text($("points"),total());
  $("slow").hidden = state.speed === 1;
  for (const [i,button] of buttons.entries()) {
    const n = leg.pair[i];
    const place = Math.abs(gap)<.05 ? "並排" : n===leader ? "領先" : "落後";
    text(button.querySelector("small"),place + " · " + (frame.speeds[n]*3.6).toFixed(1) + " km/h");
  }
  const split = Math.abs(gap).toFixed(1) + " m";
  text($("value"),status === "open" ? "相差 " + split + "　·　餘 " + left.toFixed(1) + " 秒" :
    status === "settled" ? pad(leg.winner) + " 快 " + margin(leg) :
    pad(leader) + " 領先 " + split + "　·　尚餘 " + distance + " m");
  $("timer").firstElementChild.style.transform = "scaleX(" + ratio + ")";
  flags[session.index].style.setProperty("--run", (100*Math.min(1,(session.t-leg.open)/(leg.end-leg.open)))+"%");
}

function result() {
  const hits = session.legs.filter(leg => leg.points).length;
  screen("result");
  text($("summary"), (hits === 3 ? "三關全中" : "估中 " + hits + " 關") + "　" + total() + " 分");
  $("splits").replaceChildren(...session.legs.map(leg => {
    const li = document.createElement("li");
    for (const value of [mark(leg), leg.pick == null ? "未揀" : "揀 " + pad(leg.pick),
      pad(leg.winner) + " 快 " + margin(leg), "+" + leg.points]) {
      const span = document.createElement("span");
      span.textContent = value;
      li.append(span);
    }
    return li;
  }));
  $("again").focus({preventScroll:true});
}

function failed() {
  screen("failed");
  view?.stop();
  text($("brief"), "未能顯示 3D 馬場，可以重試或返回大堂。");
  text($("launch"), "重新載入");
}
async function open() {
  const [{ startStage }, { pursuitMarkers }] = await Promise.all([import("./stage.js"), import("./pursuit-markers.js")]);
  state.courseMarkers = pursuitMarkers();
  view = await startStage($("scene"), state, refresh);
  if (phase === "failed") return view.stop();
  text($("course"), state.oval.name + "　/　最後 450 米");
  text($("brief"), "兩匹之中，邊匹先到指定線？每關估中有 100 分，早揀最多加 50 分。");
  screen("ready");
}
$("scene").addEventListener("webglcontextlost", failed);
$("home").innerHTML = icon("back");
$("pause").innerHTML = icon("pause");
$("angle").innerHTML = icon("camera");
indicator();
$("launch").onclick = () => phase === "failed" ? location.reload() : screen("playing");
$("pause").onclick = () => screen("paused");
$("resume").onclick = () => screen("playing");
$("sound").onclick = () => {
  sound = !sound;
  indicator();
  if (phase === "playing") mix();
};
$("angle").onclick = () => {
  state.cam = state.cam === "chase" ? "duel" : "chase";
  const pair = state.cam === "duel";
  $("angle").innerHTML = icon(pair ? "focus" : "camera");
  $("angle").setAttribute("aria-label", pair ? "切換至貼地追拍" : "切換至雙駒鏡");
  $("angle").setAttribute("aria-pressed", String(pair));
  view.cut();
};
$("again").onclick = async () => {
  $("again").disabled = true;
  try {
    session = create();
    await view.setCourse(state.oval);
    if (phase !== "result") return;
    state.selected = current().back;
    lastLeg = current();
    showPair(current());
    frame = photoFrame(session.race,session.t);
    screen("playing");
  } catch { failed(); }
  finally { $("again").disabled = false; }
};
for (const [i, button] of buttons.entries()) button.onclick = () => {
  const n = current().pair[i];
  if (phase !== "playing" || !lockPick(session,n)) return;
  state.selected = n;
  refresh();
  view.cut();
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden && phase === "playing") screen("paused");
});
window.addEventListener("pagehide", () => {
  if (phase === "playing") screen("paused");
});
document.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
  if (phase === "playing" && event.key === "Escape") $("pause").click();
  else if (phase === "paused" && event.key === "Escape") $("resume").click();
  else if (phase === "playing" && (event.key === "1" || event.key === "2"))
    buttons[Number(event.key)-1].click();
});
screen("loading");
open().catch(failed);
