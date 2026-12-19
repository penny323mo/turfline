import test from "node:test";
import assert from "node:assert/strict";
import { raceOval, bayOval, courseStart, coursePoint, LENGTH, RAIL_OFFSET } from "../src/course.js";
import { courseInsetView, mapView, paradeMapPoint, startingLabels } from "../src/radar.js";
import { closedWing, gateAngle, gateEdge, stallPitch, stallUnit } from "../src/starting-gate.js";
import { laneX } from "../src/data.js";
import { paradePoint, ringCentre, ringRadius } from "../src/parade.js";

// In a CSS canvas (+y down), a clockwise turn has positive signed area.
function turn(a, b, c) {
  return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
}

test("inset follows the right-handed 3D track from all six starts to the winning post", () => {
  for (const oval of [raceOval, bayOval]) for (const metres of [1000, 1200, 1400]) {
    const card = { metres, venue: oval.id }, start = courseStart(card);
    const { point, scale } = courseInsetView(card, 300, 128);
    const entry = point(oval.bendEntry), apex = point((oval.bendEntry + oval.near) / 2), exit = point(oval.near);
    assert.ok(turn(entry, apex, exit) > 0);
    assert.ok(point(start).x > entry.x && apex.x < entry.x && entry.y > exit.y && point(LENGTH).x > exit.x);
    for (let d = start; d <= LENGTH; d++) {
      const p = point(d), next = point(d + 1);
      assert.ok(p.x >= 17 && p.x <= 283 && p.y >= 14 && p.y <= 114);
      assert.ok(Math.abs(Math.hypot(next.x - p.x, next.y - p.y) - scale) < 0.00001);
      if (d > oval.bendEntry && d + 2 < oval.near) assert.ok(turn(p, next, point(d + 2)) > 0);
    }
  }
});

test("both race-radar orientations put the inner rail on the runner's right", () => {
  for (const oval of [raceOval, bayOval]) for (const [w,h] of [[850,400],[390,844],[580,580]]) {
    const mid = (oval.bendEntry + oval.near) / 2;
    for (const d of [0, oval.bendEntry, mid, oval.near, LENGTH-50]) {
      const {project} = mapView([d-10,d+10], w, h, undefined, undefined, oval);
      const at = (a,lane=0) => project(coursePoint(a,lane,oval));
      assert.ok(turn(at(d),at(d+1),at(d,-11)) > 0);
      assert.ok(turn(at(d),at(d+1),at(d,11)) < 0);
      assert.ok(h > w ? at(d+1).y < at(d).y : at(d+1).x > at(d).x);
      if (d === mid) assert.ok(turn(at(d-20),at(d),at(d+20)) > 0);
    }
  }
});

test("the walking ring keeps its own handedness in the radar", () => {
  const points = [0,3,6].map(t=>paradePoint(0,t));
  const world = points.map(({x,z})=>({x,y:z}));
  const map = points.map(p=>paradeMapPoint(p,250,130,90));
  assert.equal(Math.sign(turn(...map)),Math.sign(turn(...world)));
  for (const {x,y} of map) assert.ok(Math.abs(Math.hypot(x-250,y-130)-90)<1e-7);
  assert.equal(points[0].z,ringCentre.z+ringRadius);
});

test("the map and the 3D stalls share the two-metre lanes and both closed rail wings", () => {
  assert.equal(stallPitch, 2);
  for (const side of [-1, 1]) {
    const { inner, bays, span, width } = closedWing(side, 6);
    assert.equal(inner, side < 0 ? -7 : 5);
    assert.equal(bays, side < 0 ? 2 : 3);
    assert.ok(width > 0 && Math.abs(width * bays - span) < 1e-8);
    assert.ok(Math.abs(inner + side * span - side * gateEdge) < 1e-8);
    assert.ok(Math.abs(RAIL_OFFSET - gateEdge - .14) < 1e-8);
  }
  assert.equal(gateAngle(-.5), 0);
  assert.equal(gateAngle(0), 0);
  assert.equal(gateAngle(.14), Math.PI * 7 / 16);
  assert.equal(gateAngle(.28), Math.PI / 2);
  assert.equal(gateAngle(45), Math.PI / 2);
  assert.ok(stallUnit.hinge * stallUnit.scaleX < stallPitch / 2);
  assert.equal(stallUnit.pitch * stallUnit.scaleX, stallPitch);
});

test("gate bibs keep the original inside-out order and six separate touch centres through the first 22m", () => {
  for (const oval of [raceOval, bayOval]) for (const metres of [1000, 1200, 1400]) {
    const plan = Array.from({length:6}, () => ({ metres, venue: oval.id }));
    const start = courseStart(plan[0]);
    for (const [w,h,top,bottom] of [[594,368,78,261],[568,320,78,213],[390,844,112,672],[320,568,127,363],[952,586,70,431],[382,210,52,151]]) {
      const portrait = h > w;
      const axis = portrait ? "x" : "y";
      for (const distance of [0,.24,1,4,9,14,20,22]) {
        const ds = plan.map((_,i) => start + distance * (1 - i * .041));
        const r = Math.max(9, Math.min(14, Math.min(w,h)*.038));
        const view = mapView(ds,w,h,top+r+4,bottom-r-4,oval);
        const dots = ds.map((d,i) => view.project(coursePoint(d,laneX(i),oval)));
        const before = structuredClone(dots);
        const marks = startingLabels(dots,r,w,h,top+r+4,bottom-r-4,distance);
        assert.deepEqual(dots,before);
        assert.equal(marks.length,6);
        for (const [i,p] of marks.entries()) {
          assert.ok(p.x>=r && p.x<=w-r && p.y>=top+r && p.y<=bottom-r);
          if (i) assert.ok(marks[i-1][axis]>p[axis], `${w}x${h} +${distance}m, bib ${i+1}`);
          for (const q of marks.slice(0,i)) assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>=2*r+2-1e-6);
        }
      }
    }
  }
});
