import { courseOval, coursePoint, courseStart, LENGTH, raceOval, RAIL_OFFSET } from "./course.js";
import { paradePoint, ringCentre, ringRadius } from "./parade.js";
import { horses, laneX } from "./data.js";
import { closedWing, gateAngle, gateEdge, stallPitch, stallUnit } from "./starting-gate.js";
import { linePose, sweep } from "./racing-line.js";
import { predictionView } from "./prediction-view.js";

// +Y is up on the course. Seen from above, +X maps right and +Z maps
// down a canvas. Rotate the course to aim the home straight right; swapping
// axes without the minus sign would turn both right-hand bends into lefts.
export function courseInsetView(race, width, height) {
  const oval = courseOval(race);
  const { near, far, radius } = oval;
  const scale = Math.min((width - 36) / (far - near + radius * 2), (height - 32) / (radius * 2));
  const centre = (near + far) / 2;
  const point = metres => {
    const p = coursePoint(metres, 0, oval);
    return { x: width / 2 + (p.z - centre) * scale, y: height / 2 - (p.x + radius) * scale };
  };
  return { point, scale, oval };
}

export function paradeMapPoint(p, cx, cy, r) {
  return { x: cx + (p.x - ringCentre.x) * r / ringRadius, y: cy + (p.z - ringCentre.z) * r / ringRadius };
}

export function createCourseInset(canvas) {
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;
  let point, previousRace;
  function drawCourse(race) {
    const view = courseInsetView(race, width, height);
    point = view.point;
    const { near, far, radius, bendEntry } = view.oval;
    const r = radius * view.scale, entry = point(bendEntry);
    const route = new Path2D();
    route.roundRect(entry.x - r, height / 2 - r, (far - near) * view.scale + r * 2, r * 2, r);
    const start = point(courseStart(race)), finish = point(LENGTH);
    const racing = new Path2D();
    racing.moveTo(start.x, start.y);
    racing.lineTo(entry.x, entry.y);
    racing.arc(entry.x, height / 2, r, Math.PI / 2, 1.5 * Math.PI);
    racing.lineTo(finish.x, finish.y);
    const plate = document.createElement("canvas");
    plate.width = width;
    plate.height = height;
    const pen = plate.getContext("2d");
    pen.lineWidth = 6;
    pen.strokeStyle = "#ffffff47";
    pen.stroke(route);
    pen.strokeStyle = "#d9f66b";
    pen.stroke(racing);
    pen.fillStyle = "#fff";
    pen.fillRect(start.x - 2, start.y - 8, 4, 16);
    // The chequered line stays legible even in the 66px phone inset.
    for (let col = 0; col < 2; col++) for (let row = 0; row < 4; row++) {
      pen.fillStyle = (col + row) % 2 ? "#102325" : "#fff";
      pen.fillRect(finish.x - 6 + col * 6, finish.y - 12 + row * 6, 6, 6);
    }
    return plate;
  }
  let background;
  return (race, frame, runner) => {
    canvas.hidden = !frame || frame.t < 0 || !frame.remaining;
    if (canvas.hidden || !canvas.clientWidth) return;
    if (previousRace !== race) {
      background = drawCourse(race);
      previousRace = race;
    }
    const d = frame.ds[runner], { x, y } = point(d), ahead = point(d + 1);
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(background, 0, 0);
    ctx.beginPath();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(ahead.y - y, ahead.x - x));
    ctx.moveTo(24, 0);
    ctx.lineTo(8, -10);
    ctx.lineTo(8, 10);
    ctx.closePath();
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, 2 * Math.PI);
    ctx.fillStyle = horses[runner].color;
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    ctx.stroke();
  };
}

// In a long field the runners fit along the long side of the display. All
// positions use the same uniform scale, including the inside of the bend.
export function mapView(ds, w, h, topEdge = h * 0.2, bottomEdge = h * 0.78, oval = raceOval) {
  const first = Math.min(...ds) - 14, last = Math.max(...ds) + 14;
  const axis = coursePoint((first + last) / 2, 0, oval);
  const sin = Math.sin(axis.heading), cos = Math.cos(axis.heading), portrait = h > w;
  function local(p) {
    const x = p.x - axis.x, z = p.z - axis.z;
    const ahead = x * sin + z * cos, across = x * cos - z * sin;
    // Across increases towards the outer (left) rail. Keep it on the
    // left when running up the screen, or above when running right.
    return portrait ? [-across, -ahead] : [ahead, -across];
  }
  const edges = [];
  for (let i = 0; i <= 24; i++) {
    const d = first + (last - first) * i / 24;
    for (const side of [-RAIL_OFFSET, RAIL_OFFSET]) edges.push(local(coursePoint(d, side, oval)));
  }
  const x = edges.map(p => p[0]), y = edges.map(p => p[1]);
  const left = Math.min(...x), right = Math.max(...x), top = Math.min(...y), bottom = Math.max(...y);
  const scale = Math.min(w * 0.90 / (right - left), (bottomEdge - topEdge) / (bottom - top));
  return { first, last, project(point) {
    const [x,y] = local(point);
    return { x: w / 2 + (x - (left + right) / 2) * scale,
      y: (topEdge + bottomEdge) / 2 + (y - (top + bottom) / 2) * scale };
  } };
}

// Through the first 22 m the racing lines hold their original lanes. Keep
// labels behind the noses in lane order, fanning out their leaders instead
// of pushing two bunched numbers past each other. On a shallow feed use
// staggered columns, never extra lateral space outside the viewport.
export function startingLabels(dots, radius, width, height, top, bottom, metres) {
  const portrait = height > width;
  const across = p => portrait ? p.x : p.y;
  const ahead = p => portrait ? -p.y : p.x;
  const inset = radius + 2;
  const low = portrait ? inset : top, high = portrait ? width - inset : bottom;
  const back = portrait ? -bottom : inset, front = portrait ? -top : width - inset;
  const intervals = dots.length - 1, clearance = Math.max(24, 2 * radius + 4);
  const span = across(dots[0]) - across(dots[intervals]);
  const step = Math.min((high - low) / intervals, Math.max(clearance, span / intervals));
  const origin = Math.min(high, Math.max(low + step * intervals,
    (across(dots[0]) + across(dots[intervals]) + step * intervals) / 2));
  const columns = Math.min(dots.length, Math.ceil(clearance / Math.max(.1, step)));
  const stagger = Math.min(clearance, (front - back) / Math.max(1, columns - 1));
  const rear = Math.min(...dots.map(ahead));
  const scale = span / (stallPitch * intervals);
  const offset = inset + 12 + scale * Math.max(0, 3.5 - metres);
  return dots.map((p, i) => {
    const centre = columns === 1 ? ahead(p) : rear;
    const a = Math.min(front, Math.max(back + (columns - 1) * stagger, centre - offset)) - i % columns * stagger;
    const b = origin - step * i;
    return portrait ? { x:b, y:-a } : { x:a, y:b };
  });
}

function drawStalls(at, draw, start, seconds) {
  const steel = "#afc6b9", ink = "#163934", paint = "#285347";
  const point = (lane, d) => at(start + d, lane);
  const { front, rear, hinge, scaleX, scaleZ } = stallUnit;
  const bay = (x, y, color) => draw([point(x,rear),point(y,rear),point(y,front),point(x,front)],steel,1,color);
  const angle = gateAngle(seconds);
  for (const side of [-1, 1]) {
    const { inner, width, bays } = closedWing(side, horses.length);
    for (let i = 0; i < bays; i++) {
      const a = inner + side * i * width, b = a + side * width;
      bay(a,b,paint);
      draw([point(a,rear),point(b,front)],ink,1.5);
    }
    draw([point(side*gateEdge,rear),point(side*gateEdge,front)],"#fdc356",2);
  }
  const half = stallPitch / 2, offset = hinge * scaleX;
  const tip = offset * (1 - Math.cos(angle)), reach = front + hinge * scaleZ * Math.sin(angle);
  horses.forEach((_,i) => {
    const x = laneX(i);
    bay(x-half,x+half,ink);
    for (const side of [-1,1]) {
      draw([point(x+side*offset,front),point(x+side*tip,reach)],"#f5d576",2);
    }
  });
}

function spreadLabels(dots, radius, w, top, bottom) {
  const labels = dots.map(p => ({ ...p }));
  for (let pass = 0; pass < 20; pass++) {
    let moved = false;
    for (let i = 0; i < labels.length; i++)
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i], b = labels[j], dx = b.x - a.x, dy = b.y - a.y;
        const length = Math.hypot(dx,dy), overlap = 2 * radius + 4 - length;
        if (overlap < 0.02) continue;
        moved = true;
        const x = overlap / 2 * (length ? dx / length : 0), y = overlap / 2 * (length ? dy / length : 1);
        a.x -= x; b.x += x; a.y -= y; b.y += y;
      }
    // Redistribute at the boundary before resorting to a discrete row jump.
    for (const p of labels) {
      p.x = Math.max(radius+2,Math.min(w-radius-2,p.x));
      p.y = Math.max(top,Math.min(bottom,p.y));
    }
    if (!moved) break;
  }
  // A short mobile feed may only have room for a few vertical rows at the
  // stalls. Put the remaining bibs alongside and leave a stem at each horse.
  const placed = [];
  const spacing = 2 * radius + 3;
  for (const p of labels) {
    let best, cost = Infinity;
    const cx = Math.max(radius+2,Math.min(w-radius-2,p.x));
    const cy = Math.max(top,Math.min(bottom,p.y));
    for (let row = -2; row <= 2; row++)
      for (let col = -5; col <= 5; col++) {
        const x = cx+col*spacing, y = cy+row*spacing;
        if (x < radius+2 || x > w-radius-2 || y < top || y > bottom) continue;
        if (placed.some(q => Math.hypot(x-q.x,y-q.y) < spacing-0.1)) continue;
        const d = (x-p.x)**2 + (y-p.y)**2;
        if (d < cost) { cost = d; best = {x,y}; }
      }
    placed.push(best ?? {x:cx,y:cy});
  }
  return placed;
}

export function createRadar(canvas, onPick) {
  const ctx = canvas.getContext("2d");
  let labels = [], noses = [], radius, previous;
  canvas.addEventListener("click", e => {
    const rect = canvas.getBoundingClientRect();
    const distance = p => Math.hypot(e.clientX - rect.left - p.x, e.clientY - rect.top - p.y);
    const ds = labels.map(distance), dots = noses.map(distance);
    const near = Math.min(...dots);
    if (near <= 7 && near < Math.min(...ds)) onPick(dots.indexOf(near));
    else if (Math.min(...ds) <= Math.max(18, radius + 5)) onPick(ds.indexOf(Math.min(...ds)));
  });
  return function draw(plan, distances, selected, paradeTime = null, partner, seconds = 0) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = "#173b32";
    ctx.fillRect(0, 0, w, h);
    const start = courseStart(plan?.[0] ?? {});
    const oval = courseOval(plan?.[0]);
    const ds = distances ?? horses.map(() => start);
    const travelled = Math.max(...ds) - start;
    radius = Math.max(9, Math.min(14, Math.min(w,h) * 0.038));
    const stage = canvas.parentElement, rect = canvas.getBoundingClientRect();
    let top = radius + 4, bottom = h - radius - 4;
    for (const el of stage.querySelectorAll(".feed-meta,.race-bug,.order-strip,#race-call")) {
      const bounds = el.getBoundingClientRect();
      if (bounds.height) top = Math.max(top,bounds.bottom-rect.top+radius+4);
    }
    let controls = 0;
    for (const el of stage.querySelectorAll(".lower-third,.fs-tools,.replay-deck")) {
      const bounds = el.getBoundingClientRect();
      if (!bounds.height) continue;
      if (el.classList.contains("fs-tools")) controls = h - (bounds.top - rect.top);
      bottom = Math.min(bottom,bounds.top-rect.top-radius-4);
    }
    const prediction = predictionView(stage);
    const clearWidth = prediction?.clearWidth ?? w;
    if (prediction) top = Math.max(top, prediction.top + radius);
    // Allow for the first live call above the controls, including the
    // follow-ticket action. Changing focus hides that button and must not
    // move the next target under a spectator's finger. Include safe insets.
    if (paradeTime === null && travelled < 36 && stage.dataset?.phase === "running" &&
        stage.matches(":fullscreen,.expanded") && !stage.classList.contains("cinema")) {
      const story = h >= w ? 72 : h > 520 ? 160 : 78;
      const panel = Math.min(h * .4, controls + story);
      const reserve = panel * (1 - sweep(Math.max(0, (travelled - 22) / 14)));
      bottom = Math.min(bottom, h - reserve - radius - 4);
    }
    bottom = Math.max(bottom,top+1);
    const drawPath = (points, stroke, width, fill) => {
      ctx.beginPath();
      points.forEach((p, i) => i ? ctx.lineTo(p.x,p.y) : ctx.moveTo(p.x,p.y));
      if (fill) { ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
    };
    function courseProjection() {
      const { first, last, project } = mapView(ds, clearWidth, h, top, bottom, oval);
      const at = (d, side) => project(coursePoint(d, side, oval));
      // Carry the rails past the frame edge even when all six are at the gate.
      const from = Math.floor((first - 120) / 10) * 10, to = last + 120;
      const inner = [], outer = [];
      for (let d = from; d <= to; d += 5) {
        inner.push(at(d,-RAIL_OFFSET)); outer.push(at(d,RAIL_OFFSET));
      }
      drawPath([...inner,...outer.slice().reverse()],null,0,"#507858");
      for (let i = 0; i + 1 < inner.length; i++) if (Math.floor((from + i*5) / 15) % 2)
        drawPath([inner[i],inner[i+1],outer[i+1],outer[i]],null,0,"#4a7154");
      drawPath(inner, "#e1ebd4", 2);
      drawPath(outer, "#bdcdb7", 1.5);
      if (start >= from && start <= to) drawStalls(at, drawPath, start, seconds);
      if (LENGTH >= from && LENGTH <= to) {
        ctx.setLineDash([4, 3]);
        drawPath([at(LENGTH,-RAIL_OFFSET), at(LENGTH,RAIL_OFFSET)], "#f2f0cf", 2);
        ctx.setLineDash([]);
      }
      return (i, d) => project(linePose(plan?.[i] ?? {}, i, d));
    }
    function paradeProjection() {
      const y = (top + bottom) / 2, r = Math.min(w * 0.37, (bottom-top) * 0.43);
      for (const [size, color] of [[1.18,"#c4b08e"],[0.84,"#477253"]]) {
        ctx.beginPath();
        ctx.arc(w/2,y,r*size,0,2*Math.PI);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = "#dedfc9";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      return i => paradeMapPoint(paradePoint(i,paradeTime), w/2, y, r);
    }
    const runnerPoint = paradeTime === null ? courseProjection() : paradeProjection();
    const dots = ds.map((d,i) => runnerPoint(i,d));
    const atGate = paradeTime === null && travelled <= 22;
    const leaving = paradeTime === null && travelled < 36;
    noses = leaving ? dots : [];
    // Limit the travel of the numbered callouts, never the projected runners.
    // A seek, resize, new race or change to the clear area resets the layout.
    const dt = seconds - previous?.seconds;
    const continuous = paradeTime === null && dt >= 0 && dt <= .16 && previous.plan === plan &&
      previous.width === clearWidth && previous.height === h &&
      Math.abs(previous.top - top) < radius && Math.abs(previous.bottom - bottom) < radius &&
      (dt > 0 || previous.top === top && previous.bottom === bottom);
    if (atGate) {
      labels = startingLabels(dots, radius, clearWidth, h, top, bottom, travelled);
    } else if (!continuous) {
      labels = spreadLabels(dots, radius, clearWidth, top, bottom);
    } else if (dt > 0) {
      const seeds = labels.map(({x,y},i) => {
        const dx = dots[i].x - x, dy = dots[i].y - y;
        const t = Math.min(1, 180 * dt / Math.max(.01, Math.hypot(dx,dy)));
        return { x:x+dx*t, y:y+dy*t };
      });
      labels = spreadLabels(seeds, radius, clearWidth, top, bottom);
    }
    previous = paradeTime === null ? { plan, seconds, width:clearWidth, height:h, top, bottom } : null;
    for (const [i,d] of ds.entries()) {
      const trail = [];
      for (let n = Math.max(start,d-18); n < d; n += 1.5) trail.push(runnerPoint(i,n));
      trail.push(dots[i]);
      drawPath(trail, horses[i].color, i === selected || i === partner ? 4 : 2);
      if (atGate) {
        const a = labels[i], b = dots[i];
        const bend = h > clearWidth ? {x:a.x, y:Math.max(b.y+7, a.y-radius-7)}
          : {x:Math.min(b.x-7, a.x+radius+7), y:a.y};
        drawPath([a, bend, b], i===selected ? "#f5ffb0" : "#c4d9d1", i===selected ? 1.6 : 1);
      } else drawPath([dots[i], labels[i]], "#dee8d6", 1);
    }
    if (leaving) {
      const size = Math.max(2, Math.min(5, Math.hypot(dots[0].x-dots.at(-1).x, dots[0].y-dots.at(-1).y)/16));
      dots.forEach(({x,y}, i) => {
        ctx.beginPath(); ctx.arc(x,y,size,0,2*Math.PI);
        ctx.fillStyle = horses[i].color; ctx.fill();
        ctx.strokeStyle = i === selected ? "#f2ff99" : "#17352d";
        ctx.lineWidth = i === selected ? 2 : 1; ctx.stroke();
      });
    }
    ctx.font = 'bold ' + Math.round(radius * 1.1) + 'px system-ui';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    labels.forEach(({x,y}, i) => {
      ctx.beginPath(); ctx.arc(x,y,radius,0,2*Math.PI);
      ctx.fillStyle = horses[i].color; ctx.fill();
      ctx.strokeStyle = i === selected ? "#f2ff99" : i === partner ? "#f3e2ba" : "#17352d";
      ctx.lineWidth = i === selected || i === partner ? 3 : 1.5; ctx.stroke();
      ctx.fillStyle = "#101e1a"; ctx.fillText(String(i+1),x,y+0.4);
    });
  };
}
