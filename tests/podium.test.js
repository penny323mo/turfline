import test from "node:test";
import assert from "node:assert/strict";
import { newGame, newSeasonGame, newBudgetGame, odds, podiumScore, wager, cancel, start, settle, returns } from "../src/race.js";
import { newMatch } from "../src/friend-match.js";
import { newChallenge } from "../src/challenge.js";
import { replaceRunner } from "../src/podium-ui.js";

const fixed = () => 0.43;
const field = [0, 1, 2, 3, 4, 5];
const key = picks => [...picks].sort().join("");
const price = chance => Math.floor(9.2 / chance) / 10;

test("120 ordered finishes and 20 trios quote the complete weighted draw", () => {
  for (const { race } of [newGame(fixed), newSeasonGame(fixed)]) {
    const draws = [], groups = new Map();
    function draw(remaining, picks, chance) {
      if (picks.length === 3) {
        draws.push(picks);
        assert.equal(odds(race, "trifecta", picks), price(chance));
        groups.set(key(picks), (groups.get(key(picks)) ?? 0) + chance);
        return;
      }
      const total = remaining.reduce((sum, i) => sum + race.probabilities[i], 0);
      for (const runner of remaining) draw(remaining.filter(i => i !== runner),
        [...picks, runner], chance * race.probabilities[runner] / total);
    }
    draw(field, [], 1);
    assert.equal(draws.length, 120);
    assert.equal(groups.size, 20);
    assert.ok(Math.abs([...groups.values()].reduce((a, b) => a + b) - 1) < 1e-12);
    for (const picks of draws) {
      const original = [...picks];
      assert.equal(odds(race, "trio", picks), price(groups.get(key(picks))));
      assert.deepEqual(picks, original);
      const order = [...picks, ...field.filter(i => !picks.includes(i))];
      assert.equal(draws.filter(p => podiumScore({ market: "trifecta", picks: p }, order).won).length, 1);
      assert.equal(draws.filter(p => podiumScore({ market: "trio", picks: p }, order).won).length, 6);
    }
  }
});

test("slot changes swap an existing pick, keep three different runners and never change the submitted ticket", () => {
  const game = newGame(fixed);
  const picks = [5, 1, 4];
  const ticket = { id: "trio", market: "trio", picks, stake: 10 };
  wager(game, ticket);
  wager(game, ticket);
  assert.equal(game.balance, 990);
  assert.deepEqual(replaceRunner(picks, 2, 5), [4, 1, 5]);
  assert.deepEqual(replaceRunner(picks, 0, 0), [0, 1, 4]);
  assert.deepEqual(replaceRunner(picks, 0, 5), [5, 1, 4]);
  picks[1] = 2;
  assert.deepEqual(game.race.tickets[0].picks, [5, 1, 4]);
  cancel(game, ticket.id);
  assert.equal(game.balance, 1000);
  assert.equal(game.race.tickets.length, 0);
});

test("invalid picks and unsupported modes are rejected without touching the wallet", () => {
  for (const market of ["trio", "trifecta"]) {
    const game = newGame(fixed);
    for (const picks of [[], [1, 2], [1, 2, 2], [0, 1, 2, 3], [0, 1, 6], [2, 3, -1], [1, , 2], [1, 2, "3"], null]) {
      assert.throws(() => wager(game, { id: "invalid", market, picks, stake: 10 }), /出賽馬匹/);
    }
    assert.equal(game.balance, 1000);
    assert.deepEqual(game.race.tickets, []);
    for (const other of [newBudgetGame(fixed), newMatch("v3-0123456789ab"), newChallenge("2026-01-02")]) {
      const before = structuredClone(other);
      assert.throws(() => wager(other, { id: "blocked", market, picks: [0, 1, 2], stake: 10 }), /只喺正賽同賽季/);
      assert.deepEqual(other, before);
    }
  }
});

test("a reversed podium only pays the trio, exact picks pay both, settlement survives reload once", () => {
  for (const game of [newGame(fixed), newSeasonGame(fixed)]) {
    const reference = structuredClone(game);
    start(reference, 0, fixed);
    settle(reference, 120000);
    const [a, b, c, d] = reference.race.settlement.order;
    for (const market of ["trio", "trifecta"]) {
      for (const picks of [[a, b, c], [c, b, a], [a, b, d]]) {
        wager(game, { id: market + picks.join(""), market, picks, stake: 50 });
      }
    }
    start(game, 0, fixed);
    assert.deepEqual(game.race.plan, reference.race.plan);
    assert.throws(() => cancel(game, game.race.tickets[0].id), /封盤/);
    const restored = JSON.parse(JSON.stringify(game));
    assert.equal(settle(restored, 120000), true);
    const paid = restored.history[0].tickets.map(t => t.paid);
    const win = i => returns(50, game.race.tickets[i].price);
    assert.deepEqual(paid, [win(0), win(1), 0, win(3), 0, 0]);
    assert.equal(settle(restored, 150000), false);
    assert.equal(restored.history.length, 1);
    assert.equal(restored.balance, 700 + win(0) + win(1) + win(3));
    assert.deepEqual(podiumScore(game.race.tickets[4], restored.race.settlement.order),
      { ranks: [3, 2, 1], placed: 3, hits: [false, true, false], won: false });
  }
});
