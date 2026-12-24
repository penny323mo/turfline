import { regularMeeting } from "./analyst.js";
import { profileFor } from "./runner-profile.js";

export const gridLines = [
  [0,1,2], [3,4,5], [6,7,8], [0,3,6], [1,4,7], [2,5,8], [0,4,8], [2,4,6],
];

// 0 is unclaimed, 1 the player, 2 the rival. A full board has an odd total.
export function boardResult(cells) {
  const line = gridLines.find(row => cells[row[0]] && row.every(i => cells[i] === cells[row[0]]));
  if (line) return { winner: cells[line[0]], line };
  if (cells.includes(0)) return null;
  return { winner: cells.filter(team => team === 1).length >= 5 ? 1 : 2, line: [] };
}

export function gridSuggestion(cells, side = 1) {
  let best;
  for (const cell of [4,0,2,6,8,1,3,5,7]) {
    if (cells[cell]) continue;
    const available = gridLines.filter(row => row.includes(cell));
    const chances = team => available.filter(row => row.filter(i => cells[i] === team).length === 2).length;
    const threats = team => available.filter(row => row.some(i => cells[i] === team) && !row.some(i => cells[i] === 3-team)).length;
    const win = chances(side), block = chances(3-side), fork = threats(side), stop = threats(3-side);
    const score = win * 1000 + block * 100 + fork * 6 + stop * 4 + available.length;
    if (!best || score > best.score) {
      const tactic = win ? "連線" : block ? "截擊" : fork >= 2 ? "雙線進攻" : stop >= 2 ? "拆雙線" :
        cell === 4 ? "搶中" : cell % 2 ? "佔邊" : "搶角";
      best = { cell, tactic, score };
    }
  }
  return best;
}

// Rotate through matched starters using only information from the public card.
// Both horses are fixed before either the player or the race RNG makes a choice.
export function gridPair(race, cell = 4) {
  const launch = i => profileFor(race, i).gate + profileFor(race, i).burst;
  const starters = race.probabilities.map((_, i) => i).sort((a,b) => launch(b) - launch(a) || a - b);
  const start = ((race.number + Math.floor(cell / 3) + 1) % 3) * 2;
  const pair = starters.slice(start, start + 2);
  return (race.number + Math.floor(cell / 3)) % 2 ? pair : pair.reverse();
}

// A new board is tentative until settlement. Cancelling it preserves the previous win.
export function cupPosition(game) {
  const cup = game.gridCup;
  if (cup && !boardResult(cup.cells)) return cup;
  return { cells: Array(9).fill(0), round: 0, shieldUsed: false,
    collection: cup?.collection?.slice() ?? Array(8).fill(0), quick: cup?.quick ?? 0,
    wins: cup?.wins ?? 0, losses: cup?.losses ?? 0, streak: cup?.streak ?? 0, best: cup?.best ?? 0 };
}

// Routes are advice, never an extra house rule. A blocked route can still
// be inspected in the album, but a different open one is offered for play.
export function gridRoutes(cup) {
  const routes = gridLines.map((line,id) => {
    const held = line.filter(i => cup.cells[i] === 1).length;
    const count = cup.collection?.[id] ?? 0;
    const priority = (id === cup.route ? 100 : 0) + (count ? 0 : 10) + 2 * held + Number(line.includes(4));
    return { id, line, count, priority };
  });
  return routes.filter(route => route.line.every(i => cup.cells[i] !== 2))
    .sort((a,b) => b.priority - a.priority || b.id - a.id);
}

export function gridGoal(cup, route) {
  const hint = gridSuggestion(cup.cells);
  if (!route || hint.tactic === "連線" || hint.tactic === "截擊" || route.line.includes(hint.cell)) return hint;
  const cell = [4,0,2,6,8,1,3,5,7].find(i => route.line.includes(i) && !cup.cells[i]);
  return cell == null ? hint : { cell, tactic: "追線" };
}

export function planGrid(game, cell, runner, route) {
  const { race } = game;
  if (!regularMeeting(game) || race.phase !== "open") throw Error("只可以喺自由賽事開跑前佈陣。");
  if (cell === null) {
    delete race.grid;
    return;
  }
  if (!Number.isInteger(cell) || cupPosition(game).cells[cell] !== 0) throw Error("請揀未被佔領嘅格。");
  if (!gridPair(race, cell).includes(runner)) throw Error("請揀今場對決嘅馬匹。");
  if (route != null && !gridRoutes(cupPosition(game)).some(r => r.id === route)) throw Error("呢條線已經俾對手封鎖。");
  race.grid = { cell, runner, ...(route != null && { route }) };
}

export function gridAttack(game, order) {
  const { race } = game, { runner, cell } = race.grid;
  const pair = gridPair(race, cell), attack = order.find(i => pair.includes(i)) === runner ? 1 : 2;
  const cells = cupPosition(game).cells.slice();
  cells[cell] = attack;
  const result = boardResult(cells);
  if (result) return { cells, attack, result };
  const { cell: target, tactic } = gridSuggestion(cells, 2);
  return { cells, attack, target, tactic };
}

// A call can move the contest, but never reclaim an occupied square.
// Prioritise a winning line, then the marked route, avoiding an instant
// loss when possible. The preview depends on the board alone.
export function callChoices({ cells, target }, route) {
  const choices = [];
  for (const cell of [4,0,2,6,8,1,3,5,7]) {
    if (cells[cell] || cell === target) continue;
    const outcome = side => {
      const preview = cells.slice();
      preview[cell] = side;
      return boardResult(preview)?.winner;
    };
    const win = outcome(1) === 1, risk = outcome(2) === 2;
    const marked = gridLines[route]?.includes(cell) && gridLines[route].every(i=>cells[i] !== 2);
    choices.push({cell, win, risk, score:4*win - 2*risk + Number(!!marked)});
  }
  return choices.sort((a,b)=>b.score-a.score);
}

export function closestPair({ ds, order }) {
  let best = Infinity, pair;
  for (let i = 1; i < order.length; i++) {
    const a = order[i-1], b = order[i], gap = ds[a] - ds[b];
    if (gap < best) {
      best = gap;
      pair = [a,b];
    }
  }
  return pair;
}

// A live preview may use either result. Never read a future finish order
// or write the provisional position into the saved cup.
export function gridPosition(grid, turn, won) {
  const cells = turn.cells.slice();
  if (!turn.pair) return cells;
  cells[turn.target] = won ? 1 : grid.shield ? 0 : 2;
  if (grid.counter && won) cells[grid.cell] = 1;
  return cells;
}

// Called only by the official settlement transaction. No wallet or ticket changes.
export function settleGrid(game, turn, order) {
  const { grid } = game.race;
  const cup = cupPosition(game);
  const won = turn.pair && order.find(i => turn.pair.includes(i)) === turn.guard;
  const cells = gridPosition(grid,turn,won);
  const move = { attack: turn.attack, earned: [] };
  if (turn.pair) {
    const defence = cells[turn.target];
    if (grid.call) move.from = turn.from;
    Object.assign(move, { target: turn.target, pair: turn.pair, guard: turn.guard, defence });
  }
  grid.result = move;
  const outcome = boardResult(cells);
  const record = { ...cup, cells, round: cup.round + 1,
    shieldUsed: cup.shieldUsed || !!(grid.shield || grid.counter || grid.call) };
  if (grid.route != null) record.route = grid.route;
  if (outcome) {
    if (outcome.winner === 1) {
      record.collection = cup.collection?.slice() ?? Array(8).fill(0);
      gridLines.forEach((line,id) => {
        if (line.every(i => cells[i] === 1) && record.collection[id]++ === 0) move.earned.push(id);
      });
      if (record.round === 2 && outcome.line.length) record.quick = (cup.quick ?? 0) + 1;
      record.wins++;
      record.streak++;
      record.best = Math.max(record.best, record.streak);
    } else {
      record.losses++;
      record.streak = 0;
    }
  }
  game.gridCup = record;
}
