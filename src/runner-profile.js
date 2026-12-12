import { courseLength, courseOval, LENGTH } from "./course.js";
import { racingDistance } from "./racing-line.js";
import { surfaceOf } from "./turf-surface.js";
import { innerLine } from "./traffic.js";
import { roster, runnerId, startsFor } from "./roster.js";

// In gate order. The same four ratings drive both the form book and the race.
export const profiles = [
  { gate: 96, burst: 91, stamina: 68, kick: 72, jockey: "陳俊朗", age: 4 },
  { gate: 84, burst: 83, stamina: 84, kick: 81, jockey: "葉家豪", age: 5 },
  { gate: 69, burst: 80, stamina: 95, kick: 92, jockey: "林曉彤", age: 5 },
  { gate: 91, burst: 97, stamina: 66, kick: 70, jockey: "方志遠", age: 3 },
  { gate: 62, burst: 74, stamina: 94, kick: 98, jockey: "何嘉恩", age: 4 },
  { gate: 82, burst: 78, stamina: 88, kick: 85, jockey: "鄭浩然", age: 6 },
];

export const profileFor = (race, runner) => roster[runnerId(race, runner)].profile ?? profiles[runner];

export function tripRating(profile, metres, pace) {
  const speed = 0.45 * profile.gate + 0.55 * profile.burst;
  const staying = 0.55 * profile.stamina + 0.45 * profile.kick;
  const balance = 0.5 + (metres - LENGTH) / 800 + (pace === "fast" ? 0.12 : pace === "slow" ? -0.12 : 0);
  return Math.round(speed * (1 - balance) + staying * balance);
}

// Each completed start nudges the next card by at most two percentage points
// of relative weight. No future results, ticket choices or camera selections.
export function recentBoost(history, runner) {
  return history.slice(0, 5).reduce((sum, result) => {
    const rank = result.order.indexOf(runner);
    return sum + (rank < 0 ? 0 : [2, 1, 0, 0, -1, -2][rank]);
  }, 0);
}

export function applyRunningStyle(plan, race, rng) {
  plan.forEach((h, i) => {
    const p = profileFor(race, i);
    const ground = surfaceOf(h);
    const slow = rng() < (105 - p.gate) / 260;
    // Increase the time to reach cruising speed after an awkward break.
    // Starting, crossing and run-out velocities stay continuous.
    h.ramp = ground.ramp * (1 + (82 - p.gate) * 0.008 + (slow ? 0.38 : 0));
    h.normalisation = 1 - h.ramp * (1 - Math.exp(-1 / h.ramp));
    h.slowBreak = slow;
    const push = rng() - 0.5;
    h.early += (p.burst - 82) * 0.00032 + push * 0.013;
    h.surge += (p.kick - 82) * 0.00024;
    // A positive offset spends the finishing effort early. A negative offset
    // leaves ground to make up after the 200 m board.
    const load = 1 + (courseLength(race) - LENGTH) / 600 + (race.pace === "fast" ? 0.3 : 0);
    h.stretch += (82 - p.kick) * 0.13 + (82 - p.stamina) * 0.075 * load + push * 4;
  });
}

// Compare the projected route with the shortest line on this turn. Spend
// stamina to recover the extra ground, then route the adjusted field again.
export function chargeBend(plan, lines, race) {
  const oval = courseOval(plan[0]);
  plan.forEach((horse, runner) => {
    const trial = { ...horse, line: lines[runner] };
    const metres = racingDistance(trial, runner, oval.near) - racingDistance(trial, runner, oval.bendEntry);
    const wide = Math.max(0, metres - Math.PI * (oval.radius + innerLine));
    horse.bendCost = Math.min(4, wide * (125 - profileFor(race, runner).stamina) / 380);
  });
}

export function careerFor(game, runner) {
  if (game.careers) return game.careers[runner];
  const totals = { starts: 0, wins: 0, seconds: 0 };
  for (const result of startsFor(game.history, game.race, runner)) addFinish(totals, result.order.indexOf(runner));
  return totals;
}

function addFinish(totals, index) {
  if (index < 0) return;
  totals.starts++;
  if (index === 0) totals.wins++;
  if (index === 1) totals.seconds++;
}

// Called once during settlement, before the latest result enters history.
export function recordCareers(game, order) {
  game.careers ??= profiles.map((_, i) => careerFor(game, i));
  order.forEach((runner, rank) => addFinish(game.careers[runner], rank));
}
