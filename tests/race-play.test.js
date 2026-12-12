import test from "node:test";
import assert from "node:assert/strict";
import { bendPickRank, budgetComplete, BUDGET_START, distance, GATES, leaderTimeAt, LENGTH, lockBendPick, lockLatePick,
  newBudgetGame, newGame, next, odds, refill, restartBudget, settle, snapshot, snapshotAt, start, wager } from "../src/race.js";
import { bendExit, courseLength, courseStart } from "../src/course.js";
import { horses, laneX } from "../src/data.js";
import { linePose, racingDistance } from "../src/racing-line.js";
import { raceMoments } from "../src/race-moments.js";
import { bendPickOpen, bendPickRewards, latePickForm, latePickRewards } from "../src/late-pick.js";
import { finishReplay } from "../src/replay.js";
import { playerCard } from "../src/meet.js";

const midpointRoll = () => 0.5;
const seeded = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) + 0.5) / 4294967296;

test("race pace changes the same horse’s chance and the field’s actual early pace", () => {
  const races = [];
  for (const [index, pace] of ["even", "fast", "slow"].entries()) {
    const game = newGame(midpointRoll, index + 1, LENGTH);
    assert.equal(game.race.pace, pace);
    const earlyHorseOdds = odds(game.race, "win", [0]);
    const closingHorseOdds = odds(game.race, "win", [4]);
    start(game, 1000, midpointRoll);
    const horse = game.race.plan[0];
    const atHalfTime = distance(horse, horse.finish / 2);
    for (const runner of game.race.plan) {
      let previous = 0;
      for (let t = 0.25; t < runner.finish; t += 0.25) {
        const d = distance(runner, t);
        assert.ok(d > previous && d < 1200);
        previous = d;
      }
      assert.equal(distance(runner, runner.finish), 1200);
    }
    races.push({ earlyHorseOdds, closingHorseOdds, atHalfTime });
  }
  const [even, fast, slow] = races;
  assert.ok(fast.atHalfTime > even.atHalfTime + 60 && slow.atHalfTime < even.atHalfTime - 40);
  assert.ok(fast.earlyHorseOdds > even.earlyHorseOdds && slow.earlyHorseOdds < even.earlyHorseOdds);
  assert.ok(fast.closingHorseOdds < even.closingHorseOdds && slow.closingHorseOdds > even.closingHorseOdds);
});

test("scheduled trips change the posted odds and start location while sharing four split markers", () => {
  const [short, standard, long] = [1000, LENGTH, 1400].map(metres => newGame(midpointRoll, 1, metres));
  assert.ok(odds(short.race, "win", [0]) < odds(standard.race, "win", [0]));
  assert.ok(odds(long.race, "win", [4]) < odds(standard.race, "win", [4]));
  assert.ok(odds(short.race, "win", [4]) > odds(standard.race, "win", [4]));
  for (const game of [short, standard, long]) {
    start(game, 0, midpointRoll);
    const race = game.race, gate = courseStart(race);
    for (const [i, runner] of race.plan.entries()) {
      assert.equal(distance(runner, -1), gate);
      assert.equal(racingDistance(runner, i, gate), 0);
      assert.equal(racingDistance(runner, i, gate + 20), 20);
      assert.equal(linePose(runner, i, gate + 20).offset, laneX(i));
      let walked = 0, before = linePose(runner, i, gate);
      for (let mark = gate + 1; mark <= LENGTH; mark++) {
        const here = linePose(runner, i, mark);
        walked += Math.hypot(here.x - before.x, here.z - before.z);
        before = here;
      }
      assert.ok(Math.abs(racingDistance(runner, i, LENGTH) - walked) < 0.03);
      assert.equal(distance(runner, runner.finish), LENGTH);
    }
    const gateFrame = snapshot(race, GATES * 1000);
    assert.equal(gateFrame.remaining, courseLength(race));
    assert.deepEqual(gateFrame.order, horses.map((_, i) => i));
    const markers = [gate + 100, bendExit, LENGTH - 200, LENGTH];
    for (const [index, moment] of raceMoments(race).entries()) {
      const at = snapshotAt(race, moment.time);
      assert.ok(Math.abs(at.ds[moment.leader] - markers[index]) < 0.001);
    }
    assert.equal(settle(game, 100000), true);
    assert.equal(game.history[0].metres, courseLength(race));
  }
  assert.ok(short.race.plan[0].finish < standard.race.plan[0].finish);
  assert.ok(standard.race.plan[0].finish < long.race.plan[0].finish);
});

test("a stored 1,200-metre card keeps its trip and prices before moving onto the new programme", () => {
  const game = newGame(midpointRoll, 2, LENGTH);
  const posted = odds(game.race, "exacta", [1, 0]);
  delete game.race.metres;
  const restored = structuredClone(game);
  assert.equal(odds(restored.race, "exacta", [1, 0]), posted);
  start(restored, 0, midpointRoll);
  assert.equal(snapshotAt(restored.race, 0).remaining, LENGTH);
  assert.equal(settle(restored, 100000), true);
  next(restored, midpointRoll);
  assert.equal(courseLength(restored.race), 1400);
  assert.equal(restored.history[0].metres, LENGTH);
});

test("late picks lock inside the live window at the quoted reward and pay once", () => {
  const game = newGame(midpointRoll);
  assert.throws(() => lockLatePick(game, 0, 20, 1000), /賽事進行/);
  start(game, 1000, midpointRoll);
  // Existing plans omit these fields and still support live predictions.
  delete game.race.pace;
  game.race.plan.forEach(horse => delete horse.paceBias);
  assert.throws(() => lockLatePick(game, 0, 20, 34000), /最後 200/);
  assert.throws(() => lockLatePick(game, 0, 20, 69000), /最後 200/);
  const during = 51000;
  const raceTime = snapshot(game.race, during).t;
  const winner = game.race.plan.findIndex(horse => horse.finish === Math.min(...game.race.plan.map(h => h.finish)));
  const rank = snapshot(game.race, during).order.indexOf(winner);
  const reward = latePickRewards[rank];
  assert.throws(() => lockLatePick(game, winner, 0, during), /走位已變/);
  assert.throws(() => lockLatePick(game, -1, reward, during), /有效/);
  assert.equal(game.race.latePick, undefined);
  lockLatePick(game, winner, reward, during);
  assert.equal(game.balance, 1000);
  const saved = JSON.parse(JSON.stringify(game));
  assert.throws(() => lockLatePick(saved, winner, reward, during + 1000), /一次/);
  assert.equal(settle(saved, 100000), true);
  assert.equal(settle(saved, 110000), false);
  assert.equal(saved.balance, 1000 + reward);
  assert.equal(saved.race.settlement.paid, 0);
  assert.deepEqual(saved.history[0].latePick, { runner: winner, rank: rank + 1, reward, raceTime, paid: reward });
  let clock = 100;
  const replay = finishReplay(saved.race, () => clock, "pick");
  assert.equal(replay.position(), raceTime);
  assert.equal(replay.playing, false);
  assert.equal(replay.from, raceTime - 3);
  assert.ok(replay.to > saved.race.plan[winner].finish);
  replay.toggle();
  clock += 2;
  assert.equal(replay.position(), raceTime + 1);
  assert.equal(saved.balance, 1000 + reward);
  const oldRace = structuredClone(saved.race);
  delete oldRace.latePick.raceTime;
  assert.equal(finishReplay(oldRace, () => clock, "pick").scope, "finish");
  next(saved, midpointRoll);
  assert.equal(saved.race.latePick, undefined);

  const loser = snapshot(game.race, during).order.find(runner => runner !== winner);
  delete game.race.latePick;
  lockLatePick(game, loser, latePickRewards[snapshot(game.race, during).order.indexOf(loser)], during);
  settle(game, 100000);
  assert.equal(game.balance, 1000);
  assert.equal(game.history[0].latePick.paid, 0);
});

test("the live trend compares the same rivals through a change of leader", () => {
  const now = { ds: [800, 798, 793, 792], order: [0, 1, 2, 3] };
  const previous = { ds: [741, 743, 731, 733], order: [1, 0, 3, 2] };
  assert.deepEqual(latePickForm(now, previous, 0), { gap: "領先", label: "拉開 4.0 米", trend: "gain" });
  assert.deepEqual(latePickForm(now, previous, 1), { gap: "−2.0 米", label: "再落後 4.0 米", trend: "loss" });
  assert.deepEqual(latePickForm(now, previous, 2), { gap: "−7.0 米", label: "追近 3.0 米", trend: "gain" });
  assert.deepEqual(latePickForm(now, previous, 3), { gap: "−8.0 米", label: "差距相若", trend: "steady" });
  assert.deepEqual(latePickForm(now, previous, 2, now.order[1]), { gap: "−5.0 米", label: "追近 7.0 米", trend: "gain" });
});

test("a bend prediction shares the straight pick's chance and pays against position at the bend exit", () => {
  const game = newGame(midpointRoll);
  // Third at 12 s, second on the bend exit, then fourth at the post.
  start(game, 1000, seeded(1592309691));
  const race = game.race;
  const straight = raceMoments(race)[1];
  const now = race.anchor + 12000;
  const frame = snapshot(race, now);
  assert.ok(bendPickOpen(race, frame));
  assert.equal(frame.order.indexOf(0), 2);
  assert.throws(() => lockBendPick(game, 0, 25, race.anchor), /100 米/);
  assert.throws(() => lockBendPick(game, frame.order[0], 25, now), /3 至 6/);
  assert.throws(() => lockBendPick(game, 0, 35, now), /走位已變/);
  assert.throws(() => lockBendPick(game, 0, 25, race.anchor + (straight.time - 1) * 1000), /620 米/);
  const miss = structuredClone(game);
  const winner = raceMoments(race).at(-1).leader;
  lockBendPick(miss, winner, bendPickRewards[frame.order.indexOf(winner)], now);
  lockBendPick(game, 0, 25, now);
  assert.equal(bendPickRank(race), 2);
  const restored = structuredClone(game);
  assert.throws(() => lockLatePick(restored, winner, 20, race.anchor + (straight.time + 1) * 1000), /一次/);
  assert.equal(game.balance, 1000);
  assert.equal(settle(restored, 120000), true);
  assert.equal(settle(restored, 130000), false);
  assert.equal(restored.balance, 1025);
  assert.notEqual(restored.race.settlement.order[0], 0);
  const replay = finishReplay(restored.race, () => 0, "pick");
  assert.equal(replay.position(), 12);
  assert.equal(replay.playing, false);
  assert.equal(replay.to, straight.time + 2);
  assert.deepEqual(restored.history[0].latePick, { runner: 0, rank: 3, reward: 25, raceTime: 12,
    kind: "bend", checkpointRank: 2, paid: 25 });
  assert.equal(settle(miss, 120000), true);
  assert.equal(miss.race.settlement.order[0], winner);
  assert.equal(miss.race.latePick.paid, 0);
  assert.equal(miss.balance, 1000);
});

test("the budget permits six races even at zero, keeps predictions as points and restarts only after completion", () => {
  const game = newBudgetGame(midpointRoll);
  assert.equal(game.balance, BUDGET_START);
  assert.throws(() => restartBudget(game, midpointRoll), /完成六場/);
  wager(game, { id: "spender", market: "win", picks: [0], stake: 300 });
  for (let round = 1; round <= 6; round++) {
    assert.equal(game.race.number, round);
    assert.throws(() => refill(game), /唔可以補充/);
    start(game, 1000, seeded(1592309691));
    if (round === 1) lockBendPick(game, 0, 25, game.race.anchor + 12000);
    assert.equal(settle(game, 120000), true);
    assert.equal(game.balance, 0);
    assert.equal(budgetComplete(game), round === 6);
    if (round < 6) next(game, midpointRoll);
  }
  assert.equal(game.history.at(-1).latePick.paid, 25);
  assert.equal(playerCard(game, 1).net, -300);
  assert.throws(() => next(game), /已完成/);
  restartBudget(game, midpointRoll);
  assert.equal(game.race.number, 1);
  assert.equal(game.budgetAttempt, 2);
  assert.equal(game.balance, BUDGET_START);
  assert.deepEqual(game.history, []);
  assert.equal(budgetComplete(game), false);
});

test("overlapping run-ins preserve the draw without disclosing the podium before prediction closes", () => {
  const gaps = [[0,0], [0,0], [0,0]];
  let photo = 0, clear = 0, comeback = 0, faded = 0;
  for (let i = 1; i <= 180; i++) {
    const game = newGame(seeded(i * 3109), i % 18 + 1);
    const classic = { ...structuredClone(game), dailyChallenge: true };
    start(game, 0, seeded(i * 7027));
    start(classic, 0, seeded(i * 7027));
    settle(game, 120000);
    settle(classic, 120000);
    const { race } = game;
    assert.deepEqual(race.settlement.order, classic.race.settlement.order);
    assert.deepEqual(race.probabilities, classic.race.probabilities);
    const [winner, second] = race.settlement.order;
    const margin = race.plan[second].finish - race.plan[winner].finish;
    const {order, ds} = snapshotAt(race, leaderTimeAt(race.plan, LENGTH - 201));
    const gap = ds[order[0]] - ds[order[1]];
    gaps[gap < 1.4 ? 0 : gap < 5.1 ? 1 : 2][order[0] === winner ? 0 : 1]++;
    if (margin <= 0.1) photo++;
    if (margin > 0.5) clear++;
    if (order.indexOf(winner) >= 2) comeback++;
    if (![winner,second].includes(order[0])) faded++;
    for (const horse of race.plan) {
      const step = 0.25;
      for (let t = horse.finish * 0.6; t < horse.finish - step; t += step) {
        const speed = (distance(horse, t + step) - distance(horse, t)) / step;
        assert.ok(speed > 8 && speed < 25);
        assert.ok(distance(horse, t) < LENGTH);
      }
      assert.equal(distance(horse, horse.finish), LENGTH);
    }
  }
  assert.ok(gaps.every(([held, lost]) => held >= 5 && lost >= 5));
  assert.ok(photo >= 20 && clear >= 20 && comeback >= 20 && faded >= 20);
});
