import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { AnimationMixer, Box3, Group, Matrix4, PerspectiveCamera, Quaternion, Raycaster, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { laneX, horses } from "../src/data.js";
import { walkStride, walkSpeed, walkBeats, walkSupport, paradePoint } from "../src/parade.js";
import { strideCount, strideLength } from "../src/stride.js";
import { prepareHorseDetail } from "../src/horse-detail.js";
import { hoofContacts } from "../src/race-audio.js";
import { newGame, start, distance, RUN_OUT_SECONDS, stopDistance } from "../src/race.js";
import { studioOval, bendEntry, bendExit, bendLean, coursePoint, RAIL_OFFSET, laneTravel, bayOval, raceOval } from "../src/course.js";
import { linePose, racingDistance } from "../src/racing-line.js";
import { runningRailShadow } from "../src/rail-shadow.js";
import { runningRailEdges, attachRunningRails, attachStartingStalls } from "../src/landscape.js";
import { ayanViewBox, mountedViewBounds, placeRunnerFrame } from "../src/stage.js";
import { loadAyanHorse, makeAyanHorse } from "../src/horse-ayan.js";
import { turfKick } from "../src/turf-kick.js";
import { groundContact } from "../src/ground-contact.js";
import { muzzleVertices, soleVertices } from "../src/gallop.js";
import { rivalGlance } from "../src/jockey.js";
import { addSpectators, crowdCue } from "../src/spectators.js";

// Geometry checks use real meshes, skeletons and animations. The headless
// texture surfaces stand in for number plates and the source's embedded image.
globalThis.self = globalThis;
globalThis.ProgressEvent ??= class extends Event {};
globalThis.document = {
  createElement: () => ({ getContext: () => ({ fillRect() {}, fillText() {} }) }),
};
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });

const asset = (name) => readFile(new URL("../public/models/" + name, import.meta.url));

test("the actual white beams meet end to end on both sides of both tracks, including the bends", async () => {
  const bytes = await asset("scenery-rail.glb");
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  for (const oval of [raceOval, bayOval]) {
    const group = new Group(), matrix = new Matrix4();
    attachRunningRails(group, scene, oval);
    const { geometry, material } = group.children[0];
    const pos = geometry.attributes.position, top = new Box3();
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 1.15) top.expandByPoint(new Vector3().fromBufferAttribute(pos, i));
    }
    // Measure the beam centreline, excluding the posts that stick out beyond it.
    const starts = [], ends = [];
    for (const mesh of group.children) for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      starts.push(new Vector3(top.min.x, top.max.y, 0).applyMatrix4(matrix));
      ends.push(new Vector3(top.max.x, top.max.y, 0).applyMatrix4(matrix));
    }
    assert.ok(ends.length > 400);
    for (const end of ends) assert.ok(starts.some(start => start.distanceTo(end) < 0.001), oval.name);
    const shader = { uniforms: {}, vertexShader: "#include <project_vertex>", fragmentShader: "#include <color_fragment>" };
    material.onBeforeCompile(shader);
    assert.doesNotMatch(shader.fragmentShader, /\bdiscard\b/);
  }
});

test("the full rail shadow follows the GLB through bends and light changes, independent of the camera", async () => {
  const bytes = await asset("scenery-rail.glb");
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  for (const oval of [raceOval, bayOval, studioOval]) {
    const group = new Group(), edges = runningRailEdges(oval);
    attachRunningRails(group, scene, oval);
    group.scale.x = -1;
    group.updateMatrixWorld();
    const spans = [];
    for (const rail of group.children) {
      assert.ok(!rail.castShadow && rail.receiveShadow, "no second shadow in the moving sun map");
      for (let i = 0; i < rail.count; i++) {
        const matrix = new Matrix4();
        rail.getMatrixAt(i, matrix);
        spans.push(matrix.premultiply(rail.matrixWorld));
      }
    }
    // Measure both beam centres at the end without a post.
    const vertices = group.children[0].geometry.attributes.position;
    const heights = new Set();
    for (let i = 0; i < vertices.count; i++)
      if (vertices.getX(i) > 3.99) heights.add(vertices.getY(i));
    const [low, high, bottom, top] = [...heights].sort((a, b) => a - b);
    assert.equal(heights.size, 4);
    const { mesh, project } = runningRailShadow(edges);
    const { position, uv } = mesh.geometry.attributes;
    assert.equal(position.count, spans.length * 16);
    assert.equal(mesh.material.depthWrite, false);
    const day = new Vector3(-20, 20, 29);
    project(day, .33);
    const copy = position.array.slice(), version = position.version;
    project(day.clone(), .17);
    assert.equal(position.version, version, "cloud cover only changes opacity");
    assert.equal(mesh.material.uniforms.strength.value, .17);
    const vertex = i => new Vector3().fromBufferAttribute(position, i).applyMatrix4(group.matrixWorld);
    const centre = i => vertex(i).lerp(vertex(i + 1), .5);
    const points = [[0, -4, (bottom + top) / 2], [2, 4, (bottom + top) / 2],
      [4, -4, (low + high) / 2], [8, -4, 0], [10, -4, 1.09], [12, 0, 0], [14, 0, 1.09]];
    for (const sun of [new Vector3(-5.8, 6.25, 35), new Vector3(-19, 27, 11), day]) {
      project(sun, .25);
      let index = 0;
      for (const ring of edges) {
        const first = index;
        for (let i = 0; i < ring.length; i++, index++) {
          const base = 16 * index, next = 16 * (first + (i + 1) % ring.length);
          // Both edges of each beam must meet at the joint, including the last span.
          for (const j of [0, 1, 4, 5]) {
            assert.deepEqual(vertex(base + j + 2), vertex(next + j));
            assert.equal(uv.getY(base + j + 2), uv.getY(next + j));
          }
          for (const [offset, x, h] of points) {
            const p = new Vector3(x, h, 0).applyMatrix4(spans[index]);
            p.addScaledVector(sun, -(p.y + .01) / sun.y);
            const q = centre(base + offset);
            assert.ok(Math.hypot(q.x - p.x, q.z - p.z) < .018, "within 18 mm of the model projection");
          }
        }
      }
      assert.equal(index, spans.length);
    }
    assert.deepEqual(position.array, copy, "returning to daylight restores identical geometry");
  }
});

test("both hocks keep their silhouette through flexion without inverting the upper skin", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const horse = makeAyanHorse(horses[0]), body = horse.group.getObjectByName("Object_11");
  const point = i => body.getVertexPosition(i,new Vector3()).applyMatrix4(body.matrixWorld);
  const joint = name => horse.group.getObjectByName(name).getWorldPosition(new Vector3());
  // Opposite edges of the same two loops on either side of the bind mesh.
  // Project onto each posed shin's depth axis. A signed width catches a fold
  // through the limb that a simple point-to-point distance would miss.
  function widths() {
    horse.group.updateMatrixWorld(true);
    const axis = (shin,foot) => {
      const v = joint(shin).sub(joint(foot));
      return new Vector3(0,v.z,-v.y).normalize();
    };
    const right = axis("shinR_60","footR_59"), left = axis("shinL_55","footL_54");
    return [
      point(10400).sub(point(10408)).dot(right),
      point(6684).sub(point(6692)).dot(left),
      point(3480).sub(point(3488)).dot(right),
    ];
  }
  horse.waitAt(-.85);
  const rest = widths();
  assert.ok(rest[0] > .16 && rest[1] > .16 && rest[2] > .13);
  for (let i=0; i<144; i++) {
    horse.seekDistance(780 + strideLength(1)*i/144,true,1200);
    widths().forEach((w,j) => {
      assert.ok(w > rest[j]*.7 && w < rest[j]*1.15,"hock section " + j + " at phase " + i + " width " + w);
    });
  }
});

test("front knees keep both sides of the folded joint in the correct order", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const horse = makeAyanHorse(horses[0]), body = horse.group.getObjectByName("Object_11");
  const point = i => body.getVertexPosition(i,new Vector3()).applyMatrix4(body.matrixWorld);
  const joint = name => horse.group.getObjectByName(name).getWorldPosition(new Vector3());
  function widths() {
    horse.group.updateMatrixWorld(true);
    // Measure across the bend, even when neither limb is vertical.
    const normal = (arm,knee,hand) => {
      const pivot = joint(knee);
      const v = joint(arm).sub(pivot).normalize().add(pivot.sub(joint(hand)).normalize());
      return new Vector3(0,v.z,-v.y).normalize();
    };
    const right = normal("upper_armR_44","forearmR_43","handR_42");
    const left = normal("upper_armL_38","forearmL_37","handL_36");
    return [
      point(13951).sub(point(8553)).dot(right), point(9181).sub(point(2833)).dot(right),
      point(12224).sub(point(4712)).dot(left), point(5354).sub(point(674)).dot(left),
    ];
  }
  horse.waitAt(-.85);
  const rest = widths();
  assert.ok(rest.every(w => w > .13 && w < .14));
  for (let i=0; i<144; i++) {
    horse.seekDistance(780 + strideLength(1)*i/144,true,1200);
    widths().forEach((w,j) => {
      assert.ok(w > rest[j]*.7 && w < rest[j]*1.15,"knee section " + j + " at phase " + i + " width " + w);
    });
  }
});

test("both carpi and inner thighs keep their skin through recovery on either lead", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const horse = makeAyanHorse(horses[0]), body = horse.group.getObjectByName("Object_11");
  // Neighbouring vertices across the four creases in the standing Ayan mesh.
  const seams = [[9341,15398], [868,15255], [3588,14545], [1482,12946]];
  const point = i => body.getVertexPosition(i, new Vector3()).applyMatrix4(body.matrixWorld);
  const span = ([a,b]) => point(a).distanceTo(point(b));
  horse.waitAt(-1);
  horse.group.updateMatrixWorld(true);
  const rest = seams.map(span);
  for (const turn of [undefined, [40,90]]) {
    for (let frame=0; frame<72; frame++) {
      const distance = (55 + frame/72 - strideCount(1,0)) * strideLength(1);
      horse.seekDistance(distance, true, 1200, 0, 0, turn);
      horse.group.updateMatrixWorld(true);
      seams.forEach((edge,i) => {
        const ratio = span(edge) / rest[i];
        assert.ok(ratio > .15 && ratio < (i < 2 ? 2.7 : 2.15), "skin edge " + edge + " at " + frame + " = " + ratio);
      });
    }
  }
});

test("the knees have continuous skin weights and closely spaced rings over the outside bend", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const horse = makeAyanHorse(horses[0]), body = horse.group.getObjectByName("Object_11");
  horse.waitAt(-.85);
  horse.group.updateMatrixWorld(true);
  const {position,skinIndex,skinWeight} = body.geometry.attributes, seams = new Map();
  const knees = [new Set(),new Set()];
  for (let i=0; i<position.count; i++) {
    const p = body.getVertexPosition(i,new Vector3()).applyMatrix4(body.matrixWorld);
    if (p.z < 0 || p.y < .55 || p.y > .65) continue;
    knees[Number(p.x>0)].add(p.y);
    const key = new Vector3().fromBufferAttribute(position,i).toArray().join();
    const weights = [0,1,2,3].map(k=>[skinIndex.getComponent(i,k),skinWeight.getComponent(i,k)]);
    assert.ok(Math.abs(weights.reduce((n,pair)=>n+pair[1],0)-1)<1e-6);
    if (seams.has(key)) assert.deepEqual(weights,seams.get(key));
    else seams.set(key,weights);
  }
  for (const knee of knees) {
    const heights = [...knee].sort((a,b)=>a-b);
    assert.ok(heights.at(-1)-heights[0] > .075);
    for (let i=1; i<heights.length; i++) assert.ok(heights[i]-heights[i-1] < .021);
  }
});

test("both forelegs blend into the chest without overstretching the skin through a running stride", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const horse = makeAyanHorse(horses[0]);
  const body = horse.group.getObjectByName("Object_11");
  const edges = [[7064, 1600], [10801, 3716], [12025, 4875], [13771, 8711], [4780, 293], [8618, 2442]];
  const a = new Vector3(), b = new Vector3();
  const length = ([i, j]) => body.getVertexPosition(i, a).applyMatrix4(body.matrixWorld)
    .distanceTo(body.getVertexPosition(j, b).applyMatrix4(body.matrixWorld));
  const rest = edges.map(length);
  // Inspect the lighting transition across the narrow rings at the elbow.
  const normal = body.geometry.attributes.normal;
  const shoulder = [574, 5181, 322, 4827, 917, 5263, 348, 4856, 376];
  for (let i = 1; i < shoulder.length; i++) {
    a.fromBufferAttribute(normal, shoulder[i-1]);
    b.fromBufferAttribute(normal, shoulder[i]);
    assert.ok(a.angleTo(b) < 0.1, "Sudden change in the shoulder highlight");
  }
  // Adjacent faces on each side of the foreleg-to-chest transition.
  const folds = [
    [[591, 5242, 12166], [591, 12166, 5219]],
    [[439, 4955, 12044], [443, 12044, 4955]],
    [[2585, 13790, 8782], [2590, 8782, 13790]],
    [[2744, 9050, 13888], [2744, 13888, 9071]],
  ];
  function foldAngle([first, second]) {
    const faceNormal = face => {
      const [p, q, r] = face.map(i => body.getVertexPosition(i, new Vector3()));
      return q.sub(p).cross(r.sub(p)).normalize();
    };
    return faceNormal(first).angleTo(faceNormal(second));
  }
  const standingAngles = folds.map(foldAngle);
  // Opposite surfaces of each forearm and cannon at matching heights, in metres.
  const forearms = [[4751,4743], [8591,8579]];
  for (const pair of [[4313,4305], [8148,8131]]) assert.ok(length(pair) > 0.078, "cannon width " + length(pair));
  let stretch = 0;
  for (let d = 60; d <= 67.2; d += 0.05) {
    horse.seekDistance(d, true, 1200);
    horse.group.updateMatrixWorld(true);
    for (const pair of forearms) {
      const width = length(pair);
      assert.ok(width > 0.145 && width < 0.19, "forearm width in stride " + width);
    }
    edges.forEach((edge, i) => { stretch = Math.max(stretch, length(edge) / rest[i]); });
    folds.forEach((fold, i) => {
      assert.ok(foldAngle(fold) - standingAngles[i] < Math.PI / 3, "Sharp fold between chest and foreleg");
    });
  }
  assert.ok(stretch < 2.10, "Maximum chest edge stretch " + stretch.toFixed(2) + "×");
});

test("muscle relief follows each support, swaps sides on the bend and rewinds with the mane", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const runner = makeAyanHorse(horses[0]), body = runner.group.getObjectByName("Object_11");
  const other = makeAyanHorse(horses[1]).group.getObjectByName("Object_11");
  assert.equal(body.material.map, other.material.map);
  assert.notEqual(body.material.map, body.material.bumpMap);
  assert.equal(body.geometry.morphAttributes, other.geometry.morphAttributes);
  assert.notEqual(body.morphTargetInfluences, other.morphTargetInfluences);
  const shapes = body.geometry.morphAttributes;
  assert.equal(shapes.position.length, 4);
  for (const [foot, shape] of shapes.position.entries()) {
    let peak = 0;
    for (let i=0; i<shape.count; i++) {
      const offset = shape.getZ(i) * 0.444;
      if (!offset) continue;
      const side = Math.sign(body.geometry.attributes.position.getZ(i));
      assert.equal(side > 0, foot % 2 === 1);
      assert.ok(side * offset >= -0.008, "groove deeper than 8 mm");
      assert.equal(body.geometry.attributes.position.getX(i) < 0, foot >= 2);
      peak = Math.max(peak, side * offset);
      const normal = new Vector3().fromBufferAttribute(body.geometry.attributes.normal,i)
        .add(new Vector3().fromBufferAttribute(shapes.normal[foot],i));
      assert.ok(Math.abs(normal.length()-1) < 0.0001);
    }
    assert.ok(peak > 0.012 && peak < 0.03);
    for (const i of [...muzzleVertices, ...soleVertices])
      assert.equal(new Vector3().fromBufferAttribute(shape,i).lengthSq(), 0);
  }
  const hair = runner.group.getObjectByName("Windblown mane and tail").geometry.attributes.position;
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
  body.material.onBeforeCompile(shader);
  const { breath } = shader.uniforms;
  const eye = runner.group.getObjectByName("Object_19");
  assert.ok(eye.material.roughness < body.material.roughness);
  function sample(cycle) {
    runner.seekDistance((cycle-strideCount(1,0))*strideLength(1), true, Infinity, 0, 0, [40,90]);
    return [...body.morphTargetInfluences];
  }
  const left = sample(20.43), before = hair.array.slice();
  const flare = breath.value;
  assert.ok(flare > 0 && flare <= 1);
  assert.ok(left[2] > 0.99 && left[2] > left[3] && left[1] > left[0]);
  const right = sample(55.43);
  right.forEach((v,i) => assert.ok(Math.abs(v-left[i^1]) < 1e-6));
  sample(39.76);
  assert.notEqual(breath.value, flare);
  assert.notDeepEqual(before, hair.array);
  assert.deepEqual(sample(20.43), left);
  assert.equal(breath.value, flare);
  assert.ok(before.every((v,i) => Math.abs(v-hair.array[i]) < 1e-5));
  runner.waitAt(-1);
  assert.equal(breath.value, 0);
  assert.deepEqual(body.morphTargetInfluences, other.morphTargetInfluences);
});

test("one contact pass tracks the soles, softens with height and skips hidden rivals", () => {
  const scene = new Group(), update = groundContact(scene, 2);
  const patches = scene.children[0], transform = new Matrix4();
  const tint = patches.geometry.attributes.color;
  const runner = { hoofPosition: (foot, p) => p.set(2+foot, [0,0.13,0.45,0.62][foot], 15) };
  const draw = visible => update([runner,runner], [new Vector3(),new Vector3()],
    [{angle: 0.7},{angle: 0}], visible);
  draw([true,false]);
  assert.equal(patches.count, 3);
  assert.ok(tint.getW(1) > tint.getW(2) && tint.getW(2) > 0);
  patches.getMatrixAt(1,transform);
  assert.equal(transform.elements[12],2);
  assert.equal(transform.elements[14],15);
  const planted = transform.elements[10];
  patches.getMatrixAt(2,transform);
  assert.equal(transform.elements[12],3);
  assert.ok(transform.elements[10] > planted);
  draw([true,true]);
  assert.equal(patches.count, 6);
  draw([false,false]);
  assert.equal(patches.count, 0);
});

test("all six lanes turn continuously and measure the length of their own racing line", () => {
  for (const [i] of horses.entries()) {
    const offset = laneX(i);
    let previous = coursePoint(0, offset), length = 0;
    assert.equal(previous.heading, Math.PI);
    for (let d = 0.5; d <= 1222; d += 0.5) {
      const pt = coursePoint(d, offset);
      length += Math.hypot(pt.x - previous.x, pt.z - previous.z);
      assert.ok(Math.abs(pt.heading - previous.heading) < 0.005);
      assert.ok(Math.abs(length - laneTravel(d, offset)) < 0.001);
      previous = pt;
    }
    assert.deepEqual(coursePoint(1200, offset), { x: offset, z: 1200, heading: 0 });
    assert.equal(bendLean(bendEntry, 17, offset), 0);
    assert.equal(bendLean(bendExit, 17, offset), 0);
    assert.ok(bendLean(bendEntry + 90, 17, offset) > bendLean(bendEntry + 90, 13, offset));
  }
  const extra = laneTravel(1200, laneX(5)) - laneTravel(1200, laneX(0));
  assert.ok(Math.abs(extra - 10 * Math.PI) < 1e-8);
});

test("six physical starting stalls close on their lane centres and clear the horses at the break", async () => {
  const bytes = await asset("scenery-starting-stalls.glb");
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  const course = new Group();
  course.scale.x = -1;
  const gate = attachStartingStalls(course, gltf.scene);
  // Selecting another focus during a paused countdown refreshes only those
  // two number plates. Neither the doors nor the untouched signs advance.
  const plates = () => horses.map((_, i) => course.getObjectByName("stall-number-" + (i+1)).material.map.version);
  const before = plates();
  gate(-1, 3);
  gate(-1, 3);
  gate(-1, 5);
  assert.deepEqual(plates().map((v,i) => v-before[i]), [0,0,0,2,0,1]);
  for (const t of [-3, 0, 0.14, 0.28, 72, -1]) {
    gate(t);
    course.updateMatrixWorld(true);
    for (let i = 0; i < horses.length; i++) {
      if (t === 0) {
        const down = new Vector3(0,-1,0);
        for (const z of [-2.55,-1.3,-0.55]) {
          const ray = new Raycaster(new Vector3(laneX(i),4,z),down);
          const hit = ray.intersectObject(course,true)[0];
          assert.ok(hit && hit.point.y < .05,"the official overhead shot must see into each live stall");
        }
      }
      const bounds = (side) => new Box3().setFromObject(course.getObjectByName(`gate-${i + 1}-${side}`), true);
      const a = bounds("left"), b = bounds("right");
      const gap = Math.max(a.min.x, b.min.x) - Math.min(a.max.x, b.max.x);
      const midpoint = (Math.min(a.min.x, b.min.x) + Math.max(a.max.x, b.max.x)) / 2;
      assert.ok(Math.abs(midpoint - laneX(i)) < 0.012);
      if (t <= 0) {
        assert.ok(Math.abs(gap) < 0.001);
        assert.ok(a.min.z > 0.15 && a.max.z < 0.30);
      } else assert.ok(gap >= (t < 0.28 ? 1.20 : 1.58));
    }
  }
});

test("the complete starting unit reaches both physical rails on every trip without moving the active doors", async () => {
  async function scenery(name) {
    const bytes = await asset("scenery-" + name + ".glb");
    return (await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "")).scene;
  }
  const [gates, rails] = await Promise.all([scenery("starting-stalls"), scenery("rail")]);
  for (const oval of [raceOval, bayOval]) {
    const land = new Group(), frame = new Group();
    land.scale.x = -1;
    land.add(frame);
    attachRunningRails(land, rails, oval);
    const open = attachStartingStalls(frame, gates);
    const railMeshes = land.children.filter(mesh => mesh.name === "running-rail");
    for (const trip of [1000, 1200, 1400]) {
      const mark = 1200 - trip, start = coursePoint(mark, 0, oval);
      frame.position.set(-start.x, 0, start.z);
      frame.rotation.y = -start.heading;
      for (const t of [-1, 0.2, 0.28, 8, 0]) {
        open(t);
        land.updateMatrixWorld(true);
        const body = new Box3().setFromObject(frame, true);
        for (const side of [-1, 1]) {
          const rail = coursePoint(mark, side * RAIL_OFFSET, oval);
          const edge = side < 0 ? body.max.x : body.min.x;
          const gap = (edge - rail.x) * side;
          assert.ok(gap >= 0.10 && gap <= 0.22, oval.id + " " + trip + " " + side + " gap " + gap);
          if (t !== -1) continue;
          // Sample the actual running-rail mesh alongside the front and rear of the unit.
          for (const z of [0.25, -1.45, -3.25]) {
            const ray = new Raycaster(new Vector3(start.x, 1.045, start.z - z), new Vector3(-side, 0, 0));
            const hit = ray.intersectObjects(railMeshes, false)[0];
            assert.ok(hit && hit.distance > Math.abs(edge - start.x), "rail clears end support");
          }
        }
        for (const i of horses.keys()) {
          const a = frame.getObjectByName("gate-" + (i+1) + "-left");
          const b = frame.getObjectByName("gate-" + (i+1) + "-right");
          const bay = new Box3().setFromObject(a, true).expandByObject(b, true);
          assert.ok(Math.abs((bay.min.x + bay.max.x) / 2 - coursePoint(mark,laneX(i),oval).x) < 0.012);
        }
      }
    }
  }
});

test("software camera bounds enclose the mounted silhouette throughout a leaning stride", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const frame = new Group(), runner = makeAyanHorse(horses[2]);
  frame.add(runner.group);
  const vertex = new Vector3(), centre = new Vector3(), toLocal = new Matrix4();
  for (let i = 0; i < 20; i++) {
    const lean = i % 2 ? 0.4 : -0.30;
    placeRunnerFrame(frame,{ x: 14, z: 47, heading: i * 0.19 },lean);
    runner.group.position.z = 0;
    runner.seekDistance(40+i*0.38,true,1200,lean);
    runner.group.position.z = -runner.noseLead;
    frame.updateMatrixWorld(true);
    runner.group.getWorldPosition(centre);
    centre.y += mountedViewBounds.height;
    toLocal.copy(runner.group.matrixWorld).invert();
    runner.group.traverseVisible(mesh => {
      if (!mesh.isMesh) return;
      for (let j = 0; j < mesh.geometry.attributes.position.count; j++) {
        mesh.getVertexPosition(j,vertex).applyMatrix4(mesh.matrixWorld);
        assert.ok(vertex.distanceToSquared(centre) < mountedViewBounds.radius ** 2);
        assert.ok(ayanViewBox.containsPoint(vertex.applyMatrix4(toLocal)));
      }
    });
  }
});

test("the foremost animated muzzle vertex meets the official line at every sampled stride", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const horse = makeAyanHorse(horses[0]), body = horse.group.getObjectByName("Object_11");
  const position = body.geometry.attributes.position, muzzle = [], point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    if (position.getX(i) < -2.42 && position.getY(i) > 0.55) muzzle.push(i);
  }
  assert.ok(muzzle.length > 800);
  for (let i = 0; i < 60; i++) {
    horse.group.rotation.y = 0.008 * Math.cos(i);
    horse.group.position.set(laneX(0), 0, 1200);
    horse.seek(i * 0.037, true, 16);
    horse.group.position.z -= horse.noseLead;
    horse.group.updateMatrixWorld(true);
    let tip = -Infinity;
    for (const v of muzzle) {
      body.getVertexPosition(v, point).applyMatrix4(body.matrixWorld);
      tip = Math.max(tip, point.z);
    }
    assert.ok(Math.abs(tip - 1200) < 0.0001);
    assert.ok(Math.abs(horse.nosePosition(new Vector3()).z - tip) < 0.0001);
  }
});

test("each runner plants four separate hooves and has an airborne phase at racing speed", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const soles = [11901, 13645, 12585, 14273];
  const speed = 16, step = 1 / 60;
  for (const spec of horses) {
    const horse = makeAyanHorse(spec), body = horse.group.getObjectByName("Object_11");
    const slip = soles.map(() => []);
    let previous, airborne = 0;
    for (let i = 0; i <= 480; i++) {
      const d = 40 + i * step;
      horse.seekDistance(d, true);
      horse.group.position.z = d - horse.noseLead;
      horse.group.updateMatrixWorld(true);
      const points = soles.map(index => body.getVertexPosition(index, new Vector3()).applyMatrix4(body.matrixWorld));
      if (points.every(p => p.y > 0.07)) airborne++;
      if (previous) points.forEach((p,j) => {
        if (Math.max(p.y, previous[j].y) < 0.018)
          slip[j].push(Math.abs(p.z - previous[j].z) * speed / step);
      });
      previous = points;
    }
    assert.ok(airborne > 30);
    for (const samples of slip) {
      assert.ok(samples.length > 30);
      samples.sort((a,b) => a-b);
      assert.ok(samples[Math.floor(samples.length / 2)] < 0.8, "planted sole moves with the turf");
    }
  }
});

test("the inside and outside runners lean into the bend with four grounded support phases", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  for (const i of [0, 5]) {
    const frame = new Group(), horse = makeAyanHorse(horses[i]), offset = laneX(i);
    const mesh = horse.group.getObjectByName("Object_11"), soles = [11901, 13645, 12585, 14273];
    frame.add(horse.group);
    let previous, flight = 0;
    const slips = soles.map(() => []);
    for (let k = 0; k <= 480; k++) {
      const speed = 16, step = 1 / 60, d = 510 + k * step;
      const pt = coursePoint(d, offset);
      placeRunnerFrame(frame, pt, bendLean(d, speed, offset));
      horse.seekDistance(laneTravel(d, offset), true);
      horse.group.position.z = -horse.noseLead;
      frame.updateMatrixWorld(true);
      const up = new Vector3(0, 1, 0).applyMatrix4(frame.matrix);
      const inward = -(up.x - pt.x) * Math.cos(pt.heading) + (up.z - pt.z) * Math.sin(pt.heading);
      assert.ok(inward > 0.19 && up.y === 1);
      const points = soles.map(v => mesh.getVertexPosition(v, new Vector3()).applyMatrix4(mesh.matrixWorld));
      if (points.every(p => p.y > 0.07)) flight++;
      if (previous) points.forEach((p, j) => {
        if (Math.max(p.y, previous[j].y) < 0.018)
          slips[j].push(p.distanceTo(previous[j]) * speed / step);
      });
      previous = points;
    }
    assert.ok(flight > 30);
    for (const samples of slips) {
      assert.ok(samples.length > 30);
      samples.sort((a, b) => a - b);
      assert.ok(samples[Math.floor(samples.length / 2)] < 0.88);
    }
  }
});

function skinPoint(mesh,vertex) {
  return mesh.getVertexPosition(vertex,new Vector3()).applyMatrix4(mesh.matrixWorld);
}

// Opposite vertices of the rigid glove ellipsoid give its visible centre.
function gloveEnds(jacket,side) {
  const joint = jacket.skeleton.bones.findIndex(b => b.name === "Jockey"+side+"Hand");
  const {skinIndex,position} = jacket.geometry.attributes;
  let min, max;
  for (let i=0; i<position.count; i++) if (skinIndex.getX(i) === joint) {
    if (min === undefined || position.getX(i) < position.getX(min)) min = i;
    if (max === undefined || position.getX(i) > position.getX(max)) max = i;
  }
  assert.notEqual(min,max);
  return [min,max];
}

test("the fitted jockey keeps shared vertices across adjacent triangles", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const horse = makeAyanHorse(horses[0]);
  for (const name of ["JockeyLegs","JockeyUpperBody"]) {
    const geometry = horse.group.getObjectByName(name).geometry;
    assert.ok(geometry.index && geometry.attributes.position.count < geometry.index.count / 2);
  }
});

test("six distinct silks flex on the jacket and sleeves, rewind exactly and stay off the face and hands", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const prints = new Set();
  for (const spec of horses) {
    const actor = makeAyanHorse(spec), jacket = actor.group.getObjectByName("JockeyUpperBody");
    const {attributes,morphAttributes} = jacket.geometry;
    const {skinIndex,skinWeight} = attributes;
    const pixel = jacket.material.map.image.data;
    prints.add(pixel.reduce((hash,byte) => Math.imul(hash^byte,16777619),2166136261));
    const moving = new Set();
    for (let i=0; i<skinIndex.count; i++) {
      assert.ok(Math.abs(skinWeight.getX(i)+skinWeight.getY(i)-1) < 1e-6);
      const offset = Math.hypot(...morphAttributes.position.map(p => new Vector3().fromBufferAttribute(p,i).length()));
      assert.ok(offset < .009);
      if (offset > .001) {
        const slot = skinWeight.getX(i) > .5 ? skinIndex.getX(i) : skinIndex.getY(i);
        moving.add(jacket.skeleton.bones[slot].name);
      }
    }
    assert.deepEqual([...moving].sort(),["JockeyChest","JockeyLeftElbow","JockeyLeftShoulder","JockeyRightElbow","JockeyRightShoulder"]);
    actor.seekDistance(156,true);
    const phase = jacket.morphTargetInfluences.slice();
    actor.seekDistance(157,true);
    assert.notDeepEqual(jacket.morphTargetInfluences,phase);
    actor.seekDistance(156,true);
    assert.deepEqual(jacket.morphTargetInfluences,phase);
    actor.waitAt(-1);
    assert.ok(jacket.morphTargetInfluences.every(x => x===0));
  }
  assert.equal(prints.size,6);
});

test("the number area clears the moving hindquarters through a complete stride on both sides", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const actor = makeAyanHorse(horses[2]), body = actor.group.getObjectByName("Object_11");
  const cloth = actor.group.getObjectByName("Racecloth"), point = new Vector3(), cast = new Raycaster();
  const transform = new Matrix4(), sides = new Set();
  for (let k=0; k<24; k++) {
    actor.seekDistance(60+k*strideLength(3)/24,true);
    actor.group.updateMatrixWorld(true);
    transform.copy(cloth.matrixWorld).invert().multiply(body.matrixWorld);
    for (let i=0; i<body.geometry.attributes.position.count; i++) {
      body.getVertexPosition(i,point).applyMatrix4(transform);
      if (point.z < -.46 || point.z > -.25 || point.y < 1.28 || point.y > 1.45 || Math.abs(point.x)<.25) continue;
      const side=Math.sign(point.x);
      sides.add(side);
      cast.ray.origin.copy(point).applyMatrix4(cloth.matrixWorld);
      cast.ray.direction.set(side,0,0).transformDirection(cloth.matrixWorld);
      assert.ok(cast.intersectObject(cloth,false).length, "coat exposed at stride sample "+k+" vertex "+i);
    }
  }
  assert.equal(sides.size,2);
});

test("the girth follows the barrel and both treads stay under the boots", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const horse = makeAyanHorse(horses[0]), get = name=>horse.group.getObjectByName(name);
  const gear = get("SaddleFittings"), legs = get("JockeyLegs"), body=get("Object_11");
  assert.ok(gear);
  const ray = new Raycaster();
  function thickness(inner, start, direction) {
    ray.ray.origin.set(...start).applyMatrix4(gear.matrixWorld);
    ray.ray.direction.set(...direction).transformDirection(gear.matrixWorld);
    return ray.intersectObject(inner,false)[0].distance-ray.intersectObject(gear,false)[0].distance;
  }
  for (let k=0;k<12;k++) {
    horse.seekDistance(780+k*strideLength(1)/12,true,1200);
    horse.group.updateMatrixWorld(true);
    for (const side of [-1,1]) {
      const tread=thickness(legs,[side*.314,.81,.039],[0,1,0]);
      assert.ok(tread>.010 && tread<.022);
      const flank=thickness(body,[side*.64,1.15,.131],[-side,0,0]);
      assert.ok(flank>.004 && flank<.024);
    }
    const belly=thickness(body,[0,.4,.13],[0,1,0]);
    assert.ok(belly>.003 && belly<.021);
  }
});

test("wet coat exposure follows the current race without staining an independent preview", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  function sample() {
    const horse = makeAyanHorse(horses[0]);
    const shader = {uniforms:{},vertexShader:"",fragmentShader:""};
    horse.group.getObjectByName("Object_11").material.onBeforeCompile(shader);
    return {horse,damp:shader.uniforms.coatDamp};
  }
  const race=sample(), other=sample();
  assert.equal(race.damp.value,0);
  race.horse.setWet(true);
  race.horse.seekDistance(1015,true,1200);
  assert.equal(race.damp.value,1);
  assert.equal(other.damp.value,0);
  race.horse.setWet(false);
  assert.equal(race.damp.value,0);
});

test("a rider only glances towards a nearby rival and looks ahead for the line", () => {
  const frame={t: 20*Math.PI/2.26, ds:[700,700.2],remaining:500};
  const pair=[new Vector3(),new Vector3(1.8,0,.2)];
  const turn = rivalGlance(frame,pair,0,0);
  assert.ok(turn>0.25 && turn<0.35);
  assert.equal(rivalGlance(frame,pair,0,Math.PI),-turn);
  assert.equal(rivalGlance({...frame,remaining:35},pair,0,0),0);
  assert.equal(rivalGlance({...frame,ds:[700,705]},pair,0,0),0);
});

test("the home crowd responds to the lead battle and resets on reverse seeks and course changes", () => {
  const frame={t:65,ds:[1190,1189],order:[0,1],remaining:10,plan:[{finish:66},{finish:66.1}]};
  for (const oval of [raceOval,bayOval]) {
    const group = new Group(), update = addSpectators(group,oval);
    assert.ok(group.children.length && group.children.every(c => c.position.z-18 >= oval.near));
    const front = Math.min(...group.children.map(c => c.position.z - 18));
    assert.ok(front - oval.near < 36, "the crowd starts within a bay of the bend");
    const near=update(frame).clone();
    assert.ok(update({...frame,ds:[1190,1160]}).z < near.z);
    assert.equal(update({...frame,t:72}).z,0);
    assert.deepEqual(update(frame),near);
    assert.deepEqual(update(null),new Vector3());
    assert.deepEqual(crowdCue({...frame,t:-1},new Vector3()),new Vector3());
  }
});

test("the home straight mixes observers, applause and waving within each batched terrace", () => {
  const stand = new Group();
  addSpectators(stand,raceOval);
  const sections = new Set(stand.children.map(row=>row.geometry));
  assert.equal(new Set(stand.children.map(row=>row.material)).size,1);
  assert.ok(sections.size < stand.children.length);
  for (const section of sections) {
    const {phase,pivot,position} = section.attributes;
    assert.equal(phase.count,position.count);
    const reactions = new Map();
    for (let i=0; i<pivot.count; i++) {
      const person = phase.getX(i);
      if (person<0) continue; // rail
      if (!reactions.has(person)) reactions.set(person,new Set());
      reactions.get(person).add(pivot.getW(i));
    }
    const people = [...reactions.values()];
    assert.ok(people.length >= 75);
    assert.ok(people.filter(p=>p.size===1 && p.has(0)).length > people.length*.2);
    assert.ok(people.some(p=>p.has(3) && p.has(-3)));
    assert.ok(people.some(p=>p.has(1) && p.has(-1)));
    assert.ok(people.some(p=>p.has(1) !== p.has(-1)));
    assert.ok(people.some(p=>p.has(2) || p.has(-2)));
  }
});

test("software detail selects and restores the original fittings as the camera zooms", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const actors = [makeAyanHorse(horses[0]),makeAyanHorse(horses[5])];
  const subject = actors[0].group, jacket = subject.getObjectByName("JockeyUpperBody");
  const full = jacket.geometry, body = subject.getObjectByName("Object_11"), coat = body.geometry;
  const reins = subject.getObjectByName("RacingReins"), strap = reins.geometry;
  const fit = await prepareHorseDetail(actors), camera = new PerspectiveCamera(35,1.75,0.08,2300);
  function from(z,zoom = 1) {
    camera.position.set(0,1.7,z);
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    fit(camera,530);
  }
  from(85);
  const wide = jacket.geometry;
  assert.ok(wide.index.count < 0.45 * full.index.count);
  assert.equal(wide.attributes,full.attributes);
  assert.equal(wide.morphAttributes,full.morphAttributes);
  from(2,4);
  assert.equal(jacket.geometry,full);
  from(85);
  assert.equal(jacket.geometry,wide);
  assert.equal(body.geometry,coat);
  assert.equal(reins.geometry,strap);
});

test("airborne hooves swing clear, planted hooves track straight and the rider steadies their head", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const horse = makeAyanHorse(horses[0]), group = horse.group;
  const soles = [14273,12585,13645,11901], body = group.getObjectByName("Object_11");
  const all = soles.map(() => []), ground = soles.map(() => []);
  const head = [], chest = [], q = new Quaternion();
  const span = values => Math.max(...values) - Math.min(...values);
  for (let i=0; i<200; i++) {
    horse.seek(i*strideLength(1)/(16*200),true,16);
    group.updateMatrixWorld(true);
    for (const [j,index] of soles.entries()) {
      const p = skinPoint(body,index);
      all[j].push(p.x);
      if (p.y < 0.015) ground[j].push(p.x);
    }
    for (const [joint,angles] of [["JockeyChest",chest],["JockeyHead",head]]) {
      group.getObjectByName(joint).getWorldQuaternion(q);
      angles.push(Math.asin(new Vector3(0,0,1).applyQuaternion(q).y));
    }
  }
  for (const [i,travel] of all.entries()) {
    assert.ok(span(travel) > (i<2 ? 0.045 : 0.027));
    assert.ok(ground[i].length > 20 && span(ground[i]) < 0.002);
  }
  assert.ok(span(head) > 0.04 && span(head) < 0.6*span(chest));
});

test("turf spray follows hind toe-offs, rewinds exactly and clears at the stalls and halt", () => {
  const game = newGame(() => 0.39);
  start(game, 0, () => 0.39);
  const plan = game.race.plan.slice(0, 1), scene = new Group();
  const kick = turfKick(scene, 1), bits = scene.children[0];
  function sample(d, speed, wet = false) {
    const pt = linePose(plan[0], 0, d, speed);
    kick({ plan, t: d / 16, ds: [d], stops: [stopDistance(plan[0])], speeds: [speed] },
      [{ angle: pt.heading }], [pt], wet);
    return bits.instanceMatrix.array.slice(0, bits.count * 16);
  }
  const flying = sample(617, 16);
  assert.ok(flying.length > 0 && flying.every(Number.isFinite));
  assert.notDeepEqual(sample(617, 16, true), flying);
  const spray = scene.children[1];
  const drops = () => spray.geometry.attributes.drop.array.slice(0, spray.geometry.drawRange.count * 4);
  const water = drops();
  assert.ok(water.length > 0 && water.every(Number.isFinite));
  sample(628, 16, true);
  assert.notDeepEqual(drops(), water);
  sample(617, 16, true);
  assert.deepEqual(drops(), water);
  sample(617, 16);
  assert.equal(spray.visible, false);
  assert.equal(drops().length, 0);
  kick(null, [], [], true);
  assert.equal(spray.visible, false);
  assert.equal(sample(1240, 1).length, 0);
  assert.deepEqual(sample(617, 16), flying);
  assert.equal(sample(0, 0).length, 0);
  assert.equal(bits.visible, false);
});

test("both visible reins meet each palm and bit through launch, bends and the final drive", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64,"+bytes.toString("base64"));
  for (const spec of horses) {
    const actor = makeAyanHorse(spec), group = actor.group;
    const reins = group.getObjectByName("RacingReins"), jacket = group.getObjectByName("JockeyUpperBody");
    const sides = ["Right","Left"].map((side,i) => ({
      side, indices: gloveEnds(jacket,side), start: i*(9*8 + 9*25),
      cheek: group.getObjectByName(i ? "Object_13" : "Object_15"), vertex: i ? 103 : 184, angles: [],
    }));
    for (let i=0; i<=100; i++) {
      const fraction = ((i*37)%101)/100;
      for (const d of [fraction*3, 440+8*fraction, 1200-fraction*3]) {
        actor.seekDistance(d,d>0,1200,d>400 && d<500 ? 0.16 : 0,0,undefined,d>1100 ? 1 : 0);
        group.updateMatrixWorld(true);
        for (const {side,indices,start,cheek,vertex,angles} of sides) {
          const palm = skinPoint(jacket,indices[0]).lerp(skinPoint(jacket,indices[1]),0.5);
          const middle = offset => skinPoint(reins,start+offset).lerp(skinPoint(reins,start+offset+4),0.5);
          assert.ok(palm.distanceTo(middle(0)) < 0.001);
          const ring = offset => skinPoint(reins,start+72+offset).lerp(skinPoint(reins,start+72+100+offset),0.5);
          assert.ok(middle(64).distanceTo(ring(0)) < 0.001);
          assert.ok(skinPoint(cheek,vertex).distanceTo(ring(6)) < 0.003);
          if (d>400 && d<500) {
            const joint = name => group.getObjectByName("Jockey"+side+name).getWorldPosition(new Vector3());
            const elbow = joint("Elbow");
            angles.push(joint("Shoulder").sub(elbow).angleTo(palm.sub(elbow)));
          }
        }
      }
    }
    for (const {angles} of sides) assert.ok(Math.max(...angles)-Math.min(...angles) > Math.PI/18);
  }
});

test("mounted download reproduces the in-game hooves, nose and jockey when sampled out of order", async () => {
  const bytes = await asset("horse-ayan.glb"), mounted = await asset("horse-ayan-mounted.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const runner = makeAyanHorse(horses[0]);
  const baked = await new GLTFLoader().parseAsync(mounted.buffer.slice(mounted.byteOffset, mounted.byteOffset + mounted.byteLength), "");
  const clip = baked.animations.find(a => a.name === "Gallop");
  assert.ok(Math.abs(clip.duration - 7.05 / 16) < 0.00001);
  const playback = new AnimationMixer(baked.scene);
  playback.clipAction(clip).play();
  function samples(group) {
    const body = group.getObjectByName("Object_11");
    if (group === baked.scene) {
      const live = runner.group.getObjectByName("Object_11").morphTargetInfluences;
      live.forEach((v,i) => assert.ok(Math.abs(v-body.morphTargetInfluences[i]) < 0.001,
        "Baked muscle differs at foot " + i));
      const jacket=group.getObjectByName("JockeyUpperBody");
      runner.group.getObjectByName("JockeyUpperBody").morphTargetInfluences.forEach((v,i) =>
        assert.ok(Math.abs(v-jacket.morphTargetInfluences[i]) < 0.002, "Baked sleeve motion differs"));
    }
    const points = [11901,13645,12585,14273,3998,7064,1600,10801,3716,4751,4743,8591,8579,9341,868,3588,1482].map(i => body.getVertexPosition(i,new Vector3()).applyMatrix4(body.matrixWorld));
    const jacket = group.getObjectByName("JockeyUpperBody"), reins = group.getObjectByName("RacingReins");
    for (const side of ["Right","Left"]) {
      const wrist = jacket.skeleton.bones.findIndex(b => b.name === "Jockey"+side+"Hand");
      points.push(skinPoint(jacket,jacket.geometry.attributes.skinIndex.array.indexOf(wrist)/4));
    }
    const head = jacket.skeleton.bones.findIndex(b => b.name === "JockeyHead");
    points.push(skinPoint(jacket,jacket.geometry.attributes.skinIndex.array.indexOf(head)/4));
    return [...points, ...[0,35,64,78,297,332,361,375].map(i => skinPoint(reins,i)),
      group.getObjectByName("JockeyWaist").getWorldPosition(new Vector3())];
  }
  const walkClip = baked.animations.find(a => a.name === "ParadeWalk");
  assert.ok(Math.abs(walkClip.duration - walkStride/walkSpeed) < 0.00001);
  for (const gait of [clip, walkClip]) {
    playback.stopAllAction();
    playback.clipAction(gait).reset().play();
    for (let i=0; i<73; i++) {
      const t = gait.duration * ((i * 37) % 73) / 73;
      if (gait === walkClip) runner.walk(t*walkSpeed);
      else runner.seek(t,true,16);
      playback.setTime(t);
      runner.group.updateMatrixWorld(true);
      baked.scene.updateMatrixWorld(true);
      const actual = samples(runner.group), exported = samples(baked.scene);
      actual.forEach((p,j) => assert.ok(p.distanceTo(exported[j]) < 0.002));
      assert.ok(Math.abs(runner.group.getObjectByName("JockeyLegs").morphTargetInfluences[0]
        - baked.scene.getObjectByName("JockeyLegs").morphTargetInfluences[0]) < 0.001);
    }
  }
  const period = strideLength(1)/16;
  for (const [name,cycles,start] of [["GallopRight",1,50],["ChangeToRight",2,39],["ChangeToLeft",2,89]]) {
    const action = baked.animations.find(a => a.name === name);
    assert.ok(Math.abs(action.duration-period*cycles) < 0.00001);
    playback.stopAllAction();
    playback.clipAction(action).reset().play();
    for (let n=0; n<79; n++) {
      const t = period*cycles*((n*31)%79)/79;
      runner.seekDistance((start+t/period)*strideLength(1),true,Infinity,0,0,[40,90]);
      playback.setTime(t);
      runner.group.updateMatrixWorld(true);
      baked.scene.updateMatrixWorld(true);
      const exported = samples(baked.scene);
      samples(runner.group).forEach((p,j) => assert.ok(p.distanceTo(exported[j]) < 0.002,
        name+" at "+t.toFixed(4)+"s, landmark "+j));
    }
  }
  const plan = { finish: 68, early: 0.008, surge: 0.006 }, lane = laneX(0);
  for (const [name, start] of [["GateBreak", 0], ["PullUp", plan.finish]]) {
    const transition = baked.animations.find(a => a.name === name);
    assert.equal(transition.duration, name === "GateBreak" ? 2.5 : RUN_OUT_SECONDS);
    playback.stopAllAction();
    playback.clipAction(transition).reset().play();
    for (let i = 0; i < 73; i++) {
      const t = transition.duration * ((31 * i) % 73) / 73;
      runner.seekDistance(laneTravel(distance(plan, t + start), lane), t + start > 0,
        laneTravel(stopDistance(plan), lane));
      playback.setTime(t);
      runner.group.updateMatrixWorld(true);
      baked.scene.updateMatrixWorld(true);
      const exported = samples(baked.scene);
      samples(runner.group).forEach((p, j) => assert.ok(p.distanceTo(exported[j]) < 0.004,
        name+" at "+t.toFixed(4)+"s, landmark "+j+" differs by "+p.distanceTo(exported[j]).toFixed(5)+"m"));
    }
  }
});

test("audible strikes coincide with the first descent to turf of the corresponding skinned hoof", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const soles = [14273, 12585, 13645, 11901], point = new Vector3();
  const game = newGame(() => 0.39);
  start(game, 0, () => 0.39);
  for (const [i,spec] of horses.entries()) {
    const runner = makeAyanHorse(spec), mesh = runner.group.getObjectByName("Object_11");
    const plan = game.race.plan[i];
    const height = (t, hoof) => {
      const d = distance(plan, t);
      const banking = linePose(plan,i,d,(d-distance(plan,t-0.02))/0.02).lean;
      runner.seekDistance(racingDistance(plan,i,d), true, racingDistance(plan,i,stopDistance(plan)), banking, linePose(plan,i,d).curvature,plan.leadChanges);
      runner.group.updateMatrixWorld(true);
      return mesh.getVertexPosition(soles[hoof], point).applyMatrix4(mesh.matrixWorld).y;
    };
    for (const {time, hoof, stride} of hoofContacts(plan, spec.number, 0, plan.finish)) {
      const nearChange = plan.leadChanges.some(change => Math.abs(stride-change) <= 1);
      if (!nearChange && (time < 24 || time > 26)) continue;
      const contact = height(time, hoof), before = height(time - 0.020, hoof);
      const label = spec.number+" hoof "+hoof+" stride "+stride+" at "+time+"s";
      assert.ok(contact >= -0.003 && contact < 0.02, label+" contacts at "+contact+"m");
      assert.ok(before > contact + 0.02, label+" descent "+(before-contact)+"m");
    }
  }
});

test("all six shorten their steps at the break and return all four soles to turf at a halt", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  const soles = [14273, 12585, 13645, 11901];
  for (const spec of horses) {
    const plan = { finish: 68, early: 0.008, surge: 0.006 };
    const actor = makeAyanHorse(spec), mesh = actor.group.getObjectByName("Object_11");
    const lane = laneX(spec.number - 1), stop = laneTravel(stopDistance(plan), lane);
    function sample(t) {
      actor.seekDistance(laneTravel(distance(plan, t), lane), t > 0, stop);
      actor.group.updateMatrixWorld(true);
      return soles.map(v => mesh.getVertexPosition(v, new Vector3()).applyMatrix4(mesh.matrixWorld));
    }
    const rest = sample(0), after = sample(plan.finish + 4);
    assert.ok(after.some((p, i) => p.distanceTo(rest[i]) > 0.1));
    for (const [from, to] of [[0, 2.5], [plan.finish + 4, plan.finish + RUN_OUT_SECONDS]]) {
      const impacts = hoofContacts(plan, spec.number, from, to);
      assert.equal(new Set(impacts.map(e => e.hoof)).size, 4);
      for (const e of impacts) assert.ok(Math.abs(sample(e.time)[e.hoof].y) < 0.02);
    }
    const halt = sample(plan.finish + RUN_OUT_SECONDS);
    halt.forEach((p, i) => assert.ok(p.y < 0.006 && p.distanceTo(rest[i]) < 0.00001));
    const repeat = sample(plan.finish + 4);
    after.forEach((p, i) => assert.ok(p.distanceTo(repeat[i]) < 0.00001));
  }
});

test("all six mounted runners keep each support on its patch of turf through the break, a bend and the pull-up", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64," + bytes.toString("base64"));
  let seed = 58;
  const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const game = newGame(rng);
  start(game, 0, rng);
  for (const [i,spec] of horses.entries()) {
    const h = game.race.plan[i], runner = makeAyanHorse(spec), frame = new Group();
    frame.add(runner.group);
    const stop = racingDistance(h,i,stopDistance(h));
    function sample(t) {
      const d = distance(h,t), speed = (d - distance(h,t-0.01)) / 0.01;
      const pt = linePose(h,i,d,speed);
      placeRunnerFrame(frame,pt,pt.lean);
      runner.group.position.z = 0;
      runner.seekDistance(racingDistance(h,i,d),true,stop,pt.lean,pt.curvature,h.leadChanges);
      runner.group.position.z = -runner.noseLead;
      frame.updateMatrixWorld(true);
      return [0,1,2,3].map(hoof => runner.hoofPosition(hoof,new Vector3()));
    }
    for (const [from,to] of [[0.4,3.5],[10,13],[28,32],[h.finish+2.5,h.finish+7.3]]) {
      const contacts = [[],[],[],[]], drift = [[],[],[],[]];
      for (let n=0; n<=(to-from)*240; n++) {
        sample(from+n/240).forEach((v,hoof) => {
          const points = contacts[hoof];
          if (v.y < 0.018) points.push(v);
          else if (points.length) {
            if (points.length >= 5) {
              const a = points[0], b = points.at(-1);
              drift[hoof].push(Math.hypot(a.x-b.x,a.z-b.z));
            }
            points.length = 0;
          }
        });
      }
      for (const spans of drift) {
        assert.ok(spans.length >= 3, 'too few full supports for horse '+spec.number+' at '+from);
        spans.sort((a,b) => a-b);
        assert.ok(spans[Math.floor(spans.length/2)] < 0.014, 'support slides on horse '+spec.number+' at '+from);
      }
    }
    const target = sample(30.25);
    for (const t of [30.25,0.9,h.finish+7.1,12,30.25]) {
      const result = sample(t);
      if (t === 30.25) result.forEach((point,j) => assert.ok(point.distanceTo(target[j]) < 0.00001));
    }
  }
});

test("the walking field takes four separate beats, plants each sole around the ring and cuts cleanly to the gate", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64,"+bytes.toString("base64"));
  assert.deepEqual(walkBeats,[0,0.5,0.25,0.75]);
  for (const [i,spec] of horses.entries()) {
    const frame = new Group(), actor = makeAyanHorse(spec);
    frame.add(actor.group);
    const feet = () => walkBeats.map((_,j) => actor.hoofPosition(j,new Vector3()));
    let previous, grounded = 4;
    const slipping = [], raised = [0,0,0,0];
    for (let n=0; n<=140; n++) {
      const p = paradePoint(i,n/100);
      placeRunnerFrame(frame,p,0);
      actor.walk(p.metres);
      frame.updateMatrixWorld(true);
      const soles = feet();
      grounded = Math.min(grounded,soles.filter(p => p.y < 0.018).length);
      soles.forEach((foot,j) => {
        raised[j] = Math.max(raised[j],foot.y);
        const phase = (p.metres/walkStride + strideCount(spec.number,0) - walkBeats[j] + 1) % 1;
        if (phase > 0.02 && phase < walkSupport-0.02 && previous) {
          assert.ok(foot.y < 0.010);
          slipping.push(Math.hypot(foot.x-previous[j].x,foot.z-previous[j].z)*100);
        }
      });
      previous = soles;
    }
    assert.ok(grounded >= 2 && raised.every(h => h > 0.12));
    slipping.sort((a,b) => a-b);
    assert.ok(slipping[Math.floor(slipping.length*0.95)] < 0.015);
    actor.waitAt(-2.4);
    frame.updateMatrixWorld(true);
    const standing = feet();
    const ear = actor.group.getObjectByName("earL_8"), turned = ear.quaternion.clone();
    actor.waitAt(-1.6);
    frame.updateMatrixWorld(true);
    assert.ok(turned.angleTo(ear.quaternion) > 0.012);
    feet().forEach((p,j) => assert.ok(p.distanceTo(standing[j]) < 0.0001));
    actor.seekDistance(0,false,1200);
    frame.updateMatrixWorld(true);
    feet().forEach((p,j) => assert.ok(p.distanceTo(standing[j]) < 0.0001));
  }
});

test("a flying change keeps its supports, reaches the inside foreleg and reproduces every seam after a seek", async () => {
  const bytes = await asset("horse-ayan.glb");
  await loadAyanHorse("data:model/gltf-binary;base64,"+bytes.toString("base64"));
  const game = newGame(() => 0.39);
  start(game,0,() => 0.39);
  for (const [i,spec] of horses.entries()) {
    const h = game.race.plan[i], runner = makeAyanHorse(spec);
    const length = strideLength(spec.number), phase = strideCount(spec.number,0);
    const soles = () => [0,1,2,3].map(j => runner.hoofPosition(j,new Vector3()));
    function sample(count) {
      const d = (count-phase)*length;
      runner.seekDistance(d,true,Infinity,0,0,h.leadChanges);
      runner.group.updateMatrixWorld(true);
      return soles().map(p => { p.z += d-runner.noseLead; return p; });
    }
    for (const [k,change] of h.leadChanges.entries()) {
      for (const seam of [change-1,change+1]) {
        const before = sample(seam-0.000001), after = sample(seam+0.000001);
        sample(seam+13.8);
        const repeat = sample(seam+0.000001);
        after.forEach((p,j) => {
          assert.ok(p.distanceTo(before[j]) < 0.00015,"no cut at the edge of a change clip");
          assert.ok(p.distanceTo(repeat[j]) < 0.000001,"out-of-order pose drift");
        });
      }
      for (const stride of [change-1,change]) {
        const onRight = (k === 0) === (stride === change);
        const order = onRight ? [1,0,3,2] : [0,1,2,3];
        for (const [slot,beat] of [0,0.14,0.36,0.51].entries()) {
          const hoof = order[slot];
          const first = sample(stride+beat+0.07)[hoof], last = sample(stride+beat+0.16)[hoof];
          assert.ok(Math.max(first.y,last.y) < 0.018);
          assert.ok(first.distanceTo(last) < 0.016,"sliding through a lead change");
        }
      }
    }
    // The centre is to the right of a horse looking along this bend. Its
    // right fore sole must be closer to the centre than its left fore sole.
    const mid = (bendEntry+bendExit)/2;
    const pt = linePose(h,i,mid,16), frame = new Group();
    frame.add(runner.group);
    placeRunnerFrame(frame,pt,pt.lean);
    runner.seekDistance(racingDistance(h,i,mid),true,Infinity,pt.lean,pt.curvature,h.leadChanges);
    frame.updateMatrixWorld(true);
    const feet = soles();
    const inward = new Vector3(-Math.cos(pt.heading),0,Math.sin(pt.heading));
    assert.ok(feet[2].clone().sub(feet[3]).dot(inward) > 0.2);
  }
});
