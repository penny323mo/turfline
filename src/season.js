import { meetNumber, pointsByRank, racesPerMeet } from "./meet.js";
import { roster } from "./roster.js";

export const seasonDays = 12;
export const seasonRaces = seasonDays * racesPerMeet;
export const seasonComplete = game => !!game.season && game.race.number === seasonRaces && game.race.phase === "settled";
export const levels = [
  { at: 0, name: "新手馬迷" }, { at: 90, name: "資深馬迷" },
  { at: 210, name: "賽馬分析師" }, { at: 360, name: "傳奇馬評人" },
];
const missions = [
  { label: "跑入前二", target: 3, test: rank => rank <= 2 },
  { label: "勝出", target: 2, test: rank => rank === 1 },
  { label: "跑入前三", target: 4, test: rank => rank <= 3 },
];
export const bonusPoints = 12;

// A pick applies only to races that have not started. Once the horse has run
// it stays locked for the day. The double can move until that race starts.
export function chooseSeasonRunner(game, runner) {
  const { race, season } = game;
  if (!season || race.phase !== "open") throw Error("請喺開跑前選擇主力馬。");
  const day = meetNumber(race.number);
  if (!Number.isInteger(runner) || !Object.hasOwn(race.field, runner)) throw Error("請揀本日出賽馬。");
  if (season.picks[day]?.from < race.number) throw Error("今日主力馬已鎖定。");
  season.picks[day] = { runner, id: race.field[runner], from: race.number, double: season.picks[day]?.double ?? null };
}
export function chooseDouble(game, number) {
  const { race, season } = game;
  const day = meetNumber(race.number), pick = season?.picks[day];
  if (!pick || race.phase !== "open" || (pick.double && pick.double < race.number))
    throw Error("先揀主力馬，已用嘅雙倍場唔可以改。");
  if (!Number.isInteger(number) || number < race.number || meetNumber(number) !== day)
    throw Error("只可選本日未開跑嘅場次。");
  pick.double = pick.double === number ? null : number;
}

export function dayScore(game, day = meetNumber(game.race.number)) {
  const pick = game.season.picks[day], mission = missions[(day - 1) % missions.length];
  const rounds = Array.from({ length: racesPerMeet }, (_, i) => {
    const number = (day - 1) * racesPerMeet + i + 1;
    const result = game.history.find(r => r.number === number);
    const rank = result && pick && number >= pick.from && result.field[pick.runner] === pick.id
      ? result.order.indexOf(pick.runner) + 1 : 0;
    const double = pick?.double === number;
    return { number, rank, double, points: rank ? pointsByRank[rank - 1] * (double ? 2 : 1) : 0 };
  });
  const progress = rounds.filter(r => r.rank && mission.test(r.rank)).length;
  const earned = progress >= mission.target;
  const points = rounds.reduce((n, r) => n + r.points, earned ? bonusPoints : 0);
  return { pick, mission, progress, earned, points, rounds };
}

export function seasonBook(game) {
  const days = Array.from({ length: seasonDays }, (_, i) => dayScore(game, i + 1));
  const points = days.reduce((n, d) => n + d.points, 0);
  const missions = days.filter(day => day.earned).length;
  const successes = days.flatMap(day => day.rounds).filter(round => round.rank === 1);
  const badges = [
    ["初次報捷", successes.length > 0],
    ["雙倍頭馬", successes.some(r => r.double)],
    ["帽子戲法", days.some(d => d.rounds.filter(r => r.rank === 1).length >= 3)],
    ["任務達人", missions >= 6],
    ["全季同行", seasonComplete(game) && days.every(day => day.pick)],
  ];
  const level = levels.findLast(l => l.at <= points);
  return { days, points, missions, wins: successes.length, badges, level, next: levels.find(l => l.at > points) };
}

export function seasonStandings(game) {
  const rows = roster.map((horse, id) => ({ id, horse, starts: 0, points: 0, wins: 0, seconds: 0 }));
  for (const result of game.history) {
    result.order.forEach((slot, index) => {
      const row = rows[result.field[slot]];
      row.starts++;
      row.points += pointsByRank[index];
      if (index === 0) row.wins++;
      if (index === 1) row.seconds++;
    });
  }
  return rows.sort((a, b) => b.points - a.points || b.wins - a.wins || b.seconds - a.seconds || a.id - b.id);
}
