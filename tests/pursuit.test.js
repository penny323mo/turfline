import { test } from "node:test";
import assert from "node:assert/strict";
import { pursuit, racingPair, advance, lockPick, resultsHold } from "../src/pursuit.js";
import { LENGTH, raceOval, bayOval, RAIL_OFFSET } from "../src/course.js";
import { cameraShot, pursuitLens, liveCameras } from "../src/broadcast.js";
import { distance } from "../src/race.js";

test("choose close, gaining neighbours without consulting a future split", () => {
  const frame = { ds:[780,778,775,773], speeds:[17,16,16,16.4], order:[0,1,2,3] };
  assert.deepEqual(racingPair(frame), [2,3]);
  assert.deepEqual(racingPair(frame,[3,2]), [1,2]);
  // A detached leader must not rule out a close duel further back.
  assert.deepEqual(racingPair({...frame,ds:[780,778,764,762]}), [2,3]);
  assert.deepEqual(racingPair({...frame,ds:[780,778,746,744]}), [0,1]);
});

test("three changes of focus use the first nose at the actual marker on either oval", () => {
  const venues = new Set();
  let reversals = 0, distant = 0;
  for (let i=0; i<160; i++) {
    const {race, legs} = pursuit(Math.imul(i,0x9e3779b9));
    venues.add(race.venue ?? "valley");
    assert.deepEqual(race.tickets,[]);
    assert.deepEqual(legs.map(l => l.left), [300,150,0]);
    for (const [index, leg] of legs.entries()) {
      const { open, close, end, pair, winner, left, margin, back } = leg;
      assert.ok(close-open >= 3.5 && end-close >= .749);
      const gap = Math.abs(distance(race.plan[pair[0]],open)-distance(race.plan[pair[1]],open));
      assert.equal(leg.gap,gap);
      if (gap > 6) distant++;
      assert.ok(pair[0] < pair[1] && pair.includes(winner));
      if (index) assert.equal(open, legs[index-1].end+resultsHold);
      const other = pair.find(h => h !== winner);
      assert.ok(Math.abs(distance(race.plan[winner],end) - (LENGTH-left)) < .0003);
      assert.ok(distance(race.plan[other],end) <= LENGTH-left + .0003);
      assert.ok(Math.abs(distance(race.plan[other],end+margin) - (LENGTH-left)) < .0003);
      if (winner === back) reversals++;
    }
  }
  assert.equal(venues.size,2);
  assert.ok(distant < 24);
  assert.ok(reversals>80 && reversals<380);
});

test("early, late, wrong and missed picks settle only once and preserve the race", () => {
  const s = pursuit(1456), original = structuredClone(s.race);
  const [a,b,c] = s.legs;
  assert.equal(lockPick(s,99),false);
  assert.equal(lockPick(s,a.winner),true);
  assert.equal(lockPick(s,a.back),false);
  advance(s,0);
  assert.equal(a.points,undefined);
  advance(s,a.end-s.t+.001);
  assert.equal(a.points,150);
  advance(s,b.open-s.t+.1);
  assert.equal(lockPick(s,b.pair.find(i => i!==b.winner)),true);
  advance(s,c.close-s.t+.001);
  assert.equal(b.points,0);
  assert.equal(lockPick(s,c.winner),false);
  advance(s,100);
  advance(s,10);
  assert.deepEqual(s.legs.map(l=>l.points),[150,0,0]);
  assert.equal(s.done,true);
  assert.deepEqual(s.race,original);
  const late = pursuit(1456);
  late.t = a.close - .0001;
  assert.equal(lockPick(late,a.winner),true);
  advance(late,99);
  assert.deepEqual(late.legs.map(l=>l.points),[100,0,0]);
  const expired = pursuit(1456);
  expired.t = a.close;
  assert.equal(lockPick(expired,a.winner),false);
});

test("pursuit cuts clear of the stalls and lifts for a diagonal obstruction", () => {
  assert.equal(liveCameras[8].id,"chase");
  assert.equal(cameraShot("chase",0,false),"track");
  for (const start of [-200,0,200]) {
    assert.equal(cameraShot("chase",start+17.9,true,start),"track");
    assert.equal(cameraShot("chase",start+18,true,start),"chase");
  }
  for (const oval of [raceOval,bayOval])
    assert.equal(cameraShot("auto",oval.near+32-(oval===bayOval ? 42 : 0),true,0,oval),"chase");
  const field = [{x:-4.96,z:0},{x:-7.235,z:-2.98}];
  assert.ok(pursuitLens(field,0,1.84,205,false).height>2.9);
  for (const aspect of [.38,.462,1.28,1.84,2.2]) for (const x of [-9,0,8]) {
    const lens = pursuitLens([{x,z:0}],0,aspect,800,false);
    assert.ok(Math.abs(x+lens.shoulder)<RAIL_OFFSET);
    assert.ok(lens.height<1.5);
    const still = d=>pursuitLens([{x,z:0}],0,aspect,d,true);
    assert.deepEqual(still(380),still(900));
  }
});
