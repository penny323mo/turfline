import { courseLength } from "./course.js";
import { startsFor } from "./roster.js";

export const conditionFrom = samples => samples.map(sample => sample < 0.28 ? -1 : sample > 0.72 ? 1 : 0);
export const conditionWeight = condition => ({ [-1]: 0.86, 0: 1, 1: 1.17 })[condition] ?? 1;
export const conditionLabel = condition => ({ [-1]: "回氣中", 0: "平穩", 1: "狀態佳" })[condition] ?? "未有記錄";

export function sameTripForm(history, race, runner) {
  return startsFor(history, race, runner).filter(result => result.number < race.number && courseLength(result) === courseLength(race))
    .slice(0, 3).map(result => ({
      number: result.number,
      venue: result.venue,
      ...(result.surface && { surface: result.surface }),
      rank: result.order.indexOf(runner) + 1,
      ...result.sectionals?.[runner],
    }));
}
