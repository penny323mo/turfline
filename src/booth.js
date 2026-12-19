import { clips, recording } from "./booth-recording.js";

export function localCantonese() {
  const synth = window.speechSynthesis;
  if (!window.SpeechSynthesisUtterance || !synth) return;
  return synth.getVoices().find(v => v.localService && /^(yue(?:[-_]|$)|zh[-_](?:Hant[-_])?HK(?:[-_]|$))/i.test(v.lang));
}

// A single booth shares the audio clock with the track microphones. Each cue
// includes silent handles so a decoder's MP3 padding cannot leak the next call.
export function raceBooth(ctx, render) {
  let mode, buffer, loading = false, device, utterance;
  let last = -Infinity, through = -Infinity;
  const active = new Set();
  function stop() {
    const now = ctx.currentTime;
    if (utterance) {
      utterance = undefined;
      window.speechSynthesis.cancel();
    }
    for (const voice of active) {
      voice.gain.gain.setTargetAtTime(0,now,.004);
      voice.source.stop(now+.022);
    }
    active.clear();
    last = through = -Infinity;
  }

  async function prepare() {
    if (loading || buffer) return;
    loading = true;
    try {
      const signal = globalThis.AbortSignal?.timeout?.(12000);
      const response = await fetch("./audio/" + recording.file, { signal });
      if (!response.ok) return;
      const sounds = await ctx.decodeAudioData(await response.arrayBuffer());
      if (Math.abs(sounds.duration - recording.seconds) < .12) buffer = sounds;
    } catch { /* Keep captioning. Device narration or retry remains available. */ }
    finally {
      if (!buffer && mode) device = localCantonese();
      loading = false;
      render?.();
    }
  }

  function speak(event, important) {
    if (utterance && !important) return;
    if (utterance) stop();
    const line = new SpeechSynthesisUtterance(event.caption);
    line.voice = device;
    line.lang = device.lang;
    line.rate = 1.12;
    line.onend = line.onerror = () => { if (utterance === line) utterance = undefined; };
    utterance = line;
    window.speechSynthesis.speak(line);
    last = ctx.currentTime;
  }

  function announce(event, rate, left) {
    const now = ctx.currentTime;
    const key = event.clip;
    if (!mode || event.silent || document.hidden || ctx.state !== "running") return;
    const pass = key?.startsWith("pass"), identify = key?.startsWith("lead");
    if (device) {
      const important = !pass && !identify;
      if (event.caption && (important || now - last > 3.4)) speak(event,important);
      return;
    }
    if (!buffer || !clips[key]) return;
    const result = key.startsWith("result");
    const post = key === "photo" || key === "line";
    // Don't bury a distance call, or name a move so late that a live crossing
    // has already happened by the second syllable. At 2x, leave more air.
    if (pass && (now - last < (left <= 65 ? 1.14 : 3.7) ||
        left < 21*rate || [100,200].some(mark => left > mark && left < mark+31*rate))) return;
    if (rate > 1 && (key === "level" || identify)) return;
    // Only a confirmed decision may follow a short call at the post.
    // Other cues never queue up while time moves on.
    if (through > now && !result) {
      if (pass || key === "level" || identify) return;
      stop();
    }
    const start = result ? Math.max(now,through+.12) : now;
    const [offset,duration] = clips[key];
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = post || result || left <= 200 ? .94 : .75;
    source.connect(gain).connect(ctx.destination);
    const voice = { source, gain };
    active.add(voice);
    source.onended = () => {
      active.delete(voice);
      source.disconnect();
      gain.disconnect();
    };
    source.start(start,offset,duration);
    last = start;
    through = start + duration;
  }

  return {
    announce, stop,
    setMode(choice) {
      if (choice !== mode) stop();
      mode = choice;
      device = mode === "device" ? localCantonese() : undefined;
      if (mode && !device) prepare();
    },
    get state() {
      return !mode ? "off" : device ? "device" : buffer ? "booth" : loading ? "loading" : "unavailable";
    },
    get level() {
      return utterance ? .35 : active.size ? .54 : 1;
    },
  };
}
