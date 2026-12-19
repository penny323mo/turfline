// All live labels use the current snapshot. Official results are a separate input.
export function callAt(frame) {
  if (!frame || frame.remaining > 200 || frame.t < 0) return null;
  const [first,second] = frame.order, d = frame.remaining;
  const gap = Math.abs(frame.ds[first] - frame.ds[second]);
  const mark = d > 100 ? 200 : d > 50 ? 100 : d > 0 ? 50 : 0;
  return { first, second, mark, remaining:d, gap,
    margin: !mark ? null : gap < .05 ? "並排" : gap.toFixed(1) + " m" };
}

// A lead change within the same pair should not cut across the track. Only
// reframe when a third runner enters contention or the spectator asks to.
export function frontPair(order, focus) {
  return focus === order[1] ? [order[1],order[0]] : [order[0],order[1]];
}

export function finishCard(race) {
  if (race.phase !== "settled" || !race.settlement) return null;
  const [winner, second] = race.settlement.order;
  const time = race.plan[winner].finish;
  const gap = race.plan[second].finish - time;
  return {
    winner, second, time, gap, close: gap <= .1 + 1e-10,
    margin: gap === 0 ? "同時過線" : gap < .001 ? "不足 0.001 秒" : gap.toFixed(3) + " 秒",
  };
}

// This is a short-lived broadcast insert. Never persist or pause the actual race.
// The previous observation may predate the first nose by one UI tick at 2×.
export function finishDirector() {
  let previous, card;
  function cancel() { previous = card = undefined; }
  function update(race, t, { display, motion, canDirect, selected, replay, now = t }) {
    if (!display || replay || !race.plan || !Number.isFinite(t)) { cancel(); return null; }
    if (race.phase === "running") {
      previous = { number:race.number, t, canDirect, selected };
      card = undefined;
      return null;
    }
    if (previous && race.phase === "settled") {
      const last = Math.max(...race.plan.map(h => h.finish));
      const fresh = previous.number === race.number && t >= previous.t && t - previous.t < .8 &&
        t >= last && t - last < .8;
      if (fresh) {
        const result = finishCard(race);
        if (result) {
          const pair = selected === result.winner || selected === result.second;
          card = { ...result, number:race.number, start:t, shown:now,
            photo: result.close && pair && motion && canDirect && previous.canDirect && previous.selected === selected };
        }
      }
      previous = undefined;
    }
    // Give 2x spectators the same time to read. Race time is capped once
    // the horses have pulled up, so it cannot expire a real-time overlay.
    if (!card || card.number !== race.number || t < card.start || now < card.shown || now - card.shown >= 5.75) {
      card = undefined;
      return null;
    }
    if (!canDirect || !motion || now - card.shown >= 3.45) card.photo = false;
    card.recap = !card.photo && now - card.shown >= 2.8;
    return card;
  }
  return { update, cancel };
}

// Stretch only the out-of-focus background in the existing lens pass. There are
// no extra scene renders, time scaling, global camera shake or changes to a stride.
export function lensSweep(speed, remaining, following, reduced = false) {
  if (!following || !(speed > 0)) return 0;
  const ease = n => n <= 0 ? 0 : n >= 1 ? 1 : n*n*(3-2*n);
  const motion = ease((speed-3)/15);
  const drive = reduced ? 0 : ease((275-remaining)/205);
  return motion * (.4 + 1.86 * drive);
}
