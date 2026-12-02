import { horses } from "./data.js";
import { courseLength } from "./course.js";
import { bendPickDeadline, bendPickOpen, bendPickRewards, bendPickStart, latePickEnd, latePickForm, latePickOpen, latePickRewards, straightRemaining, trendSeconds } from "./late-pick.js";
import { bendPickRank, snapshotAt } from "./race.js";

export function describeLatePick(pick, unit = "枚", checkpointRank = pick.checkpointRank) {
  const label = horses[pick.runner].name + "（第 " + pick.rank + " 位時選中）";
  if (checkpointRank !== undefined) {
    const result = checkpointRank <= 2 ? " · 估中 " + (pick.paid === undefined ? "完場 " : "") +
      "+" + pick.reward + " " + unit : " · 未中";
    return label + " · 入直路第 " + checkpointRank + " 位" + result;
  }
  if (pick.paid === undefined) return label + " · 估中得 " + pick.reward + " " + unit;
  return label + (pick.paid ? " · 估中 +" + pick.paid + " " + unit : " · 未中");
}

export function createLatePick(onPick, unit = "枚", allowBend = true) {
  const panel = document.getElementById("late-pick");
  const title = document.getElementById("late-pick-title");
  const status = document.getElementById("late-status");
  const options = document.getElementById("late-options");
  const buttons = horses.map((horse, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.style.setProperty("--silk", horse.color);
    button.innerHTML = '<span class="pick-horse"><b>' + horse.number + '</b>' + horse.name +
      '</span><small class="pick-gap"></small><strong></strong><small class="pick-trend"></small>';
    button.onclick = async () => {
      const message = await onPick(i, Number(button.dataset.reward), button.dataset.kind === "bend");
      if (message && !options.hidden) status.textContent = message;
    };
    options.append(button);
    return button;
  });
  let lastStatus;
  return (race, frame, replay, ready) => {
    const pick = race.latePick;
    const straight = straightRemaining(race);
    const bend = allowBend && (pick?.kind === "bend" || (!pick && frame?.remaining > straight));
    const available = !pick && (bend ? bendPickOpen(race, frame) : latePickOpen(race, frame));
    panel.hidden = replay || (!pick && (race.phase !== "running" || !frame || frame.t < 0));
    options.hidden = panel.hidden || !available;
    if (panel.hidden) return;
    const heading = bend ? "彎位競猜" : "尾段預測";
    if (title.textContent !== heading) title.textContent = heading;
    let message;
    if (pick) {
      const rank = bend && frame.remaining <= straight ? bendPickRank(race) : undefined;
      message = describeLatePick(pick, unit, rank);
    } else if (bend) {
      message = available ? "揀第 3 至 6 位追入前二 · 差距跟第 2 位比較 · 餘 " + bendPickDeadline(race) + " 米截止"
        : frame.remaining > courseLength(race) - bendPickStart ? "跑過頭 " + bendPickStart + " 米開放 · 可留到直路揀頭馬"
        : "彎位競猜已截止 · 入直路可揀頭馬";
    } else {
      message = available ? "免費揀頭馬 · 近 " + trendSeconds + " 秒走勢 · 最後 " + latePickEnd + " 米截止"
        : frame.remaining > straight ? "入直路開放 · 免費揀頭馬" : "預測已截止";
    }
    if (message !== lastStatus) {
      status.textContent = message;
      lastStatus = message;
    }
    if (!available) return;
    const previous = snapshotAt(race, frame.t - trendSeconds);
    for (const [rank, runner] of frame.order.entries()) {
      const button = buttons[runner];
      const reward = (bend ? bendPickRewards : latePickRewards)[rank];
      const chaseSecond = bend && reward > 0;
      const { gap, label, trend } = latePickForm(frame, previous, runner, chaseSecond ? frame.order[1] : undefined);
      button.disabled = !ready || !reward;
      button.dataset.reward = String(reward);
      button.dataset.kind = bend ? "bend" : "straight";
      button.children[1].textContent = gap;
      button.children[2].textContent = reward ? "+" + reward + " " + unit : "暫列前二";
      button.lastElementChild.textContent = label;
      button.lastElementChild.dataset.trend = trend;
      button.setAttribute("aria-label", horses[runner].name + "，第 " + (rank + 1) + " 位，" +
        (chaseSecond ? "距第 2 位 " + gap.slice(1) : gap) +
        "，近 " + trendSeconds + " 秒" + label + (reward ? "，估中得 " + reward + " " + unit : "，暫列前二"));
    }
  };
}
