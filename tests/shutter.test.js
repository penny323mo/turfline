import assert from "node:assert/strict";
import test from "node:test";
import { LENGTH } from "../src/course.js";
import { distance } from "../src/race.js";
import { photoFinish } from "../src/photo-finish.js";
import { createShutter, matchShutterRace, shutterLink, shutterScore, shutterSeries } from "../src/shutter.js";

test("three photo assignments have real plans, changing subjects and shorter windows", () => {
  const times = new Set(), roles = new Set();
  for (let i=0;i<50;i++) {
    const shots = shutterSeries(i);
    assert.deepEqual(shots.map(s=>s.rate),[.1,.16,.22]);
    assert.equal(new Set(shots.map(s=>s.race.plan[0].finish)).size,3);
    for (const shot of shots) {
      assert.notEqual(shot.target,shot.other);
      assert(shot.lead >= .14 && shot.lead <= .2);
      const finish = shot.race.plan[shot.target].finish;
      assert.equal(shot.crossing,finish);
      assert(distance(shot.race.plan[shot.target],finish-shot.lead) < LENGTH);
      roles.add(finish < shot.race.plan[shot.other].finish);
      times.add(shot.lead);
    }
  }
  assert(times.size>20);
  assert.equal(roles.size,2);
  assert.deepEqual(shutterSeries(12345)[0].race.plan,photoFinish(12345).race.plan);
});

test("the shutter takes exactly one exposure from the last drawn instant", () => {
  const shot = shutterSeries(12345)[0], cam = createShutter(shot);
  assert.equal(cam.take(),null);
  assert(cam.start());
  assert(!cam.start());
  cam.draw(10);
  assert.equal(cam.cursor,shot.crossing-shot.lead);
  const first = cam.cursor;
  cam.draw(.6);
  assert(cam.cursor > first && cam.cursor-first <= .00501);
  assert(cam.cancel());
  assert.equal(cam.cursor,first);
  assert.equal(cam.take(),null);
  cam.start();cam.draw(0);
  for(let n=0;n<10;n++)cam.draw(.02);
  const at = cam.cursor;
  const image = cam.take();
  assert.equal(image.time,at);
  assert.equal(image.cm,Math.round(100*(distance(shot.race.plan[shot.target],at)-LENGTH)));
  assert(image.cm<0);
  cam.draw(50);
  assert.equal(cam.cursor,at);
  assert.equal(cam.take(),null);
  assert(!cam.cancel());
  assert(!cam.start());
});

test("the post is worth 1000, both sides use the same scale and missed frames yield no points", () => {
  assert.equal(shutterScore(0),1000);
  for (const cm of [1,10,15,40,75,130]) {
    assert.equal(shutterScore(cm),shutterScore(-cm));
    assert(shutterScore(cm)<shutterScore(cm-1));
  }
  for(const shot of shutterSeries(91)){
    for(const offset of [0,.02,.4]){
      const cam=createShutter(shot);
      cam.start();cam.draw(0);
      const seconds=(shot.lead+offset)/shot.rate;
      for(let i=0;i<200;i++)cam.draw(seconds/200);
      if(offset===.4) {
        assert.equal(cam.result.missed,true);
        assert.equal(cam.result.score,0);
        assert.equal(cam.take(),null);
      } else {
        const image=cam.take();
        if(offset===0)assert.equal(image.score,1000);
        else assert(image.cm>0 && image.score<1000);
      }
    }
  }
});

test("a post-race link cannot open an active, old or different race, or include a ticket", () => {
  const r=photoFinish(12345).race;
  assert.equal(shutterLink(r,4,5),null);
  r.phase="settled";r.settlement={order:[4,5,0,1,2,3]};
  const copy=structuredClone(r),link=shutterLink(r,5,4);
  assert(link.startsWith("./photo.html?mode=shutter#race/"));
  const id=link.slice(link.indexOf("#"));
  const shot=matchShutterRace(r,id);
  assert.equal(shot.target,5);
  assert.equal(shot.other,4);
  assert.equal(shot.crossing,r.plan[5].finish);
  assert.equal(matchShutterRace({...r,phase:"running"},id),null);
  assert.equal(matchShutterRace({...r,settlement:null},id),null);
  assert.equal(matchShutterRace({...r,number:r.number+1},id),null);
  const other={...r,plan:photoFinish(42).race.plan};
  assert.equal(matchShutterRace(other,id),null);
  const differentOpponent = structuredClone(r);
  differentOpponent.plan[4].finish -= .01;
  assert.equal(matchShutterRace(differentOpponent,id),null);
  assert.equal(matchShutterRace(null,id),null);
  for (const bad of [id+"/more","#race/0","#race///","#race",""])assert.equal(matchShutterRace(r,bad),null);
  for(const bad of [5,5.1,-1,6,"4",null])assert.equal(shutterLink(r,5,bad),null);
  assert.deepEqual(r,copy);
});

test("late audio startup cannot play a cancelled focus cue or override a mute", async t => {
  const { shutterEffects } = await import("../src/shutter-effects.js");
  const values = { window:globalThis, localStorage:{getItem:()=>JSON.stringify({muted})},
    AudioContext:class {
      constructor(options) { this.sinkId=options?.sinkId; instances++; }
      async resume() { this.state="running"; }
      async setSinkId() { return new Promise(resolve=>release=resolve); }
      createOscillator() { tones++; throw Error("unexpected tone"); }
    } };
  let release, muted=false, instances=0, tones=0;
  for (const [key,value] of Object.entries(values)) {
    const before=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>before ? Object.defineProperty(globalThis,key,before) : delete globalThis[key]);
  }
  for(const mute of [false,true]) {
    const fx=shutterEffects();
    muted=false;
    const first=fx.focus();
    assert.equal(typeof release,"function");
    if(mute) muted=true;
    else fx.cancel();
    release();
    await first;
    release=null;
  }
  assert.equal(tones,0);
  assert.equal(instances,2);
});
