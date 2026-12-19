import { meetNumber, meetRound, pointsByRank, racesPerMeet } from "./meet.js";
import { courseLength } from "./course.js";
import { metresForRace } from "./race-distance.js";
import { paceForRace } from "./race-pace.js";
import { profileFor, tripRating } from "./runner-profile.js";

const styles = ["trip", "form", "odds"];
export const analystStyle = day => styles[(day - 1) % styles.length];
export const regularMeeting = game => !(game.dailyChallenge || game.matchCode || game.season || game.budgetAttempt);
export const fit = (race, runner) => race.ratings?.[runner]?.trip ??
  tripRating(profileFor(race, runner), courseLength(race), race.pace);

function score(race, runner, style) {
  if (style === "form") return (race.condition?.[runner] ?? 0) * 10 + (race.ratings?.[runner]?.form ?? 0);
  if (style === "odds") return race.probabilities[runner];
  return fit(race, runner);
}

// The same public card is evaluated before the player chooses and inside
// the start transaction. No wallet, selections, race plan or RNG access.
export function analystPick(game) {
  if (!regularMeeting(game)) return;
  const { race } = game, day = meetNumber(race.number), style = analystStyle(day);
  if (race.phase !== "open") return race.versus && { runner: race.versus.opponent, style };
  const spent = new Set(game.history.filter(r => r.versus && meetNumber(r.number) === day)
    .map(r => r.versus.opponent));
  const runners = race.probabilities.map((_, i) => i).filter(i => !spent.has(i));
  const runner = runners.sort((i, j) => score(race, j, style) - score(race, i, style) ||
    race.probabilities[j] - race.probabilities[i] || i-j)[0];
  if (runner != null) return { runner, style };
}

export function lockAnalyst(game) {
  const player = game.meetPicks?.[game.race.number];
  if (!Number.isInteger(player)) return;
  const pick = analystPick(game);
  if (pick) game.race.versus = { player, opponent: pick.runner };
}

export function analystStandings(game, day = meetNumber(game.race.number)) {
  const rounds = Array(racesPerMeet).fill(null);
  let player = 0, opponent = 0, played = 0;
  for (const r of game.history) {
    if (!r.versus || meetNumber(r.number) !== day) continue;
    const index = meetRound(r.number) - 1;
    const mine = r.order.indexOf(r.versus.player), theirs = r.order.indexOf(r.versus.opponent);
    if (mine < 0 || theirs < 0 || rounds[index]) continue;
    rounds[index] = { ...r.versus, mine: mine + 1, theirs: theirs + 1,
      myPoints: pointsByRank[mine], theirPoints: pointsByRank[theirs] };
    player += pointsByRank[mine];
    opponent += pointsByRank[theirs];
    played++;
  }
  const complete = game.history.some(r => r.number === day * racesPerMeet);
  return { rounds, player, opponent, played, complete };
}

// This is a comparison against the published programme only. Do not deal
// a future card, assume future weather or displace an existing reservation.
export function tripAdvice(game, runner) {
  const day = meetNumber(game.race.number);
  let best = fit(game.race, runner), suggestion;
  const profile = profileFor(game.race, runner);
  for (let number = game.race.number + 1; number <= day * racesPerMeet; number++) {
    if (game.meetPicks?.[number] != null) continue;
    const metres = metresForRace(number), pace = paceForRace(meetRound(number),day);
    const rating = tripRating(profile,metres,pace);
    if (rating > best) {
      suggestion = { number, metres, rating };
      best = rating;
    }
  }
  return suggestion;
}
