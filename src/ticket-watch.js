import { wager } from "./race.js";

// Only selections with the same stake and the same payout conditions repeat.
// Keep the player's original bib order on the slip and on camera.
export function duplicateIds(race, {market,picks,stake}) {
  const unordered = market === "pair" || market === "trio";
  return race.tickets.filter(t => t.market === market && t.stake === stake &&
    picks.length === t.picks.length &&
    picks.every((runner,i) => unordered ? t.picks.includes(runner) : runner === t.picks[i]))
    .map(t => t.id);
}

// Called inside the existing IndexedDB read/write transaction. Never use a
// stale confirmation, even if a cancellation was replaced by an equal stake.
export function postReviewed(game,ticket,reviewed) {
  const ids = duplicateIds(game.race,ticket);
  if (ids.length !== reviewed.length || ids.some((id,i)=>id !== reviewed[i]))
    throw Error("注單已更新，請核對後再買。");
  wager(game,ticket);
}

// Derive the contest to watch entirely from the current order, not finish times.
// For ordered misses the first wrong slot matters. For an unordered ticket
// compare the last selection with the first outsider inside the cut.
export function ticketGoal({market,picks},order) {
  const ordered = market === "exacta" || market === "trifecta";
  const cutoff = market === "place" ? 2 : picks.length;
  const wrong = ordered ? picks.findIndex((n,i) => n !== order[i]) : -1;
  const last = picks.reduce((a,b)=>order.indexOf(a)>order.indexOf(b) ? a : b);
  const runner = wrong >= 0 ? picks[wrong] : last;
  const rank = order.indexOf(runner) + 1;
  const won = wrong < 0 && rank <= cutoff;
  const rival = won ? order[cutoff] : wrong >= 0 ? order[wrong]
    : picks.length === 1 ? order[cutoff-1] : order.find(n => !picks.includes(n));
  return {won,runner,rival,rank,cutoff,slot:wrong+1,allPlaced:order.indexOf(last)<cutoff};
}
