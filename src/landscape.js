import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { runningRailShadow } from './rail-shadow.js';
import { courseVisibility } from './course-visibility.js';
import { addCourseDetail, homeStandLayout, exercisePath, floodlights, railFinish, turfShader } from './course-detail.js';
import { addSpectators } from "./spectators.js";
import { laneX } from './data.js';
import { bayOval, coursePoint, LENGTH, raceOval, RAIL_OFFSET, studioOval } from './course.js';
import { closedWing, gateAngle, gateEdge, stallUnit } from './starting-gate.js';

const CHUNK = 120;
const TAU = Math.PI * 2;
const BOX = new THREE.BoxGeometry();
const CONE = new THREE.ConeGeometry(1, 1, 7);
const BUSH = new THREE.IcosahedronGeometry(1, 0);
const CAP = new THREE.SphereGeometry(1, 12, 8);
const surface = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Static buildings, railings and foliage share one draw call per course section.
function batch() {
  const vertices = [], colors = [];
  const point = new THREE.Vector3();
  const transform = new THREE.Object3D();
  function tri(a, b, c, tone) {
    const color = new THREE.Color(tone);
    vertices.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
  }
  function shape(geometry, x, y, z, sx, sy, sz, tone, rx = 0, ry = 0, rz = 0) {
    const color = new THREE.Color(tone);
    transform.position.set(x, y, z);
    transform.scale.set(sx, sy, sz);
    transform.rotation.set(rx, ry, rz);
    transform.updateMatrix();
    const position = geometry.attributes.position, indices = geometry.index;
    const size = indices?.count ?? position.count;
    for (let i = 0; i < size; i++) {
      point.fromBufferAttribute(position, indices ? indices.getX(i) : i).applyMatrix4(transform.matrix);
      vertices.push(point.x, point.y, point.z);
      colors.push(color.r, color.g, color.b);
    }
  }
  const box = (x, y, z, w, h, l, color, rx, ry, rz) =>
    shape(BOX, x, y, z, w, h, l, color, rx, ry, rz);
  function mesh(material = surface) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return new THREE.Mesh(geometry, material);
  }
  return { tri, shape, box, mesh };
}

let grassTexture, grassReady;
function groundTexture() {
  if (grassTexture) return grassTexture;
  grassReady = new Promise((resolve, reject) => {
    grassTexture = new THREE.TextureLoader().load(new URL('environment/turf.jpg', document.baseURI).href, resolve, undefined, reject);
  });
  grassTexture.wrapS = grassTexture.wrapT = THREE.RepeatWrapping;
  grassTexture.repeat.set(1.8, 1.8);
  grassTexture.anisotropy = 8;
  grassTexture.colorSpace = THREE.SRGBColorSpace;
  return grassTexture;
}

function turf() {
  const g = new THREE.PlaneGeometry(1600, 3000, 1, 500).rotateX(-Math.PI / 2).toNonIndexed();
  const positions = g.attributes.position;
  const tints = [], uv = [];
  for (let i = 0; i < positions.count; i++) {
    const strip = Math.floor(i / 6);
    const tint = strip % 2 ? 0.99 : 0.946;
    tints.push(tint, tint, tint);
    uv.push(positions.getX(i) / 3, positions.getZ(i) / 3);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: groundTexture(), vertexColors: true }));
  mesh.receiveShadow = true;
  mesh.position.set(0, -0.022, 600);
  return mesh;
}

function grandstand(b, z, rand, simpleTier = false) {
  const x = -29, length = 47;
  b.box(x, 0.06, z, 8, 0.12, length + 2, '#c8bb99');
  for (let row = 0; row < 8; row++) {
    const xx = x + 2.8 - row * 0.72, height = (1.62 + row * 0.37) * 0.77;
    if (simpleTier) b.box(xx, height / 2, z, 0.74, height, length, '#8a968d');
    for (let seat = -22; seat < 23; seat += 0.76) {
      if (Math.abs(seat % 12) < 1 || rand() < 0.41) continue;
      const body = ['#e2cdb1', '#5c7467', '#b4be9a', '#b98169', '#76858d'][Math.floor(rand() * 5)];
      const zz = z + seat + rand() * 0.25;
      b.box(xx + 0.02, height + 0.27, zz, 0.26, 0.40, 0.28, body);
      b.shape(BUSH, xx + 0.03, height + 0.56, zz, 0.14, 0.16, 0.14, '#b99876');
    }
  }
  for (const end of [-22, 0, 22]) {
    b.box(x - 2.2, 6.82, z + end, 0.06, 2.2, 0.06, '#ebe3c6');
    b.tri([x - 2.2, 7.91, z + end], [x - 2.08, 7.65, z + end + 1.08], [x - 2.2, 7.38, z + end], '#d8a156');
    b.tri([x - 2.2, 7.38, z + end], [x - 2.08, 7.65, z + end + 1.08], [x - 2.2, 7.91, z + end], '#d8a156');
  }
}

function cypress(b, x, z, h, tilt, rand) {
  b.box(x, h * 0.17, z, h * 0.047, h * 0.34, h * 0.045, '#827352');
  const green = ['#74865b', '#829264', '#677f56', '#93a06d'][Math.floor(rand() * 4)];
  b.shape(BUSH, x, h * 0.56, z, h * 0.20, h * 0.43, h * 0.19, green, 0, tilt, 0.025);
  b.shape(CONE, x + h * 0.026, h * 0.80, z, h * 0.146, h * 0.47, h * 0.14, green, 0, tilt + 0.4);
}

function courseChunk(index, onRaceCourse, oval) {
  const rand = random(971 + index * 71), b = batch();
  const group = new THREE.Group();
  // Parallel exercise track, grassy verge and pale path sit outside the white rail.
  const section = onRaceCourse ? 6 : CHUNK;
  for (let z = (section - CHUNK) / 2; z < CHUNK / 2; z += section) {
    if (!onRaceCourse) b.box(-16.8, -0.03, z, 8.9, 0.075, section, '#c8b996');
    b.box(-22.0, 0.004, z, 0.9, 0.045, section, '#aeaa85');
    b.box(-22.7, 0.94, z, 0.09, 0.085, section, '#e8e6cc');
  }
  for (let z = -60; z < 60; z += 3) b.box(-22.7, 0.46, z, 0.1, 0.93, 0.1, '#d5dbc3');
  // One spectator stand and a tree avenue can be seen from the original paddock.

  const stand = onRaceCourse && homeStandLayout(oval);
  const oakLocations = [];
  for (let i = 0; i < 56; i++) {
    const z = (rand() - 0.5) * CHUNK;
    let x = -(28 + rand() * 26);
    if (i % 4 === 0) x = 22 + rand() * 34;
    if (index === 0 && x < 0 && x > -35 && Math.abs(z - 10) < 23) continue;
    // Keep the avenue behind the whole building, including both end walls.
    const station = index * CHUNK + z;
    if (stand && x < 0 && station >= stand.start - 6 && station <= stand.end + 6) x -= 23;
    if (!onRaceCourse && index === 2 && x < 0 && x > -35 && Math.abs(z + 37) < 23) continue;
    const h = 2.5 + rand() ** 1.3 * (onRaceCourse ? 3.5 : 6);
    if (i % 3 === 0) cypress(b, x, z, h, rand() * TAU, rand);
    else oakLocations.push({ x, z, h, rotation: rand() * TAU, width: 0.85 + rand() * 0.65, shade: rand() });
  }
  if (!onRaceCourse) for (let i = 0; i < 52; i++) {
    const z = (rand() - 0.5) * CHUNK, x = -23.5 - rand() * 1.5;
    b.shape(BUSH, x, 0.25, z, 0.55 + rand() * 0.8, 0.38 + rand() * 0.35, 0.7 + rand(), '#8c9a66', 0, rand() * 4);
  }
  for (const side of [-1, 1]) {
    const z = -40 + index * 10;
    for (let k = 0; k < 5; k++) b.box(side * 11.75, k * 0.33 + 0.165, z, 0.12, 0.33, 0.12, k % 2 ? '#c38468' : '#f0ebd0');
    b.shape(CAP, side * 11.75, 1.69, z, 0.105, 0.09, 0.105, '#f0ebd0');
  }
  const architecture = b.mesh();
  if (onRaceCourse) {
    const centre = index * CHUNK, origin = coursePoint(centre, 0, oval);
    group.position.set(-origin.x, 0, origin.z);
    const geometry = architecture.geometry, p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const pt = coursePoint(centre + p.getZ(i), -p.getX(i), oval);
      p.setXYZ(i, origin.x - pt.x, p.getY(i), pt.z - origin.z);
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    for (const oak of oakLocations) {
      const pt = coursePoint(centre + oak.z, -oak.x, oval);
      oak.x = origin.x - pt.x;
      oak.z = pt.z - origin.z;
    }
  }
  architecture.receiveShadow = true;
  group.add(architecture);
  return { group, oakLocations };
}

function grassTufts(tiled) {
  const rand = random(64083), tiles = new Map();
  const greens = ['#586939', '#738648', '#81934c', '#506228', '#5a7337'];
  for (let i = 0; i < 6000; i++) {
    const x = (rand() - 0.5) * 27, z = (rand() - 0.5) * 64;
    const tile = tiled ? Math.floor((x+13.5)/8) + 4*Math.floor((z+32)/8) : 0;
    if (!tiles.has(tile)) tiles.set(tile,batch());
    const b = tiles.get(tile);
    const n = rand() < 0.8 ? 2 : 4;
    const tone = greens[Math.floor(rand() * greens.length)];
    for (let j = 0; j < n; j++) {
      const xx = x + rand() * 0.085, zz = z + rand() * 0.08;
      const height = (0.012 + rand() * 0.025) * (Math.abs(x) > RAIL_OFFSET ? 2 : 1);
      b.tri([xx, -0.015, zz], [xx + 0.012 + rand() * 0.008, -0.015, zz + 0.009],
        [xx + rand() * 0.06 - 0.018, height, zz + rand() * 0.038], tone);
    }
  }
  const group = new THREE.Group();
  // A backlit blade still transmits green light.
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true, emissive: 0x34441a });
  for (const tile of tiles.values()) group.add(tile.mesh(material));
  return group;
}

// Continuous irregular ridgelines surround the race even when the camera changes direction.
function ridges() {
  const group = new THREE.Group();
  const bands = [
    { r: 124, base: 16.8, amp: 12, shades: ['#a5bcb3', '#b0c4b7', '#a8beb7', '#bdcbb9'] },
    { r: 91, base: 10, amp: 8.3, shades: ['#92a78a', '#a5b194', '#a2b091', '#b3b99a'] },
    { r: 66, base: 4.1, amp: 4.4, shades: ['#9ca97b', '#a8af80', '#b1b68a', '#a2ae80'] },
  ];
  bands.forEach(({ r, base, amp, shades }, band) => {
    const rand = random(5003 + band * 909), b = batch(), count = 89;
    const rows = [];
    for (let i = 0; i < count; i++) {
      const a = TAU * i / count, angle = a + (rand() - 0.5) * 0.026;
      const radius = r + (0.035 * r * Math.sin(7 * a + band));
      const h = base + amp * (0.55 * Math.sin(a * 4 + band * 3) + 0.23 * Math.cos(a * 7 + band) + 0.3 * Math.cos(a * 9 - band) + rand() * 0.34);
      rows.push([1, 0.85, 0.65].map((k, j) => [
        Math.cos(angle + j * 0.011) * radius * k,
        j === 0 ? h : j === 1 ? h * (0.34 + rand() * 0.26) : -1.6,
        Math.sin(angle + j * 0.011) * radius * k,
      ]));
    }
    rows.forEach((row, i) => {
      const other = rows[(i + 1) % rows.length];
      for (let j = 0; j < 2; j++) {
        b.tri(row[j], other[j], row[j + 1], shades[Math.floor(rand() * shades.length)]);
        b.tri(other[j], other[j + 1], row[j + 1], shades[Math.floor(rand() * shades.length)]);
      }
    });
    group.add(b.mesh(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true, flatShading: true })));
  });
  return group;
}

async function addOaks(chunks) {
  const model = await loadVenueFile('oak');
  if (!model) {
    const rand = random(214);
    for (const { group, oakLocations } of chunks) {
      const trees = batch();
      for (const { x, z, h, rotation } of oakLocations) cypress(trees, x, z, h, rotation, rand);
      group.add(trees.mesh());
    }
    return;
  }
  const { scene } = model;
  scene.updateMatrixWorld();
  const shape = new THREE.Object3D(), color = new THREE.Color();
  scene.traverse(source => {
    if (!source.isMesh) return;
    const bark = source.material.name.toLowerCase().includes('bark');
    const mat = new THREE.MeshLambertMaterial({ flatShading: true });
    for (const { group, oakLocations } of chunks) {
      const trees = new THREE.InstancedMesh(source.geometry, mat, oakLocations.length);
      oakLocations.forEach(({ x, z, h, width, rotation, shade }, index) => {
        shape.position.set(x, 0, z);
        shape.rotation.y = rotation;
        const scale = h / 1.23;
        shape.scale.set(scale * width, scale, scale * width);
        shape.updateMatrix();
        trees.setMatrixAt(index, new THREE.Matrix4().multiplyMatrices(shape.matrix, source.matrixWorld));
        const palette = bark ? ['#786449', '#6f5b43', '#977553'] : ['#446d4f', '#527c48', '#769452'];
        trees.setColorAt(index, color.set(palette[Math.min(2, Math.floor(3 * shade))]));
      });
      trees.computeBoundingSphere();
      group.add(trees);
    }
  });
}

function paddockTrees(group) {
  const oakLocations = [], rand = random(4316);
  for (let i = 0; i < 58; i++) {
    const a = (i + 0.42 * rand()) * TAU / 58;
    const r = i % 2 ? 24 + 3 * rand() : 31 + 7 * rand();
    if (Math.abs(Math.sin(a)) < 0.38 && Math.cos(a) < 0) continue;
    oakLocations.push({ x: r*Math.sin(a), z: r*Math.cos(a), h: 3.4 + 3.2*rand(),
      width: 0.9 + 0.4*rand(), rotation: TAU*rand(), shade: rand() });
  }
  // Secondary foliage softens the outline of the close trees in the ring.
  const lobes = 7;
  const canopy = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshLambertMaterial(), oakLocations.length * lobes);
  const branch = new THREE.Object3D(), tint = new THREE.Color();
  let index = 0;
  for (const { x, z, h, rotation, shade } of oakLocations) {
    for (let j = 0; j < lobes; j++) {
      const a = rotation + TAU * j / lobes, r = h * (0.1 + 0.11*rand());
      const size = h * (0.14 + 0.10*rand()), y = (0.52 + 0.32*rand());
      branch.position.set(x + r*Math.sin(a), h*y, z + r*Math.cos(a));
      branch.rotation.y = a;
      branch.scale.set(size, size*1.06, size*0.9);
      branch.updateMatrix();
      canopy.setMatrixAt(index, branch.matrix);
      canopy.setColorAt(index++, tint.setHSL(0.32 - 0.08*shade, 0.28 + 0.12*rand(), 0.22 + 0.12*y + 0.09*shade));
    }
  }
  group.add(canopy);
  return { group, oakLocations };
}

const FILES = ['starters-rostrum', 'winning-post', 'finish-mirror', 'grandstand-tier', 'grandstand-canopy', 'course-tractor'];
const venuePalette = {
  charcoal: '#585f55', gravel: '#c6c2ae', steel: '#84948d', white: '#f0ecda',
  green: '#658773', red: '#bc6450', yellow: '#dfb257', timber: '#9d8162', glass: '#9eb5b4',
};

const venueFiles = new Map();
const optionalScenery = new Set(['oak', 'starters-rostrum', 'grandstand-tier', 'grandstand-canopy', 'course-tractor']);
function loadVenueFile(name) {
  if (!venueFiles.has(name)) {
    const url = './models/scenery-' + name + '.glb';
    const load = suffix => new GLTFLoader().loadAsync(url + suffix);
    const asset = load('').catch(() => load('?retry=1')).catch(error => {
      if (!optionalScenery.has(name)) throw error;
      console.warn('Using simplified scenery:', name);
      return null;
    });
    venueFiles.set(name, asset);
  }
  return venueFiles.get(name);
}

function ovalPoint(distance, radius, oval) {
  const straight = oval.far - oval.near, halfTurn = Math.PI * radius;
  if (distance <= straight) return [oval.radius - radius, oval.near + distance];
  distance -= straight;
  if (distance < halfTurn) {
    const a = distance / radius;
    return [oval.radius - radius * Math.cos(a), oval.far + radius * Math.sin(a)];
  }
  distance -= halfTurn;
  if (distance <= straight) return [oval.radius + radius, oval.far - distance];
  const a = (distance - straight) / radius;
  return [oval.radius + radius * Math.cos(a), oval.near - radius * Math.sin(a)];
}

// The two beams run from -4 m to +4 m. The posts extend another 6 cm
// at each end, so the model's bounding box is too wide for the repeat pitch.
const RAIL_SPAN = 8;
function courseEdges(offset, oval) {
  const radius = oval.radius + offset, straight = oval.far - oval.near, arc = Math.PI * radius;
  const points = [];
  let travelled = 0;
  for (const segment of [straight, arc, straight, arc]) {
    const count = Math.ceil(segment / RAIL_SPAN);
    for (let i = 0; i < count; i++) points.push(ovalPoint(travelled + segment * i / count, radius, oval));
    travelled += segment;
  }
  return points;
}

function ovalTurf(oval) {
  const b = batch(), length = (oval.far - oval.near) * 2 + TAU * oval.radius;
  const points = [], count = Math.ceil(length / 6);
  const mowing = oval === bayOval ? ['#92b9c5', '#80adb9'] : ['#a1bcb4', '#94b0aa'];
  for (let i = 0; i < count; i++) {
    const d = i / count * length, a = ovalPoint(d, oval.radius, oval), n = ovalPoint(d + 0.05, oval.radius, oval);
    const dx = n[0] - a[0], dz = n[1] - a[1], factor = RAIL_OFFSET / Math.hypot(dx, dz);
    points.push([[a[0] - dz * factor, -0.01, a[1] + dx * factor], [a[0] + dz * factor, -0.01, a[1] - dx * factor]]);
  }
  points.forEach(([left, right], i) => {
    const [nextLeft, nextRight] = points[(i + 1) % count];
    const tint = mowing[i % 2];
    b.tri(left, nextLeft, right, tint);
    b.tri(right, nextLeft, nextRight, tint);
  });
  const mesh = b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, map: groundTexture() }));
  const position = mesh.geometry.attributes.position, uv = [];
  for (let i = 0; i < position.count; i++) uv.push(position.getX(i) / 3, position.getZ(i) / 3);
  mesh.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  mesh.receiveShadow = true;
  return mesh;
}

function venueTriangles(scene, visit) {
  const a = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
  scene.updateMatrixWorld();
  scene.traverse(obj => {
    if (!obj.isMesh) return;
    const g = obj.geometry, pos = g.attributes.position, idx = g.index;
    const count = idx ? idx.count : pos.count;
    const tone = venuePalette[obj.material.name] ?? '#a7ac95';
    function point(vector, index) {
      return vector.fromBufferAttribute(pos, idx ? idx.getX(index) : index).applyMatrix4(obj.matrixWorld).toArray();
    }
    for (let i = 0; i < count; i += 3) visit(obj.name, point(a, i), point(c, i + 1), point(d, i + 2), tone);
  });
}

async function loadVenueGeometry(name) {
  const model = await loadVenueFile(name);
  if (!model) return null;
  const b = batch();
  venueTriangles(model.scene, (_, a, c, d, tone) => b.tri(a, c, d, tone));
  return b.mesh().geometry;
}

// Split the source grille along its centre and keep the original steel and
// yellow faces on two independently hinged leaves.
function clipGateFace(points, centre, side, target, tone) {
  const polygon = [];
  let a = points.at(-1);
  for (const b of points) {
    const ax = (a[0] - centre) * side, bx = (b[0] - centre) * side;
    if (ax * bx < 0) {
      const t = ax / (ax - bx);
      polygon.push([centre, a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]);
    }
    if (bx >= 0) polygon.push(b);
    a = b;
  }
  for (let i = 1; i < polygon.length - 1; i++) target.tri(polygon[0], polygon[i], polygon[i + 1], tone);
}

// The imported unit has six live, two-metre stalls. Fit the unused, locked
// sections and the wheeled ends in metres in the gate frame, before mirroring.
// Never stretch a moving door or move a runner to fill the width of the turf.
function startingFrame(count) {
  const frame = batch(), tyre = new THREE.CylinderGeometry(1, 1, 1, 16);
  const steel = '#879991', deep = '#314c46', paint = '#24604f', pad = '#184536';
  const ivory = '#e0debc', gold = '#d8a338', rubber = '#252f2c';
  const edge = gateEdge;
  const beam = (x, y, z, w, h, d, tone, angle = 0) => frame.box(x, y, z, w, h, d, tone, 0, 0, angle);
  // The front gantry ties the numbered unit and both wings together.
  for (const y of [2.51, 2.96]) beam(0, y, 0.12, edge*2, 0.10, 0.15, deep);
  beam(0, 3.02, 0.12, edge*2, 0.035, 0.17, steel);
  beam(0, 2.45, -3.04, edge*2, 0.13, 0.13, steel);
  for (let i = 0; i < count; i++) {
    const x = -laneX(i);
    for (const side of [-1, 1])
      beam(x+side*0.76, 2.74, 0.12, 0.6, 0.065, 0.08, steel, side*0.76);
    beam(x, 2.74, 0.2, 1.24, 0.62, 0.09, deep);
    beam(x, 2.46, 0.26, 1.2, 0.036, 0.05, gold);
  }
  for (const side of [-1, 1]) {
    const { inner: offset, span, bays, width } = closedWing(-side, count);
    const inner = -offset;
    const mid = inner + side*span/2;
    for (const z of [0.08, stallUnit.rear]) {
      beam(mid, 0.17, z, span, 0.18, 0.2, deep);
      beam(mid, 2.43, z, span, 0.13, 0.13, steel);
    }
    for (let i = 0; i < bays; i++) {
      const x = inner + side*(i+0.5)*width, post = inner + side*((i+1)*width-0.09);
      for (const z of [0.09, -3.24]) beam(post, 1.34, z, 0.18, 2.44, 0.18, steel);
      for (const y of [0.28, 1.71, 2.44]) beam(post, y, -1.57, 0.17, 0.11, 3.38, steel);
      beam(post, 1.0, -1.56, 0.125, 1.4, 3.27, paint);
      beam(x, 0.97, 0.11, width-0.13, 1.46, 0.11, pad);
      beam(x, 1.00, 0.18, width-0.23, 1.20, 0.05, paint);
      beam(x, 1.69, 0.20, width-0.08, 0.10, 0.1, steel);
      beam(x, 1.5, 0.21, width-0.23, 0.06, 0.024, ivory);
      for (let j = -2; j <= 2; j++) beam(x+j*0.29, 2.07, 0.1, 0.045, 0.69, 0.06, steel);
      for (const sign of [-1,1])
        beam(x+sign*width/4, 2.74, 0.12, width*0.54, 0.065, 0.08, steel, -sign*0.40);
    }
    // Axles, tyres and visible transport locks stay inside the rail clearance.
    const end = side*(edge-0.28);
    for (const z of [-0.39, -2.76]) {
      beam(end, 0.67, z, 0.49, 0.18, 0.87, deep);
      for (const [radius, length, tone] of [[0.34,0.4,rubber], [0.19,0.42,steel], [0.09,0.46,deep]])
        frame.shape(tyre, end, 0.34, z, radius, length, radius, tone, 0, 0, Math.PI/2);
    }
    beam(end, 1.07, 0.21, 0.54, 1.86, 0.23, deep);
    for (const h of [0.47, 0.80, 1.13, 1.46]) beam(end, h, 0.34, 0.46, 0.105, 0.038, gold, side*0.45);
  }
  tyre.dispose();
  const mesh = frame.mesh();
  mesh.name = 'starting-stall-frame';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function attachStartingStalls(group, scene) {
  const fixed = batch(), stalls = new THREE.Group();
  const { pitch: width, hingeZ } = stallUnit;
  const bays = Array.from({ length: 6 }, (_, index) => ({
    x: -2.32 + index * width, halves: [batch(), batch()],
  }));
  venueTriangles(scene, (name, a, b, c, tone) => {
    const match = /^stall-(\d)/.exec(name);
    if (!match) {
      // Remove the six opaque covers and their yellow roof plates. Keep the
      // uprights and longitudinal rails intact, even from the drone camera.
      if (Math.min(a[1],b[1],c[1]) > 2.42 &&
          Math.max(Math.abs(a[2]),Math.abs(b[2]),Math.abs(c[2])) < 1.351) return;
      return fixed.tri(a, b, c, tone);
    }
    const bay = bays[Number(match[1]) - 1];
    clipGateFace([a, b, c], bay.x, -1, bay.halves[0], tone);
    clipGateFace([a, b, c], bay.x, 1, bay.halves[1], tone);
  });
  stalls.name = 'starting-stalls';
  const unit = fixed.mesh();
  unit.castShadow = unit.receiveShadow = true;
  stalls.add(unit);
  const hinges = [], signs = [];
  bays.forEach((bay, index) => {
    for (const [half, data] of bay.halves.entries()) {
      const side = half === 0 ? -1 : 1, x = bay.x + side * stallUnit.hinge;
      // Keep the yellow safety edge, with two distinct cushioned pads and
      // a centre seam on the closed doors. Stay inside the steel hinge depth.
      const padX = bay.x + side * 0.194;
      data.box(padX, 1.03, 1.473, 0.344, 0.89, 0.002, '#28624f');
      data.box(padX, 1.52, 1.473, 0.344, 0.09, 0.002, '#f2efd6');
      data.box(padX, 1.61, 1.473, 0.344, 0.09, 0.002, '#28624f');
      data.box(bay.x + side*0.011, 1.12, 1.473, 0.021, 1.2, 0.002, '#253c37');
      const leaf = data.mesh();
      leaf.receiveShadow = true;
      leaf.name = 'gate-' + (6 - index) + (half === 0 ? '-left' : '-right');
      leaf.geometry.translate(-x, 0, -hingeZ);
      leaf.position.set(x, 0, hingeZ);
      stalls.add(leaf);
      hinges.push({ leaf, side });
    }
    const face = document.createElement('canvas');
    face.width = 128; face.height = 96;
    const ctx = face.getContext('2d');
    const map = new THREE.CanvasTexture(face);
    map.colorSpace = THREE.SRGBColorSpace;
    const runner = bays.length - 1 - index;
    signs[runner] = active => {
      ctx.fillStyle = active ? '#d4fa67' : '#103b30'; ctx.fillRect(0, 0, 128, 96);
      ctx.fillStyle = active ? '#102825' : '#fff3cf'; ctx.font = 'bold 80px sans-serif';
      ctx.textAlign = 'center'; ctx.fillText(String(runner+1), 64, 78);
      map.needsUpdate = true;
    };
    signs[runner](false);
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.46),
      new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }));
    badge.name = 'stall-number-' + (runner+1);
    badge.position.set(bay.x, 2.71, hingeZ + 0.025);
    badge.scale.x = -1;
    stalls.add(badge);
  });
  // Align each two-metre lane and lower the loaded floor to turf height.
  stalls.scale.set(stallUnit.scaleX, 1.12, stallUnit.scaleZ);
  stalls.position.set(-laneX(bays.length - 1) - bays[0].x * stalls.scale.x,
    -0.26 * stalls.scale.y, stallUnit.front - hingeZ * stalls.scale.z);
  group.add(stalls, startingFrame(bays.length));
  let last = -1, highlighted;
  return (raceSeconds, focus) => {
    if (highlighted !== focus) {
      signs[highlighted]?.(false);
      signs[focus]?.(true);
      highlighted = focus;
    }
    const angle = gateAngle(raceSeconds);
    if (angle === last) return;
    last = angle;
    for (const { leaf, side } of hinges) leaf.rotation.y = side * angle;
  };
}

let venueGeometry;
async function addVenue(group, gateFrame, oval, edges) {
  venueGeometry ??= Promise.all(FILES.map(loadVenueGeometry));
  const [pieces, rail] = await Promise.all([venueGeometry, loadVenueFile('rail')]);
  const models = Object.fromEntries(FILES.map((name, i) => [name, pieces[i]]));
  function place(name, x, z, angle = 0, sx = 1, sy = sx, sz = sx, frame = group) {
    if (!models[name]) return;
    const m = new THREE.Mesh(models[name], surface);
    m.name = name;
    m.position.set(x, 0, z);
    m.scale.set(sx, sy, sz);
    m.rotation.y = angle;
    m.receiveShadow = true;
    frame.add(m);
    return m;
  }
  place('starters-rostrum', -12.5, -5.4, Math.PI / 2, 1, 1, 1, gateFrame);
  place('winning-post', -10.4, 1200, -Math.PI / 2);
  const mirror = place('finish-mirror', 10.4, 1200, -Math.PI / 2);
  // The back of the camera housing faces an approaching horse. Mark the
  // casing, leaving the lateral mirror and the actual timing stripe clear.
  const panel = document.createElement('canvas');
  panel.width = 192;
  panel.height = 384;
  const ink = panel.getContext('2d');
  ink.fillStyle = '#f8f4da';
  ink.fillRect(0, 0, 192, 384);
  ink.fillStyle = '#162c32';
  for (let y = 0; y < 12; y++) for (let x = y % 2; x < 6; x += 2)
    ink.fillRect(x * 32, y * 32, 32, 32);
  ink.fillStyle = '#bc3925';
  ink.fillRect(0, 96, 192, 192);
  ink.fillStyle = '#fff9dd';
  ink.textAlign = 'center';
  ink.font = '900 78px sans-serif';
  ink.fillText('終', 96, 177);
  ink.fillText('點', 96, 262);
  const badge = new THREE.CanvasTexture(panel);
  badge.colorSpace = THREE.SRGBColorSpace;
  const cover = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 2.12),
    new THREE.MeshBasicMaterial({ map:badge, toneMapped:false }));
  cover.rotation.y = -Math.PI/2;
  cover.scale.x = -1;
  cover.position.set(-.705, 1.29, 0);
  mirror.add(cover);
  const finish = new THREE.Mesh(new THREE.PlaneGeometry(21, 0.14).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: '#f7f4d9' }));
  finish.position.set(0, 0.009, 1200);
  group.add(finish);
  for (const remaining of [800, 400, 200, 100]) {
    const face = document.createElement('canvas');
    face.width = 256;
    face.height = 128;
    const ctx = face.getContext('2d');
    ctx.fillStyle = '#f8f6e6';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = oval === bayOval ? '#174859' : '#184d3f';
    ctx.fillRect(6, 6, 244, 116);
    ctx.fillStyle = '#fff8db';
    ctx.textAlign = 'center';
    ctx.font = 'bold 80px sans-serif';
    ctx.fillText(String(remaining), 128, 94);
    const map = new THREE.CanvasTexture(face);
    map.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1),
      new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide }));
    const marker = oval !== studioOval ? coursePoint(LENGTH - remaining, 12.1, oval) :
      { x: 12.1, z: LENGTH - remaining, heading: 0 };
    sign.rotation.y = Math.PI / 2 - marker.heading;
    sign.scale.x = -1;
    sign.position.set(-marker.x, 2.05, marker.z);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.95, 0.12), finish.material);
    post.position.set(-marker.x, 0.975, marker.z);
    group.add(sign, post);
  }
  place('course-tractor', -18.5, -17.0, -0.28, 1, 1, 1, gateFrame);
  for (const centre of [10, 1193]) {
    const frame = centre === 10 ? gateFrame : group, crowd = batch();
    grandstand(crowd, centre, random(1874), !models['grandstand-tier']);
    frame.add(crowd.mesh());
    for (const section of [-18, -6, 6, 18]) {
      place('grandstand-tier', -29, centre + section, -Math.PI / 2, 1, 0.77, 1, frame);
      place('grandstand-canopy', -29, centre + section, -Math.PI / 2, 0.985, 0.73, 0.98, frame);
    }
  }
  attachRunningRails(group, rail.scene, oval, edges);
}

export function runningRailEdges(oval) {
  return [-RAIL_OFFSET, RAIL_OFFSET].map(offset => courseEdges(offset, oval));
}

export function attachRunningRails(group, scene, oval, edges = runningRailEdges(oval)) {
  const run = batch();
  venueTriangles(scene, (_, a, b, c, tone) => {
    // The next section supplies the shared post and end caps at this joint.
    if (Math.min(a[0], b[0], c[0]) > RAIL_SPAN / 2 - 0.1) return;
    run.tri(a, b, c, tone);
  });
  const geometry = run.mesh().geometry, railPaint = railFinish();
  const tr = new THREE.Object3D();
  for (const edge of edges) {
    // Subdivide the long rail into independently culled lengths.
    for (let first = 0; first < edge.length; first += 16) {
      const take = Math.min(16, edge.length - first);
      const rail = new THREE.InstancedMesh(geometry, railPaint, take);
      // Static shadows cover the whole circuit, outside the moving sun map.
      rail.castShadow = false;
      rail.receiveShadow = true;
      rail.name = 'running-rail';
      for (let k = 0; k < take; k++) {
        const [x, z] = edge[first + k], [nx, nz] = edge[(first + k + 1) % edge.length];
        tr.position.set((x + nx) / 2, -0.01, (z + nz) / 2);
        tr.rotation.y = -Math.atan2(nz - z, nx - x);
        tr.scale.set(Math.hypot(nx - x, nz - z) / RAIL_SPAN, 0.92, 1);
        tr.updateMatrix();
        rail.setMatrixAt(k, tr.matrix);
      }
      rail.computeBoundingSphere();
      group.add(rail);
    }
  }
}

function bayWaterfront() {
  const shore = batch(), rand = random(1169);
  shore.box(489, -0.016, 650, 500, 0.07, 2880, '#4c8092');
  shore.box(236, 0.10, 650, 6.5, 0.35, 2880, '#a3b6b6');
  shore.box(91, 0.011, 1245, 64, 0.09, 240, '#447d8b');
  for (let i = 0; i < 126; i++)
    shore.box(248 + rand() * 400, 0.023, -700 + rand() * 2700, 5 + rand() * 8, 0.005, 0.45, '#719eac');
  for (let i = 0; i < 26; i++)
    shore.box(62 + rand() * 57, 0.062, 1131 + rand() * 227, 2 + rand() * 3, 0.008, 0.35, '#7ca3aa');
  for (const x of [57.8, 124.2]) shore.box(x, 0.16, 1245, 1.6, 0.32, 243, '#b6bcb1');
  for (const z of [1124, 1366]) shore.box(91, 0.16, z, 67, 0.32, 1.6, '#b6bcb1');
  shore.box(107, 0.24, 1223, 29, 0.32, 5, '#b0a48d');
  shore.box(110, 0.73, 1223, 25, 0.07, 0.13, '#e3ddd2');
  const group = new THREE.Group();
  group.add(shore.mesh());
  const face = document.createElement('canvas');
  face.width = 512;
  face.height = 128;
  const ctx = face.getContext('2d');
  ctx.fillStyle = '#143843';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#72d3d0';
  ctx.fillRect(0, 118, 512, 10);
  ctx.fillStyle = '#e8f2f3';
  ctx.font = 'bold 65px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SILVER BAY', 256, 87);
  const map = new THREE.CanvasTexture(face);
  map.colorSpace = THREE.SRGBColorSpace;
  const plaque = new THREE.PlaneGeometry(8.4, 2.1);
  const ink = new THREE.MeshLambertMaterial({ map });
  const stand = new THREE.MeshLambertMaterial({ color: '#839d9e' });
  for (const d of [440, 792, 1130]) {
    const pt = coursePoint(d, -14.5, bayOval), sign = new THREE.Group();
    sign.position.set(-pt.x, 0, pt.z);
    // The waterfront is inside the bend. Give both approaches an outward
    // printed face, with the supports sandwiched between them.
    sign.rotation.y = -Math.PI / 2 - pt.heading;
    for (const side of [-1, 1]) {
      const board = new THREE.Mesh(plaque, ink);
      board.position.set(0, 2, side * 0.08);
      board.rotation.y = side > 0 ? 0 : Math.PI;
      board.scale.x = -1;
      sign.add(board);
    }
    for (const x of [-3.2, 3.2]) {
      const post = new THREE.Mesh(BOX, stand);
      post.position.set(x, 1, 0);
      post.scale.set(0.13, 2, 0.13);
      sign.add(post);
    }
    group.add(sign);
  }
  return group;
}

export function createLandscape(onRaceCourse = false, software = false, paradeGroup = null,
  oval = onRaceCourse ? raceOval : studioOval) {
  const group = new THREE.Group(), floor = turf(), mountains = ridges();
  const firstChunk = onRaceCourse ? -2 : 0;
  const lastChunk = onRaceCourse ? Math.round(oval.far / CHUNK) : 4;
  const chunks = Array.from({ length: lastChunk - firstChunk + 1 },
    (_, i) => courseChunk(firstChunk + i, onRaceCourse, oval));
  if (onRaceCourse) group.add(exercisePath(oval, (firstChunk - .5) * CHUNK, (lastChunk + .5) * CHUNK));
  const treeGroups = [...chunks];
  if (paradeGroup) treeGroups.push(paddockTrees(paradeGroup));
  const grass = grassTufts(software), secondGrass = grass.clone();
  const gateFrame = new THREE.Group();
  const gateTrees = onRaceCourse ? null : new THREE.Group();
  if (gateTrees) gateFrame.add(gateTrees);
  function align(object, d) {
    const pt = onRaceCourse ? coursePoint(d, 0, oval) : { x: 0, z: d, heading: 0 };
    object.position.set(-pt.x, 0, pt.z);
    object.rotation.y = -pt.heading;
  }
  align(gateFrame, 0);
  const track = ovalTurf(oval);
  const edges = runningRailEdges(oval), railShadow = runningRailShadow(edges);
  group.add(railShadow.mesh);
  const cheer = onRaceCourse ? addSpectators(group, oval) : null;
  const travel = { value: new THREE.Vector2() }, shutter = { value: 0 };
  // x = dusk, y = floodlights, z = wet. Share one uniform across both
  // layers of turf and all backdrop sheets, even when the venue is cached.
  const conditions = { value: new THREE.Vector3() };
  const lights = onRaceCourse ? floodlights(oval, conditions) : null;
  if (lights) group.add(lights);
  if (!software || onRaceCourse) {
    turfShader(floor.material, travel, conditions, oval);
    turfShader(track.material, travel, conditions, oval);
  }
  function setLens(heading, speed) {
    shutter.value = software ? 0 : Math.min(1.2, speed / 17);
    travel.value.set(-Math.sin(heading), Math.cos(heading)).multiplyScalar(0.049 * shutter.value);
  }
  group.add(floor, mountains, grass, secondGrass, gateFrame, track, ...chunks.map(chunk => chunk.group));
  if (oval === bayOval) group.add(bayWaterfront());
  let setGates, lastStart = 0;
  function update(playerZ = 0, raceSeconds = 0, showBackdrop = true, backdropCentre = null, start = 0, gateFocus, studioGate = false) {
    if (start !== lastStart) {
      align(gateFrame, start);
      lastStart = start;
    }
    setGates?.(raceSeconds, gateFocus);
    if (gateTrees) gateTrees.visible = studioGate;
    mountains.visible = showBackdrop && !onRaceCourse;
    if (backdropCentre) mountains.position.set(-backdropCentre.x,0,backdropCentre.z);
    else align(mountains, playerZ);
    mountains.rotation.y = 0;
    mountains.scale.y = 0.20;
    for (let i = 0; !onRaceCourse && i < chunks.length; i++) {
      const base = i * CHUNK;
      chunks[i].group.position.z = base + CHUNK * chunks.length * Math.round((playerZ - base) / (CHUNK * chunks.length));
    }
    align(grass, 128 * Math.round(playerZ / 128));
    align(secondGrass, 64 + 128 * Math.round((playerZ - 64) / 128));
  }
  update();
  let lastWet, lastLight;
  function setConditions(wet, light, sunOffset) {
    if (lastWet === wet && lastLight === light) return;
    lastWet = wet;
    lastLight = light;
    railShadow.project(sunOffset, wet ? .17 : light === "night" ? .19 : light === "dusk" ? .23 : .33);
    conditions.value.set(Number(light === "dusk"), Number(light === "night"), Number(wet));
    if (lights) lights.visible = light !== "day";
    floor.material.color.set(wet ? (oval === bayOval ? '#7da4b3' : '#88aaae') : oval === bayOval ? '#90b8c9' : '#9fbcaf');
    track.material.color.set(wet ? '#bfd0d1' : '#f2f6ff');
  }
  return { group, update, setConditions, setLens, cheer,
    prepareVisibility: () => courseVisibility(group,[grass,secondGrass],new Set([floor,track,railShadow.mesh,...mountains.children])),
    ready: Promise.all([grassReady, addOaks(treeGroups), addVenue(group, gateFrame, oval, edges),
    addCourseDetail(gateTrees ?? group, oval, paradeGroup, shutter, conditions),
    loadVenueFile('starting-stalls').then(({ scene }) => { setGates = attachStartingStalls(gateFrame, scene); })]) };
}
