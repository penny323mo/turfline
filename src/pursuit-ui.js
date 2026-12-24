import { advance, lockPick, pursuit, resultsHold, changePick, canChange, momentum, changeLimit } from "./pursuit.js";
import { replayLeg } from "./pursuit-review.js";
import { trackBibs } from "./pursuit-bibs.js";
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

let session = create(), view, frame, phase, lastLeg, lastStatus, justStarted, manualCam, review;
const current = () => session.legs[session.index];
const total = () => session.legs.reduce((n, l) => n + (l.points ?? 0), 0);
const state = {
  cam:"chase", time:0, speed:1, visible:true, paused:true, reducedMotion:reduced, prepareDuel:true,
  selected: current().back,
  get photoPair() { return review?.leg.pair; },
  get ticketPartner() { return (this.photoPair ?? current().pair).find(i => i !== this.selected); },
  get directDuel() { return !!review || !manualCam; },
  onPairFrame: trackBibs(),
  get oval() { return courseOval(session.race); },
  light:"dusk",
  courseFrame(dt) {
    if (review) return photoFrame(session.race, review.step(dt));
    if (phase === "playing" && !justStarted) advance(session, dt);
    justStarted = false;
    const leg = current();
    const changed = lastLeg !== leg;
    if (changed) {
      manualCam = null;
      lastLeg = leg;
      this.selected = leg.back;
      view?.cut();
      showPair(leg);
    }
    frame = photoFrame(session.race, session.t);
    const metres = LENGTH - leg.left - Math.max(...leg.pair.map(i => frame.ds[i]));
    setLens(manualCam ?? (!reduced && metres <= 45 ? "duel" : "chase"));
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

function setLens(cam) {
  if (state.cam === cam) return;
  state.cam = cam;
  const pair = cam === "duel";
  $("angle").innerHTML = icon(pair ? "focus" : "camera");
  $("angle").setAttribute("aria-label", pair ? "切換至貼地追拍" : "切換至雙駒鏡");
  $("angle").setAttribute("aria-pressed", String(pair));
}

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
  $("review").hidden = phase !== "review";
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
    const picked = (leg.changedAt != null ? "已改揀 " : "已揀 ") + pad(selected);
    const prompt = status === "open" ? "邊匹先到" + (leg.left ? " " : "") + mark(leg) + "？" :
      status === "settled" ? verdict : status === "locked" ? picked + "　·　" + leg.value + " 分" : "已截止　·　" + mark(leg);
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
  const offer = status === "locked" && canChange(session,leg);
  $("change").hidden = !offer;
  if (offer) {
    text($("change"), "改揀 " + pad(state.ticketPartner) + "　·　100 分");
    $("change").style.setProperty("--remaining",Math.min(100,(distance-changeLimit)*.8)+"%");
  }
  const trend = momentum(session.race.plan,leg.pair,session.t);
  const cue = trend.gain < .05 ? "同速" : pad(trend.runner) + (Math.abs(gap)<.05 ? " 快 " : trend.closing ? " 追近 " : " 拉開 ") + trend.gain.toFixed(1) + " m/s";
  const separation = Math.abs(gap)<.05 ? "兩駒並排" : pad(leader) + " 領先 " + split;
  text($("value"),status === "open" ? "相差 " + split + "　·　餘 " + left.toFixed(1) + " 秒" :
    status === "settled" ? pad(leg.winner) + " 快 " + margin(leg) :
    (offer ? cue : separation) + "　·　尚餘 " + distance + " m");
  $("timer").firstElementChild.style.transform = "scaleX(" + ratio + ")";
  flags[session.index].style.setProperty("--run", (100*Math.min(1,(session.t-leg.open)/(leg.end-leg.open)))+"%");
}

function showReview(leg, button) {
  if (phase !== "result" || $("again").disabled) return;
  const { selected, cam } = state;
  screen("review");
  state.selected = leg.pick ?? leg.back;
  setLens("duel");
  state.speed = reduced ? 1 : .55;
  review = replayLeg(session,leg,reduced,playing => {
    state.paused = !playing;
    view.cut();
  });
  $("back").focus({preventScroll:true});
  $("back").onclick = () => {
    review = null;
    state.selected = selected;
    setLens(cam);
    state.speed = 1;
    screen("result");
    view.cut();
    button.focus({preventScroll:true});
  };
}

function result() {
  const hits = session.legs.filter(leg => leg.points).length;
  screen("result");
  text($("summary"), (hits === 3 ? "三關全中" : "估中 " + hits + " 關") + "　" + total() + " 分");
  $("splits").replaceChildren(...session.legs.map(leg => {
    const li = document.createElement("li");
    const button = document.createElement("button");
    const choice = leg.changedAt != null ? pad(leg.initial)+" → "+pad(leg.pick) :
      leg.pick == null ? "未揀" : "揀 " + pad(leg.pick);
    button.innerHTML = icon("play");
    button.onclick = () => showReview(leg,button);
    for (const value of [mark(leg), choice,
      pad(leg.winner) + " 快 " + margin(leg), "+" + leg.points]) {
      const span = document.createElement("span");
      span.textContent = value;
      button.append(span);
    }
    button.setAttribute("aria-label", "重溫 " + mark(leg) + "，" + choice + "，" + pad(leg.winner) + " 快 " + margin(leg));
    li.append(button);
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
  text($("brief"), "估邊匹先到線。估中 100 分，早揀最多加 50 分。三關可改揀一次，餘 25 米截止，改揀只計 100 分。");
  screen("ready");
}
$("scene").addEventListener("webglcontextlost", failed);
$("home").innerHTML = icon("back");
$("pause").innerHTML = icon("pause");
$("angle").innerHTML = icon("camera");
$("back").innerHTML = icon("back") + "賽果";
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
  manualCam = state.cam === "chase" ? "duel" : "chase";
  setLens(manualCam);
  view.cut();
};
$("again").onclick = async () => {
  $("again").disabled = true;
  try {
    session = create();
    await view.setCourse(state.oval);
    if (phase !== "result") return;
    state.selected = current().back;
    manualCam = null;
    setLens("chase");
    lastLeg = current();
    showPair(current());
    frame = photoFrame(session.race,session.t);
    screen("playing");
  } catch { failed(); }
  finally { $("again").disabled = false; }
};
$("change").onclick = () => {
  if (phase !== "playing" || !changePick(session,lastLeg)) return;
  state.selected = lastLeg.pick;
  lastStatus = "";
  refresh();
  view.cut();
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
  if (document.hidden) review?.pause();
});
window.addEventListener("pagehide", () => {
  if (phase === "playing") screen("paused");
  review?.pause();
});
document.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
  if (phase === "playing" && event.key === "Escape") $("pause").click();
  else if (phase === "review" && event.key === "Escape") $("back").click();
  else if (phase === "paused" && event.key === "Escape") $("resume").click();
  else if (phase === "playing" && (event.key === "1" || event.key === "2"))
    buttons[Number(event.key)-1].click();
});
screen("loading");
open().catch(failed);
