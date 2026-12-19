import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { callAt, finishCard, finishDirector, lensSweep } from "../src/on-air.js";
import { fieldSound, crowdLift, selectFoil, cutStrikes, gateRelease } from "../src/field-sound.js";

const frame = (remaining, gap, t = 51, first = 2, second = 0) => {
  const ds = [0, 0, 0];
  ds[first] = 1200 - remaining;
  ds[second] = ds[first] - gap;
  return { remaining, t, ds, order: [first, second, 3-first-second] };
};

test("a call follows the live leaders and course marks without access to a plan", () => {
  assert.equal(callAt(frame(201, 1)), null);
  for (const [left, mark] of [[200,200],[101,200],[100,100],[51,100],[50,50],[1,50],[0,0]]) {
    assert.equal(callAt(frame(left,3)).mark, mark);
  }
  const close = callAt(frame(35,0.023));
  assert.deepEqual([close.first,close.second,close.margin], [2,0,"並排"]);
  const clear = callAt(frame(25,3.22,54,0,1));
  assert.deepEqual([clear.first,clear.second,clear.margin],[0,1,"3.2 m"]);
  assert.equal(callAt(frame(0,0.02)).margin, null);
});
const race = (delta=0.03706) => ({
  number: 1, phase:"settled", plan:[{finish:65+delta},{finish:66},{finish:65}],
  settlement:{order:[2,0,1]},
});
const air = { display: true, motion:true, canDirect:true, selected:0 };
test("only settled finishes have a result, and only close finishes call for the photo", () => {
  assert.equal(finishCard({...race(),phase:"running"}), null);
  assert.equal(finishCard({phase:"open"}),null);
  assert.equal(finishCard(race(.1)).close, true);
  assert.equal(finishCard(race(.1001)).close, false);
  assert.equal(finishCard(race(.0001)).margin,"不足 0.001 秒");
  assert.equal(finishCard(race()).margin,"0.037 秒");
  assert.equal(finishCard(race()).time,65);
});
test("the live photo is a single local transition with an absolute, bounded hold", () => {
  const settled=race(), running={...settled, phase:"running", settlement:undefined};
  const direct=finishDirector();
  assert.equal(direct.update(settled,66,air),null);
  direct.update(running,65.7,air);
  const intro=direct.update(settled,66,air);
  assert.equal(intro.photo,true);
  assert.equal(intro.winner,2);
  assert.equal(intro.second,0);
  assert.equal(direct.update(structuredClone(settled),66.4,air).photo,true);
  assert.equal(direct.update(settled,69.8,air).photo,false);
  assert.equal(direct.update(settled,72,air),null);
  assert.equal(direct.update(settled,66,air),null);
  direct.update(running,65.8,air);
  assert.equal(direct.update(settled,66,air).photo,true);
  direct.cancel();
  assert.equal(direct.update(settled,66.2,air),null);
});
test("no late flash, stale race, cinema, manual-camera override or replay intrusion", () => {
  const settled=race(),running={...settled,phase:"running", settlement:undefined};
  for (const opt of [{motion:false},{canDirect:false},{selected:1}]) {
    const direct=finishDirector(), current={...air,...opt};
    direct.update(running,65.9,current);
    assert.equal(direct.update(settled,66,current).photo,false);
  }
  for (const opt of [{display:false},{replay:true}]) {
    const direct=finishDirector();
    direct.update(running,65.9,air);
    assert.equal(direct.update(settled,66,{...air,...opt}),null);
  }
  for (const [before,after] of [[54,66],[65,73]]) {
    const direct=finishDirector();
    direct.update(running,before,air);
    assert.equal(direct.update(settled,after,air),null);
  }
  const direct=finishDirector();
  direct.update(running,65.8,air);
  assert.equal(direct.update({...settled,number:2},66,air),null);
  direct.update(running,65.9,air);
  assert.equal(direct.update(race(.31),66,air).photo,false);
});
test("sprint pan depends on real movement and preserves a sharp pause", () => {
  assert.equal(lensSweep(0, 80, true),0);
  assert.equal(lensSweep(17, 50, false),0);
  assert.ok(lensSweep(17,50,true) > lensSweep(17,400,true));
  assert.ok(lensSweep(17,50,true) > lensSweep(9,50,true));
  assert.ok(lensSweep(17,50,true) > lensSweep(17,50,true,true));
  assert.ok(lensSweep(42,1,true) <= 2.5);
});
test("trackside sounds close, the aerial recedes, a second horse follows real proximity", () => {
  const close=frame(86,1.5),far=frame(88,32);
  assert.ok(fieldSound("rider",close,2).body>fieldSound("aerial",close,2).body);
  assert.ok(fieldSound("track",close,2).air>fieldSound("aerial",close,2).air);
  assert.equal(selectFoil(close,2),0);
  assert.equal(selectFoil(far,2),undefined);
  assert.equal(selectFoil(close,1),undefined);
  assert.ok(fieldSound("duel",close,2).company>fieldSound("duel",far,2).company);
  assert.ok(crowdLift(close)>crowdLift(frame(140,14)));
  assert.ok(crowdLift(frame(1,.5))>crowdLift(frame(100,.5)));
});

test("the released mono PCM bank has twelve different bounded contacts with no bleed", () => {
  const file = readFileSync(new URL("../public/audio/turf-strikes.wav", import.meta.url));
  assert.equal(file.toString("ascii",0,4),"RIFF");
  assert.equal(file.toString("ascii",8,12),"WAVE");
  assert.equal(file.readUInt16LE(22),1);
  assert.equal(file.readUInt16LE(34),16);
  const sampleRate = file.readUInt32LE(24);
  const start = file.indexOf("data")+8;
  const pcm = Float32Array.from({length:(file.length-start)/2},(_,i) => file.readInt16LE(start+2*i)/32768);
  const ctx = { sampleRate, createBuffer(count,n,rate) {
    const data = new Float32Array(n);
    return {duration:n/rate, getChannelData:()=>data};
  } };
  const bank = cutStrikes(ctx,{duration:pcm.length/sampleRate,getChannelData:()=>pcm}).flat();
  const unique = new Set();
  for (const clip of bank) {
    const hit = clip.getChannelData(0);
    assert.equal(clip.duration,.16);
    assert.ok(hit.every(x=>Math.abs(x)<.95));
    assert.equal(hit[0],0);
    assert.equal(hit.at(-1),0);
    const peak = Math.max(...hit.map(Math.abs));
    assert.ok(peak>.08);
    unique.add(peak);
  }
  assert.equal(unique.size,12);
  assert.equal(cutStrikes(ctx,{duration:.2}),undefined);
  const gate = gateRelease(ctx).getChannelData(0);
  assert.ok(gate.some(x=>x>.1));
  assert.ok(gate.every(x=>Math.abs(x)<1));
});

test("neighbour sound follows projected direction when the camera reverses, never bib numbers", () => {
  const close = frame(27,1);
  const sound = x => fieldSound("track",close,2,(a,b) => {
    assert.deepEqual([a,b],[2,0]);
    return x;
  });
  assert.equal(sound(-.4).pan, -sound(.4).pan);
  assert.ok(sound(.4).pan > 0);
  assert.ok(sound(3).pan <= .58);
  assert.equal(fieldSound("radar",close,2).pan,0);
  assert.equal(sound(NaN).pan,0);
});

test("a live cut holds the same side through a swap and follows a new contender", async () => {
  const {frontPair} = await import("../src/on-air.js");
  assert.deepEqual(frontPair([5,0,2,3,1,4],4),[5,0]);
  assert.deepEqual(frontPair([5,2,3,1,0,4],5),[5,2]);
  assert.deepEqual(frontPair([5,3,2,1,0,4],5),[5,3]);
  assert.deepEqual(frontPair([3,5,2,1,0,4],5),[5,3]);
  assert.deepEqual(frontPair([3,2,5,1,0,4],5),[3,2]);
});
