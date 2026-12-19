import test from "node:test";
import assert from "node:assert/strict";
import { createRaceFeed } from "../src/race-feed.js";
import { newGame, snapshotAt, start } from "../src/race.js";

function race142() {
  let seed = 142;
  const random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) + .5) / 4294967296;
  const game = newGame(random,1,1200);
  start(game, 1780000000000, random);
  return game.race;
}

test("the booth calls the actual late pass once, saving victory for a settled ticket", () => {
  const r = race142();
  const feed = createRaceFeed();
  const heard = [];
  for (let i = -5; i <= 701; i++) {
    const frame = snapshotAt(r,i/10);
    if (i === 692) {
      r.phase = "settled";
      r.settlement = { order:frame.order };
    }
    const event = feed(r,frame);
    if (event?.clip) heard.push([frame.t,event.clip]);
    if (r.phase === "running") assert.doesNotMatch(event?.caption ?? "", /勝出/);
  }
  const keys = heard.map(([,clip]) => clip);
  for (const key of ["off","bend","straight","two","one","photo","result4"])
    assert.equal(keys.filter(k => k === key).length,1,key);
  assert.equal(keys.at(-1),"result4");
  assert.ok(heard.some(([t,key]) => key === "pass4" && t > 67 && t < 68.65));
  assert.ok(heard.some(([t,key]) => key === "pass6" && t > 52 && t < 55));
  assert.ok(heard.find(([t,key]) => key === "result4")[0] >= 69.2);
});

test("joining, seeking, replaying or returning to an old decision never queues stale audio", () => {
  const r = race142();
  const feed = createRaceFeed();
  const at = t => feed(r,snapshotAt(r,t));
  for (const time of [12,45,58,63,67,68.9,42,68.95]) assert.equal(at(time)?.clip,undefined);
  assert.equal(feed(r,null),undefined);
  r.phase = "settled";
  r.settlement = { order:[3,5,2,1,0,4] };
  assert.match(at(69.2).caption,/勝出/);
  assert.equal(at(69.3)?.clip,undefined);
  feed(r,null);
  assert.equal(at(69.4).clip,undefined);
});

test("commentary only uses observations and the official order, including rotated fields", () => {
  const feed = createRaceFeed();
  const r = {number:5,phase:"running",field:[6,7,8,9,10,11]};
  const step = (t,remaining,gap) => feed(r,{t,remaining,order:[4,5,0,1,2,3],ds:[0,0,0,0,1200-remaining,1200-remaining-gap]});
  step(60,101,2);
  assert.equal(step(60.1,100,1.5).clip,"one");
  step(63,51,.4);
  assert.equal(step(63.1,50,.3).clip,"level");
  step(65.8,1,.4);
  const line = step(65.9,0,.4);
  assert.equal(line.clip,"photo");
  assert.doesNotMatch(line.caption,/先過線|勝出|率先/);
  r.phase = "settled";
  r.settlement = {order:[4,5,0,1,2,3]};
  const result = step(66.3,0,1);
  assert.equal(result.clip,"result5");
  assert.match(result.caption,/暮色星河/);
});
