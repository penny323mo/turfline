import { matchComplete, MATCH_RACES, MATCH_START, newGame, next, start } from "./race.js";
import { bendPickRewards, latePickRewards } from "./late-pick.js";

export const validMatch = code => typeof code === "string" && /^v1-[a-f0-9]{12}$/.test(code);
export const makeMatchCode = () => "v1-" + crypto.randomUUID().replaceAll("-", "").slice(0, 12);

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
  return { ...newGame(fieldRandom(code, 1), 1, undefined, { surface: "good" }), matchCode: code, balance: MATCH_START };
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

export function shareMatchResult(game) {
  if (!matchComplete(game)) return null;
  return btoa(JSON.stringify([game.matchCode, matchResult(game).rows]))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

const possibleScores = new Set([0, ...bendPickRewards, ...latePickRewards]);
export function readMatchResult(encoded, code) {
  if (!encoded || encoded.length > 320 || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  try {
    const decoded = JSON.parse(atob(encoded.replaceAll("-", "+").replaceAll("_", "/")));
    if (!Array.isArray(decoded) || decoded.length !== 2 || decoded[0] !== code) return null;
    const rows = decoded[1];
    if (!Array.isArray(rows) || rows.length !== MATCH_RACES) return null;
    let balance = MATCH_START;
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 3 || row.some(n => !Number.isSafeInteger(n) || n < 0)) return null;
      const [stake, paid, score] = row;
      if (stake > balance || stake % 10 || (!stake && paid) || !possibleScores.has(score)) return null;
      balance += paid - stake;
      if (!Number.isSafeInteger(balance)) return null;
    }
    return summary(rows);
  } catch {
    return null;
  }
}

export const compareMatch = (player, peer) => Math.sign(player.balance - peer.balance || player.points - peer.points);
