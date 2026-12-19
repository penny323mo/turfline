import { tailor, silkMaterial, fitSilks } from './silks.js';
import { fitGirth, fitIrons } from './racing-tack.js';
import { fitHelmet } from './jockey-head.js';
import { skinJockey } from './jockey.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let asset;
const pending = new Map();

export async function loadHorse(url = new URL('models/horse-ranch.glb', document.baseURI).href) {
  if (!pending.has(url)) {
    pending.set(url, new GLTFLoader().loadAsync(url).catch(error => {
      pending.delete(url);
      throw error;
    }));
  }
  asset = await pending.get(url);
  return asset;
}

const white = '#fff4df';
const leather = '#302420';
const gold = '#dfb768';
const up = new THREE.Vector3(0, 1, 0);
const vector = p => new THREE.Vector3(...p);
const actorMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true, flatShading: false, roughness: 0.8, side: THREE.DoubleSide
});
const reinMaterial = new THREE.MeshStandardMaterial({ color: leather, roughness: 0.8 });
const reinSegment = new THREE.CylinderGeometry(0.009, 0.009, 1, 5);

// Bake each rigid assembly into one vertex-coloured mesh so six jockeys cost
// the same number of draw calls regardless of how their silks and boots are cut.
function sculpt(material = actorMaterial) {
  const parts = [], panels = [];
  let vertexCount = 0;
  function put(geometry, color, position, rotation = new THREE.Quaternion(), scale = [1, 1, 1]) {
    const matrix = new THREE.Matrix4().compose(vector(position), rotation, vector(scale));
    geometry.applyMatrix4(matrix);
    const count = geometry.getAttribute('position').count;
    if (!material.map) geometry.deleteAttribute('uv');
    else if (!geometry.hasAttribute('uv') || !geometry.hasAttribute('color')) {
      const uv = new THREE.BufferAttribute(new Float32Array(count*2),2);
      for (let i=0; i<count; i++) uv.setXY(i,0.5,0.97);
      geometry.setAttribute('uv',uv);
    }
    // Keep the shared sphere and cylinder vertices through skinning and export.
    if (!geometry.index) geometry.setIndex(Array.from({length: count}, (_, i) => i));
    vertexCount += count;
    const c = new THREE.Color(color);
    const colors = geometry.attributes.color ?? new THREE.BufferAttribute(new Float32Array(count*3).fill(1),3);
    for (let i = 0; i < count; i++)
      colors.setXYZ(i, c.r*colors.getX(i), c.g*colors.getY(i), c.b*colors.getZ(i));
    geometry.setAttribute('color', colors);
    parts.push(geometry);
  }
  function joint(p, size, color) {
    const geometry = new THREE.SphereGeometry(1, 20, 12);
    put(geometry, color, p, new THREE.Quaternion(), size);
  }
  function limb(a, b, r1, r2, color, width = 1) {
    const dir = vector(b).sub(vector(a));
    const mid = dir.clone().multiplyScalar(0.5).add(vector(a));
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
    put(new THREE.CylinderGeometry(r2, r1, dir.length(), 18), color, mid.toArray(), q, [width, 1, 1]);
  }
  function panel(stations, kind, color = '#ffffff') {
    const part = tailor(stations,kind);
    part.start = vertexCount;
    if (part.ripples.length) panels.push(part);
    put(part.geometry,color,[0,0,0]);
    return part;
  }
  function finish() {
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    const mesh = new THREE.Mesh(geometry, material);
    if (panels.length) fitSilks(mesh,panels);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
  return { joint, limb, put, panel, finish, get vertexCount() { return vertexCount; } };
}

// Map both numbers directly onto the fitted cloth. The rear hem clears
// the outermost folded thigh and the front draws in under the rider's knee.
function saddlecloth({number, color}) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  const {r,g,b} = new THREE.Color(color);
  const text = 0.2126*r+0.7152*g+0.0722*b > 0.46 ? '#191c28' : '#fff7e6';
  const positions = [], uvs = [], indices = [], colors = [];
  const rows = [
    [0,1.661,0,0], [.21,1.597,.205,.18], [.36,1.536,.291,.24],
    [.49,1.475,.342,.267], [.64,1.406,.364,.28], [.82,1.325,.37,.295], [1,1.245,.374,.307],
  ];
  for (const side of [-1,1]) {
    const offset = side < 0 ? 0 : 512;
    for (const [pad,paint] of [[0,'#202433'],[4,'#fff4df'],[13,color],[19,'#fff4df'],[21,color]]) {
      ctx.fillStyle = paint;
      ctx.fillRect(offset+pad,0,512-pad*2,384-pad);
    }
    ctx.fillStyle = "#20243382";
    for (let t=0;t<370;t+=8) {
      ctx.fillRect(offset+8,t,1,4);
      ctx.fillRect(offset+503,t,1,4);
    }
    for (let a=10;a<500;a+=8) ctx.fillRect(offset+a,375,4,1);
    const centre = offset + (side < 0 ? 144 : 368);
    ctx.fillStyle = text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'italic 900 156px Arial, sans-serif';
    ctx.fillText(String(number),centre,274);
    ctx.font = '900 17px Arial, sans-serif';
    ctx.fillText('T U R F L I N E',centre,180);
    // A rolled binding, a few soft creases from the rider's knee and a
    // darker patch under the seat. Both sides use the same physical rows.
    const columns=28, stride=columns+1, ramp=THREE.MathUtils.smoothstep;
    const intervals=3*(rows.length-1);
    for (let i=0;i<=intervals;i++) {
      const k=Math.min(rows.length-2,Math.floor(i/3));
      const [t,y,rear,front]=rows[k].map((a,j)=>THREE.MathUtils.lerp(a,rows[k+1][j],i/3-k));
      for (let j=0;j<=columns;j++) {
        const u=j/columns, v=positions.length/3;
        const z=THREE.MathUtils.lerp(-.57+.08*t*t,.205-.065*(1-ramp(t,.11,.6)),u);
        const edge=Math.min(u,1-u,1-t);
        const fine = Math.sin(u*37+5*t+1.9*Math.sin(t*6));
        const knee = Math.exp(-(((u-.775+.115*t)/.102)**2));
        const pleat = (.63*fine+.37*Math.sin(18*u-23*t)) * ramp(t,.16,.72);
        const x=THREE.MathUtils.lerp(rear,front,ramp(u,.2,.86))+.0055*(1+.82*pleat)*ramp(t,.22,.66);
        const dip=.026*ramp(u,.62,1)*(1-ramp(t,.24,.66));
        positions.push(side*x,y+.025*(1-t)*(1-u)-dip+.0022*pleat,z);
        const seat=(1-ramp(Math.abs(z+.108),.20,.38))*(1-ramp(t,.28,.58));
        const contact=.51*seat+.44*knee*ramp(t,.16,.56);
        const shade=(1-.13*ramp(t,.55,1)+.075*pleat)*(1-contact)*(.68+.32*ramp(edge,0,.045));
        colors.push(shade,shade,shade);
        uvs.push((offset+1+510*(side>0?1-u:u))/1024,1-t);
        if (i && j) {
          if (side > 0) indices.push(v-stride-1,v-stride,v-1,v-1,v-stride,v);
          else indices.push(v-stride-1,v-1,v-stride,v-1,v,v-stride);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const cloth = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({ map, vertexColors:true, side:THREE.DoubleSide, roughness:.78 }));
  cloth.name = 'Racecloth';
  cloth.receiveShadow = cloth.castShadow = true;
  return cloth;
}

export function makeRacingTack(spec, articulated = false) {
  const tack = new THREE.Group();
  const shape = sculpt();
  const jacket = sculpt(silkMaterial(spec));
  const sleeves = [], headRanges = [];
  const legs = sculpt();
  const skin = ['#e1a47f', '#b77f5e', '#d69971'][((spec.number || 1) - 1) % 3];
  tack.name = 'SaddleAndJockey';
  tack.add(saddlecloth(spec));
  if (articulated) fitGirth(shape);
  shape.joint([0,1.617,-0.075], [0.24,0.079,0.32], leather);
  shape.joint([0,1.66,-0.26], [0.23,0.075,0.134], '#51372a');

  // The rider sits in a short-stirrup racing crouch, with both hands at the withers.
  legs.joint([0,1.754,-0.117], [0.165,0.117,0.156], white);
  jacket.panel([
    [0,1.742,-0.137,0.136,0.089], [0,1.803,-0.091,0.159,0.104],
    [0,1.85,-0.037,0.151,0.108], [0,1.901,0.024,0.143,0.109],
    [0,1.952,0.089,0.155,0.123], [0,1.999,0.147,0.169,0.125],
    [0,2.039,0.205,0.183,0.118], [0,2.066,0.244,0.155,0.101],
    [0,2.091,0.269,0.107,0.083], [0,2.11,0.291,0.072,0.066],
  ], 'jacket');
  jacket.limb([0,2.084,0.261], [0,2.12,0.294], 0.079, 0.067, white);
  const headStart = jacket.vertexCount;
  fitHelmet(jacket,spec,skin);
  headRanges.push([headStart,jacket.vertexCount]);
  for (const side of [-1,1]) {
    const ankle = [side*0.312,1.113,-0.06];
    legs.panel([
      [side*.079,1.775,-.126,.076,.085], [side*.126,1.724,-.082,.099,.113],
      [side*.192,1.65,.011,.101,.111], [side*.255,1.557,.112,.09,.091],
      [side*.29,1.473,.193,.072,.076], [side*.30,1.431,.213,.067,.068],
      [side*.302,1.391,.193,.062,.067], [side*.302,1.351,.15,.059,.059],
    ], 'leg', '#f6f2e8');
    legs.limb([side*0.302,1.369,0.17], ankle, 0.070, 0.039, '#221d1a');
    legs.limb([side*0.302,1.369,0.17], [side*0.305,1.335,0.135], 0.078, 0.074, '#764733');
    if (articulated) fitIrons(shape,legs,side);
    else {
      legs.joint([side*0.314,1.098,0.005], [0.059,0.042,0.116], '#302824');
      shape.limb([side*0.265,1.527,0.067], [side*0.336,1.085,-0.012], 0.009,0.008,leather);
      shape.limb([side*0.367,1.067,-0.014], [side*0.367,1.113,0.013], 0.009,0.009,gold);
      shape.limb([side*0.367,1.067,-0.014], [side*0.279,1.067,-0.014], 0.009,0.009,gold);
    }
    const shoulder = [side*0.15,2.049,0.203];
    const elbow = [side*0.216,1.898,0.301];
    const hand = [side*0.139,1.876,0.536];
    const sleeveStart = jacket.vertexCount;
    const sleeve = jacket.panel([
      [side*.092,2.078,.196,.049,.048], [...shoulder,.076,.08],
      [side*.184,1.989,.237,.068,.069], [side*.204,1.928,.274,.058,.057],
      [...elbow,.053,.055], [side*.207,1.89,.35,.053,.054],
      [side*.185,1.882,.420,.045,.043], [side*.157,1.88,.488,.035,.036],
      [...hand,.031,.033],
    ], 'sleeve');
    const elbowStart = sleeveStart + sleeve.stride*sleeve.steps/2;
    const gloveStart = jacket.vertexCount;
    jacket.joint(hand,[0.037,0.036,0.052],'#261f1d');
    jacket.joint([hand[0]-side*.019,1.9,.553],[.014,.016,.031],'#47352d');
    for (let k=0;k<4;k++)
      jacket.joint([hand[0]+side*.017,1.859,.509+k*.018],[.018,.019,.011],k%2 ? '#3e3029' : '#352824');
    sleeves.push({ side, shoulder, elbow, hand, start: sleeveStart, elbowStart, gloveStart,
      stride: sleeve.stride, end: jacket.vertexCount });
  }
  const waist = new THREE.Group();
  waist.name = 'JockeyWaist';
  waist.position.set(0,1.78,-0.10);
  const jacketMesh = jacket.finish();
  const rider = articulated ? skinJockey(jacketMesh, sleeves, headRanges) : null;
  const upperBody = rider?.mesh ?? jacketMesh;
  upperBody.name = 'JockeyUpperBody';
  upperBody.position.copy(waist.position).multiplyScalar(-1);
  waist.add(upperBody);
  const breeches = legs.finish();
  breeches.name = 'JockeyLegs';
  const positions = breeches.geometry.attributes.position, delta = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) {
    const lift = 0.12 * THREE.MathUtils.smoothstep(positions.getY(i),1.30,1.75);
    delta[i*3+1] = lift;
    delta[i*3+2] = -0.30 * lift;
  }
  breeches.geometry.morphTargetsRelative = true;
  breeches.geometry.morphAttributes.position = [new THREE.BufferAttribute(delta,3)];
  breeches.updateMorphTargets();
  const fittings = shape.finish();
  fittings.name = "SaddleFittings";
  tack.add(fittings, breeches, waist);
  return { tack, waist, upperBody, breeches, rider };
}

function makeBridle(detailed) {
  const shape = sculpt();
  for (const side of [-1,1]) {
    if (detailed) {
      const path = [[side*.107,1.979,1.40],[side*.125,1.802,1.518],
        [side*.113,1.529,1.644],[side*.084,1.343,1.685]];
      for (let i=1;i<path.length;i++) shape.limb(path[i-1],path[i],.012,.012,leather);
      shape.limb([side*.125,1.802,1.518],[side*.115,1.657,1.383],.010,.010,leather);
      shape.limb([side*.115,1.514,1.649],[side*.073,1.499,1.733],.013,.013,leather);
      shape.limb([side*.073,1.499,1.733],[0,1.499,1.742],.013,.013,leather);
      shape.joint([side*.084,1.343,1.685],[.017,.023,.023],gold);
      continue;
    }
    const path = [[side*0.10,2.017,1.19],[side*0.151,1.871,1.309],
      [side*0.128,1.718,1.448],[side*0.082,1.681,1.469]];
    for (let i=1;i<path.length;i++) shape.limb(path[i-1],path[i],0.012,0.012,leather);
    shape.limb([side*0.151,1.871,1.309],[side*0.10,1.788,1.151],0.009,0.009,leather);
    shape.limb([side*0.126,1.753,1.442],[side*0.063,1.75,1.522],0.013,0.013,leather);
    shape.joint([side*0.13,1.718,1.448],[0.016,0.023,0.023],gold);
  }
  return shape.finish();
}

function reinRig(tack, bridle, group, detailed) {
  const straps = new THREE.InstancedMesh(reinSegment, reinMaterial, 8);
  straps.name = 'Reins';
  straps.frustumCulled = false;
  group.add(straps);
  const start = new THREE.Vector3(), end = new THREE.Vector3(), delta = new THREE.Vector3();
  const point = new THREE.Vector3(), previous = new THREE.Vector3(), segment = new THREE.Object3D();
  return () => {
    let index = 0;
    group.updateWorldMatrix(true, false);
    for (const side of [-1,1]) {
      start.set(side*0.139,1.876,0.536);
      if (detailed) end.set(side*.084,1.343,1.685);
      else end.set(side*.13,1.718,1.448);
      group.worldToLocal(tack.localToWorld(start));
      group.worldToLocal(bridle.localToWorld(end));
      previous.copy(start);
      for (let i=1;i<=4;i++) {
        const t = i/4;
        point.lerpVectors(start,end,t);
        point.y -= 0.115*Math.sin(Math.PI*t);
        point.x += side*0.092*Math.sin(Math.PI*t);
        delta.subVectors(point,previous);
        segment.position.copy(previous).lerp(point,0.5);
        segment.scale.set(1,delta.length(),1);
        segment.quaternion.setFromUnitVectors(up,delta.normalize());
        segment.updateMatrix();
        straps.setMatrixAt(index++,segment.matrix);
        previous.copy(point);
      }
    }
    straps.instanceMatrix.needsUpdate = true;
  };
}

function setCoat(scene, coat, detailed) {
  const base = new THREE.Color(coat);
  const colors = {
    Main: base,
    Main_Dark: base.clone().multiplyScalar(0.54),
    Main_Light: base.clone().lerp(new THREE.Color('#eac89c'),0.22),
    Hair: base.clone().multiplyScalar(0.16),
    Muzzle: base.clone().lerp(new THREE.Color('#322923'),0.77)
  };
  scene.traverse(object => {
    if (!object.isMesh) return;
    const material = object.material.clone();
    if (detailed && material.name === 'TexturedBayCoat') {
      const reference = new THREE.Color('#935735');
      material.color.setRGB(
        THREE.MathUtils.clamp(base.r / reference.r, .14, 2.65),
        THREE.MathUtils.clamp(base.g / reference.g, .14, 2.65),
        THREE.MathUtils.clamp(base.b / reference.b, .14, 2.65)
      );
    }
    if (detailed && material.name === 'StrandHair') {
      material.transparent = false;
      material.alphaTest = .28;
      material.depthWrite = true;
      material.color.set('#998778');
    }
    if (colors[material.name]) material.color.copy(colors[material.name]);
    material.metalness = 0;
    if (!detailed) material.roughness = 0.87;
    object.material = material;
    object.castShadow = true;
    object.receiveShadow = true;
    if (object.isSkinnedMesh) object.frustumCulled = false;
  });
}

export function makeHorse(spec, model = asset) {
  if (!model) throw new Error('Call loadHorse() before makeHorse().');
  const group = new THREE.Group();
  const horse = clone(model.scene);
  const detailed = Boolean(horse.getObjectByName('RanchHorseRig'));
  if (!detailed) horse.scale.setScalar(0.46);
  group.add(horse);
  setCoat(horse, spec.coat, detailed);
  const { tack, waist, upperBody } = makeRacingTack(spec);
  if (detailed) {
    tack.position.set(0,.098,.015);
    tack.scale.x = 1.115;
  }
  const bridle = makeBridle(detailed);
  // Attach in the bind pose, preserving the authored world-space fit.
  group.add(tack, bridle);
  group.updateMatrixWorld(true);
  horse.getObjectByName('Torso').attach(tack);
  horse.getObjectByName('Head').attach(bridle);
  const updateReins = reinRig(upperBody, bridle, group, detailed);
  const mixer = new THREE.AnimationMixer(horse);
  const action = name => mixer.clipAction(THREE.AnimationClip.findByName(model.animations,name));
  const idle = action('Idle'), gallop = action('Gallop');
  idle.play();
  const offset = (spec.number * 0.137) % 1;
  idle.time = offset * idle.getClip().duration;
  let isRunning = false;
  function update(dt, running = false, speed = 0) {
    if (isRunning !== running) {
      const next = running ? gallop : idle;
      const old = running ? idle : gallop;
      next.reset();
      next.time = offset * next.getClip().duration;
      next.play().crossFadeFrom(old,0.18,false);
      isRunning = running;
    }
    gallop.timeScale = THREE.MathUtils.clamp(0.65 + speed * 0.035, 0.7, 1.48);
    mixer.update(dt);
    const phase = gallop.time / gallop.getClip().duration * Math.PI * 2;
    const lean = running ? 0.31 + 0.065 * Math.sin(phase) : 0;
    waist.rotation.x = THREE.MathUtils.damp(waist.rotation.x, lean, 12, dt);
    updateReins();
  }
  function seek(seconds, running = false, speed = 0) {
    const active = running ? gallop : idle;
    const duration = active.getClip().duration;
    mixer.stopAllAction();
    active.reset().play();
    active.timeScale = running ? THREE.MathUtils.clamp(0.65 + speed * 0.035, 0.7, 1.48) : 1;
    active.time = THREE.MathUtils.euclideanModulo(seconds, duration);
    isRunning = running;
    mixer.update(0);
    waist.rotation.x = running ? 0.31 + 0.065 * Math.sin(active.time / duration * Math.PI * 2) : 0;
    updateReins();
  }
  update(0);
  return { group, update, seek, durations: { idle: idle.getClip().duration, gallop: gallop.getClip().duration } };
}
