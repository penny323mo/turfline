import test from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 } from "three";
import { cameraShot, chaseRival, fieldCamera, raceShot, tracksideSide, trackingLens, railCameraHeight } from "../src/broadcast.js";
import { linePose } from "../src/racing-line.js";
import { newGame, start, snapshotAt } from "../src/race.js";
import { coursePoint, raceOval, bayOval, RAIL_OFFSET } from "../src/course.js";

test("director cuts follow the selected horse's distance and manual shots remain fixed", () => {
  const distances = [0, 150, 550, 720, 930, 1199, 1222];
  assert.deepEqual(distances.map((d) => cameraShot("auto", d)), ["track", "pack", "tele", "aerial", "rider", "track", "track"]);
  for (const manual of ["track", "pack", "tele", "aerial", "line", "duel"])
    assert.ok(distances.every((d) => cameraShot(manual, d) === manual));
  assert.equal(cameraShot("auto", 150), cameraShot("auto", 175));
});

test("the pursuit camera sweeps behind the selected horse and closes at the line on both courses", () => {
  for (const oval of [raceOval, bayOval]) for (const start of [-200, 0, 200]) {
    let previous = trackingLens(start, start, oval);
    for (let d = start + 1; d <= 1240; d++) {
      const lens = trackingLens(d, start, oval);
      assert.ok(lens.height > 1.2 && lens.width > 1.1);
      assert.ok(Math.hypot(lens.forward - previous.forward, lens.width - previous.width) < 0.36);
      previous = lens;
    }
    assert.ok(trackingLens(start + 122, start, oval).forward < -5);
    assert.ok(trackingLens(1200, start, oval).height < 1.3);
  }
});

test("tracking shots clear the near rail without a height jump as the eye crosses it", () => {
  for (const side of [-1, 1]) {
    const runner = side < 0 ? -9 : 8;
    const hoof = runner + side * 0.4;
    let last = 1.26;
    for (let n = -100; n <= 800; n++) {
      const eye = side * (RAIL_OFFSET + n / 100);
      const height = railCameraHeight(eye, 1.26, runner);
      if (n <= 0) assert.equal(height, 1.26);
      else assert.ok(height * (side * RAIL_OFFSET - hoof) / (eye - hoof) > 1.06);
      assert.ok(Math.abs(height - last) < 0.008);
      last = height;
    }
  }
  assert.equal(railCameraHeight(-13.8, 6, -9), 6);
});

test("duel coverage follows the next racing position and looks back from the lead", () => {
  const pursuing = [1, 3, 0, 5, 4, 2];
  const leading = [4, 1, 3, 0, 5, 2];
  assert.equal(chaseRival(pursuing, pursuing.indexOf(4)), 5);
  assert.equal(chaseRival(leading, leading.indexOf(4)), 1);
  assert.equal(chaseRival(leading, leading.indexOf(2)), 5);
  assert.equal(cameraShot("duel", 0, false), "pack");
});

test("the director shows the final duel only while following one of the two contenders", () => {
  const frame = { ds: [1022, 1026, 1019, 1028, 1014, 1010], order: [3, 1, 0, 2, 4, 5], start: 0, finishDuel: true };
  assert.equal(raceShot("auto", frame, 1), "duel");
  assert.equal(raceShot("auto", frame, 3), "duel");
  assert.equal(raceShot("auto", frame, 0), "track");
  assert.equal(raceShot("aerial", frame, 3), "aerial");
  assert.equal(raceShot("auto", { ...frame, finishDuel: false }, 3), "track");
});

test("whole-field perspective fits all six mounted silhouettes on desktop, portrait and old race plans", () => {
  let seed = 197;
  const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const point = new Vector3();
  for (let race = 0; race < 20; race++) {
    const game = newGame(rng);
    start(game, 0, rng);
    if (race % 2) game.race.plan.forEach((horse) => { delete horse.line; horse.early *= 3; });
    for (const t of [-2, 15, 21, 34, 43, 64, 75]) {
      const ds = snapshotAt(game.race, t).ds;
      const axis = coursePoint((Math.min(...ds) + Math.max(...ds)) / 2);
      const centres = ds.map((d, i) => {
        const p = linePose(game.race.plan[i], i, d, 18), angle = p.heading - axis.heading;
        const dx = p.x - axis.x, dz = p.z - axis.z;
        return {
          x: dx * Math.cos(axis.heading) - dz * Math.sin(axis.heading) - 1.35 * Math.sin(angle),
          z: dx * Math.sin(axis.heading) + dz * Math.cos(axis.heading) - 1.35 * Math.cos(angle),
          angle, lean: p.lean,
        };
      });
      for (const aspect of [0.46, 1.65, 2.03, 2.8]) {
        const frame = fieldCamera(centres, aspect);
        const camera = new PerspectiveCamera(frame.fov, aspect, 0.08, 2300);
        camera.position.set(frame.eyeX, frame.eyeY, frame.eyeZ);
        camera.lookAt(frame.x, frame.y, frame.z);
        camera.updateMatrixWorld();
        const range = camera.position.distanceTo(point.set(frame.x, frame.y, frame.z));
        camera.near = range * 0.25;
        camera.updateProjectionMatrix();
        assert.ok(Math.exp(-((range * frame.fogDensity) ** 2)) > 0.88);
        if (aspect < 1) assert.ok(frame.eyeZ < frame.z && frame.eyeX === frame.x);
        for (const p of centres)
          for (const side of [-0.6, 0.6])
            for (const height of [0, 2.9])
              for (const end of [-1.95, 1.55]) {
                const x = side - height * Math.tan(p.lean);
                point.set(p.x + x * Math.cos(p.angle) + end * Math.sin(p.angle), height,
                  p.z - x * Math.sin(p.angle) + end * Math.cos(p.angle)).project(camera);
                assert.ok(Math.abs(point.x) < 0.85 && Math.abs(point.y) < (aspect < 1 ? 0.63 : 0.54) && Math.abs(point.z) < 1);
              }
      }
    }
  }
});

test("trackside cuts give the mounted passer a clear outside camera during the bend overtake", () => {
  let seed = 58;
  const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const game = newGame(rng);
  start(game, 0, rng);
  const {plan} = game.race;
  for (const t of [31,33,30,32]) {
    assert.equal(tracksideSide(plan,2,t,1),1);
    assert.equal(tracksideSide(structuredClone(plan),2,t,1),1);
  }
});
