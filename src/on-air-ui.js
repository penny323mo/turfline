import { callAt, finishDirector } from "./on-air.js";

const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2,"0");

function silk(el,horse) {
  const bib = pad(horse.number);
  if (el.textContent === bib) return;
  el.textContent = bib;
  el.style.setProperty("--silk",horse.color);
}

export function mountBroadcast({ review, cut, time, switchFront }) {
  const stage = $("stage"), strip = $("race-call"), result = $("wire-story");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const director = finishDirector();
  let photo, lastMark, lastResult;
  const animate = () => !motion.matches && document.body.dataset.motion !== "off";
  $("wire-review").onclick = review;
  strip.onclick = switchFront;

  function sprint(call,field,home) {
    if (!call) {
      if (!strip.hidden) strip.hidden = true;
      lastMark = undefined;
      return;
    }
    if (strip.hidden) strip.hidden = false;
    const back = home !== undefined, name = back ? "返 " + pad(field[home].number) : "睇爭先";
    if ($("front-switch").textContent !== name) {
      $("front-switch").textContent = name;
      strip.setAttribute("aria-pressed",String(back));
      strip.setAttribute("aria-label",back ? "返回跟拍 " + field[home].name : "睇領先兩駒");
    }
    // A spectator following the leaders can still return to a trailing runner
    // while the judge waits for the rest of the field.
    const disabled = !call.mark && !back;
    if (strip.disabled !== disabled) strip.disabled = disabled;
    if (call.mark !== lastMark) {
      lastMark = call.mark;
      strip.dataset.mark = String(call.mark);
      $("sprint-name").textContent = ({200:"衝刺",100:"決勝",50:"壓線",0:"已過線"})[call.mark];
      $("sprint-duel").hidden = !call.mark;
    }
    if (call.mark) {
      silk($("sprint-a"),field[call.first]);
      silk($("sprint-b"),field[call.second]);
      if ($("sprint-gap").textContent !== call.margin) $("sprint-gap").textContent = call.margin;
    }
    const remaining = call.mark ? call.remaining + " m" : "核對名次";
    if ($("sprint-left").textContent !== remaining) {
      $("sprint-left").textContent = remaining;
      $("sprint-rail").style.transform = "scaleX(" + (1 - call.remaining/200) + ")";
    }
  }
  function reveal(card,field,selected) {
    const key = card ? [card.number,card.time,card.photo].join("/") : null;
    if (key === lastResult) return;
    lastResult = key;
    result.hidden = !card;
    if (card) {
      const winner = field[card.winner];
      silk($("wire-silk"), winner);
      $("wire-kind").textContent = card.photo ? "壓線定格" : card.close ? "相片判決" : "頭馬時間";
      $("wire-time").textContent = time(card.time);
      $("wire-name").textContent = winner.name + " 勝出";
      $("wire-margin").textContent = card.gap ? "快 " + pad(field[card.second].number) + " 號 " + card.margin : card.margin;
      result.dataset.close = String(card.close);
    }
    if (!!photo !== !!card?.photo) {
      photo = card?.photo ? { time:card.time, rival:selected === card.winner ? card.second : card.winner } : null;
      stage.classList.toggle("on-air-photo", !!photo);
      cut();
    }
  }
  function cancel() {
    director.cancel();
    reveal(null);
    sprint(null);
  }
  function update(race,frame,field,{ replay, selected, auto, map, locked, home }) {
    const visible = !document.hidden && document.body.dataset.screen === "race" &&
      !stage.classList.contains("cinema");
    const display = visible && !map && stage.dataset.render === "3d";
    const canDirect = auto && !locked;
    const show = (display || (visible && map)) && !replay && race.phase === "running";
    sprint(show ? callAt(frame) : null,field,home);
    const card = director.update(race,frame?.t, {display, replay, selected, canDirect, motion:animate()});
    reveal(card,field,selected);
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) cancel(); });
  return { update, cancel, animate, get photo() { return photo; } };
}
