import { courseLength, courseOval } from "./course.js";
import { horses } from "./data.js";
import { conditionLabel, sameTripForm } from "./race-form.js";
import { odds, styles } from "./race.js";
import { distanceLabel } from "./race-distance.js";
import { surfaceOf } from "./turf-surface.js";

const sign = gain => gain > 0 ? "追前 " + gain + " 位" : gain < 0 ? "跌後 " + -gain + " 位" : "守住名次";

export function mountFormGuide(panel, readGame, first, onSelect) {
  panel.innerHTML = '<div class="horse-compare">' + [0, 1].map((_, i) =>
    '<section><label>比較馬匹 ' + (i + 1) + '<select></select></label><div class="horse-form"></div>' +
    '<button type="button" class="form-bet">帶入投注單</button></section>').join("") + '</div>';
  const sections = [...panel.querySelectorAll("section")];
  const selects = sections.map(section => section.querySelector("select"));
  const runners = [first, (first + 1) % horses.length];
  sections.forEach((section, side) => {
    selects[side].replaceChildren(...horses.map((horse, i) => new Option(horse.number + " 號 " + horse.name, i)));
    selects[side].onchange = () => {
      runners[side] = Number(selects[side].value);
      render();
    };
    section.querySelector("button").onclick = () => onSelect(runners[side]);
  });
  function render() {
    const { race, history } = readGame();
    sections.forEach((section, side) => {
      const runner = runners[side], horse = horses[runner];
      selects[side].value = String(runner);
      for (const option of selects[side].options) option.disabled = Number(option.value) === runners[1 - side];
      section.style.setProperty("--silk", horse.color);
      const past = sameTripForm(history, race, runner);
      section.querySelector("button").disabled = race.phase !== "open";
      section.querySelector(".horse-form").innerHTML = '<dl><div><dt>當日狀態</dt><dd>' +
        conditionLabel(race.condition?.[runner]) + '</dd></div><div><dt>跑法／檔位</dt><dd>' + styles[runner] +
        '／' + horse.number + ' 檔</dd></div><div><dt>獨贏賠率</dt><dd>' + odds(race, "win", [runner]).toFixed(1) +
        '×</dd></div></dl><h3>' + distanceLabel(courseLength(race)) + ' 近績</h3>' + (past.length ?
          '<ul>' + past.map(entry => '<li><b>第 ' + entry.rank + ' 名 · ' + courseOval(entry).name + ' · ' + surfaceOf(entry).name + '</b><small>' +
            (Number.isFinite(entry.last400) ? '末 400 米 ' + entry.last400.toFixed(2) + ' 秒 · ' + sign(entry.gained) : '第 ' + entry.number + ' 場') +
            '</small></li>').join("") + '</ul>' : '<p>暫無同程賽果。</p>');
    });
  }
  render();
  return render;
}
