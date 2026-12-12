import { courseLength, courseOval, LENGTH } from "./course.js";
import { fieldOf, runnerId, startsFor } from "./roster.js";
import { conditionLabel, sameTripForm } from "./race-form.js";
import { odds, snapshotAt, styles } from "./race.js";
import { distanceLabel, distanceWeights } from "./race-distance.js";
import { surfaceOf } from "./turf-surface.js";
import { racePace } from "./race-pace.js";
import { careerFor, profileFor } from "./runner-profile.js";
import { raceMoments } from "./race-moments.js";
import { racingDistance } from "./racing-line.js";
import { innerLine } from "./traffic.js";

const sign = gain => gain > 0 ? "追前 " + gain + " 位" : gain < 0 ? "跌後 " + -gain + " 位" : "守住名次";
const traits = { gate: "出閘", burst: "爆發", stamina: "耐力", kick: "末段" };

export function runnerRead(race, runner) {
  const trip = distanceWeights(race)[runner], pace = racePace(race).weight[runner];
  const ground = surfaceOf(race).weight[runner];
  const reads = [];
  if (trip >= 1.1 || trip <= 0.9) reads.push(trip > 1 ? "合途程" : "途程偏難");
  if (pace >= 1.1 || pace <= 0.9) reads.push(pace > 1 ? "步速有利" : "步速不利");
  if (ground >= 1.1 || ground <= 0.9) reads.push(ground > 1 ? "擅跑濕地" : "濕地打折");
  if (!reads.length) {
    const profile = profileFor(race, runner);
    const best = Object.keys(traits).sort((a,b) => profile[b] - profile[a])[0];
    reads.push(traits[best] + "見長");
  }
  return reads.join(" · ");
}

function ratingBars(profile) {
  return '<div class="rating-bars">' + Object.entries(traits).map(([key, label]) => {
    const value = profile[key];
    return `<div><span>${label}</span><i aria-hidden="true"><b style="width:${value}%"></b></i><strong>${value}</strong></div>`;
  }).join("") + '</div>';
}

function recentForm(game, runner) {
  const { starts, wins, seconds } = careerFor(game, runner);
  const marks = startsFor(game.history, game.race, runner).slice(0, 5).map(r => {
    const place = r.order.indexOf(runner) + 1;
    return `<b data-place="${place}" aria-label="第 ${r.number} 場，第 ${place} 名">${place}</b>`;
  });
  return `<div class="career-line">${starts} 戰 · ${wins} 冠 · ${seconds} 亞</div>
    <div class="recent-five" aria-label="最近五場，最新在先">${marks.join("") || "未有賽績"}</div>`;
}

function breakdown(race, runner, result) {
  const horse = race.plan[runner], stat = result?.sectionals?.[runner];
  const extra = racingDistance(horse, runner, LENGTH) - courseLength(race) - Math.PI * innerLine;
  return `<div class="trip-review"><strong>第 ${race.settlement.order.indexOf(runner) + 1} 名 · ${horse.finish.toFixed(2)} 秒</strong>
    ${stat ? `<small>末 400 米 ${stat.last400.toFixed(2)} 秒</small><small>${sign(stat.gained)}</small>` : ""}
    <small>${horse.slowBreak ? "起步慢 · " : ""}較最內線多跑 ${Math.max(0, extra).toFixed(1)} 米</small></div>`;
}

// Compare at the same instants, using the official order for the final column.
function raceChart(race, runners) {
  const horses = fieldOf(race);
  const labels = ["首 100 米", "入直路", "餘 200 米", "衝線"];
  const orders = raceMoments(race).slice(0, 3).map(m => snapshotAt(race, m.time).order);
  orders.push(race.settlement.order);
  const lines = runners.map(runner => {
    const ranks = orders.map(order => order.indexOf(runner) + 1);
    const points = ranks.map((rank, i) => [45 + i * 90, 12 + (rank - 1) * 21]);
    const name = horses[runner].name;
    return `<g style="--silk:${horses[runner].color}" role="img" aria-label="${name}，名次 ${ranks.join("、")}">
      <polyline points="${points.join(" ")}"/>${points.map(([x,y],i) =>
        `<circle cx="${x}" cy="${y}" r="9"/><text x="${x}" y="${y+4}">${ranks[i]}</text>`).join("")}</g>`;
  });
  const legend = runners.map(i => `<span style="--silk:${horses[i].color}">${horses[i].number} 號 ${horses[i].name}</span>`);
  return `<div class="chart-key">${legend.join("")}</div>
    <svg viewBox="0 0 360 130" aria-label="兩駒分段名次" class="position-chart">
    ${[12,33,54,75,96,117].map(y => `<path d="M16 ${y}H344"/>`).join("")}${lines.join("")}</svg>
    <div class="chart-replay">${labels.map((label, i) =>
      `<button type="button" data-section="${i}" aria-label="重播${label}">▶ ${label}</button>`).join("")}</div>`;
}

export function mountFormGuide(panel, readGame, first, onSelect, { second, onPin, onReplay }) {
  panel.innerHTML = '<div class="guide-track"></div><div class="form-chart" hidden></div><div class="horse-compare">' + [0, 1].map((_, i) =>
    '<section><label><span class="sr-only">比較馬匹 ' + (i + 1) + '</span><select></select></label>' +
    '<div class="horse-form"></div><button type="button" class="form-bet">帶入投注單</button>' +
    '<button type="button" class="form-pin" hidden></button></section>').join("") +
    '</div><p class="guide-note"></p>';
  const horses = fieldOf(readGame().race);
  const sections = [...panel.querySelectorAll("section")];
  const selects = sections.map(section => section.querySelector("select"));
  const runners = [first, second != null && second !== first ? second : (first + 1) % horses.length];
  const chart = panel.querySelector(".form-chart");
  chart.onclick = event => {
    const button = event.target.closest("[data-section]");
    if (button) onReplay(Number(button.dataset.section));
  };
  sections.forEach((section, side) => {
    selects[side].replaceChildren(...horses.map((horse, i) => new Option(horse.number + " 號 " + horse.name, i)));
    selects[side].onchange = () => {
      runners[side] = Number(selects[side].value);
      render();
    };
    section.querySelector(".form-bet").onclick = () => onSelect(runners[side]);
    section.querySelector(".form-pin").onclick = () => onPin(runners[side]);
  });
  function render() {
    const game = readGame(), { race, history } = game;
    const done = race.phase === "settled";
    document.getElementById("dialog-title").textContent = done ? "賽後拆局" : "馬房情報";
    panel.querySelector(".guide-track").textContent = [courseOval(race).name, distanceLabel(courseLength(race)),
      surfaceOf(race).name, racePace(race).name].join("　·　");
    chart.hidden = !done;
    chart.innerHTML = done ? raceChart(race, runners) : "";
    const note = game.season ? "戰績只計今季實際出賽。" : game.budgetAttempt || game.matchCode ? "戰績只計今局。" : "戰績按本機已保存賽果累計。";
    panel.querySelector(".guide-note").textContent = note + (race.ratings ?
      "近五場由左至右，最新在先。適性按途程同步速計算，近績加減會調整開盤權重。" : "舊賽程沿用原有規則。");
    sections.forEach((section, side) => {
      const runner = runners[side], horse = horses[runner], profile = profileFor(race, runner);
      selects[side].value = String(runner);
      for (const option of selects[side].options) option.disabled = Number(option.value) === runners[1 - side];
      section.style.setProperty("--silk", horse.color);
      const past = sameTripForm(history, race, runner);
      section.querySelector(".form-bet").hidden = race.phase !== "open";
      const pin = section.querySelector(".form-pin");
      const pinned = game.favourite === runnerId(race, runner);
      pin.hidden = !onPin;
      pin.textContent = pinned ? "★ 已設預設跟拍" : "☆ 設為預設跟拍";
      pin.setAttribute("aria-pressed", String(pinned));
      const rating = race.ratings?.[runner];
      const recent = rating ? (rating.form > 0 ? "+" : "") + rating.form + "%" : "";
      section.querySelector(".horse-form").innerHTML =
        `<div class="guide-jockey">${profile.jockey} · ${profile.age} 歲馬 · ${horse.number} 檔</div>
        <div class="guide-price"><strong>${odds(race, "win", [runner]).toFixed(1)}<small>×</small></strong><span>獨贏 · ${styles[runner]}</span></div>
        ${done ? breakdown(race, runner, history[0]) : ""}
        <dl><div><dt>當日狀態</dt><dd>${conditionLabel(race.condition?.[runner])}</dd></div>
        ${rating ? `<div><dt>本場適性</dt><dd>${rating.trip} / 100</dd></div><div><dt>近績加減</dt><dd>${recent}</dd></div>` : ""}</dl>
        ${ratingBars(profile)}
        <p class="runner-read">${runnerRead(race, runner)}</p>
        ${recentForm(game, runner)}
        <h3>${distanceLabel(courseLength(race))} 往績</h3>` + (past.length ?
          '<ul>' + past.map(entry => '<li><b>第 ' + entry.rank + ' 名 · ' + courseOval(entry).name + ' · ' + surfaceOf(entry).name + '</b><small>' +
            (Number.isFinite(entry.last400) ? '末 400 米 ' + entry.last400.toFixed(2) + ' 秒 · ' + sign(entry.gained) : '第 ' + entry.number + ' 場') +
            '</small></li>').join("") + '</ul>' : '<p>暫無同程賽果。</p>');
    });
  }
  render();
  return render;
}
