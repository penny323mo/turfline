import { LENGTH } from "./course.js";
import { createRaceFeed } from "./race-feed.js";
import { fieldOf } from "./roster.js";
import { markets, snapshotAt, twoRunnerMarket } from "./race.js";
import { battleTrace, chaseRival } from "./broadcast.js";

function chaseStatus(race, frame, runner) {
  const name = i => fieldOf(race)[i].name;
  const rank = frame.order.indexOf(runner);
  if (frame.ds[runner] >= LENGTH) return "第 " + (rank + 1) + " 名衝線";
  const rival = chaseRival(frame.order, rank);
  const gap = Math.abs(frame.ds[runner] - frame.ds[rival]);
  const prefix = "第 " + (rank + 1) + " 位";
  const margin = gap < 0.1 ? "同" + name(rival) + "並排"
    : (rank === 0 ? "領先" : "落後") + name(rival) + " " + gap.toFixed(1) + " 米";
  const before = snapshotAt(race, frame.t - 2);
  const oldRank = before.order.indexOf(runner);
  const oldGap = Math.abs(before.ds[runner] - before.ds[rival]);
  const adjacent = oldRank === rank && chaseRival(before.order, oldRank) === rival;
  let trend = "";
  if (frame.t >= 2 && adjacent && Math.abs(gap - oldGap) >= 0.8) {
    if (rank === 0) trend = gap > oldGap ? " · 拉開緊" : " · 次名追近";
    else trend = gap < oldGap ? " · 追近緊" : " · 差距拉開";
  }
  return prefix + " · " + margin + trend;
}

function createBattleReadout(onLock) {
  const panel = document.getElementById("straight-battle");
  const button = document.getElementById("lock-battle");
  const focus = document.getElementById("battle-focus");
  const other = document.getElementById("battle-rival");
  const focusName = document.getElementById("battle-focus-name");
  const otherName = document.getElementById("battle-rival-name");
  const relation = document.getElementById("battle-relation");
  const margin = document.getElementById("battle-gap");
  const trend = document.getElementById("battle-trend");
  const line = document.getElementById("battle-line");
  const dot = document.getElementById("battle-dot");
  const bib = h => String(h.number).padStart(2, "0");
  const write = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  return (race, frame, runner, rival, locked) => {
    panel.hidden = rival === undefined;
    if (panel.hidden) return;
    const field = fieldOf(race);
    const { points, gap, crossed, trend: change } = battleTrace(race, frame, runner, rival);
    write(focus, bib(field[runner]));
    write(other, bib(field[rival]));
    write(focusName, field[runner].name);
    write(otherName, field[rival].name);
    const level = Math.abs(gap) < 0.1;
    write(relation, level ? "並排" : gap > 0 ? "領先" : "落後");
    write(margin, level ? "" : Math.abs(gap).toFixed(1) + " 米");
    write(trend, crossed ? field[gap >= 0 ? runner : rival].name + "先過線" : "近 2 秒 · " + change);
    const scale = 14 / Math.max(1, ...points.map(Math.abs));
    panel.classList.toggle("behind", gap < 0);
    line.setAttribute("points", points.map((d, i) => (5 + 5 * i) + "," + (18 - d * scale).toFixed(2)).join(" "));
    dot.setAttribute("cy", 18 - gap * scale);
    button.setAttribute("aria-pressed", String(locked));
    write(button, locked ? "解除鎖定" : "鎖定兩駒");
    button.setAttribute("aria-label", button.textContent + "，" + field[runner].name + "同" + field[rival].name);
    button.onclick = () => onLock(runner, rival);
  };
}

export function createLiveCommentary(onFollow, onLock, announce) {
  const panel = document.getElementById("live-story");
  const caption = document.getElementById("live-caption");
  const chase = document.getElementById("live-chase");
  const follow = document.getElementById("follow-ticket");
  const feed = createRaceFeed();
  const showBattle = createBattleReadout(onLock);
  let watchedPair;
  follow.onclick = () => onFollow(Number(follow.dataset.runner), watchedPair);
  return (race, frame, runner, replay, ticket, rival, locked) => {
    panel.hidden = replay || !frame || frame.t < 0;
    const visible = !replay && !document.hidden && document.body.dataset.screen === "race";
    const event = feed(race,visible ? frame : null);
    if (panel.hidden) return;
    if (event) {
      caption.textContent = event.caption;
      if (!event.silent) announce(event,frame.remaining);
    }
    const horses = fieldOf(race);
    const name = i => horses[i].name;
    showBattle(race, frame, runner, rival, locked);
    chase.hidden = rival !== undefined;
    let update;
    if (ticket) {
      const ranks = ticket.picks.map(i => frame.order.indexOf(i) + 1);
      const positions = ticket.picks.map((i, k) => horses[i].number + " 號第 " + ranks[k] + " 位");
      let state = "";
      if (ranks.every(rank => rank <= 2)) {
        state = ticket.market === "exacta" ? (ranks[0] === 1 ? " · 次序吻合" : " · 次序相反") : " · 兩駒暫入前二";
      }
      update = markets[ticket.market] + " · " + positions.join(" ／ ") + state;
    } else if (!chase.hidden) update = chaseStatus(race, frame, runner);
    if (!chase.hidden && chase.textContent !== update) chase.textContent = update;
    const latest = race.tickets.at(-1);
    const pick = race.latePick?.runner ?? latest?.picks[0];
    watchedPair = !race.latePick && twoRunnerMarket(latest?.market) ? latest : undefined;
    follow.hidden = pick == null || (pick === runner && ticket?.id === watchedPair?.id);
    if (!follow.hidden) {
      follow.dataset.runner = pick;
      follow.textContent = watchedPair ? "跟拍" + markets[watchedPair.market] + "兩駒" : "跟拍 " + name(pick);
    }
  };
}
