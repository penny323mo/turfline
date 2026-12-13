import test from "node:test";
import assert from "node:assert/strict";
import { newGame, newSeasonGame, start, settle, next, lockBendPick, lockLatePick, duelWindow, lockDuel,
  leaderTimeAt, snapshotAt, LENGTH, changeSpeed, setStraightAssist } from "../src/race.js";
import { duelCard } from "../src/meet.js";
import { finishReplay } from "../src/replay.js";

const seeded = seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) + 0.5) / 4294967296;
function running(n = 1) {
  const game = newGame(seeded(5), n);
  start(game, 1000, seeded(91 * n));
  return game;
}
const at = (r, t) => r.anchor + 1000 * t;

test("the closest pair is frozen at the leader's 200 m crossing even with a late first frame", () => {
  for (let n = 1; n <= 12; n++) {
    const game = running(n), r = game.race;
    const { pair, opens, closes } = duelWindow(r);
    assert.equal(opens, leaderTimeAt(r.plan, LENGTH - 200));
    assert.equal(closes, leaderTimeAt(r.plan, LENGTH - 80));
    const { ds, order } = snapshotAt(r, opens);
    const gaps = order.slice(1).map((runner, i) => ds[order[i]] - ds[runner]);
    const index = gaps.indexOf(Math.min(...gaps));
    assert.deepEqual(pair, order.slice(index, index + 2));
    assert.deepEqual(duelWindow(structuredClone(r)).pair, pair);
    assert.throws(() => lockDuel(game, pair[0], at(r, opens) - 1));
    for (const runner of [-1, "2", null, order.find(i => !pair.includes(i))])
      assert.throws(() => lockDuel(game, runner, at(r, opens) + 10));
    assert.throws(() => lockDuel(game, pair[0], at(r, closes)));
    lockDuel(game, pair[1], at(r, closes) - 1);
    assert.equal(r.duel.rival, pair[0]);
    assert.throws(() => lockDuel(game, pair[0], at(r, closes) - 1));
  }
});

test("duels respect clock changes and cannot enter match, budget or daily games", () => {
  const game = running(), r = game.race;
  const { opens, closes, pair } = duelWindow(r);
  for (const mode of [{ dailyChallenge: true }, { budgetAttempt: 1 }, { matchCode: "test" }])
    assert.throws(() => lockDuel({ ...game, ...mode }, pair[0], at(r, opens) + 1));
  changeSpeed(game, 2, r.anchor);
  const peer = structuredClone(game);
  assert.throws(() => lockDuel(peer, pair[0], at(r, closes / 2) + 1));
  lockDuel(peer, pair[0], at(r, opens / 2) + 1);
  setStraightAssist(game, true, r.anchor);
  const auto = at(r, opens - r.assistAt / 2);
  assert.throws(() => lockDuel(game, pair[1], auto - 1));
  lockDuel(game, pair[1], auto + 1);
  assert(Math.abs(r.duel.raceTime - opens - 0.001) < 1e-6);
});

test("a finish duel coexists with both predictions, leaves payouts untouched and only scores once", () => {
  for (const bend of [true, false]) {
    const game = running(), r = game.race;
    const { opens, pair } = duelWindow(r);
    const t = bend ? 16 : opens - 1;
    const runner = snapshotAt(r, t).order[bend ? 2 : 0];
    (bend ? lockBendPick : lockLatePick)(game, runner, bend ? 25 : 20, at(r, t));
    const without = structuredClone(game);
    const faster = pair.find(i => r.plan[i].finish === Math.min(...pair.map(j => r.plan[j].finish)));
    lockDuel(game, faster, at(r, opens) + 500);
    assert.equal(r.duel.points, undefined);
    for (const g of [game, without]) assert(settle(g, 150000));
    assert.equal(game.balance, without.balance);
    assert.deepEqual(r.latePick, without.race.latePick);
    assert.deepEqual(r.settlement, without.race.settlement);
    assert.equal(r.duel.points, 10);
    assert.deepEqual(game.history[0].duel, r.duel);
    assert.equal(settle(game, 150000), false);
    assert.throws(() => lockDuel(game, faster, at(r, opens) + 500));
    assert.equal(duelCard(game.history, 1).points, 10);
    const replay = finishReplay(r, () => 0, "duel");
    assert.equal(replay.from, opens);
    assert.equal(replay.to, Math.max(...pair.map(i => r.plan[i].finish)) + 0.65);
    assert.equal(finishReplay(without.race, () => 0, "duel").scope, "finish");
  }
});

test("season duel streaks cap at twenty, reset on a miss, skip and new day, and use official placings", () => {
  const game = newSeasonGame(seeded(5));
  const scores = [10, 15, 20, 20, 0, 10, 10, null, 10];
  for (const [i, score] of scores.entries()) {
    if (i) next(game, seeded(33 + i));
    start(game, 0, seeded(11 + i));
    const r = game.race, { pair, opens } = duelWindow(r);
    if (score !== null) {
      const [fast, slow] = [...pair].sort((a,b) => r.plan[a].finish - r.plan[b].finish);
      lockDuel(game, score ? fast : slow, at(r, opens) + 40);
    }
    settle(game, 150000);
    assert.equal(r.duel?.points ?? null, score);
    assert.equal(game.balance, 1000);
  }
  const first = duelCard(game.history, 1), second = duelCard(game.history, 2);
  assert.equal(first.points, 75);
  assert.equal(first.best, 4);
  assert.equal(first.streak, 1);
  assert.equal(second.points, 20);
  assert.equal(second.streak, 1);
  assert.deepEqual(second.rounds, [10, null, 10, undefined, undefined, undefined]);
});
