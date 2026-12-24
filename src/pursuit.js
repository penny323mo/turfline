import { newGame, start, snapshotAt, distance, leaderTimeAt, LENGTH } from "./race.js";

export const sectors = [300, 150, 0];
export const resultsHold = 1.35;
export const changeLimit = 25;

// Compare adjacent runners on the evidence available when the leg opens.
// A challenger gaining ground is more interesting than a widening gap.
// Never consult the result to decide which two numbers to offer.
export function racingPair(frame, previous) {
  const { ds, order, speeds } = frame;
  let best, cost = Infinity;
  for (let i = 1; i < order.length; i++) {
    const front = order[i-1], back = order[i];
    const behind = ds[order[0]] - ds[front];
    const gap = ds[front] - ds[back];
    const closing = speeds[back] - speeds[front];
    const repeated = previous?.includes(front) && previous.includes(back);
    const value = gap * .65 + Math.abs(gap - 5*closing) * .35 +
      behind * .11 + Math.max(0, behind-18)*.5 + (repeated ? 2.5 : 0);
    if (value < cost) {
      best = [front, back];
      cost = value;
    }
  }
  return best;
}

export function pursuit(seed) {
  let value = seed >>> 0;
  const rng = () => ((value = Math.imul(value,1664525) + 1013904223 >>> 0) + .5) / 4294967296;
  // Select an exhibition card with three contests within sight. Compare
  // opening gaps and reading time only, never who won or how close it ended.
  let best, cost = Infinity;
  for (let attempt = 0; attempt < 6; attempt++) {
    const card = trial(rng);
    const gap = Math.max(...card.legs.map(l => l.gap));
    const window = Math.min(...card.legs.map(l => l.close - l.open));
    const score = gap + (window < 3.5 ? 100 : 0);
    if (score < cost) {
      cost = score;
      best = card;
    }
    if (cost <= 4) break;
  }
  return best;
}

function trial(rng) {
  const game = newGame(rng, 1 + Math.floor(rng()*6), 1200, { surface:"good" });
  start(game, 0, rng);
  const { race } = game;
  let open = leaderTimeAt(race.plan, LENGTH-450), previous;
  const legs = sectors.map(left => {
    const frame = snapshotAt(race, open);
    frame.speeds = race.plan.map((runner, i) => frame.ds[i] - distance(runner, open-1));
    const [front, back] = racingPair(frame, previous);
    const pair = [front, back].sort((a,b) => a-b);
    const line = LENGTH-left;
    const times = pair.map(i => leaderTimeAt([race.plan[i]],line));
    const end = Math.min(...times);
    // A previous duel at the back can finish late. Keep a readable window
    // even when the next pair is already well into its 150 m section.
    const close = Math.min(end - .75, Math.max(open + 3.8,
      leaderTimeAt(pair.map(i => race.plan[i]),line-55)));
    const winner = pair[times[0] <= times[1] ? 0 : 1];
    const gap = frame.ds[front] - frame.ds[back];
    const leg = { left, open, close, end, pair, back, gap, winner, margin: Math.abs(times[0]-times[1]) };
    open = end + resultsHold;
    previous = pair;
    return leg;
  });
  return { race, legs, t: legs[0].open, index: 0, done: false };
}

export function lockPick(session, horse) {
  const { index, t, legs, done } = session;
  const leg = legs[index];
  if (done || leg.pick != null || t < leg.open || t >= leg.close || !leg.pair.includes(horse)) return false;
  leg.pick = horse;
  leg.initial = horse;
  leg.pickedAt = t;
  leg.value = 100 + Math.round(50*(leg.close-t)/(leg.close-leg.open));
  return true;
}

export function canChange(session, leg) {
  if (session.done || session.legs[session.index] !== leg || leg.pick == null ||
      session.legs.some(l => l.changedAt != null)) return false;
  const line = LENGTH - leg.left - changeLimit;
  return leg.pair.every(i => distance(session.race.plan[i], session.t) < line);
}

export function changePick(session, leg) {
  if (!canChange(session, leg)) return false;
  leg.changedAt = session.t;
  leg.pick = leg.pair.find(i => i !== leg.pick);
  leg.value = 100;
  return true;
}

// Positive means the first bib is ahead. Compare with the previous second
// only, even on the first frame of a new leg.
export function lead(plan, [a,b], t) {
  return distance(plan[a], t) - distance(plan[b], t);
}

export function momentum(plan, pair, t) {
  const gap = lead(plan,pair,t);
  const gain = gap - lead(plan,pair,t-1);
  const runner = pair[gain >= 0 ? 0 : 1];
  return { runner, gain:Math.abs(gain), closing:gap * gain < 0 };
}

// The chart is sampled only after the full race. Keep the original clock
// for both playback and seeks. A brush with level isn't a pass.
export function breakdown(session, leg) {
  if (!session.done || !session.legs.includes(leg)) return null;
  const { open, end, pair } = leg;
  const at = t => lead(session.race.plan,pair,t);
  const samples = [], steps = Math.ceil((end-open)*60);
  let previous, pass;
  for (let i=0; i<=steps; ++i) {
    const t = open + (end-open)*i/steps;
    const gap = at(t);
    samples.push(gap);
    if (!gap) continue;
    if (previous && previous.gap*gap < 0) {
      let lo = previous.t, hi = t;
      for (let j=0; j<20; j++) {
        const mid = (lo+hi)/2;
        if (at(mid)*gap > 0) hi = mid;
        else lo = mid;
      }
      pass = hi;
    }
    previous = {t,gap};
  }
  return { samples, pass };
}

// Advance in race seconds. Handle a stalled frame crossing multiple boundaries
// without crediting an expired tap or settling the same leg twice.
export function advance(session, dt) {
  if (session.done || !(dt > 0)) return;
  session.t = Math.min(session.legs.at(-1).end + resultsHold, session.t + dt);
  while (!session.done) {
    const leg = session.legs[session.index];
    if (session.t < leg.end) break;
    leg.points = leg.pick === leg.winner ? leg.value : 0;
    if (session.t < leg.end + resultsHold) break;
    if (session.index === session.legs.length - 1) session.done = true;
    else session.index++;
  }
}
