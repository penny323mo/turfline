import * as THREE from "three";
import { faceDetail } from "./horse-face.js";

let pigment, surface;
function coatMap(bytes, size) {
  const map = new THREE.DataTexture(bytes, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

// Short overlapping guard hairs on a softer undercoat. The same two tiles
// serve the entire field. Only the vertex colours vary with the runner.
function groom() {
  const size = 512, colour = new Uint8ClampedArray(size*size*4);
  const detail = new Uint8ClampedArray(colour.length);
  let seed = 6793;
  const random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296) - 0.5;
  const hair = new Float32Array(size*size);
  for (let i = 0; i < hair.length; i++) {
    const length = 3 + Math.floor((random()+0.5)*9);
    const value = random();
    const row = i & ~(size-1);
    for (let k = 0; k < length; k++)
      hair[row + ((i+k) % size)] += value * (1-k/length);
  }
  const clouds = Float32Array.from({length: 32*32}, random);
  const sample = (x,y) => clouds[(y%32)*32+x%32];
  const lerp = THREE.MathUtils.lerp;
  for (let i = 0; i < hair.length; i++) {
    const u = i%size/16, v = Math.floor(i/size)/16, x = Math.floor(u), y = Math.floor(v);
    const mottling = lerp(lerp(sample(x,y), sample(x+1,y), u-x),
      lerp(sample(x,y+1), sample(x+1,y+1), u-x), v-y);
    const strand = hair[i], tone = 210 + 64*strand + 81*mottling;
    colour.set([tone, tone + 20*mottling, tone + 33*mottling, 255], 4*i);
    // Three reads height from red and roughness from green. High strands
    // catch the light while the darker roots scatter it more broadly.
    detail.set([128 + 59*strand, 210 - 66*strand + 52*mottling, 0, 255], 4*i);
  }
  pigment = coatMap(new Uint8Array(colour.buffer), size);
  surface = coatMap(new Uint8Array(detail.buffer), size);
}

export function coatSurface(material, geometry, scale, ground, breath, damp) {
  if (!pigment) groom();
  material.map = pigment;
  material.bumpMap = material.roughnessMap = surface;
  material.bumpScale = 0.0019;
  material.roughness = 0.81;
  // A broad sky reflection on the short nap. Use the skinned, perturbed
  // normal so the highlight rolls over the muscle as the joint flexes.
  material.onBeforeCompile = shader => {
    const sky = "varying float coatExposure; varying vec3 anatomy;\n";
    shader.uniforms.breath = breath;
    shader.uniforms.coatDamp = damp;
    shader.vertexShader = sky + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      anatomy = vec3(-position.x, position.y + ${ground}, position.z) * ${scale};
      // The inner thigh and underside stay occluded when a leg folds up.
      float outer = smoothstep(-0.03, 0.43, normal.z * sign(position.z));
      coatExposure = max(smoothstep(0.70, 1.36, position.y),
        outer * smoothstep(-0.84, -0.12, normal.y));
    `);
    shader.fragmentShader = sky + "uniform float breath, coatDamp;\n" + faceDetail + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      diffuseColor.rgb = facialShading(anatomy, diffuseColor.rgb, breath);
      // The number cloth and saddle shelter the back.
      // Wet hair clumps and darkens first over the back and shoulders.
      float covered = (1.-smoothstep(.27,.46,abs(anatomy.x+.20))) * smoothstep(1.18,1.32,anatomy.y);
      float rain = coatDamp * (.25+.75*coatExposure) * (1.-.89*covered);
      diffuseColor.rgb *= 1.-.20*rain;
    `).replace("#include <roughnessmap_fragment>", `
      #include <roughnessmap_fragment>
      roughnessFactor = max(.39,roughnessFactor*(1.-.22*rain));
    `).replace("#include <opaque_fragment>", `
      vec3 skyNormal = inverseTransformDirection(normal, viewMatrix);
      float grazing = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      float nap = smoothstep(-0.15, 0.75, skyNormal.y) * grazing * (2.0 - grazing);
      outgoingLight -= (1.0 - coatExposure) * (0.78 * totalSpecular + 0.28 * reflectedLight.directDiffuse);
      // Short hair reflects in a narrow band across the lay of the coat.
      // Derive its direction from the deformed surface, following the UV rows.
      vec3 hair = dFdx(vViewPosition) * dFdy(vMapUv.y) - dFdy(vViewPosition) * dFdx(vMapUv.y);
      hair *= inversesqrt(max(1.e-18, dot(hair,hair)));
      vec3 eye = normalize(vViewPosition);
      float along = dot(hair, eye);
      float sheen = nap * (.22 + .78 * (1. - along * along)) * coatExposure;
      float napLight = .61 + .51*smoothstep(.50,.98,roughnessFactor);
      outgoingLight += (vec3(.056,.060,.071) + .44 * diffuseColor.rgb) * sheen * (napLight+.34*rain);
      #include <opaque_fragment>
    `);
  };
  const uv = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2);
  geometry.setAttribute("uv", uv);
  return uv;
}

const smooth = THREE.MathUtils.smoothstep;
const ridge = (v, radius) => Math.exp(-((v / radius) ** 2));

// Attach short locks to the skinned ridge between the withers and the ears.
// Both fringes use one draw and derive wind from stride, even in reverse.
const crestVertices = [2060, 7911, 1744, 7398, 1780, 7439, 1826, 7473, 1844];
export function coatFringe(mount, horse, body, software) {
  const bones = ["spine004_5", "spine003_4", "spine002_3", "spine001_2", "spine_1"]
    .map(name => horse.getObjectByName(name));
  const points = bones.map(() => new THREE.Vector3()), inverse = new THREE.Matrix4();
  const tangent = new THREE.Vector3(), center = new THREE.Vector3();
  const crest = crestVertices.map(() => new THREE.Vector3());
  const tail = software ? 36 : 54, mane = software ? 64 : 134;
  const strands = tail + mane, steps = 10, indices = [], colors = [];
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(strands * steps * 6), 3)
    .setUsage(THREE.DynamicDrawUsage);
  const tones = ["#241a15", "#34241c", "#100e0d", "#201812", "#191411", "#45332b"];
  const locks = Array.from({ length: strands }, (_, n) => {
    const angle = n * 2.40, color = new THREE.Color(tones[n % tones.length]);
    for (let k = 0; k < steps; k++) {
      const i = (n * steps + k) * 2;
      const rim = n < tail ? 1 : .58 + .91*Math.sin(Math.PI*k/(steps-1));
      colors.push(color.r*rim, color.g*rim, color.b*rim, color.r, color.g, color.b);
      if (k) indices.push(i-2, i-1, i, i, i-1, i+1);
    }
    return { x: Math.cos(angle), y: Math.sin(angle), phase: n * 3.71, length: 0.46 + 0.52 * ((n * 13) % 41) / 40 };
  });
  geometry.setIndex(indices);
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("position", positions);
  const fringe = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  fringe.name = "Windblown mane and tail";
  fringe.frustumCulled = false;
  mount.add(fringe);
  return (count, wind) => {
    inverse.copy(mount.matrixWorld).invert();
    bones.forEach((bone, i) => points[i].setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inverse));
    for (let k = 0; k < steps; k++) {
      const t = k / (steps - 1), joint = Math.min(3, Math.floor(k / 2));
      const start = points[joint], end = points[joint+1];
      tangent.subVectors(end, start).normalize();
      const width = (software ? .014 : .010) * (1 - t * t);
      for (let i = 0; i < tail; i++) {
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
    inverse.multiply(body.matrixWorld);
    crestVertices.forEach((v,i) => body.getVertexPosition(v, crest[i]).applyMatrix4(inverse));
    // Comb the inner locks along the crest. Only the exposed tips stream
    // out in the wind. The local tangent follows the neck on every stride.
    for (let i = 0; i < mane; i++) {
      const along = (crest.length - 1) * i / mane, j = Math.floor(along);
      center.lerpVectors(crest[j], crest[j+1], along-j);
      tangent.subVectors(crest[j+1],crest[j]).normalize();
      const lock = locks[tail+i], length = lock.length * (.103 + wind*.056);
      const flutter = wind * Math.sin(count * 2*Math.PI - along*.93 + lock.y*.57);
      const lift = .74 + .16*lock.y + wind*.09;
      for (let k = 0; k < steps; k++) {
        const t = k / (steps-1);
        const width = (software ? .010 : .0059) * (1-t*t);
        const trail = length*t*(.47 + wind*.66 + lock.x*.17);
        const bow = length*t*(lift + t*(.30*wind - 1.07 + .14*flutter));
        const x = center.x + lock.x*(.023 + t*(.061-.027*wind)) + t*t*.014*flutter;
        const y = center.y - .009 - tangent.y*trail + tangent.z*bow;
        const z = center.z - tangent.z*trail - tangent.y*bow;
        const offset = ((tail+i)*steps+k)*2;
        positions.setXYZ(offset, x-width, y-width, z-width*0.4);
        positions.setXYZ(offset+1, x+width, y+width, z+width*0.4);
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
  const blade = fore - 0.49 + (height - 1.19) * 0.46;
  const shoulder = (0.38 * ridge(blade, 0.113) - 0.35 * ridge(blade + 0.15, 0.066)) * ridge(height - 1.26, 0.31);
  const thigh = fore + 0.63 + 0.40*(height-1.19);
  const quarter = (0.35 * ridge(thigh, 0.14) - 0.28 * ridge(thigh - 0.18, 0.077)) * ridge(height - 1.24, 0.29);
  const throat = height - 1.03 - 0.76 * fore;
  const crest = (0.19 * ridge(throat - 0.18, 0.09) - 0.22 * ridge(throat, 0.07)) * neck;
  const flank = 0.16 * ridge(height - 1.32, 0.11) - 0.26 * ridge(height - 0.97, 0.13);
  const jaw = ridge(fore - 0.98, 0.098) * ridge(height - 1.86, 0.096);
  const tendon = ridge(Math.abs(side) - 0.265, 0.028) * ridge(height - 0.56, 0.25);
  // These local shadows sit on the moving coat and follow the joints.
  const outside = smooth(Math.abs(side),.08,.23);
  const drape = smooth(fore,-.62,-.48)*(1-smooth(fore,.087,.21))*ridge(height-1.29,.067);
  const iron = ridge(fore+.026,.13)*ridge(height-1.165,.116);
  const cinch = ridge(fore-.078,.082)*(1-smooth(height,1.18,1.34))*smooth(height,.81,.94);
  const contact = .37*drape*outside + .27*iron*outside + .40*cinch;
  const shade = 0.56 + 0.55 * smooth(height, 0.76, 1.58) - contact;
  return Math.max(0.24, shade + shoulder + quarter + crest + flank + 0.32*jaw + 0.19*tendon);
}
