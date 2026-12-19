import { analystPick, analystStandings, analystStyle, fit, tripAdvice } from "./analyst.js";
import { icon } from "./icons.js";
import { fieldOf } from "./roster.js";
import { meetNumber, meetRound, racesPerMeet } from "./meet.js";
import { odds, styles } from "./race.js";
import { conditionLabel } from "./race-form.js";
import { racePace } from "./race-pace.js";
import { metresForRace } from "./race-distance.js";

const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2,"0");
const analysts = { trip: "途程派", form: "近況派", odds: "熱門派" };
const criteria = {
  trip: "優先揀今場適性最高嘅馬",
  form: "先按今日狀態加近五場表現揀馬",
  odds: "優先揀賽前勝出機率最高嘅馬",
};
const outcome = (a,b) => a === b ? "打和" : a > b ? "勝出" : "落敗";
const bib = horse => '<b class="race-silk" style="--silk:' + horse.color + '">' + pad(horse.number) + '</b>';
const scoreline = ({player,opponent}) => '<span class="analyst-score">你 <b>' + player + '</b><i>–</i><b>' + opponent + '</b> 馬評員</span>';

function choice(horse, fact) {
  return bib(horse) + '<span><strong>' + horse.name + '</strong><small>' + fact + '</small></span>';
}

function reason(race, {runner,style}) {
  if (style === "form") return conditionLabel(race.condition?.[runner]);
  if (style === "odds") return odds(race,"win",[runner]).toFixed(1) + "×";
  return "適性 " + fit(race,runner);
}

export function analystBoard(game,day) {
  const score = analystStandings(game,day), style = analystStyle(day);
  const cells = score.rounds.map((leg, i) => {
    if (!leg) return '<span><small>R' + (i+1) + '</small>—</span>';
    const result = leg.myPoints === leg.theirPoints ? "和" : leg.myPoints > leg.theirPoints ? "勝" : "負";
    return '<span data-result="' + result + '"><small>R' + (i+1) + ' ' + result + '</small>' +
      leg.myPoints + '–' + leg.theirPoints + '</span>';
  }).join("");
  const note = score.complete && score.played ? "賽日" + outcome(score.player,score.opponent) : "已對決 " + score.played + " 場";
  return '<h3>' + note + scoreline(score) + '</h3><div class="analyst-legs">' + cells + '</div>' +
    '<p>馬評員今次用' + analysts[style] + '，' + criteria[style] + '。同分先揀熱門，再跟馬號。</p>' +
    '<p>各自每匹馬限用一次。同選一匹打和，跳過唔計分亦唔耗馬。六場後比較對決總分，唔涉及代幣。</p>';
}

// Keep the action buttons stable when the player previews different horses.
export function mountAnalyst({ choose, board, follow, review }) {
  const panel = $("analyst-open"), live = $("analyst-live"), result = $("analyst-result");
  const action = $("analyst-choose"), header = $("analyst-board");
  let entry, lastLive;
  header.onclick = board;
  action.onclick = () => {
    if (!entry) return;
    if (entry.reserved) board();
    else choose(entry.number, entry.selected, entry.next);
  };
  live.onclick = () => follow();

  function preview(game, focus, ready) {
    const { race } = game;
    const pick = analystPick(game);
    panel.hidden = race.phase !== "open" || !pick;
    entry = null;
    if (panel.hidden) return;
    const day = meetNumber(race.number), round = meetRound(race.number);
    const selected = game.meetPicks?.[race.number];
    const reserved = Object.keys(game.meetPicks ?? {}).map(Number)
      .find(n => n !== race.number && meetNumber(n) === day && game.meetPicks[n] === focus);
    const field = fieldOf(race), mine = field[focus];
    const active = focus === selected;
    entry = { number: race.number, selected, next: active ? null : focus, reserved };
    const score = analystStandings(game);
    header.innerHTML = icon("trophy") + '<strong>賽日對決</strong><small>' + round + ' / ' + racesPerMeet +
      '</small>' + scoreline(score) + icon("next");
    $("analyst-preview").innerHTML = choice(mine,styles[focus] + ' · 適性 ' + fit(race,focus));
    $("analyst-rival").innerHTML = choice(field[pick.runner],analysts[pick.style] + ' · ' + reason(race,pick));
    $("parade-caption").textContent = racePace(race).name + " · 獨贏賠率";
    const future = tripAdvice(game,focus);
    const n = pad(mine.number);
    let hint = future ? "留第 " + meetRound(future.number) + " 場 " + future.metres + " 米可達 " + future.rating
      : "每匹限用一次 · 開跑前可改";
    if (focus === pick.runner) hint = "同選打和 · 可改揀另一匹";
    if (selected != null && !active) hint = "已派 " + field[selected].name + " · 可改派";
    if (reserved) hint = "第 " + meetRound(reserved) + " 場" + (reserved < race.number ? "已用過" : "已預留") + " · 可揀其他馬";
    if (active) hint = "已派 " + mine.name + (focus === pick.runner ? " · 同選打和" : " · 開跑鎖定");
    $("analyst-hint").textContent = hint;
    action.disabled = !ready;
    action.textContent = reserved ? "睇心水卡" : active ? "收回 " + n : selected == null ? "免費派 " + n : "改派 " + n;
    action.setAttribute("aria-pressed", String(active));
    const rows = $("parade-field").children;
    for (let i=0;i<rows.length;i++) {
      rows[i].classList.toggle("is-entered",i === selected);
      rows[i].classList.toggle("is-rival",i === pick.runner);
    }
  }

  function show(game, focus, ready, replay) {
    const { race } = game;
    preview(game,focus,ready);
    const vs = race.versus;
    result.hidden = !!replay || race.phase !== "settled";
    live.hidden = !!replay || race.phase !== "running" || !vs;
    if (result.hidden) return;
    const score = analystStandings(game);
    const round = meetRound(race.number), leg = score.rounds[round-1];
    if (!leg && !(score.complete && score.played)) { result.hidden = true; return; }
    const field = fieldOf(race);
    const final = score.complete ? "賽日" + outcome(score.player, score.opponent) + " · 參加 " + score.played + " 場"
      : "本場" + outcome(leg.myPoints, leg.theirPoints);
    const next = score.complete ? "下個賽日重新選馬" : "下場 " + metresForRace(race.number+1) + " 米";
    result.innerHTML = '<button type="button" class="analyst-summary" aria-haspopup="dialog"><strong>' +
      final + '</strong>' + scoreline(score) + icon("next") + '</button><div class="analyst-comparison">' +
      (leg ? bib(field[leg.player]) + ' 第 ' + leg.mine + ' 名 +' + leg.myPoints + ' 分 <i>VS</i> ' +
      bib(field[leg.opponent]) + ' 第 ' + leg.theirs + ' 名 +' + leg.theirPoints + ' 分' : '尾場未派馬 · 雙方積分不變') + '</div>' +
      '<div class="analyst-foot"><span>' + next + '</span>' +
      (!leg ? '' : leg.player === leg.opponent ? '<span>同選打和</span>' : '<button type="button" id="analyst-review">' + icon("play") + ' 對決重播</button>') + '</div>';
    result.querySelector(".analyst-summary").onclick = board;
    if ($("analyst-review")) $("analyst-review").onclick = () => review(leg.player,leg.opponent);
  }

  function progress(race,frame,locked) {
    if (live.hidden || !frame || !race.versus) return;
    const { player, opponent } = race.versus;
    const a = frame.order.indexOf(player)+1, b = frame.order.indexOf(opponent)+1;
    const key = [race.number,a,b,locked,frame.t<0].join("/");
    if (lastLive === key) return;
    lastLive = key;
    const field = fieldOf(race);
    const rank = i => frame.t < 0 ? "待閘" : "第 " + i + " 位";
    const same = player === opponent;
    live.innerHTML = '<span>你</span>' + bib(field[player]) + rank(a) + (same ? ' · 同選打和' :
      ' <i>VS</i> ' + bib(field[opponent]) + rank(b)) +
      '<strong>' + (same ? "跟拍" : locked ? "解除鎖定" : "跟拍兩駒") + '</strong>';
  }
  return { preview,show,progress };
}
