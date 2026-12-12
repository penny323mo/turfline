import { GATES, lockBendPick, lockLatePick, matchComplete, MATCH_RACES, MATCH_START, newGame,
  next, settle, start, wager } from "./race.js";

export const validMatch = code => typeof code === "string" && /^v[123]-[a-f0-9]{12}$/.test(code);
export const makeMatchCode = () => "v3-" + crypto.randomUUID().replaceAll("-", "").slice(0, 12);

// Matching URLs recreate the same declared field and sealed result independently.
function matchRandom(code, round, salt) {
  let seed = (parseInt(code.slice(3, 11), 16) ^ Math.imul(parseInt(code.slice(11), 16), 615895) ^
    Math.imul(round, 0x7f4a7c15) ^ salt) >>> 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed + 0.5) / 4294967296;
  };
}

const fieldRandom = (code, round) => matchRandom(code, round, 0xd6c74291);
export function newMatch(code) {
  if (!validMatch(code)) throw Error("對戰連結無效。");
  return { ...newGame(fieldRandom(code, 1), 1, undefined, { surface: "good", legacy: !code.startsWith("v3-") }),
    matchCode: code, balance: MATCH_START };
}
export function startMatch(game, now = Date.now()) {
  start(game, now, matchRandom(game.matchCode, game.race.number, 0x9bced35a));
}
export function nextMatch(game) {
  next(game, fieldRandom(game.matchCode, game.race.number + 1));
}

function summary(rows) {
  return { rows,
    balance: rows.reduce((balance, [stake, paid]) => balance - stake + paid, MATCH_START),
    points: rows.reduce((points, [, , score]) => points + score, 0) };
}

export function matchResult(game) {
  return summary(game.history.slice().reverse().map(race => [race.stake, race.paid, race.latePick?.paid ?? 0]));
}

// The wire format records decisions only. The recipient derives every price,
// placing, reward and balance locally using the original invitation's rules.
const receiptMarkets = ["win", "place", "pair", "exacta"];
export function shareMatchResult(game) {
  if (!matchComplete(game)) return null;
  const rounds = game.history.slice().reverse().map(({tickets, latePick}) => [
    tickets.map(t => [receiptMarkets.indexOf(t.market), t.stake, ...t.picks]),
    latePick ? [latePick.kind === "bend" ? 1 : 0, latePick.runner, latePick.reward, latePick.raceTime] : null,
  ]);
  return btoa(JSON.stringify([2, game.matchCode, rounds]))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function readMatchResult(encoded, code) {
  if (typeof encoded !== "string" || encoded.length > 12000 || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  try {
    const decoded = JSON.parse(atob(encoded.replaceAll("-", "+").replaceAll("_", "/")));
    if (!Array.isArray(decoded) || decoded.length !== 3 || decoded[0] !== 2 || decoded[1] !== code) return null;
    const rounds = decoded[2];
    if (!Array.isArray(rounds) || rounds.length !== MATCH_RACES) return null;
    const game = newMatch(code);
    for (const round of rounds) {
      if (!Array.isArray(round) || round.length !== 2) return null;
      const [tickets, pick] = round;
      if (!Array.isArray(tickets) || tickets.length > 100) return null;
      for (const [id, line] of tickets.entries()) {
        if (!Array.isArray(line) || !Number.isInteger(line[0])) return null;
        const [market, stake, ...picks] = line;
        wager(game, { id, market: receiptMarkets[market], stake, picks });
      }
      startMatch(game, -GATES * 1000);
      if (pick !== null) {
        if (!Array.isArray(pick) || pick.length !== 4 || ![0, 1].includes(pick[0]) ||
            !Number.isFinite(pick[3]) || pick[3] < 0 || pick[3] > 120) return null;
        const [bend, runner, reward, time] = pick;
        (bend ? lockBendPick : lockLatePick)(game, runner, reward, time * 1000);
      }
      if (!settle(game, 120000)) return null;
      if (!matchComplete(game)) nextMatch(game);
    }
    return matchResult(game);
  } catch {
    return null;
  }
}

export const compareMatch = (player, peer) => Math.sign(player.balance - peer.balance || player.points - peer.points);
