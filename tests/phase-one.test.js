import test from "node:test";
import assert from "node:assert/strict";
import { newGame, changeSpeed, playbackSpeed, setStraightAssist, wager, lockBendPick, lockLatePick, snapshot, start, next, settle,
  leaderTimeAt, elapsed, GATES, LENGTH } from "../src/race.js";
import { newMatch, startMatch, nextMatch, makeMatchCode, readMatchResult, matchResult, shareMatchResult } from "../src/friend-match.js";
import { bendPickRewards, latePickRewards } from "../src/late-pick.js";
import { courseOval } from "../src/course.js";
import { chooseCarry, openCarry, syncCarryHistory } from "../src/carry-ticket.js";
import { describeCarry } from "../src/carry-ui.js";

const flat = () => 0.5;
function winner(g) {
  const preview = structuredClone(g);
  start(preview, 0, flat);
  settle(preview, 120000);
  return preview.race.settlement.order[0];
}

test("both legs of a rolled ticket show the outcome but only its second leg credits the wallet", () => {
  for (const win of [true, false]) {
    const game = newGame(flat);
    openCarry(game, winner(game), 20, "two");
    start(game, 0, flat);
    settle(game, 120000);
    next(game, flat);
    const preview = structuredClone(game);
    start(preview, 0, flat);
    settle(preview, 120000);
    chooseCarry(game, preview.race.settlement.order[win ? 1 : 4]);
    assert.equal(game.history[0].carry.status, "second");
    start(game, 0, flat);
    settle(game, 120000);
    assert.equal(game.history[1].carry.status, win ? "won" : "lost");
    assert.deepEqual(game.history[1].carry, game.history[0].carry);
    assert.equal(game.history[1].paid, 0);
    assert.equal(game.balance, 980 + game.history[0].paid);
    const message = describeCarry(game.history[1].carry, 1);
    assert.match(message, /已轉入第 2 場/);
    assert.doesNotMatch(message, /可兌現/);
  }
});

test("opening an old rolled ticket reconciles the stale first-leg receipt without changing its ledger", () => {
  const first = { id: "old", status: "offer", first: { number: 1 }, credit: 52 };
  const last = { ...first, status: "won", second: { number: 2 }, paid: 154 };
  const game = { balance: 1134, history: [
    { number: 2, carry: last, stake: 0, paid: 154 },
    { number: 1, carry: first, stake: 20, paid: 0 },
  ] };
  syncCarryHistory(game);
  syncCarryHistory(game);
  assert.deepEqual(game.history[1].carry, last);
  assert.equal(game.balance, 1134);
  assert.deepEqual(game.history.map(r => [r.stake,r.paid]), [[0,154],[20,0]]);
});

const encode = data => Buffer.from(JSON.stringify(data)).toString("base64url");

test("unsubstantiated match totals and impossible scores are not comparable", () => {
  const code = "v1-7d6f149e48d3";
  for (const row of [[10,9999999,0], [10,20,20], [0,0,80]]) {
    assert.equal(readMatchResult(encode([code,[row,[0,0,0],[0,0,0]]]),code),null);
  }
});

test("receipt validation rejects over-budget stakes, duplicate runners, late picks and invented rewards", () => {
  const code = "v2-123456789abc";
  const empty = [[], null];
  for (const round of [
    [[[0, 160, 0]], null],
    [[[3, 10, 0, 0]], null],
    [[[0, 100, 0], [1, 60, 1]], null],
    [[], [0, 3, 40, 89]],
    [[], [1, 0, 999, 12]],
    [[], [0, 3, 40, null]],
    [[], [5, 3, 40, 40]],
  ]) {
    assert.equal(readMatchResult(encode([2, code, [round, empty, empty]]), code), null);
  }
});

test("a v1 invitation still produces the original closing times and stretch moves", () => {
  const g = newMatch("v1-7d6f149e48d3");
  startMatch(g, 0);
  assert.deepEqual(g.race.plan.map(h => +h.finish.toFixed(6)), [69.596542,68.692864,69.175140,67.493037,68.399692,68.247067]);
  assert.equal(+g.race.plan[5].stretch.toFixed(6), 4.115964);
});

test("friend receipts reconstruct stakes, payouts and both predictions from the shared race", () => {
  assert.match(makeMatchCode(), /^v3-/);
  const code = "v2-123456789abc";
  const game = newMatch(code);
  for (let i = 0; i < 3; i++) {
    for (const [market,picks] of [["win",[1]],["place",[3]],["pair",[2,4]],["exacta",[5,0]]]) {
      wager(game, {id: market,market,picks,stake: 10});
    }
    startMatch(game, 0);
    const race = game.race;
    const time = race.anchor + (i === 0 ? 9000 : 1000 * leaderTimeAt(race.plan,LENGTH - 260));
    const frame = snapshot(race, time);
    if (i === 0) lockBendPick(game, frame.order[3], bendPickRewards[3], time);
    if (i === 1) lockLatePick(game, frame.order[1], latePickRewards[1], time);
    settle(game, 120000);
    if (i < 2) nextMatch(game);
  }
  const result = shareMatchResult(game);
  assert.deepEqual(readMatchResult(result, code),matchResult(game));
  assert.equal(readMatchResult(result, "v2-000000000000"), null);
  assert.equal(readMatchResult(result + "!",code),null);
});

test("Silver Bay's optional slow-down begins on entry, survives a reload and allows a manual override", () => {
  const game = newGame(flat, 2, 1000, { venue: "bay" });
  start(game, 0, flat);
  changeSpeed(game, 2, 0);
  setStraightAssist(game, true, 0);
  const race = structuredClone(game.race);
  const entry = leaderTimeAt(race.plan, courseOval(race).near);
  const deadline = leaderTimeAt(race.plan, LENGTH - 200);
  const gate = GATES * 1000, at = gate + entry * 500;
  assert.equal(elapsed(race, 1000), -2);
  assert.equal(playbackSpeed(race, entry - 0.01), 2);
  assert.equal(playbackSpeed(race, entry + 0.01), 1);
  assert.ok(Math.abs(elapsed(race, at + 1000) - entry - 1) < 1e-8);
  assert.ok(Math.abs(elapsed(race, at + (deadline - entry) * 1000) - deadline) < 1e-8);
  changeSpeed(game, 2, at + 1000);
  assert.ok(Math.abs(elapsed(game.race, at + 2000) - entry - 3) < 1e-8);
});

test("disabling the assist during a two-speed run or taking the bend pick keeps the chosen pace", () => {
  for (const predict of [true,false]) {
    const game = newGame(flat, 2);
    start(game, 0, flat);
    changeSpeed(game, 2, 0);
    setStraightAssist(game, true, 3500);
    if (predict) {
      const frame = snapshot(game.race, 9000);
      lockBendPick(game, frame.order[3], bendPickRewards[3], 9000);
    } else setStraightAssist(game, false, 9000);
    assert.equal(elapsed(game.race, 29000), 52);
  }
});
