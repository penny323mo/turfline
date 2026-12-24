import { mountShell, preferredView } from "./game-shell.js";
import { mountGrid } from "./grid-ui.js";
import { boardResult } from "./grid-cup.js";
import { horses as classicHorses, cameras } from "./data.js";
import { fieldOf, runnerId, startsFor } from "./roster.js";
import { dayScore, seasonComplete } from "./season.js";
import { mountSeason } from "./season-ui.js";
import { mountPodiumSlip, mountPodiumWatch, podiumVerdict, replaceRunner } from "./podium-ui.js";
import { mountTicketWatch } from "./ticket-watch-ui.js";
import { finishCard, frontPair } from "./on-air.js";
import { duplicateIds, postReviewed } from "./ticket-watch.js";
import { lightForRace, lightNames } from "./race-light.js";
import { version } from "../package.json";
import { courseLength, courseOval, courseStart } from "./course.js";
import { cameraShot, chaseRival, liveCameras, raceShot, readView, saveView, straightBattle } from "./broadcast.js";
import { createCourseInset, createRadar } from "./radar.js";
import { icon, silk } from "./icons.js";
import {
  newGame,
  newSeasonGame,
  newBudgetGame,
  budgetComplete,
  matchComplete,
  fixedWallet,
  restartBudget,
  BUDGET_START,
  BUDGET_GOAL,
  markets,
  twoRunnerMarket,
  podiumMarket,
  podiumScore,
  styles,
  odds,
  returns,
  cancel,
  start,
  changeSpeed,
  playbackSpeed,
  setStraightAssist,
  elapsed,
  distance,
  runOutEnd,
  stopDistance,
  snapshot,
  snapshotAt,
  lockBendPick,
  lockLatePick,
  lockDuel,
  settle,
  next,
  refill,
  GATE_OPEN_SECONDS,
  LENGTH,
} from "./race.js";
import { openGameSave } from "./game-save.js";
import { soundControls } from "./sound-controls.js";
import { rightLead } from "./gallop-lead.js";
import { finishReplay } from "./replay.js";
import { reviewBattle } from "./battle-review.js";
import { mountBattleReview } from "./battle-review-ui.js";
import { checkpoints, raceMoments } from "./race-moments.js";
import { createRaceReport } from "./race-report.js";
import { availableMeets, meetNumber, meetRound, meetStandings, playerCard, pointsByRank, racesPerMeet, selectMeetRunner } from "./meet.js";
import { mountMeetCard } from "./meet-card.js";
import { analystBoard, mountAnalyst } from "./analyst-ui.js";
import { mountBroadcast } from "./on-air-ui.js";
import { raceTurningPoint } from "./wire-recap.js";
import { racePace } from "./race-pace.js";
import { distanceLabel, suitedRunners } from "./race-distance.js";
import { createLatePick, describeLatePick } from "./late-pick-ui.js";
import { mountFinishDuel, duelBoard, duelMargin } from "./finish-duel-ui.js";
import { mountRelay, relayBoard, relaySummary } from "./relay-ui.js";
import { relayNames } from "./relay.js";
import { latePickForm, trendSeconds } from "./late-pick.js";
import { createLiveCommentary } from "./live-commentary.js";
import { challengeDay, newChallenge, startChallenge } from "./challenge.js";
import { makeMatchCode, newMatch, nextMatch, readMatchResult, startMatch, validMatch } from "./friend-match.js";
import { mountFriendMatch } from "./match-ui.js";
import { mountFormGuide, runnerRead } from "./form-guide-ui.js";
import { copyGameLink } from "./share-link.js";
import { activeCarry, canChooseCarry, carryLeg, currentCarry } from "./carry-ticket.js";
import { describeCarry, mountCarry } from "./carry-ui.js";
import { surfaceOf } from "./turf-surface.js";

const $ = (id) => document.getElementById(id);
let horses = classicHorses;
const address = new URL(location.href);
const challengeValue = address.searchParams.get("challenge");
const challenge = challengeDay(challengeValue);
const matchValue = address.searchParams.get("match");
const match = challenge ? null : matchValue === "new" ? makeMatchCode() : validMatch(matchValue) ? matchValue : null;
const budget = !challenge && !match && address.searchParams.get("mode") === "budget";
const season = !challenge && !match && address.searchParams.get("mode") === "season";
if (!challenge && !match && !budget) {
  $("market-tabs").classList.add("with-podium");
  for (const tab of $("market-tabs").children) tab.hidden = false;
}
const showMeetTools = !challenge && !match;
const predictionUnit = challenge || budget || match ? "分" : "枚";
const renderCarry = !challenge && !budget && !match && !season ? mountCarry($("carry-ticket"), act) : null;
let renderMatch;
if (season) {
  document.body.dataset.mode = "season";
  $("season-panel").hidden = false;
  document.title = "Turfline ｜ 賽季生涯";
} else if (challenge) {
  if (challengeValue === "daily") {
    address.searchParams.set("challenge", challenge);
    history.replaceState(history.state, "", address);
  }
  document.body.dataset.mode = "challenge";
  $("challenge-date").textContent = challenge + " · 澳門時間";
  $("challenge-card").hidden = false;
  $("slip-heading").closest("aside").setAttribute("aria-label", "直路挑戰玩法");
  document.title = "Turfline ｜ 每日直路挑戰";
} else if (budget) {
  document.body.dataset.mode = "budget";
  $("budget-panel").hidden = false;
  $("budget-rules").textContent = BUDGET_START + " 枚起步 · 六場內無補充 · 競猜獨立計分";
  document.title = "Turfline ｜ 六場限額挑戰";
} else if (match) {
  if (matchValue === "new") {
    address.search = "?match=" + match;
    history.replaceState(history.state, "", address);
  }
  document.body.dataset.mode = "match";
  $("meet-button").hidden = true;
  const received = address.searchParams.get("result");
  const opponent = readMatchResult(received, match);
  renderMatch = mountFriendMatch(match, opponent, received !== null && !opponent);
  document.title = "Turfline ｜ 三場好友對戰";
}
const pad = (n) => String(n).padStart(2, "0");
const format = (n) => n.toLocaleString("zh-HK");
const time = (t) =>
  Math.floor(t / 60) +
  ":" +
  Math.floor(t % 60)
    .toString()
    .padStart(2, "0") +
  "." +
  Math.floor((t % 1) * 100)
    .toString()
    .padStart(2, "0");
function finishTime(seconds) {
  const ms = Math.round(seconds*1000);
  return Math.floor(ms/60000) + ":" + pad(Math.floor(ms/1000)%60) + "." + String(ms%1000).padStart(3,"0");
}
const marketHints = {
  win: "選中第一名馬匹",
  place: "選中頭兩名其中一匹",
  pair: "選中頭兩名馬匹，次序不限",
  exacta: "揀中頭馬同第二名，兩匹次序都要啱",
  trio: "揀中頭三匹，次序不限",
  trifecta: "順序揀中第一、第二同第三名",
};
const picksText = ({ picks, market }, field = horses) =>
  picks.map((i) => field[i].number + " " + field[i].name).join(market === "exacta" || market === "trifecta" ? " → " : " ＋ ");
function ticketFinish(ticket, order) {
  const ranks = ticket.picks.map(i => horses[i].number + " 號第 " + (order.indexOf(i) + 1) + " 名").join(" · ");
  return podiumMarket(ticket.market) ? podiumVerdict(podiumScore(ticket, order), true) + " ｜ " + ranks : ranks;
}
let noticeTimer;
const status = (msg) => {
  const notice = $("message");
  clearTimeout(noticeTimer);
  notice.hidden = !msg;
  notice.textContent = msg;
  if (msg) noticeTimer = setTimeout(() => { notice.hidden = true; }, 3500);
};
const finishCam = { id: "line", name: "終點定鏡", en: "FINISH LINE" };
const raceCameras = [...cameras, finishCam, ...liveCameras.slice(cameras.length)];
const initialView = challenge ? { horse: 0, cam: "pack" } : preferredView(readView(season));
let game = season ? newSeasonGame() : match ? newMatch(match) : budget ? newBudgetGame() : newGame(),
  save,
  stage,
  stageOval,
  market = "win",
  busy = false,
  ready = false,
  settling = false,
  lastOrder = "",
  lastPhase = "",
  lastBell = "",
  forceMap = false,
  straightLock = null,
  pausedCallPair = null,
  cupDefence = null,
  replay = null,
  previousView = null;
const lightPicker = $("race-light");
try {
  const saved = sessionStorage.getItem("turfline.light");
  lightPicker.value = Object.hasOwn(lightNames, saved) ? saved : "auto";
} catch { /* Storage is optional. */ }
function showLight() {
  const number = game.race.number;
  lightPicker.options[0].textContent = "自動 · " + lightNames[lightForRace(number)];
  $("light-picker").dataset.light = lightForRace(number, lightPicker.value);
}
lightPicker.addEventListener("change", () => {
  try { sessionStorage.setItem("turfline.light", lightPicker.value); } catch { /* Keep the tab override. */ }
  showLight();
  stage?.cut();
});
function reviewWinningMove() {
  if (replay || game.race.phase !== "settled") return;
  const move = raceTurningPoint(game.race)?.move;
  if (move) beginReplay("battle",0,move);
}
const winningMove = document.createElement("button");
winningMove.type = "button";
winningMove.id = "winning-move";
winningMove.onclick = reviewWinningMove;
function showWinningMove(move) {
  if (!move) return winningMove.remove();
  const winner = horses[move.runner], rival = horses[move.rival], metres = Math.round(move.left);
  const where = metres ? "餘 " + metres + " 米" : "壓線前";
  winningMove.setAttribute("aria-label", "重溫反超，" + where + "，" +
    pad(winner.number) + " 號" + winner.name + "超越 " + pad(rival.number) + " 號" + rival.name);
  const bib = horse => '<b style="--silk:' + horse.color + '">' + pad(horse.number) + '</b>';
  winningMove.innerHTML = "<strong>重溫反超</strong><small>" + bib(winner) + "超" +
    bib(rival) + "<span>" + (metres ? "餘" + metres + "m" : where) + "</span></small>";
  $("watch-replay").after(winningMove);
}
const liveTV = mountBroadcast({
  time: finishTime, predictionUnit, reviewMove:reviewWinningMove,
  cut: () => stage?.cut(),
  switchFront() {
    if (game.race.phase !== "running" || replay) return;
    const frame = snapshot(game.race);
    if (straightLock?.front) returnFromFront();
    else if (frame.remaining && frame.remaining <= 200) {
      const {selected,cam,ticketId} = cameraState;
      followFront(frame,{selected,cam,ticketId,lock:straightLock});
    }
    tick();
  },
  review: () => {
    if (replay || game.race.phase !== "settled") return;
    beginReplay();
    reviewCrossing(game.race.settlement.order[0]);
  },
});
const cameraState = {
  selected: initialView.horse,
  cam: initialView.cam,
  ticketId: initialView.ticket,
  get watchedTicket() {
    if (this.cam !== "duel" || !this.ticketId) return undefined;
    const ticket = game.race.tickets.find(t => t.id === this.ticketId);
    return twoRunnerMarket(ticket?.market) && ticket.picks[0] === this.selected ? ticket : undefined;
  },
  get ticketPartner() {
    if (straightLock) return straightLock.rival;
    if (this.cam === "duel" && replay?.battle) return replay.battle.rival;
    if (this.watchedTicket) return this.watchedTicket.picks[1];
    const pick = game.race.duel;
    if (this.cam !== "duel" || !pick || (replay && replay.scope !== "duel")) return undefined;
    if (this.selected === pick.runner) return pick.rival;
    if (this.selected === pick.rival) return pick.runner;
  },
  onShot: showShot,
  onPick: (runner) => updateCamera(runner),
  time: 0.8,
  paused: false,
  visible: true,
  get finishReview() {
    if (!replay || replay.playing || replay.scope === "moment" || this.cam !== "line") return null;
    const crossing = replay.crossing(this.selected);
    return crossing && Math.abs(replay.position()-crossing.time) < 0.000001 ? crossing : null;
  },
  get studyMode() { return replay?.scope === "stride"; },
  get openingReplay() { return replay?.scope === "opening"; },
  get fieldReplay() { return this.openingReplay || replay?.scope === "full"; },
  get battleFreeze() {
    if (liveTV.photo && !replay) return true;
    const battle = replay?.battle;
    if (!battle || this.cam !== "duel" || replay.playing) return false;
    const t = replay.position();
    return t === battle.event || t === battle.to;
  },
  get studyHoof() {
    if (replay?.scope !== "stride" || replay.playing) return null;
    return replay.footsteps(this.selected).current?.hoof ?? null;
  },
  speed: 1,
  get field() { return horses; },
  get oval() { return courseOval(game.race); },
  get light() { return lightForRace(game.race.number, lightPicker.value); },
  get wet() { return surfaceOf(game.race).id === "wet"; },
  get reducedMotion() { return !liveTV.animate(); },
  get onAirPhoto() { return !!liveTV.photo && !replay; },
  get parade() { return game.race.phase === "open"; },
  get paradeTime() { return Date.now() / 1000; },
  get staticPose() {
    return replay ? !replay.playing : !!liveTV.photo ||
      (game.race.phase === "settled" && elapsed(game.race) >= runOutEnd(game.race));
  },
  courseFrame() {
    if (game.race.phase === "open") return null;
    const photo = !replay && liveTV.photo;
    const frame = replay ? snapshotAt(game.race, replay.position())
      : photo ? snapshotAt(game.race, photo.time) : snapshot(game.race);
    frame.start = courseStart(game.race);
    frame.oval = this.oval;
    frame.plan = game.race.plan;
    if (photo) frame.battle = { tight:true, rival:photo.rival };
    else if (straightLock?.front || straightLock?.preview) frame.battle = { tight:true, rival:straightLock.rival };
    else if (this.cam === "auto") {
      // Use the current matchup only while the decision covers the broadcast.
      // Keep the selected horse and all deliberate lens choices intact.
      const pair = !replay && frame.remaining > 300 && frame.remaining <= 600 &&
        cupDefence?.includes(this.selected) && !$("stage").classList.contains("cinema");
      frame.battle = pair ? { tight:true, rival:cupDefence.find(i => i !== this.selected) }
        : straightBattle(game.race, frame, this.selected);
    }
    frame.speeds = game.race.plan.map((runner, i) => (frame.ds[i] - distance(runner, frame.t - 0.05)) / 0.05);
    frame.stops = game.race.plan.map(stopDistance);
    return frame;
  },
};
const mapCanvas = $("race-map");
const paintMap = createRadar(mapCanvas, runner => updateCamera(runner));
const paintInset = createCourseInset($("course-inset"));
const savedGame = () => !!save && !save.temporary && !saveOutdated;
const battleReview = mountBattleReview(season ? "season" : budget ? "budget" : challenge ? "challenge" : match ? "match" : "player", () => {
  beginReplay("battle");
  if (!$("stage").contains($("replay-deck"))) $("stage").scrollIntoView({ block: "start" });
}, savedGame);
const showLiveCommentary = createLiveCommentary((runner, pair) => {
  if (pair) followPair(pair);
  else updateCamera(runner, cameraState.cam === "pack" ? "duel" : cameraState.cam, null);
  $("stage").focus({ preventScroll: true });
}, (runner, rival) => {
  if (game.race.phase !== "running" || replay || runner !== cameraState.selected) return;
  if (straightLock?.front) returnFromFront();
  else if (straightLock) updateCamera(runner, straightLock.cam, null);
  else if (cameraState.ticketPartner === undefined) {
    battleReview.remember(game.race, runner, rival);
    updateCamera(runner, "duel", null, { rival, cam: cameraState.cam, race: game.race.number });
  }
  tick();
}, (event, left) => {
  if (event.pass && left <= 200) liveTV.overtake(event.pass);
  audio.announce(event, cameraState.speed, left);
});
const { audio, unlock } = soundControls(syncSound, status);
const showLatePick = createLatePick(async (runner, reward, bend) => {
  if (!ready || busy) return "";
  const lock = bend ? lockBendPick : lockLatePick;
  if (await act(g => lock(g, runner, reward))) {
    audio.cue();
    updateCamera(runner, challenge && cameraState.cam === "pack" ? "duel" : cameraState.cam, null);
    $("stage").focus({ preventScroll: true });
    return "";
  }
  return $("message").textContent;
}, predictionUnit, !challenge);
const showDuel = showMeetTools && !budget ? mountFinishDuel(async runner => {
  if (!ready || busy || replay) return "";
  if (!await act(g => lockDuel(g, runner))) return $("message").textContent;
  audio.cue();
  updateCamera(runner, "duel", null);
  $("stage").focus({ preventScroll: true });
  return "";
}) : null;
const showRelay = showDuel && mountRelay(act, runner => {
  updateCamera(runner, cameraState.cam === "pack" ? "track" : cameraState.cam, null);
}, index => {
  if (replay) playScope("relay", false, index);
  else beginReplay("relay", index);
  $("stage").scrollIntoView({ block: "nearest" });
}, tick);
const showRaceReport = createRaceReport(index => {
  if (game.race.phase !== "settled") return;
  if (replay) playScope("moment", false, index);
  else beginReplay("moment", index);
  if (!$("stage").contains($("replay-deck"))) $("stage").scrollIntoView({ block: "nearest" });
}, finishTime);
function reviewPair(runner, rival) {
  if (!replay && battleReview.choose(game.race, runner, rival)) beginReplay("battle");
}
const analyst = showMeetTools && !budget && !season ? mountAnalyst({
  board: () => showMeet(null, true),
  choose: async (number, selected, next) => {
    unlock();
    const accepted = await act(g => {
      if (g.meetPicks?.[number] !== selected) throw Error("心水卡已更新，請重新選擇。");
      selectMeetRunner(g, next, number);
    }, next == null ? "已收回今場心水。" : "已派 " + horses[next].name + " 對決，開跑前可改。", number);
    if (accepted) audio.cue();
  },
  follow: () => {
    const race = game.race;
    if (replay || race.phase !== "running" || !race.versus) return;
    const { player, opponent } = race.versus;
    if (player === opponent) updateCamera(player, "auto", null);
    else if (straightLock?.analyst) updateCamera(player, straightLock.cam, null);
    else {
      battleReview.remember(race, player, opponent);
      updateCamera(player, "duel", null, {
        rival: opponent, cam: straightLock?.cam ?? cameraState.cam, race: race.number, analyst: true,
      });
    }
    tick();
  },
  review: reviewPair,
}) : null;
// Opening the call board borrows an unpinned automatic camera. A manual
// change clears this lock, so closing the board cannot undo that choice.
function previewGridPair(pair, opening = false) {
  const home = straightLock?.preview;
  if (!pair) {
    pausedCallPair = null;
    if (home) updateCamera(home.horse,"auto",home.ticket,null,false);
    return;
  }
  if (replay || forceMap || cameraState.cam !== "auto" || (!home && (!opening || straightLock)) ||
      $("stage").classList.contains("cinema")) return;
  const preview = home ?? { horse:cameraState.selected, ticket:cameraState.ticketId };
  const runner = pair.includes(preview.horse) ? preview.horse : pair[0];
  const rival = pair.find(i=>i!==runner);
  if (home && runner === cameraState.selected && straightLock.rival === rival) return;
  updateCamera(runner,"auto",null,{ preview, rival, cam:"auto", race:game.race.number },false);
}
const gridCup = analyst && mountGrid({
  act, dialog, unlock, audio, start: startWatching, refresh: tick, review: reviewPair, preview:previewGridPair, savedGame,
  advance: number => act(next, "新一場已開放投注。", number),
  follow: (player, rival, retarget = false) => {
    if (!game.race.grid || replay || game.race.phase !== "running") return;
    if (straightLock?.grid && !retarget) updateCamera(player, straightLock.cam, null);
    else updateCamera(player, "duel", null, {
      runner: player, rival, cam: straightLock?.cam ?? cameraState.cam, race: game.race.number, grid: true,
    });
    if (!retarget) tick();
  },
});
new ResizeObserver(() => drawRadar()).observe(mapCanvas);
new ResizeObserver(() => {
  const deck = $("replay-deck");
  if (!deck.hidden) {
    $("stage").style.setProperty("--replay-height",deck.offsetHeight + "px");
    if (cameraState.studyMode || cameraState.fieldReplay) stage?.cut();
  }
}).observe($("replay-deck"));
document.querySelectorAll("[data-icon]").forEach((el) => {
  el.outerHTML = icon(el.dataset.icon);
});
const seasonUI = season && mountSeason($("season-panel"), () => game, dialog, act, runner => {
  updateCamera(runner, cameraState.cam, null);
  $("stage").scrollIntoView({ block: "nearest" });
});
const options = horses
  .map(
    (h, i) =>
      '<option value="' +
      i +
      '">' +
      pad(h.number) +
      "　" +
      h.name +
      "</option>",
  )
  .join("");
for (const key of ["pick", "second", "fs-horse"]) $(key).innerHTML = options;
$("second").value = "1";
let third = 2;
function setPodiumPicks(picks) {
  $("pick").value = String(picks[0]);
  $("second").value = String(picks[1]);
  third = picks[2];
  pickMarket(market);
}
const showPodiumSlip = mountPodiumSlip(setPodiumPicks);
const podiumWatch = mountPodiumWatch(runner =>
  updateCamera(runner, cameraState.cam === "pack" ? "track" : cameraState.cam, null),
  ticket => ticketWatch.select(ticket));
const ticketWatch = mountTicketWatch({
  selectPodium: id => podiumWatch.select(id),
  follow(ticket, runner) {
    if (twoRunnerMarket(ticket.market)) followPair(ticket);
    else updateCamera(runner, cameraState.cam === "pack" ? "track" : cameraState.cam, null);
    shell.pane("track");
    tick();
  },
  review: reviewPair,
});
const pairPrices = horses.map(horse => {
  const button = document.createElement("button");
  button.type = "button";
  button.innerHTML = '<span>' + pad(horse.number) + ' ' + horse.name + '</span><b></b>';
  button.onclick = () => {
    $("second").value = String(horse.number - 1);
    pickMarket(market);
  };
  $("pair-prices").append(button);
  return button;
});
$("fs-camera").innerHTML = raceCameras
  .map((c) => '<option value="' + c.id + '">' + c.name + "</option>")
  .join("");
$("camera-switch").innerHTML = liveCameras
  .map(
    (c, i) =>
      '<button type="button" data-cam="' +
      c.id +
      '" title="快捷鍵 ' +
      (i + 1) +
      "　" +
      c.name + (c.id === "pack" ? "（點馬可跟拍）" : "") +
      '">' +
      icon(c.icon) +
      c.name +
      "</button>",
  )
  .join("");
const quickFocus = document.createElement("select");
quickFocus.className = "quick-focus";
quickFocus.setAttribute("aria-label", "直播焦點馬匹");
quickFocus.innerHTML = options;
$("audio-controls").before(quickFocus);
const paradeButtons = horses.map((horse, runner) => {
  const button = document.createElement("button");
  button.type = "button";
  button.style.setProperty("--silk", horse.color);
  button.innerHTML = silk(horse.number) + '<b>' + pad(horse.number) +
    '</b><span>' + horse.name + '</span><small></small>';
  button.onclick = () => {
    unlock();
    updateCamera(runner);
  };
  $("parade-field").append(button);
  return button;
});
const orderButtons = horses.map((horse, i) => {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.runner = String(i);
  button.style.setProperty("--silk", horse.color);
  button.innerHTML = '<span class="order-place"></span><b>' + pad(horse.number) + "</b>";
  button.onclick = () => updateCamera(i);
  $("order-runners").append(button);
  return button;
});
let lastStrip = "";
function showOrder(order, label) {
  const signature = label + order.join("");
  if (signature === lastStrip) return;
  lastStrip = signature;
  $("order-kind").textContent = label;
  const focused = document.activeElement;
  const runners = $("order-runners");
  order.forEach((i, rank) => {
    const button = orderButtons[i];
    button.firstElementChild.textContent = String(rank + 1);
    button.setAttribute("aria-label", label + "第 " + (rank + 1) + "，" + horses[i].number + " 號" + horses[i].name + "，跟拍");
    button.title = horses[i].name;
    if (runners.children[rank] !== button) runners.insertBefore(button, runners.children[rank]);
  });
  if (orderButtons.includes(focused) && document.activeElement !== focused)
    focused.focus({ preventScroll: true });
}
function showShot(shot) {
  const i = raceCameras.findIndex((c) => c.id === shot);
  const mapActive = forceMap || cameraState.cam === "radar";
  cameraState.visible = !mapActive;
  mapCanvas.hidden = !mapActive;
  if (mapActive) $("tracking-mark").hidden = true;
  $("stage").dataset.shot = mapActive ? "radar" : shot;
  $("cam-label").textContent = mapActive ? "2D　/　RACE RADAR"
    : (cameraState.cam === "auto" ? "導播" : "CAM " + pad(i + 1)) + "　/　" + raceCameras[i].en;
}
function followFront(frame,front) {
  const [focus,rival] = frontPair(frame.order,cameraState.selected);
  if (straightLock?.front && focus === cameraState.selected && straightLock.rival === rival) return;
  const camera = forceMap || front.cam === "radar" ? "radar" : "auto";
  updateCamera(focus,camera,null,{front,cam:front.cam,rival,race:game.race.number});
}
function returnFromFront() {
  const {front,race} = straightLock;
  const restoreLock = game.race.number === race && game.race.phase === "running" && front.lock;
  const cam = !restoreLock && front.lock ? front.lock.cam : front.cam;
  updateCamera(front.selected,cam,front.ticketId,restoreLock || null,false);
}
function updateCamera(horse = cameraState.selected, cam = cameraState.cam,
  ticketId = horse === cameraState.selected && cam === cameraState.cam ? cameraState.ticketId : null,
  lock = null, remember = true) {
  if (replay?.battle && horse !== replay.battle.runner) {
    const { runner, rival } = replay.battle;
    const pair = reviewBattle(game.race, horse, horse === rival ? runner : rival);
    const t = replay.position(), moving = replay.playing, rate = replay.rate;
    replay = finishReplay(game.race, undefined, "battle", 0, pair);
    replay.setRate(rate);
    replay.pauseAt(t);
    if (moving && t < pair.to) replay.toggle();
    setupTimeline();
  }
  if (horse !== cameraState.selected && replay?.scope === "stride" && !replay.playing)
    focusFootfall(horse,replay.position());
  const changed = horse !== cameraState.selected || cam !== cameraState.cam || ticketId !== cameraState.ticketId ||
    lock !== straightLock;
  if (changed && liveTV.photo) liveTV.cancel();
  if (changed) pausedCallPair = null;
  straightLock = lock;
  cameraState.selected = horse;
  cameraState.cam = cam;
  cameraState.ticketId = ticketId;
  const h = horses[horse];
  $("hero-bib").style.setProperty("--silk", h.color);
  paradeButtons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === horse)));
  if (game.race.phase === "open") analyst?.preview(game, horse, ready && !busy);
  $("hero-bib").textContent = pad(h.number);
  $("hero-name").textContent = h.name;
  $("hero-en").textContent = h.en.toUpperCase();
  // Refocusing mid-race can leave the lens unchanged, so the stage will
  // not emit another cut. Resolve distance-based shots from the live frame.
  showShot(cam === "auto" || cam === "chase"
    ? raceShot(cam, cameraState.courseFrame(), horse) : cameraShot(cam, 0, !!game.race.plan));
  $("tracking-mark").textContent = pad(h.number);
  $("fs-horse").value = quickFocus.value = String(horse);
  $("fs-camera").value = forceMap ? "radar" : cam;
  for (const b of $("camera-switch").children)
    b.setAttribute("aria-pressed", String(b.dataset.cam === cam));
  const partner = cameraState.ticketPartner;
  for (const b of orderButtons) {
    b.setAttribute("aria-pressed", String(Number(b.dataset.runner) === horse));
    b.classList.toggle("ticket-partner", Number(b.dataset.runner) === partner);
  }
  for (const row of $("field-body").rows) {
    const active = Number(row.dataset.i) === horse;
    row.classList.toggle("tracked", active);
    row.querySelector(".follow").setAttribute("aria-pressed", String(active));
  }
  if (changed) {
    if (remember && !replay && !challenge && !lock) saveView(horse, cam, ticketId || undefined, season);
    stage?.cut();
    syncSound();
  }
  drawRadar();
}
function priceCell(race, key, runner) {
  const price = odds(race, key, [runner]).toFixed(1);
  if (race.phase !== "open") return price;
  return `<button class="card-price" data-price="${key}" data-runner="${runner}" aria-label="${horses[runner].name}，${markets[key]}，賠率 ${price}">${price}</button>`;
}
function field() {
  const r = game.race;
  $("field-body").innerHTML = horses
    .map(
      (h, i) =>
        '<tr data-i="' +
        i +
        '"><td><span class="rank"></span><span class="number-tile" style="--silk:' +
        h.color +
        '">' +
        pad(h.number) +
        '</span></td><td><button class="horse-cell" data-focus="' +
        i +
        '">' +
        (game.favourite === runnerId(r, i) ? '<span class="favourite-star" aria-label="預設跟拍">★</span>' : "") + h.name +
        '<span class="sr-only">，追蹤此馬</span></button><small class="horse-latin">' +
        h.en +
        '</small></td><td class="style-col">' +
        styles[i] +
        "</td><td>" +
        priceCell(r, "win", i) +
        "</td><td>" +
        priceCell(r, "place", i) +
        '</td><td><button data-focus="' +
        i +
        '" class="follow" aria-label="追蹤' +
        h.name +
        '">' +
        icon("focus") +
        "</button></td></tr>",
    )
    .join("");
  lastOrder = "";
  $("rank-label").textContent = r.phase === "open" ? "馬號" : "位 / 號";
  $("field-title").textContent =
    r.phase === "open"
      ? "出馬表"
      : replay ? "重播走位" : r.phase === "running"
        ? "即時走位"
        : "完成名次";
  updateCamera(cameraState.selected, cameraState.cam, cameraState.ticketId, straightLock);
}
function selectedPicks() {
  const first = Number($("pick").value);
  if (podiumMarket(market)) return [first, Number($("second").value), third];
  return twoRunnerMarket(market) ? [first, Number($("second").value)] : [first];
}
function quote() {
  const picks = selectedPicks(),
    stake = Number($("stake").value);
  const price = odds(game.race, market, picks),
    valid =
      Number.isSafeInteger(stake) &&
      stake >= 10 &&
      stake % 10 === 0 &&
      stake <= game.balance;
  $("bet-summary").textContent = valid ? format(stake) + " 枚" : "";
  const repeated = duplicateIds(game.race,{market,picks,stake}).length > 0;
  $("confirm").dataset.repeat = String(repeated);
  $("confirm-label").textContent = repeated ? "再買同注" : "確認投注";
  $("bet-choice").textContent = (repeated ? "已落注 · " : "") + markets[market] + "　" +
    picks.map(i => pad(horses[i].number)).join(market === "exacta" || market === "trifecta" ? " → " : " ＋ ") + "　·　" + price.toFixed(1) + "×";
  $("price").textContent = price.toFixed(1) + "×";
  $("potential").textContent = valid ? format(returns(stake, price)) : "—";
  $("stake-error").textContent = valid
    ? ""
    : stake > game.balance
      ? "代幣餘額不足。"
      : "注碼由 10 枚起，請輸入 10 的倍數。";
  $("confirm").disabled =
    busy || game.race.phase !== "open" || !valid || !ready;
  for (const b of $("chips").children)
    b.setAttribute("aria-pressed", String(Number(b.dataset.stake) === stake));
}
function pickMarket(key) {
  market = key;
  $("first-field").hidden = podiumMarket(market);
  $("pick").style.setProperty("--silk", horses[Number($("pick").value)].color);
  $("second-field").hidden = !twoRunnerMarket(market);
  $("pick-label").textContent = market === "exacta" ? "第一名" : "投注馬匹";
  $("second-label").textContent = market === "exacta" ? "第二名" : "配搭馬匹";
  for (const opt of $("second").options)
    opt.disabled = opt.value === $("pick").value;
  if ($("second").value === $("pick").value)
    $("second").value = String((Number($("pick").value) + 1) % 6);
  if (podiumMarket(market)) {
    const [first, second] = selectedPicks();
    if (third === first || third === second)
      third = horses.findIndex((_, i) => i !== first && i !== second);
  }
  for (const b of $("market-tabs").children)
    b.setAttribute("aria-pressed", String(b.dataset.market === market));
  $("market-hint").textContent = marketHints[key];
  showForm();
  quote();
}
function showForm() {
  showPodiumSlip(game.race, market, selectedPicks());
  $("pair-board").hidden = !twoRunnerMarket(market);
  if (twoRunnerMarket(market)) {
    const [first, second] = selectedPicks();
    const ordered = market === "exacta";
    $("pair-heading").textContent = ordered ? "揀第二名 · 二重彩賠率" : "配搭賠率";
    $("swap-order").hidden = !ordered;
    if (ordered) $("swap-order").textContent = "對調頭二名 · " + horses[second].number + " → " +
      horses[first].number + "　" + odds(game.race, market, [second, first]).toFixed(1) + "×";
    pairPrices.forEach((button, i) => {
      button.hidden = i === first;
      if (button.hidden) return;
      button.lastElementChild.textContent = odds(game.race, market, [first, i]).toFixed(1) + "×";
      button.setAttribute("aria-pressed", String(i === second));
    });
  }
  const recent = game.history.filter((race) => race.number < game.race.number);
  const guide = $("form-guide");
  guide.hidden = !recent.length && !game.race.ratings;
  if (guide.hidden) return;
  let hasStarts = false;
  const rows = selectedPicks().map((runner) => {
    const ranks = startsFor(recent, game.race, runner).slice(0, 5).map((race) => {
      const rank = race.order.indexOf(runner) + 1;
      const label = `第 ${race.number} 場，第 ${rank} 名`;
      return `<span class="form-rank" title="${label}" aria-label="${label}">${rank}</span>`;
    });
    if (ranks.length) hasStarts = true;
    const rating = game.race.ratings?.[runner];
    return `<div><span>${horses[runner].name}</span>${ranks.join("")}
      ${rating ? `<strong>適性 ${rating.trip}</strong></div><p>${styles[runner]} · ${runnerRead(game.race, runner)}</p>` : "</div>"}`;
  });
  guide.innerHTML = (hasStarts ? "<b>近五場 · 最新在先</b>" : "") + rows.join("");
}
function ladder(order) {
  return (
    '<ol class="live-order">' +
    order
      .map(
        (i, j) =>
          '<li><button data-follow="' +
          i +
          '" aria-label="跟拍' +
          horses[i].name +
          '"><em>' +
          pad(j + 1) +
          '</em><span class="lane-colour" style="background:' +
          horses[i].color +
          '">' + pad(horses[i].number) + '</span><b>' +
          horses[i].name +
          '</b><small data-gap="' +
          i +
          '"></small></button></li>',
      )
      .join("") +
    "</ol>"
  );
}
function ticketPanel() {
  const r = game.race;
  const carry = currentCarry(game);
  $("ticket-count").textContent = r.tickets.length + (carry ? 1 : 0) + " 張";
  if (!r.tickets.length && !carry) {
    $("ticket-list").innerHTML =
      '<p class="empty-ticket">' +
      (r.phase === "open"
        ? "選好馬匹及注碼，再按「確認投注」。"
        : "今場以觀眾身分睇賽。") +
      "</p>";
    return;
  }
  const receipt = carry ? '<div class="ticket"><div><b>兩關過關券</b><small>' +
    describeCarry(carry) + "</small></div></div>" : "";
  $("ticket-list").innerHTML = receipt + r.tickets
    .map(
      (t, i) =>
        '<div class="ticket"><div><b>' +
        markets[t.market] +
        "　" +
        picksText(t) +
        "</b><small>" +
        format(t.stake) +
        " 枚　× " +
        t.price.toFixed(1) +
        "</small>" + (r.settlement ? '<small class="ticket-finish">' + ticketFinish(t, r.settlement.order) + "</small>" : "") +
        '</div><div class="ticket-actions">' +
        (r.phase === "open"
          ? '<button data-cancel="' +
            i +
            '" aria-label="取消第 ' +
            (i + 1) +
            ' 張注單">取消</button>'
          : r.phase === "settled"
            ? "<strong>" +
              (t.paid ? "派彩 " + format(t.paid) : "未中") +
              "</strong>"
            : "<small>已封盤</small>") +
        (r.phase !== "open" && twoRunnerMarket(t.market) ? '<button type="button" data-watch-pair="' + i +
          '" aria-label="' + (r.settlement ? "回看 " : "跟拍 ") + picksText(t) + '">' +
          (r.settlement ? "雙駒回看" : "跟拍兩駒") + "</button>"
          : r.phase === "running" ? '<button type="button" data-watch-ticket="' + i +
            '" aria-label="跟拍 ' + picksText(t) + '">跟拍</button>' : "") +
        "</div></div>",
    )
    .join("");
}
function favouriteSlot() {
  if (game.favourite == null) return;
  const index = game.race.field ? game.race.field.indexOf(game.favourite) : game.favourite;
  if (index >= 0) return index;
}

function syncSeasonField(race) {
  const next = fieldOf(race);
  if (horses.every((horse, i) => horse === next[i])) return;
  if ($("dialog").open && ($("form-comparison") || $("meet-select"))) $("dialog").close();
  horses = next;
  for (const [i, horse] of horses.entries()) {
    for (const select of [$("pick"), $("second"), $("fs-horse"), quickFocus])
      select.options[i].textContent = pad(horse.number) + "　" + horse.name;
    pairPrices[i].firstElementChild.textContent = pad(horse.number) + " " + horse.name;
    paradeButtons[i].querySelector("span").textContent = horse.name;
  }
  stage?.setField(horses);
  lastStrip = "";
}
// The result and personal ticket stay first in every mode. The existing
// wallet leads to the competition details without changing the active game.
const wallet = document.querySelector(".race-tools .wallet");
const modeResult = $("mode-result");
const modePanel = season ? $("season-panel") : match ? $("match-panel") : budget ? $("budget-panel") : null;
if (modePanel) {
  modeResult.setAttribute("aria-controls", modePanel.id);
  modeResult.onclick = () => {
    shell.pane("track");
    modePanel.focus({ preventScroll:true });
    modePanel.scrollIntoView({ block:"start", behavior:"instant" });
  };
}
function showModeResult(label) {
  if (!modePanel) return;
  modeResult.hidden = !label;
  if (!label) {
    if (modeResult.contains(wallet)) modeResult.before(wallet);
    return;
  }
  if (!modeResult.contains(wallet)) modeResult.prepend(wallet);
  $("mode-label").textContent = label;
  const detail = season ? "賽季" : match ? "好友對戰" : "限額挑戰";
  modeResult.setAttribute("aria-label", "餘額 " + format(game.balance) + " 枚，" + label + "，查看" + detail + "詳情");
}
let lastCard;
function display() {
  const r = game.race,
    opened = r.phase === "open",
    done = r.phase === "settled";
  if (season) syncSeasonField(r);
  if (straightLock?.preview && (r.phase !== "running" || r.number !== straightLock.race || replay))
    previewGridPair(null);
  if (straightLock?.front && (!r.plan || r.number !== straightLock.race || replay))
    returnFromFront();
  else if (straightLock && !straightLock.front && (!r.plan || done || r.number !== straightLock.race || replay))
    updateCamera(cameraState.selected, straightLock.cam, null);
  podiumWatch.setRace(r);
  ticketWatch.setRace(r);
  const oval = courseOval(r);
  if (stage && stageOval !== oval) prepareStageVenue(oval);
  if (forceMap) $("stage").dataset.venue = oval.id;
  const day = meetNumber(r.number);
  const round = meetRound(r.number);
  const cardPick = game.meetPicks?.[r.number];
  const seasonEnd = season && seasonComplete(game);
  const today = season && dayScore(game);
  const focus = today?.pick?.runner ?? favouriteSlot();
  if (opened && lastCard !== r.number && focus != null && !r.tickets.length)
    updateCamera(focus, cameraState.cam, null);
  lastCard = r.number;
  const card = showMeetTools ? playerCard(game, day) : null;
  const budgetEnd = budget && budgetComplete(game);
  const matchEnd = match && matchComplete(game);
  const metBudgetGoal = budgetEnd && game.balance >= BUDGET_GOAL;
  const budgetVerdict = metBudgetGoal ? "挑戰達標" : "挑戰未達標";
  if (budget) {
    const budgetStatus = $("budget-status");
    const score = game.history.reduce((sum, result) => sum + (result.latePick?.paid ?? 0), 0);
    const text = (budgetEnd ? budgetVerdict : "第 " + round + "／" + racesPerMeet + " 場") +
      " · 餘額 " + format(game.balance) + " 枚／目標 " + BUDGET_GOAL + " 枚 · 競猜 " + score + " 分" +
      (opened && game.balance < 10 && !r.tickets.length ? " · 可繼續觀賽" : "");
    if (budgetStatus.textContent !== text) budgetStatus.textContent = text;
    budgetStatus.dataset.goal = metBudgetGoal ? "met" : "";
  }
  let modeLabel = renderMatch?.(game);
  if (budget) modeLabel = budgetEnd ? budgetVerdict : "限額 " + round + "／" + racesPerMeet;
  if (season) {
    $("season-panel").disabled = !ready || busy;
    modeLabel = "全季 " + format(seasonUI.render()) + " 分";
  }
  $("player-card-button").hidden = !showMeetTools;
  $("player-card-button").disabled = !ready;
  if (card) $("player-card-button").querySelector("span").textContent = "六場心水卡 · " + card.points + " 分";
  if (replay && (replay.raceNumber !== r.number || previousView.budgetAttempt !== game.budgetAttempt || !done)) leaveReplay();
  showReplayControls();
  $("balance").textContent = format(game.balance);
  $("meet-name").textContent = r.name;
  $("meet-number").textContent = "R" + pad(r.number);
  $("meet-distance").textContent = distanceLabel(courseLength(r));
  showLight();
  $("ground-label").textContent = surfaceOf(r).name;
  $("ground-label").dataset.ground = surfaceOf(r).id;
  $("parade-field").hidden = !opened || !!challenge;
  if (!$("parade-field").hidden) {
    paradeButtons.forEach((button, runner) => {
      const price = odds(r, "win", [runner]).toFixed(1);
      button.lastElementChild.textContent = price + "×";
      button.setAttribute("aria-label", "跟拍 " + horses[runner].number + " 號" + horses[runner].name + "，獨贏 " + price + " 倍");
    });
  }
  $("ground-hint").hidden = surfaceOf(r).id !== "wet";
  $("meet-day-label").textContent = oval.name + (challenge ? " · " + challenge : budget || match ? "" : " · 第 " + format(day) + " 個賽日");
  $("meet-round-label").textContent = "第 " + round + "／" + racesPerMeet + " 場";
  const pace = racePace(r);
  $("pace-name").textContent = pace.name;
  $("pace-hint").textContent = pace.hint;
  const suited = suitedRunners(r);
  $("trip-hint").hidden = !suited.length;
  $("trip-hint").textContent = suited.length
    ? (courseStart(r) > 0 ? "較早入彎" : "對面直路較長") + " · 途程較合 " +
      suited.map(i => horses[i].number + " 號" + horses[i].name).join("、")
    : "";
  $("venue-hint").hidden = oval.id !== "bay";
  $("bet-form").hidden = !opened || !!challenge;
  $("closed").hidden = opened || !!challenge;
  $("open-slip").hidden = !opened || !!challenge;
  $("start").hidden = !opened;
  $("start").disabled = !ready || busy;
  const lastTicket = r.tickets.at(-1);
  $("start").textContent = challenge ? "開始挑戰　▶" : lastTicket ? "封盤開跑　▶" : "不投注開跑　▶";
  if (!challenge && !lastTicket && cardPick != null) $("start").textContent = "跟拍心水馬開跑　▶";
  if (today?.pick && cardPick == null && !lastTicket) $("start").textContent = "跟拍主力馬開跑　▶";
  if (r.relay && !lastTicket && cardPick == null && !today?.pick) $("start").textContent = "接力開跑　▶";
  if (!lastTicket && carryLeg(game)) $("start").textContent = "跟拍過關馬開跑　▶";
  if (!lastTicket && canChooseCarry(game) && game.carry.status === "offer") $("start").textContent = "兌現過關回報並開跑　▶";
  $("ticket-start").hidden = !opened || !(lastTicket || carryLeg(game));
  $("ticket-start").disabled = !ready || busy;
  if (opened && twoRunnerMarket(lastTicket?.market)) {
    $("ticket-start").textContent = "跟拍" + markets[lastTicket.market] + "兩駒並開跑　▶";
  } else if (opened && lastTicket) {
    const horse = horses[lastTicket.picks[0]];
    $("ticket-start").textContent = "跟拍 " + horse.number + " 號" + horse.name + "並開跑　▶";
  } else if (opened && carryLeg(game)) {
    $("ticket-start").textContent = "跟拍過關馬並開跑　▶";
  }
  $("speed").hidden = r.phase !== "running";
  $("phase").textContent = replay
    ? { finish: "終點重播", battle: "交鋒重溫", moment: "分段精華", pick: "揀馬回看", duel: "單挑重播", relay: "接力重播", opening: "開閘慢鏡", full: "全場重播", stride: "步姿慢鏡", pullup: "過線收步" }[replay.scope]
    : opened
    ? challenge ? "最後一彎待播" : "接受投注"
    : done
      ? "賽事完成"
      : "賽事進行中";
  $("live-status").textContent = replay ? "REPLAY" : opened ? "PADDOCK" : done ? "RESULT" : "LIVE";
  $("stage").dataset.phase = replay ? "replay" : r.phase;
  $("cinema").hidden = $("live-position").hidden = r.phase !== "running" || !!replay;
  if ($("cinema").hidden) setCinema(false);
  $("subject-label").textContent = replay ? "RACE REPLAY" : opened ? "亮相圈" : "TRACKING";
  $("refill").hidden = !(opened && !fixedWallet(game) && game.balance < 10 && !r.tickets.length && !activeCarry(game));
  renderCarry?.(game, ready && !busy);
  $("field-tag").textContent = opened
    ? "6 匹出賽"
    : replay ? "重播排名" : done
      ? "正式賽果"
      : "場上排名";
  const inCup = done && gridCup && r.grid?.result;
  $("next")?.remove();
  $("closed").innerHTML = done
    ? '<div class="eyebrow small">OFFICIAL RESULT</div><h3>' +
      horses[r.settlement.order[0]].name +
      " 勝出</h3><p>派彩 " +
      format(r.settlement.paid) +
      " 枚　·　投注 " +
      format(r.settlement.stake) +
      " 枚</p>" +
      ladder(r.settlement.order) +
      (budgetEnd ? '<p id="budget-verdict" data-goal="' + (metBudgetGoal ? "met" : "miss") + '">' +
        budgetVerdict + " · 最終餘額 " + format(game.balance) + " 枚／目標 " + BUDGET_GOAL + " 枚</p>" : "") +
      (matchEnd ? '<p><a href="#match-panel">比較同分享對戰賽果</a></p>' : "") +
      (!challenge ? '<button type="button" id="compare-result" aria-haspopup="dialog">賽後拆局 · 兩駒走位圖　↗</button>' : "") +
      '<button class="next-race" id="next">' +
      (inCup ? boardResult(game.gridCup.cells) ? "新一局" : "下場佈陣" :
        seasonEnd ? "查看賽季總結" : matchEnd ? "開新對戰" : budgetEnd ? "再挑戰一次" : round === racesPerMeet ? "下一個賽日" : "下一場賽事") + '<span aria-hidden="true">　→</span></button>'
    : '<div class="eyebrow small">BETTING CLOSED</div><h3>投注已封盤</h3><p>本場已確認 ' +
      (r.tickets.length + (currentCarry(game) ? 1 : 0)) +
      ' 張注單。點選下列馬匹可即時跟拍。</p><div id="running-ladder"></div>';
  if (done)
    for (const slot of $("closed").querySelectorAll("[data-gap]"))
      slot.textContent = finishTime(r.plan[Number(slot.dataset.gap)].finish);
  if (done && !ready) {
    // A return from photo practice can restore the result before its stage.
    // act() cannot advance the race until the stage is ready.
    $("next").disabled = true;
    $("next").textContent = "載入中…";
  }
  if (done) $("next").onclick = inCup ? gridCup.continueCup : seasonEnd ? seasonUI.open : matchEnd ? () => location.assign("?match=new") : budgetEnd
    ? () => act(g => restartBudget(g), "新一局限額挑戰開始。")
    : () => act(match ? nextMatch : next, "新一場已開放投注。");
  if ($("compare-result")) $("compare-result").onclick = () => {
    const [winner, second] = r.settlement.order;
    const runner = r.tickets.at(-1)?.picks[0] ?? today?.pick?.runner ?? favouriteSlot() ?? cameraState.selected;
    showHorseGuide(runner, runner === winner ? second : winner);
  };
  $("result").hidden = !done;
  $("result-context").hidden = !done;
  $("ticket-audit").hidden = true;
  const score = $("challenge-score");
  score.hidden = !challenge || !done;
  if (challenge && done) {
    const pick = r.latePick;
    score.textContent = pick
      ? "挑戰得分 " + (pick.paid ?? 0) + " 分 · " + pad(pick.runner + 1) + " " + horses[pick.runner].name +
        "\n揀嗰刻第 " + pick.rank + " 位 → 第 " + (r.settlement.order.indexOf(pick.runner) + 1) +
        " 名 · " + (pick.paid ? "估中" : "未中")
      : "挑戰得分 0 分 · 今場冇揀馬";
  }
  if (done) {
    const s = r.settlement;
    const verdict = challenge && finishCard(r);
    const net = s.paid - s.stake + (fixedWallet(game) ? 0 : r.latePick?.paid ?? 0);
    const standing = meetStandings(game.history, day);
    const leader = standing.rows[0];
    $("result").innerHTML =
      '<div class="eyebrow small">OFFICIAL RESULT　/　R' +
      pad(r.number) +
      '</div><div class="podium">' +
      s.order
        .slice(0, 3)
        .map(
          (i, j) =>
            '<span><em>第 ' + (j + 1) + ' 名</em><strong style="--silk:' +
            horses[i].color + '">' + pad(horses[i].number) + "</strong>" +
            horses[i].name +
            "</span>",
        )
        .join("") +
      '</div><p class="result-summary">頭馬時間 ' +
      finishTime(r.plan[s.order[0]].finish) +
      (verdict ? "　·　" + (verdict.gap ? "頭二相差 " : "") + verdict.margin
        : "　·　本場淨額 " + (net >= 0 ? "+" : "") + format(net) + " 枚") + "</p>";
    $("result-context").innerHTML =
      (today?.pick ? '<button class="meet-result" id="day-points" aria-haspopup="dialog">' +
        horses[today.pick.runner].name + " · 主力第 " + today.rounds[round-1].rank + " 名" +
        (today.rounds[round-1].double ? " · 雙倍" : "") + " +" + today.rounds[round-1].points +
        " 分 · 今日 " + today.points + " 分" + icon("arrow") + "</button>" : "") +
      (cardPick != null && card && !r.versus ? '<p class="card-result">' + horses[cardPick].name + '第 ' +
        card.rounds[round - 1].rank + ' 名 · 心水 +' + card.rounds[round - 1].points + ' 分 · 賽日累計 ' + card.points + ' 分</p>' : '') +
      (!showMeetTools ? "" :
      '<button type="button" id="result-meet" class="meet-result" aria-haspopup="dialog">' +
      '<span>' + (standing.champion ? "賽日總冠軍" : "賽日積分領先") + '</span>' +
      '<strong>' + horses[leader.runner].name + ' · ' + leader.points + ' 分</strong>' +
      icon("arrow") + '</button>');
    $("result-context").hidden = !!replay || !$("result-context").childElementCount;
    if ($("day-points")) $("day-points").onclick = seasonUI.open;
    if (showMeetTools) $("result-meet").onclick = showMeet;
    if (!replay) ticketWatch.result();
  }
  field();
  ticketPanel();
  showForm();
  quote();
  shell.sync(r, replay);
  showWinningMove(done && !replay && ready && raceTurningPoint(r)?.move);
  showModeResult(done && !replay && ready && modeLabel);
  analyst?.show(game, cameraState.selected, ready && !busy, replay);
  gridCup?.show(game,ready && !busy,replay);
  if ($("dialog").open && $("meet-select")) renderMeet();
  if ($("dialog").open && $("form-comparison")) renderForm?.();
  tick();
}
async function readLatest() {
  if (!save || saveOutdated) return;
  game = await save.read();
  display();
}
async function act(change, message = "", guard = game.race.number) {
  if (!ready || busy || saveOutdated) return false;
  const attempt = game.budgetAttempt, seasonNumber = game.season?.number;
  busy = true;
  quote();
  renderCarry?.(game, false);
  $("start").disabled = true;
  $("ticket-start").disabled = true;
  try {
    game = await save.update((g) => {
      if (g.race.number !== guard || g.budgetAttempt !== attempt || g.season?.number !== seasonNumber) throw Error("場次已更新，請重新選擇。");
      change(g);
    });
    status(message);
    return true;
  } catch (e) {
    status(e.message);
    game = await save.read();
    return false;
  } finally {
    busy = false;
    display();
  }
}
function syncSound(frame) {
  if (!audio.active) return;
  if (document.body.dataset.screen !== "race") {
    audio.step({}, 0, 0, 0, 0, false);
    return;
  }
  const r = game.race;
  const rate = replay ? (replay.playing ? replay.rate : 0) : cameraState.speed;
  const end = replay ? replay.to : r.plan ? runOutEnd(r) : 0;
  const current = frame?.t ?? (replay ? replay.position() : elapsed(r));
  const duck = window.speechSynthesis?.speaking ? 0.35 : 1;
  const shot = $("stage").dataset.shot;
  audio.step(r, cameraState.selected, current, current >= end ? 0 : rate, end, !!replay, frame, duck,
    replay?.scope === "stride", shot, shot === "radar" ? undefined : stage?.screenSeparation);
}
function tick() {
  const r = game.race,
    live = r.phase === "running";
  const metres = courseLength(r);
  if (lastPhase !== r.phase) {
    lastPhase = r.phase;
    stage?.cut();
  }
  let snap;
  $("race-bug").hidden = !live && !replay;
  $("order-strip").hidden = !r.plan;
  if (!r.plan) {
    $("distance-label").textContent = challenge ? "入直路後揀頭馬" : "起步至終點　" + distanceLabel(metres);
    $("progress").style.width = "0%";
    $("countdown").hidden = true;
  } else {
    snap = replay ? snapshotAt(r, replay.position()) : snapshot(r);
    if (live && straightLock?.front) followFront(snap,straightLock.front);
    if (replay) renderReplayClock(snap.t);
    const count = Math.ceil(-snap.t);
    const stripKind = replay ? "重播走位" : !live ? "賽果" : count > 0 ? "檔位" : "走位";
    const order = replay ? snap.order : r.settlement?.order ?? snap.order;
    showOrder(order, stripKind);
    const podiumPhase = count > 0 ? "gates" : replay ? "replay" : r.phase;
    podiumWatch.update(order, podiumPhase, cameraState.selected);
    ticketWatch.update(order, podiumPhase);
    $("countdown").hidden = (!live && !replay) || count <= 0;
    if (count > 0) $("countdown").textContent = count;
    $("distance-label").textContent =
      (count > 0
        ? "即將起步"
        : snap.remaining
          ? "餘下 " + format(snap.remaining) + " 米"
          : "已過終點") +
      "　·　" +
      time(Math.max(0, snap.t));
    if (!live && !replay) {
      const winnerTime = r.plan[r.settlement.order[0]].finish;
      const motion = snap.t < runOutEnd(r) ? "過線收步" : "賽事完成";
      $("distance-label").textContent = motion + "　·　頭馬時間 " + finishTime(winnerTime);
    }
    $("progress").style.width =
      ((metres - snap.remaining) / metres) * 100 + "%";
    const k = order.join("-");
    if (live || replay) {
      const leader = snap.ds[snap.order[0]];
      const oval = courseOval(r);
      const section = leader < oval.bendEntry ? "對面直路" : leader < oval.near ? "彎位" : "終點直路";
      const result = snap.t >= Math.max(...r.plan.map(h => h.finish)) ? "過線收步" : "衝線";
      $("bug-distance").textContent = count > 0 ? "準備起步" : snap.remaining ? section + " " + snap.remaining + "m" : result;
      const rank = snap.order.indexOf(cameraState.selected) + 1;
      $("bug-rank").textContent = count > 0 ? "第 " + horses[cameraState.selected].number + " 檔" : "焦點馬 第 " + rank + " 位";
      if (cameraState.battleFreeze) {
        $("bug-rank").textContent = snap.t === replay.to ? "兩駒壓線" : replay.battle.pass ? "反超定格" : "最接近";
      }
      if (live) {
        const i = cameraState.selected;
        const kmh = Math.round((snap.ds[i] - distance(r.plan[i], snap.t - 0.25)) * 14.4);
        const text = count > 0 ? "第 " + horses[i].number + " 檔" : "第 " + rank + " 位  ·  " + kmh + " km/h";
        if ($("live-position").textContent !== text) $("live-position").textContent = text;
      }
      const crossing = cameraState.finishReview;
      if (crossing) {
        $("bug-distance").textContent = "第 " + crossing.rank + " 名過線";
        $("bug-rank").textContent = (crossing.rank === 1 ? "快次名 " : "落後前一名 ") + crossing.gap.toFixed(3) + " 秒";
      }
    }
    if (k !== lastOrder) {
      lastOrder = k;
      const active = document.activeElement;
      const activeFollow = active?.dataset.follow;
      if ($("running-ladder")) $("running-ladder").innerHTML = ladder(order);
      const rows = Array.from($("field-body").rows);
      order.forEach((idx, rank) => {
        const row = rows.find((row) => Number(row.dataset.i) === idx);
        if (row) {
          row.querySelector(".rank").textContent = rank + 1;
          const current = $("field-body").rows[rank];
          if (row !== current) $("field-body").insertBefore(row, current);
        }
      });
      if (activeFollow !== undefined && !active.isConnected)
        $("running-ladder")?.querySelector(`[data-follow="${activeFollow}"]`)?.focus({ preventScroll: true });
      else if (rows.some((row) => row.contains(active)) && document.activeElement !== active)
        active.focus({ preventScroll: true });
    }
    if (live) {
      const leader = snap.ds[order[0]];
      for (const slot of $("closed").querySelectorAll("[data-gap]")) {
        const i = Number(slot.dataset.gap);
        slot.textContent =
          snap.t <= 0
            ? "待起步"
            : snap.ds[i] >= LENGTH
              ? "已衝線"
              : i === order[0]
                ? "領先"
                : "−" + Math.max(0, leader - snap.ds[i]).toFixed(1) + " m";
      }
    }
    if (replay?.takeGateCue(snap.t) && document.body.dataset.screen === "race")
      audio.openGate(replay.rate);
    const raceKey = (game.budgetAttempt ?? 0) + "/" + r.number;
    if (live && snap.t >= 0 && lastBell !== raceKey) {
      lastBell = raceKey;
      if (snap.t < 0.45 && document.body.dataset.screen === "race") audio.openGate();
    }
    if (
      live &&
      !busy &&
      !settling &&
      snap.t >= Math.max(...r.plan.map((h) => h.finish))
    ) {
      settling = true;
      act((g) => settle(g)).finally(() => {
        settling = false;
      });
    }
  }
  liveTV.update(r, snap, horses, {
    replay:!!replay, selected:cameraState.selected, auto:cameraState.cam === "auto",
    map:forceMap || cameraState.cam === "radar", locked:!!straightLock && !straightLock.front,
    home:straightLock?.front?.selected,
  });
  if (!live && straightLock?.front && !liveTV.photo) returnFromFront();
  showRaceReport(r, snap?.t, replay);
  const speed = live && snap ? playbackSpeed(r, snap.t) : 1;
  cameraState.speed = speed;
  const speedLabel = "轉播 " + speed + "×";
  if ($("speed").textContent !== speedLabel) $("speed").textContent = speedLabel;
  const runner = cameraState.selected;
  let rival = straightLock?.rival;
  if (live && !replay && snap.remaining <= 320 && cameraState.ticketPartner === undefined &&
      snap.ds[runner] < LENGTH) {
    rival = cameraState.cam === "duel" ? chaseRival(snap.order, snap.order.indexOf(runner))
      : straightBattle(r, snap, runner)?.rival;
  }
  showLiveCommentary(r, snap, runner, !!replay, cameraState.watchedTicket, rival, !!straightLock);
  if (!showDuel?.(game, snap, !!replay, ready && !busy))
    showLatePick(r, snap, !!replay, ready && !busy);
  showRelay?.(game, snap, replay, ready && !busy, cameraState.selected);
  cupDefence = gridCup?.live(game,snap,!!replay,ready && !busy,straightLock);
  analyst?.progress(r, snap, !!straightLock?.analyst);
  syncSound(snap);
  paintInset(r, live || replay ? snap : null, cameraState.selected);
  drawRadar(snap);
}
$("closed").addEventListener("click", (e) => {
  const b = e.target.closest("[data-follow]");
  if (b) { updateCamera(Number(b.dataset.follow)); shell.pane("track"); }
});
$("bet-form").onsubmit = async (e) => {
  e.preventDefault();
  if (challenge || busy || !ready || $("confirm").disabled || $("dialog").open) return;
  unlock();
  const ticket = {
    market,
    picks: selectedPicks(),
    stake: Number($("stake").value),
    id: crypto.randomUUID(),
  };
  const reviewed = duplicateIds(game.race,ticket);
  const number = game.race.number, balance = game.balance;
  async function post() {
    const accepted = await act(g => {
      if (reviewed.length && g.balance !== balance) throw Error("餘額有變，請再核對注單。");
      postReviewed(g,ticket,reviewed);
    },"",number);
    if (accepted) audio.cue();
  }
  if (!reviewed.length) return post();
  dialog("再買相同注單？",
    '<div id="repeat-slip"><b>' + markets[ticket.market] + " · " + picksText(ticket) +
    "</b><p>已有 " + reviewed.length + " 張同注。再買一張會多扣 " + format(ticket.stake) +
    " 枚，餘額由 " + format(balance) + " 變成 " + format(balance-ticket.stake) + " 枚。</p>" +
    '<button type="button" id="repeat-back">保留原注</button>' +
    '<button type="button" id="repeat-accept">再買 ' + format(ticket.stake) + " 枚</button></div>");
  $("repeat-back").onclick = () => $("dialog").close();
  $("repeat-accept").onclick = () => { $("dialog").close(); post(); };
  $("repeat-back").focus({preventScroll:true});
};
$("ticket-list").onclick = (e) => {
  const single = e.target.closest("[data-watch-ticket]");
  if (single) {
    ticketWatch.select(game.race.tickets[Number(single.dataset.watchTicket)]);
    tick();
    ticketWatch.followNow();
    return;
  }
  const watch = e.target.closest("[data-watch-pair]");
  if (watch) {
    const ticket = game.race.tickets[Number(watch.dataset.watchPair)];
    ticketWatch.select(ticket);
    if (game.race.settlement && !replay) beginReplay();
    if (replay?.battle) playScope("finish");
    followPair(ticket);
    shell.pane("track");
    $("stage").focus({ preventScroll: true });
    $("stage").scrollIntoView({ block: "nearest" });
    return;
  }
  const b = e.target.closest("[data-cancel]");
  if (b) {
    const id = game.race.tickets[Number(b.dataset.cancel)]?.id;
    act((g) => cancel(g, id), "注單已取消，代幣已退回。");
  }
};
function followPair(ticket) {
  updateCamera(ticket.picks[0], "duel", ticket.id);
  tick();
}
$("refill").onclick = () => { if (!challenge && !fixedWallet(game)) act(refill, "已領取 1,000 枚遊戲代幣。"); };
async function startWatching(ticket, prepare, number = game.race.number) {
  unlock();
  const started = await act(g => {
    prepare?.(g);
    if (ticket && !g.race.tickets.some(t => t.id === ticket.id))
      throw Error("呢張注單已取消，請重新揀馬。");
    if (challenge) startChallenge(g, challenge);
    else if (match) startMatch(g);
    else start(g);
  }, "", number);
  if (!started) return false;
  if (twoRunnerMarket(ticket?.market)) followPair(ticket);
  else if (ticket) updateCamera(ticket.picks[0], cameraState.cam === "pack" ? "track" : cameraState.cam);
  else if (carryLeg(game)) updateCamera(carryLeg(game).runner);
  else if (!game.race.tickets.length && game.race.grid)
    updateCamera(game.race.grid.runner, cameraState.cam, null);
  else if (!game.race.tickets.length && game.meetPicks?.[game.race.number] != null)
    updateCamera(game.meetPicks[game.race.number], cameraState.cam, null);
  else if (!game.race.tickets.length && season && dayScore(game).pick)
    updateCamera(dayScore(game).pick.runner, cameraState.cam, null);
  else if (!game.race.tickets.length && game.race.relay)
    updateCamera(game.race.relay.runners[0], cameraState.cam, null);
  $("stage").focus({ preventScroll: true });
  if (!$("stage").contains($("speed"))) $("stage").scrollIntoView({ block: "nearest" });
  return true;
}
$("start").onclick = () => startWatching();
$("challenge-share").onclick = () => {
  const address = new URL(location.href);
  address.search = "?challenge=" + challenge;
  address.hash = "";
  return copyGameLink(address.href, $("challenge-url"), $("challenge-status"), "挑戰連結已複製。");
};
$("ticket-start").onclick = () => startWatching(game.race.tickets.at(-1));
function focusSlip() {
  const active = podiumMarket(market) ? $("podium-slots").querySelector('[aria-pressed="true"]') : $("pick");
  active.focus({ preventScroll: true });
}
$("open-slip").onclick = () => {
  shell.pane("slip");
  $("pane-slip").scrollTop = 0;
  focusSlip();
};
$("speed").onclick = () => {
  const speed = cameraState.speed === 1 ? 2 : 1;
  act((g) => changeSpeed(g, speed));
};
$("straight-assist").onclick = () => {
  const enable = game.race.assistAt == null;
  act(g => setStraightAssist(g, enable));
};
$("market-tabs").onclick = (e) => {
  const b = e.target.closest("[data-market]");
  if (b) pickMarket(b.dataset.market);
};
$("pick").onchange = () => pickMarket(market);
$("swap-order").onclick = () => {
  const [first, second] = selectedPicks();
  $("pick").value = String(second);
  $("second").value = String(first);
  pickMarket(market);
};
$("second").onchange = () => { showForm(); quote(); };
$("stake").oninput = quote;
function setStake(n) {
  $("stake").value = String(n);
  quote();
}
$("chips").onclick = (e) => {
  const b = e.target.closest("[data-stake]");
  if (b) setStake(Number(b.dataset.stake));
};
$("less").onclick = () =>
  setStake(Math.max(10, (Number($("stake").value) || 0) - 10));
$("more").onclick = () => setStake((Number($("stake").value) || 0) + 10);
$("camera-switch").onclick = (e) => {
  const b = e.target.closest("[data-cam]");
  if (b) updateCamera(cameraState.selected, b.dataset.cam, null);
};
$("field-body").onclick = (e) => {
  const price = e.target.closest("[data-price]");
  if (price && game.race.phase === "open") {
    $("pick").value = price.dataset.runner;
    pickMarket(price.dataset.price);
    updateCamera(Number(price.dataset.runner));
    shell.pane("slip");
    focusSlip();
    return;
  }
  const b = e.target.closest("[data-focus]");
  if (b) { updateCamera(Number(b.dataset.focus)); shell.pane("track"); }
};
$("fs-horse").onchange = quickFocus.onchange = (e) =>
  updateCamera(Number(e.target.value));
$("fs-camera").onchange = (e) =>
  updateCamera(cameraState.selected, e.target.value, null);
function showReplayControls() {
  const available = ready && game.race.phase === "settled";
  const rival = cameraState.ticketPartner;
  battleReview.show(game.race, ready, replay, rival === undefined ? null : [cameraState.selected, rival]);
  const pickAvailable = available && Number.isFinite(game.race.latePick?.raceTime);
  const pick = $("replay-scope").querySelector('[value="pick"]');
  pick.hidden = pick.disabled = !pickAvailable;
  const duel = $("replay-scope").querySelector('[value="duel"]');
  duel.hidden = duel.disabled = !available || !game.race.duel;
  const relay = $("replay-scope").querySelector('[value="relay"]');
  relay.hidden = relay.disabled = !available || !game.race.relay;
  $("review-pick").hidden = !pickAvailable || !!replay;
  $("watch-replay").hidden = $("fs-replay").hidden = !available || !!replay;
  $("replay-deck").hidden = !replay;
  $("stage").classList.toggle("replaying", !!replay);
  const line = $("fs-camera").querySelector('[value="line"]');
  line.hidden = line.disabled = !replay || cameraState.openingReplay;
  $("replay-gate").hidden = !cameraState.openingReplay;
  $("replay-deck").classList.toggle("opening-playback", cameraState.openingReplay);
  $("replay-deck").classList.toggle("field-playback", cameraState.fieldReplay && !cameraState.finishReview);
}
function atOpenGate(t) {
  return !replay.playing && Math.abs(t - GATE_OPEN_SECONDS) < 0.000001;
}
function renderReplayClock(t) {
  if (cameraState.openingReplay) {
    const button = $("replay-gate");
    const label = atOpenGate(t) ? "返回閘前" : "全開定格";
    if (button.textContent !== label) button.textContent = label;
  }
  if (replay.battle) battleReview.draw(replay.battle, t);
  $("replay-scrub").value = t;
  const crossing = cameraState.finishReview;
  const labelTime = crossing ? finishTime(crossing.time) : replay.battle ? finishTime(t)
    : t < 0 ? "−" + time(-t) : time(t);
  $("replay-scrub").setAttribute("aria-valuetext", labelTime);
  $("replay-time").textContent = labelTime;
  $("replay-deck").classList.toggle("field-playback", cameraState.fieldReplay && !crossing);
  $("crossing-rank").hidden = !crossing;
  $("replay-line").hidden = !!crossing || !!replay.battle || replay.scope === "stride" || replay.scope === "moment" || replay.to < replay.winnerTime;
  if (crossing) $("crossing-rank").value = String(cameraState.selected);
  if (replay.scope !== "stride")
    $("subject-label").textContent = crossing ? "終點判讀" : replay.battle ? "交鋒重溫" : replay.scope === "moment"
      ? checkpoints[replay.momentIndex].label : replay.scope === "pick" ? "揀馬回看"
        : replay.scope === "duel" ? "衝線單挑" : replay.scope === "relay" ? relayNames[replay.momentIndex]
          : cameraState.openingReplay ? "開閘慢鏡" : "RACE REPLAY";
  if (replay.scope === "stride") {
    const {previous,current,next} = replay.footsteps(cameraState.selected,t);
    $("previous-hoof").disabled = !previous;
    $("next-hoof").disabled = !next;
    const hoof = current && !replay.playing ? ["右後蹄","左後蹄","右前蹄","左前蹄"][current.hoof] : "";
    const changes = game.race.plan[cameraState.selected].leadChanges;
    $("replay-change").hidden = !changes;
    const beat = current ?? previous;
    const side = rightLead(changes, beat?.stride) ? "右" : "左";
    const lead = changes?.includes(beat?.stride) ? "換" + side + "腳" : side + "腳領步";
    const motion = hoof ? hoof + "着地" : "步姿慢鏡";
    const subject = changes && beat && t < replay.to ? motion + " · " + lead : motion;
    if ($("subject-label").textContent !== subject) $("subject-label").textContent = subject;
  }
  const label = replay.playing ? "暫停" : t >= replay.to ? "再播" : "播放";
  if ($("replay-play").textContent !== label) {
    $("replay-play").textContent = label;
    stage?.cut();
  }
}
function focusFootfall(runner,t) {
  const { current, previous, next } = replay.footsteps(runner,t);
  const nearest = current ?? (!previous || (next && next.time-t < t-previous.time) ? next : previous);
  replay.pauseAt(nearest?.time ?? t);
}
function setupTimeline() {
  $("replay-scrub").min = replay.from;
  $("replay-scrub").max = replay.to;
  battleReview.prepare(replay.battle);
}
function playScope(scope, first = false, momentIndex = 0, broadcastPair) {
  const gait = scope === "stride", t = replay?.position() ?? 0;
  const rate = gait ? 0.25 : replay?.rate ?? 0.5;
  replay = finishReplay(game.race, undefined, scope, momentIndex, scope === "battle" ? broadcastPair ?? battleReview.current : undefined);
  scope = replay.scope;
  replay.setRate(rate);
  $("moment-picker").hidden = scope !== "moment";
  $("moment-picker").value = String(momentIndex);
  if (gait) focusFootfall(cameraState.selected,t);
  $("previous-hoof").hidden = $("next-hoof").hidden = !gait;
  $("replay-change").hidden = !gait || !game.race.plan[cameraState.selected].leadChanges;
  $("replay-line").hidden = gait;
  if (gait) $("subject-label").setAttribute("aria-live","polite");
  else $("subject-label").removeAttribute("aria-live");
  $("replay-scope").value = scope;
  setupTimeline();
  $("replay-rate").value = String(replay.rate);
  const pickNote = $("replay-pick-note");
  pickNote.hidden = !replay.battle && scope !== "pick" && scope !== "duel" && scope !== "relay";
  if (cameraState.openingReplay) {
    updateCamera(previousView.horse, forceMap ? "radar" : "track", null);
  } else if (replay.battle) {
    updateCamera(replay.battle.runner, "duel", null);
  } else if (scope === "moment") {
    updateCamera(raceMoments(game.race)[momentIndex].leader, checkpoints[momentIndex].camera);
  } else if (scope === "duel") {
    pickNote.textContent = "你揀嘅" + duelMargin(game.race);
    updateCamera(game.race.duel.runner, "duel", null);
  } else if (scope === "relay") {
    const result = game.race.relay.results[momentIndex];
    pickNote.textContent = relayNames[momentIndex] + " · " + horses[result.runner].name + " · " +
      result.seconds.toFixed(3) + " 秒 · 第 " + result.rank + " 快 · +" + result.points + " 分";
    updateCamera(result.runner, "track", null);
  } else if (scope === "pick") {
    const race = game.race;
    const { runner, rank, raceTime, checkpointRank } = race.latePick;
    const frame = snapshotAt(race, raceTime);
    const bend = checkpointRank !== undefined;
    const { gap, label } = latePickForm(frame, snapshotAt(race, raceTime - trendSeconds), runner,
      bend ? frame.order[1] : undefined);
    const finalRank = race.settlement.order.indexOf(runner) + 1;
    pickNote.textContent = horses[runner].name + " · 揀馬時第 " + rank + " 位、" + (bend ? "距前二 " + gap.slice(1) : gap) +
      " · 近 " + trendSeconds + " 秒" + label + (bend
        ? " · 入直路第 " + checkpointRank + " 位" : " · 最終第 " + finalRank + " 名");
    updateCamera(runner, "duel");
  } else {
    updateCamera(first ? game.race.settlement.order[0] : cameraState.selected,
      first || (gait && !forceMap) || cameraState.cam === "line" ? "track" : cameraState.cam);
  }
  stage?.cut();
  display();
}
function beginReplay(scope = "finish", momentIndex = 0, broadcastPair) {
  if (replay || game.race.phase !== "settled") return;
  if (straightLock?.front) returnFromFront();
  unlock();
  const picker = $("crossing-rank");
  picker.replaceChildren(...game.race.settlement.order.map((i,rank) =>
    new Option("第 " + (rank+1) + " 名壓線 · " + pad(horses[i].number) + " " + horses[i].name,String(i))));
  previousView = { horse: cameraState.selected, cam: cameraState.cam, ticket: cameraState.ticketId, budgetAttempt: game.budgetAttempt };
  playScope(scope, true, momentIndex, broadcastPair);
  $("replay-play").focus({ preventScroll: true });
}
$("replay-scope").onchange = e => playScope(e.target.value);
$("replay-scope").onkeydown = e => {
  if (!replay || e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const step = e.key === "PageDown" ? 1 : e.key === "PageUp" ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  if (e.repeat) return;
  const available = Array.from(e.currentTarget.options).filter(o => !o.hidden && !o.disabled);
  const current = available.findIndex(o => o.selected);
  if (current >= 0 && available[current + step]) playScope(available[current + step].value);
};
function leaveReplay() {
  replay = null;
  $("subject-label").removeAttribute("aria-live");
  updateCamera(previousView.horse, previousView.cam, previousView.ticket ?? null);
  previousView = null;
  stage?.cut();
}
$("watch-replay").onclick = $("fs-replay").onclick = () => beginReplay();
$("review-pick").onclick = $("review-duel").onclick = event => {
  beginReplay(event.currentTarget.id === "review-duel" ? "duel" : "pick");
  const deck = $("replay-deck");
  if (!$("stage").contains(deck)) {
    if (replay?.scope === "duel") $("stage").scrollIntoView({ block: "start" });
    else deck.scrollIntoView({ block: "nearest" });
  }
};
$("replay-play").onclick = () => {
  unlock();
  replay.toggle();
  stage?.cut();
  tick();
};
for (const [button,direction] of [["previous-hoof","previous"],["next-hoof","next"]]) {
  $(button).onclick = () => {
    const event = replay.footsteps(cameraState.selected)[direction];
    if (event) pauseReplayAt(event.time);
  };
}
$("replay-change").onchange = (e) => {
  if (!e.target.value) return;
  const hit = replay.changeFootfall(cameraState.selected,Number(e.target.value));
  e.target.value = "";
  if (hit) pauseReplayAt(hit.time);
};
function pauseReplayAt(t) {
  replay.pauseAt(t);
  stage?.cut();
  tick();
}
function freezeBattle(post) {
  if (!replay?.battle) return;
  updateCamera(replay.battle.runner, "duel", null);
  pauseReplayAt(post ? replay.to : replay.battle.event);
}
$("freeze-battle").onclick = () => freezeBattle(false);
$("battle-post").onclick = () => freezeBattle(true);
$("replay-scrub").oninput = (e) => {
  const t = Number(e.target.value);
  pauseReplayAt(t >= replay.to - Number(e.target.step) ? replay.to : t);
};
$("replay-scrub").onkeydown = e => {
  if (e.key !== "Home" && e.key !== "End") return;
  e.preventDefault();
  pauseReplayAt(e.key === "Home" ? replay.from : replay.to);
};
$("replay-rate").onchange = (e) => {
  replay.setRate(Number(e.target.value));
  syncSound();
};
function reviewCrossing(runner) {
  const crossing = replay.crossing(runner);
  replay.pauseAt(crossing.time);
  updateCamera(runner,"line");
  stage?.cut();
  tick();
}
$("replay-gate").onclick = () => {
  if (cameraState.openingReplay)
    pauseReplayAt(atOpenGate(replay.position()) ? replay.from : GATE_OPEN_SECONDS);
};
$("replay-line").onclick = () => {
  reviewCrossing(game.race.settlement.order[0]);
  $("crossing-rank").focus({preventScroll:true});
};
$("crossing-rank").onchange = e => reviewCrossing(Number(e.target.value));
$("replay-exit").onclick = () => {
  leaveReplay();
  display();
  const full = document.fullscreenElement || $("stage").classList.contains("expanded");
  $(full ? "fs-replay" : "watch-replay").focus({ preventScroll: true });
};
$("full").onclick = async () => {
  const el = $("stage");
  if (document.fullscreenElement) await document.exitFullscreen();
  else if (el.requestFullscreen) {
    try {
      await el.requestFullscreen();
    } catch {
      el.classList.toggle("expanded");
    }
  } else el.classList.toggle("expanded");
  fullInfo();
};
function setCinema(active) {
  if ($("stage").classList.contains("cinema") === active) return;
  $("stage").classList.toggle("cinema", active);
  if (active && straightLock?.preview) {
    const pair = [cameraState.selected, straightLock.rival];
    previewGridPair(null);
    pausedCallPair = pair;
  } else if (!active && pausedCallPair) {
    const pair = pausedCallPair;
    pausedCallPair = null;
    previewGridPair(pair,true);
  }
  $("cinema").setAttribute("aria-pressed", String(active));
  $("cinema").textContent = active ? "顯示控制" : "淨畫面";
  stage?.cut();
}
$("cinema").onclick = () => setCinema(!$("stage").classList.contains("cinema"));
function fullInfo() {
  const full =
    !!document.fullscreenElement || $("stage").classList.contains("expanded");
  if (!full) setCinema(false);
  $("full").innerHTML = icon(full ? "shrink" : "expand");
  $("full").setAttribute("aria-label", full ? "離開全螢幕" : "全螢幕");
  if (full) {
    $("stage").append($("replay-deck"), $("order-strip"), $("late-pick"), $("audio-controls"));
    $("audio-controls").append($("sound-master"));
    $("fullscreen-call").before($("live-story"));
    $("fs-replay").before($("start"), $("speed"));
  } else {
    $("full").before($("sound-master"));
    shell.restore();
  }
}
document.addEventListener("fullscreenchange", fullInfo);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("stage").classList.contains("expanded")) {
    $("stage").classList.remove("expanded");
    fullInfo();
    e.preventDefault();
    return;
  }
  if (
    document.body.dataset.screen !== "race" || $("dialog").open ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    /INPUT|SELECT/.test(e.target.tagName)
  )
    return;
  const shortcut = /^[1-9]$/.test(e.key) && liveCameras[Number(e.key) - 1];
  if (!forceMap && shortcut) updateCamera(cameraState.selected, shortcut.id, null);
});
function dialog(title, html) {
  $("dialog-title").textContent = title;
  $("dialog-body").innerHTML = html;
  $("dialog").showModal();
}
let renderForm;
$("compare-horses").onclick = () => {
  const [first, second] = selectedPicks();
  showHorseGuide(first, second ?? favouriteSlot());
};
function showHorseGuide(first, second) {
  dialog(game.race.phase === "settled" ? "賽後拆局" : "馬房情報", '<div id="form-comparison"></div>');
  renderForm = mountFormGuide($("form-comparison"), () => game, first, runner => {
    if (game.race.phase !== "open") return;
    if (podiumMarket(market)) setPodiumPicks(replaceRunner(selectedPicks(), 0, runner));
    else {
      $("pick").value = String(runner);
      pickMarket(market);
    }
    updateCamera(runner);
    $("dialog").close();
    $("pane-slip").scrollTop = 0;
    focusSlip();
  }, {
    second,
    onPin: budget || match ? null : runner => act(g => {
      const id = runnerId(g.race, runner);
      if (g.favourite === id) delete g.favourite;
      else g.favourite = id;
    }),
    onReplay: index => {
      if (game.race.phase !== "settled") return;
      $("dialog").close();
      if (replay) playScope("moment", false, index);
      else beginReplay("moment", index);
      $("stage").scrollIntoView({ block: "nearest" });
    },
  });
}
let renderPlayerCard;
function showMeet(event, versus = false) {
  dialog("賽日積分",
    '<div class="meet-board"><div class="meet-board-header">' +
    '<label for="meet-select" class="sr-only">選擇賽日</label><select id="meet-select"></select>' +
    '<p id="meet-summary" role="status"></p></div>' +
    (analyst ? '<section id="analyst-day" aria-label="賽日對決"></section>' : '') +
    '<details id="player-card" class="player-card"></details>' +
    '<div id="duel-board"></div><div id="relay-board"></div>' +
    '<table aria-label="馬匹賽日積分"><thead><tr>' +
    '<th scope="col">名次</th><th scope="col">馬匹</th><th scope="col">頭馬</th><th scope="col">積分</th>' +
    '</tr></thead><tbody id="meet-rows"></tbody></table>' +
    '<p class="meet-rules">每場第 1 至 6 名得 ' + pointsByRank.join("、") +
    ' 分。同分先比頭馬次數，再比最近一場名次。</p></div>');
  $("meet-select").onchange = renderMeet;
  $("player-card").open = versus || event?.currentTarget?.id === "player-card-button";
  renderPlayerCard = mountMeetCard($("player-card"), async (runner, number) => {
    if (busy || !ready) return;
    if (!await act(g => selectMeetRunner(g, runner, number))) {
      const feedback = $("player-card")?.querySelector(".card-feedback");
      if (feedback) feedback.textContent = $("message").textContent;
    }
  });
  renderMeet();
}
function renderMeet() {
  const current = meetNumber(game.race.number);
  const picker = $("meet-select");
  const meets = availableMeets(game.history, current);
  const selection = meets.includes(Number(picker.value)) ? Number(picker.value) : current;
  const options = meets.map(day => new Option("賽日 " + format(day) + (day === current ? "（本日）" : ""), day));
  if (picker.textContent !== options.map(option => option.textContent).join("")) {
    picker.replaceChildren(...options);
  }
  picker.value = String(selection);
  if (analyst) $("analyst-day").innerHTML = analystBoard(game, selection);
  renderPlayerCard(game, selection);
  if (showDuel) $("duel-board").innerHTML = duelBoard(game.history, selection);
  if (showRelay) $("relay-board").innerHTML = relayBoard(game.history, selection);
  const { rows, completed, champion } = meetStandings(game.history, selection);
  const horses = fieldOf(game.history.find(result => meetNumber(result.number) === selection) ?? game.race);
  const summary = champion
    ? "總冠軍 " + horses[champion.runner].name
    : "已跑 " + completed + "／" + racesPerMeet + " 場";
  if ($("meet-summary").textContent !== summary) $("meet-summary").textContent = summary;
  $("meet-rows").innerHTML = rows.map(({ runner, wins, points }, rank) => {
    const horse = horses[runner];
    return '<tr><td>' + (completed ? rank + 1 : "—") + '</td><th scope="row">' +
      '<span class="number-tile" style="--silk:' + horse.color + '">' + pad(horse.number) + '</span>' +
      horse.name + '</th><td>' + wins + '</td><td><strong>' + points + '</strong></td></tr>';
  }).join("");
}
$("meet-button").onclick = showMeet;
$("duel-strip").onclick = showMeet;
$("player-card-button").onclick = showMeet;
$("close").onclick = () => $("dialog").close();
$("dialog").onclick = (e) => {
  if (e.target === $("dialog")) $("dialog").close();
};
$("rules-button").onclick = () =>
  dialog(
    "遊戲玩法 · v" + version,
    "<ul><li><b>賽前落注</b><span>起始有 1,000 枚虛擬代幣。可以先睇本場步速，再選馬同注碼。每注由 10 枚起，以 10 枚為單位。同場可落多張注單，相同組合及注碼要再確認，開跑前可取消。</span></li>" +
    "<li><b>追返張注</b><span>直播下方顯示注單同當刻要追嘅馬。撳注單就跟拍，撳旁邊張數切換注單。「暫中」只按現時馬位計，過線後以正式賽果為準。完場撳「重溫」可以睇關鍵兩駒。</span></li>" +
    "<li><b>直播聲音</b><span>撳「開聲」聽現場聲，撳「有聲」就全部靜音。音樂、音效同「報馬」可以分開開關，遊戲會記住你嘅選擇。「粵語現場短評」係內置錄音。裝置有粵語聲線，仲可以喺設定揀「裝置朗讀字幕」。</span></li>" +
    "<li><b>九格爭霸</b><span>自由場免費玩，唔影響投注。揀格再揀馬，頭馬跑滿 200 米，兩駒中跑前嗰邊得格。之後對手再揀一格。先連三格就贏，滿盤無連線就鬥格數。八線圖鑑會記低勝出路線同兩場快攻。</span></li>" +
    "<li><b>用盾叫陣</b><span>每局得一面盾。搶格後想改攻另一格，撳「用盾叫陣」，揀空格睇雙駒走勢。揀馬先會用盾，估中邊匹先過線就贏嗰格，估錯對手得格。原格留空。餘 600 米前可撤回。</span></li>" +
    "<li><b>留盾守格</b><span>冇叫陣，餘 600 米就揀最接近嘅兩駒邊匹先過線。冇揀就用當時跑前嗰匹。用盾估錯留空。頭段失格亦可押盾反攻，追兵先過線就贏今場兩格，輸就失兩格。餘 300 米截止，之前可撤回反攻。</span></li>" +
    "<li><b>三段接力</b><span>正賽同賽季撳「免費組隊」，三棒用三匹唔同嘅馬。開跑後可改下一棒，領放馬過分段線即鎖定。按每駒跑該段嘅用時排名，由快至慢得 10、6、4、3、2、1 分。每場 12 分銅牌、18 分銀牌、24 分金牌。只計接力分，唔影響代幣。</span></li>" +
    "<li><b>賽季生涯</b><span>每季 12 個賽日，24 匹馬輪流出賽。撳賽季橫額揀主力馬，同日由下一場開跑計分，選定一場攞雙倍積分。主力得分獨立於投注同六場心水卡，唔落注都可以升級。</span></li>" +
    "<li><b>馬房情報</b><span>比較兩匹馬嘅出閘、爆發、耐力同末段。適性按途程同步速計算，最近五場名次亦會影響新賽事嘅開盤權重。撳星號可設定正賽下一場預設跟拍馬，投注選擇維持不變。</span></li>" +
    "<li><b>賽後拆局</b><span>完場後喺賽果撳「賽後拆局」，揀兩匹馬比較分段名次、實跑路程同最後 400 米時間。撳走位圖下方嘅分段就可以重播。</span></li>" +
    "<li><b>基本玩法</b><span>獨贏揀頭馬，位置揀頭兩名其中一匹，連贏揀頭兩匹而不分先後，二重彩要順序揀中第一名同第二名。派彩按落注時顯示嘅賠率計算，包含本金。</span></li>" +
    "<li><b>三甲玩法</b><span>正賽同賽季可揀單T或三重彩。單T揀中頭三匹就得，三重彩要連次序都啱。撳上排揀位置，再撳下排換馬，已選嘅馬可以互調。開跑後撳注單馬號跟拍，✓ 代表當刻符合該格要求。</span></li>" +
    "<li><b>封盤及觀賽</b><span>確認投注後可撳注單下方嘅跟拍掣開跑。純觀賽可撳「不投注開跑」。點走位列馬號揀焦點。按 1 至 3 切換跟拍、俯視或長鏡，4 睇全場並可點馬，5 開自動導播，8 用雙駒跟拍睇焦點馬同對手。可選 2× 轉播。</span></li>" +
    "<li><b>直路追擊</b><span>最後 320 米，綠色係焦點馬，米色係對手。近四秒走勢線高過虛線代表焦點馬領先。撳「鎖定兩駒」跟住呢一對到衝線，解除後返回原本機位。鎖定唔會落注。</span></li>" +
    "<li><b>交鋒重溫</b><span>完場後揀兩駒，重睇最後 320 米嘅反超或最近一刻。拖動走勢圖可以前後睇，綠線喺中線以上代表焦點馬領先。撳「壓線」停喺兩駒之中第一匹過線嗰刻。3D 定格會單獨顯示兩駒，圓圈標示馬鼻。</span></li>" +
    "<li><b>臨場判決</b><span>末段 200 米留意領先兩駒嘅實際距離。用自動導播跟住其中一匹，頭兩匹相差 0.1 秒以內，核實賽果後會短暫定格。撳頭馬結果可再睇壓線，手動鏡頭會保留。</span></li>" +
    "<li><b>賽日對決</b><span>喺正賽免費同馬評員比六場，兩邊各自每匹馬限用一次。第 1 至 6 名得 10、6、4、3、2、1 分。可用心水卡預排，封盤前可改派，雙方揀同一匹就打和。跳過嗰場唔計分，唔影響代幣。</span></li>" +
    "<li><b>兩關過關券</b><span>連續兩場揀位置。首關中咗可以兌現，亦可以帶住回報續攻，兩關都中嘅派彩加 10%。第二場直接開跑會自動兌現未續攻嘅回報。</span></li>" +
    "<li><b>分段競猜</b><span>每場可以免費估一次。跑過頭 100 米後，揀暫排第 3 至 6 位嘅馬追入前二，差距會同第 2 位比較。亦可以留到入直路揀頭馬，最後 200 米截止。用 2× 轉播時，可撳「直路轉 1×」預留揀馬時間。收起競猜面板後倒數會繼續。</span></li>" +
    "<li><b>衝線單挑</b><span>正賽同賽季餘 200 米時，揀距離最接近嘅兩駒之中邊匹先過線，餘 80 米截止。連中依次得 10、15、20 分，之後每次 20 分。估錯或跳過會斷連勝。單挑每日重新計分，唔影響代幣或主力馬積分。</span></li>" +
    "<li><b>六場限額挑戰</b><span>獨立用 " + BUDGET_START + " 枚代幣跑六場，完場餘額達 " + BUDGET_GOAL + " 枚就過關。途中可以跳過投注，無代幣補充，競猜以分數另計。</span></li>" +
    "<li><b>派彩及存檔</b><span>全場衝線後一次過結算，正賽保存最近 20 場，賽季生涯保存今季全部場次。本機瀏覽器記錄進度。代幣只供遊戲使用。餘額不足 10 枚且無未結算注項時可免費補充。</span></li></ul>" +
    '<p>看台聲取自 Canukfa 嘅 <a href="https://freesound.org/people/Canukfa/sounds/143306/">crowd at the fence during a race.wav</a>，經剪輯、濾音、分層、壓縮及循環處理。<a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a></p>' +
    '<p>草地蹄聲由 Joseph Sardin 錄製，終點歡呼取自 FoolBoyMedia，均為 CC0。現場粵語短評採用離線合成聲，設定可切換至裝置朗讀。<a href="./licenses/track-audio.txt" target="_blank" rel="noopener">錄音來源與剪輯說明</a></p>',
  );
$("history-button").onclick = () =>
  dialog(
    "最近賽績",
    game.history.length
      ? game.history
          .map(
            (r) =>
              '<details class="history-row"><summary>R' +
              pad(r.number) +
              "　" +
              r.name +
              "　" + courseOval(r).name + " " + distanceLabel(courseLength(r)) + " · " + surfaceOf(r).name +
              "　·　派彩 " +
              format(r.paid) +
              "</summary><p>" +
              r.order.map((i, j) => j + 1 + ". " + fieldOf(r)[i].name).join("　") +
              "</p><p>投注 " +
              format(r.stake) +
              " 枚　·　派彩 " +
              format(r.paid) +
              " 枚</p>" +
              (r.latePick ? "<p>" + (r.latePick.kind === "bend" ? "彎位競猜" : "尾段預測") +
                " · " + describeLatePick(r.latePick, predictionUnit, undefined, fieldOf(r)) + "</p>" : "") +
              (r.duel ? "<p>衝線單挑 · " + duelMargin(r) + " · +" + r.duel.points + " 分</p>" : "") +
              (r.relay ? "<p>" + relaySummary(r) + "</p>" : "") +
              (r.carry ? "<p>過關券 · " + describeCarry(r.carry, r.number) + "</p>" : "") +
              r.tickets
                .map(
                  (t) =>
                    "<p>" +
                    markets[t.market] +
                    "　" +
                    picksText(t, fieldOf(r)) +
                    "　" +
                    t.stake +
                    " × " +
                    t.price.toFixed(1) +
                    "　→　" +
                    t.paid +
                    " 枚 · " + ticketFinish(t, r.order) + "</p>",
                )
                .join("") +
              "</details>",
          )
          .join("")
      : '<p class="empty-ticket">第一場完賽後，呢度會記錄名次、注項同派彩。</p>',
  );
function drawRadar(s = snapshotIfRunning()) {
  if (!mapCanvas.hidden) paintMap(game.race.plan, s?.ds, cameraState.selected,
    cameraState.parade ? cameraState.paradeTime : null, cameraState.ticketPartner, s?.t);
}
function snapshotIfRunning() {
  return replay ? snapshotAt(game.race, replay.position()) : game.race.plan ? snapshot(game.race) : null;
}
function enableMap(err) {
  console.warn("3D rendering unavailable", err);
  stage?.stop();
  stage = null;
  forceMap = true;
  $("race-canvas").hidden = true;
  const note = document.createElement("span");
  note.className = "fallback-note";
  note.id = "map-unavailable";
  mapCanvas.setAttribute("aria-describedby", note.id);
  note.textContent = "2D 走位圖 · 3D 未能載入，可重新整理再試";
  $("stage").append(note);
  $("stage").dataset.render = "2d";
  $("light-picker").hidden = true;
  $("camera-switch").hidden = true;
  $("fs-camera").disabled = true;
}
function prepareStageVenue(oval) {
  stageOval = oval;
  ready = false;
  const loading = $("loading");
  loading.textContent = "載入" + oval.name + "…";
  loading.hidden = false;
  stage.setCourse(oval).then(() => {
    if (stageOval === oval && stage) $("stage").dataset.venue = oval.id;
  }).catch(err => {
    if (stageOval === oval && stage) enableMap(err);
  }).finally(() => {
    if (stageOval !== oval || saveOutdated) return;
    loading.hidden = true;
    ready = true;
    display();
  });
}
let saveOutdated = false;
function reportSave(state) {
  const notice = $("save-warning");
  if (!notice.hidden && state !== "outdated") $("loading").textContent = "正在載入馬場";
  notice.hidden = state === "saved";
  notice.textContent = {
    blocked: "等緊更新存檔。請關閉其他舊版 Turfline 分頁，呢頁會自動繼續。",
    temporary: "暫存模式 · 未能儲存進度。重新整理或關閉分頁會失去今次嘅注單同賽績。",
    outdated: "另一個分頁已更新遊戲，請重新整理再繼續。",
  }[state] ?? "";
  if (state === "blocked") $("loading").textContent = notice.textContent;
  if (state === "outdated") {
    saveOutdated = true;
    ready = false;
    $("loading").textContent = notice.textContent;
    $("loading").hidden = false;
  }
}
const shell = mountShell({
  version, special: !!(season || budget || match || challenge), challenge,
  onCamera: cam => {
    if (!replay && !challenge) updateCamera(cameraState.selected, cam, null);
  },
  onReturn: () => stage?.cut(),
});
async function init() {
  const [key, initial] = challenge ? ["challenge:" + challenge, () => newChallenge(challenge)]
    : match ? ["match:" + match, () => newMatch(match)]
    : season ? ["season", newSeasonGame]
    : budget ? ["budget", newBudgetGame] : ["player", newGame];
  save = await openGameSave(key, initial, reportSave);
  game = await save.read();
  save.channel?.addEventListener("message", () =>
    readLatest().catch(() => status("同步失敗，重新載入可繼續。")),
  );
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) readLatest();
  });
  pickMarket("win");
  display();
  $("light-picker").hidden = false;
  // Keep menu music running without downloading the 3D stage on launch.
  setInterval(() => {
    if (ready) tick();
    else syncSound();
  }, 100);
  await shell.entered;
  try {
    const { startStage } = await import("./stage.js");
    stageOval = courseOval(game.race);
    stage = await startStage($("race-canvas"), cameraState, () => {});
    $("stage").dataset.render = "3d";
    $("light-picker").hidden = false;
    $("stage").dataset.venue = stageOval.id;
    const canvas = $("race-canvas");
    canvas.addEventListener("webglcontextlost", () => {
      const note = $("loading");
      note.replaceChildren(
        document.createTextNode("3D 畫面中斷，注單已保留。"),
      );
      const retry = document.createElement("button");
      retry.className = "retry";
      retry.textContent = "重新載入";
      retry.onclick = () => location.reload();
      note.append(retry);
      note.hidden = false;
    });
    canvas.addEventListener("webglcontextrestored", () => {
      $("loading").hidden = true;
      stage?.cut();
    });
  } catch (err) {
    enableMap(err);
  }
  if (saveOutdated) return;
  $("loading").hidden = true;
  ready = true;
  display();
}
init().catch((e) => {
  $("save-warning").hidden = false;
  $("save-warning").textContent = $("loading").textContent = "未能開啟遊戲，請重新載入。";
  console.error(e);
});
