// Original Turfline theme. Each column in the lead is an eighth note, 0 is a rest.
// Bass root, electric piano voicing and melody, in MIDI note numbers.
const theme = [
  [38, [54, 57, 61, 64], [69, 0, 73, 0, 0, 76, 74, 0]],
  [37, [52, 57, 59, 64], [0, 73, 0, 69, 71, 0, 0, 0]],
  [35, [54, 57, 62, 66], [66, 0, 69, 0, 0, 73, 71, 0]],
  [33, [52, 54, 57, 61], [0, 69, 0, 64, 66, 0, 0, 0]],
  [31, [54, 57, 59, 62], [67, 0, 71, 0, 74, 0, 73, 0]],
  [42, [57, 61, 64, 69], [0, 69, 0, 66, 64, 0, 0, 0]],
  [40, [55, 59, 62, 66], [64, 0, 66, 67, 0, 71, 69, 0]],
  [33, [55, 59, 61, 64], [0, 64, 0, 0, 0, 0, 66, 67]],
  [38, [54, 57, 61, 64], [69, 0, 73, 0, 0, 76, 78, 0]],
  [37, [52, 57, 59, 64], [76, 0, 0, 73, 71, 0, 69, 0]],
  [35, [54, 57, 62, 66], [0, 66, 69, 0, 71, 0, 74, 0]],
  [33, [52, 54, 57, 61], [73, 0, 0, 69, 0, 0, 0, 0]],
  [31, [54, 57, 59, 62], [71, 0, 74, 0, 0, 78, 76, 0]],
  [42, [57, 61, 64, 69], [0, 73, 0, 0, 69, 0, 0, 0]],
  [40, [55, 59, 62, 66], [67, 0, 66, 0, 64, 0, 0, 62]],
  [33, [55, 59, 61, 64], [64, 0, 69, 0, 0, 0, 0, 0]],
];
const tempo = { paddock: 102, race: 128, sprint: 148, finish: 96 };
const fanfare = [74, 0, 69, 74, 78, 0, 81, 0, 0, 76, 0, 73, 0, 0, 0, 0];

// Render a small bank of one-shot samples once. Pitch and rhythm use the audio
// clock, independent of WebGL frame times, replay speed and the race clock.
function instruments(ctx) {
  let seed = 73, last = 0;
  function sample(seconds, wave) {
    const rate = 24000, buffer = ctx.createBuffer(1, rate * seconds, rate);
    const out = buffer.getChannelData(0);
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      out[i] = wave(t) * Math.min(1, t * 300, (seconds - t) * 40);
    }
    return buffer;
  }
  const phase = t => 2 * Math.PI * 220 * t;
  const { exp, sin } = Math;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const value = seed / 2147483648 - 1, high = value - last;
    last = value;
    return high;
  }
  return {
    keys: sample(1.8, t => {
      const a = phase(t);
      return (sin(a + 1.2 * exp(-7*t) * sin(2*a)) + 0.32 * sin(1.003*a)) * exp(-2.5*t);
    }),
    lead: sample(1.7, t => {
      const a = phase(t) + 0.11 * sin(30*t);
      return (sin(a) + 0.36 * sin(2*a) + 0.19 * sin(3.002*a)) * (1 - exp(-46*t)) * exp(-2.9*t);
    }),
    bass: sample(0.8, t => (sin(phase(t)) + 0.42 * sin(2*phase(t))) * exp(-9*t)),
    kick: sample(0.3, t => sin(2 * Math.PI * (52*t + 1.4 * (1 - exp(-48*t)))) * exp(-16*t)),
    rim: sample(0.2, t => (0.55 * noise() + sin(2*Math.PI*190*t)) * exp(-32*t)),
    hat: sample(0.12, t => noise() * exp(-48*t)),
  };
}

export function raceMusic(ctx) {
  const bank = instruments(ctx);
  const voices = new Set();
  let bus, section, next, step, level;

  function note(name, when, volume, pitch = 57) {
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = bank[name];
    source.playbackRate.value = 2 ** ((pitch - 57) / 12);
    gain.gain.value = volume;
    source.connect(gain).connect(bus);
    voices.add(source);
    source.onended = () => {
      voices.delete(source);
      source.disconnect();
      gain.disconnect();
    };
    source.start(when);
  }

  function play(i, when, beat) {
    const bar = Math.floor(i / 8), slot = i % 8;
    const [root, chord, line] = theme[bar % theme.length];
    const final = section === "sprint", racing = final || section === "race";
    const lead = section === "finish" && i < fanfare.length ? fanfare[i] : line[slot];
    if (lead) {
      note("lead", when, 0.112, lead);
      note("lead", when + 1.5 * beat, 0.022, lead);
    }
    if (slot === 0 || slot === 5) {
      chord.forEach((pitch, j) => note("keys", when + j * 0.012, slot ? 0.032 : 0.047, pitch));
    }
    if (slot === 0 || slot === 4 || slot === 7 || (racing && slot === 3))
      note("bass", when, slot % 2 ? 0.066 : 0.115, root + (slot % 2 ? 12 : 0));
    if (slot % 4 === 0 || (racing && slot % 2 === 0)) note("kick", when, 0.13);
    if (slot % 4 === 2) note("rim", when, racing ? 0.062 : 0.038);
    if (racing || slot % 2) note("hat", when, slot % 2 ? 0.037 : 0.015);
    if (final) {
      note("keys", when, 0.049, chord[slot % 4] + 12);
      note("hat", when + beat / 2, 0.019);
    }
  }

  function stop() {
    if (!bus) return;
    const now = ctx.currentTime;
    bus.gain.setTargetAtTime(0, now, 0.015);
    for (const voice of voices) voice.stop(now + 0.08);
    voices.clear();
    bus = section = null;
  }

  function update(part, duck) {
    if (!part) return stop();
    const now = ctx.currentTime;
    if (section !== part) {
      stop();
      section = part;
      bus = ctx.createGain();
      bus.connect(ctx.destination);
      level = bus.gain.value = 0;
      next = now + 0.015;
      step = 0;
    }
    const target = (part === "paddock" ? 0.8 : part === "finish" ? 0.64 : 0.5) * duck;
    if (target !== level) {
      bus.gain.setTargetAtTime(target, now, target < level ? 0.04 : 0.12);
      level = target;
    }
    const beat = 30 / tempo[part];
    // Skip stale beats after a long frame instead of playing a burst of notes.
    if (next < now) {
      const skipped = Math.ceil((now - next) / beat);
      step += skipped;
      next += skipped * beat;
    }
    while (next < now + 0.6) {
      play(step++, next, beat);
      next += beat;
    }
  }
  return { update, stop };
}
