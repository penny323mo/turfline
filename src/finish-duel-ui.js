import { silk } from "./icons.js";
import { fieldOf } from "./roster.js";
import { duelCard, meetNumber } from "./meet.js";
import { latePickEnd, trendSeconds } from "./late-pick.js";
import { duelEnd, duelWindow, playbackSpeed, snapshotAt } from "./race.js";

const $ = id => document.getElementById(id);
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

function scoreLine(card) {
  return '<span class="duel-scores">' + card.rounds.map((score, i) => {
    const result = score === undefined ? "待開跑" : score === null ? "跳過" : score ? "+" + score : "未中";
    return '<span class="' + (score ? "hit" : score === 0 ? "miss" : "") + '" aria-label="第 ' +
      (i + 1) + ' 場 ' + result + '">' + (score ?? (score === null ? "–" : "·")) + '</span>';
  }).join("") + '</span>';
}
export function duelBoard(history, day) {
  const card = duelCard(history, day);
  return '<div class="duel-board"><strong>衝線單挑　' + card.points + ' 分</strong>' +
    '<span>最長連中 ' + card.best + ' 場</span>' + scoreLine(card) +
    '<p>餘 200 米揀兩駒之中邊匹先過線，80 米截止。連中依次得 10、15、20 分，之後每次 20 分。估錯或跳過會斷連勝。只計本日單挑分。</p></div>';
}
export function duelMargin(race) {
  const { runner, rival, points } = race.duel;
  const field = fieldOf(race), times = race.times ?? race.plan.map(h => h.finish);
  const gap = Math.abs(times[runner] - times[rival]);
  return field[runner].name + (points ? " 快過 " : " 慢過 ") + field[rival].name + " " + gap.toFixed(3) + " 秒";
}

export function mountFinishDuel(onPick) {
  const panel = $("late-pick"), heading = panel.querySelector(".late-heading");
  const live = $("duel-live"), verdict = $("duel-verdict"), strip = $("duel-strip");
  const fold = $("duel-fold"), contest = $("duel-contest"), prompt = $("duel-prompt");
  const meter = live.querySelector(".duel-timer i");
  let current, card, previousRace;
  function collapse(value) {
    contest.hidden = value;
    fold.textContent = value ? "展開" : "收起";
    fold.setAttribute("aria-expanded", String(!value));
  }
  fold.onclick = () => collapse(!contest.hidden);
  const buttons = [0, 1].map(() => {
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = '<span class="duel-name"></span><span class="duel-gap"></span><small></small>';
    button.onclick = async () => {
      const message = await onPick(Number(button.dataset.runner));
      if (message && !live.hidden && !current.race.duel) setText(prompt, message);
    };
    $("duel-options").append(button);
    return button;
  });
  return (game, frame, replay, ready) => {
    const r = game.race, pick = r.duel;
    const running = !replay && r.phase === "running";
    const show = running && frame.remaining <= latePickEnd && (frame.remaining > duelEnd || !!pick);
    const result = !replay && r.phase === "settled" && !!pick;
    $("duel-soon").hidden = !(running && frame.remaining <= 320 && frame.remaining > latePickEnd);
    live.hidden = !show;
    verdict.hidden = !result;
    strip.hidden = replay || r.phase !== "open";
    heading.hidden = show || (result && !r.latePick);
    if (current !== game) {
      current = game;
      card = duelCard(game.history, meetNumber(r.number));
      if (r.phase === "open") {
        strip.innerHTML = '<span><strong>衝線單挑　' + card.points + ' 分</strong>' +
          '<small>最後 200 米揀先過線嗰匹 · 估中 +' + card.reward + '</small></span>' +
          scoreLine(card) + '<span aria-hidden="true">›</span>';
      }
      if (r.phase === "settled" && pick) {
        verdict.dataset.won = String(!!pick.points);
        $("duel-outcome").textContent = "單挑" + (pick.points ? "估中 +" + pick.points + " 分 · 連中 " + card.streak + " 場" : "未中") +
          " · 今日 " + card.points + " 分";
        $("duel-margin").textContent = duelMargin(r);
      }
    }
    const ownsPanel = show || (result && !r.latePick);
    const label = ownsPanel ? (show ? "duel-title" : "duel-outcome") : "late-pick-title";
    if (panel.getAttribute("aria-labelledby") !== label) panel.setAttribute("aria-labelledby", label);
    if (!show && !result) return false;
    panel.hidden = false;
    $("late-options").hidden = true;
    if (!show) return !r.latePick;
    const { pair, opens, closes } = duelWindow(r);
    const horses = fieldOf(r);
    const opening = r.number !== previousRace?.number;
    if (r !== previousRace) {
      if (opening) collapse(false);
      previousRace = r;
      pair.forEach((runner, index) => {
        const button = buttons[index], horse = horses[runner];
        button.dataset.runner = String(runner);
        button.style.setProperty("--silk", horse.color);
        button.firstElementChild.innerHTML = silk(horse.number) + horse.number + " " + horse.name;
      });
      setText(prompt, pick ? "已揀" + horses[pick.runner].name + " · 估中 +" + card.reward + " 分"
        : "邊匹先過線？估中 +" + card.reward + " 分 · 80 米截止");
    }
    const clock = $("duel-clock");
    const remaining = (closes - frame.t) / playbackSpeed(r, frame.t);
    setText(clock, pick ? "已鎖定" : "餘 " + Math.max(1, Math.ceil(remaining)) + " 秒");
    clock.classList.toggle("urgent", !pick && remaining <= 3);
    meter.parentElement.hidden = !!pick;
    if (!pick) meter.style.transform = "scaleX(" + Math.max(0, (closes - frame.t) / (closes - opens)) + ")";
    const previous = snapshotAt(r, frame.t - trendSeconds);
    for (const [i, runner] of pair.entries()) {
      const button = buttons[i], other = pair[1 - i];
      const gap = frame.ds[runner] - frame.ds[other];
      const gain = gap - (previous.ds[runner] - previous.ds[other]);
      const selected = pick?.runner === runner;
      button.disabled = !!pick || !ready;
      button.classList.toggle("chosen", selected);
      const crossed = frame.t >= r.plan[runner].finish;
      const position = crossed ? "已過線" : Math.abs(gap) < 0.05 ? "並排" :
        (gap > 0 ? "領先 " : "落後 ") + Math.abs(gap).toFixed(1) + " 米";
      setText(button.children[1], (selected ? "✓ " : "") + position);
      const trend = Math.abs(gain) < 0.1 ? "走勢相若" : (gain > 0 ? "快 " : "慢 ") + Math.abs(gain).toFixed(1) + " 米";
      setText(button.lastElementChild, crossed ? "第 " + (frame.order.indexOf(runner) + 1) + " 名" : "近 " + trendSeconds + " 秒" + trend);
    }
    if (opening && !pick && !$("stage").contains(panel) && !$("dialog").open) {
      // Keep the two choices in reach, but leave viewers reading other panels alone.
      const box = $("stage").getBoundingClientRect();
      if (box.top < innerHeight && box.bottom > 0 && panel.getBoundingClientRect().bottom > innerHeight)
        panel.scrollIntoView({ block: "nearest" });
    }
    return true;
  };
}
