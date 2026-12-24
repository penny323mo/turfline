import { test } from "node:test";
import assert from "node:assert/strict";
import { pursuit, racingPair, advance, lockPick, resultsHold, changePick, canChange, momentum, lead, breakdown } from "../src/pursuit.js";
import { LENGTH, raceOval, bayOval, RAIL_OFFSET } from "../src/course.js";
import { PerspectiveCamera, Vector3 } from "three";
import { cameraShot, pursuitLens, liveCameras, sectionCamera } from "../src/broadcast.js";
import { distance, leaderTimeAt } from "../src/race.js";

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

test("one change costs the early bonus, expires on either nose, and restores on restart", () => {
  for (const win of [true,false]) {
    const s = pursuit(1456), original = structuredClone(s.race);
    const [a,b] = s.legs;
    assert.equal(changePick(s,a),false);
    const first = win ? a.pair.find(i=>i!==a.winner) : a.winner;
    assert.ok(lockPick(s,first));
    assert.equal(a.value,150);
    const deadline = leaderTimeAt(a.pair.map(i=>s.race.plan[i]),LENGTH-a.left-25);
    advance(s,deadline-.001-s.t);
    assert.equal(changePick(s,b),false);
    const late = structuredClone(s);
    late.t = deadline;
    assert.equal(changePick(late,late.legs[0]),false);
    advance(late,.5);
    assert.equal(canChange(late,late.legs[0]),false);
    assert.equal(late.legs[0].value,150);
    assert.ok(changePick(s,a));
    assert.equal(a.initial,first);
    assert.equal(a.pickedAt,a.open);
    assert.equal(a.changedAt,s.t);
    assert.equal(changePick(s,a),false);
    advance(s,b.open-s.t+.01);
    assert.equal(a.points,win ? 100 : 0);
    assert.ok(lockPick(s,b.winner));
    assert.equal(changePick(s,b),false);
    advance(s,100);
    assert.equal(changePick(s,a),false);
    assert.deepEqual(s.race,original);
  }
});

test("live momentum uses the trailing second and the post-race cursor locates real reversals", () => {
  const s = pursuit(1456);
  const [a,b,c] = s.legs;
  assert.equal(breakdown(s,a),null);
  const cue = momentum(s.race.plan,b.pair,b.open);
  assert.equal(cue.runner,b.back);
  assert.ok(cue.closing);
  assert.ok(Math.abs(cue.gain - (lead(s.race.plan,b.pair,b.open-1)-b.gap)) < 1e-6);
  advance(s,100);
  const saved = structuredClone(s);
  for (const leg of [a,b,c]) {
    const {pass,samples} = breakdown(s,leg);
    assert.equal(samples[0],lead(s.race.plan,leg.pair,leg.open));
    assert.equal(samples.at(-1),lead(s.race.plan,leg.pair,leg.end));
    assert.equal(leg.pair[samples.at(-1)>0 ? 0 : 1],leg.winner);
    if (leg === c) assert.equal(pass,undefined);
    else {
      assert.ok(pass>leg.open && pass<leg.end);
      assert.ok(Math.abs(lead(s.race.plan,leg.pair,pass)) < 1e-6);
      assert.ok(lead(s.race.plan,leg.pair,pass-.001)*lead(s.race.plan,leg.pair,pass+.001) < 0);
    }
  }
  assert.deepEqual(s,saved);
});

test("section shots put a raised nose directly on the turf stripe without cropping either runner", () => {
  for (const aspect of [.38,.462,.7,.8,1.32,1.78,2.16]) for (const gap of [.01,1.74,5,11]) {
    const runners = [-1,1].map(sign=>({x:sign*2.4,z:sign*gap/2-1.35,angle:0,lean:0}));
    for (const station of [900,1050,1200]) {
      const lens = sectionCamera(runners,aspect,station,gap/2);
      const camera = new PerspectiveCamera(lens.fov,aspect,.08,2300);
      camera.position.set(lens.eyeX,lens.eyeY,lens.eyeZ);
      camera.lookAt(lens.x,lens.y,lens.z);
      camera.updateMatrixWorld();
      const proj = camera.projectionMatrix.elements;
      proj[8] += (lens.shift ?? 0) * proj[0];
      proj[9] += (lens.shiftY ?? 0) * proj[5];
      const axis = aspect < .8 ? "y" : "x";
      const line = new Vector3(0,0,gap/2).project(camera)[axis];
      for (const r of runners) {
        const nose = new Vector3(r.x,1.25,gap/2).project(camera);
        assert.ok(Math.abs(nose[axis]-line)<.0001);
        for (const y of [0,2.3]) for (const offset of [-1.7,1.4]) {
          const point = new Vector3(r.x,y,r.z+offset).project(camera);
          assert.ok(Math.abs(point.x)<1 && Math.abs(point.y)<1 && Math.abs(point.z)<1);
        }
      }
    }
  }
});
