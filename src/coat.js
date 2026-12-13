import * as THREE from "three";

let fibre;
// The UVs are fixed to the standing mesh. Grooming direction changes over the
// neck and croup, and bends down the legs without sliding over a moving joint.
export function coatSurface(material, geometry) {
  if (!fibre) {
    const size = 512, texels = new Uint8Array(size * size * 4);
    let seed = 6793;
    for (let y = 0; y < size; y++) {
      let strand = 0;
      for (let x = 0; x < size; x++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        strand = 0.74 * strand + ((seed >>> 24) - 128) * 0.25;
        const grain = Math.min(255, Math.max(0, 211 + strand));
        texels.set([grain, grain, grain, 255], (y * size + x) * 4);
      }
    }
    fibre = new THREE.DataTexture(texels, size, size);
    fibre.wrapS = fibre.wrapT = THREE.RepeatWrapping;
    fibre.magFilter = THREE.LinearFilter;
    fibre.minFilter = THREE.LinearMipmapLinearFilter;
    fibre.generateMipmaps = true;
    fibre.anisotropy = 4;
    fibre.needsUpdate = true;
  }
  material.map = material.bumpMap = material.roughnessMap = fibre;
  material.bumpScale = 0.005;
  material.roughness = 0.87;
  const uv = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2);
  geometry.setAttribute("uv", uv);
  return uv;
}

const smooth = THREE.MathUtils.smoothstep;
const ridge = (v, radius) => Math.exp(-((v / radius) ** 2));

// Strands follow the actual tail joints, including in the parade ring. Derive
// the wind from stride count so a replay can go backwards without a physics reset.
export function tailFringe(mount, horse) {
  const bones = ["spine004_5", "spine003_4", "spine002_3", "spine001_2", "spine_1"]
    .map(name => horse.getObjectByName(name));
  const points = bones.map(() => new THREE.Vector3()), inverse = new THREE.Matrix4();
  const tangent = new THREE.Vector3(), center = new THREE.Vector3();
  const strands = 42, steps = 10, indices = [], colors = [];
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(strands * steps * 6), 3)
    .setUsage(THREE.DynamicDrawUsage);
  const tones = ["#241a15", "#34241c", "#100e0d", "#201812", "#191411", "#45332b"];
  const locks = Array.from({ length: strands }, (_, n) => {
    const angle = n * 2.40, color = new THREE.Color(tones[n % tones.length]);
    for (let k = 0; k < steps; k++) {
      const i = (n * steps + k) * 2;
      colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
      if (k) indices.push(i-2, i-1, i, i, i-1, i+1);
    }
    return { x: Math.cos(angle), y: Math.sin(angle), phase: n * 3.71, length: 0.46 + 0.52 * ((n * 13) % 41) / 40 };
  });
  geometry.setIndex(indices);
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("position", positions);
  const fringe = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  fringe.name = "Tail strands";
  fringe.frustumCulled = false;
  mount.add(fringe);
  return (count, wind) => {
    inverse.copy(mount.matrixWorld).invert();
    bones.forEach((bone, i) => points[i].setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inverse));
    for (let k = 0; k < steps; k++) {
      const t = k / (steps - 1), joint = Math.min(3, Math.floor(k / 2));
      const start = points[joint], end = points[joint+1];
      tangent.subVectors(end, start).normalize();
      const width = 0.010 * (1 - t * t);
      for (let i = 0; i < strands; i++) {
        const lock = locks[i];
        const along = k === steps - 1 ? 1 + lock.length * (0.66 + 0.34 * wind) : k / 2 - joint;
        center.lerpVectors(start, end, along);
        const wave = wind * t * t * 0.035 * Math.sin(2 * Math.PI * count - 9 * t + lock.phase);
        const fan = Math.min(1, t * 2.6) * (0.074 + 0.035 * wind * t);
        const x = center.x + lock.x * fan + wave * 0.45;
        const rise = lock.y * fan + wave;
        const y = Math.max(0.05, center.y - tangent.z * rise), z = center.z + tangent.y * rise;
        const offset = (k + i * steps) * 2;
        positions.setXYZ(offset, x - width, y + tangent.z * width, z - tangent.y * width);
        positions.setXYZ(offset + 1, x + width, y - tangent.z * width, z + tangent.y * width);
      }
    }
    positions.needsUpdate = true;
  };
}

export function coatTone(uv, index, fore, height, side) {
  const neck = smooth(fore, 0.2, 0.9) * smooth(height, 1.2, 1.68);
  const leg = 1 - smooth(height, 0.52, 1.05);
  uv.setXY(index, fore * 0.86 + side * 0.4 + leg * height,
    1.48 * (height - 0.63 * fore * neck + 0.29 * side + 0.13 * Math.cos(5 * fore) - leg * fore));
  const blade = fore - 0.45 + (height - 1.25) * 0.45;
  const shoulder = (0.26 * ridge(blade, 0.115) - 0.25 * ridge(blade + 0.16, 0.055)) * ridge(height - 1.26, 0.31);
  const quarter = (0.25 * ridge(fore + 0.69, 0.15) - 0.22 * ridge(fore + 0.48, 0.065)) * ridge(height - 1.24, 0.29);
  const throat = height - 1.03 - 0.76 * fore;
  const crest = (0.19 * ridge(throat - 0.18, 0.09) - 0.22 * ridge(throat, 0.07)) * neck;
  const flank = 0.16 * ridge(height - 1.32, 0.11) - 0.26 * ridge(height - 0.97, 0.13);
  const shade = 0.66 + 0.48 * smooth(height, 0.78, 1.59);
  return shade + shoulder + quarter + crest + flank;
}
