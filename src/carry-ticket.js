import { meetRound, racesPerMeet } from "./meet.js";
import { fixedWallet, odds, requireStake, returns } from "./race.js";

const sameFirst = (game, ticket) => game.race.number === ticket.first.number;
const sameSecond = (game, ticket) => game.race.number === ticket.first.number + 1;
export const activeCarry = game => ["first", "offer", "second"].includes(game.carry?.status);
export const canOpenCarry = game => !game.dailyChallenge && !fixedWallet(game) &&
  game.race.phase === "open" && meetRound(game.race.number) < racesPerMeet && !activeCarry(game);

export function carryLeg(game) {
  const ticket = game.carry;
  if (ticket?.status === "first" && sameFirst(game, ticket)) return ticket.first;
  if (ticket?.status === "second" && sameSecond(game, ticket)) return ticket.second;
}

export function openCarry(game, runner, stake, id = crypto.randomUUID()) {
  if (!canOpenCarry(game)) throw Error("只可喺正賽未封盤時開券，並預留下一場做第二關。");
  const price = odds(game.race, "place", [runner]);
  requireStake(game, stake);
  game.balance -= stake;
  game.carry = { id, status: "first", stake, first: { number: game.race.number, runner, price } };
}

export function cancelCarry(game, id = game.carry?.id) {
  const ticket = game.carry;
  if (ticket?.id !== id || ticket?.status !== "first" || game.race.phase !== "open" || !sameFirst(game, ticket))
    throw Error("第一關已鎖定。");
  game.balance += ticket.stake;
  delete game.carry;
}

export function canChooseCarry(game) {
  const ticket = game.carry;
  return !!ticket && ["offer", "second"].includes(ticket.status) && sameSecond(game, ticket) && game.race.phase === "open";
}

export function canCashCarry(game) {
  return canChooseCarry(game) || (game.carry?.status === "offer" && sameFirst(game, game.carry) && game.race.phase === "settled");
}

export function chooseCarry(game, runner, id = game.carry?.id) {
  if (!canChooseCarry(game) || game.carry.id !== id) throw Error("第二關開跑前先可以續攻。");
  const price = odds(game.race, "place", [runner]);
  game.carry.second = { number: game.race.number, runner, price };
  game.carry.status = "second";
}

export function carryReturns(credit, price) {
  const payout = returns(credit, price);
  return payout + Math.floor(payout / 10);
}

export function cashCarry(game, id = game.carry?.id) {
  if (!canCashCarry(game) || game.carry.id !== id) throw Error("而家未有可兌現嘅過關回報。");
  const { carry: ticket } = game;
  const first = game.history.find(result => result.number === ticket.first.number);
  if (!first) throw Error("搵唔到第一關賽果。");
  ticket.status = "cashed";
  ticket.paid = ticket.credit;
  delete ticket.second;
  first.paid += ticket.paid;
  first.carry = structuredClone(ticket);
  if (sameFirst(game, ticket)) game.race.settlement.paid += ticket.paid;
  game.balance += ticket.paid;
}

export function sealCarry(game) {
  if (game.carry?.status === "offer" && canChooseCarry(game)) cashCarry(game);
}

export function settleCarry(game, order, totals) {
  const ticket = game.carry;
  const placed = order.slice(0, 2);
  if (ticket?.status === "first" && sameFirst(game, ticket)) {
    totals.stake += ticket.stake;
    ticket.credit = placed.includes(ticket.first.runner) ? returns(ticket.stake, ticket.first.price) : 0;
    ticket.status = ticket.credit ? "offer" : "lost";
    return structuredClone(ticket);
  }
  if (ticket?.status === "second" && sameSecond(game, ticket)) {
    ticket.paid = placed.includes(ticket.second.runner) ? carryReturns(ticket.credit, ticket.second.price) : 0;
    ticket.status = ticket.paid ? "won" : "lost";
    totals.paid += ticket.paid;
    return structuredClone(ticket);
  }
}
