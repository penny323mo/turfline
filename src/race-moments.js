import { bendExit, courseOval, courseStart } from "./course.js";
import { leaderTimeAt, LENGTH, snapshotAt } from "./race.js";

export const checkpoints = [
  { label: "出閘搶位", metres: 100, fromStart: true, camera: "pack" },
  { label: "轉入直路", metres: bendExit, atBendExit: true, camera: "aerial" },
  { label: "最後 200 米", metres: LENGTH - 200, camera: "tele" },
  { label: "頭馬衝線", metres: LENGTH, camera: "track" },
];

const byPlan = new WeakMap();

export function raceMoments(race) {
  if (byPlan.has(race.plan)) return byPlan.get(race.plan);
  const moments = checkpoints.map(({ metres, fromStart, atBendExit }) => {
    const marker = fromStart ? courseStart(race) + metres : atBendExit ? courseOval(race).near : metres;
    const time = leaderTimeAt(race.plan, marker);
    const { ds, order } = snapshotAt(race, time);
    const [leader, second] = order;
    return { time, leader, second, gap: ds[leader] - ds[second] };
  });
  byPlan.set(race.plan, moments);
  return moments;
}
