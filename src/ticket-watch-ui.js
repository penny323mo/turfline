import { markets, podiumMarket } from "./race.js";
import { fieldOf } from "./roster.js";
import { ticketGoal } from "./ticket-watch.js";
import { icon } from "./icons.js";

const $ = id => document.getElementById(id);
const bib = horse => String(horse.number).padStart(2,"0");
const amount = value => value.toLocaleString("zh-HK");

function target(ticket,goal,field,official) {
  const { won,rank,rival,runner,slot,allPlaced,cutoff } = goal;
  const single = ticket.picks.length === 1;
  const position = "第 " + rank + (official ? " 名" : " 位");
  const limit = ["","頭馬","前二","三甲"][cutoff];
  const prefix = single ? position : bib(field[runner]) + " 號";
  if (won) {
    if (single) return position + (official ? " · 命中" : " · 暫中");
    return (official ? "命中" : "暫中") + " · " + (["exacta","trifecta"].includes(ticket.market)
      ? "次序正確" : "全入" + limit);
  }
  if (slot && allPlaced) return (official ? "次序錯" : "次序未啱") + " · " + prefix + " 要排第 " + slot;
  if (slot) return prefix + " " + position + " · 要第 " + slot;
  if (official) return (single ? position : prefix + " " + position) +
    (cutoff === 1 ? " · 未能勝出" : " · 未入" + limit);
  return prefix + " · 追 " + bib(field[rival]) + " 號";
}

// One local selection persists through camera changes and the result. It never
// affects the stored tickets, their prices, playback speed or the official order.
export function mountTicketWatch({ follow, review, selectPodium }) {
  const pulse = $("ticket-pulse"), watch = $("ticket-follow"), cycle = $("ticket-cycle");
  let race, field, ticket, goal, previous;
  const ids = t => t.picks.map(i=>bib(field[i])).join(
    ["trifecta","exacta"].includes(t.market) ? "→" : "＋");
  function setRace(r) {
    const keep = r.phase !== "open" && r.number === race?.number &&
      r.tickets.find(t=>t.id===ticket?.id);
    race = r;
    ticket = keep || r.tickets.at(-1);
    field = fieldOf(r);
    previous = goal = null;
    pulse.hidden = r.phase !== "running" || !ticket;
  }
  function select(t) {
    if (!t || t === ticket) return;
    ticket = t;
    previous = null;
    if (podiumMarket(t.market)) selectPodium(t.id);
    if (race.settlement) result();
  }
  function next() {
    const list = race.tickets;
    select(list[(list.indexOf(ticket)+1) % list.length]);
  }
  function paint(order,gates) {
    if (pulse.hidden || !ticket || (previous && previous.gates === gates &&
      previous.order.every((runner,i)=>order[i]===runner))) return;
    previous = {order,gates};
    const count = race.tickets.length;
    goal = gates ? null : ticketGoal(ticket,order);
    const title = markets[ticket.market] + "　" + ids(ticket);
    const line = gates ? "等待開閘" : target(ticket,goal,field,false);
    $("ticket-numbers").textContent = title;
    $("ticket-target").textContent = line;
    watch.dataset.hit = goal?.won ? "yes" : "no";
    watch.setAttribute("aria-label","跟拍注單 " + title + "，" + line);
    cycle.hidden = count < 2;
    cycle.textContent = (race.tickets.indexOf(ticket)+1) + "/" + count + " ›";
  }
  function followNow() { follow(ticket,goal?.runner ?? ticket.picks[0]); }
  watch.onclick = followNow;
  cycle.onclick = () => { next(); paint(lastOrder,lastGates); };
  let lastOrder, lastGates;
  function result() {
    const box = $("ticket-audit");
    if (!ticket || !box || !race.settlement) return;
    const {order} = race.settlement, count = race.tickets.length;
    const g = ticketGoal(ticket,order);
    const tag = markets[ticket.market] + " " + ids(ticket);
    box.hidden = false;
    $("ticket-grade").textContent = tag + "　" + target(ticket,g,field,true);
    $("ticket-net").textContent = "注 " + amount(ticket.stake) + " 枚 · " +
      (ticket.paid ? "派 " + amount(ticket.paid) + " 枚" : "未中");
    box.dataset.hit = g.won ? "yes" : "no";
    const button = $("ticket-decision"), more = $("ticket-more");
    button.innerHTML = icon("focus") + "重溫 " + bib(field[g.runner]) + " 對 " + bib(field[g.rival]);
    button.onclick = () => review(g.runner,g.rival);
    more.hidden = count < 2;
    more.textContent = (race.tickets.indexOf(ticket)+1) + "/" + count + " ›";
    more.onclick = next;
  }
  return {setRace,select,result,followNow,update(order,phase) {
    lastOrder = order;
    lastGates = phase === "gates";
    if (phase === "running" || lastGates) paint(order,lastGates);
  }};
}
