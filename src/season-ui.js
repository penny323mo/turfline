import { icon, silk } from "./icons.js";
import { meetNumber, meetRound, racesPerMeet } from "./meet.js";
import { roster, seasonField, fieldOf } from "./roster.js";
import { bonusPoints, chooseDouble, chooseSeasonRunner, seasonBook, seasonComplete, seasonDays, seasonStandings } from "./season.js";
import { metresForRace } from "./race-distance.js";
import { paceForRace, racePace } from "./race-pace.js";
import { profileFor, tripRating } from "./runner-profile.js";
import { styles, startNextSeason } from "./race.js";

const pad = value => String(value).padStart(2, "0");
const missionLine = d => d.mission.label + " " + d.progress + "／" + d.mission.target + " 次 · " +
  (d.earned ? "已得 " : "達標 +") + bonusPoints + " 分";

function tactics(game, today, day) {
  const { race } = game;
  const { pick, rounds } = today;
  const locked = race.phase !== "open" || pick?.from < race.number;
  const spent = pick?.double && (pick.double < race.number || (pick.double === race.number && race.phase !== "open"));
  const field = fieldOf(race);
  const cards = field.map((horse, i) => {
    const profile = profileFor(race, i);
    const selected = i === pick?.runner;
    return `<button type="button" style="--silk:${horse.color}" data-lead="${i}"
      aria-pressed="${selected}" ${locked ? "disabled" : ""}>
      ${silk(horse.number)}<span><b>${horse.number}　${horse.name}</b>
      <small>${styles[i]} · ${profile.gate > profile.stamina ? "出閘 " + profile.gate : "耐力 " + profile.stamina}</small></span>
      ${selected ? icon("check") : ""}</button>`;
  }).join("");
  const doubles = rounds.map(({ number, double, rank, points }) => {
    const round = meetRound(number);
    const pace = paceForRace(round, day), metres = metresForRace(number);
    const available = pick && race.phase === "open" && number >= race.number && !spent;
    const fit = pick ? tripRating(profileFor(race, pick.runner), metres, pace) : null;
    return `<button type="button" data-double="${number}" aria-pressed="${double}" ${available ? "" : "disabled"}>
      <span>R${pad(round)}${double ? " · 2×" : ""}</span><b>${metres} 米</b>
      <small>${rank ? "第 " + rank + " 名 · +" + points : number < race.number || (number === race.number && race.phase === "settled")
        ? "未選" : racePace({ pace }).name + (fit ? " · 適性 " + fit : "")}</small></button>`;
  }).join("");
  const guidance = !pick && locked ? "今場已封盤，下一場開跑前可揀主力馬。" :
    !pick ? "主力馬由選定嗰場開始計分。每場按名次得 10、6、4、3、2、1 分。" :
    locked ? "主力馬已鎖定。今個賽日餘下場次都會計分。" : "開跑前可更換，之後鎖定至賽日結束。";
  return `<h3>01　揀今日主力馬 <em>${today.points} 分</em></h3>
    <p>${guidance}</p><div class="season-grid lead-grid">${cards}</div>
    <h3>02　指定雙倍場 <em>${spent ? "已鎖定" : pick?.double ? "R" + pad(meetRound(pick.double)) : "每日一次"}</em></h3>
    <p>${pick ? "雙倍場開跑前可以改選。只加倍主力積分，代幣派彩不變。" : "先選主力馬，再按途程同步速揀一場攞雙倍積分。"}</p>
    <div class="season-grid doubles-grid">${doubles}</div>
    <div class="season-mission">${icon("flag")} 今日任務　${missionLine(today)}</div>
    <button class="season-action" data-season-back>${pick ? "返回馬場 · 跟拍" + field[pick.runner].name : "返回馬場"}</button>`;
}

function standings(game, day) {
  const rows = seasonStandings(game);
  const days = Array.from({ length: seasonDays }, (_, i) => seasonField(i+1, game.season.number));
  return `<h3>全季馬匹排名 <em>24 匹</em></h3><p>每匹馬跑三個賽日。按積分、冠軍次數、亞軍次數排序，雙倍場只計入個人得分。</p>
  <table class="season-table"><thead><tr><th>排名</th><th>馬匹</th><th>出賽</th><th>冠</th><th>積分</th><th>賽日</th></tr></thead>
  <tbody>${rows.map(({ horse, id, starts, wins, points }, i) => {
    const active = game.race.field.includes(id);
    const next = days.findIndex((ids, j) => j+1 > day && ids.includes(id));
    return `<tr class="${active ? "on-card" : ""}"><td>${starts ? i+1 : "—"}</td>
      <th scope="row"><i style="background:${horse.color}"></i>${horse.name}</th>
      <td>${starts}</td><td>${wins}</td><td><b>${points}</b></td>
      <td>${active ? "今日" : next >= 0 ? "第 " + (next+1) + " 日" : "已完"}</td></tr>`;
  }).join("")}</tbody></table>`;
}

function career(game, book, day) {
  const ended = seasonComplete(game);
  const champion = ended && seasonStandings(game)[0];
  return `${ended ? `<div class="season-cup">${icon("trophy")} 全季冠軍　${champion.horse.name} · ${champion.points} 分</div>` : ""}
    <h3>馬迷成就 <em>${book.badges.filter(([, earned]) => earned).length}／${book.badges.length}</em></h3>
    <div class="season-badges">${book.badges.map(([name, earned]) =>
      `<span class="${earned ? "earned" : ""}">${earned ? "★" : "☆"} ${name}</span>`).join("")}</div>
    <p>主力馬勝出 ${book.wins} 場　·　完成 ${book.missions} 個賽日任務</p>
    <details class="badge-rules"><summary>點樣解鎖成就？</summary>
      <p>主力馬首次贏馬可得「初次報捷」，雙倍場勝出可得「雙倍頭馬」。同一日贏三場可得「帽子戲法」。完成六個賽日任務可得「任務達人」。每個賽日都選過主力馬，季尾可得「全季同行」。</p></details>
    <h3>賽季足跡 <em>${day}／${seasonDays} 日</em></h3>
    <div class="season-grid season-days">${book.days.map((d,i) =>
      `<div class="${day === i+1 ? "current" : ""}"><small>第 ${i+1} 日${d.earned ? "　★" : ""}</small>
      <b>${d.pick ? roster[d.pick.id].name : day > i ? "未選主力" : "未開跑"}</b><span>${d.points} 分</span></div>`).join("")}</div>
    ${game.season.records.length ? "<h3>歷屆成績</h3>" + game.season.records.slice().reverse().map(r =>
      `<p>第 ${r.number} 季 · ${r.title} · ${r.points} 分 · 冠軍 ${roster[r.champion].name} · ${r.badges.length} 枚章</p>`).join("") : ""}
    ${ended ? '<p>新一季會保留歷屆成績，重新編排賽程，重設今季賽績、積分同代幣。</p><button class="season-action" data-season-next>保存成績，開新一季</button>' : ""}`;
}

export function mountSeason(panel, getGame, dialog, act, focus) {
  const modal = document.getElementById("dialog");
  let tab = 0;
  const open = () => {
    tab = seasonComplete(getGame()) ? 2 : 0;
    dialog("賽季生涯", '<div id="season-guide"></div>');
    const guide = document.getElementById("season-guide");
    guide.onclick = async event => {
      const button = event.target.closest("button");
      if (!button || button.disabled) return;
      const data = button.dataset;
      if (data.tab != null) { tab = Number(data.tab); render(); }
      else if (data.lead != null) await act(g => chooseSeasonRunner(g, Number(data.lead)));
      else if (data.double != null) await act(g => chooseDouble(g, Number(data.double)));
      else if (data.seasonBack != null) {
        modal.close();
        const g = getGame(), pick = g.season.picks[meetNumber(g.race.number)];
        if (pick) focus(pick.runner);
      } else if (data.seasonNext != null && await act(g => startNextSeason(g))) modal.close();
    };
    render();
    modal.scrollTop = 0;
  };
  panel.onclick = open;
  function render() {
    const game = getGame(), book = seasonBook(game);
    const day = meetNumber(game.race.number), today = book.days[day-1], ended = seasonComplete(game);
    const pick = today.pick;
    const status = ended ? "全季完成" : pick ? roster[pick.id].name + (pick.double ? " · 雙倍 R" + pad(meetRound(pick.double)) : "") : "今日未選主力馬";
    const action = ended ? "賽季總結" : !pick && game.race.phase === "open" ? "揀主力馬" : "賽季部署";
    const score = book.level.name + " · " + book.points + " 分";
    panel.innerHTML = `<span class="season-emblem">${icon("trophy")}</span>
      <span class="season-intro"><strong>第 ${game.season.number} 季　賽日 ${pad(day)} / 12</strong>
      <span class="season-steps">${book.days.map((_, i) => `<i class="${i+1 < day || ended ? "past" : i+1 === day ? "now" : ""}"></i>`).join("")}</span></span>
      <span class="season-focus"><strong>${status}</strong><small>${missionLine(today)}</small></span>
      <span class="season-total">${score}</span><span class="season-link">${action} ${icon("arrow")}</span>`;
    const guide = document.getElementById("season-guide");
    if (!modal.open || !guide) return book.points;
    const key = document.activeElement?.closest("#season-guide button");
    const index = key && [...guide.querySelectorAll("button")].indexOf(key);
    guide.innerHTML = `<div class="season-head"><strong>${score}</strong><span>${book.next ? "距「" + book.next.name + "」" + (book.next.at-book.points) + " 分" : "最高級別"}</span></div>
      <nav aria-label="賽季分頁">${["第 " + day + " 日部署", "全季排名", "生涯紀錄"].map((label,i) =>
        `<button data-tab="${i}" aria-pressed="${tab === i}">${label}</button>`).join("")}</nav>
      ${tab === 0 ? tactics(game,today,day) : tab === 1 ? standings(game,day) : career(game,book,day)}`;
    if (key) guide.querySelectorAll("button")[index]?.focus({preventScroll:true});
    return book.points;
  }
  return { render, open };
}
