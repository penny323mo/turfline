import { meetRound } from "./meet.js";

export const lightNames = { day: "日場", dusk: "黃昏", night: "夜場" };

// A broadcast choice never changes the card, the surface or the race clock.
export function lightForRace(number = 1, preference = "auto") {
  if (Object.hasOwn(lightNames, preference)) return preference;
  const round = meetRound(number);
  return round <= 2 ? "day" : round <= 4 ? "dusk" : "night";
}
