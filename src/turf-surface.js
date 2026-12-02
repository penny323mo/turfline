import { courseOval, LENGTH } from "./course.js";

function surface(id, name, ramp, timeFactor, bendLoss, weight) {
  const lineFactor = 1 - Math.exp(-1 / ramp);
  return { id, name, ramp, timeFactor, bendLoss, weight, lineFactor, normalisation: 1 - ramp * lineFactor };
}

const good = surface("good", "好地", 0.023, 1, 0, [1, 1, 1, 1, 1, 1]);
const wet = surface("wet", "濕地", 0.035, 1.036, 11, [0.86, 1.16, 0.99, 1.12, 1.14, 0.88]);
export const surfaceOf = entry => entry?.surface === "wet" ? wet : good;
export const chooseSurface = samples => (samples[0] + samples[2] + samples[4]) % 1 < 0.30 ? "wet" : "good";

function ease(t) {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

// Ease up in the wet turn, then gradually recover speed down the home straight.
export function turfProgress(runner, position, ground) {
  if (!ground.bendLoss) return position;
  const oval = courseOval(runner);
  const bank = ease((position - oval.bendEntry) / (oval.near - oval.bendEntry));
  const recovery = ease((position - oval.near) / (LENGTH - oval.near));
  return position - ground.bendLoss * bank * (1 - recovery);
}
