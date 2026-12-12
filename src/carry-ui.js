import { horses } from "./data.js";
import { meetRound } from "./meet.js";
import { odds, returns } from "./race.js";
import { cancelCarry, canCashCarry, canChooseCarry, canOpenCarry, carryReturns, cashCarry, chooseCarry, openCarry } from "./carry-ticket.js";

const tokens = value => value.toLocaleString("zh-HK") + " 枚";
const name = leg => horses[leg.runner].number + " 號" + horses[leg.runner].name;
const legLabel = leg => name(leg) + " · " + leg.price.toFixed(1) + "×";

export function describeCarry(ticket, raceNumber) {
  const receipt = "第一關 " + legLabel(ticket.first) + (ticket.second ? " ／ 第二關 " + legLabel(ticket.second) : "");
  if (raceNumber === ticket.first.number && ticket.second) {
    const outcome = ticket.status === "won" ? " · 派彩已計入第二關" : ticket.status === "lost" ? " · 第二關未中" : "";
    return receipt + " · 首關回報 " + tokens(ticket.credit) + " 已轉入第 " + ticket.second.number + " 場" + outcome;
  }
  const result = {
    first: "已開券 " + tokens(ticket.stake),
    offer: "第一關中 · 可兌現 " + tokens(ticket.credit ?? 0) + " 或續攻第二關",
    second: "已續攻 · 可派 " + (ticket.second ? tokens(carryReturns(ticket.credit, ticket.second.price)) : "—"),
    cashed: "已兌現 " + tokens(ticket.paid ?? 0),
    won: "兩關全中 · 派彩 " + tokens(ticket.paid ?? 0),
    lost: (ticket.second ? "第二關" : "第一關") + "未入前二",
  }[ticket.status];
  return receipt + " · " + result;
}

export function mountCarry(panel, act) {
  const control = panel.querySelector("#carry-controls");
  const runner = panel.querySelector("#carry-runner");
  const amount = panel.querySelector("#carry-stake");
  const submit = panel.querySelector("#carry-confirm");
  const cancel = panel.querySelector("#carry-cancel");
  const cash = panel.querySelector("#carry-cash");
  const quote = panel.querySelector("#carry-quote");
  const status = panel.querySelector("#carry-status");
  runner.replaceChildren(...horses.map((h, i) => new Option(h.number + " 號 " + h.name, i)));
  let current, ready, cardKey;
  function display() {
    const game = current, ticket = game.carry, race = game.race;
    const opening = canOpenCarry(game);
    const choosing = canChooseCarry(game);
    const relevant = ticket && race.number <= ticket.first.number + 1;
    const cancellable = ticket?.status === "first" && race.number === ticket.first.number && race.phase === "open";
    const cashable = canCashCarry(game);
    panel.hidden = !(opening || relevant);
    control.hidden = !opening && !choosing;
    cancel.hidden = !cancellable;
    cash.hidden = !cashable;
    cash.disabled = cancel.disabled = !ready;
    if (cashable) cash.textContent = "兌現 " + tokens(ticket.credit);
    status.textContent = relevant ? describeCarry(ticket) + (choosing && ticket.status === "offer" ? " · 直接開跑會自動兌現" : "")
      : "第 " + meetRound(race.number) + "、" + (meetRound(race.number) + 1) + " 場各中位置 · 連中派彩加 10%";
    if (control.hidden) return;
    const key = race.number + "/" + (ticket?.id ?? "");
    if (key !== cardKey && ticket?.second?.number === race.number) runner.value = String(ticket.second.runner);
    cardKey = key;
    const price = odds(race, "place", [Number(runner.value)]);
    const stake = Number(amount.value);
    const valid = Number.isSafeInteger(stake) && stake >= 10 && stake % 10 === 0 && stake <= game.balance;
    amount.parentElement.hidden = choosing;
    submit.textContent = choosing ? (ticket.status === "second" ? "更新第二關" : "鎖定第二關") : "開第一關過關券";
    submit.disabled = !ready || (!choosing && !valid);
    quote.textContent = "位置 " + price.toFixed(1) + "×" + (choosing
      ? " · 第二關中可派 " + tokens(carryReturns(ticket.credit, price))
      : valid ? " · 首關中可兌現 " + tokens(returns(stake, price)) : " · 請用可用餘額內嘅 10 枚倍數");
  }
  runner.onchange = amount.oninput = display;
  submit.onclick = () => {
    const selection = Number(runner.value);
    if (canChooseCarry(current)) {
      const id = current.carry.id;
      return act(g => chooseCarry(g, selection, id), "第二關已選定。");
    }
    const stake = Number(amount.value);
    return act(g => openCarry(g, selection, stake), "過關券已開。");
  };
  cancel.onclick = () => {
    const id = current.carry.id;
    return act(g => cancelCarry(g, id), "過關券已取消，代幣已退回。");
  };
  cash.onclick = () => {
    const id = current.carry.id;
    return act(g => cashCarry(g, id), "過關回報已存入餘額。");
  };
  return (game, enabled) => { current = game; ready = enabled; display(); };
}
