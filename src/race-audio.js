import { distance, snapshotAt, stopDistance } from "./race.js";
import { crowdLevel, grandstand, rainfall, trackAir } from "./grandstand.js";
import { crowdLift, fieldRecordings, fieldSound, gateRelease, standReserve } from "./field-sound.js";
import { racingDistance } from "./racing-line.js";
import { rightLead } from "./gallop-lead.js";
import { raceStride, stanceStarts } from "./stride.js";
import { raceBooth } from "./booth.js";
import { raceMusic } from "./race-music.js";

// The skinned hoof takes this fraction of a stride to reach the turf after
// its leg enters stance. Use the first contact, including on a rolling hoof.
const contactOffsets = [
  [0.018, 0.008, -0.011, -0.017, -0.020],
  [0.025, 0.011, -0.002, -0.008, -0.018],
  [0.024, 0.015, 0.003, -0.008, 0.010],
  [0.029, 0.014, 0.002, -0.013, -0.007],
];
// The rig is asymmetric. These are the measured contacts of the four
// physical soles when the right fore leads at racing speed on the bend.
const rightLeadOffsets = [0.028,0.012,0.028,0.020];
function contactDelay(hoof, short, inside) {
  if (inside) return rightLeadOffsets[hoof];
  const row = contactOffsets[hoof], position = short * (row.length - 1);
  const i = Math.min(row.length - 2, Math.floor(position));
  return row[i] + (position - i) * (row[i + 1] - row[i]);
}
const lookahead = 0.24;

// Return impacts in (from, to]. Adjacent scheduling windows share an endpoint.
export function hoofContacts(plan, number, from, to) {
  const index = number - 1, stop = racingDistance(plan, index, stopDistance(plan));
  const at = raceTime => raceStride(number, racingDistance(plan, index, distance(plan, raceTime)), stop);
  const first = at(from), last = at(to), contacts = [];
  if (last.count <= first.count) return contacts;
  for (let stride = Math.floor(first.count) - 1; stride <= Math.floor(last.count) + 1; stride++) {
    const inside = rightLead(plan.leadChanges, stride);
    for (const [slot, phase] of stanceStarts.entries()) {
      const hoof = inside ? slot ^ 1 : slot;
      const target = stride + phase;
      if (target <= first.count - contactDelay(hoof, first.short, inside) ||
          target > last.count - contactDelay(hoof, last.short, inside)) continue;
      let lo = from, hi = to;
      // The break accelerates and the finish caps the run-out. Invert the
      // same course-distance function that positions the animated horse.
      while (hi - lo > 0.0002) {
        const mid = (lo + hi) / 2;
        const step = at(mid);
        if (step.count - contactDelay(hoof, step.short, inside) < target) lo = mid;
        else hi = mid;
      }
      contacts.push({ time: (lo + hi) / 2, stride, hoof });
    }
  }
  return contacts;
}

function turfImpact(ctx, hoof, variant) {
  const rate = ctx.sampleRate, length = 0.14;
  const sample = ctx.createBuffer(1, Math.ceil(rate * length), rate);
  const data = sample.getChannelData(0);
  let seed = 2719 * (1 + hoof) + 43 * variant, low = 0, mid = 0;
  const smooth = hz => 1 - Math.exp(-2 * Math.PI * hz / rate);
  const lowPass = smooth(420), midPass = smooth(2100);
  const pitch = [77, 84, 91, 86][hoof] + variant * 2;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    low += lowPass * (noise - low);
    mid += midPass * (noise - mid);
    const impact = 2 * Math.PI * (pitch * t + 0.56 * (1 - Math.exp(-t / 0.008)));
    const thud = 0.52 * Math.sin(impact) * Math.exp(-t / 0.019);
    const turf = 0.92 * (mid - low) * Math.exp(-t / 0.011) + 0.37 * low * Math.exp(-t / 0.033);
    data[i] = (1 - Math.exp(-t / 0.0012)) * (thud + turf);
  }
  return sample;
}

// Opening a device in the constructor can block the first tap. Where supported,
// resume in the gesture, then connect to the system default asynchronously.
// Only hand the context to the mixer once it has an audible output.
async function openOutput() {
  if (typeof AudioContext.prototype.setSinkId === "function") {
    let output;
    try {
      output = new AudioContext({ sinkId:{ type:"none" } });
      if (output.sinkId?.type === "none") {
        await Promise.all([output.resume(), (async () => output.setSinkId(""))()]);
        // The switch can resolve between the device's suspend and resume events.
        // Wait for that resume so a pending mute cannot be undone by it.
        if (output.state === "suspended") await output.resume();
      } else await output.resume();
      return output;
    } catch {
      // Some engines expose setSinkId but disallow routing in this document.
      output?.close().catch(() => {});
    }
  }
  const output = new AudioContext();
  try {
    await output.resume();
    return output;
  } catch (error) {
    output.close().catch(() => {});
    throw error;
  }
}

export function raceAudio(onState) {
  let ctx, buffers, crowd, rain, score, music = false, effects = false, schedule = null;
  let booth, narration;
  let opening, revision = 0;
  let recordings, air, gate, lastFrame, cheer, reserve, preparedRace;
  const reserveSound = () => reserve ??= standReserve(ctx);
  function prepareStand() {
    crowd.prepare();
    recordings.prepare();
  }
  const voices = new Set();

  function play(source, gain, when, duration, pan = 0) {
    const panner = pan ? ctx.createStereoPanner?.() : null;
    if (panner) {
      panner.pan.value = pan;
      source.connect(panner);
      panner.connect(gain);
    } else source.connect(gain);
    gain.connect(ctx.destination);
    const voice = { source, gain, when };
    voices.add(voice);
    source.onended = () => {
      voices.delete(voice);
      source.disconnect();
      panner?.disconnect();
      gain.disconnect();
    };
    source.start(when);
    if (duration) source.stop(when + duration);
  }

  function resetHooves() {
    schedule = null;
    for (const voice of voices) {
      const now = ctx.currentTime;
      // Silence future strikes and release a sounding impact without a click.
      if (voice.when > now) voice.source.stop(now);
      else {
        voice.gain.gain.cancelAndHoldAtTime?.(now);
        voice.gain.gain.setTargetAtTime(0, now, 0.002);
        voice.source.stop(now + 0.010);
      }
    }
    voices.clear();
  }

  function resetEffects() {
    resetHooves();
    crowd?.stop();
    rain?.stop();
    air?.stop();
    stopCheer();
    lastFrame = undefined;
  }

  function stopCheer() {
    if (!cheer) return;
    const now = ctx.currentTime;
    cheer.gain.gain.setTargetAtTime(0,now,.01);
    cheer.source.stop(now+.055);
    cheer = undefined;
  }

  function standReaction(race, frame, replay, duck) {
    const now = ctx.currentTime;
    const continuous = lastFrame && lastFrame.number === race.number && !replay &&
      frame.t >= lastFrame.t && frame.t - lastFrame.t < .7 && now - lastFrame.now < .65;
    if (!continuous) stopCheer();
    if (continuous && lastFrame.left > 0 && !frame.remaining) {
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = recordings.cheer || reserveSound();
      source.connect(gain).connect(ctx.destination);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        if (cheer?.source === source) cheer = undefined;
      };
      const level = .15 + .19*crowdLift(frame);
      gain.gain.value = 0;
      source.start(now);
      cheer = { source, gain, level, start:now };
    }
    if (cheer) {
      const release = Math.max(0,1 - Math.max(0,now-cheer.start-1.5)/3.2);
      cheer.gain.gain.setTargetAtTime(duck * cheer.level * release,now,.075);
    }
    lastFrame = replay ? undefined : { number:race.number, t:frame.t, left:frame.remaining, now };
  }

  function strike(event, number, when, strength, wet, pan) {
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    const variant = Math.abs(event.stride * 13 + number * 7 + event.hoof * 5) % 3;
    source.buffer = (recordings.feet ?? buffers)[event.hoof][variant];
    source.playbackRate.value = (wet ? .90 : .97) + .018 * variant + .006*(number-3);
    gain.gain.value = [.59,.84,.66,.97][event.hoof] * strength;
    play(source, gain, when, undefined, pan);
  }

  function chime(notes, volume, length) {
    if (!effects || ctx?.state !== "running" || document.hidden) return;
    for (const [delay, pitch] of notes) {
      const when = ctx.currentTime + delay, source = ctx.createOscillator(), gain = ctx.createGain();
      source.frequency.setValueAtTime(pitch, when);
      source.frequency.exponentialRampToValueAtTime(pitch * 0.96, when + length);
      gain.gain.setValueAtTime(0.001, when);
      gain.gain.exponentialRampToValueAtTime(volume, when + 0.009);
      gain.gain.exponentialRampToValueAtTime(0.001, when + length);
      play(source, gain, when, length + 0.01);
    }
  }

  return {
    get boothState() { return booth?.state ?? "off"; },
    announce(event, rate, left) { if (narration) booth.announce(event, rate, left); },
    get active() { return (music || effects || !!narration) && ctx?.state === "running" && !document.hidden; },
    async setChannels(playMusic, playEffects, caller) {
      const request = ++revision;
      if (!playEffects) resetEffects();
      if (!playMusic) score?.stop();
      if (!caller) {
        narration = undefined;
        booth?.setMode(undefined);
      }
      if (!playMusic && !playEffects && !caller) {
        music = effects = false;
        if (opening) await opening;
        if (ctx && request === revision) await ctx.suspend();
        return;
      }
      if (!ctx) {
        opening ??= openOutput().then(output => {
          ctx = output;
          ctx.onstatechange = onState;
        }).finally(() => { opening = undefined; });
        await opening;
      } else await ctx.resume();
      if (request !== revision) return;
      if (playMusic) score ??= raceMusic(ctx);
      if (playEffects) {
        buffers ??= stanceStarts.map((_, hoof) => [0, 1, 2].map(variant => turfImpact(ctx, hoof, variant)));
        crowd ??= grandstand(ctx,reserveSound);
        rain ??= rainfall(ctx);
        air ??= trackAir(ctx);
        recordings ??= fieldRecordings(ctx);
        gate ??= gateRelease(ctx);
        prepareStand();
      }
      if (caller) {
        booth ??= raceBooth(ctx,onState);
        booth.setMode(caller);
        narration = caller;
      }
      music = playMusic;
      effects = playEffects;
    },
    step(race, runner, t, rate, until, replay, frame, duck = 1, stride = false, shot, screenSeparation) {
      if (!this.active) return;
      const live = race.plan ? frame ?? snapshotAt(race, t) : null;
      if (narration) {
        if (replay || !live || t < 0) booth.stop();
        duck = Math.min(duck,booth.level);
      }
      if (music) {
        const part = replay ? (rate > 0 && !stride ? "race" : null)
          : !live ? "paddock" : !live.remaining ? "finish" : live.remaining <= 240 ? "sprint" : "race";
        const space = part === "sprint" ? .78 - .55 * Math.max(0,1-live.remaining/135)
          : part === "finish" && live.t < (race.plan[live.order?.[0]]?.finish ?? 0)+2 ? .32 : 1;
        score.update(part, duck * space);
      }
      if (!effects || !live || rate <= 0 || t < 0) {
        if (schedule) resetEffects();
        return;
      }
      const now = ctx.currentTime;
      const cut = !schedule || schedule.race !== race.number || schedule.replay !== replay || schedule.rate !== rate;
      const drift = schedule ? Math.abs(t - (schedule.t + (now - schedule.now) * rate)) : 0;
      if (cut || drift > 0.4 * rate) {
        crowd.stop();
        rain.stop();
        air.stop();
      }
      if (cut || schedule.runner !== runner || drift > 0.045 * rate) {
        if (schedule) resetHooves();
        schedule = { race: race.number, runner, replay, rate, t, now, until: t };
      }
      const finish = race.plan[live.order[0]].finish;
      if (preparedRace !== race.number) {
        preparedRace = race.number;
        prepareStand();
      }
      const perspective = shot && !stride ? fieldSound(shot,live,runner,screenSeparation) : null;
      const speed = live.ds[runner] - distance(race.plan[runner],t-.2);
      const moving = Math.max(0,Math.min(1,speed/3.6));
      const drive = crowdLift(live);
      crowd.mix(stride ? 0 : duck * crowdLevel(live,finish) * (.82+.56*drive),t);
      air.mix(perspective ? .115 * perspective.air * moving * duck : 0,t);
      rain.mix(!stride && race.surface === "wet" ? duck * .105 : 0, t);
      standReaction(race,live,replay,duck);
      // The output clock corresponds to the frame being heard. An output
      // timestamp can be absent during startup or on a suspended device.
      const stamp = ctx.getOutputTimestamp?.();
      const outputNow = stamp?.performanceTime > 0
        ? Math.min(now, stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000)
        : now - (ctx.outputLatency || ctx.baseLatency || 0);
      // Events inside the device's existing output buffer can no longer be
      // placed on time. Start at its far edge instead of stacking them at now.
      const audibleStart = t + (now - outputNow) * rate;
      const from = Math.max(audibleStart, schedule.until), to = Math.min(until, audibleStart + lookahead * rate);
      if (from >= to) return;
      function scheduleRunner(index, strength, pan) {
        const plan = race.plan[index];
        for (const event of hoofContacts(plan,index+1,from,to)) {
          const step = raceStride(index+1, racingDistance(plan,index,distance(plan,event.time)),
            racingDistance(plan,index,stopDistance(plan)));
          const level = step.weight * (1 - .55*step.short) * (rate>1 ? .72 : 1);
          strike(event,index+1,Math.max(now,outputNow+(event.time-t)/rate),
            strength*level*(.55+.45*duck), race.surface === "wet", pan);
        }
      }
      scheduleRunner(runner,perspective?.body ?? 1,0);
      if (perspective?.foil !== undefined && perspective.company > .03)
        scheduleRunner(perspective.foil,perspective.company,perspective.pan);
      schedule.until = to;
    },
    openGate(replayRate) {
      if (!effects || !this.active) return;
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = gate;
      if (replayRate) source.playbackRate.value = Math.sqrt(replayRate);
      gain.gain.value = .65;
      play(source,gain,ctx.currentTime);
      if (!replayRate) chime([[0,720],[.08,1076]],.064,.36);
    },
    grid(event) {
      const notes = {
        claim: [[0,660],[.08,990]],
        loss: [[0,494],[.09,370]],
        defend: [[0,587],[.09,587],[.19,880]],
        shield: [[0,494],[.05,740],[.11,988]],
        counter: [[0,392],[.07,523],[.17,784]],
        call: [[0,440],[.065,659],[.15,880]],
        withdraw: [[0,659],[.08,440]],
        victory: [[0,523],[.10,659],[.20,784],[.32,1046]],
      };
      chime(notes[event], .049, event === "victory" ? .37 : .19);
    },
    cue() {
      chime([[0, 587], [0.075, 880]], 0.065, 0.15);
    },
  };
}
