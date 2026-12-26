export const rivals = [
  { name:"飛鷹", light:"day", tactic:cells => [
    "飛鷹愛搶角，搶中間牽制佢。", "你守住中間，搶角攻對角線。", "飛鷹佔中，留意兩條對角線。",
  ][cells[4]] },
  { name:"鐵壁", light:"dusk", tactic:() => "鐵壁守中截線，試吓同時攻兩邊。" },
  { name:"夜王", light:"night", tactic:() => "夜王守擂，三段內連線先贏。" },
];
export const tourKey = "turfline.grid-tour.v1";
const start = () => ({stage:0, defeats:0, crowns:0, perfect:0, revision:0});

export function decodeTour(raw) {
  try {
    const value = JSON.parse(raw);
    if (Object.keys(start()).every(k => Number.isSafeInteger(value[k]) && value[k] >= 0) &&
        value.stage < rivals.length && value.perfect <= value.crowns) return value;
  } catch { /* A broken record must not prevent a new tour. */ }
  return start();
}

export function advanceTour(current,won) {
  const stage = current.stage + Number(won);
  const champion = stage === rivals.length;
  return {
    stage:champion ? 0 : stage,
    defeats:champion ? 0 : current.defeats + Number(!won),
    crowns:current.crowns + Number(champion),
    perfect:current.perfect + Number(champion && !current.defeats),
    revision:current.revision + 1,
  };
}

// Keep a failed write playable in memory. Never replace a newer result from
// another tab, even when retrying a once-failed save on the next round.
export function tourRecord(storage) {
  let raw = null, saved = true;
  try { raw = storage.getItem(tourKey); }
  catch { saved = false; }
  let current = decodeTour(raw);
  return {
    get current() { return current; },
    get saved() { return saved; },
    settle(won) {
      const next = advanceTour(current,won);
      try {
        const actual = storage.getItem(tourKey);
        if (actual !== raw) {
          raw = actual;
          current = decodeTour(raw);
          saved = true;
          return "stale";
        }
        const data = JSON.stringify(next);
        storage.setItem(tourKey,data);
        raw = data;
        saved = true;
      } catch { saved = false; }
      current = next;
      return saved ? "saved" : "memory";
    },
  };
}
