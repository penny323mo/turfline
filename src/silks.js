import * as THREE from "three";

const tau = 2*Math.PI;
const ramp = THREE.MathUtils.smoothstep;
const cloth = new Map();
const cream = 0xfff5df, ink = 0x152039;

// The front seam wraps at u=0. The jacket and sleeves each have a complete
// circumference, so the markings continue round the ribs and over the elbows.
function pattern(number, base, sleeve, u, t) {
  if (sleeve) {
    if (t > 0.90) return t < 0.93 ? ink : cream;
    if (number === 3 || number === 5)
      return (Math.floor(8*u)+Math.floor(t*7))%2 ? base : number === 3 ? ink : cream;
    if (number === 4) return t < 0.33 || t > 0.52 ? cream : base;
    const band = Math.abs(t-0.32);
    if (band < 0.068 || (band > 0.096 && band < 0.126)) return number === 6 ? ink : cream;
    return t > 0.64 && t < 0.75 ? cream : base;
  }
  if (t < 0.069) return ink;
  if (t < 0.09 || t > 0.925) return cream;
  const side = Math.abs(Math.cos(tau*u));
  if (number === 1) {
    const chevron = Math.abs(t - 0.34 - 0.29*side);
    return chevron < 0.072 ? cream : chevron < 0.096 ? ink : base;
  }
  if (number === 2) {
    const x = (u*6)%1 - 0.5, y = ((t+0.04)*3)%1 - 0.5;
    return Math.hypot(x,y) < 0.24 + 0.104*Math.cos(5*Math.atan2(x,y)) ? cream : base;
  }
  if (number === 3 || number === 5) {
    const diamond = Math.abs((u*4+0.5)%1 - 0.5)*2 + Math.abs(t-0.51)*3.05;
    return diamond < 0.93 ? (number === 3 ? ink : cream) : diamond < 1.04 ? (number === 3 ? cream : ink) : base;
  }
  if (number === 4) return Math.abs(t-0.49-0.36*Math.sin(tau*u)) < 0.105 ? cream : base;
  return side > 0.83 ? ink : side > 0.76 ? 0xb33437 : base;
}

export function silkMaterial(spec) {
  const base = new THREE.Color(spec.color).getHex(), key = spec.number + "/" + base;
  if (cloth.has(key)) return cloth.get(key);
  const w = 512, h = 256, pixels = new Uint8ClampedArray(w*h*4).fill(255);
  // Reserve the last strip for the face, gloves and other vertex-coloured
  // pieces. They share the rider's draw call without picking up a pattern.
  for (let y=0; y<240; y++) for (let x=0; x<w; x++) {
    const u = (x+0.5)/w, t = (y%120+0.5)/120;
    const c = pattern(spec.number,base,y>=120,u,t);
    const bias = Math.abs(u-0.5);
    const seam = Math.min(bias,0.5-bias);
    const thread = ((x+2*y)%5-2)*1.5;
    // The light and dark edges of a short fold sit together. Gather fabric
    // at the waistband and inside the elbow, leaving the racing pattern clear.
    const elbow = y >= 120;
    const gather = elbow ? 1 - ramp(Math.abs(t - .55), .04, .24) : 1 - ramp(t, .17, .59);
    const fold = Math.sin(53*t + 3*Math.sin(tau*u) - 4*Math.cos(tau*u));
    const crease = 1 + gather * (.10*fold - .20*Math.max(0, -.5 - fold));
    const cuff = elbow ? Math.abs(t-.815) : Math.abs(t-.893);
    const stitch = cuff < .005 ? .66 : cuff < .014 ? 1.06 : 1;
    const tone = (seam < 0.003 ? 0.64 : seam < 0.006 ? 1.13 : crease) * stitch;
    const i = (y*w+x)*4;
    pixels[i] = (c>>16)*tone + thread;
    pixels[i+1] = (c>>8&255)*tone + thread;
    pixels[i+2] = (c&255)*tone + thread;
  }
  const map = new THREE.DataTexture(new Uint8Array(pixels.buffer),w,h);
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.wrapS = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  const material = new THREE.MeshStandardMaterial({map, vertexColors:true, roughness:0.58, side:THREE.DoubleSide});
  cloth.set(key,material);
  return material;
}

// Sweep elliptical sections along the body rather than intersecting cylinders
// at every joint. Each station is [x,y,z,half width,half depth] in metres.
export function tailor(stations, kind) {
  const sleeve = kind === "sleeve", leg = kind === "leg";
  const steps = (stations.length-1)*4, sides = sleeve ? 20 : 32, stride = sides+1;
  const curve = new THREE.CatmullRomCurve3(stations.map(p => new THREE.Vector3(...p)),false,"catmullrom");
  const geometry = new THREE.BufferGeometry(), points = [], uv = [], colors = [], faces = [];
  const waves = [[],[]];
  const axis = new THREE.Vector3(), across = new THREE.Vector3(), depth = new THREE.Vector3();
  for (let i=0; i<=steps; i++) {
    const t=i/steps, centre=curve.getPoint(t);
    curve.getTangent(t,axis);
    across.set(1,0,0).addScaledVector(axis,-axis.x).normalize();
    depth.crossVectors(axis,across);
    const k = Math.min(stations.length-2, Math.floor(i/4));
    const radius = j => THREE.MathUtils.lerp(stations[k][j],stations[k+1][j],i/4-k);
    const width = radius(3), height = radius(4);
    for (let j=0; j<=sides; j++) {
      const u = j/sides, a = tau*u, x = Math.sin(a), y = -Math.cos(a);
      const radial = new THREE.Vector3().addScaledVector(across,x).addScaledVector(depth,y);
      const ease = ramp(t,0.03,0.19)*(1-ramp(t,0.79,0.97));
      const gather = leg ? ramp(t,0.37,0.66) : sleeve ? 0.82 : 1-ramp(t,0.32,0.75);
      const crease = Math.sin(53*t+3*x+4*y) + 0.5*Math.sin(87*t-4*x+2*y);
      const fold = ease*(0.0016+0.0027*gather)*crease;
      const p = centre.clone().addScaledVector(across,width*x).addScaledVector(depth,height*y).addScaledVector(radial,fold);
      points.push(p.x,p.y,p.z);
      uv.push(u, ((sleeve ? 120 : 0)+1+t*118)/256);
      const tube = .91 + .115*y + 18*fold;
      const inseam = leg ? .74+.26*ramp(Math.abs(y+.383),.008,.082) : 1;
      const cuff = leg ? 1 - .20*ramp(t,.51,.8) - .19*ramp(t,.83,.97) : 1;
      const shade = tube * cuff * inseam;
      colors.push(shade,shade,shade);
      if (!leg) {
        const free = ease*(sleeve ? 0.003 : 0.008*ramp(y,-0.65,0.6));
        const phase = 20*t + 2*x + 3*y;
        for (let m=0; m<2; m++) {
          const d = free * Math.sin(phase+m*Math.PI/2);
          waves[m].push(radial.x*d,radial.y*d,radial.z*d);
        }
      }
      const v = i*stride+j;
      if (i<steps && j<sides) faces.push(v,v+1,v+stride, v+1,v+stride+1,v+stride);
    }
  }
  geometry.setIndex(faces);
  geometry.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  function normals() {
    geometry.computeVertexNormals();
    const n = geometry.attributes.normal, seam = new THREE.Vector3();
    for (let i=0; i<=steps; i++) {
      const first=i*stride, last=first+sides;
      seam.fromBufferAttribute(n,first).add(new THREE.Vector3().fromBufferAttribute(n,last)).normalize();
      for (const k of [first,last]) n.setXYZ(k,seam.x,seam.y,seam.z);
    }
    return n.array.slice();
  }
  const base = new THREE.Float32BufferAttribute(points,3);
  geometry.setAttribute("position",base);
  const rest = normals();
  const ripples = leg ? [] : waves.map(offset => {
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(points.map((v,i)=>v+offset[i]),3));
    return {position:offset, normal:normals().map((v,i)=>v-rest[i])};
  });
  geometry.setAttribute("position",base);
  geometry.attributes.normal.array.set(rest);
  return { geometry, ripples, stride, steps };
}

// Relative shapes include normals, so light moves across the back and the
// sleeve folds. The collar, waistband and cuffs have zero displacement.
export function fitSilks(mesh, panels) {
  const geo = mesh.geometry, length = geo.attributes.position.count*3;
  geo.morphTargetsRelative = true;
  for (const attr of ["position","normal"]) {
    geo.morphAttributes[attr] = [0,1].map(m=>{
      const buffer = new THREE.BufferAttribute(new Float32Array(length),3);
      buffer.name = m ? "SilkLift" : "SilkTrail";
      for (const part of panels) buffer.array.set(part.ripples[m][attr],3*part.start);
      return buffer;
    });
  }
  mesh.updateMorphTargets();
}

export function windSilks(mesh,count,speed) {
  const phase = count*tau*2;
  mesh.morphTargetInfluences[0] = speed*Math.cos(phase);
  mesh.morphTargetInfluences[1] = speed*Math.sin(phase);
}
