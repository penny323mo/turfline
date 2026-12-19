import assert from "node:assert/strict";
import test from "node:test";
import { newGame, newSeasonGame, newBudgetGame, next, start, settle, wager } from "../src/race.js";
import { pointsByRank, selectMeetRunner } from "../src/meet.js";
import { analystPick, analystStandings, tripAdvice } from "../src/analyst.js";

function generator(seed = 131) {
  return () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
}
const raceNow = (game, rng=generator()) => {
  start(game, 1000, rng);
  assert.ok(settle(game, 100000));
};

test("analyst makes a public choice independent of the spectator, bet and finish", () => {
  const a = newGame(generator()), b = structuredClone(a);
  const expected = analystPick(a);
  assert.ok(Number.isInteger(expected.runner));
  assert.equal(expected.style,"trip");
  assert.equal(a.race.ratings[expected.runner].trip, Math.max(...a.race.ratings.map(r=>r.trip)));
  selectMeetRunner(a, 4);
  selectMeetRunner(a, 3, 2);
  wager(a,{market:"win",picks:[2],stake:50,id:"example"});
  assert.deepEqual(analystPick(a),expected);
  wager(b,{market:"win",picks:[2],stake:50,id:"example"});
  start(a,1000,generator(77)); start(b,1000,generator(77));
  assert.deepEqual(a.race.plan,b.race.plan);
  assert.deepEqual(a.race.versus,{player:4,opponent:expected.runner});
  assert.equal(b.race.versus,undefined);
  assert.throws(()=>selectMeetRunner(a,0));
  assert.deepEqual(analystPick(a),expected);
  for (const g of [a,b]) assert.ok(settle(g,100000));
  assert.equal(a.balance,b.balance);
  assert.deepEqual(a.race.settlement,b.race.settlement);
  assert.equal(settle(a,100001),false);
  assert.deepEqual(analystStandings(a),analystStandings(structuredClone(a)));
  assert.equal(analystStandings(b).played,0);
});

test("six starts use each horse once per side and reset for a new meeting", () => {
  const rng=generator(),g=newGame(rng), opponents=new Set();
  let player=0,opponent=0;
  for(let index=0;index<6;index++){
    const other=analystPick(g).runner;
    assert.ok(!opponents.has(other)); opponents.add(other);
    selectMeetRunner(g,index);
    raceNow(g,rng);
    const order=g.race.settlement.order;
    player+=pointsByRank[order.indexOf(index)];
    opponent+=pointsByRank[order.indexOf(other)];
    const score=analystStandings(g);
    assert.equal(score.played,index+1);
    assert.equal(score.player,player);
    assert.equal(score.opponent,opponent);
    assert.equal(score.complete,index===5);
    assert.equal(score.rounds[index].player,index);
    assert.equal(score.rounds[index].opponent,other);
    assert.equal(g.balance,1000); next(g,rng);
  }
  assert.equal(analystPick(g).style,"form");
  assert.equal(analystStandings(g).played,0);
  assert.equal(analystStandings(g,1).played,6);
  assert.equal(analystStandings(g,1).complete,true);
  assert.equal(analystPick(newGame(rng,13)).style,"odds");
});

test("matching the opponent scores a draw, skips and old races never fabricate a score",()=>{
  const rng=generator(),g=newGame(rng);
  const other=analystPick(g).runner;
  selectMeetRunner(g,other);
  raceNow(g,rng);
  const {player,opponent}=analystStandings(g);
  assert.ok(player>0); assert.equal(player,opponent);
  next(g,rng);selectMeetRunner(g,(other+1)%6);selectMeetRunner(g,null);
  raceNow(g,rng);
  assert.equal(analystStandings(g).played,1);
  delete g.history[1].versus;
  assert.equal(analystStandings(g).played,0);
  assert.equal(analystPick(g),undefined);
  const legacy=newGame(rng);
  selectMeetRunner(legacy,0); start(legacy,1000,rng);delete legacy.race.versus;
  assert.ok(settle(legacy,100000));
  assert.equal(analystStandings(legacy).played,0);
  assert.equal(analystPick(legacy),undefined);
});

test("the regular meeting stays out of seasons, limits, friend matches and daily play",()=>{
  const rng=generator();
  for(const game of [newBudgetGame(rng),newSeasonGame(rng),{...newGame(rng),matchCode:"v3-test"},{...newGame(rng),dailyChallenge:true}]){
    selectMeetRunner(game,1);
    assert.equal(analystPick(game),undefined);
    raceNow(game,rng);
    assert.equal(game.race.versus,undefined);
    assert.equal(game.history[0].versus,undefined);
  }
});

test("a reserve hint uses advertised future trips and respects existing reservations",()=>{
  const game=newGame(generator());
  const advice=tripAdvice(game,4);
  assert.equal(advice.metres,1400);
  assert.ok(advice.rating>game.race.ratings[4].trip);
  selectMeetRunner(game,1,advice.number);
  const other=tripAdvice(game,4);
  assert.notEqual(other?.number,advice.number);
  assert.equal(tripAdvice(newGame(generator(),6),3),undefined);
});
