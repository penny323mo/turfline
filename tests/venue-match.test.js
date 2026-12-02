import test from "node:test";
import assert from "node:assert/strict";
import { bayOval, bendLean, courseOval, coursePoint, courseStart, raceOval } from "../src/course.js";
import { MATCH_RACES, MATCH_START, distance, leaderTimeAt, matchComplete, newGame, next, odds, refill,
  settle, snapshotAt, start, wager } from "../src/race.js";
import { bendPickDeadline, latePickOpen } from "../src/late-pick.js";
import { raceMoments } from "../src/race-moments.js";
import { racingDistance } from "../src/racing-line.js";
import { sameTripForm } from "../src/race-form.js";
import { compareMatch, matchResult, newMatch, nextMatch, readMatchResult, shareMatchResult, startMatch } from "../src/friend-match.js";

const flat = () => 0.5;

test("Silver Bay prices the inner stalls differently and runs around its own shorter turning radius", () => {
  const valley = newGame(flat, 6, 1400, { venue: "valley" });
  const bay = newGame(flat, 6);
  const race = bay.race;
  assert.equal(courseOval(race), bayOval);
  assert.equal(courseOval(valley.race), raceOval);
  assert.equal(courseStart(race), -200);
  assert.ok(coursePoint(courseStart(race), 0, bayOval).z + 45 < bayOval.far);
  assert.equal(bayOval.straight, 320);
  assert.equal(bendPickDeadline(race), 460);
  assert.ok(odds(race, "win", [0]) < odds(valley.race, "win", [0]));
  assert.ok(odds(race, "win", [4]) > odds(valley.race, "win", [4]));
  assert.ok(bendLean(bayOval.near - 50, 17, 0, bayOval) > bendLean(raceOval.near - 50, 17, 0, raceOval));
  assert.ok(racingDistance({ venue: "bay" }, 5, 1200) > racingDistance({ venue: "bay" }, 0, 1200) + 30);
  start(bay, 1000, flat);
  const oldExit = leaderTimeAt(race.plan, raceOval.near);
  assert.equal(latePickOpen(race, snapshotAt(race, oldExit)), false);
  const atBayExit = raceMoments(race)[1].time;
  assert.ok(atBayExit > oldExit);
  const exit = snapshotAt(race, atBayExit);
  assert.ok(Math.abs(Math.max(...exit.ds) - bayOval.near) < 0.001);
  assert.equal(latePickOpen(race, exit), true);
  assert.ok(race.plan.every(horse => courseOval(horse) === bayOval));
  assert.deepEqual(raceMoments(JSON.parse(JSON.stringify(race))), raceMoments(race));
  settle(bay, 120000);
  assert.equal(bay.history[0].venue, "bay");
});

test("day form changes actual odds, follows the meet and presents only run sectionals from matching trips", () => {
  const game = newGame(flat, 1, 1200, { condition: [1, -1, 0, -1, 0, 1] });
  const normal = newGame(flat);
  assert.ok(odds(game.race, "win", [0]) < odds(normal.race, "win", [0]));
  assert.ok(odds(game.race, "win", [1]) > odds(normal.race, "win", [1]));
  start(game, 1000, flat);
  const earlier = snapshotAt(game.race, leaderTimeAt(game.race.plan, 800)).order;
  settle(game, 120000);
  const form = game.history[0].sectionals;
  form.forEach(({ last400, gained }, i) => {
    const horse = game.race.plan[i];
    assert.ok(Math.abs(distance(horse, horse.finish - last400) - 800) < 0.001);
    assert.equal(gained, earlier.indexOf(i) - game.history[0].order.indexOf(i));
  });
  next(game, flat);
  assert.deepEqual(game.race.condition, [1, -1, 0, -1, 0, 1]);
  assert.deepEqual(sameTripForm(game.history, game.race, 0), []);
  assert.deepEqual(sameTripForm(game.history, { number: 5, metres: 1200 }, 0), [{ number: 1, venue: undefined,
    rank: game.history[0].order.indexOf(0) + 1, ...form[0] }]);
  assert.equal(sameTripForm([{ number: 2, order: [0, 1, 2, 3, 4, 5] }], { number: 5 }, 0)[0].last400, undefined);
});

test("friends see the same three fields and plans, keep separate wallets and can compare finished receipts", () => {
  const code = "v1-7d6f149e48d3";
  const a = newMatch(code), b = newMatch(code);
  assert.equal(a.balance, MATCH_START);
  assert.equal(shareMatchResult(a), null);
  assert.throws(() => refill(a), /好友對戰/);
  for (let round = 1; round <= MATCH_RACES; round++) {
    assert.equal(a.race.number, round);
    assert.deepEqual(a.race, b.race);
    if (round === 1) {
      const preview = structuredClone(b);
      startMatch(preview, 1000);
      const runner = raceMoments(preview.race).at(-1).leader;
      wager(a, { id: "pick", market: "win", picks: [runner], stake: 10 });
    }
    startMatch(a, 1000);
    startMatch(b, 4000);
    assert.deepEqual(a.race.plan, b.race.plan);
    assert.equal(settle(a, 120000), true);
    assert.equal(settle(b, 120000), true);
    assert.deepEqual(a.race.settlement.order, b.race.settlement.order);
    if (round < MATCH_RACES) {
      nextMatch(a);
      nextMatch(b);
    }
  }
  assert.ok(matchComplete(a));
  assert.throws(() => nextMatch(a), /三場對戰已完成/);
  assert.ok(a.balance > MATCH_START);
  assert.equal(b.balance, MATCH_START);
  assert.deepEqual(readMatchResult(shareMatchResult(a), code), matchResult(a));
  assert.equal(readMatchResult(shareMatchResult(a), "v1-7d6f149e48d4"), null);
  const impossible = Buffer.from(JSON.stringify([code, [[160, 0, 0], [0, 0, 0], [0, 0, 0]]])).toString("base64url");
  assert.equal(readMatchResult(impossible, code), null);
  assert.equal(compareMatch(matchResult(a), matchResult(b)), 1);
  assert.equal(compareMatch(matchResult(b), matchResult(b)), 0);
});
