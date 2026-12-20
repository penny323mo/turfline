import { LENGTH } from "./course.js";
import { photoFinish } from "./photo-finish.js";
import { distance } from "./race.js";

function assignment(race, target, other, rate, lead) {
  return { race, target, other, rate, lead, crossing:race.plan[target].finish };
}

// Use independent starts so the same delay after the opening cue cannot win all three.
export function shutterSeries(seed) {
  let word = seed >>> 0;
  const next = () => word = (Math.imul(word,1664525) + 1013904223) >>> 0;
  return [.10,.16,.22].map((rate,i) => {
    const { race, pair } = photoFinish(i ? next() : word);
    const slot = next() >>> 31;
    return assignment(race,pair[slot],pair[1-slot],rate,.14+.06*next()/4294967296);
  });
}

export function shutterScore(cm) {
  return Math.round(1000 * Math.exp(-Math.abs(cm)/65));
}

// The renderer advances this clock only when drawing. An input reads the last
// sample without extrapolating past the horse visible on a slower device.
export function createShutter(shot) {
  const start = shot.crossing-shot.lead;
  let cursor = start, running = false, first, result = null;
  return {
    get cursor() { return cursor; },
    get running() { return running; },
    get result() { return result; },
    start() {
      if (running || result) return false;
      running = first = true;
      return true;
    },
    cancel() {
      if (!running) return false;
      running = false;
      cursor = start;
      return true;
    },
    draw(dt) {
      if (!running) return;
      if (!first) cursor += Math.min(.05,Math.max(0,dt)) * shot.rate;
      first = false;
      if (cursor >= shot.crossing+.105) {
        running = false;
        result = { time:cursor, missed:true, score:0 };
      }
    },
    take() {
      if (!running) return null;
      running = false;
      const cm = Math.round(100*(distance(shot.race.plan[shot.target],cursor)-LENGTH)) || 0;
      result = { time:cursor, cm, score:shutterScore(cm), missed:false };
      return result;
    },
  };
}

// Keep the race reference in the fragment. No ticket, balance or plan is
// transferred. Re-check the stored race in case another tab has moved on.
export function shutterLink(race, target, other) {
  const valid = i => Number.isInteger(i) && i >= 0 && i < 6;
  if (race?.phase !== "settled" || !race.settlement || !Array.isArray(race.plan) || race.plan.length !== 6 ||
      !race.plan.every(h=>Number.isFinite(h?.finish)) || target === other || !valid(target) || !valid(other)) return null;
  const signature = race.plan.map(h=>h.finish.toString(36)).join("-");
  return "./photo.html?mode=shutter#race/" + [race.number,target,other,signature].join("/");
}

export function matchShutterRace(race, hash) {
  if (typeof hash !== "string" || !hash.startsWith("#race/")) return null;
  const [, ,target,other] = hash.split("/").map(Number);
  if (shutterLink(race,target,other) !== "./photo.html?mode=shutter"+hash) return null;
  return assignment(race,target,other,.13,.18);
}
