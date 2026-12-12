import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { careerFor, profiles, recentBoost, tripRating } from "../src/runner-profile.js";
import { newGame, newBudgetGame, restartBudget, start, next, distance, settle, wager, LENGTH } from "../src/race.js";
import { newMatch, nextMatch, startMatch, shareMatchResult, readMatchResult, matchResult } from "../src/friend-match.js";
import { newChallenge, startChallenge } from "../src/challenge.js";

const even = () => 0.5;
const seed = n => () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) + 0.5) / 4294967296;

test("short sprints reward the quick starters and long, fast races reward staying power", () => {
  const [front, , , , closer] = profiles;
  assert.ok(tripRating(front, 1000, "slow") > tripRating(closer, 1000, "slow"));
  assert.ok(tripRating(front, 1400, "fast") < tripRating(closer, 1400, "fast"));
  const normal = newGame(even);
  const slow = structuredClone(normal);
  start(normal, 0, even);
  start(slow, 0, () => 0.01);
  assert.ok(normal.race.plan.every(h => !h.slowBreak));
  assert.ok(slow.race.plan.every(h => h.slowBreak));
  assert.ok(distance(normal.race.plan[0], 1) > distance(normal.race.plan[4], 1));
  assert.ok(distance(normal.race.plan[0], 1) > distance(slow.race.plan[0], 1));
  const wide = normal.race.plan.find(h => h.bendCost > 0.1);
  const free = { ...wide, bendCost: 0 };
  assert.ok(distance(wide, 39) < distance(free, 39));
  assert.equal(distance(wide, wide.finish), LENGTH);
});

test("the last five placings feed the next price, independently of all wagers", () => {
  const hot = newGame(even), cold = newGame(even);
  for (const g of [hot, cold]) {
    const order = g === hot ? [0, 1, 2, 3, 4, 5] : [5, 1, 2, 3, 4, 0];
    g.history = Array.from({ length: 6 }, (_, i) => ({ number: 6 - i, order: i < 5 ? order : order.slice().reverse() }));
    g.race.number = 6;
    g.race.phase = "settled";
    next(g, even);
  }
  assert.equal(recentBoost(hot.history, 0), 10);
  assert.equal(cold.race.ratings[0].form, -10);
  assert.ok(hot.race.probabilities[0] > cold.race.probabilities[0]);
  const same = structuredClone(cold);
  wager(same, { market: "win", picks: [0], stake: 100, id: "only" });
  start(cold, 0, seed(88));
  start(same, 0, seed(88));
  assert.deepEqual(same.race.plan, cold.race.plan);
});

test("legacy history is counted once and careers outlive the 20-race replay list", () => {
  let game = newGame(even);
  const winners = Array(6).fill(0), seconds = Array(6).fill(0);
  for (let i = 1; i <= 24; i++) {
    if (i > 1) next(game, even);
    if (i === 6) delete game.careers;
    assert.equal(careerFor(game, 2).starts, i - 1);
    start(game, 0, seed(143419 * i));
    assert.equal(settle(game, 120000), true);
    assert.equal(settle(game, 121000), false);
    winners[game.history[0].order[0]]++;
    seconds[game.history[0].order[1]]++;
    game = JSON.parse(JSON.stringify(game));
  }
  assert.equal(game.history.length, 20);
  profiles.forEach((_, i) => assert.deepEqual(careerFor(game, i), { starts: 24, wins: winners[i], seconds: seconds[i] }));
  const budget = newBudgetGame(even);
  for (let i = 0; i < 6; i++) {
    if (i) next(budget, even);
    start(budget, 0, even);
    settle(budget, 120000);
  }
  restartBudget(budget, even);
  assert.equal(careerFor(budget, 2).starts, 0);
  assert.equal(budget.race.ratings[2].form, 0);
});

test("published v1/v2 invitations and daily cards reproduce the original odds, sections and finish times", () => {
  // Fixtures captured from v1.27.1, rounded to six decimal places.
  for (const [key, digest] of [
    ["v1-123456789abc", "23978b4a8eed7f72584c8224657c863dc34179cf49647f82e1d80c72ffc42a0a"],
    ["v2-123456789abc", "0fee4261aca109df31e2b6ce8d74ae4905fb7e8e8efd6d7bbe6033f6f2e5de8f"],
    ["2026-12-13", "39de521cc87949e6b2c31f8d22958212e50e746f5fb9f3dc76e35991e4938860"],
  ]) {
    const friend = key.startsWith("v");
    const g = friend ? newMatch(key) : newChallenge(key);
    const hash = createHash("sha256");
    for (let i = 0; i < (friend ? 3 : 1); i++) {
      if (i) nextMatch(g);
      if (friend) startMatch(g, 0);
      else startChallenge(g, key, 0);
      const values = [g.race.probabilities, g.race.plan.map(h => [h.finish, distance(h, 10), distance(h, 45)])];
      hash.update(JSON.stringify(values, (_, n) => typeof n === "number" ? +n.toFixed(6) : n));
      settle(g, 130000);
    }
    assert.equal(hash.digest("hex"), digest);
  }
});

test("v3 invitations reconstruct the same cards after recent form changes", () => {
  const code = "v3-123456789abc", game = newMatch(code);
  for (let i = 0; i < 3; i++) {
    if (i) nextMatch(game);
    if (i === 1) assert.equal(game.race.ratings[game.history[0].order[0]].form, 2);
    wager(game, { id: "ticket", market: "place", picks: [i], stake: 20 });
    startMatch(game, 0);
    settle(game, 120000);
  }
  assert.deepEqual(readMatchResult(shareMatchResult(game), code), matchResult(game));
});
