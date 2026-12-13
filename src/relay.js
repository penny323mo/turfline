import { elapsed, fixedWallet, playbackSpeed, relaySplits } from "./race.js";
import { meetNumber, meetRound, racesPerMeet } from "./meet.js";
import { fieldOf } from "./roster.js";
import { profileFor } from "./runner-profile.js";

export const relayNames = ["首棒", "中棒", "尾棒"];
export const relaySkills = ["gate", "stamina", "kick"];
export const relayPoints = results => results.reduce((sum, result) => sum + (result?.points ?? 0), 0);
export const relayMedal = points => points >= 24 ? "金牌" : points >= 18 ? "銀牌" : points >= 12 ? "銅牌" : "完成";

export function relayDay(history, day) {
  const rounds = Array(racesPerMeet).fill(null);
  for (const race of history) {
    if (race.relay?.results && meetNumber(race.number) === day)
      rounds[meetRound(race.number) - 1] = relayPoints(race.relay.results);
  }
  return { rounds, points: rounds.reduce((sum, value) => sum + (value ?? 0), 0), best: Math.max(...rounds) };
}

function requireRelay(game) {
  if (game.dailyChallenge || fixedWallet(game)) throw Error("接力只喺正賽同賽季開放。");
}

export function enterRelay(game, enabled) {
  requireRelay(game);
  const race = game.race;
  if (race.phase !== "open") throw Error("開跑前先可以參加或退出接力。");
  if (!enabled) {
    delete race.relay;
    return;
  }
  if (race.relay) return;
  // Suggest a complete team using public ratings alone. Missed handovers keep the reserve.
  const remaining = fieldOf(race).map((_, i) => i);
  const runners = relaySkills.map(skill => {
    remaining.sort((a, b) => profileFor(race, b)[skill] - profileFor(race, a)[skill] || a - b);
    return remaining.shift();
  });
  race.relay = { runners };
}

export function activeLeg(race, t) {
  if (race.phase === "open") return -1;
  const legs = relaySplits(race);
  return t < legs[0].lock ? 0 : t < legs[1].lock ? 1 : 2;
}

// If straight assist is armed, only the portion before it runs at 2×.
export function handoverSeconds(race, t, deadline) {
  const start = Math.max(0, t);
  const fastEnd = Math.min(deadline, race.assistAt ?? deadline);
  return Math.max(0, fastEnd - start) / playbackSpeed(race, start) + Math.max(0, deadline - Math.max(start, fastEnd));
}

export function chooseRelayRunner(game, slot, runner, now = Date.now()) {
  requireRelay(game);
  const r = game.race, team = r.relay?.runners;
  if (!team || !Number.isInteger(slot) || slot < 0 || slot >= team.length ||
      !Number.isInteger(runner) || runner < 0 || runner >= r.probabilities.length)
    throw Error("請揀有效嘅棒次同馬匹。");
  const active = activeLeg(r, elapsed(r, now));
  if (r.phase !== "open" && (r.phase !== "running" || slot !== active + 1))
    throw Error("交棒時間已過，請睇下一棒。");
  const from = team.indexOf(runner);
  if (from !== -1 && from <= active) throw Error("已經上陣嘅馬唔可以再用。");
  if (from !== -1) team[from] = team[slot];
  team[slot] = runner;
}
