import test from "node:test";
import assert from "node:assert/strict";
import { newGame, newSeasonGame, next, settle, start, startNextSeason, wager, distance } from "../src/race.js";
import { chooseSeasonRunner, chooseDouble, dayScore, seasonBook, seasonComplete, seasonStandings } from "../src/season.js";
import { fieldOf, runnerId, roster, seasonField, startsFor } from "../src/roster.js";
import { profileFor, careerFor, tripRating } from "../src/runner-profile.js";
import { sameTripForm } from "../src/race-form.js";
import { canOpenCarry } from "../src/carry-ticket.js";
import { meetNumber, meetRound, selectMeetRunner } from "../src/meet.js";

const flat = () => 0.5;
const seeded = seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) + 0.5) / 4294967296;

test("24 distinct horses get three meetings each and keep their bib, silks and rider", () => {
  assert.equal(new Set(roster.map(h => h.name)).size, 24);
  assert.equal(new Set(roster.map(h => h.en)).size, 24);
  for (const number of [1, 2, 3, 4, 5]) {
    const schedule = Array.from({ length: 12 }, (_, day) => seasonField(day + 1, number));
    assert.equal(new Set(schedule.map(field => field.join())).size, 12);
    for (const [id, horse] of roster.entries()) {
      assert.equal(schedule.filter(row => row.includes(id)).length, 3);
      const slot = horse.number - 1;
      assert.ok(schedule.every(row => !row.includes(id) || row[slot] === id));
    }
    for (const field of schedule) {
      assert.equal(new Set(field).size, 6);
      assert.equal(new Set(field.map((_, i) => profileFor({ field }, i).jockey)).size, 6);
    }
  }
  assert.equal(newGame(flat).race.field, undefined);
  assert.equal(canOpenCarry(newSeasonGame(flat)), false);
});

test("locking a lead horse and doubling one race never changes the field, order or wallet", () => {
  const game = newSeasonGame(flat), peer = structuredClone(game);
  assert.throws(() => chooseDouble(game, 2));
  for (const runner of [-1, 6, 1.1, "1"]) assert.throws(() => chooseSeasonRunner(game, runner));
  chooseSeasonRunner(game, 0);
  chooseDouble(game, 2);
  chooseSeasonRunner(game, 1);
  assert.equal(dayScore(game).pick.double, 2);
  assert.throws(() => chooseDouble(game, 7));
  assert.throws(() => startNextSeason(game));
  for (let n = 1; n <= 6; n++) {
    if (n > 1) {
      next(game, flat); next(peer, flat);
      assert.throws(() => chooseSeasonRunner(game, 5));
    }
    if (n === 2) {
      assert.throws(() => chooseDouble(game, 1));
      chooseDouble(game, 3);
    }
    if (n > 3) assert.throws(() => chooseDouble(game, n));
    for (const g of [game, peer]) {
      wager(g, { market: "win", picks: [3], stake: 20, id: "entry" });
      start(g, 1000, seeded(n * 739));
      assert.throws(() => chooseSeasonRunner(g, 0));
      assert.throws(() => chooseDouble(g, n));
      assert.equal(settle(g, 128000), true);
      assert.equal(settle(g, 129000), false);
    }
    assert.deepEqual(game.race, peer.race);
    assert.equal(game.balance, peer.balance);
  }
  assert.equal(dayScore(peer).points, 0);
  const rows = dayScore(game).rounds;
  assert.deepEqual(rows.filter(r => r.double).map(r => r.number), [3]);
  for (const r of rows) assert.equal(r.points, [10,6,4,3,2,1][r.rank - 1] * (r.number === 3 ? 2 : 1));
});

test("a mid-meeting selection cannot score previous races and a mission pays only once", () => {
  const g = newSeasonGame(flat);
  for (let i = 1; i <= 6; i++) {
    if (i > 1) next(g, flat);
    if (i === 3) { chooseSeasonRunner(g, 2); chooseDouble(g, 4); }
    start(g, 0, flat); settle(g, 120000);
    assert.equal(g.history[0].order[0], 2);
  }
  const score = dayScore(g);
  assert.deepEqual(score.rounds.map(r => r.points), [0,0,10,20,10,10]);
  assert.equal(score.progress, 4);
  assert.equal(score.points, 62);
  const book = seasonBook(g);
  assert.equal(book.points, 62);
  assert.equal(book.missions, 1);
  assert.deepEqual(book.badges.map(([,won]) => won), [true,true,true,false,false]);
  assert.deepEqual(seasonBook(structuredClone(g)), book);
});

test("a full season keeps individual form, exact totals, season awards and a fresh next season", () => {
  let g = newSeasonGame(seeded(23));
  const finishes = roster.map(() => []);
  const pts = [10,6,4,3,2,1];
  let total = 0;
  for (let number = 1; number <= 72; number++) {
    if (number > 1) next(g, seeded(number * 4611));
    const race = g.race, day = meetNumber(number), round = meetRound(number);
    assert.deepEqual(race.field, seasonField(day));
    if (round === 1) {
      chooseSeasonRunner(g, day % 6);
      chooseDouble(g, number + 1);
      selectMeetRunner(g, 1);
    }
    for (let slot = 0; slot < 6; slot++) {
      const id = runnerId(race, slot), past = finishes[id];
      assert.equal(fieldOf(race)[slot].name, roster[id].name);
      assert.equal(careerFor(g, slot).starts, past.length);
      assert.equal(startsFor(g.history, race, slot).length, past.length);
      assert.equal(race.ratings[slot].form, past.slice(-5).reduce((sum, e) => sum + [2,1,0,0,-1,-2][e.rank], 0));
      assert.equal(race.ratings[slot].trip, tripRating(profileFor(race, slot), race.metres, race.pace));
      assert.deepEqual(sameTripForm(g.history, race, slot).map(h => h.number),
        past.filter(e => e.metres === race.metres).slice(-3).reverse().map(e => e.number));
    }
    start(g, 0, seeded(number * 46489));
    for (const h of race.plan) {
      let last = distance(h, 0);
      for (let t = 0.125; t < h.finish; t += 0.125) {
        const d = distance(h, t);
        assert.ok(d > last && d < 1200);
        last = d;
      }
    }
    settle(g, 130000);
    const order = race.settlement.order;
    order.forEach((slot, rank) => finishes[race.field[slot]].push({ number, metres: race.metres, rank }));
    total += pts[order.indexOf(day % 6)] * (round === 2 ? 2 : 1);
    if (round === 6) {
      const limit = [2,1,3][(day - 1) % 3], goal = [3,2,4][(day - 1) % 3];
      if (g.history.slice(0,6).filter(h => h.order.indexOf(day % 6) < limit).length >= goal) total += 12;
      assert.equal(seasonBook(g).points, total);
      g = JSON.parse(JSON.stringify(g));
    }
  }
  assert.ok(seasonComplete(g));
  assert.throws(() => next(g, flat));
  assert.equal(g.history.length, 72);
  const standings = seasonStandings(g);
  assert.equal(standings.reduce((sum, row) => sum + row.points, 0), 72 * 26);
  for (const row of standings) {
    assert.equal(row.starts, 18);
    assert.equal(row.wins, finishes[row.id].filter(e => !e.rank).length);
    assert.equal(row.points, finishes[row.id].reduce((sum,e) => sum + pts[e.rank], 0));
  }
  assert.ok(seasonBook(g).badges.at(-1)[1]);
  const champion = standings[0].id;
  startNextSeason(g, flat);
  assert.equal(g.season.records[0].points, total);
  assert.equal(g.season.records[0].champion, champion);
  assert.equal(g.season.number, 2);
  assert.equal(g.history.length, 0);
  assert.equal(g.meetPicks, undefined);
  assert.equal(g.balance, 1000);
  assert.equal(seasonBook(g).points, 0);
  assert.deepEqual(g.race.field, seasonField(1,2));
});
