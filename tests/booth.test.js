import test from "node:test";
import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { clips, recording } from "../src/booth-recording.js";
import { raceBooth } from "../src/booth.js";
import { createRaceFeed } from "../src/race-feed.js";
import { newGame, snapshotAt, start } from "../src/race.js";

function bench(t) {
  const hits = [];
  const ctx = {
    state:"running", currentTime:0, destination:{},
    async decodeAudioData() { return { duration:recording.seconds }; },
    createBufferSource() {
      return {
        connect(g) { return g; }, disconnect() {},
        start(when,offset,duration) {
          this.when = when;
          this.key = Object.keys(clips).find(k => clips[k][0] === offset);
          this.end = when + duration;
          hits.push(this);
        },
        stop(time) { this.stopAt = time; },
      };
    },
    createGain() {
      return { gain:{ setTargetAtTime() {} }, connect() {}, disconnect() {} };
    },
  };
  const fetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok:true, async arrayBuffer() {} });
  globalThis.document = { hidden:false };
  t.after(() => {
    globalThis.fetch = fetch;
    delete globalThis.document;
  });
  const loaded = Promise.withResolvers();
  const booth = raceBooth(ctx,loaded.resolve);
  booth.setMode("booth");
  return { ctx,hits,booth,ready:loaded.promise };
}

test("the booth sheet covers six gates with isolated takes in one local file", async () => {
  const data = await stat(new URL("../public/audio/" + recording.file,import.meta.url));
  assert.ok(data.size > 1000 && data.size < 500 * 1024);
  let end = 0;
  for (const [at,length] of Object.values(clips)) {
    assert.ok(at >= end + .04 && length > .5);
    end = at + length;
  }
  assert.ok(end <= recording.seconds);
  for (let n = 1; n <= 6; n++)
    for (const event of ["pass","lead","result"]) assert.ok(clips[event+n]);
});

test("a late photo is followed by a confirmed call and both can be cancelled", async t => {
  const {ctx,hits,booth,ready} = bench(t);
  booth.announce({clip:"one"},1,100);
  assert.equal(hits.length,0);
  await ready;
  assert.equal(hits.length,0);
  booth.announce({clip:"photo"},1,0);
  ctx.currentTime += .25;
  booth.announce({clip:"result4"},1,0);
  assert.equal(hits.length,2);
  assert.ok(hits[1].when > hits[0].end);
  assert.ok(booth.level < 1);
  booth.setMode(undefined);
  assert.ok(hits.every(h => h.stopAt < hits[1].when));
  assert.equal(booth.level,1);
  booth.announce({clip:"off"},1,1200);
  assert.equal(hits.length,2);
});

test("1x and 2x leave space for the actual finish and never overlap calls", async t => {
  const {ctx,hits,booth,ready} = bench(t);
  await ready;
  let seed = 142;
  const rng = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) + .5) / 4294967296;
  const game = newGame(rng,1,1200);
  start(game,0,rng);
  for (const rate of [1,2]) {
    const r = structuredClone(game.race);
    const feed = createRaceFeed();
    booth.stop();
    hits.length = 0;
    for (let i = -5; i < 710/rate; i++) {
      const frame = snapshotAt(r,i*rate/10);
      ctx.currentTime += .1;
      if (frame.t >= Math.max(...r.plan.map(h => h.finish))) {
        r.phase = "settled";
        r.settlement = {order:frame.order};
      }
      const event = feed(r,frame);
      if (event) booth.announce(event,rate,frame.remaining);
    }
    assert.ok(hits.every((h,i) => !i || h.when >= hits[i-1].end),hits.map(h=>h.key).join(" "));
    const keys = hits.map(h => h.key);
    assert.deepEqual(keys.slice(-2),["photo","result4"]);
    assert.equal(keys.includes("level"),rate === 1);
    if (rate === 1) assert.deepEqual(keys.slice(-4),["level","pass4","photo","result4"]);
    assert.ok(!hits.some(h => h.stopAt));
  }
});
