import { reviewBattle } from "./battle-review.js";
import { shutterLink } from "./shutter.js";
import { fieldOf } from "./roster.js";

const $ = id => document.getElementById(id);
const bib = horse => String(horse.number).padStart(2, "0");
const raceKey = race => [race.number, ...race.plan.map(h => h.finish)].join("/");
const metres = gap => gap < 0.05 ? "不足 0.1 米" : gap.toFixed(1) + " 米";

// A viewing preference belongs to this tab only. No writes to the race or wallet.
export function mountBattleReview(mode, watch, savedGame) {
  const key = "turfline.battle." + mode;
  const selectors = [$("battle-a"), $("battle-b")];
  let saved, race, review;
  try { saved = JSON.parse(sessionStorage.getItem(key)); } catch { /* Private tab. */ }

  function remember(r, runner, rival) {
    saved = { race: raceKey(r), runner, rival };
    try { sessionStorage.setItem(key, JSON.stringify(saved)); } catch { /* In memory only. */ }
  }
  function select(runner, rival) {
    review = reviewBattle(race, runner, rival);
    if (!review) return;
    selectors[0].value = String(runner);
    selectors[1].value = String(rival);
    const shutter = $("battle-shutter");
    const link = mode === "player" && savedGame() && shutterLink(race,runner,rival);
    shutter.hidden = !link;
    if (link) {
      shutter.href = link;
      shutter.textContent = "影 " + bib(fieldOf(race)[runner]) + " 號壓線";
    }
    const { first, seconds, pass, left, gapAt, event } = review;
    const win = fieldOf(race)[first].name;
    const margin = seconds < 0.001 ? "不足 0.001 秒" : seconds.toFixed(3) + " 秒";
    const result = seconds === 0 ? "同時過線" : win + "快 " + margin;
    const where = left < 0.5 ? "壓線前" : "終點前 " + Math.round(left) + " 米";
    $("battle-summary").textContent = pass ? where + "反超 · " + result
      : "最近相距" + metres(Math.abs(gapAt(event))) + " · " + result;
  }
  selectors.forEach((el, i) => {
    el.onchange = () => {
      const pair = selectors.map(s => Number(s.value));
      if (pair[0] === pair[1]) pair[1 - i] = i ? review.rival : review.runner;
      select(...pair);
      remember(race, ...pair);
    };
  });
  $("review-battle").onclick = watch;
  return {
    remember,
    choose(r, runner, rival) {
      if (!race || !r.settlement || raceKey(race) !== raceKey(r) || runner === rival) return false;
      select(runner, rival);
      if (!review) return false;
      remember(r, runner, rival);
      return true;
    },
    get current() { return review; },
    show(r, ready, replay, fallback) {
      $("battle-review").hidden = !ready || !!replay || !r.settlement;
      if (!r.settlement) {
        race = review = undefined;
        return;
      }
      if (race && raceKey(race) === raceKey(r)) return;
      race = r;
      const field = fieldOf(race);
      for (const el of selectors) {
        el.replaceChildren(...race.settlement.order.map(i =>
          new Option(bib(field[i]) + " " + field[i].name, String(i))));
      }
      if (saved?.race === raceKey(race)) select(saved.runner, saved.rival);
      else review = undefined;
      if (!review) select(...(fallback ?? race.settlement.order.slice(0, 2)));
    },
    prepare(battle) {
      $("freeze-battle").hidden = $("battle-post").hidden = !battle;
      $("battle-chart").toggleAttribute("hidden", !battle);
      $("replay-deck").classList.toggle("battle-playback", !!battle);
      if (!battle) return;
      $("freeze-battle").textContent = battle.pass ? "定格反超" : "最接近";
      const scale = 15 / Math.max(0.1, ...battle.trace.map(Math.abs));
      $("review-trace").setAttribute("points", battle.trace.map((gap, i) =>
        (i * 100 / (battle.trace.length - 1)).toFixed(2) + "," + (18 - gap * scale).toFixed(2)).join(" "));
      positionLine("review-event", battle, battle.event);
    },
    draw(battle, t) {
      positionLine("review-cursor", battle, t);
      const field = fieldOf(race);
      const a = field[battle.runner], b = field[battle.rival];
      const gap = battle.gapAt(t);
      const call = Math.abs(gap) < 0.005 ? "並排" : gap > 0 ? "領先" : "落後";
      const gapText = call === "並排" ? "" : " " + metres(Math.abs(gap));
      const note = bib(a) + " " + a.name + " " + call + " " + bib(b) + " " + b.name + gapText;
      if ($("replay-pick-note").textContent !== note) $("replay-pick-note").textContent = note;
    },
  };
}

function positionLine(id, battle, time) {
  const x = (100 * (time - battle.from) / (battle.to - battle.from)).toFixed(2);
  $(id).setAttribute("x1", x);
  $(id).setAttribute("x2", x);
}
