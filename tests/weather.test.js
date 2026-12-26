import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { raceLighting, raceRain } from "../src/atmosphere.js";
import { lightForRace } from "../src/race-light.js";
import { treeLine } from "../src/course-detail.js";
import { bayOval, raceOval, RAIL_OFFSET } from "../src/course.js";

test("automatic light repeats every meet and manual views never depend on surface", () => {
  const day = ["day", "day", "dusk", "dusk", "night", "night"];
  for (let n = 1; n <= 18; n++) {
    assert.equal(lightForRace(n), day[(n - 1) % 6]);
    assert.equal(lightForRace(n, "toString"), lightForRace(n));
    for (const light of new Set(day)) assert.equal(lightForRace(n, light), light);
  }
});

test("switching venue or relighting a replay restores the sky, shadows and fog", () => {
  const scene = new THREE.Scene(), sky = new THREE.Texture();
  scene.background = sky;
  scene.fog = new THREE.FogExp2();
  const hemi = new THREE.HemisphereLight(), key = new THREE.DirectionalLight();
  const bounce = new THREE.DirectionalLight();
  const update = raceLighting(scene, hemi, key, bounce);
  const frame = (light, wet, oval = raceOval) => ({
    direction: update(light, wet, oval).toArray(), fog: scene.fog.color.getHex(),
    lights: [key, hemi, bounce].map(x => [x.color.getHex(), x.intensity]),
    reflection: scene.environmentIntensity,
  });
  const day = frame("day", false);
  const skyPass = scene.children[0].material.uniforms;
  assert.equal(skyPass.sky.value, sky);
  assert.equal(skyPass.day.value, true);
  assert.equal(skyPass.horizon.value.getHex(), day.fog);
  assert.notEqual(frame("day", false, bayOval).fog, day.fog);
  const dusk = frame("dusk", false);
  assert.ok(dusk.direction[1] < day.direction[1]);
  assert.equal(skyPass.day.value, false);
  const night = frame("night", true);
  assert.equal(scene.background, null);
  assert.ok(night.reflection < day.reflection);
  assert.notDeepEqual(frame("night", false), night);
  assert.deepEqual(frame("day", false), day);
  assert.equal(skyPass.sky.value, sky);
  assert.equal(skyPass.day.value, true);
  assert.equal(skyPass.horizon.value.getHex(), day.fog);
  assert.equal(scene.children[0].visible, true);
  assert.deepEqual(frame("night", true), night);
  assert.equal(scene.children.length, 1);
});

test("rain rewinds with the clock, stays in the scene and clears in high and judging shots", () => {
  for (const software of [true, false]) {
    const scene = new THREE.Scene(), update = raceRain(scene, software);
    const drops = scene.children[0], aim = new THREE.Vector3(18, 1, 860);
    const { clock, centre, streak } = drops.material.uniforms;
    const sample = (time, height = 2) => {
      update(time, aim, height, 0.7, 17);
      return [drops.visible, clock.value, centre.value.toArray(), streak.value.toArray()];
    };
    const first = sample(51.375);
    assert.equal(first[0], true);
    assert.deepEqual(first[2], aim.toArray());
    assert.equal(drops.material.depthWrite, false);
    assert.equal(drops.material.depthTest, true);
    assert.notDeepEqual(sample(51.5), first);
    assert.equal(sample(null)[0], false);
    assert.equal(sample(1, 60)[0], false);
    assert.deepEqual(sample(51.375), first);
    assert.deepEqual(sample(1750000051.375), first);
  }
});

test("each tree line follows its bend clear of the rail and mirrors only the foliage texture", () => {
  for (const oval of [raceOval, bayOval]) {
    const centre = (oval.bendEntry + oval.near) / 2;
    for (const offset of [-19, 23]) {
      const { position, uv } = treeLine(centre, offset, 10, false, oval).attributes;
      const mirrored = treeLine(centre, offset, 10, true, oval).attributes;
      assert.deepEqual(position.array, mirrored.position.array);
      for (let i = 0; i < position.count; i++) {
        const radius = Math.hypot(position.getX(i) - oval.radius, position.getZ(i) - oval.near);
        assert.ok(Math.sign(offset) * (radius - oval.radius) > RAIL_OFFSET + 4);
        assert.ok(Math.abs(uv.getX(i) + mirrored.uv.getX(i) - 1) < 1e-6);
        assert.ok(uv.getY(i) > .038 && uv.getY(i) < .44);
      }
    }
  }
});

test("both exercise paths stay clear of trees and light poles through the bend", async t => {
  const { addCourseDetail, floodlights, exercisePath } = await import("../src/course-detail.js");
  t.mock.method(THREE.TextureLoader.prototype, "loadAsync", async () => new THREE.Texture());
  const conditions = { value: new THREE.Vector3() }, p = new THREE.Vector3(), matrix = new THREE.Matrix4();
  for (const oval of [raceOval, bayOval]) {
    const offset = () => Math.hypot(p.x - oval.radius, Math.min(0, p.z - oval.near)) - oval.radius;
    const group = new THREE.Group();
    await addCourseDetail(group, oval, null, { value: 0 }, conditions);
    group.updateMatrixWorld();
    for (const mesh of group.children) {
      const { position, uv } = mesh.geometry.attributes;
      if (uv.getY(0) > .5) continue; // spectator stands
      for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        assert.ok(offset() > 22.7 || offset() < -17, "foliage stays behind the fence and off the running strip");
        if (i < position.count / 2) {
          const base = i + position.count / 2;
          assert.equal(position.getX(i), position.getX(base), "no folded foot visible from behind");
          assert.equal(position.getZ(i), position.getZ(base));
        }
      }
    }
    const lights = floodlights(oval, conditions).children[0];
    for (let i = 0; i < lights.count; i++) {
      lights.getMatrixAt(i, matrix);
      p.setFromMatrixPosition(matrix);
      assert.ok(offset() < -16 || offset() > 21.25 && offset() < 22.7, "outside pole on the verge");
    }
    const path = exercisePath(oval, -300, 1500);
    const { position, uv } = path.geometry.attributes;
    assert.equal(path.geometry.index.count, (position.count / 2 - 1) * 6);
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      assert.ok(Math.abs(offset() - (i % 2 ? 21.25 : 12.35)) < .001);
      assert.ok(p.y > -.022 && p.y < .011, "ground below the fixed rail shadow");
      assert.equal(uv.getX(i), i % 2);
      if (i >= 2) assert.ok(uv.getY(i) > uv.getY(i - 2));
    }
  }
});
