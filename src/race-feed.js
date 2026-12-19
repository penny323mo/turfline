import { courseOval, LENGTH } from "./course.js";
import { fieldOf } from "./roster.js";

// The caller and the captions share one observation. In particular, a photo
// finish cannot be called from the race plan or from a future snapshot.
function sectionOf(race, left) {
  const oval = courseOval(race);
  if (left === 0) return "line";
  if (left <= 50) return "fifty";
  if (left <= 100) return "one";
  if (left <= 200) return "two";
  if (left <= oval.straight) return "straight";
  return left <= LENGTH - oval.bendEntry ? "bend" : "off";
}

function marker(section, first, second, gap) {
  const margin = gap <= 1.5 ? first + "同" + second + "拍住上！"
    : first + "領先" + second + " " + gap.toFixed(1) + " 米。";
  switch (section) {
    case "off": return ["開閘！六匹馬一齊搶出！","off"];
    case "bend": return ["轉入彎位，" + first + "帶住馬群。","bend"];
    case "straight": return ["轉入最後直路！" + first + "帶頭。","straight"];
    case "two": return ["最後二百米！" + margin,"two"];
    case "one": return ["最後一百米！" + margin,"one"];
    case "fifty": return ["仲有五十米！" + margin,gap <= 1.5 ? "level" : undefined];
    case "line": return gap <= 1.5 ? ["兩駒好接近！等候判決。","photo"] : [first + "已經過線！","line"];
  }
}

export function createRaceFeed() {
  let number, last, section, leader, since, contender, identifyAt;
  return function observe(race, frame) {
    if (!frame) { last = section = undefined; return; }
    const { t, remaining } = frame;
    const continuous = number === race.number && last !== undefined && t >= last && t - last < .7;
    if (!continuous) section = undefined;
    last = t;
    number = race.number;
    if (t < 0) { section = undefined; return; }
    const field = fieldOf(race);
    const [a,b] = frame.order;
    const settled = race.phase === "settled" && race.settlement;
    const current = settled ? "result" : sectionOf(race,remaining);
    if (current !== section) {
      // Joining a section updates its text silently. A live marker can still
      // have a caption for the device voice without a matching recording.
      const markerEvent = (caption,clip) => continuous ? { caption,clip } : { caption,silent:true };
      section = current;
      leader = a;
      contender = undefined;
      // At the break and the 200 m marker, wait for a clear order before
      // naming a leader. A pass during the wait has its own, stronger call.
      identifyAt = !continuous ? undefined :
        section === "off" ? t+3.8 : section === "two" ? t+1.8 : undefined;
      if (settled) {
        const winner = field[settled.order[0]];
        return markerEvent(winner.name + "勝出！","result" + winner.number);
      }
      const gap = Math.abs(frame.ds[a] - frame.ds[b]);
      return markerEvent(...marker(section,field[a].name,field[b].name,gap));
    }
    if (settled || remaining === 0) return;
    if (leader === a) {
      contender = undefined;
      if (identifyAt !== undefined && t >= identifyAt) {
        identifyAt = undefined;
        const gap = frame.ds[a] - frame.ds[b];
        if (gap > (section === "off" ? .3 : 2.5)) {
          return { caption:field[a].name + "帶頭，領先" + field[b].name + " " + gap.toFixed(1) + " 米。",
            clip:"lead" + field[a].number };
        }
      }
      return;
    }
    if (contender !== a) { contender = a; since = t; return; }
    // Let the pack sort itself out. A decisive switch in the final strides
    // needs a much quicker response than a brief nose in front on the bend.
    if (t - since < (remaining <= 100 ? .12 : .75)) return;
    identifyAt = undefined;
    const old = leader;
    leader = a;
    contender = undefined;
    return {
      caption:field[a].name + "越過" + field[old].name + "，升上首位！",
      clip:"pass" + field[a].number,
      pass:{ runner:a, rival:old, number:race.number, t },
    };
  };
}
