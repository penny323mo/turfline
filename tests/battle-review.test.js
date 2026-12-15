import test from "node:test";
import assert from "node:assert/strict";
import { distance, LENGTH, newGame, settle, start } from "../src/race.js";
import { reviewBattle } from "../src/battle-review.js";
import { finishReplay } from "../src/replay.js";

function fixture(seed, number = 1) {
  const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const game = newGame(rng, number);
  start(game, 0, rng);
  return game;
}

test("no comparison is available before settlement or for invalid pairs", () => {
  const game = fixture(13);
  assert.equal(reviewBattle(game.race, 2, 3), undefined);
  settle(game, 120000);
  for (const pair of [[2, 2], [6, 2], [1, -1], ["3", 2], [0, null]]) {
    assert.equal(reviewBattle(game.race, ...pair), undefined);
  }
  assert.equal(finishReplay(game.race, () => 0, "battle").scope, "finish");
});

test("the last pass at 32 m is bracketed by opposite leads and independent of focus", () => {
  const game = fixture(13);
  settle(game, 120000);
  const a = reviewBattle(game.race, 2, 3), b = reviewBattle(game.race, 3, 2);
  assert.ok(a.pass && b.pass);
  assert.equal(a.event, b.event);
  assert.equal(Math.round(a.left), 32);
  assert.equal(a.seconds.toFixed(3), "0.036");
  assert.equal(a.first, 2);
  assert.ok(a.gapAt(a.event - 0.01) < 0 && a.gapAt(a.event + 0.01) > 0);
  assert.ok(Math.abs(a.gapAt(a.event)) < 0.000001);
  assert.ok(a.trace.every((gap, i) => gap === -b.trace[i]));
  assert.equal(a.to, game.race.plan[2].finish);
});

test("two lead changes pick the final reversal, not the first or a third horse passing", () => {
  const game = fixture(2);
  settle(game, 120000);
  const a = reviewBattle(game.race, 5, 1);
  assert.equal(a.trace.filter((gap, i) => gap * a.trace[i - 1] < 0).length, 2);
  assert.equal(Math.round(a.left), 200);
  assert.ok(a.gapAt(a.event - 0.01) * a.gapAt(a.to) < 0);
  assert.ok(a.gapAt(a.event + 0.01) * a.gapAt(a.to) > 0);
});

test("closest approaches include the post and never count a pass during the run-out", () => {
  const game = fixture(1);
  settle(game, 120000);
  const a = reviewBattle(game.race, 0, 4);
  assert.equal(a.pass, false);
  assert.equal(a.event, a.to);
  assert.equal(a.left, 0);
  assert.ok(Math.abs(a.gapAt(a.event)) > 3);
  for (const n of [1, 2, 3, 6]) {
    const g = fixture(16, n);
    settle(g, 120000);
    for (let i = 0; i < 6; i++) for (let j = 0; j < i; j++) {
      const review = reviewBattle(g.race, i, j);
      const { from, to, event, gapAt } = review;
      const lead = Math.max(...[i, j].map(k => distance(g.race.plan[k], from)));
      assert.ok(Math.abs(lead - LENGTH + 320) < 0.001);
      assert.ok(from <= event && event <= to);
      assert.equal(to, Math.min(g.race.plan[i].finish, g.race.plan[j].finish));
      if (review.pass) assert.ok(Math.abs(gapAt(event)) < 0.000001);
      else for (let k = 0; k <= 900; k++) {
        assert.ok(Math.abs(gapAt(event)) <= Math.abs(gapAt(from + k * (to - from) / 900)) + 1e-6);
      }
    }
  }
});

test("replay starts just before the pass, allows a full seek, and never changes the save", () => {
  const game = fixture(13);
  settle(game, 120000);
  const saved = structuredClone(game);
  let now = 1;
  const a = reviewBattle(game.race, 2, 3);
  const clip = finishReplay(game.race, () => now, "battle", 0, a);
  assert.equal(clip.position(), a.event - 2.5);
  now += 5;
  assert.equal(clip.position(), a.event);
  clip.pauseAt(-100);
  assert.equal(clip.position(), a.from);
  clip.pauseAt(a.event);
  clip.setRate(1);
  clip.toggle();
  now += 10;
  assert.equal(clip.position(), a.to);
  assert.equal(clip.playing, false);
  clip.toggle();
  assert.equal(clip.position(), a.event - 2.5);
  assert.deepEqual(game, saved);
});
