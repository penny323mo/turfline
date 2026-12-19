import { silk } from "./icons.js";
import { markets, odds, podiumMarket, podiumScore } from "./race.js";
import { fieldOf } from "./roster.js";

const byId = id => document.getElementById(id);
const bib = horse => String(horse.number).padStart(2, "0");

function buttons(id, count, select) {
  return Array.from({ length: count }, (_, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.onclick = () => select(i);
    byId(id).append(button);
    return button;
  });
}

export function replaceRunner(picks, slot, runner) {
  const next = [...picks];
  const from = next.indexOf(runner);
  if (from !== -1) next[from] = picks[slot];
  next[slot] = runner;
  return next;
}

export function mountPodiumSlip(onChange) {
  let slot = 0;
  let current;
  const slots = buttons("podium-slots", 3, index => {
    slot = index;
    render();
  });
  const options = buttons("podium-options", 6, runner => {
    onChange(replaceRunner(current.picks, slot, runner));
  });

  function render() {
    const { race, market, picks } = current;
    const field = fieldOf(race);
    const ordered = market === "trifecta";
    const labels = ordered ? ["第一名", "第二名", "第三名"] : ["配搭 A", "配搭 B", "配搭 C"];
    slots.forEach((button, i) => {
      const horse = field[picks[i]];
      button.style.setProperty("--silk", horse.color);
      button.setAttribute("aria-pressed", String(slot === i));
      button.innerHTML = `<small>${labels[i]}</small><span>${silk(horse.number)}${bib(horse)}</span>${horse.name}`;
    });
    byId("podium-instruction").textContent = labels[slot] + " · 點上排轉位，點下排換馬";
    options.forEach((button, runner) => {
      const horse = field[runner];
      const selected = picks[slot] === runner;
      const swap = picks.includes(runner) && !selected;
      const price = odds(race, market, replaceRunner(picks, slot, runner)).toFixed(1) + "×";
      const action = selected ? "已選" : swap ? "對調" : "換入";
      button.style.setProperty("--silk", horse.color);
      button.setAttribute("aria-pressed", String(selected));
      button.setAttribute("aria-label", `${labels[slot]}，${action} ${horse.number} 號${horse.name}，賠率 ${price}`);
      const quote = selected ? "已選" : (swap ? "⇄ " : "") + price;
      button.innerHTML = `<span>${bib(horse)} ${horse.name}</span><b>${quote}</b>`;
    });
  }

  return (race, market, picks) => {
    byId("podium-board").hidden = !podiumMarket(market);
    if (!podiumMarket(market)) {
      current = null;
      return;
    }
    if (current?.race.number !== race.number) slot = 0;
    current = { race, market, picks };
    render();
  };
}

export function podiumVerdict(score, official) {
  if (score.won) return official ? "三匹全中" : "暫時全中";
  if (score.placed === 3) return "三匹入圍 · 次序唔同";
  return score.placed + "／3 入三甲";
}

// Pin picks in ticket order even when the running order changes underneath them.
export function mountPodiumWatch(follow,onTicket) {
  const panel = byId("podium-watch");
  const next = byId("podium-next");
  const labels = { running: "直播", replay: "重播走位", gates: "檔位", settled: "賽果" };
  let tickets = [], index = 0, field, lastFrame;
  const runners = buttons("podium-runners", 3, i => {
    onTicket?.(tickets[index]);
    follow(tickets[index].picks[i]);
  });
  next.onclick = () => {
    index = (index + 1) % tickets.length;
    onTicket?.(tickets[index]);
    render(...lastFrame);
  };
  function setRace(race) {
    const id = tickets[index]?.id;
    tickets = race.tickets.filter(t => podiumMarket(t.market));
    index = tickets.findIndex(t => t.id === id);
    if (index < 0 || race.phase === "open") index = tickets.length - 1;
    field = fieldOf(race);
    panel.hidden = !tickets.length || race.phase === "open";
    lastFrame = null;
  }
  function render(order, phase, focus) {
    const ticket = tickets[index];
    if (!ticket) return;
    const score = podiumScore(ticket, order);
    const official = phase === "settled";
    const waiting = phase === "gates";
    panel.hidden = false;
    byId("podium-market").textContent = markets[ticket.market] + " · " + labels[phase];
    byId("podium-verdict").textContent = waiting ? "等待開閘" : podiumVerdict(score, official) +
      (official && ticket.paid ? " · 派彩 " + ticket.paid.toLocaleString("zh-HK") : "");
    next.hidden = tickets.length < 2;
    next.textContent = `換單 ${index + 1}/${tickets.length} ›`;
    runners.forEach((button, i) => {
      const runner = ticket.picks[i];
      const horse = field[runner];
      const rank = waiting ? "待跑" : "第 " + score.ranks[i] + (official ? " 名" : " 位");
      const hit = !waiting && score.hits[i];
      button.style.setProperty("--silk", horse.color);
      button.dataset.hit = String(hit);
      button.setAttribute("aria-pressed", String(focus === runner));
      button.setAttribute("aria-label", `跟拍 ${horse.number} 號${horse.name}，${rank}${hit ? "，符合注單" : ""}`);
      button.innerHTML = `<b>${bib(horse)}</b><span>${horse.name}</span><strong>${hit ? "✓ " : ""}${rank}</strong>`;
    });
    lastFrame = [order, phase, focus];
  }
  return {
    setRace,
    select(id) {
      const nextIndex = tickets.findIndex(t => t.id === id);
      if (nextIndex < 0 || index === nextIndex) return;
      index = nextIndex;
      if (lastFrame) render(...lastFrame);
    },
    update(order, phase, focus) {
      if (!tickets.length) return;
      if (lastFrame && phase === lastFrame[1] && focus === lastFrame[2] &&
        order.every((runner, i) => runner === lastFrame[0][i])) return;
      render(order, phase, focus);
    },
  };
}
