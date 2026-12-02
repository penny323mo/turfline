import { courseLength, LENGTH } from "./course.js";
import { meetRound } from "./meet.js";

const programme = [LENGTH, 1000, 1400, 1000, LENGTH, 1400];
const aptitude = {
  1000: [1.38, 1.04, 0.83, 1.34, 0.78, 1.05],
  [LENGTH]: [1, 1, 1, 1, 1, 1],
  1400: [0.81, 1.08, 1.38, 0.85, 1.44, 1.03],
};

export const metresForRace = number => programme[meetRound(number) - 1];
export const distanceWeights = race => aptitude[courseLength(race)];
export const distanceLabel = metres => metres.toLocaleString("zh-HK") + " 米";
export const suitedRunners = race => distanceWeights(race).flatMap((weight, i) => weight > 1.1 ? [i] : []);
