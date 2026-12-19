import { horses } from "./data.js";
import { fieldOf } from "./roster.js";
import { courseLength, LENGTH } from "./course.js";
import { bendPickDeadline, bendPickOpen, bendPickRewards, bendPickStart, latePickEnd, latePickForm, latePickOpen, latePickRewards, straightRemaining, trendSeconds } from "./late-pick.js";
import { bendPickRank, leaderTimeAt, playbackSpeed, snapshotAt } from "./race.js";

export function describeLatePick(pick, unit = "枚", checkpointRank = pick.checkpointRank, field = horses) {
  const label = field[pick.runner].name + "（第 " + pick.rank + " 位時選中）";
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
  const clock = document.getElementById("late-clock");
  const assist = document.getElementById("straight-assist");
  const collapse = document.getElementById("late-collapse");
  let folded = false, previousWindow, lastPlan, deadline;
  function fold(value) {
    folded = value;
    options.hidden = value;
    collapse.textContent = value ? "展開" : "收起";
    collapse.setAttribute("aria-expanded", String(!value));
  }
  collapse.onclick = () => fold(!folded);
  const buttons = horses.map((horse, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.style.setProperty("--silk", horse.color);
    button.innerHTML = '<span class="pick-horse"><b>' + horse.number + '</b><span>' + horse.name + '</span>' +
      '</span><small class="pick-gap"></small><strong></strong><small class="pick-trend"></small>';
    button.onclick = async () => {
      const message = await onPick(i, Number(button.dataset.reward), button.dataset.kind === "bend");
      if (message && !options.hidden) {
        status.textContent = message;
        status.dataset.error = "true";
      }
    };
    options.append(button);
    return button;
  });
  let lastStatus;
  return (race, frame, replay, ready) => {
    const horses = fieldOf(race);
    const pick = race.latePick;
    const straight = straightRemaining(race);
    const bend = allowBend && (pick?.kind === "bend" || (!pick && frame?.remaining > straight));
    const available = !pick && (bend ? bendPickOpen(race, frame) : latePickOpen(race, frame));
    panel.hidden = replay || (!pick && (race.phase !== "running" || !frame || frame.t < 0));
    const windowKey = available && !panel.hidden ? race.number + (bend ? "/bend" : "/straight") : "";
    if (windowKey !== previousWindow) {
      previousWindow = windowKey;
      fold(false);
    }
    collapse.hidden = clock.hidden = !windowKey;
    options.hidden = !windowKey || folded;
    if (panel.hidden) return;
    const state = pick ? "locked" : available ? "open" : "waiting";
    if (panel.dataset.pick !== state) panel.dataset.pick = state;
    const rate = playbackSpeed(race, frame?.t);
    assist.hidden = !!pick || rate !== 2 || frame.remaining <= latePickEnd;
    assist.setAttribute("aria-pressed", String(race.assistAt != null));
    assist.disabled = !ready;
    if (windowKey) {
      const marker = LENGTH - (bend ? bendPickDeadline(race) : latePickEnd);
      if (race.plan !== lastPlan || deadline?.marker !== marker) {
        lastPlan = race.plan;
        deadline = { marker, time: leaderTimeAt(race.plan, marker) };
      }
      const seconds = Math.max(1, Math.ceil((deadline.time - frame.t) / rate));
      const label = "餘 " + seconds + " 秒";
      if (clock.textContent !== label) clock.textContent = label;
      clock.classList.toggle("urgent", seconds <= 3);
    }
    const heading = bend ? "彎位競猜" : "尾段預測";
    if (title.textContent !== heading) title.textContent = heading;
    let message;
    if (pick) {
      const rank = bend && frame.remaining <= straight ? bendPickRank(race) : undefined;
      message = describeLatePick(pick, unit, rank, horses);
    } else if (bend) {
      message = available ? "揀第 3–6 位追前二 · 距次席 · " + bendPickDeadline(race) + " 米截止"
        : frame.remaining > courseLength(race) - bendPickStart ? "跑過頭 " + bendPickStart + " 米開放 · 可留到直路揀頭馬"
        : "彎位競猜已截止 · 入直路可揀頭馬";
    } else {
      message = available ? "免費揀頭馬 · 近 " + trendSeconds + " 秒走勢 · 最後 " + latePickEnd + " 米截止"
        : frame.remaining > straight ? "入直路開放 · 免費揀頭馬" : "預測已截止";
    }
    if (message !== lastStatus) {
      delete status.dataset.error;
      status.textContent = message;
      lastStatus = message;
    }
    if (!available) return;
    const previous = snapshotAt(race, frame.t - trendSeconds);
    for (const [rank, runner] of frame.order.entries()) {
      const button = buttons[runner];
      const horseLabel = button.firstElementChild.lastElementChild;
      if (horseLabel.textContent !== horses[runner].name) horseLabel.textContent = horses[runner].name;
      const reward = (bend ? bendPickRewards : latePickRewards)[rank];
      const chaseSecond = bend && reward > 0;
      const { gap, label, trend } = latePickForm(frame, previous, runner, chaseSecond ? frame.order[1] : undefined);
      button.disabled = !ready || !reward;
      button.dataset.reward = String(reward);
      button.dataset.kind = bend ? "bend" : "straight";
      button.children[1].textContent = gap;
      button.children[1].dataset.short = gap.replace(" 米","m");
      button.children[1].dataset.trend = trend;
      button.children[2].textContent = reward ? "+" + reward + " " + unit : "暫列前二";
      button.lastElementChild.textContent = label;
      button.lastElementChild.dataset.trend = trend;
      button.setAttribute("aria-label", horses[runner].name + "，第 " + (rank + 1) + " 位，" +
        (chaseSecond ? "距第 2 位 " + gap.slice(1) : gap) +
        "，近 " + trendSeconds + " 秒" + label + (reward ? "，估中得 " + reward + " " + unit : "，暫列前二"));
    }
  };
}
