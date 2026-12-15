import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { raceLighting, raceRain } from "../src/atmosphere.js";
import { lightForRace } from "../src/race-light.js";
import { bayOval, raceOval } from "../src/course.js";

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
  assert.equal(scene.background, sky);
  assert.notEqual(frame("day", false, bayOval).fog, day.fog);
  const dusk = frame("dusk", false);
  assert.ok(dusk.direction[1] < day.direction[1]);
  const night = frame("night", true);
  assert.equal(scene.background, null);
  assert.ok(night.reflection < day.reflection);
  assert.notDeepEqual(frame("night", false), night);
  assert.deepEqual(frame("day", false), day);
  assert.equal(scene.background, sky);
  assert.equal(scene.children[0].visible, false);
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
