import test from "node:test";
import assert from "node:assert/strict";
import { cancelCarry, canOpenCarry, carryReturns, cashCarry, chooseCarry, openCarry } from "../src/carry-ticket.js";
import { courseOval, LENGTH } from "../src/course.js";
import { playerCard } from "../src/meet.js";
import { PHOTO_CLOSE, PHOTO_FPS, photoFinish } from "../src/photo-finish.js";
import { distance, newBudgetGame, newGame, next, odds, refill, returns, settle, start } from "../src/race.js";
import { surfaceOf, turfProgress } from "../src/turf-surface.js";

const flat = () => 0.5;
const draw = game => {
  const preview = structuredClone(game);
  start(preview, 0, flat);
  return preview.race.plan.map((_, i) => i).sort((a, b) => preview.race.plan[a].finish - preview.race.plan[b].finish);
};

function firstWin() {
  const game = newGame(flat);
  const first = draw(game)[0];
  openCarry(game, first, 20, "two-legs");
  start(game, 0, flat);
  assert.throws(() => cancelCarry(game), /已鎖定/);
  settle(game, 120000);
  assert.equal(game.carry.status, "offer");
  assert.equal(game.balance, 980);
  assert.equal(game.history[0].stake, 20);
  assert.equal(game.history[0].paid, 0);
  return game;
}

test("opening and cancelling a two-leg ticket affect only its own reserved stake", () => {
  const game = newGame(flat);
  assert.equal(canOpenCarry(game), true);
  assert.throws(() => openCarry(game, 0, 15), /正整數倍/);
  openCarry(game, 0, 1000, "first");
  assert.equal(game.balance, 0);
  assert.throws(() => refill(game), /已有代幣或注單/);
  assert.throws(() => openCarry(game, 0, 10));
  cancelCarry(game, "first");
  assert.equal(game.balance, 1000);
  openCarry(game, 1, 10, "second");
  assert.throws(() => cancelCarry(game, "first"));
  assert.equal(game.balance, 990);
  assert.equal(canOpenCarry(newBudgetGame(flat)), false);
  assert.equal(canOpenCarry(newGame(flat, 6)), false);

  const losing = newGame(flat);
  openCarry(losing, draw(losing).at(-1), 10, "miss");
  start(losing, 0, flat);
  settle(losing, 120000);
  assert.equal(losing.carry.status, "lost");
  assert.equal(losing.carry.credit, 0);
  assert.equal(losing.balance, 990);
});

test("a first-leg offer pays once on cash-out or on opening the next race without a second selection", () => {
  const game = firstWin(), credit = game.carry.credit;
  assert.equal(credit, returns(game.carry.stake, game.carry.first.price));
  const auto = JSON.parse(JSON.stringify(game));
  cashCarry(game);
  assert.equal(game.balance, 980 + credit);
  assert.equal(game.race.settlement.paid, credit);
  assert.equal(game.history[0].paid, credit);
  assert.equal(playerCard(game, 1).net, credit - 20);
  assert.throws(() => cashCarry(game));
  next(auto, flat);
  assert.equal(auto.balance, 980);
  start(auto, 0, flat);
  assert.equal(auto.carry.status, "cashed");
  assert.equal(auto.balance, 980 + credit);
  settle(auto, 120000);
  assert.equal(auto.balance, 980 + credit);
  assert.equal(auto.history[0].paid, 0);
  assert.equal(auto.history[1].carry.paid, credit);
});

test("rolling the reserve into a second position pays the locked price and bonus only on a second hit", () => {
  for (const hit of [true, false]) {
    const game = firstWin(), credit = game.carry.credit;
    next(game, flat);
    const second = draw(game)[hit ? 0 : 5];
    assert.throws(() => chooseCarry(game, second, "older-ticket"));
    chooseCarry(game, second);
    const price = game.carry.second.price;
    assert.equal(price, odds(game.race, "place", [second]));
    assert.equal(game.balance, 980);
    const copy = JSON.parse(JSON.stringify(game));
    start(copy, 0, flat);
    assert.throws(() => cashCarry(copy));
    assert.throws(() => chooseCarry(copy, second));
    assert.equal(settle(copy, 120000), true);
    assert.equal(settle(copy, 120000), false);
    const base = returns(credit, price), paid = hit ? base + Math.floor(base / 10) : 0;
    assert.equal(carryReturns(credit, price), base + Math.floor(base / 10));
    assert.equal(copy.carry.status, hit ? "won" : "lost");
    assert.equal(copy.history[0].stake, 0);
    assert.equal(copy.history[0].paid, paid);
    assert.equal(copy.balance, 980 + paid);
    assert.equal(playerCard(copy, 1).net, paid - 20);
  }
});

test("wet turf changes the field's prices and motion while keeping every nose's official finish continuous", () => {
  for (const venue of ["valley", "bay"]) {
    const good = newGame(flat, 1, 1200, { venue, surface: "good" });
    const wet = newGame(flat, 1, 1200, { venue, surface: "wet" });
    assert.ok(odds(wet.race, "win", [1]) < odds(good.race, "win", [1]));
    assert.ok(odds(wet.race, "win", [0]) > odds(good.race, "win", [0]));
    start(wet, 0, flat);
    start(good, 0, flat);
    assert.ok(Math.min(...wet.race.plan.map(h => h.finish)) > Math.min(...good.race.plan.map(h => h.finish)) + 2);
    assert.ok(distance(wet.race.plan[0], 1) < distance(good.race.plan[0], 1));
    const track = courseOval(wet.race), ground = surfaceOf(wet.race);
    assert.equal(turfProgress(wet.race, track.bendEntry, ground), track.bendEntry);
    assert.equal(turfProgress(wet.race, track.near, ground), track.near - 11);
    for (const horse of wet.race.plan) {
      assert.equal(horse.surface, "wet");
      let previous = distance(horse, 0);
      for (let t = 0.02; t < horse.finish; t += 0.15) {
        const point = distance(horse, t);
        assert.ok(point > previous && point < LENGTH);
        previous = point;
      }
      const crossing = distance(horse, horse.finish);
      const before = (crossing - distance(horse, horse.finish - 0.0001)) / 0.0001;
      const after = (distance(horse, horse.finish + 0.0001) - crossing) / 0.0001;
      assert.equal(crossing, LENGTH);
      assert.ok(Math.abs(before - after) < 0.001);
    }
    settle(wet, 120000);
    assert.equal(wet.history[0].surface, "wet");
  }
});

test("photo cases frame both real noses around the line and present them in bib order", () => {
  for (let seed = 1; seed <= 32; seed++) {
    const clip = photoFinish(seed);
    assert.ok(clip.gap > 0 && clip.gap <= PHOTO_CLOSE);
    assert.ok(clip.pair[0] < clip.pair[1]);
    assert.ok(clip.pair.includes(clip.winner));
    const first = clip.firstFrame / PHOTO_FPS, last = clip.lastFrame / PHOTO_FPS;
    assert.ok(clip.pair.every(i => distance(clip.race.plan[i], first) < LENGTH && distance(clip.race.plan[i], last) > LENGTH));
    assert.equal(distance(clip.race.plan[clip.winner], clip.crossing), LENGTH);
    assert.equal(photoFinish(seed).winner, clip.winner);
  }
});
