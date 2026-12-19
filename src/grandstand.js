// Use the live gap at the front, then let the stands settle after the first nose crosses.
export function crowdLevel(frame, winnerTime) {
  const approach = Math.max(0, 1 - frame.remaining / 240);
  // The field runs past the start enclosure, down the back straight and
  // alongside the main stand. Keep a distant bed between the two roars.
  const ambience = 0.095 + 0.12 * Math.max(0, 1 - frame.t / 7);
  const [first, second] = frame.order;
  const gap = Math.abs(frame.ds[first] - frame.ds[second]);
  const contest = Math.max(0, 1 - gap / 8);
  const release = 1 - Math.min(1, Math.max(0, (frame.t - winnerTime) / 6));
  return (ambience + approach * (0.16 + 0.34 * contest)) * release;
}

// Crowd recordings and rain share a clock, fade envelope and pause behaviour.
function ambience(ctx, load) {
  let voice;
  function stop() {
    if (!voice) return;
    const now = ctx.currentTime;
    voice.gain.gain.cancelAndHoldAtTime?.(now);
    voice.gain.gain.setTargetAtTime(0, now, 0.009);
    voice.source.stop(now + 0.05);
    voice = null;
  }
  return {
    mix(level, raceTime) {
      const buffer = level > 0 && load();
      if (!buffer) { stop(); return; }
      const now = ctx.currentTime;
      if (voice && voice.source.buffer !== buffer) stop();
      if (!voice) {
        const source = ctx.createBufferSource(), gain = ctx.createGain();
        source.buffer = buffer;
        source.loop = true;
        gain.gain.value = 0;
        source.connect(gain).connect(ctx.destination);
        source.onended = () => { source.disconnect(); gain.disconnect(); };
        source.start(now, raceTime % buffer.duration);
        voice = { source, gain };
      }
      voice.gain.gain.setTargetAtTime(level, now, 0.12);
    },
    stop,
  };
}

export function grandstand(ctx, reserve) {
  let buffer, loading;
  return {
    ...ambience(ctx, () => buffer || reserve?.()),
    prepare() {
      if (buffer || loading) return;
      loading = fetch("./audio/grandstand.mp3").then(async response => {
        if (!response.ok) throw Error("Crowd recording unavailable");
        buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      }).catch(() => {}).finally(() => { loading = null; });
    },
  };
}

// A band of air across the course microphone, with no repeated rhythm. The
// cut-off and perspective are separate from the wet-day rain channel.
export function trackAir(ctx) {
  let sample;
  return ambience(ctx, () => {
    if (sample) return sample;
    const rate = 24000;
    sample = ctx.createBuffer(2, rate * 3, rate);
    for (let side = 0; side < 2; side++) {
      const data = sample.getChannelData(side);
      let seed = 5191 + side, low = 0, mid = 0, hiss = 0;
      for (let i = 0; i < data.length; i++) {
        seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
        const noise = seed / 2147483648 - 1;
        low += .044 * (noise - low);
        mid += .21 * (noise - mid);
        hiss += .56 * (noise - hiss);
        data[i] = (mid - low + .18 * (hiss - mid)) * Math.min(1,i/160,(data.length-i)/160);
      }
    }
    return sample;
  });
}

export function rainfall(ctx) {
  let sample;
  return ambience(ctx, () => {
    if (sample) return sample;
    // Diffuse hiss under short, randomly spaced splashes. Generate once on
    // the first wet race and keep it on the effects channel.
    const rate = ctx.sampleRate;
    sample = ctx.createBuffer(1, rate * 4, rate);
    const data = sample.getChannelData(0);
    let seed = 607, low = 0, high = 0, splash = 0;
    const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const smooth = hz => 1 - Math.exp(-2 * Math.PI * hz / rate);
    const bass = smooth(380), treble = smooth(5400), decay = Math.exp(-1 / (.011 * rate));
    for (let i = 0; i < data.length; i++) {
      const noise = 2 * rand() - 1;
      low += bass * (noise - low);
      high += treble * (noise - high);
      splash = rand() < 36 / rate ? rand() : splash * decay;
      data[i] = (high - low) * (.34 + splash * .58);
    }
    return sample;
  });
}
