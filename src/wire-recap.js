import { leaderTimeAt, LENGTH, markets, snapshotAt } from "./race.js";
import { reviewBattle } from "./battle-review.js";
import { relayPoints } from "./relay.js";

// The runner-up at the post need not be the runner who lost the lead.
// Cache only the immutable finish plan. Ticket returns can still change.
const turns = new WeakMap();
export function raceTurningPoint(race) {
  if (race.phase !== "settled" || !race.settlement) return;
  if (turns.has(race.plan)) return turns.get(race.plan);
  const [winner,...rest] = race.settlement.order;
  const from = leaderTimeAt(race.plan,LENGTH-200);
  const rank = snapshotAt(race,from).order.indexOf(winner)+1;
  let move;
  for (const rival of rest) {
    const pair = reviewBattle(race,winner,rival);
    if (!pair?.pass || pair.event < from || move && move.event >= pair.event) continue;
    if (snapshotAt(race,pair.event-.00001).order[0] !== rival ||
        snapshotAt(race,pair.event+.00001).order[0] !== winner) continue;
    move = pair;
  }
  const turn = { rank, move };
  turns.set(race.plan,turn);
  return turn;
}

function amount(label, total, unit) {
  const sign = total > 0 ? "+" : total < 0 ? "−" : "";
  return { label, value:sign + Math.abs(total).toLocaleString("zh-HK") + " " + unit,
    tone:total > 0 ? "gain" : total < 0 ? "loss" : "even" };
}

// Keep the short insert to one clearly named result. In particular, a
// pending carry is not a loss and a prediction score is not ticket income.
export function wireReturn(race, unit) {
  if (race.phase !== "settled" || !race.settlement) return;
  const { tickets, latePick, duel, relay } = race;
  if (tickets?.length) {
    const net = tickets.reduce((v,t) => v + t.paid - t.stake, 0);
    const label = tickets.length === 1 ? markets[tickets[0].market] : "注單";
    return amount(label + "淨額",net,"枚");
  }
  if (latePick) return amount(latePick.kind === "bend" ? "彎位競猜" : "頭馬競猜",latePick.paid,unit);
  if (duel) return amount("衝線單挑",duel.points,"分");
  if (relay?.results) return amount("接力得分",relayPoints(relay.results),"分");
}
