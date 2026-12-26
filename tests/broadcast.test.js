import test from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 } from "three";
import { battleTrace, cameraShot, chaseRival, duelCamera, fieldCamera, raceShot, straightBattle, tracksideSide, trackingLens, pursuitLens, gateLens, startingLens, railCameraHeight } from "../src/broadcast.js";
import { linePose } from "../src/racing-line.js";
import { newGame, start, snapshotAt, leaderTimeAt } from "../src/race.js";
import { coursePoint, raceOval, bayOval, RAIL_OFFSET } from "../src/course.js";
import { focalRange } from "../src/broadcast-lens.js";

test("follow focus covers the entire pair and never softens a judgement or field view", () => {
  const close = focalRange("rider", 5);
  assert.ok(close.far > 6 && close.radius > focalRange("track", 5).radius);
  assert.ok(focalRange("tele", 12).far > 14);
  assert.ok(focalRange("rider", 5, null, false, true).radius < close.radius);
  assert.deepEqual(focalRange("duel", 4, 13), focalRange("duel", 13, 4));
  assert.ok(focalRange("duel", 4, 13).far > 14);
  for (const shot of ["rider", "tele", "track", "duel"])
    assert.equal(focalRange(shot, 6, 11, true), null);
  for (const shot of ["line", "pack", "aerial", "overview", "duel"])
    assert.equal(focalRange(shot, 6), null);
});

test("the break shows both rail ends in landscape and all six live stalls on a narrow screen", () => {
  for (const aspect of [.36,.46,.66,.77,.84,.95,1.0,326/315,600/529,1.33,594/368,952/586,844/390,2.8,3.5,5]) {
    for (const overview of [false, true]) {
      const lens = gateLens(aspect, overview);
      const camera = new PerspectiveCamera(lens.fov, aspect, .08, 2300);
      camera.position.set(...lens.eye);
      camera.lookAt(...lens.target);
      camera.updateMatrixWorld();
      const full = overview || aspect >= 1;
      const bounds = full ? [-RAIL_OFFSET, RAIL_OFFSET] : [-7.31, 5.22];
      const corners = bounds.flatMap(x => [0,3.06].flatMap(y => [-3.4,.43].map(z =>
        new Vector3(x, y, z).project(camera))));
      for (const p of corners) {
        assert.ok(Math.abs(p.x) < .96 && Math.abs(p.y) < .88, [aspect,overview,...p.toArray()].join(" "));
        assert.ok(p.z > 0 && p.z < 1);
      }
      // Portrait crops just the spare sections, rather than shrinking the horses.
      if (!overview && aspect < .78)
        assert.ok(Math.max(...corners.map(p => p.x)) - Math.min(...corners.map(p => p.x)) > 1.74);
    }
  }
});

test("the embedded track feed frames both ends even when the ticket pane leaves a tall crop", () => {
  for (const [w,h] of [[600,529],[326,315],[659,711],[710,848],[559,665],[390,315],[300,267]]) {
    const aspect = w / h;
    assert.deepEqual(startingLens("track", aspect, 0, 4, true), gateLens(aspect, true));
    for (const shot of ["tele","rider","duel","aerial","pack"])
      assert.deepEqual(startingLens(shot, aspect, 0, 4, true), startingLens(shot, aspect, 0, 4));
  }
});

test("the starting lenses keep the chosen runners in their own stalls before the cut", () => {
  const lanes = [-6,-4,-2,0,2,4];
  for (const aspect of [.38,.46,.66,.8,1.3,1.6,2.2,3]) {
    for (const shot of ["pack","aerial","tele","duel","rider"]) {
      for (const focus of lanes) for (const other of lanes) {
        if (focus === other) continue;
        const lens = startingLens(shot,aspect,focus,other);
        const camera = new PerspectiveCamera(lens.fov,aspect,.08,2300);
        camera.position.set(...lens.eye);
        camera.lookAt(...lens.target);
        camera.updateMatrixWorld();
        const shown = shot === "duel" ? [focus,other] : ["aerial","pack"].includes(shot) ? lanes : [focus];
        for (const x of shown) for (const y of [1.46,2.28]) {
          const p = new Vector3(x,y,-1.25).project(camera);
          assert.ok(Math.abs(p.x) < .94 && Math.abs(p.y) < .65 && p.z < 1,
            [aspect,shot,focus,other,x,y,...p.toArray()].join(" "));
        }
      }
    }
  }
});

test("the sprint push-in keeps both noses, jockeys and ground contacts inside the clear strip", () => {
  for (const aspect of [1.2, 1.5, 1.9, 2.4, 3.6]) for (const spread of [1.2, 3, 6, 12, 16])
    for (const gap of [-9, -5, -2, 0, 2, 5, 9]) {
      const pair = [-.5, .5].map(k => ({ x: k*spread, z: k*gap, angle: 0, lean: 0 }));
      const wide = fieldCamera(pair, aspect, true);
      assert.deepEqual(duelCamera(pair, aspect, 980), wide);
      assert.deepEqual(duelCamera(pair, 1, 1180), fieldCamera(pair, 1, true));
      const end = duelCamera(pair, aspect, 1180);
      if (Math.abs(gap) >= 9) assert.deepEqual(end, wide);
      if (gap === 0 && aspect > 1.6) assert.ok(end.eyeX > wide.eyeX);
      for (const distance of [980, 1020, 1060, 1100, 1180]) {
        const frame = duelCamera(pair, aspect, distance);
        const camera = new PerspectiveCamera(frame.fov, aspect, .08, 2300);
        camera.position.set(frame.eyeX, frame.eyeY, frame.eyeZ);
        camera.lookAt(frame.x, frame.y, frame.z);
        camera.updateMatrixWorld();
        for (const horse of pair) for (const y of [0, 1.45, 2.48]) for (const z of [-1.7, 1.78]) {
          const p = new Vector3(horse.x - .4, y, horse.z + z).project(camera);
          assert.ok(Math.abs(p.x) < 1 && Math.abs(p.y) < 1, [aspect, spread, gap, distance, p.x, p.y].join(" "));
        }
      }
    }
});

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

function straightFixture(seed, venue = 1) {
  const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const game = newGame(rng, venue);
  start(game, 0, rng);
  const { race } = game;
  const at = (left, runner = 0) => {
    const frame = snapshotAt(race, leaderTimeAt(race.plan, 1200 - left));
    frame.battle = straightBattle(race, frame, runner);
    return frame;
  };
  return { race, at };
}

test("the director spots a faster horse behind and holds it through the pass and replay seeks", () => {
  const { at } = straightFixture(1);
  assert.equal(at(321).battle, undefined);
  assert.equal(at(320).battle.rival, 3);
  const before = at(200);
  assert.deepEqual(before.order.slice(0, 3), [3, 0, 2]);
  assert.deepEqual(before.battle, { rival: 2, tight: true });
  assert.equal(raceShot("auto", before, 0), "duel");
  assert.equal(raceShot("aerial", before, 0), "aerial");
  const after = at(163);
  assert.deepEqual(after.order.slice(0, 3), [2, 3, 0]);
  assert.equal(after.battle.rival, 2);
  assert.equal(at(140).battle.rival, 1);
  assert.equal(at(80).battle.rival, 5);
  assert.equal(at(1).battle.rival, 5);
  assert.deepEqual(at(199).battle, before.battle);
  assert.deepEqual(straightFixture(1).at(163).battle, before.battle);
});

test("a runaway leader gets a close tracking shot even after a tight 200 m split", () => {
  const { at } = straightFixture(121);
  assert.equal(raceShot("auto", at(200, 2), 2), "duel");
  const clear = at(80, 2);
  assert.equal(clear.order[0], 2);
  assert.deepEqual(clear.battle, { rival: 3, tight: false });
  assert.equal(raceShot("auto", clear, 2), "track");
});

test("gap traces describe the selected runner, including reversals, and freeze at the first nose", () => {
  const { at, race } = straightFixture(1);
  const before = battleTrace(race, at(200), 0, 2);
  assert.ok(before.gap > 0 && before.points[8] > before.gap);
  assert.match(before.trend, /^被追近/);
  const after = battleTrace(race, at(163), 0, 2);
  assert.equal(after.trend, "被反超");
  assert.equal(battleTrace(race, at(163), 2, 0).trend, "反超前");
  const finish = snapshotAt(race, race.plan[2].finish);
  assert.equal(battleTrace(race, finish, 0, 2).crossed, true);
  const done = snapshotAt(race, Math.max(...race.plan.map(h => h.finish)) + 6);
  assert.deepEqual(battleTrace(race, done, 0, 2), battleTrace(race, finish, 0, 2));
  assert.equal(straightBattle(race, done, 0), undefined);
});

test("both venues hold scheduled pairs until a live contest takes priority at the finish", () => {
  for (const venue of [1, 2]) for (let seed = 1; seed <= 6; seed++) {
    const { at } = straightFixture(seed, venue);
    for (const left of [320, 260, 200, 140, 80]) {
      for (let i = 0; i < 6; i++) {
        const frame = at(left, i);
        const { rival, tight } = frame.battle;
        assert.equal(Math.abs(frame.order.indexOf(i) - frame.order.indexOf(rival)), 1);
        assert.equal(tight, Math.abs(frame.ds[i] - frame.ds[rival]) <= 6);
        const end = at(left === 80 ? 1 : left - 59, i);
        if (left !== 80) assert.deepEqual(end.battle, frame.battle);
        else if (end.order.indexOf(i) < 2) {
          const other = end.order[1 - end.order.indexOf(i)];
          assert.deepEqual(end.battle, { rival: other, tight: Math.abs(end.ds[i]-end.ds[other]) <= 6 });
        } else if (frame.order.indexOf(i) >= 2) assert.deepEqual(end.battle, frame.battle);
        else assert.deepEqual(end.battle, straightFixture(seed,venue).at(1,i).battle);
      }
    }
  }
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

test("the director shows the live fight for first after the last scheduled cut", () => {
  const { at, race } = straightFixture(142);
  const cleared = race.plan[5].finish;
  assert.deepEqual(straightBattle(race,snapshotAt(race,cleared+0.45),3),{rival:5,tight:true});
  assert.equal(straightBattle(race,snapshotAt(race,cleared+1),3),undefined);
  const finish = at(6,3);
  assert.deepEqual(finish.order.slice(0,2),[3,5]);
  assert.deepEqual(finish.battle,{rival:5,tight:true});
  assert.deepEqual(at(20,5).battle,{rival:3,tight:true});
  // Rewind to the pass, then seek forwards. Never infer the pair from the winner.
  assert.equal(at(72,3).order[0],5);
  for (let d=80; d>0; d-=0.5) assert.equal(at(d,3).battle.rival,5);
  assert.deepEqual(at(6,3).battle,finish.battle);
  for (const venue of [1,2]) for (let seed=1;seed<=64;seed++) {
    const {at} = straightFixture(seed, venue);
    for (let d=79;d>=1;d-=3) {
      const {order,ds} = at(d);
      for (const [index,focus] of order.slice(0,2).entries()) {
        const current = at(d,focus), rival = order[1-index];
        assert.equal(current.battle.rival,rival);
        assert.equal(current.battle.tight,Math.abs(ds[focus]-ds[rival])<=6);
      }
    }
  }
});

test("a director duel on a square screen shows both horses side-on with head and hoof room", () => {
  for (const aspect of [.88,1,1.13,1.18,1.6,2.4])
    for (const spread of [1.4,4,9,16]) for (const gap of [0,.7,3,6]) {
      const pair=[-.5,.5].map(k=>({x:k*spread,z:k*gap,angle:0,lean:0}));
      const frame=duelCamera(pair,aspect,1195,true);
      const camera=new PerspectiveCamera(frame.fov,aspect,.08,2300);
      camera.position.set(frame.eyeX,frame.eyeY,frame.eyeZ);
      camera.lookAt(frame.x,frame.y,frame.z);
      camera.updateMatrixWorld();
      assert.ok(frame.eyeX > frame.x + 4 && frame.eyeY < frame.y + (frame.eyeX-frame.x)*.6);
      for (const horse of pair) for (const y of [0,2.60]) for (const x of [-.5,.5]) for (const z of [-1.8,1.8]) {
        const p=new Vector3(horse.x+x,y,horse.z+z).project(camera);
        assert.ok(Math.abs(p.x)<1 && Math.abs(p.y)<1, JSON.stringify({aspect,spread,gap,p}));
      }
    }
});

test("a near-lane horse cannot appear ahead of a leader on the far rail in a directed photo", () => {
  for (const aspect of [0.86,1.13,1.9,3]) for (const spread of [2,6,9,15]) {
    for (const gap of [-0.72,-.02,0,.02,.72]) {
      // The local origin is midway between noses, not between the mounts.
      const pair = [{x:-8, z:gap/2-1.47}, {x:-8+spread, z:-gap/2-1.25}]
        .map(p=>({...p,lean:0,angle:0}));
      const f=duelCamera(pair,aspect,1198,true);
      const camera=new PerspectiveCamera(f.fov,aspect,.08,2300);
      camera.position.set(f.eyeX,f.eyeY,f.eyeZ);
      camera.lookAt(f.x,f.y,f.z);
      camera.updateMatrixWorld();
      camera.projectionMatrix.elements[8] += (f.shift ?? 0) * camera.projectionMatrix.elements[0];
      const near=new Vector3(pair[1].x,1.5,-gap/2).project(camera);
      const far=new Vector3(pair[0].x,1.25,gap/2).project(camera);
      assert.ok(gap === 0 ? Math.abs(near.x-far.x)<1e-8 : (near.x-far.x)*gap > 0);
      for (const runner of pair) for (const height of [0,2.65]) for (const z of [-2.05,1.75]) {
        const p=new Vector3(runner.x,height,runner.z+z).project(camera);
        assert.ok(Math.abs(p.x)<1 && Math.abs(p.y)<1, JSON.stringify({p,aspect,spread,gap}));
      }
    }
  }
});

test("the directed home arc clears the rail and frames a stride on both phone orientations", () => {
  const horse = new Vector3(), camera = new PerspectiveCamera();
  // Helmet, nose, extended hind/fore feet, tail and saddle in the moving frame.
  const bounds = [[-.12,2.5,.32],[1.65,1.45,.14],[-1.42,0,.24],[1.55,0,.28],[-1.85,.78,.13],[-.45,1.5,.5]];
  for (const aspect of [.38,.462,.5,.8,1.25,2.16]) for (const x of [-9,-6,0,9]) {
    const field = [{x,z:0}];
    const lens = d => pursuitLens(field,0,aspect,d,false,true);
    assert.ok(lens(744).shoulder < lens(875).shoulder && lens(875).shoulder < -2.8);
    assert.ok(lens(744).back < lens(875).back);
    assert.deepEqual(pursuitLens(field,0,aspect,750,true,true),pursuitLens(field,0,aspect,870,true));
    for (let d=744; d<=880; d+=4) {
      const view = lens(d), eyeX = x+view.shoulder;
      camera.aspect = aspect;
      camera.fov = view.fov;
      camera.updateProjectionMatrix();
      camera.position.set(eyeX,railCameraHeight(eyeX,view.height,x),-view.back);
      camera.lookAt(x,view.aim,view.lead);
      camera.updateMatrixWorld();
      for (const [z,y,width] of bounds) for (const side of [-1,1]) {
        horse.set(x+side*width,y,z).project(camera);
        assert.ok(Math.abs(horse.x) < .93 && Math.abs(horse.y) < .85);
      }
    }
  }
});

test("the director lifts over a crossing runner and restores the same lens on a seek", () => {
  const field = [{x:0,z:0}], view = () => pursuitLens(field,0,1.25,760,false,true);
  const clear = view();
  field.push({x:clear.shoulder*.62,z:-clear.back*.62});
  assert.ok(view().height > 4);
  field[1].z = -clear.back;
  field[1].x = clear.shoulder;
  assert.ok(view().height > 4);
  field[1].z = 14;
  assert.deepEqual(view(),clear);
});
