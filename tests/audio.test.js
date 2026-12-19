import test from "node:test";
import assert from "node:assert/strict";
import { hoofContacts, raceAudio } from "../src/race-audio.js";
import { crowdLevel } from "../src/grandstand.js";
import { distance, newGame, RUN_OUT_SECONDS, start, stopDistance } from "../src/race.js";
import { raceStride, stanceStarts } from "../src/stride.js";
import { racingDistance } from "../src/racing-line.js";

test("the closing crowd swells with the live lead battle and fades after the finish", () => {
  const level = (remaining, gap, t) => crowdLevel({ remaining, ds: [501 - gap, 501, 315], order: [1, 0, 2], t }, 65);
  assert.ok(level(241, 1, 50) > 0);
  assert.ok(level(1100, 2, 1) > level(500, 2, 32));
  assert.ok(level(241, 1, 50) < level(200, 1, 54));
  assert.ok(level(200, 1, 54) < level(100, 1, 60));
  assert.ok(level(100, 1, 60) > level(100, 9, 60));
  assert.ok(level(100, 9, 60) > 0);
  assert.ok(level(0, 1, 65) > level(0, 1, 68));
  assert.ok(level(0, 1, 68) > 0);
  assert.equal(level(0, 1, 71), 0);
});

test("four-beat sound follows each runner through the break, the finish and adjoining audio windows", () => {
  const game = newGame(() => 0.47);
  start(game, 0, () => 0.47);
  game.race.plan.forEach((horse, i) => {
    const number = i + 1, stop = horse.finish + RUN_OUT_SECONDS;
    const events = hoofContacts(horse, number, -1, stop);
    assert.deepEqual(hoofContacts(horse, number, -3, 0), []);
    assert.deepEqual(hoofContacts(horse, number, stop, stop + 1), []);
    assert.ok(events.length > 600);
    for (const [j, event] of events.entries()) {
      assert.ok(event.time > 0 && event.time <= stop);
      const [enter,exit] = horse.leadChanges;
      const onBend = event.stride >= enter && event.stride < exit;
      const slot = onBend ? [1,0,3,2].indexOf(event.hoof) : event.hoof;
      if (j) {
        const old = events[j-1];
        const prev = old.stride >= enter && old.stride < exit ? [1,0,3,2].indexOf(old.hoof) : old.hoof;
        assert.equal(slot, (prev+1)%4);
      }
      const phase = raceStride(number, racingDistance(horse, i, distance(horse, event.time)),
        racingDistance(horse, i, stopDistance(horse))).count - event.stride;
      assert.ok(Math.abs(phase - stanceStarts[slot]) < 0.034);
    }
    const windows = [];
    for (let t = -1; t < stop; t += 0.12)
      windows.push(...hoofContacts(horse, number, t, Math.min(stop, t + 0.12)));
    assert.deepEqual(windows.map(e => [e.stride,e.hoof]), events.map(e => [e.stride,e.hoof]));
    windows.forEach((event, j) => assert.ok(Math.abs(event.time - events[j].time) < 0.0002));
  });
});

function audioHarness(t) {
  const savedContext = globalThis.AudioContext, savedDocument = globalThis.document;
  t.after(() => {
    if (savedContext) globalThis.AudioContext = savedContext;
    else delete globalThis.AudioContext;
    if (savedDocument) globalThis.document = savedDocument;
    else delete globalThis.document;
  });
  let ctx;
  const hits = [], buses = [];
  globalThis.document = { hidden: false };
  globalThis.AudioContext = class {
    currentTime = 1;
    sampleRate = 8000;
    outputLatency = 0.32;
    constructor() { ctx = this; }
    async resume() { this.state = "running"; }
    async suspend() { this.state = "suspended"; }
    destination = {};
    createBuffer(channels, frames, rate) {
      const data = new Float32Array(frames);
      return { duration: frames / rate, getChannelData: () => data };
    }
    createGain() {
      const gain = { setTargetAtTime(value) { this.target = value; } };
      return { gain, connect: dest => { if (dest === this.destination) buses.push(gain); }, disconnect() {} };
    }
    createBufferSource() {
      return { playbackRate: {}, connect: gain => gain, disconnect() {},
        start(when) { this.when = when; hits.push(this); },
        stop() { this.stopped = true; } };
    }
  };
  return { hits, buses, clock: () => ctx };
}

test("muting while the default output opens wins without starting a second context", async t => {
  const { clock, hits } = audioHarness(t);
  let release, count = 0;
  globalThis.AudioContext = class extends AudioContext {
    constructor(options) { super(); count++; this.sinkId = options?.sinkId; }
    setSinkId(id) {
      assert.equal(id, "");
      return new Promise(resolve => { release = resolve; });
    }
  };
  const audio = raceAudio();
  const music = audio.setChannels(true,false);
  const both = audio.setChannels(true,true);
  assert.equal(audio.active,false);
  const mute = audio.setChannels(false,false);
  assert.equal(typeof release,"function");
  release();
  await Promise.all([music,both,mute]);
  assert.equal(count,1);
  assert.equal(audio.active,false);
  assert.equal(clock().state,"suspended");
  assert.equal(hits.length,0);
  await audio.setChannels(true,false);
  assert.equal(audio.active,true);
  assert.equal(count,1);
});

test("an unavailable output switch releases the silent context and retries normal playback", async t => {
  audioHarness(t);
  const attempts = [];
  globalThis.AudioContext = class extends AudioContext {
    constructor(options) { super(); this.sinkId = options?.sinkId; attempts.push(this); }
    async setSinkId() { throw Error("output switching unavailable"); }
    async close() { this.state = "closed"; }
  };
  const audio = raceAudio();
  await audio.setChannels(true,false);
  assert.deepEqual(attempts.map(o=>o.state),["closed","running"]);
  assert.ok(audio.active);
});

test("a long device output queue keeps four distinct hits and cancels pending hits on a paused replay", async t => {
  const { hits, clock } = audioHarness(t);
  const game = newGame(() => 0.42);
  start(game, 0, () => 0.42);
  const audio = raceAudio();
  await audio.setChannels(false, true);
  const ctx = clock();
  for (let i = 0; i < 20; i++) {
    ctx.currentTime = 1 + i / 10;
    audio.step(game.race, 2, 30 + i / 10, 1, 65, true);
  }
  assert.ok(hits.length > 18);
  const expected = hoofContacts(game.race.plan[2], 3, 30.32, 32.46);
  const strikes = hits.filter(hit => !hit.loop);
  assert.equal(strikes.length, expected.length);
  strikes.forEach((hit, i) => assert.ok(Math.abs(hit.when + 0.32 + 29 - expected[i].time) < 0.0003));
  audio.step(game.race, 2, 31.9, 0, 65, true);
  assert.ok(hits.every(hit => hit.stopped));
});

test("music follows the live race once per section and ducks for commentary without rescheduling", async t => {
  const { hits, buses, clock } = audioHarness(t);
  const game = newGame(() => 0.42), audio = raceAudio();
  const update = (remaining, duck = 1) =>
    audio.step(game.race, 0, 1, 1, 70, false, { remaining }, duck);
  assert.equal(audio.active, false);
  await audio.setChannels(true, false);
  audio.step(game.race, 0, 0, 0, 0, false);
  assert.equal(buses.length, 1);
  assert.ok(hits.length > 0);
  for (const hit of hits) {
    const data = hit.buffer.getChannelData(0);
    assert.ok(data.every(Number.isFinite));
    assert.ok(data.some(value => Math.abs(value) > 0.05));
  }
  const intro = hits.slice();
  start(game, 0, () => 0.42);
  update(1200);
  assert.ok(intro.every(hit => hit.stopped));
  const total = hits.length, full = buses.at(-1).target;
  update(900, 0.35);
  assert.equal(buses.at(-1).target, full * 0.35);
  assert.equal(hits.length, total);
  update(241);
  assert.equal(buses.length, 2);
  update(240);
  update(1);
  assert.equal(buses.length, 3);
  update(0);
  update(0);
  assert.equal(buses.length, 4);
  const prior = hits.length;
  clock().currentTime += 25;
  update(0);
  const resumed = hits.slice(prior);
  assert.ok(resumed.length > 0 && resumed.length < 24);
  assert.ok(resumed.every(hit => hit.when >= clock().currentTime));
  await audio.setChannels(false, false);
  assert.ok(hits.every(hit => hit.stopped));
  assert.equal(audio.active, false);
});

test("replay pause and stride analysis silence the score, even if effects are off", async t => {
  const { hits } = audioHarness(t);
  const game = newGame(() => 0.42), audio = raceAudio();
  start(game, 0, () => 0.42);
  await audio.setChannels(true, false);
  const replay = (rate, stride = false) =>
    audio.step(game.race, 1, 30, rate, 65, true, undefined, 1, stride);
  replay(0.5);
  assert.ok(hits.some(hit => !hit.stopped));
  replay(0);
  assert.ok(hits.every(hit => hit.stopped));
  replay(0.25, true);
  assert.ok(hits.every(hit => hit.stopped));
  replay(1);
  assert.ok(hits.some(hit => !hit.stopped));
});

test("wet ambience follows the effects switch, commentary, replay pause and stride study", async t => {
  const { hits, buses } = audioHarness(t);
  const game = newGame(() => .43, 3, 1200, { surface: "wet" });
  start(game, 0, () => .43);
  const audio = raceAudio();
  await audio.setChannels(false, true);
  const update = (rate, duck = 1, stride = false) =>
    audio.step(game.race, 1, 15, rate, 60, true, undefined, duck, stride);
  update(1);
  const active = () => hits.filter(hit => hit.loop && !hit.stopped);
  const loops = () => active().filter(hit => hit.buffer.duration === 4);
  assert.equal(active().length, 2); // the reserve stand and rain
  assert.equal(loops().length, 1);
  const voice = loops()[0], bus = buses[hits.indexOf(voice)], gain = bus.target;
  assert.ok(voice.buffer.getChannelData(0).some(v => Math.abs(v) > .05));
  update(1, .35);
  assert.equal(bus.target, gain * .35);
  assert.deepEqual(loops(), [voice]);
  update(0);
  assert.equal(loops().length, 0);
  update(.25, 1, true);
  assert.equal(active().length, 0);
  update(1);
  assert.equal(loops()[0].buffer, voice.buffer);
  await audio.setChannels(false, false);
  assert.equal(active().length, 0);
  await audio.setChannels(false, true);
  delete game.race.surface;
  update(1);
  assert.equal(loops().length, 0);
  assert.equal(active().length, 1);
});

test("a just-enabled or offline stand reacts to a live crossing once, never after a seek", async t => {
  const { hits, clock } = audioHarness(t);
  const game = newGame(() => 0.42), audio = raceAudio();
  start(game,0,()=>.42);
  const finish = Math.min(...game.race.plan.map(h=>h.finish));
  await audio.setChannels(false,true);
  const play = delta => {
    clock().currentTime += .12;
    audio.step(game.race,1,finish+delta,1,finish+8,false);
  };
  play(-.18);
  play(.06);
  play(.17);
  const shout = hits.filter(h=>!h.loop && h.buffer.duration > 2);
  assert.equal(shout.length,1);
  const data = shout[0].buffer.getChannelData(0);
  assert.ok(data.every(x=>Math.abs(x)<1));
  assert.ok(data.some(x=>Math.abs(x)>.1));
  await audio.setChannels(false,false);
  assert.equal(shout[0].stopped,true);
  await audio.setChannels(false,true);
  play(1.3);
  assert.equal(hits.filter(h=>!h.loop && h.buffer.duration > 2).length,1);
});
