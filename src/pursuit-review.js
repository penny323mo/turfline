import { breakdown, lead } from "./pursuit.js";
import { horses } from "./data.js";
import { icon } from "./icons.js";
import { LENGTH } from "./course.js";
import { distance } from "./race.js";

const $ = id => document.getElementById(id);
const bib = i => String(i+1).padStart(2,"0");

// Use one shared scale either side of level. Colour follows the leading
// runner, even if the eventual winner trailed for most of this section.
function drawChart(pair, samples) {
  const scale = 27 / Math.max(.05,...samples.map(Math.abs));
  for (const [slot,i] of pair.entries()) {
    const label = $("legend").children[slot];
    label.textContent = bib(i);
    label.style.background = horses[i].color;
    const path = $(slot ? "below" : "above");
    const points = samples.map((g,j) => {
      const clipped = slot ? Math.min(0,g) : Math.max(0,g);
      return (600*j/(samples.length-1)).toFixed(2) + " " + (30-clipped*scale).toFixed(2);
    });
    path.setAttribute("d", "M0 30L" + points.join(" ") + "L600 30Z");
    path.setAttribute("fill",horses[i].color);
  }
}

export function replayLeg(session, leg, reduced, redraw) {
  const { open, end, pair } = leg;
  const { samples, pass } = breakdown(session,leg);
  const duration = end-open;
  const range = $("seek"), player = $("play"), chart = $("chart");
  let cursor = Math.max(open,(pass ?? end-2)-.85), playing = false, resuming = false;
  const moments = [];
  drawChart(pair,samples);
  $("segment").textContent = (leg.left ? leg.left+" 米牌" : "終點") + " · 重溫";
  function show() {
    const gap = lead(session.race.plan,pair,cursor);
    const outcome = cursor === end
      ? bib(leg.winner) + " 快 " + (leg.margin < .001 ? "<0.001" : leg.margin.toFixed(3)) + " 秒"
      : Math.abs(gap)<.005 ? "並排" : bib(pair[gap>0 ? 0 : 1]) + " 領先 " + Math.abs(gap).toFixed(2) + " m";
    if ($("review-gap").textContent !== outcome) $("review-gap").textContent = outcome;
    const ratio = (cursor-open)/duration;
    range.value = String(Math.round(ratio*10000));
    range.setAttribute("aria-valuetext", (cursor-open).toFixed(2)+" 秒，"+outcome);
    chart.style.setProperty("--head",(ratio*100)+"%");
    let event = "";
    const closest = moments.reduce((a,b)=>Math.abs(a[1]-cursor)<Math.abs(b[1]-cursor) ? a : b);
    for (const [button,t] of moments) {
      const here = button === closest[0] && Math.abs(t-cursor)<.06;
      button.toggleAttribute("data-here", here);
      if (here) event = button.id === "pass" ? bib(leg.winner)+" 反先" : button.textContent;
    }
    const travelled = Math.max(...pair.map(i=>distance(session.race.plan[i],cursor)));
    const metres = Math.max(0,Math.round(LENGTH-leg.left-travelled));
    const verdict = leg.points ? (leg.changedAt != null ? "改揀估中" : "估中") :
      leg.pick == null ? "未揀" : "未估中";
    const info = cursor === end ? verdict+"　+"+leg.points :
      (event || (playing ? reduced ? "1×" : "0.55×" : "暫停"))+" · 餘 "+metres+" m";
    if ($("insight").textContent !== info) $("insight").textContent = info;
  }
  function play(value) {
    playing = value;
    resuming = value;
    if (playing && cursor === end) cursor = open;
    player.innerHTML = icon(playing ? "pause" : cursor === end ? "restart" : "play");
    player.setAttribute("aria-label",playing ? "暫停重溫" : "播放重溫");
    show();
    redraw(playing);
  }
  function seek(t) {
    cursor = t;
    play(false);
  }
  player.onclick = () => play(!playing);
  range.oninput = () => seek(range.valueAsNumber === 10000 ? end : open + duration*range.valueAsNumber/10000);
  function add(id, label, t) {
    const button = document.createElement("button");
    button.id = id;
    button.textContent = label;
    button.onclick = () => seek(t);
    moments.push([button,t]);
  }
  add("original",leg.pick == null ? "開段" : "揀 "+bib(leg.initial),leg.pickedAt ?? open);
  if (leg.changedAt != null) add("switched","改 "+bib(leg.pick),leg.changedAt);
  if (pass != null) add("pass","反先",pass);
  add("cross","過線",end);
  $("moments").replaceChildren(...moments.map(([button]) => button));
  play(!reduced);
  return {
    leg,
    pause: () => play(false),
    step(dt) {
      if (playing) {
        // The stage sleeps while paused. Its first delta includes idle time.
        if (!resuming) cursor = Math.min(end,cursor+dt);
        resuming = false;
        if (cursor === end) play(false);
        else show();
      }
      return cursor;
    }
  };
}
