import { cupPosition, gridPair } from "./grid-cup.js";
import { defendGrid, gridTurn, snapshotAt } from "./race.js";
import { handoverSeconds } from "./relay.js";
import { fieldOf } from "./roster.js";
import { courseLength } from "./course.js";

const $ = id => document.getElementById(id);
const tag = i => String(i+1).padStart(2,"0");
function put(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

// One prediction space also travels into fullscreen. Existing predictions,
// handovers and their deadlines keep running while the cup has the foreground.
export function mountGridLive({ act, refresh, follow, audio, board }) {
  const panel = $("late-pick"), live = $("cup-live"), switcher = $("cup-other"), shield = $("cup-shield");
  const meter = $("cup-meter"), clock = $("cup-clock"), title = $("cup-live-title"), detail = $("cup-detail");
  const followButton = $("cup-follow"), error = $("cup-error");
  let previous, layout, number, folded, focus, rival;
  const buttons = [0,1].map(() => {
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML = '<strong><b></b><span></span></strong><small></small>';
    b.onclick = () => defend(+b.dataset.guard);
    $("cup-picks").append(b);
    return b;
  });
  async function defend(action) {
    put(error,"");
    if (!await act(game => defendGrid(game,action),"",number)) {
      put(error,$("message").textContent);
    } else if (action === "shield") audio.grid("shield");
    else audio.cue();
  }
  switcher.onclick = () => { folded = !folded; refresh(); };
  followButton.onclick = () => follow(focus,rival);
  shield.onclick = () => defend("shield");
  return (game, frame, replay, ready, lock) => {
    const { race } = game, { grid } = race;
    if (!grid || replay || race.phase !== "running" || !frame || frame.remaining <= 200) {
      if (!live.hidden) {
        live.hidden = true;
        panel.classList.remove("cup-available","cup-playing");
      }
      previous = layout = undefined;
      return;
    }
    if (number !== race.number) {
      number = race.number;
      previous = layout = undefined;
      folded = false;
      put(error,"");
    }
    const turn = gridTurn(game,frame.t), phase = turn.phase, defend = phase === "defend";
    const cup = cupPosition(game), cells = turn.cells ?? cup.cells;
    const target = turn.target ?? grid.cell;
    const pair = turn.pair ?? gridPair(race,grid.cell);
    focus = turn.guard ?? grid.runner;
    rival = pair.find(i => i !== focus);
    const gain = frame.ds[focus] - frame.ds[rival];
    const margin = Math.abs(gain) < .05 ? "並排" : (gain > 0 ? "領先 " : "落後 ") + Math.abs(gain).toFixed(1) + " 米";
    if (phase !== previous) {
      if (previous && document.body.dataset.screen === "race") {
        if (phase === "claimed" || phase === "complete") audio.grid(turn.attack === 1 ? "claim" : "loss");
        if (defend) audio.grid("defend");
      }
      previous = phase;
      put(error,"");
    }
    live.hidden = panel.hidden = false;
    panel.classList.add("cup-available");
    panel.classList.toggle("cup-playing",!folded);
    if (!folded) panel.setAttribute("aria-labelledby","cup-live-title");
    const seconds = defend ? Math.max(1,Math.ceil(handoverSeconds(race,frame.t,turn.close))) : 0;
    const key = [number,phase,target,cells.join(""),grid.runner,grid.shield,grid.guard,folded,!!race.relay].join("/");
    if (key !== layout) {
      layout = key;
      live.dataset.phase = phase;
      live.querySelector(".cup-badge").innerHTML = board(cells,phase === "complete" ? null : target);
      switcher.setAttribute("aria-expanded",String(!folded));
      put(switcher,folded ? "返九格" : panel.classList.contains("relay-playing") ? "睇接力" : "睇競猜");
      $("cup-match").hidden = meter.hidden = !defend;
      const captured = (turn.attack === 1 ? "搶到" : "失去") + "第 " + (grid.cell+1) + " 格";
      const goal = "第 " + (target+1) + " 格";
      put(title,phase === "attack" ? "搶" + goal + " · 頭 200 米" :
        phase === "complete" ? (turn.result.winner === 1 ? "你" : "對手") + "已經勝出" :
        phase === "claimed" ? captured + " · 對手" + turn.tactic :
        defend ? "守" + goal + " · 邊匹先過線？" : "守" + goal + " · 已鎖定");
      if (defend) {
        const field = fieldOf(race);
        for (const [slot,i] of pair.entries()) {
          const b = buttons[slot];
          b.dataset.guard = i;
          b.style.setProperty("--silk",field[i].color);
          b.setAttribute("aria-pressed",String(turn.guard === i));
          put(b.querySelector("b"),tag(i));
          put(b.querySelector("span"),field[i].name);
        }
        const spent = cup.shieldUsed || grid.shield;
        shield.innerHTML = grid.shield ? "已保護<small>估錯留空</small>" :
          spent ? "已用盾<small>今局 0 次</small>" : "用護盾<small>估錯留空</small>";
        shield.setAttribute("aria-label",grid.shield ? "已保護，估錯留空" :
          spent ? "今局護盾已用" : "用護盾，估錯留空，每局一次");
      }
    }
    const tracking = !!lock?.grid;
    if (tracking && (lock.runner !== focus || lock.rival !== rival)) follow(focus,rival,true);
    if (followButton.getAttribute("aria-pressed") !== String(tracking))
      followButton.setAttribute("aria-pressed",String(tracking));
    put(followButton,tracking ? "停止跟拍" : "雙駒跟拍");
    const short = tracking ? "取消" : "跟拍";
    if (followButton.dataset.short !== short) followButton.dataset.short = short;
    followButton.disabled = !ready;
    if (defend) {
      put(detail,(grid.guard == null ? "自動揀 " : "已揀 ") + tag(focus) + " · " + margin + " · " + seconds + " 秒");
      const then = snapshotAt(race,frame.t - 3);
      for (const [slot,i] of pair.entries()) {
        const j = pair[1-slot], delta = frame.ds[i] - frame.ds[j] - then.ds[i] + then.ds[j];
        put(buttons[slot].querySelector("small"),Math.abs(delta) < .05 ? "差距不變" :
          (delta > 0 ? "快 " : "慢 ") + Math.abs(delta).toFixed(1) + " 米");
        buttons[slot].disabled = !ready;
      }
      shield.disabled = !ready || !!grid.shield || cup.shieldUsed;
      meter.firstElementChild.style.transform = "scaleX(" + ((turn.close-frame.t)/(turn.close-turn.open)) + ")";
      meter.classList.toggle("urgent", seconds <= 4);
      put(clock,"近 3 秒走勢 · 餘 300 米截止");
    } else if (phase === "claimed") {
      put(detail,"對手要第 " + (target+1) + " 格 · 餘 600 米揀馬");
      put(clock,cup.shieldUsed ? "今局已用護盾" : "護盾 ×1 · 估錯留空");
    } else if (phase === "complete") {
      put(detail,"今場毋須再守格");
      put(clock,"過線後睇戰報");
    } else {
      put(detail,tag(focus) + " 對 " + tag(rival) + " · " + margin);
      put(clock,phase === "attack" ? (frame.t < 0 ? "開閘後搶格" :
        "再跑 " + Math.max(1,frame.remaining - courseLength(race) + 200) + " 米") :
        (grid.shield ? "已保護 · " : "") + "以終點名次定勝負");
    }
  };
}
