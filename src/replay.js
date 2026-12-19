import { duelWindow, GATES, leaderTimeAt, relaySplits, runOutEnd } from "./race.js";
import { courseStart } from "./course.js";
import { hoofContacts } from "./race-audio.js";
import { raceMoments } from "./race-moments.js";

// The playback clock only reads the sealed race plan. Each viewer can pause or
// seek without changing the official clock, the wallet, or another tab.
export function finishReplay(race, clock = () => performance.now() / 1000, scope = "finish", momentIndex = 0, battle) {
  const winnerTime = race.plan[race.settlement.order[0]].finish;
  const pickTime = race.latePick?.raceTime;
  if (scope === "pick" && !Number.isFinite(pickTime)) scope = "finish";
  if (scope === "duel" && !race.duel) scope = "finish";
  if (scope === "battle" && !battle) scope = "finish";
  if (scope === "relay" && !race.relay?.results?.[momentIndex]) scope = "finish";
  let from = -GATES, to = runOutEnd(race);
  if (scope === "opening") {
    from = -0.5;
    to = leaderTimeAt(race.plan, courseStart(race) + 20);
  } else if (scope === "battle") {
    from = battle.from;
    to = battle.to;
  } else if (scope === "relay") {
    const runner = race.relay.runners[momentIndex];
    const leg = relaySplits(race)[momentIndex];
    from = leg.starts[runner];
    to = leg.times[runner] + 0.65;
  } else if (scope === "duel") {
    const { runner, rival } = race.duel;
    from = duelWindow(race).opens;
    to = Math.max(race.plan[runner].finish, race.plan[rival].finish) + 0.65;
  } else if (scope === "moment") {
    const moment = raceMoments(race)[momentIndex];
    from = Math.max(0, moment.time - 3);
    to = Math.min(to, moment.time + 2);
  } else if (scope === "finish" || scope === "pick") {
    from = Math.max(0, scope === "pick" ? pickTime - 3 : winnerTime - 4.5);
    to = scope === "pick" && race.latePick.kind === "bend" ? raceMoments(race)[1].time + 2
      : Math.max(...race.plan.map((runner) => runner.finish)) + 0.65;
  } else if (scope === "pullup") from = winnerTime;
  const start = scope === "battle" ? Math.max(from, battle.event - 2.5) : from;
  let cursor = scope === "pick" ? pickTime : start, anchor = clock(), moving = scope !== "pick", rate = 0.5;
  const hasGate = scope === "opening" || scope === "full";
  let gateArmed = hasGate && cursor < 0;
  const contacts = new Map();
  const position = () => Math.min(to, cursor + (moving ? Math.max(0, clock() - anchor) * rate : 0));
  function seek(value) {
    cursor = Math.max(from, Math.min(to, value));
    gateArmed = hasGate && cursor < 0;
    anchor = clock();
  }
  function runnerContacts(runner) {
    if (!contacts.has(runner)) contacts.set(runner, hoofContacts(race.plan[runner], runner+1, from, to));
    return contacts.get(runner);
  }
  return {
    takeGateCue(t) {
      // A seek past the start stays silent. Do not play a stale release
      // after coming back to a tab that stopped receiving frames.
      if (!gateArmed || !moving || t < 0) return false;
      gateArmed = false;
      return t < 0.25 * rate;
    },
    crossing(runner) {
      const order = race.settlement.order, rank = order.indexOf(runner);
      if (rank < 0) return null;
      const other = order[rank === 0 ? 1 : rank - 1];
      const time = race.plan[runner].finish;
      return { rank: rank+1, other, time, gap: Math.abs(time-race.plan[other].finish) };
    },
    changeFootfall(runner, index) {
      const stride = race.plan[runner].leadChanges?.[index];
      if (stride == null) return null;
      return runnerContacts(runner).find(hit => hit.stride === stride && hit.hoof === (index === 0 ? 2 : 3));
    },
    raceNumber: race.number, scope, momentIndex, from, to, winnerTime, position, battle,
    footsteps(runner, t = position()) {
      const events = runnerContacts(runner);
      let lo = 0, hi = events.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (events[mid].time < t - 0.0002) lo = mid + 1;
        else hi = mid;
      }
      const current = events[lo]?.time <= t + 0.0002 ? events[lo] : null;
      return { previous: events[lo-1], current, next: events[lo + (current ? 1 : 0)] };
    },
    get playing() { return moving && position() < to; },
    get rate() { return rate; },
    pauseAt(value) {
      seek(value);
      moving = false;
    },
    toggle() {
      const t = position();
      if (moving && t < to) this.pauseAt(t);
      else {
        seek(t >= to ? start : t);
        moving = true;
      }
    },
    setRate(value) {
      if (![0.25, 0.5, 1].includes(value)) return;
      seek(position());
      rate = value;
    },
  };
}
