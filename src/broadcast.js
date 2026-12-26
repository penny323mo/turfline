import { cameras, horses, laneX, riderCamera } from "./data.js";
import { distance, leaderTimeAt, LENGTH, RUN_OUT_SECONDS, snapshotAt } from "./race.js";
import { courseOval, coursePoint, raceOval, RAIL_OFFSET } from "./course.js";
import { linePose } from "./racing-line.js";

export const liveCameras = [...cameras,
  { id: "pack", name: "全場廣角", en: "FIELD WIDE", icon: "expand" },
  { id: "auto", name: "自動導播", en: "DIRECTOR", icon: "broadcast" },
  { id: "radar", name: "走位圖", en: "RACE RADAR", icon: "focus" },
  riderCamera,
  { id: "duel", name: "雙駒跟拍", en: "DUEL CAM", icon: "focus" },
  { id: "chase", name: "貼地追拍", en: "PURSUIT", icon: "camera" },
];
const viewKey = "turfline.spectator-view";

export function readView(season = false) {
  try {
    const view = JSON.parse(sessionStorage.getItem(season ? viewKey + ".season" : viewKey));
    if (Number.isInteger(view?.horse) && horses[view.horse] && liveCameras.some((c) => c.id === view.cam))
      return view;
  } catch { /* Storage can be unavailable in private or sandboxed tabs. */ }
  return { horse: 0, cam: "auto" };
}

export function saveView(horse, cam, ticket, season = false) {
  try { sessionStorage.setItem(season ? viewKey + ".season" : viewKey, JSON.stringify({ horse, cam, ticket })); }
  catch { /* Camera controls still work in memory. */ }
}

// Cuts are determined by where the chosen horse is now, including on a seek.
export function cameraShot(mode, distance, hasRace = true, start = 0, oval = raceOval) {
  if (mode === "chase" && (!hasRace || distance - start < 18)) return "track";
  if (mode === "duel" && !hasRace) return "pack";
  if (mode !== "auto") return mode;
  if (distance - start < 110) return "track";
  if (distance < Math.min(start + 315, oval.bendEntry + 50)) return "pack";
  if (distance < oval.near - 70) return "tele";
  if (distance < oval.near + 24) {
    if (oval.straight <= 320 && distance >= oval.near - 48) return "chase";
    return "aerial";
  }
  if (distance < LENGTH - 320) return "chase";
  if (distance < LENGTH - 265) return "rider";
  if (distance < LENGTH - 180) return "tele";
  return "track";
}

// Metres on the course, rather than wall time, determine the sweep from the
// horse's flank to a pursuit shot and back. A replay seek lands on the same lens.
export function trackingLens(d, start, oval) {
  const ease = x => x < 0 ? 0 : x > 1 ? 1 : x*x*(3-2*x);
  const sweep = (from, to) => ease((d - from)/55) * ease((to - d)/63);
  const pursuit = Math.max(sweep(start + 45, start + 191), sweep(oval.bendEntry + 28, oval.near - 22));
  const drive = ease((d - (LENGTH - 280))/215);
  const angle = 0.38 + 0.13 * Math.sin((d - start) / 57) - pursuit * 1.58 - drive * 0.25;
  const radius = 6.2 + pursuit * 0.7 - drive * 0.48;
  return { width: radius * Math.cos(angle), forward: radius * Math.sin(angle),
    height: 1.58 - pursuit * 0.24 - drive * 0.32 };
}

// A flying camera in the tangent frame. Rise over intervening runners.
export function pursuitLens(field, selected, aspect, station, reduced, directed = false) {
  const ease = value => {
    const x = Math.max(0, Math.min(1, value));
    return x*x*(3 - 2*x);
  };
  const subject = field[selected];
  const portrait = ease((1.25 - aspect) / .82);
  if (directed && !reduced) {
    // Leave the bend alongside the silks and drift behind the saddle before
    // cutting to the photo side. Use distance so a seek repeats the arc.
    const arc = ease((LENGTH - 315 - station) / 117);
    // Keep the saddle number in view on a tall phone. Shorten the
    // broadside end of the arc and back off on the narrowest screens.
    const angle = .64 + (.53 - .25 * portrait) * arc;
    const across = Math.sin(angle), along = Math.cos(angle);
    const radius = (5.08 + .65 * portrait) * Math.max(1, .50 / aspect);
    let lift = 0;
    for (const other of field) {
      if (other === subject) continue;
      const dx = subject.x - other.x, dz = subject.z - other.z;
      const depth = dx * across + dz * along;
      const side = Math.abs(dx * along - dz * across);
      // A broadside horse can cross the lens with its nose or tail even
      // when the centre of its saddle is well clear of the sightline.
      const between = ease((depth + .24) / 2.1) * ease((radius + 3.8 - depth) / 2.4);
      lift = Math.max(lift, between * ease((1.94 + across * 1.15 - side) / 1.25));
    }
    return { back: radius * along, shoulder: -radius * across,
      height: 1.42 + 3.2 * lift, aim: 1.16 - .12 * lift, lead: .12 - .4 * portrait,
      fov: 46 + portrait * 22 + lift * 5 };
  }
  const back = 5.25 + .42 * portrait;
  const move = reduced ? 0 : Math.sin(station / 43);
  const shoulder = Math.max(-RAIL_OFFSET + 1 - subject.x,
    Math.min(RAIL_OFFSET - 1 - subject.x, -.96 + move * .67));
  let lift = 0;
  for (const other of field) {
    if (subject === other) continue;
    const behind = subject.z - other.z;
    const block = ease((behind + .2) / 2.6) * ease((back + 4.4 - behind) / 2.6);
    const dx = other.x - subject.x - shoulder * Math.min(1, behind/back);
    // A horse on a diagonal can put its hindquarters at the camera while
    // its saddle is still clear of the sightline. Reserve the whole lens end.
    const edge = Math.abs(other.x - subject.x - shoulder);
    const guard = ease((2.12-edge) / 1.05) * ease((5.1-Math.abs(behind-back)) / 2.5);
    lift = Math.max(lift, block * ease((1.83 - Math.abs(dx)) / 1.16), guard * .74);
  }
  return { back: back + lift * .5, shoulder, height: 1.43 + lift * 2.95,
    aim: 1.22 - lift * .17, lead: .12, fov: 49 + portrait * 19 + lift * 4 };
}

// A race for a square needs both silhouettes throughout the call window.
// Size the lens at the nearer saddle and raise it above intervening runners.
export function pairChase(field, first, second, aspect) {
  const a = field[first], b = field[second];
  const x = (a.x+b.x)/2, z = Math.min(a.z,b.z);
  const spread = Math.abs(a.x-b.x);
  const fov = Math.max(32,Math.min(57,49/Math.sqrt(aspect)));
  const half = Math.tan(fov*Math.PI/360);
  const back = Math.max(2.75/half, (spread*.5+1.12)/(half*aspect*.88));
  const eyeZ = z-back;
  let height = 2.1 + Math.max(0,2.2-spread)*1.15;
  for (const other of field) {
    if (other === a || other === b) continue;
    const depth = (z-other.z)/back;
    const extent = Math.max(0,1-Math.abs(other.x-x)/(spread*.5+2));
    const between = Math.min(1,(depth+.04)*4,(1.45-depth)*4);
    height = Math.max(height,2.1 + between*extent*3.1);
  }
  return { x,z,eyeZ,height,fov };
}

// Establish both rails before tracking the selected horse. Bisect the angles
// to the two ends, not their world positions: the near end fills more pixels.
// On a narrow portrait screen keep the six numbered bays legible instead.
export function gateLens(aspect, overview = false) {
  const wide = overview || aspect >= 1 ? 1 : Math.max(0, (aspect - .78) / .22);
  const inside = laneX(0) - 1.45, outside = laneX(horses.length - 1) + 1.45;
  const left = inside + wide * (-RAIL_OFFSET - inside);
  const right = outside + wide * (RAIL_OFFSET - outside);
  const eyeZ = Math.max(16, (right-left) / (0.76 * aspect));
  const eyeX = -Math.min(8.2, (0.23+0.19*wide)*eyeZ);
  const near = Math.atan2(left-eyeX, eyeZ-0.45);
  const far = Math.atan2(right-eyeX, eyeZ-0.45);
  const aim = eyeX + Math.tan((near+far)/2) * (eyeZ+0.6);
  const fov = Math.max(19, 360/Math.PI * Math.atan(Math.tan((far-near)/2) / (0.935 * aspect)));
  return { eye: [eyeX, 1.42 + eyeZ*0.16, eyeZ], target: [aim, 1.44, -0.6], fov };
}

// Resolve the requested camera in the starting chute before it can look
// through a partition or an adjacent horse. All coordinates are in metres
// in the moving course frame. The selected mode and runners never change.
export function startingLens(shot, aspect, focus, rival, fullGate = false) {
  if (shot === "track") return gateLens(aspect, fullGate);
  if (shot === "rider") {
    const distance = Math.max(3.5, 1.76/aspect);
    return { eye:[focus-.18,2.16,distance], target:[focus,1.78,-.75], fov:29 };
  }
  if (shot === "tele") {
    const distance = Math.max(19, 14/aspect);
    return { eye:[focus-.65,2.58,distance], target:[focus,1.44,-.55], fov:13.5 };
  }
  if (shot === "duel") {
    const span = Math.abs(focus-rival) + 2.3, centre = (focus+rival)/2;
    const distance = Math.max(12.5, 2.8*span/aspect);
    return { eye:[centre-.4,1.6+distance*.085,distance], target:[centre,1.48,-.75], fov:22 };
  }
  const centre = (laneX(0)+laneX(horses.length-1))/2;
  if (shot === "aerial") {
    const up = Math.max(12.6, 18/aspect);
    return { eye:[centre,up,-1.1-up*.16], target:[centre,1,-1.1], fov:46 };
  }
  if (shot === "pack") {
    const radius = Math.max(21, 18/aspect, Math.min(48, 41/aspect));
    return { eye:[-2.6,radius*.65,-radius*.78], target:[aspect < 1 ? centre : 0,1.25,-.9], fov:38 };
  }
}

// In the course's tangent frame, the sightline to the nearest hoof must pass
// above the 1.06 m top rail. Raise only the shots that would cross the fence.
export function railCameraHeight(eyeX, eyeY, focusX) {
  const outside = Math.abs(eyeX) - RAIL_OFFSET;
  if (outside <= 0) return eyeY;
  const hoofGap = Math.max(0.5, RAIL_OFFSET - Math.sign(eyeX) * focusX - 0.4);
  return Math.max(eyeY, 1.12 * (1 + outside / hoofGap));
}

export function raceShot(mode, frame, runner) {
  if (mode === "auto" && frame?.battle?.tight) return "duel";
  return cameraShot(mode, frame?.ds[runner] ?? 0, !!frame, frame?.start, frame?.oval);
}

export function chaseRival(order, rank) {
  return order[rank === 0 ? 1 : rank - 1];
}

// Pick on course marks, not render frames. Holding each shot through a pass
// keeps the same two silks in view even when replaying or seeking backwards.
const battles = new WeakMap();
export function straightBattle(race, frame, runner) {
  if (frame.remaining > 320) return;
  // After the last scheduled cut, a new runner-up can emerge from behind
  // the featured pairing. Use only the live order, including on replay seeks.
  // Exchanging first and second keeps exactly the same two horses in frame.
  if (frame.remaining <= 80) {
    const [first, second, third] = frame.order;
    // In a three-way photo, don't insert a one-frame shot of the horse
    // just being passed before the challenger gets into second.
    const contestingSecond = runner === third && frame.ds[second] - frame.ds[third] <= 0.5 &&
      frame.ds[first] - frame.ds[third] <= 4 && frame.remaining > 0;
    if (runner === first || runner === second || contestingSecond) {
      const rival = runner === first ? second : first;
      if (frame.ds[second] >= LENGTH) {
        // Let the pair run through the post. No cut to a reversed tracking
        // angle on the very frame both noses clear the line.
        if (frame.t - race.plan[second].finish >= 0.9) return;
        const gap = LENGTH - distance(race.plan[second], race.plan[first].finish);
        return { rival, tight: gap <= 6 };
      }
      return { rival, tight: Math.abs(frame.ds[runner] - frame.ds[rival]) <= 6 };
    }
  }
  const mark = Math.max(80, 320 - 60 * Math.floor((320 - frame.remaining) / 60));
  if (!battles.has(race.plan)) battles.set(race.plan, new Map());
  const cuts = battles.get(race.plan);
  if (!cuts.has(mark)) {
    const time = leaderTimeAt(race.plan, LENGTH - mark);
    const { order, ds } = snapshotAt(race, time);
    const before = snapshotAt(race, time - 2).ds;
    cuts.set(mark, ds.map((d, i) => {
      const rank = order.indexOf(i);
      const candidates = [order[rank - 1], order[rank + 1]].filter(j => j !== undefined);
      // Closing by up to two metres can outweigh a smaller static gap.
      const score = j => {
        const gap = Math.abs(d - ds[j]);
        const gain = Math.sign(d - ds[j]) * (before[i] - before[j]) - gap;
        return gap - Math.min(2, Math.max(0, gain));
      };
      const rival = candidates.sort((a, b) => score(a) - score(b))[0];
      return { rival, tight: Math.abs(d - ds[rival]) <= 6 };
    }));
  }
  const battle = cuts.get(mark)[runner];
  if (frame.ds[runner] < LENGTH || frame.ds[battle.rival] < LENGTH) return battle;
}

// Positive is always the chosen horse in front. Stop measuring at the first
// crossing so deceleration past the post cannot look like an overtake.
export function battleTrace(race, frame, runner, rival) {
  const a = race.plan[runner], b = race.plan[rival];
  const end = Math.min(frame.t, a.finish, b.finish);
  const points = Array.from({ length: 17 }, (_, i) => {
    const t = end - (16 - i) / 4;
    return distance(a, t) - distance(b, t);
  });
  const gap = points[16], before = points[8];
  const gain = Math.abs(gap) - Math.abs(before);
  const crossed = frame.t >= Math.min(a.finish, b.finish);
  const trend = crossed ? "先過線" : Math.abs(gap) < 0.1 ? "並排爭先"
    : gap * before < 0 ? (gap > 0 ? "反超前" : "被反超")
    : Math.abs(gain) < 0.1 ? "差距持平"
    : (gap > 0 ? (gain > 0 ? "拉開 " : "被追近 ") : (gain > 0 ? "再落後 " : "追近 ")) +
      Math.abs(gain).toFixed(1) + " 米";
  return { points, gap, trend, crossed };
}

// Use the screen's long axis for the length of the field. Fit the full box in
// perspective, including the nearest lane and space around the broadcast graphics.
export function fieldCamera(runners, aspect, tight = false) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const { x, z, angle, lean } of runners) {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const shift = -1.45 * Math.tan(lean);
    const width = 0.65 + Math.abs(shift);
    const halfX = width * Math.abs(cos) + 2 * Math.abs(sin);
    const halfZ = width * Math.abs(sin) + 2 * Math.abs(cos);
    minX = Math.min(minX, x + shift * cos - halfX);
    maxX = Math.max(maxX, x + shift * cos + halfX);
    minZ = Math.min(minZ, z - shift * sin - halfZ);
    maxZ = Math.max(maxZ, z - shift * sin + halfZ);
  }
  const dx = (maxX - minX) / 2;
  const dy = 1.55;
  const dz = (maxZ - minZ) / 2;
  const fov = tight ? 19 : 38, tangent = Math.tan(fov * Math.PI / 360);
  // Keep the down-track view when the available rectangle is nearly square.
  const portrait = aspect < (tight ? 1.18 : 1);
  const backX = portrait ? 0 : tight ? -0.959 : -0.8;
  const backZ = portrait ? -0.35 : 0;
  const backY = Math.sqrt(1 - backX ** 2 - backZ ** 2);
  const along = portrait ? dz : dx;
  const tilt = portrait ? -backZ : -backX;
  const nearest = tilt * along + backY * dy;
  const horizontal = (portrait ? dx : dz) / (0.84 * tangent * aspect);
  const verticalFill = tight ? 0.84 : portrait ? 0.62 : 0.53;
  const vertical = (backY * along + tilt * dy) / (verticalFill * tangent);
  const radius = nearest + Math.max(horizontal, vertical);
  const x = (minX + maxX) / 2, y = 1.48, z = (minZ + maxZ) / 2;
  return {
    x, y, z, fov, eyeX: x + backX * radius, eyeY: y + backY * radius,
    eyeZ: z + backZ * radius, fogDensity: Math.min(0.0085, 0.34 / radius),
  };
}

// Lower the lens along the straight. Keep enough elevation to distinguish
// adjacent lanes, but don't spend half the frame on turf for a wide pair.
export function duelCamera(runners, aspect, distance, directed = false) {
  const frame = fieldCamera(runners, aspect, true);
  const [a, b] = runners;
  const spread = Math.abs(a.x - b.x), gap = Math.abs(a.z - b.z);
  const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x*x*(3-2*x);
  if (directed && aspect >= 0.8) {
    // In a near-square window a down-track shot shows backs instead of
    // noses. A long side lens keeps the far horse large. Raise the camera
    // between adjacent lanes so the second jockey stays visible.
    // Use the grandstand side throughout the shot. The field usually
    // hugs the inside rail, so its posts stay behind the horses.
    const hoofGap = Math.max(0.5, RAIL_OFFSET - Math.max(a.x, b.x) - 0.4);
    const pitch = Math.max(0.17 + 0.25 * ease((8 - spread) / 6), 1.12 / Math.hypot(hoofGap, 1.12));
    const side = Math.sqrt(1 - pitch * pitch);
    const fov = 14, tangent = Math.tan(fov * Math.PI / 360);
    const dx = spread / 2 + 0.64, dy = 1.38;
    const width = 2.04 + gap / 2;
    const height = side * dy + pitch * dx;
    const nearest = side * dx + pitch * dy;
    const radius = nearest + Math.max(width / (aspect * 0.86), height / 0.84) / tangent;
    // The straight's local Z origin bisects the two noses. Put the lens
    // on that plane and shift the sensor to frame the bodies. Otherwise
    // perspective can show the nearer horse winning a race it lost.
    const x = (a.x + b.x) / 2, y = 1.10;
    const centre = (a.z + b.z) / 2;
    const z = centre * (1 - ease((distance - LENGTH + 275) / 75));
    return { x, y, z, fov, eyeX: x + side * radius, eyeY: y + pitch * radius,
      eyeZ: z, shift: (z - centre) / radius, fogDensity: Math.min(0.0085, 0.29 / radius) };
  }
  const drive = ease((distance - LENGTH + 220) / 135) * ease((aspect - 1.18) / .38)
    * ease((9 - gap) / 5);
  if (!drive) return frame;
  const pitch = .283 - .16 * drive * ease((spread - 1) / 5);
  const side = Math.sqrt(1 - pitch*pitch);
  const tangent = Math.tan(frame.fov * Math.PI / 360);
  const dx = spread / 2 + .57;
  const height = 1.29 * side + pitch * dx;
  const width = 1.98 + gap / 2;
  const reach = side * dx + pitch * 1.29 + Math.max(height / .95, width / (.91 * aspect)) / tangent;
  const radius = (1 - drive) * Math.hypot(frame.eyeX - frame.x, frame.eyeY - frame.y) + drive * reach;
  frame.y -= .18 * drive;
  frame.eyeX = frame.x - side * radius;
  frame.eyeY = frame.y + pitch * radius;
  return frame;
}

// Keep the optical centre in the first nose's plane. In particular a tilted
// overhead camera otherwise shows the raised muzzle crossing before the turf
// stripe. Shift the sensor to centre the bodies without tilting the lens.
export function sectionCamera(runners, aspect, station, nose) {
  const lens = duelCamera(runners, aspect, station, true);
  const centre = (runners[0].z + runners[1].z) / 2;
  if (aspect < .8) {
    const reach = Math.hypot(lens.eyeY-lens.y,lens.eyeZ-lens.z);
    // A tiny forward component fixes the up vector at the zenith.
    return { ...lens, eyeY:lens.y+reach, eyeZ:nose, z:nose+.0001,
      shiftY:(centre-nose)/reach };
  }
  const reach = Math.hypot(lens.eyeX-lens.x,lens.eyeY-lens.y);
  return { ...lens, eyeZ:nose, z:nose, shift:(nose-centre)/reach };
}

// Price obstructions between the lens and the selected horse. An uninterrupted
// shot has value, so plan a cut only when the opposite rail improves coverage.
const coverage = new WeakMap();
const shotSeconds = 2;
export function tracksideSide(plan, runner, t, screenBias) {
  if (!plan[runner].line) return -1;
  let cache = coverage.get(plan);
  if (!cache) { cache = new Map(); coverage.set(plan, cache); }
  const bias = Math.round(Math.min(4, screenBias) * 4) / 4;
  const key = runner + "/" + bias;
  let shots = cache.get(key);
  if (!shots) {
    const oval = courseOval(plan[runner]);
    const n = Math.ceil((Math.max(...plan.map(h => h.finish)) + RUN_OUT_SECONDS) / shotSeconds) + 1;
    let totals = [0, 0];
    const previous = [];
    for (let k = 0; k < n; k++) {
      const cost = [0, 0.07];
      for (let j = 0; j < 4; j++) {
        const time = shotSeconds * (k + (j + 0.5) / 4);
        const ds = plan.map(h => distance(h,time));
        const base = coursePoint(ds[runner], 0, oval), sin = Math.sin(base.heading), cos = Math.cos(base.heading);
        const focus = linePose(plan[runner],runner,ds[runner]);
        for (const [i, h] of plan.entries()) {
          if (i === runner || Math.abs(ds[i] - ds[runner]) > 5 * bias + 6) continue;
          const p = linePose(h,i,ds[i]), dx = p.x - focus.x, dz = p.z - focus.z;
          const side = dx*cos - dz*sin, f = Math.abs(side) / (5.95*bias);
          if (f >= 1.12) continue;
          const along = dx*sin + dz*cos;
          const gap = Math.abs(along - f * 2.7 * bias);
          cost[side > 0 ? 1 : 0] += Math.max(0,1-gap/4.2) * Math.min(1,(1.12-f)*3);
        }
      }
      const from = [0,1].map(i => totals[i] <= totals[1-i] + 2.8 ? i : 1-i);
      totals = from.map((side,i) => totals[side] + cost[i] + (side === i ? 0 : 2.8));
      previous.push(from);
    }
    shots = Array(n);
    let side = totals[0] <= totals[1] ? 0 : 1;
    for (let k = n-1; k >= 0; k--) {
      shots[k] = side ? 1 : -1;
      side = previous[k][side];
    }
    cache.set(key, shots);
  }
  return shots[Math.min(shots.length-1, Math.max(0, Math.floor(t/shotSeconds)))];
}
