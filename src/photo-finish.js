import { newGame, start, distance, snapshotAt, stopDistance } from "./race.js";
import { courseOval, courseStart } from "./course.js";

export function photoFrame(race, cursor) {
  const frame = snapshotAt(race, cursor);
  frame.plan = race.plan;
  frame.start = courseStart(race);
  frame.oval = courseOval(race);
  frame.speeds = race.plan.map((runner, i) => (frame.ds[i] - distance(runner, cursor - 0.05)) / 0.05);
  frame.stops = race.plan.map(stopDistance);
  return frame;
}

export const PHOTO_FPS = 60;
export const PHOTO_CLOSE = 0.1;

export function photoFinish(seed) {
  let state = seed >>> 0;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) + 0.5) / 4294967296;
  let closest;
  for (let attempt = 0; attempt < 40; attempt++) {
    const game = newGame(random, 1 + Math.floor(random() * 6));
    start(game, 0, random);
    const { race } = game;
    const [winner, second] = race.plan.map((_, i) => i).sort((a, b) => race.plan[a].finish - race.plan[b].finish);
    const crossing = race.plan[winner].finish;
    const gap = race.plan[second].finish - crossing;
    if (!closest || gap < closest.gap) {
      const firstFrame = Math.floor((crossing - 0.18) * PHOTO_FPS);
      const lastFrame = Math.ceil((race.plan[second].finish + 0.18) * PHOTO_FPS);
      closest = { race, winner, crossing, gap, pair: [winner, second].sort((a, b) => a - b), firstFrame, lastFrame };
    }
    if (gap <= PHOTO_CLOSE) break;
  }
  return closest;
}
