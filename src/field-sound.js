const clamp = n => Math.max(0,Math.min(1,n));
const perspective = {
  rider: 1, chase: 1, track: .92, duel: .81, tele: .56, pack: .44, line: .55, aerial: .23, radar: .33,
};

// Find a real neighbour to pick up on the track microphone. The current
// running order is not necessarily sorted by distance after crossing.
export function selectFoil(frame,runner) {
  let gap = 14, near;
  for (const i of frame.order) {
    if (i === runner) continue;
    const separation = Math.abs(frame.ds[i] - frame.ds[runner]);
    if (separation < gap) { gap = separation; near = i; }
  }
  return near;
}

export function crowdLift(frame) {
  const [a,b] = frame.order;
  const approach = clamp((270 - frame.remaining)/270);
  const fight = clamp(1 - Math.abs(frame.ds[a]-frame.ds[b]) / 5);
  return approach * (.38 + .62 * fight);
}

export function fieldSound(shot,frame,runner,screenSeparation) {
  const proximity = perspective[shot] ?? .75, foil = selectFoil(frame,runner);
  const gap = foil === undefined ? 14 : Math.abs(frame.ds[runner] - frame.ds[foil]);
  const side = foil === undefined ? 0 : screenSeparation?.(runner,foil);
  const rush = clamp((225 - frame.remaining)/150);
  return {
    foil,
    pan: Number.isFinite(side) ? .56 * Math.tanh(2.8 * side) : 0,
    body: (.21 + .79 * proximity) * (1 + .10 * rush),
    company: (.26 + .24 * proximity) * (1 - gap/14),
    air: proximity * (.46 + .54 * rush),
  };
}

// Twelve dry contacts, four feet with three timbres each. Cut at PCM sample
// boundaries after browser resampling so variants never contain the next hit.
export function cutStrikes(ctx,clip) {
  const frames = Math.round(ctx.sampleRate * .16);
  if (Math.abs(clip.duration - 1.92) > .005) return;
  return Array.from({length:4},(_,foot) => Array.from({length:3},(_,i) => {
    const start = (foot*3 + i)*frames;
    const buffer = ctx.createBuffer(1,frames,ctx.sampleRate);
    buffer.getChannelData(0).set(clip.getChannelData(0).subarray(start,start+frames));
    return buffer;
  }));
}

// Loading is optional and never in the start or settlement transaction.
// Until each recording is decoded the procedural stems still follow the race.
export function fieldRecordings(ctx) {
  const pending = new Set();
  const bank = { prepare };
  function prepare() {
    if (!ctx.decodeAudioData) return;
    for (const [key,file] of [["feet","turf-strikes.wav"],["cheer","finish-crowd.mp3"]]) {
      if (bank[key] || pending.has(key)) continue;
      pending.add(key);
      fetch("./audio/" + file).then(async response => {
        if (!response.ok) return;
        const audio = await ctx.decodeAudioData(await response.arrayBuffer());
        bank[key] = key === "feet" ? cutStrikes(ctx,audio) : audio;
      }).catch(() => {}).finally(() => pending.delete(key));
    }
  }
  return bank;
}

// A short filtered roar with scattered claps. A late download must neither
// silence the crossing nor cause a second reaction after the horse has won.
export function standReserve(ctx) {
  const rate = 16000, clip = ctx.createBuffer(2,rate*3.625,rate);
  let seed = 1167;
  const random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296;
  for (let channel=0;channel<2;channel++) {
    const data = clip.getChannelData(channel);
    let low=0,mid=0,hiss=0,shout=0,ring=0,clap=0;
    for (let i=0;i<data.length;i++) {
      const t = i/rate, noise = random()-.5;
      low += .074*(noise-low);
      mid += .39*(noise-mid);
      hiss += .72*(noise-hiss);
      const pitch = .172+.06*Math.min(1,t*2.6)-.024*t;
      ring += pitch*(mid-low-shout-.22*ring);
      shout += pitch*ring;
      clap = random()<.003 ? .25+.5*random() : clap*.991;
      const envelope = Math.min(1,t*8,(data.length-1-i)/(rate*1.3));
      data[i] = envelope * (.49*shout+.36*(mid-low)+clap*(hiss-mid));
    }
  }
  return clip;
}

// Six hinged gates release almost together. A short latch, a heavier stop and
// a quieter rebound give the starter's bell a physical source in the scene.
export function gateRelease(ctx) {
  const rate = 24000, clip = ctx.createBuffer(1,rate*.64,rate);
  const samples = clip.getChannelData(0);
  let seed = 12345, low = 0;
  for (const [offset,weight,pitch] of [[0,.49,340],[.024,.27,399],[.052,.37,281],
    [.14,.54,119],[.181,.38,170],[.233,.3,142],[.372,.13,245]]) {
    const start = Math.round(offset*rate);
    for (let i = start; i < samples.length; i++) {
      const t = (i-start)/rate;
      seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      low += .38 * (noise-low);
      const phase = 2*Math.PI*pitch*t;
      const ring = Math.sin(phase) + .35*Math.sin(2.71*phase) + .23*Math.sin(5.76*phase);
      samples[i] += weight * Math.min(1,1100*t) * Math.min(1,(samples.length-i)/96) *
        ((.49*noise + .78*low)*Math.exp(-t/.025) + .2*ring*Math.exp(-t/.079));
    }
  }
  return clip;
}
