import { compareMatch, matchResult, shareMatchResult } from "./friend-match.js";
import { courseOval, venueForRace } from "./course.js";
import { distanceLabel, metresForRace } from "./race-distance.js";
import { matchComplete, MATCH_RACES, MATCH_START } from "./race.js";
import { copyGameLink } from "./share-link.js";

const format = n => n.toLocaleString("zh-HK");
const tokens = n => format(n) + " 枚";
const cell = row => row ? tokens(row[0]) + " → " + tokens(row[1]) + " · " + row[2] + " 分" : "—";

export function mountFriendMatch(code, opponent, invalidResult) {
  const panel = document.getElementById("match-panel");
  const status = panel.querySelector("#match-status");
  const intro = panel.querySelector("#match-info");
  const heading = panel.querySelector("#match-title");
  const copyInvite = panel.querySelector("#match-invite");
  const copyResult = panel.querySelector("#match-result");
  const message = panel.querySelector("#match-message");
  const input = panel.querySelector("#match-url");
  const board = panel.querySelector("#match-board");
  panel.hidden = false;
  panel.querySelector("#match-rules").textContent = MATCH_START + " 枚起步 · 同賽程同賠率 · 比餘額，同額比競猜分";
  panel.querySelector("#match-programme").textContent = Array.from({ length: MATCH_RACES }, (_, i) => {
    const number = i + 1;
    return courseOval({ venue: venueForRace(number) }).name + " " + distanceLabel(metresForRace(number));
  }).join(" ／ ");
  panel.querySelector("#match-invalid").hidden = !invalidResult;
  async function share(result) {
    const address = new URL(location.href);
    address.search = new URLSearchParams({ match: code, ...(result && { result }) }).toString();
    address.hash = "";
    await copyGameLink(address.href, input, message, result ? "已複製賽果連結。" : "已複製對戰連結。");
    // With large controls the manual link can sit behind the replay bar.
    message.scrollIntoView({ block:"nearest", behavior:"instant" });
  }
  copyInvite.onclick = () => share();
  return game => {
    const player = matchResult(game);
    const complete = matchComplete(game);
    const compared = complete && opponent;
    const outcome = invalidResult ? "未能核對" :
      compared ? ["對手勝出", "打和", "你勝出"][compareMatch(player, opponent) + 1] : "對戰已完成";
    // Keep the rules first at entry, then put the result and actions together.
    if (game.race.phase === "settled") {
      if (intro !== panel.lastElementChild) panel.append(intro);
    } else if (heading.nextElementSibling !== intro) heading.after(intro);
    const line = (complete ? outcome : "第 " + game.race.number + "／" + MATCH_RACES + " 場") +
      " · 餘額 " + tokens(game.balance) + " · 競猜 " + player.points + " 分" +
      (!complete && opponent ? " · 對手已交賽果" : "");
    if (status.textContent !== line) status.textContent = line;
    copyResult.hidden = !complete;
    copyResult.onclick = () => share(shareMatchResult(game));
    board.hidden = !complete;
    if (!complete) return "對戰 " + game.race.number + "／" + MATCH_RACES;
    board.querySelector("caption").textContent = compared
      ? "對手餘額 " + tokens(opponent.balance) + " · 競猜 " + opponent.points + " 分" : "本局各場投注同派彩";
    board.querySelector("#match-peer-label").hidden = !compared;
    board.querySelector("tbody").innerHTML = player.rows.map((row, i) => '<tr><th scope="row">' + (i + 1) +
      '</th><td>' + cell(row) + '</td>' + (compared ? '<td>' + cell(opponent.rows[i]) + '</td>' : '') + '</tr>').join("");
    return outcome;
  };
}
