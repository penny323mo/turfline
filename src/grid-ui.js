import { boardResult, cupPosition, gridGoal, gridLines, gridPair, gridRoutes, planGrid } from "./grid-cup.js";
import { profileFor } from "./runner-profile.js";
import { fieldOf } from "./roster.js";
import { shutterLink } from "./shutter.js";
import { mountGridLive } from "./grid-live.js";

const $ = id => document.getElementById(id);
const tag = i => String(i + 1).padStart(2, "0");
const label = ["未佔領","你","對手"];
const empty = Array(9).fill(0);
const emblem = [1,2,0,0,1,2,2,0,1];

function board(cells, target, race) {
  const result = boardResult(cells);
  const marks = cells.map((team,i) => {
    const style = 'class="cup-mark" data-owner="' + team + '"';
    const mark = '<i aria-hidden="true"></i>';
    if (!race) return '<span ' + style + (i === target ? ' data-target' : '') + '>' + mark + '</span>';
    const pair = !team && gridPair(race,i).map(tag);
    const title = team ? label[team] : pair.join(" 對 ");
    return '<button type="button" data-cell="' + i + '" ' + style + ' aria-label="第 ' + (i+1) + ' 格，' +
      title + '"' + (team ? ' disabled' : ' aria-pressed="' + (i === target) + '"') + '>' +
      (team ? mark : '<b>' + (i+1) + '</b><small>' + pair.join("·") + '</small>') + '</button>';
  }).join("");
  const line = result?.line;
  const point = i => [17 + i%3*33, 17 + Math.floor(i/3)*33].join(",");
  const strike = line?.length ? '<svg aria-hidden="true" viewBox="0 0 100 100"><path d="M' +
    point(line[0]) + ' L' + point(line[2]) + '"/></svg>' : "";
  return '<span class="cup-grid"' + (race ? ' id="cup-board" role="group" aria-label="揀空格，細字係對賽馬號"' :
    ' role="img" aria-label="棋盤，' + cells.map((team,i) => (i + 1) + '格' + label[team]).join("，") + '"') +
    '>' + marks + strike + '</span>';
}

function scoreLine(cup) {
  return cup.wins + ' 勝 ' + cup.losses + ' 負　·　' + cup.streak + ' 連勝　·　最佳 ' + cup.best;
}

function horseCard(race,i) {
  const horse = fieldOf(race)[i], profile = profileFor(race,i);
  return '<button type="button" data-grid-runner="' + i + '" aria-pressed="false">' +
    '<strong><b style="--silk:' + horse.color + '">' + tag(i) + '</b>' + horse.name + '</strong>' +
    '<small>出閘 ' + profile.gate + '　加速 ' + profile.burst + '</small></button>';
}

const routesWon = cup => cup.collection?.filter(Boolean).length ?? 0;
const lineText = line => line.map(i => i + 1).join(" · ");

function album(cup, routes) {
  return '<div id="cup-album" hidden><strong>八線圖鑑　' + routesWon(cup) + ' / 8</strong>' +
    '<p>橫、直、斜都可以收集。揀一條線標記目標，實際連成邊條就計邊條。</p>' +
    '<div id="cup-routes">' + gridLines.map((line,id) => {
      const available = routes.some(route => route.id === id), count = cup.collection?.[id] ?? 0;
      const preview = empty.map((_,i) => line.includes(i) ? 1 : 0);
      const text = (count ? "已集 " + count : "未集") + (available ? "" : " · 已封");
      return '<button type="button" data-path="' + id + '" aria-label="' + lineText(line) + "，" + text + '"' +
        (available ? "" : " disabled") + '>' + board(preview) + '<strong>' + lineText(line) + '</strong><small>' + text + '</small></button>';
    }).join("") + '</div><p>兩場快攻 ' + (cup.quick ?? 0) + ' 次　·　兩場內連線勝出</p></div>';
}

function signature(race) {
  return [race.number,race.phase,race.grid?.cell,race.grid?.runner,race.grid?.route].join("/");
}

function openPlanner(game, dialog, commit) {
  const r = game.race, cup = cupPosition(game), routes = gridRoutes(cup);
  const previous = signature(r);
  const spaces = cup.cells.filter(cell => !cell).length;
  const rules = spaces === 1 ? "最後一格 · 頭 200 米決勝" :
    cup.shieldUsed ? "餘 600 米守格 · 今局已用盾" : spaces === 2 ? "餘 600 米守最後一格" :
    "搶格後可用盾叫陣，或留盾到餘 600 米守格";
  let goal = routes.find(route => route.id === r.grid?.route) ?? routes[0];
  let target = r.grid?.cell ?? gridGoal(cup,goal).cell, runner = r.grid?.runner;
  dialog("九格爭霸", '<div id="cup-planner">' +
    '<div class="cup-meta"><strong>第 ' + (cup.round+1) + ' 場</strong><span>' + cup.wins + ' 勝 ' + cup.losses +
    ' 負 · ' + cup.streak + ' 連勝</span><button id="cup-book" aria-controls="cup-album" aria-expanded="false"></button></div>' +
    album(cup,routes) + '<div class="cup-layout" id="cup-deploy"><div class="cup-map"><div class="cup-key"><b>○ 你</b><b>× 對手</b>連三格就贏</div>' +
    board(cup.cells,target,r) + '<p id="cup-hint"></p></div>' +
    '<div class="cup-play"><strong id="cup-target" role="status"></strong>' +
    '<p>揀格再揀馬。頭馬跑滿 200 米，兩駒之中跑前嗰邊搶到格。</p>' +
    '<div id="cup-horses" role="group" aria-label="出戰馬匹"></div>' +
    '<p class="cup-foot">' + rules + '</p>' +
    '<div class="cup-actions"><button id="cup-save">先佈陣</button><button id="cup-start">出戰開跑</button></div>' +
    (r.grid ? '<button id="cup-skip">今場休戰 · 保留棋局</button>' : '') +
    '<p id="cup-warning" role="alert"></p></div></div></div>');
  function select() {
    for (const button of $("cup-horses").children)
      button.setAttribute("aria-pressed",String(+button.dataset.gridRunner === runner));
    $("cup-save").disabled = $("cup-start").disabled = runner == null;
    $("cup-save").textContent = r.grid ? "改佈陣" : "先佈陣";
    $("cup-start").textContent = runner == null ? "請先揀馬" : "出戰開跑";
  }
  function draw() {
    const hint = gridGoal(cup,goal);
    $("cup-target").textContent = "第 " + (target+1) + " 格 · " + (hint.cell === target ? hint.tactic : "揀你嘅馬");
    const other = gridLines.find(row => row.includes(target) && row.every(i => i === target || cup.cells[i] === 1));
    $("cup-hint").textContent = other ? "可連 " + lineText(other) :
      goal ? "追線 " + lineText(goal.line) + (goal.count ? "　已集" : "　未集") : "所有線已封 · 鬥格數";
    for (const button of $("cup-board").children)
      button.toggleAttribute("data-goal",!!(other ?? goal?.line)?.includes(+button.dataset.cell));
    for (const button of $("cup-board").querySelectorAll("button:enabled"))
      button.setAttribute("aria-pressed",String(+button.dataset.cell === target));
    $("cup-horses").innerHTML = gridPair(r,target).map(i => horseCard(r,i)).join("");
    for (const b of $("cup-horses").children) b.onclick = () => { runner = +b.dataset.gridRunner; select(); };
    select();
  }
  function book(open) {
    $("dialog-title").textContent = open ? "八線圖鑑" : "九格爭霸";
    $("cup-book").setAttribute("aria-expanded",String(open));
    $("cup-book").textContent = open ? "返回佈陣" : "八線圖鑑 " + routesWon(cup) + "/8 ›";
    $("cup-album").hidden = !open;
    $("cup-deploy").hidden = open;
    for (const button of $("cup-routes").children)
      button.setAttribute("aria-pressed",String(+button.dataset.path === goal?.id));
  }
  book(false);
  $("cup-book").onclick = () => book($("cup-album").hidden);
  for (const button of $("cup-routes").children) button.onclick = () => {
    goal = routes.find(route => route.id === +button.dataset.path);
    target = gridGoal(cup,goal).cell;
    if (!gridPair(r,target).includes(runner)) runner = undefined;
    draw();
    book(false);
    $("cup-board").children[target].focus({ preventScroll:true });
  };
  for (const button of $("cup-board").querySelectorAll("button:enabled")) button.onclick = () => {
    target = +button.dataset.cell;
    if (!gridPair(r,target).includes(runner)) runner = undefined;
    draw();
  };
  async function save(run, skip = false) {
    const cell = skip ? null : target, chosen = runner;
    const planner = $("cup-planner");
    if (planner.inert) return;
    planner.inert = true;
    const ok = await commit(g => {
      if (signature(g.race) !== previous) throw Error("另一個分頁已更新佈陣，請關閉再揀。");
      planGrid(g,cell,chosen,goal?.id);
    },run,r.number,skip);
    if ($("cup-planner") !== planner) return;
    planner.inert = false;
    if (ok) $("dialog").close();
    else $("cup-warning").textContent = $("message").textContent || "未能佈陣，請再試。";
  }
  $("cup-save").onclick = () => save(false);
  $("cup-start").onclick = () => save(true);
  if ($("cup-skip")) $("cup-skip").onclick = () => save(false,true);
  draw();
}

function headline(cup) {
  const result = boardResult(cup.cells);
  if (result) return (result.winner === 1 ? "你" : "對手") + (result.line.length ? "連線勝出" : "多格勝出");
  return "九格爭霸 · 第 " + cup.round + " 場";
}

function moves(r) {
  const { grid } = r, { attack, target, guard, defence } = grid.result;
  const first = tag(grid.runner) + " 號" + (attack === 1 ? "搶到" : "失去") + "第 " + (grid.cell+1) + " 格";
  if (target == null) return [first,"搶格後已分勝負"];
  if (grid.call) return [first,tag(guard) + " 號叫陣" + (defence === 1 ? "贏" : "輸") + "第 " + (target+1) + " 格"];
  if (grid.counter) return [first,tag(guard) + " 號反攻" + (defence === 1 ? "贏" : "輸") +
    "第 " + (grid.cell+1) + "、" + (target+1) + " 格"];
  const second = (grid.guard == null ? "自動 " : "") + tag(guard) + " 號" +
    (defence === 1 ? "奪得" : defence === 2 ? "失去" : "護盾保住空格 ") + (target+1) + (defence ? " 格" : "");
  return [first,second];
}

export function mountGrid({ act, start, advance, dialog, refresh, follow, audio, unlock, review, preview, savedGame }) {
  const entry = $("cup-entry"), invite = $("cup-open"), finish = $("cup-finish");
  const live = mountGridLive({ act, refresh, follow, audio, board, preview });
  // Move the one recap button on very short screens, keeping the podium and
  // a paid ticket visible together in the track pane.
  const short = matchMedia("(min-width:520px) and (max-height:350px)");
  const compact = matchMedia("(max-width:519px) and (max-height:655px), (orientation:landscape) and (max-height:419px)");
  function positionRecap() {
    const header = short.matches || compact.matches && !!finish.querySelector("#cup-recap");
    const anchor = header ? document.querySelector(".race-tools") : $("analyst-result");
    if (finish.nextElementSibling !== anchor) anchor.before(finish);
  }
  short.addEventListener("change",positionRecap);
  compact.addEventListener("change",positionRecap);
  let game, available, request = false, earned;
  const planner = () => openPlanner(game,dialog,async (change,run,number,skip) => {
    if (run) return start(undefined,change,number);
    unlock();
    const ok = await act(change,skip ? "今場休戰，棋局已保留。" : "已佈陣，可以投注或直接開跑。",number);
    if (ok) audio.cue();
    return ok;
  });
  async function continueCup() {
    return advanceCup(game.race.number);
  }
  async function advanceCup(number) {
    if ($("dialog").open) $("dialog").close();
    if (await advance(number) && game.race.phase === "open") planner();
  }
  function recap() {
    const { race, gridCup: cup } = game, move = race.grid.result, result = boardResult(cup.cells);
    const [first,second] = moves(race);
    const rival = gridPair(race,race.grid.cell).find(i=>i!==race.grid.runner);
    const line = result?.line.length ? lineText(result.line) + " 連線" :
      result ? "滿盤計格數" : "下場建議第 " + (gridGoal(cup,gridRoutes(cup)[0]).cell+1) + " 格";
    const reward = [];
    if (move.earned?.length) reward.push("新線 +" + move.earned.length);
    if (result?.winner === 1 && result.line.length && cup.round === 2) reward.push("兩場快攻");
    reward.push("八線 " + routesWon(cup) + "/8");
    const opponent = move.pair?.find(i => i !== move.guard);
    let contest = '<div class="cup-leg"><b>' + second + '</b></div>';
    if (opponent != null) {
      const rank = i => tag(i) + " 第" + (race.settlement.order.indexOf(i)+1);
      const delta = Math.abs(race.plan[opponent].finish-race.plan[move.guard].finish);
      const gap = delta === 0 ? "同時過線" : "差" + (delta < .001 ? "不足0.001" : delta.toFixed(3)) + "秒";
      contest = '<button type="button" class="cup-leg" id="cup-review"><span><small>' +
        rank(move.guard) + ' · ' + rank(opponent) + ' · ' + gap + '</small><b>' + second +
        '</b></span><strong>重溫 ›</strong></button>';
    }
    const resource = race.grid.call ? "用盾改攻第 " + (move.target+1) + " 格 · 原第 " + (move.from+1) + " 格留空" :
      race.grid.counter ? "已押盾反攻 · 今局無盾" : cup.shieldUsed ? "護盾已用" : "護盾尚餘一次";
    const target = opponent == null ? race.grid.runner : move.guard;
    const link = savedGame() && shutterLink(race,target,opponent ?? rival);
    dialog("九格戰報",'<div id="cup-summary"><div class="cup-meta">' + scoreLine(cup) + '</div>' +
      '<div class="cup-layout"><div class="cup-map"><div class="cup-key"><b>○ 你</b><b>× 對手</b></div>' +
      board(cup.cells) + '<p class="cup-reward">' + reward.join(" · ") + '</p></div><div class="cup-play"><strong>' + headline(cup) + '</strong><p>' + line +
      '</p><div class="cup-leg"><small>頭 200 米 · 對手 ' + tag(rival) + ' 號</small><b>' + first + '</b></div>' +
      contest + '<p>' + resource + '</p>' +
      '<div class="cup-end">' + (link ? '<a id="cup-shutter">影 ' + tag(target) + ' 號壓線</a>' : '') +
      '<button id="cup-continue">' + (result ? "新一局" : "下一場佈陣") + '　→</button></div></div></div></div>');
    if (link) $("cup-shutter").href = link;
    $("cup-summary").dataset.race = race.number;
    if (opponent != null) $("cup-review").onclick = () => {
      if (game.race.number !== race.number || game.race.phase !== "settled") return;
      $("dialog").close();
      review(move.guard,opponent);
    };
    $("cup-continue").onclick = () => advanceCup(race.number);
  }
  entry.onclick = () => {
    request = true;
    $("enter-race").click();
    if (available) show(game, true, null);
  };
  invite.onclick = planner;
  function show(current, ready, replay) {
    game = current;
    available = ready;
    const { race: r, gridCup: cup } = game, grid = r.grid, open = r.phase === "open", done = r.phase === "settled";
    const won = cup && boardResult(cup.cells), active = cup && !won;
    const message = active ? "第 " + (cup.round+1) + " 場 · " + (cup.shieldUsed ? "護盾已用" : "護盾 ×1") :
      cup ? "八線 " + routesWon(cup) + "/8 · 快攻 " + (cup.quick ?? 0) + " 次" : "揀馬搶格 · 連成一線";
    entry.hidden = !open && !done && !grid;
    entry.querySelector(".cup-badge").innerHTML = board(active ? cup.cells : emblem);
    $("cup-entry-info").textContent = done ? grid ? "查看戰報 · " + headline(cup) : "下場出戰" : open ? message : "返回直播";
    invite.hidden = !open;
    invite.disabled = !ready;
    if (open) {
      invite.toggleAttribute("data-planned",!!grid);
      invite.dataset.short = grid ? "九格 " + tag(grid.runner) : "九格爭霸";
      invite.setAttribute("aria-label",grid ? "九格爭霸，" + tag(grid.runner) + " 號搶第 " + (grid.cell+1) + " 格，改佈陣" :
        "九格爭霸，" + message + "，揀格出戰");
      invite.innerHTML = board(active ? cup.cells : empty,grid?.cell ?? (!active ? 4 : undefined)) +
      '<span><strong>九格爭霸</strong><small>' + (grid ? tag(grid.runner) + ' 號搶第 ' + (grid.cell+1) + ' 格' : message) +
      '</small></span><b>' + (grid ? "改佈陣" : active ? "續局" : "揀格出戰") + ' ›</b>';
    }
    finish.hidden = !done || !!replay;
    if (!finish.hidden) {
      finish.innerHTML = grid ?
        '<button id="cup-recap" aria-haspopup="dialog">' + board(cup.cells) +
        '<span><strong>' + headline(cup) + '</strong><small>' + moves(r).join(" · ") + '</small></span><b>戰報 ›</b></button>' :
        '<button id="cup-next">' + board(active ? cup.cells : emblem) + '<span><strong>九格爭霸</strong><small>' +
        message + '</small></span><b>' + (active ? "下場續局" : "下場出戰") + ' ›</b></button>';
      positionRecap();
      finish.firstElementChild.disabled = !ready;
      finish.firstElementChild.onclick = grid ? recap : continueCup;
      if (grid && won && earned === r.number && document.body.dataset.screen === "race") {
        audio.grid(won.winner === 1 ? "victory" : "loss");
        earned = undefined;
      }
    }
    const recapPanel = $("cup-summary");
    if (recapPanel && $("dialog").open && (!done || +recapPanel.dataset.race !== r.number)) $("dialog").close();
    if (!open && $("dialog").open && $("cup-planner") && !$("cup-planner").inert) $("dialog").close();
    if (r.phase === "running" && grid) earned = r.number;
    if (request && ready) {
      request = false;
      if (document.body.dataset.screen !== "race" || replay) return;
      if (open) planner();
      else if (done && grid) recap();
      else if (done) continueCup();
    }
  }
  return { show, live, continueCup };
}
