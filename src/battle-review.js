import { distance, leaderTimeAt, LENGTH } from "./race.js";

// This is a comparison of noses, not rank changes. A third horse passing the
// pair must not create a highlight. Never compare the run-out past the post.
export function reviewBattle(race, runner, rival) {
  if (!race.settlement || !Number.isInteger(runner) || !Number.isInteger(rival) || runner === rival) return;
  const a = race.plan[runner], b = race.plan[rival];
  if (!a || !b) return;
  const from = leaderTimeAt([a, b], LENGTH - 320);
  const to = Math.min(a.finish, b.finish);
  const gapAt = t => distance(a, t) - distance(b, t);
  const step = (to - from) / 600;
  let closest = from, smallest = Infinity, previous, pass;
  const trace = [];
  for (let i = 0; i <= 600; i++) {
    const t = i === 600 ? to : from + i * step;
    const gap = gapAt(t);
    if (i % 5 === 0) trace.push(gap);
    if (Math.abs(gap) < smallest) {
      smallest = Math.abs(gap);
      closest = t;
    }
    if (gap === 0) continue;
    if (previous && gap * previous.gap < 0) {
      let lo = previous.t, hi = t;
      for (let j = 0; j < 24; j++) {
        const mid = (lo + hi) / 2;
        if (gapAt(mid) * gap > 0) hi = mid;
        else lo = mid;
      }
      pass = (lo + hi) / 2;
    }
    previous = { t, gap };
  }
  // For a wire-to-wire lead the closest approach can be between samples,
  // or exactly at one end of the straight.
  if (pass === undefined && smallest > 0) {
    let lo = Math.max(from, closest - step), hi = Math.min(to, closest + step);
    for (let i = 0; i < 24; i++) {
      const third = (hi - lo) / 3;
      if (Math.abs(gapAt(lo + third)) < Math.abs(gapAt(hi - third))) hi -= third;
      else lo += third;
    }
    const t = (lo + hi) / 2;
    if (Math.abs(gapAt(t)) < smallest) closest = t;
  }
  const event = pass ?? closest;
  return {
    runner, rival, from, to, event, trace, gapAt,
    pass: pass !== undefined,
    left: Math.max(0, LENGTH - Math.max(distance(a, event), distance(b, event))),
    first: a.finish <= b.finish ? runner : rival,
    seconds: Math.abs(a.finish - b.finish),
  };
}
