import test from "node:test";
import assert from "node:assert/strict";
import { newGame, newSeasonGame, newBudgetGame, start, settle, next, wager, distance, changeSpeed,
  setStraightAssist, relayResults, relaySplits, lockDuel, duelWindow, lockBendPick, snapshotAt } from "../src/race.js";
import { courseStart, courseLength } from "../src/course.js";
import { newMatch } from "../src/friend-match.js";
import { newChallenge } from "../src/challenge.js";
import { finishReplay } from "../src/replay.js";
import { profileFor } from "../src/runner-profile.js";
import { activeLeg, chooseRelayRunner, enterRelay, handoverSeconds, relayDay, relayMedal, relayPoints } from "../src/relay.js";

const seeded = seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) + 0.5) / 4294967296;
const at = (r, t) => r.anchor + t * 1000;
function running(n = 1) {
  const game = newGame(seeded(n), n);
  enterRelay(game, true);
  start(game, 1000, seeded(n * 121));
  return game;
}

test("relay lineups are optional, use real field ratings, swap future runners and cannot enter restricted modes", () => {
  const g = newSeasonGame(seeded(42));
  const { race } = g;
  assert.throws(() => chooseRelayRunner(g, 0, 1));
  enterRelay(g, true);
  const team = race.relay.runners;
  assert.equal(new Set(team).size, 3);
  assert.equal(profileFor(race, team[0]).gate, Math.max(...race.field.map((_, i) => profileFor(race, i).gate)));
  const [a, b, c] = team;
  chooseRelayRunner(g, 2, a);
  assert.deepEqual(team, [c, b, a]);
  enterRelay(g, true);
  assert.deepEqual(race.relay.runners, team);
  for (const [slot, runner] of [[-1, 0], [3, 0], ["2", 2], [1, 6], [2, -1], [0, null], [0, 1.5]])
    assert.throws(() => chooseRelayRunner(g, slot, runner));
  enterRelay(g, false);
  assert.equal(race.relay, undefined);
  assert.equal(g.balance, 1000);
  for (const game of [newMatch("v3-123456abcdef"), newBudgetGame(), newChallenge("2026-01-01")]) {
    const original = structuredClone(game);
    assert.throws(() => enterRelay(game, true));
    assert.throws(() => chooseRelayRunner(game, 1, 2));
    assert.deepEqual(game, original);
  }
});

test("all distances use the actual times at the same two course markers for every horse", () => {
  const trips = new Set();
  let differentFromOverall = 0;
  for (let n = 1; n <= 12; n++) {
    const { race } = running(n), legs = relaySplits(race);
    trips.add(courseLength(race));
    assert.deepEqual(relaySplits(structuredClone(race)), legs);
    for (const [i, leg] of legs.entries()) {
      assert.equal(leg.end, Math.round((i + 1) * courseLength(race) / 3));
      for (const [j, h] of race.plan.entries()) {
        const marker = courseStart(race) + leg.end;
        assert.ok(Math.abs(distance(h, leg.times[j]) - marker) < 0.001);
        assert.equal(leg.starts[j], i ? legs[i - 1].times[j] : 0);
        assert.equal(leg.seconds[j], leg.times[j] - leg.starts[j]);
        assert.equal(leg.ranks[j], [...leg.seconds].sort((a, b) => a - b).indexOf(leg.seconds[j]) + 1);
        if (i === 2 && leg.ranks[j] !== leg.times.filter(t => t < h.finish).length + 1) differentFromOverall++;
      }
      assert.equal(relayResults(race, leg.official - 0.001)[i], null);
      const result = relayResults(race, leg.official)[i];
      assert.equal(result.rank, leg.ranks[race.relay.runners[i]]);
      assert.equal(result.points, [10, 6, 4, 3, 2, 1][result.rank - 1]);
    }
  }
  assert.deepEqual([...trips].sort(), [1000, 1200, 1400]);
  assert(differentFromOverall > 0);
});

test("handover deadlines apply inside the transaction even on a speed change, stale click or late tab", () => {
  for (const speed of [1, 2]) {
    const g = running(), r = g.race;
    const [first, second] = relaySplits(r);
    if (speed === 2) changeSpeed(g, speed, r.anchor);
    const [a, b, c] = r.relay.runners, deadline = at(r, first.lock / speed);
    assert.throws(() => enterRelay(g, false));
    assert.throws(() => chooseRelayRunner(g, 0, b, r.anchor));
    assert.throws(() => chooseRelayRunner(g, 2, b, r.anchor));
    assert.throws(() => chooseRelayRunner(g, 1, a, r.anchor));
    chooseRelayRunner(g, 1, c, deadline - 1);
    assert.deepEqual(r.relay.runners, [a, c, b]);
    assert.throws(() => chooseRelayRunner(g, 1, b, deadline + 0.01));
    assert.throws(() => chooseRelayRunner(g, 2, c, deadline + 1));
    const reserve = [0, 1, 2, 3, 4, 5].find(i => !r.relay.runners.includes(i));
    chooseRelayRunner(g, 2, reserve, deadline + 1);
    assert.equal(activeLeg(r, second.lock), 2);
    assert.throws(() => chooseRelayRunner(g, 2, b, at(r, second.lock / speed) + 1));
    assert.deepEqual(r.relay.runners, [a, c, reserve]);
  }
  const g = running(), r = g.race;
  changeSpeed(g, 2, r.anchor);
  setStraightAssist(g, true, r.anchor);
  const close = at(r, relaySplits(r)[1].lock - r.assistAt / 2);
  assert.ok(Math.abs(handoverSeconds(r, 0, relaySplits(r)[1].lock) - (close - r.anchor) / 1000) < 1e-6);
  assert.equal(handoverSeconds(r, r.assistAt, relaySplits(r)[1].lock), relaySplits(r)[1].lock - r.assistAt);
  chooseRelayRunner(g, 2, r.relay.runners[2], close - 1);
  assert.throws(() => chooseRelayRunner(g, 2, r.relay.runners[2], close + 1));
});

test("a relay leaves the sealed race, predictions, duels, wallet and season unchanged and replays each exact leg", () => {
  const g = newSeasonGame(seeded(96));
  wager(g, { id: "ticket", market: "trifecta", picks: [1, 3, 2], stake: 50 });
  const reference = structuredClone(g);
  enterRelay(g, true);
  for (const game of [g, reference]) {
    start(game, 1000, seeded(99));
    const r = game.race, duel = duelWindow(r);
    lockBendPick(game, snapshotAt(r, 15).order[2], 25, at(r, 15));
    lockDuel(game, duel.pair[0], at(r, duel.opens + 1));
    assert(settle(game, 140000));
    assert.equal(settle(game, 150000), false);
  }
  assert.deepEqual(g.race.plan, reference.race.plan);
  assert.deepEqual(g.race.settlement, reference.race.settlement);
  assert.deepEqual(g.race.duel, reference.race.duel);
  assert.deepEqual(g.race.latePick, reference.race.latePick);
  assert.deepEqual(g.season, reference.season);
  assert.equal(g.balance, reference.balance);
  assert.deepEqual(g.history[0].relay, g.race.relay);
  assert.equal(finishReplay(reference.race, () => 0, "relay").scope, "finish");
  const before = structuredClone(g);
  g.race.relay.results.forEach((result, i) => {
    const clip = finishReplay(g.race, () => 0, "relay", i);
    const leg = relaySplits(g.race)[i];
    assert.equal(clip.from, leg.starts[result.runner]);
    assert.equal(clip.to, leg.times[result.runner] + 0.65);
    clip.pauseAt(999);
    assert.equal(clip.position(), clip.to);
  });
  assert.throws(() => chooseRelayRunner(g, 2, 1));
  assert.deepEqual(g, before);
});

test("six-round relay card counts only played races, retains results across reloads and resets at the next meet", () => {
  const g = newSeasonGame(seeded(42));
  const scores = [];
  for (let n = 1; n <= 7; n++) {
    if (n > 1) next(g, seeded(n));
    assert.equal(g.race.relay, undefined);
    if (n !== 3) enterRelay(g, true);
    start(g, 0, seeded(n));
    settle(g, 125000);
    scores.push(n === 3 ? null : relayPoints(g.race.relay.results));
  }
  const first = relayDay(JSON.parse(JSON.stringify(g)).history, 1);
  assert.deepEqual(first.rounds, scores.slice(0, 6));
  assert.equal(first.points, scores.slice(0, 6).reduce((sum, v) => sum + v, 0));
  assert.equal(first.best, Math.max(...scores.slice(0, 6)));
  assert.equal(relayDay(g.history, 2).points, scores[6]);
  assert.deepEqual([11, 12, 17, 18, 23, 24, 30].map(relayMedal),
    ["完成", "銅牌", "銅牌", "銀牌", "銀牌", "金牌", "金牌"]);
});
