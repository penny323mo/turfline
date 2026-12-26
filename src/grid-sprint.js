import { boardResult, gridLines, gridSuggestion } from "./grid-cup.js";
import { pursuit, lockPick, canChange, changePick } from "./pursuit.js";

// Start with one mark each. Rotate the opening, independently of the race.
// Each of the three legs adds at most two marks, so a player always has
// a real choice on a reply, including after the last checkpoint.
export function sprint(seed,stage) {
  const match = pursuit(seed);
  const cells = Array(9).fill(0);
  let first = (seed >>> 0) % 9;
  if (stage === 1 && first === 4) first = 0;
  cells[first] = 1;
  cells[stage === 1 ? 4 : (first + 1 + Math.floor((seed >>> 0)/9)%8) % 9] = 2;
  return Object.assign(match, { cells, stage, phase:"plan", hits:0, doubled:false });
}

export function threats(cells, side) {
  return cells.flatMap((owner, i) => !owner && gridLines.some(line =>
    line.includes(i) && line.every(n => n === i || cells[n] === side)) ? [i] : []);
}

export function canDouble(match) {
  return match.phase === "run" && match.index > 0 && !match.doubled &&
    canChange(match, match.legs[match.index]);
}

export function canSwap(match) {
  const leg = match.legs[match.index];
  return match.stage != null && match.phase === "run" && !match.doubled &&
    leg.extra == null && canChange(match,leg);
}

export function swapRunner(match,horse) {
  const leg = match.legs[match.index];
  return canSwap(match) && leg.pick !== horse && leg.pair.includes(horse) && changePick(match,leg);
}

function reaction(match) {
  const choice = gridSuggestion(match.cells,2);
  if (match.stage === 0 && choice.tactic !== "連線") {
    const cell = [0,2,6,8].find(i => !match.cells[i]);
    if (cell != null) return { cell, tactic:"搶角" };
  }
  return choice;
}

function place(match, cells, side) {
  for (const cell of cells) match.cells[cell] = side;
  const result = boardResult(match.cells);
  if (result) finish(match, result);
  return !!result;
}

function finish(match, result) {
  match.result = result;
  match.phase = "result";
  match.done = true;
}

function next(match) {
  if (match.index === match.legs.length - 1) {
    finish(match, { winner:match.stage !== 2 && match.hits >= 2 ? 1 : 2, line:[] });
  } else {
    match.phase = "plan";
    match.index++;
    // Hold the previous finish photo until the next attack, with no timer.
  }
}

export function playCell(match, cell) {
  if (!Number.isInteger(cell) || match.cells[cell] !== 0) return false;
  const leg = match.legs[match.index];
  if (match.phase === "plan") {
    leg.target = cell;
    match.t = leg.open;
    match.phase = "run";
  } else if (match.phase === "reply") {
    leg.reply = cell;
    if (!place(match,[cell],1)) next(match);
  } else if (canDouble(match) && cell !== leg.target) {
    leg.extra = leg.extra === cell ? undefined : cell;
  } else return false;
  return true;
}

export function chooseRunner(match, horse) {
  return match.phase === "run" && lockPick(match,horse);
}

// Resolve the contested square before either side replies. A double replaces
// the second move, it never grants a third. A missed call still gets a reply.
export function tickSprint(match, seconds) {
  if (match.phase !== "run" || !(seconds > 0)) return;
  const leg = match.legs[match.index];
  match.t = Math.min(leg.end, match.t + seconds);
  if (match.t < leg.end) return;
  resolveCall(match,leg,leg.pick === leg.winner);
}

// Resolve both possibilities on scratch boards. The race result isn't needed.
export function forecast(match) {
  if (match.phase !== "run") return;
  const {target,extra} = match.legs[match.index];
  const simulate = hit => {
    const copy = { ...match, cells:match.cells.slice() };
    const leg = {target,extra};
    resolveCall(copy,leg,hit);
    return { winner:copy.result?.winner ?? 0, reply:leg.reply };
  };
  const hit = simulate(true);
  return { win:hit.winner, lose:simulate(false).winner, reply:hit.reply };
}

function resolveCall(match,leg,hit) {
  leg.hit = hit;
  if (leg.hit) match.hits++;
  match.last = leg;
  const double = leg.extra != null;
  if (double) match.doubled = true;
  if (place(match,double ? [leg.target,leg.extra] : [leg.target],leg.hit ? 1 : 2)) return;
  if (!double) {
    if (!leg.hit) {
      match.phase = "reply";
      return;
    }
    const { cell, tactic } = reaction(match);
    leg.reply = cell;
    leg.tactic = tactic;
    if (place(match,[cell],2)) return;
  }
  next(match);
}
