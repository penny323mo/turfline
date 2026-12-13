import { silk } from "./icons.js";
import { courseLength } from "./course.js";
import { fieldOf } from "./roster.js";
import { profileFor } from "./runner-profile.js";
import { meetNumber } from "./meet.js";
import { distance, relayResults, relaySplits } from "./race.js";
import { activeLeg, chooseRelayRunner, enterRelay, handoverSeconds, relayDay, relayMedal, relayNames, relayPoints, relaySkills } from "./relay.js";

const $ = id => document.getElementById(id);
const put = (element, text) => { if (element.textContent !== text) element.textContent = text; };
const skillNames = ["出閘", "耐力", "末段"];
const splitLabel = result => result.seconds.toFixed(3) + " 秒 · 第 " + result.rank + " 快";

export function relaySummary(race) {
  const results = race.relay.results, horses = fieldOf(race), points = relayPoints(results);
  return "三段接力 · " + relayMedal(points) + " " + points + " 分 ｜ " +
    results.map(result => horses[result.runner].name + " " + splitLabel(result) + " +" + result.points).join(" ／ ");
}

export function relayBoard(history, day) {
  const { points, rounds, best } = relayDay(history, day);
  if (!best) return "";
  return '<div class="relay-board"><strong>三段接力　' + points + ' 分</strong><span>單場最高 ' + best +
    ' 分</span><div>' + rounds.map((score, i) => '<b aria-label="第 ' + (i + 1) + ' 場 ' +
    (score ? score + ' 分' : '未有分數') + '">' + (score ?? "–") + '</b>').join("") + '</div></div>';
}

export function mountRelay(act, follow, review, refresh) {
  const panel = $("relay-panel"), rail = $("late-pick"), home = $("relay-home");
  const join = $("relay-join"), followButton = $("relay-follow"), toggle = $("relay-switch");
  const editor = $("relay-editor"), options = $("relay-options"), hint = $("relay-hint");
  const meter = $("relay-meter"), status = $("relay-status"), feedback = $("relay-feedback");
  let race, team, slot = 0, active = -1, lastLeg = -1, tracking = false, predictions = false;
  let day, lastGame, lastLayout;
  function group(parent, count, action) {
    return Array.from({ length: count }, (_, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.onclick = () => action(i);
      parent.append(button);
      return button;
    });
  }
  async function change(fn) {
    put(feedback, "");
    if (!await act(fn)) put(feedback, $("message").textContent);
  }
  join.onclick = () => {
    const enabled = !team;
    change(game => enterRelay(game, enabled));
  };
  toggle.onclick = () => {
    predictions = !predictions;
    refresh();
  };
  followButton.onclick = () => {
    tracking = !tracking;
    if (tracking) follow(team[active]);
    refresh();
  };
  const legs = group($("relay-legs"), 3, i => {
    if (race.phase === "open") {
      slot = i;
      refresh();
    } else if (race.phase === "settled") review(i);
    else {
      tracking = false;
      follow(team[i]);
    }
  });
  const choices = group(options, 6, runner => {
    const target = slot;
    change(game => chooseRelayRunner(game, target, runner));
  });

  // Share the fullscreen prediction space until the last handover. The regular
  // prediction and duel timers always run, including when their UI is folded.
  return (game, frame, replay, ready, focus) => {
    race = game.race;
    team = race.relay?.runners;
    const open = race.phase === "open", live = race.phase === "running", done = race.phase === "settled";
    if (lastGame !== game) {
      day = relayDay(game.history, meetNumber(race.number));
      if (!team || lastGame?.race.number !== race.number) {
        slot = 0;
        predictions = tracking = false;
        lastLeg = -1;
        put(feedback, "");
      }
      lastLayout = null;
      lastGame = game;
    }
    active = team && live ? activeLeg(race, frame.t) : -1;
    const exchange = live && !!team && active < 2;
    const host = exchange ? rail : home;
    if (panel.parentElement !== host) host.prepend(panel);
    panel.hidden = (!team && !open) || (!!replay && replay.scope !== "relay");
    rail.classList.toggle("relay-playing", exchange && !predictions);
    if (panel.hidden) return;
    if (exchange) {
      rail.hidden = false;
      if (!predictions) rail.setAttribute("aria-labelledby", "relay-title");
      slot = active + 1;
    }
    join.hidden = !open;
    join.disabled = !ready;
    join.setAttribute("aria-expanded", String(!!team));
    put(join, team ? "退出接力" : "免費組隊");
    toggle.hidden = !exchange;
    put(toggle, predictions ? "返接力" : "睇競猜");
    editor.hidden = !team || (exchange && predictions);
    followButton.hidden = !live || (predictions && exchange);
    if (!team) {
      put(status, day.best ? "今日 " + day.points + " 分 · 最高 " + day.best : "揀三駒鬥分段時間");
      return;
    }
    if (tracking && lastLeg >= 0 && focus !== team[lastLeg]) tracking = false;
    if (tracking && live && active !== lastLeg) follow(team[active]);
    lastLeg = active;
    followButton.setAttribute("aria-pressed", String(tracking));
    put(followButton, tracking ? "自動跟棒中" : "自動跟棒");
    const results = done ? race.relay.results : open ? [] : relayResults(race, frame.t);
    const points = relayPoints(results);
    let countdown = "";
    meter.hidden = !exchange;
    if (exchange) {
      const splits = relaySplits(race), deadline = splits[active].lock;
      const start = active ? splits[active - 1].lock : 0;
      const seconds = Math.ceil(handoverSeconds(race, frame.t, deadline));
      countdown = "換" + relayNames[slot] + " " + Math.max(1, seconds) + " 秒";
      status.classList.toggle("urgent", seconds <= 4);
      meter.firstElementChild.style.transform = "scaleX(" + Math.min(1, (deadline - frame.t) / (deadline - start)) + ")";
    } else status.classList.remove("urgent");
    put(status, open ? "按能力配隊 · 可調位" : exchange ? countdown :
      done ? relayMedal(points) + " " + points + " 分 · 今日 " + day.points + " 分" : "尾棒已鎖定 · " + points + " 分");
    if (editor.hidden) return;
    const field = fieldOf(race);
    const layout = [race.phase, active, slot, team.join(""), results.filter(Boolean).length, replay?.momentIndex].join("/");
    const editing = open || exchange;
    if (layout !== lastLayout) {
      lastLayout = layout;
      options.hidden = !editing;
      const metres = courseLength(race);
      legs.forEach((button, i) => {
        const horse = field[team[i]], result = results[i];
        const start = Math.round(metres * i / 3), end = Math.round(metres * (i + 1) / 3);
        const state = result ? "第 " + result.rank + " 快　+" + result.points :
          i === active ? "上陣中" : i < active ? "計時中" : i === slot ? "換馬" : "候命";
        button.style.setProperty("--silk", horse.color);
        button.setAttribute("aria-pressed", String(open ? slot === i : live ? active === i : replay?.momentIndex === i));
        button.setAttribute("aria-label", (open ? "編排" : done ? "重播" : "跟拍") + relayNames[i] + " " +
          horse.name + "，" + start + " 至 " + end + " 米，" + (result ? splitLabel(result) : state));
        button.innerHTML = '<small>' + relayNames[i] + ' · ' + (result ? result.seconds.toFixed(3) + 's' : (end - start) + 'm') +
          '</small><span>' + silk(horse.number) + horse.number + ' ' + horse.name + '</span><b>' + state + (done ? " ↺" : "") + '</b>';
      });
      put(hint, open ? "揀棒次再換馬 · " + relayNames[slot] + "睇" + skillNames[slot] + "能力 · 每駒限用一次。開跑後可換下一棒，按各段用時計分。" :
        exchange ? "換" + relayNames[slot] + " · " + skillNames[slot] + " / 近 3 秒平均時速" :
        done ? "撳各棒重播 · 按分段快慢得 10、6、4、3、2、1 分 · 12 銅 / 18 銀 / 24 金" :
        "最後一棒 · 全部過線後計分");
      if (editing) choices.forEach((button, i) => {
        const horse = field[i], selected = team[slot] === i;
        const used = team.indexOf(i) >= 0 && team.indexOf(i) <= active;
        button.style.setProperty("--silk", horse.color);
        button.setAttribute("aria-pressed", String(selected));
        button.innerHTML = '<span>' + horse.number + " " + horse.name + '</span><small>' + (used ? "已上陣" :
          (selected ? "✓ " : team.includes(i) ? "⇄ " : "") + skillNames[slot] + " " + profileFor(race, i)[relaySkills[slot]]) +
          '</small><b></b>';
      });
    }
    if (live && !results[active]) {
      const leg = relaySplits(race)[active], runner = team[active];
      const time = Math.min(frame.t, leg.times[runner]) - leg.starts[runner];
      put(legs[active].lastElementChild, time < 0 ? "待起步" : "計時 " + time.toFixed(1) + "s");
    }
    if (!editing) return;
    choices.forEach((button, i) => {
      const used = team.indexOf(i) >= 0 && team.indexOf(i) <= active;
      button.disabled = used || !ready;
      if (!exchange || used) return;
      const speed = (frame.ds[i] - distance(race.plan[i], frame.t - 3)) / 3 * 3.6;
      put(button.lastElementChild, frame.t < 3 ? "—" : speed.toFixed(1) + " km/h");
    });
  };
}
