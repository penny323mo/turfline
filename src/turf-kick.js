import * as THREE from "three";
import { rightLead } from "./gallop-lead.js";
import { gallopSupport, raceStride, stanceStarts, strideLength } from "./stride.js";
import { racingDistance } from "./racing-line.js";

// Reconstruct the last two hind toe-offs from distance. No retained particle
// history: pauses, cuts and scrubbing backwards always reproduce the same spray.
export function turfKick(scene, runners) {
  const fragments = 11, capacity = runners * 2 * fragments;
  const bits = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1),
    new THREE.MeshLambertMaterial(), capacity);
  bits.frustumCulled = false;
  bits.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const fragment = new THREE.Object3D();
  const palette = ["#483222", "#726039", "#648135", "#98a94f", "#2d431f"];
  for (let i = 0; i < capacity; i++) bits.setColorAt(i, new THREE.Color(palette[i % palette.length]));
  scene.add(bits);

  return (race, field, positions, wet) => {
    bits.count = 0;
    bits.visible = !!race && race.t > 0;
    if (!bits.visible) return;
    for (let i = 0; i < runners; i++) {
      const speed = race.speeds[i];
      if (speed < 8) continue;
      const horse = race.plan[i], angle = field[i].angle;
      const dist = racingDistance(horse, i, race.ds[i]);
      const { count } = raceStride(i + 1, dist, racingDistance(horse, i, race.stops[i]));
      const c = Math.cos(angle), s = Math.sin(angle);
      for (let foot = 0; foot < 2; foot++) {
        const cycles = count - stanceStarts[foot] - gallopSupport;
        const stride = Math.floor(cycles), elapsed = (cycles - stride) * strideLength(i + 1) / speed;
        const side = (foot === 0) === rightLead(horse.leadChanges, stride) ? 1 : -1;
        let seed = (i + 1) * 3731 + stride * 149 + foot * 2983;
        const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
        const origin = positions[i];
        for (let j = 0; j < fragments; j++) {
          const up = (0.65 + rand() * 1.65) * (wet ? 1.22 : 1);
          const y = elapsed * (up - 4.905 * elapsed);
          const size = 0.012 + 0.019 * rand(), across = side * 0.20 + elapsed * (2 * rand() - 1);
          const along = -1.16 - (speed + 0.9 + 4.1 * rand()) * elapsed;
          if (y <= 0) continue;
          fragment.position.set(origin.x + across * c + along * s, y, origin.z + along * c - across * s);
          fragment.scale.set(size * 0.58, size * 0.38, size * 1.5);
          fragment.rotation.set(j + elapsed * 17, angle + j, elapsed * 25);
          fragment.updateMatrix();
          bits.setMatrixAt(bits.count++, fragment.matrix);
        }
      }
    }
    bits.instanceMatrix.needsUpdate = true;
  };
}
