import { courseLength, courseOval, courseStart, LENGTH, venueForRace } from "./course.js";
import { lockAnalyst } from "./analyst.js";
import { closestPair, cupPosition, gridAttack, gridPair, settleGrid } from "./grid-cup.js";
import { planLeadChanges } from "./gallop-lead.js";
import { planRacingLines } from "./traffic.js";
import { duelCard, meetNumber, meetRound, pointsByRank, racesPerMeet } from "./meet.js";
import { paceForRace, racePace } from "./race-pace.js";
import { distanceWeights, metresForRace } from "./race-distance.js";
import { bendPickDeadline, bendPickOpen, bendPickRewards, bendPickStart, latePickEnd, latePickOpen, latePickRewards } from "./late-pick.js";
import { conditionFrom, conditionWeight } from "./race-form.js";
import { chooseSurface, surfaceOf, turfProgress } from "./turf-surface.js";
import { activeCarry, sealCarry, settleCarry } from "./carry-ticket.js";
import { applyRunningStyle, chargeBend, profiles, recentBoost, recordCareers, tripRating } from "./runner-profile.js";
import { fieldOf, seasonField, startsFor } from "./roster.js";
import { seasonBook, seasonComplete, seasonRaces, seasonStandings } from "./season.js";
export { LENGTH } from "./course.js";
export const RUN_OUT_SECONDS = 8;
export const GATES = 3;
export { GATE_OPEN_SECONDS } from "./starting-gate.js";
export const STARTING_FUNDS = 1000;
export const BUDGET_START = 300;
export const BUDGET_GOAL = 360;
export const MATCH_START = 150;
export const MATCH_RACES = 3;
export const markets = { win: "獨贏", place: "位置", pair: "連贏", exacta: "二重彩", trio: "單T", trifecta: "三重彩" };
export const twoRunnerMarket = market => market === "pair" || market === "exacta";
export const podiumMarket = market => market === "trio" || market === "trifecta";
export const styles = ["領放", "跟前", "後上", "前置", "留後", "跟前"];
const names = [
  "翠谷短途盃",
  "晨曦草地錦標",
  "金葉短途挑戰盃",
  "銀灣紀念盃",
  "綠茵冠軍盃",
  "日落競速盃",
];
const strengths = [1.45, 1.19, 1.05, 0.92, 0.8, 0.7];
// The compact bend makes a wide start and a late move harder to recover from.
const bayWeights = [1.16, 1.08, 0.94, 1.08, 0.89, 0.92];

function uniform() {
  return (crypto.getRandomValues(new Uint32Array(1))[0] + 0.5) / 4294967296;
}
function raceCard(number, rng, metres = metresForRace(number), { classic = false, condition, history = [], legacy = false, season,
  venue = venueForRace(number), surface } = {}) {
  const pace = paceForRace(meetRound(number), meetNumber(number));
  const form = racePace({ pace });
  const aptitude = distanceWeights({ metres });
  const samples = strengths.map(() => rng());
  const dayForm = classic ? undefined : condition ?? conditionFrom(samples);
  const bay = !classic && venue === "bay";
  const ground = surfaceOf({ surface: classic ? "good" : surface ?? chooseSurface(samples) });
  const field = season && seasonField(meetNumber(number), season.number);
  const runners = fieldOf({ field });
  const ratings = !classic && !legacy && runners.map((horse, i) => ({
    trip: tripRating(horse.profile ?? profiles[i], metres, pace),
    form: recentBoost(field ? startsFor(history, { field }, i) : history, i),
  }));
  const weights = strengths.map((base, i) => (runners[i].strength ?? base) * form.weight[i] * aptitude[i] * (0.7 + 0.65 * samples[i]) *
    conditionWeight(dayForm?.[i]) * (bay ? bayWeights[i] : 1) * ground.weight[i] *
    (ratings ? (ratings[i].trip / 82) * (1 + ratings[i].form / 100) : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  return {
    number,
    name: names[meetRound(number) - 1],
    metres,
    ...(bay && { venue }),
    ...(dayForm && { condition: dayForm }),
    ...(ratings && { ratings }),
    ...(field && { field }),
    ...(ground.id === "wet" && { surface: ground.id }),
    pace,
    probabilities: weights.map((w) => w / total),
    phase: "open",
    tickets: [],
    plan: null,
    anchor: 0,
    elapsed: 0,
    speed: 1,
    settlement: null,
  };
}
export function newGame(rng = uniform, raceNumber = 1, metres, options) {
  return {
    version: 1,
    balance: STARTING_FUNDS,
    race: raceCard(raceNumber, rng, metres, options),
    history: [],
  };
}
export function newBudgetGame(rng = uniform) {
  return { ...newGame(rng), budgetAttempt: 1, balance: BUDGET_START };
}
export function newSeasonGame(rng = uniform, number = 1) {
  const season = { number, picks: {}, records: [] };
  return { ...newGame(rng, 1, undefined, { season }), season };
}
export function startNextSeason(game, rng = uniform) {
  if (!seasonComplete(game)) throw Error("跑完今季先可以開始新一季。");
  const { number, records } = game.season;
  const { points, level, missions, wins, badges } = seasonBook(game);
  const nextGame = newSeasonGame(rng, number + 1);
  nextGame.season.records = [...records, { number, points, title: level.name, missions, wins,
    badges: badges.filter(([, earned]) => earned).map(([name]) => name), champion: seasonStandings(game)[0].id }];
  delete game.meetPicks;
  Object.assign(game, nextGame);
}
export function budgetComplete(game) {
  return !!game.budgetAttempt && game.race.number === racesPerMeet && game.race.phase === "settled";
}
export function matchComplete(game) {
  return !!game.matchCode && game.race.number === MATCH_RACES && game.race.phase === "settled";
}
export const fixedWallet = game => Boolean(game.budgetAttempt || game.matchCode);
export function restartBudget(game, rng = uniform) {
  if (!budgetComplete(game)) throw Error("完成六場先可以再挑戰。");
  game.budgetAttempt++;
  game.balance = BUDGET_START;
  game.race = raceCard(1, rng);
  game.history = [];
  delete game.careers;
  delete game.meetPicks;
}
// The first three draws use the same weights without replacement as drawPlan.
function podiumProbability(p, market, picks) {
  const ordered = (a, b, c) => p[a] * p[b] / (1 - p[a]) * p[c] / (1 - p[a] - p[b]);
  if (market === "trifecta") return ordered(...picks);
  // Keep the sum (and its price rounding) identical for every ordering of a trio.
  const [a, b, c] = [...picks].sort((x, y) => x - y);
  return ordered(a, b, c) + ordered(a, c, b) + ordered(b, a, c) +
    ordered(b, c, a) + ordered(c, a, b) + ordered(c, b, a);
}
export function odds(race, market, picks) {
  if (
    !Object.hasOwn(markets, market) ||
    !Array.isArray(picks) || picks.includes(undefined) ||
    picks.length !== (podiumMarket(market) ? 3 : twoRunnerMarket(market) ? 2 : 1) ||
    new Set(picks).size !== picks.length ||
    picks.some((n) => !Number.isInteger(n) || n < 0 || n >= 6)
  )
    throw Error("請選擇有效嘅出賽馬匹。");
  const p = race.probabilities;
  const a = picks[0],
    b = picks[1];
  let probability = p[a];
  if (market === "place")
    probability += p.reduce(
      (sum, other, i) => sum + (i === a ? 0 : (other * p[a]) / (1 - other)),
      0,
    );
  if (market === "pair")
    probability = p[a] * p[b] * (1 / (1 - p[a]) + 1 / (1 - p[b]));
  if (market === "exacta")
    probability = p[a] * p[b] / (1 - p[a]);
  if (podiumMarket(market))
    probability = podiumProbability(p, market, picks);
  return Math.max(1.1, Math.floor(9.2 / probability) / 10);
}
export const returns = (stake, price) =>
  Math.floor((stake * Math.round(price * 10)) / 10);
function requireOpen(race) {
  if (race.phase !== "open") throw Error("今場已經封盤。");
}
export function requireStake(game, stake) {
  if (!Number.isSafeInteger(stake) || stake < 10 || stake % 10)
    throw Error("注碼須為 10 的正整數倍。");
  if (stake > game.balance) throw Error("代幣餘額不足。");
}
export function wager(game, { market, picks, stake, id }) {
  const race = game.race;
  if (race.tickets.some((t) => t.id === id)) return;
  requireOpen(race);
  if (podiumMarket(market) && (game.dailyChallenge || fixedWallet(game)))
    throw Error("單T同三重彩只喺正賽同賽季開放。");
  const price = odds(race, market, picks);
  requireStake(game, stake);
  if (race.tickets.length >= 100) throw Error("每場最多 100 張注單。");
  race.tickets.push({ id, market, picks: [...picks], stake, price });
  game.balance -= stake;
}
export function cancel(game, id) {
  requireOpen(game.race);
  const index = game.race.tickets.findIndex((t) => t.id === id);
  if (index < 0) return;
  game.balance += game.race.tickets.splice(index, 1)[0].stake;
}
function drawPlan(race, rng, finishModel) {
  // Sequential weighted sampling gives the same order probabilities used in the odds board.
  const remaining = race.probabilities.map((p, i) => ({ p, i }));
  const pace = racePace(race);
  const metres = courseLength(race);
  let finish = (67 + rng() * 3) * (metres / LENGTH) * surfaceOf(race).timeFactor;
  const plan = new Array(6);
  const order = [];
  while (remaining.length) {
    let mark = rng() * remaining.reduce((acc, h) => acc + h.p, 0);
    let index = remaining.findIndex((h) => (mark -= h.p) < 0);
    if (index === -1) index = remaining.length - 1;
    const { i } = remaining.splice(index, 1)[0];
    order.push(i);
    plan[i] = {
      finish,
      metres,
      ...(race.venue && { venue: race.venue }),
      ...(race.surface && { surface: race.surface }),
      early:
        [0.016, 0.006, -0.012, 0.010, -0.016, 0.002][i] + pace.early[i] + (rng() - 0.5) * 0.012,
      surge: pace.surge[i] + (rng() - 0.5) * 0.021,
      paceBias: pace.bias,
    };
    finish += 0.09 + rng() * 0.43;
  }
  finishModel?.(plan, order, rng);
  return plan;
}
// Adjust the run-in after the weighted draw. The order and the posted odds
// stay coupled, and the change in stride speed eases to zero at the post.
function stretchWeight(fraction) {
  const u = (fraction - 0.62) / 0.38;
  return u > 0 ? 16 * (u * (1 - u)) ** 2 : 0;
}
// Existing v1 match invitations must still replay the exact same race.
const legacyFinishes = [
  { margin: [0.035, 0.13], at200: [0.45, 1.35] },
  { margin: [0.12, 0.30], at200: [2, 5], chase: true },
  { margin: [0.60, 1.15], at200: [6, 10.5] },
];
const sampleRange = ([min, max], rng) => min + (max - min) * rng();
function legacyFinish(plan, order, rng) {
  const pattern = legacyFinishes[Math.floor(rng() * legacyFinishes.length)];
  const [winner, second, ...pack] = order.map(i => plan[i]);
  const gap = sampleRange(pattern.margin, rng);
  const shift = winner.finish + gap - second.finish;
  for (const horse of [second, ...pack]) horse.finish += shift;

  const marker = LENGTH - latePickEnd;
  const time = leaderTimeAt(plan, marker);
  const [first, chasing] = pattern.chase ? [second, winner] : [winner, second];
  const separation = sampleRange(pattern.at200, rng);
  const packOffset = Math.max(0, Math.max(...pack.map(h => distance(h, time))) - (marker - separation - 0.8));
  const targets = [[first, marker], [chasing, marker - separation],
    ...pack.map(h => [h, distance(h, time) - packOffset])];
  for (const [horse, target] of targets)
    horse.stretch = (target - distance(horse, time)) / stretchWeight(time / horse.finish);
}

function varyFinish(plan, order, rng) {
  const [winner, second] = order.map(i => plan[i]);
  const secondTime = second.finish;
  // Sample the finish margin independently of who leads at the betting cut-off.
  // Compress the following gaps together so three or more runners can contest
  // the post, without ever reversing the order from the weighted draw.
  const gap = 0.035 + 0.84 * rng() ** 2;
  const spread = 0.23 + 0.87 * rng();
  for (const horse of plan) {
    if (horse !== winner)
      horse.finish = winner.finish + gap + (horse.finish - secondTime) * spread;
    // Independent lead and acceleration at the peak of the stretch envelope.
    // An early move can fade, a waiting runner can pass several rivals.
    horse.stretch = (rng() - 0.5) * 17;
    horse.drive = (rng() - 0.5) * 12;
  }
}
export function start(game, now = Date.now(), rng = uniform) {
  requireOpen(game.race);
  sealCarry(game);
  lockAnalyst(game);
  const race = game.race;
  const finishModel = game.dailyChallenge ? null : game.matchCode?.startsWith("v1-") ? legacyFinish : varyFinish;
  race.plan = drawPlan(race, rng, finishModel);
  if (race.ratings && finishModel) {
    applyRunningStyle(race.plan, race, rng);
    chargeBend(race.plan, planRacingLines(race.plan, distance, runOutEnd(race)), race);
  }
  const lines = planRacingLines(race.plan, distance, runOutEnd(race));
  race.plan.forEach((h, i) => {
    h.line = lines[i];
    h.leadChanges = planLeadChanges(h,i);
  });
  race.phase = "running";
  race.anchor = now + GATES * 1000;
  race.elapsed = 0;
}
export function elapsed(race, now = Date.now()) {
  if (!race.plan) return 0;
  const delta = (now - race.anchor) / 1000;
  let t = race.elapsed + delta * (delta < 0 ? 1 : race.speed);
  // Apply the change at the exact crossing, even in a suspended/background tab.
  if (race.assistAt != null && t > race.assistAt) t = race.assistAt + (t - race.assistAt) / 2;
  return race.phase === "settled" ? Math.min(runOutEnd(race), t) : t;
}
export function runOutEnd(race) {
  return Math.max(...race.plan.map(h => h.finish)) + RUN_OUT_SECONDS;
}
// Integral of a smooth deceleration from the runner's exact line speed to zero.
function lineSpeed(h) {
  const ground = surfaceOf(h);
  const factor = h.ramp ? 1 - Math.exp(-1 / h.ramp) : ground.lineFactor;
  return courseLength(h) * factor / (h.finish * (h.normalisation ?? ground.normalisation));
}
// Runners finishing with a stronger surge ease off later. The bounded term
// has zero slope at either end and keeps every deceleration monotonic.
function pullUpBias(h) {
  return 0.64 * Math.tanh(62 * h.surge);
}
export function stopDistance(h) {
  return LENGTH + lineSpeed(h) * RUN_OUT_SECONDS * (0.5 + 2 * pullUpBias(h) / 15);
}
export function changeSpeed(game, speed, now = Date.now()) {
  if (![1, 2].includes(speed) || game.race.phase !== "running") return;
  const r = game.race;
  const t = elapsed(r, now);
  if (t >= 0) {
    r.elapsed = t;
    r.anchor = now;
  }
  r.speed = speed;
  delete r.assistAt;
}
export function playbackSpeed(race, time) {
  return race.assistAt != null && time >= race.assistAt ? 1 : race.speed;
}
export function setStraightAssist(game, enabled, now = Date.now()) {
  const r = game.race;
  if (r.phase !== "running" || r.speed !== 2 || r.latePick) return;
  const entry = leaderTimeAt(r.plan, courseOval(r).near);
  if (elapsed(r, now) >= entry) {
    if (enabled || r.assistAt != null) changeSpeed(game, 1, now);
  } else if (enabled) r.assistAt = entry;
  else delete r.assistAt;
}
// Return the position on the course centreline. The common finish stays at LENGTH.
export function distance(h, t) {
  if (t <= 0) return courseStart(h);
  if (t >= h.finish) {
    const u = Math.min(1, (t - h.finish) / RUN_OUT_SECONDS);
    if (u === 1) return stopDistance(h);
    const coasting = u - u ** 3 + u ** 4 / 2;
    const easing = 4 * u ** 3 * (1 / 3 - u / 2 + u * u / 5);
    return LENGTH + lineSpeed(h) * RUN_OUT_SECONDS * (coasting + pullUpBias(h) * easing);
  }
  const u = t / h.finish;
  const ground = surfaceOf(h);
  const ramp = h.ramp ?? ground.ramp;
  const acceleration = ramp * (1 - Math.exp(-u / ramp));
  const start = (u - acceleration) / (h.normalisation ?? ground.normalisation);
  const wave = Math.sin(Math.PI * u);
  const stretch = ((h.stretch ?? 0) + (h.drive ?? 0) * (u - 0.81) / 0.19) * stretchWeight(u);
  const position = courseStart(h) + courseLength(h) *
    (start +
      wave * wave * ((h.paceBias ?? 0) + h.early * (1 - u) + h.surge * Math.sin(2 * Math.PI * u)));
  return turfProgress(h, position, ground) + stretch;
}
export function leaderTimeAt(plan, marker) {
  // Find when the first nose reaches the marker, even if the lead changes.
  let lo = 0, hi = Math.min(...plan.map(horse => horse.finish));
  if (marker < LENGTH) {
    while (hi - lo > 0.00001) {
      const t = (lo + hi) / 2;
      if (plan.some(horse => distance(horse, t) >= marker)) hi = t;
      else lo = t;
    }
  }
  return hi;
}
// A handover locks when the leader reaches the mark. Time each runner from
// its own crossing, so an early lead gives no head start in the next leg.
const splitsByPlan = new WeakMap();
export function relaySplits(race) {
  if (splitsByPlan.has(race.plan)) return splitsByPlan.get(race.plan);
  const metres = courseLength(race);
  let starts = race.plan.map(() => 0);
  const legs = [1, 2, 3].map(part => {
    const end = Math.round(metres * part / 3);
    const times = race.plan.map(h => leaderTimeAt([h], courseStart(race) + end));
    const seconds = times.map((t, i) => t - starts[i]);
    const ranks = seconds.map(t => 1 + seconds.filter(other => other < t).length);
    const leg = { starts, times, seconds, ranks, end, lock: Math.min(...times), official: Math.max(...times) };
    starts = times;
    return leg;
  });
  splitsByPlan.set(race.plan, legs);
  return legs;
}
export function relayResults(race, t) {
  return relaySplits(race).map((leg, i) => {
    if (t < leg.official) return null;
    const runner = race.relay.runners[i], rank = leg.ranks[runner];
    return { runner, rank, seconds: leg.seconds[runner], points: pointsByRank[rank - 1] };
  });
}
export function snapshot(race, now = Date.now()) {
  return snapshotAt(race, elapsed(race, now));
}
export function snapshotAt(race, t) {
  const ds = race.plan.map((h) => distance(h, t));
  const order = ds
    .map((_, i) => i)
    .sort(
      (a, b) => {
        if (t >= race.plan[a].finish && t >= race.plan[b].finish)
          return race.plan[a].finish - race.plan[b].finish;
        return ds[b] - ds[a] || (t > 0 ? race.plan[a].finish - race.plan[b].finish : a - b);
      },
    );
  return {
    t,
    ds,
    order,
    remaining: Math.max(0, Math.ceil(LENGTH - Math.max(...ds))),
  };
}
// Only a called square has a known matchup before 600 m. Never look ahead
// to the closest pair or write either square before settlement.
const gridClocks = new WeakMap();
export function gridTurn(game, time) {
  const { race } = game, { grid, plan } = race;
  if (!grid || race.phase !== "running") return null;
  let clock = gridClocks.get(plan);
  if (!clock) {
    clock = { first: leaderTimeAt(plan, courseStart(race) + 200),
      open: leaderTimeAt(plan, LENGTH - 600), close: leaderTimeAt(plan, LENGTH - 300) };
    gridClocks.set(plan, clock);
  }
  const { first, open, close } = clock;
  if (time < first) return { phase: "attack" };
  // Only cache plan-derived positions. Board state may change between tabs.
  clock.order ??= snapshotAt(race, first).order;
  const claim = gridAttack(game, clock.order);
  if (claim.result) return { phase: "complete", ...claim };
  if (grid.call) {
    const { target, runner } = grid.call;
    return { ...claim, phase: time < open ? "called" : "locked", open,
      from:claim.target, target, pair:gridPair(race,target), guard:runner };
  }
  if (time < open) return { phase: "claimed", ...claim, open };
  const pair = clock.pair ??= closestPair(snapshotAt(race, open));
  return { phase: time < close ? "defend" : "locked", ...claim, open, close, pair, guard: grid.counter ? pair[1] : grid.guard ?? pair[0] };
}

// Checking the live board inside the save transaction also rejects a stale
// preview from another tab. Opening the board itself never spends the shield.
export function callGrid(game, target, runner, now = Date.now()) {
  const { race } = game;
  const turn = gridTurn(game,elapsed(race,now));
  if (turn?.phase !== "claimed") throw Error("搶格後至餘 600 米前先可以叫陣。");
  if (cupPosition(game).shieldUsed) throw Error("今局已經用咗護盾。");
  if (!Number.isInteger(target) || turn.cells[target] !== 0 || target === turn.target)
    throw Error("請揀原定攻點以外嘅空格。");
  if (!gridPair(race,target).includes(runner)) throw Error("請揀呢格對決嘅馬匹。");
  race.grid.call = { target, runner };
}

export function withdrawGridCall(game, expected, now = Date.now()) {
  const { race } = game;
  const turn = gridTurn(game,elapsed(race,now));
  if (turn?.phase !== "called") throw Error("未有叫陣或者已經截止。");
  if (turn.target !== expected?.target || turn.guard !== expected?.runner)
    throw Error("另一個分頁已經改咗叫陣。");
  delete race.grid.call;
}

export function defendGrid(game, action, now = Date.now()) {
  const race = game.race;
  const turn = gridTurn(game, elapsed(race, now));
  if (turn?.phase !== "defend") throw Error("餘 600 至 300 米先可以防守。");
  const { grid } = race;
  if (action === "withdraw") {
    if (!grid.counter) throw Error("未有反攻可以撤回。");
    // The underlying guard remains untouched, including the automatic choice.
    delete grid.counter;
    return;
  }
  if (grid.counter) throw Error("反攻已揀定追兵。改揀前請先撤回。");
  if (action === "shield" || action === "counter") {
    if (grid.shield || cupPosition(game).shieldUsed) throw Error("今局已經用咗護盾。");
    if (action === "counter" && turn.attack !== 2) throw Error("今場失格先可以反攻。");
    grid[action] = true;
  } else {
    if (!turn.pair.includes(action)) throw Error("請揀防守對決嘅馬匹。");
    grid.guard = action;
  }
}

export function lockLatePick(game, runner, quotedReward, now = Date.now()) {
  lockPrediction(game, runner, quotedReward, now, false);
}
export function lockBendPick(game, runner, quotedReward, now = Date.now()) {
  lockPrediction(game, runner, quotedReward, now, true);
}
function lockPrediction(game, runner, quotedReward, now, bend) {
  const r = game.race;
  if (r.latePick) throw Error("每場只可預測一次。");
  if (r.phase !== "running") throw Error("競猜只喺賽事進行時開放。");
  if (bend && game.dailyChallenge) throw Error("每日直路挑戰喺入直路後揀頭馬。");
  const frame = snapshot(r, now);
  if (bend && !bendPickOpen(r, frame))
    throw Error("彎位競猜喺頭馬跑過 " + bendPickStart + " 米後開放，最後 " + bendPickDeadline(r) + " 米時截止。");
  if (!bend && !latePickOpen(r, frame)) throw Error("尾段預測只喺入直路至最後 200 米前開放。");
  const rank = frame.order.indexOf(runner);
  if (rank < 0) throw Error("請揀一匹有效嘅馬。");
  const reward = (bend ? bendPickRewards : latePickRewards)[rank];
  if (!reward) throw Error("彎位競猜只可揀暫排第 3 至 6 位嘅馬。");
  if (reward !== quotedReward) throw Error("走位已變，請按最新獎勵再揀。");
  if (bend) delete r.assistAt;
  r.latePick = { runner, rank: rank + 1, reward, raceTime: frame.t, ...(bend && { kind: "bend" }) };
}
export function bendPickRank(race) {
  const pick = race.latePick;
  return pick.checkpointRank ?? snapshotAt(race, leaderTimeAt(race.plan, courseOval(race).near)).order.indexOf(pick.runner) + 1;
}
export const duelEnd = 80;
const duels = new WeakMap();
export function duelWindow(race) {
  // Fix the pair at the crossing, independent of rendering speed and tab visibility.
  if (!duels.has(race.plan)) {
    const opens = leaderTimeAt(race.plan, LENGTH - latePickEnd);
    const closes = leaderTimeAt(race.plan, LENGTH - duelEnd);
    const { order, ds } = snapshotAt(race, opens);
    let nearest = 0;
    const gap = i => ds[order[i]] - ds[order[i + 1]];
    for (let i = 1; i < order.length - 1; i++) if (gap(i) < gap(nearest)) nearest = i;
    duels.set(race.plan, { opens, closes, pair: order.slice(nearest, nearest + 2) });
  }
  return duels.get(race.plan);
}
export function lockDuel(game, runner, now = Date.now()) {
  const r = game.race;
  if (game.dailyChallenge || fixedWallet(game) || r.phase !== "running")
    throw Error("單挑只喺正賽同賽季進行時開放。");
  if (r.duel) throw Error("今場已揀單挑馬。");
  const { opens, closes, pair } = duelWindow(r);
  const raceTime = elapsed(r, now);
  if (!(raceTime >= opens && raceTime < closes)) throw Error("單挑喺餘下 200 米開放，80 米截止。");
  if (!pair.includes(runner)) throw Error("請揀其中一匹單挑馬。");
  r.duel = { runner, rival: pair.find(i => i !== runner), raceTime };
}
export function podiumScore({ market, picks }, order) {
  const ranks = picks.map(i => order.indexOf(i) + 1);
  const placed = ranks.filter(rank => rank > 0 && rank <= 3).length;
  const hits = ranks.map((rank, i) => market === "trifecta" ? rank === i + 1 : rank > 0 && rank <= 3);
  return { ranks, placed, hits, won: hits.every(Boolean) };
}
function ticketWon(ticket, order) {
  if (podiumMarket(ticket.market)) return podiumScore(ticket, order).won;
  if (ticket.market === "win") return ticket.picks[0] === order[0];
  if (ticket.market === "exacta") return ticket.picks.every((i, rank) => i === order[rank]);
  return ticket.picks.every(i => i === order[0] || i === order[1]);
}
export function settle(game, now = Date.now()) {
  const r = game.race;
  if (
    r.phase !== "running" ||
    elapsed(r, now) < Math.max(...r.plan.map((h) => h.finish))
  )
    return false;
  const order = r.plan
    .map((_, i) => i)
    .sort((a, b) => r.plan[a].finish - r.plan[b].finish);
  const totals = { stake: 0, paid: 0 };
  for (const ticket of r.tickets) {
    ticket.paid = ticketWon(ticket, order) ? returns(ticket.stake, ticket.price) : 0;
    totals.stake += ticket.stake;
    totals.paid += ticket.paid;
  }
  const carry = settleCarry(game, order, totals);
  r.settlement = { order, ...totals };
  if (r.grid) settleGrid(game, gridTurn(game, Infinity), order);
  r.phase = "settled";
  const pick = r.latePick;
  if (pick) {
    if (pick.kind === "bend") pick.checkpointRank = bendPickRank(r);
    const won = pick.kind === "bend" ? pick.checkpointRank <= 2 : pick.runner === order[0];
    pick.paid = won ? pick.reward : 0;
  }
  game.balance += totals.paid + (fixedWallet(game) ? 0 : pick?.paid ?? 0);
  if (r.duel) {
    const { runner, rival } = r.duel;
    r.duel.points = order.indexOf(runner) < order.indexOf(rival)
      ? duelCard(game.history, meetNumber(r.number)).reward : 0;
  }
  if (r.relay) r.relay.results = relayResults(r, Infinity);
  const last400 = LENGTH - 400;
  const before = snapshotAt(r, leaderTimeAt(r.plan, last400)).order;
  if (!game.season) recordCareers(game, order);
  game.history.unshift({
    number: r.number,
    ...(r.field && { field: r.field.slice() }),
    name: r.name,
    metres: courseLength(r),
    ...(r.venue && { venue: r.venue }),
    ...(r.surface && { surface: r.surface }),
    order,
    stake: totals.stake,
    paid: totals.paid,
    times: r.plan.map((h) => h.finish),
    sectionals: r.plan.map((horse, i) => ({
      last400: horse.finish - leaderTimeAt([horse], last400),
      gained: before.indexOf(i) - order.indexOf(i),
    })),
    tickets: structuredClone(r.tickets),
    ...(carry && { carry }),
    ...(r.latePick && { latePick: { ...r.latePick } }),
    ...(r.duel && { duel: { ...r.duel } }),
    ...(r.versus && { versus: { ...r.versus } }),
    ...(r.relay && { relay: structuredClone(r.relay) }),
  });
  game.history = game.history.slice(0, game.season ? seasonRaces : 20);
  return true;
}
export function next(game, rng = uniform) {
  if (game.race.phase !== "settled") throw Error("請等待今場賽事完成。");
  if (budgetComplete(game)) throw Error("限額挑戰已完成，可以開新一局。");
  if (seasonComplete(game)) throw Error("本季已完結，請查看賽季總結。");
  if (matchComplete(game)) throw Error("三場對戰已完成。");
  const number = game.race.number + 1;
  const condition = meetRound(number) === 1 ? undefined : game.race.condition;
  game.race = raceCard(number, rng, undefined, { condition, history: game.history, season: game.season,
    legacy: game.matchCode && !game.matchCode.startsWith("v3-"), surface: game.matchCode ? "good" : undefined });
}
export function refill(game) {
  if (game.matchCode) throw Error("好友對戰唔可以補充代幣。");
  if (game.budgetAttempt) throw Error("限額挑戰唔可以補充代幣。");
  if (
    game.balance >= 10 ||
    game.race.phase !== "open" ||
    game.race.tickets.length || activeCarry(game)
  )
    throw Error("現時仍可使用已有代幣或注單。");
  game.balance += STARTING_FUNDS;
}
