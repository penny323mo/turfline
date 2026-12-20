import { openOutput } from "./audio-output.js";

// One quiet focus cue, a mechanical double click and a short result chord.
// Start audio only on a user gesture. The main game's mix remains untouched.
export function shutterEffects() {
  let context, click, opening, revision = 0;
  function enabled() {
    try {
      const mix = JSON.parse(localStorage.getItem("turfline-sound"));
      return !mix?.muted && mix?.effects !== false;
    } catch { return true; }
  }
  function tone(hz, delay, level, duration) {
    const source = context.createOscillator(), gain = context.createGain();
    const at = context.currentTime + delay;
    source.frequency.value = hz;
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(level,at+.008);
    gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
    source.connect(gain).connect(context.destination);
    source.start(at);
    source.stop(at+duration);
  }
  return {
    cancel() { revision++; },
    async focus() {
      const request = ++revision;
      if (!enabled() || !window.AudioContext) return;
      try {
        if (!context) {
          opening ??= openOutput().finally(()=>{ opening = null; });
          context = await opening;
        } else if (context.state !== "running") await context.resume();
        if (request !== revision || !enabled()) return;
        tone(660,0,.042,.1);
        tone(990,.08,.032,.11);
        if (!click) {
          click = context.createBuffer(1,Math.ceil(context.sampleRate*.034),context.sampleRate);
          const samples = click.getChannelData(0);
          for (let i=0;i<samples.length;i++) samples[i] = (2*Math.random()-1)*Math.exp(-7*i/samples.length)*.28;
        }
      } catch { /* The visual shutter also works without audio. */ }
    },
    capture(score, final) {
      revision++;
      if (!context || context.state !== "running" || !enabled() || !click) return;
      for (const [delay,rate] of [[0,.95],[.074,.6]]) {
        const source = context.createBufferSource();
        source.buffer = click;
        source.playbackRate.value = rate;
        source.connect(context.destination);
        source.start(context.currentTime+delay);
      }
      const notes = score>=800 ? [659,988] : score>=500 ? [523,659] : [330];
      if (final) notes.push(784);
      notes.forEach((hz,i)=>tone(hz,.16+i*.085,.045,.24));
    },
  };
}
