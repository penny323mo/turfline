import test from "node:test";
import assert from "node:assert/strict";
import { raceOval, bayOval, courseStart, coursePoint, LENGTH } from "../src/course.js";
import { courseInsetView, mapView, paradeMapPoint } from "../src/radar.js";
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
