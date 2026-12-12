import { horses } from "./data.js";
import { fieldOf } from "./roster.js";
import { courseLength, courseOval, venueForRace } from "./course.js";
import { canSelectMeetRound, meetRound, playerCard, racesPerMeet } from "./meet.js";
import { odds, styles } from "./race.js";
import { paceForRace, racePace } from "./race-pace.js";
import { distanceLabel, metresForRace, suitedRunners } from "./race-distance.js";

const signed = value => (value > 0 ? "+" : "") + value.toLocaleString("zh-HK");

export function mountMeetCard(panel, onChoose) {
  panel.innerHTML = '<summary>六場心水卡</summary><p class="card-score"></p><ol class="card-rounds"></ol>' +
    '<div class="card-selection"><p>撳場次預排心水。每匹馬每個賽日只可用一次，開跑時鎖定。頭六名依次得 10、6、4、3、2、1 分。</p>' +
    '<h3 id="card-target" class="card-target"></h3>' +
    '<div class="card-runners" role="group" aria-labelledby="card-target"></div>' +
    '<button type="button" class="card-clear">取消心水</button></div>' +
    '<p class="card-feedback" role="status"></p>';
  const list = panel.querySelector(".card-rounds");
  const selection = panel.querySelector(".card-selection");
  const heading = panel.querySelector(".card-target");
  const clear = panel.querySelector(".card-clear");
  let gameState, selectedDay, target;
  const roundsUI = Array.from({ length: racesPerMeet }, () => {
    const row = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.onclick = () => {
      target = Number(button.dataset.meetRound);
      render(gameState, selectedDay);
    };
    row.append(button);
    list.append(row);
    return { row, button };
  });
  clear.onclick = () => onChoose(null, target);
  const buttons = horses.map((horse, runner) => {
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = '<strong>' + horse.number + ' ' + horse.name + '</strong><small></small>';
    button.style.setProperty("--silk", horse.color);
    button.onclick = () => onChoose(runner, target);
    panel.querySelector(".card-runners").append(button);
    return button;
  });
  function render(game, day) {
    gameState = game;
    selectedDay = day;
    const { race } = game;
    const horses = fieldOf(game.history.find(r => r.number === (day - 1) * racesPerMeet + 1) ?? race);
    const { rounds, points, net } = playerCard(game, day);
    const editable = rounds.filter(entry => canSelectMeetRound(race, entry.number));
    if (!editable.some(entry => entry.number === target)) target = editable[0]?.number;
    const selected = game.meetPicks?.[target];
    panel.querySelector(".card-score").textContent = "心水 " + points + "／60 分 · 賽日淨額 " + signed(net) + " 枚";
    rounds.forEach((entry, index) => {
      const { row, button } = roundsUI[index];
      const current = entry.number === race.number;
      const pace = racePace(current ? race : { pace: paceForRace(index + 1, day) }).name;
      const metres = current ? courseLength(race) : entry.metres ?? metresForRace(entry.number);
      const course = courseOval(current ? race : { venue: entry.net === null ? venueForRace(entry.number) : entry.venue });
      const suited = entry.net === null ? suitedRunners({ metres }).map(i => horses[i].number) : [];
      const pick = entry.runner != null ? '<b>' + horses[entry.runner].name + '</b>' : '';
      const detail = entry.net !== null ? (entry.rank ? "第" + entry.rank + "名 · " + entry.points + "分" : "未選 · 0 分") :
        current && race.phase === "running" ? "比賽中" : entry.runner == null ? "" : current ? "待開跑" : "已預排";
      if (current) row.setAttribute("aria-current", "step");
      else row.removeAttribute("aria-current");
      button.dataset.meetRound = entry.number;
      button.disabled = !canSelectMeetRound(race, entry.number);
      button.setAttribute("aria-pressed", String(entry.number === target));
      button.innerHTML = '<small>第 ' + (index + 1) + ' 場</small><b class="card-distance">' + distanceLabel(metres) +
        '</b><small>' + course.name + '</small>' + pick + (entry.net === null ? '<small>' + pace + '</small>' : '') +
        (detail ? '<small>' + detail + '</small>' : '') +
        (suited.length ? '<small>途程較合 ' + suited.join("、") + ' 號</small>' : '') +
        (entry.net !== null ? '<small>淨額 ' + signed(entry.net) + ' 枚</small>' : '');
    });
    selection.hidden = target === undefined;
    const feedback = panel.querySelector(".card-feedback");
    if (selection.hidden) {
      feedback.textContent = "";
      return;
    }
    const round = meetRound(target);
    const current = target === race.number;
    const metres = current ? courseLength(race) : metresForRace(target);
    const suited = suitedRunners({ metres });
    const course = courseOval(current ? race : { venue: venueForRace(target) });
    heading.textContent = "第 " + round + " 場 · " + course.name + " · " + distanceLabel(metres);
    clear.textContent = "取消第 " + round + " 場心水";
    clear.hidden = selected == null;
    feedback.textContent = selected == null ? "第 " + round + " 場未選心水" :
      (current ? "第 " + round + " 場心水" : "已預排第 " + round + " 場") + " · " + horses[selected].name;
    buttons.forEach((button, runner) => {
      button.firstElementChild.textContent = horses[runner].number + " " + horses[runner].name;
      const used = rounds.find(entry => entry.number !== target && entry.runner === runner);
      button.disabled = !!used;
      button.setAttribute("aria-pressed", String(selected === runner));
      let detail = styles[runner];
      if (used) detail = "第 " + meetRound(used.number) + " 場" + (used.number < race.number ? "已用" : "已選");
      else if (current) detail += " · 獨贏 " + odds(race, "win", [runner]).toFixed(1) + "×";
      else if (suited.includes(runner)) detail += " · 較合途程";
      button.lastElementChild.textContent = detail;
    });
  }
  return render;
}
