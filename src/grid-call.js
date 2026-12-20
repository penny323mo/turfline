import { callChoices, gridPair } from "./grid-cup.js";
import { callGrid, snapshotAt, withdrawGridCall } from "./race.js";
import { fieldOf } from "./roster.js";

const $ = id => document.getElementById(id);
const bib = i => String(i+1).padStart(2,"0");

// The preview belongs to this tab. Only a runner press or a withdrawal
// reaches the same transaction as the other live decisions.
export function mountCall({ act, audio, refresh, preview }) {
  const open = $("cup-call-open"), back = $("cup-call-back"), undo = $("cup-call-undo");
  const desk = $("cup-change"), board = $("cup-call-board"), picks = $("cup-call-picks");
  const alert = $("cup-error"), goal = $("cup-call-goal"), risk = $("cup-call-risk");
  let signature, choices, selected, race, original;
  function close() {
    if (!desk.hidden) preview(null);
    desk.hidden = true;
    open.setAttribute("aria-expanded","false");
  }
  function reset() {
    close();
    signature = selected = undefined;
    open.hidden = undo.hidden = true;
  }
  function choose(option) {
    selected = option;
    for (const tile of board.querySelectorAll("[data-call-cell]"))
      tile.setAttribute("aria-pressed",String(+tile.dataset.callCell === option.cell));
    const {cell,win,risk:lose} = option;
    goal.textContent = "用盾攻 " + (cell+1);
    risk.textContent = win && lose ? "一格定勝負" : lose ? "估錯即輸局" : win ? "估中即勝" : "先過線得格";
    risk.classList.toggle("danger",lose);
    const field = fieldOf(race);
    const pair = gridPair(race,cell);
    preview(pair,desk.hidden);
    picks.replaceChildren(...pair.map(i=>{
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.callRunner = i;
      b.style.setProperty("--silk",field[i].color);
      b.innerHTML = '<b>' + bib(i) + '</b><span><strong></strong><small></small></span>';
      b.querySelector("span").id = "cup-gap-" + i;
      b.setAttribute("aria-describedby","cup-gap-" + i + " cup-call-time");
      b.setAttribute("aria-label","用盾叫陣第 " + (cell+1) + " 格，揀 " + bib(i) + " 號" +
        field[i].name + " 先過終點，估錯對手得格。" + risk.textContent);
      b.onclick = () => commit(g=>callGrid(g,cell,i),"call");
      return b;
    }));
  }
  async function commit(change, sound) {
    alert.textContent = "";
    const ok = await act(change,"",race.number);
    if (!ok) alert.textContent = $("message").textContent;
    else {
      audio.grid(sound);
      const next = sound === "call" ? undo : open;
      if (!next.hidden) next.focus({preventScroll:true});
    }
  }
  open.onclick = () => {
    if (!choices?.length || open.hidden) return;
    alert.textContent = "";
    const tiles = original.cells.map((team,i)=>{
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "cup-mark";
      tile.dataset.owner = team;
      const option = choices.find(o=>o.cell===i);
      tile.disabled = !option;
      if (option) {
        tile.dataset.callCell = i;
        tile.textContent = i+1;
        tile.setAttribute("aria-label","改攻第 " + (i+1) + " 格，" + gridPair(race,i).map(bib).join(" 對 ") +
          (option.win ? "，估中即勝" : "") + (option.risk ? "，估錯即輸局" : ""));
        tile.onclick = () => { choose(option); refresh(); };
      } else {
        tile.setAttribute("aria-label","第 " + (i+1) + " 格，" + (team === 1 ? "你" : team === 2 ? "對手" : "原定攻點"));
        if (team) tile.innerHTML = "<i></i>";
        else tile.textContent = "原" + (i+1);
      }
      return tile;
    });
    board.replaceChildren(...tiles);
    choose(choices[0]);
    desk.hidden = false;
    open.setAttribute("aria-expanded","true");
    board.children[selected.cell].focus({preventScroll:true});
    refresh();
  };
  back.onclick = () => {
    close();
    open.focus({preventScroll:true});
    refresh();
  };
  undo.onclick = () => {
    const expected = race.grid.call;
    commit(g=>withdrawGridCall(g,expected),"withdraw");
  };
  function show(r,turn,frame,seconds,ready,canCall) {
    race = r;
    const called = turn.phase === "called";
    if (!canCall && !called) {
      if (signature) reset();
      return false;
    }
    const key = [r.number,turn.phase,turn.cells.join(""),turn.target,r.grid.route].join("/");
    if (signature !== key) {
      reset();
      signature = key;
      original = turn;
      choices = canCall ? callChoices(turn,r.grid.route) : [];
      open.hidden = !choices.length;
      undo.hidden = !called;
      if (choices.length) open.textContent = "用盾叫陣 · " +
        (choices[0].win ? "有機會即勝" : turn.tactic === "連線" ? "避開攻點" : "改攻一格") + " ›";
    }
    open.disabled = undo.disabled = !ready;
    if (desk.hidden) return called || !!choices.length;
    const then = snapshotAt(r,frame.t-3), pair = gridPair(r,selected.cell);
    for (const [slot,i] of pair.entries()) {
      const j = pair[1-slot], b = picks.children[slot], gap = frame.ds[i]-frame.ds[j];
      const trend = gap-(then.ds[i]-then.ds[j]);
      const current = Math.abs(gap)<.05 ? "並排" : (gap>0?"領先":"落後") + Math.abs(gap).toFixed(1) + "米";
      const recent = Math.abs(trend)<.05 ? "3秒差距不變" : "3秒" + (trend>0?"快":"慢") + Math.abs(trend).toFixed(1) + "米";
      const label = b.querySelector("strong"), detail = b.querySelector("small");
      if (label.textContent !== current) label.textContent = current;
      if (detail.textContent !== recent) detail.textContent = recent;
      detail.classList.toggle("gaining",trend>=.05);
      b.disabled = !ready;
    }
    const time = seconds + " 秒";
    if ($("cup-call-time").textContent !== time) $("cup-call-time").textContent = time;
    desk.classList.toggle("urgent",seconds<=4);
    return true;
  }
  return { show, reset };
}
