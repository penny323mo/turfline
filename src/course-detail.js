import * as THREE from "three";
import { coursePoint, LENGTH, RAIL_OFFSET, studioOval } from "./course.js";

// Bend the tree line along the same station coordinates as the rails.
// Keep race foliage upright. A folded base shows through from behind as
// dark floating triangles when a high camera looks over the near-side trees.
export function treeLine(d, offset, height, mirror, oval, span = 52) {
  const plane = new THREE.PlaneGeometry(1, 1, Math.ceil(span * 48 / 52), oval === studioOval ? 6 : 1);
  const { position, uv } = plane.attributes;
  const side = Math.sign(offset);
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    const station = d - side * (u - .5) * span;
    const ripple = Math.sin(station * .79) + .55 * Math.sin(station * 2.4);
    const skirt = oval === studioOval ? Math.max(0, 1 - 4 * v) : 0;
    const depth = Math.abs(offset) + .22 * ripple - skirt * (1.3 + .6 * ripple);
    const pt = coursePoint(station, side * depth, oval);
    position.setXYZ(i, -pt.x, v * (height + ripple * .36) - .45, pt.z);
    uv.setXY(i, mirror ? 1 - u : u, (40 + 409 * v) / 1024);
  }
  return plane;
}

// Like the near winning post, the back of the stand can sit between a
// long broadcast lens and the field. Exclude only the building from that
// angle. Moving the camera near plane would also slice through the ground.
const standLayer = 3;
export function setStandView(camera, shot) {
  if (shot === "duel" && camera.position.x > RAIL_OFFSET) camera.layers.disable(standLayer);
  else camera.layers.enable(standLayer);
}

// Distance from the centreline, height and source row in course-stands.webp.
// Trace one continuous section from the apron up the raked seats, under the
// boxes and canopy, then over the roof and down the back of the building.
const standProfile = [
  [23.6, -.25, 477], [23.6, 1.1, 457], [23.6, 1.84, 444],
  [27.6, 5.1, 381], [27.6, 5.83, 367], [30.6, 8.32, 322],
  [28.1, 8.54, 312], [28.1, 9.24, 299], [29, 9.34, 291],
  [29, 11.8, 248], [28.6, 12, 245], [28.6, 13, 226],
  [22.95, 15.93, 161], [22.95, 16.26, 156], [35, 14.55, 226], [35, -.25, 245],
];

export function homeStandLayout(oval) {
  const width = 54, end = LENGTH + 90;
  const count = Math.ceil((end - oval.near) / width);
  return { width, end, count, start: end - count * width };
}

function addHomeStand(group, oval, material) {
  const { width, end, count, start } = homeStandLayout(oval);
  const positions = [], uv = [], indices = [], wall = [], wallUV = [];
  for (const [depth, height, row] of standProfile) {
    const n = positions.length / 3;
    // The atlas has transparent, tapered end bays. Only repeat its opaque
    // interior and share the exact edge positions across all tiers.
    positions.push(-depth,height,-width/2, -depth,height,width/2);
    uv.push(.88,1-row/1024, .12,1-row/1024);
    if (n) indices.push(n-2,n,n-1, n-1,n,n+1);
    wall.push(-depth,height,0);
    wallUV.push(.28+(depth-23)/65, 1-(245-height)/1024);
  }
  const surface = (points, coords, faces) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(coords, 2));
    geometry.setIndex(faces);
    return geometry;
  };
  const bay = surface(positions, uv, indices);
  for (let i = 0; i < count; i++) {
    const section = new THREE.Mesh(bay, material);
    section.name = "Grandstand bay";
    section.layers.set(standLayer);
    section.position.z = end - width * (i + .5);
    // Match the same source column along both sides of every join.
    if (i % 2) section.scale.z = -1;
    group.add(section);
  }
  const outline = standProfile.map(([x,y]) => new THREE.Vector2(-x,y));
  const cap = surface(wall, wallUV, THREE.ShapeUtils.triangulateShape(outline, []).flat());
  for (const sign of [-1,1]) {
    const side = new THREE.Mesh(cap, material);
    side.name = "Grandstand end";
    side.layers.set(standLayer);
    side.position.z = sign < 0 ? start : end;
    side.scale.z = sign;
    group.add(side);
  }
}

let artwork;
export async function addCourseDetail(group, oval, ring, shutter, conditions) {
  artwork ??= new THREE.TextureLoader().loadAsync("./environment/course-stands.webp").catch(() => null);
  const map = await artwork;
  if (!map) return;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({
    map, alphaTest: 0.42, toneMapped: false,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.shutter = shutter;
    shader.uniforms.conditions = conditions;
    shader.fragmentShader = "uniform vec3 conditions; uniform float shutter;\n" + shader.fragmentShader.replace("#include <map_fragment>", `
      vec2 shift = vec2(shutter * 0.0019, 0.0);
      vec4 texel = texture2D(map, vMapUv);
      if (shutter > 0.0) {
        texel = texel * 0.4 + (texture2D(map, vMapUv - shift) + texture2D(map, vMapUv + shift)) * 0.3;
      }
      float dusk = conditions.x, night = conditions.y;
      vec3 grade = vec3(1.) - dusk * vec3(.10, .36, .51) - night * vec3(.94, .89, .78);
      vec3 colour = texel.rgb * grade * (1. - conditions.z * .19);
      if (vMapUv.y > .5) {
        float window = smoothstep(.25, .75, dot(texel.rgb, vec3(.26, .60, .14)));
        colour += (night + .28 * dusk) * (texel.rgb * .27 + window * vec3(.73, .52, .28));
      } else {
        float foot = 1. - smoothstep(.055, .135, vMapUv.y);
        colour *= 1. - foot * .58;
        float edge = min(vMapUv.x, 1. - vMapUv.x);
        float crown = smoothstep(.055,.39,vMapUv.y);
        texel.a *= smoothstep(.0,.045,edge - crown*.065 + min(.057, texel.g*.28));
        colour += dusk * smoothstep(.13,.39, vMapUv.y) * vec3(.048,.023,.012);
      }
      diffuseColor *= vec4(colour, texel.a);
    `);
  };
  function panel(parent, geo, x, z, angle, width, y, height) {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y + height / 2, z);
    mesh.rotation.y = angle;
    mesh.scale.set(width, height, 1);
    parent.add(mesh);
  }
  const foliage = new THREE.PlaneGeometry(1, 1);
  const uv = foliage.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (40 + 409 * uv.getY(i)) / 1024);
  if (oval === studioOval) {
    // The straight preview ends behind the stalls. Return the tree line
    // around that end without placing any panels across the live course.
    for (const side of [-1, 1])
      group.add(new THREE.Mesh(treeLine(0, side * 20, 10.8, side < 0, oval), material));
    panel(group, foliage, 0, -26, 0, 54, -0.6, 11);
    panel(group, foliage, -10, -38, 0, -70, -0.5, 15);
    return;
  }
  for (let i = -6; i <= 30; i++) {
    const d = i * 44;
    for (const side of [-1, 1]) {
      const home = side === 1 && d > oval.near - 70;
      // Stagger overlapping crowns so they never share the same depth.
      // Put the inner backdrop beyond the first 3D trees. Otherwise
      // down-track portrait shots see individual strips almost edge-on.
      const depth = (home ? 46 : side > 0 ? 26 : 34) + (i % 2 ? 1.4 : 0);
      const height = (home ? 16 : 10.3) + 1.7 * Math.sin(i * 9.1 + side);
      group.add(new THREE.Mesh(treeLine(d, side * depth, height, i % 2, oval), material));
      if (!home) {
        // Keep both ends behind the fence even where the course turns.
        const centre = d + Math.sin(i * 7) * 6;
        const grove = treeLine(centre, side > 0 ? 25 : -29.5,
          9 + 2.9 * Math.sin(i * 2.2 + side), !(i % 2), oval, 21);
        group.add(new THREE.Mesh(grove, material));
      }
    }
  }
  addHomeStand(group, oval, material);
  if (ring) {
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * i / 4;
      const radius = i === 4 ? 27 : 22;
      panel(ring, foliage, radius * Math.sin(a), radius * Math.cos(a), a + Math.PI, i%2 ? -29 : 29, -0.3, 7.8 + Math.cos(3*a));
    }
  }
}

// A groomed strip of sand. Leave the fine raking to mipmaps and keep the
// broader wheel marks legible from the high camera. Both venues share one tile.
let sand;
function sandTexture() {
  if (sand) return sand;
  const w = 256, h = 512, rgb = new Uint8Array(w * h * 4);
  let seed = 2163;
  const noise = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) - .5;
  for (let x = 0; x < w; x++) {
    const across = (x + .5) / w;
    const edge = Math.min(across, 1 - across);
    const bed = 1 - .25 * Math.exp(-edge * 30) + .036 * Math.sin(173 * across) + .07 * noise();
    for (let y = 0; y < h; y++) {
      const t = 2 * Math.PI * y / h;
      const u = across + .004 * Math.sin(t) + .002 * Math.sin(4 * t + across * 8);
      const rut = Math.min(Math.abs(u - .18), Math.abs(u - .38), Math.abs(u - .69), Math.abs(u - .89));
      const pressure = (.12 + .04 * Math.cos(t * 3 + 15 * u)) * Math.exp(-3300 * rut * rut);
      const rake = .04 * Math.sin(380 * u + .7 * Math.sin(t * 2));
      const tone = bed - pressure + rake + .23 * noise() + .023 * Math.sin(27 * u + 2 * t);
      const k = 4 * (y * w + x);
      rgb[k] = Math.min(255, 192 * tone);
      rgb[k + 1] = 166 * tone;
      rgb[k + 2] = 133 * tone;
      rgb[k + 3] = 255;
    }
  }
  sand = new THREE.DataTexture(rgb, w, h);
  sand.colorSpace = THREE.SRGBColorSpace;
  sand.wrapT = THREE.RepeatWrapping;
  sand.generateMipmaps = true;
  sand.minFilter = THREE.LinearMipmapLinearFilter;
  sand.magFilter = THREE.LinearFilter;
  sand.anisotropy = 4;
  sand.needsUpdate = true;
  return sand;
}

export function exercisePath(oval, from, to) {
  const points = [], uv = [], triangles = [];
  const count = Math.ceil((to - from) / 3);
  for (let i = 0; i <= count; i++) {
    const d = from + (to - from) * i / count;
    for (const side of [0, 1]) {
      const p = coursePoint(d, side ? 21.25 : 12.35, oval);
      points.push(-p.x, .001, p.z);
      uv.push(side, d / 24);
    }
    const j = i * 2;
    if (i < count) triangles.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map: sandTexture() }));
  mesh.receiveShadow = true;
  return mesh;
}

// Integrate a short shutter along the direction of travel in turf texture space.
// No full-screen intermediate buffer, and the animated subjects stay sharp.
export function turfShader(material, travel, conditions, oval) {
  material.onBeforeCompile = shader => {
    shader.uniforms.travel = travel;
    shader.uniforms.conditions = conditions;
    shader.uniforms.bend = { value: new THREE.Vector2(oval.radius, oval.near) };
    shader.fragmentShader = "uniform vec3 conditions; uniform vec2 travel, bend;\n" + shader.fragmentShader.replace("#include <map_fragment>", `
      vec4 turf = texture2D(map, vMapUv);
      vec4 broad = texture2D(map, vMapUv.yx * 0.118);
      if (dot(travel, travel) > 0.0) {
        turf = (turf + texture2D(map, vMapUv + travel) + texture2D(map, vMapUv - travel)
          + texture2D(map, vMapUv + travel * 0.5) + texture2D(map, vMapUv - travel * 0.5)) * 0.2;
      }
      // The blade tips scatter warm light at a low viewing angle. Vary it
      // with the turf itself, so a tracking shot never drags the grain along.
      vec3 ray = inverseTransformDirection(-normalize(vViewPosition), viewMatrix);
      float height = abs(ray.y);
      float tips = 1.0 - smoothstep(0.05, 0.55, height);
      float growth = clamp(0.81 + broad.g * 1.3, 0.78, 1.37);
      vec3 blades = turf.rgb * vec3(.82,.95,1.) + vec3(.085,.053,.058) * turf.g;
      blades += tips * vec3(.045, .044, .014) * growth;
      float dusk = conditions.x, night = conditions.y, wet = conditions.z;
      vec2 ground = vMapUv / .6;
      vec2 arc = vec2(ground.x - bend.x, bend.y - ground.y);
      float station = arc.y > 0. ? bend.y - bend.x * atan(arc.y, -arc.x)
        : arc.x > 0. ? 2. * bend.y - 3.141593 * bend.x - ground.y : ground.y;
      // Shade the verge directly under the inner tree line. This is outside
      // the running rail, including through the transition into the bend.
      float inside = bend.x - (arc.y > 0. ? length(arc) : abs(arc.x));
      float underTrees = smoothstep(21., 27., inside + broad.g) * (1. - smoothstep(33., 38., inside));
      blades *= 1. - .61 * underTrees;
      float fringe = smoothstep(6.5,11., abs(inside) + .6*broad.r);
      blades *= 1. - .23*fringe;
      float pool = .5 + .5 * cos((station + 4.) * .3141593);
      blades *= mix(vec3(1.), vec3(.40, .62, .78) * (.65 + .64 * pool), night);
      diffuseColor.rgb *= blades * growth;
    `).replace("#include <opaque_fragment>", `
      if (dusk > 0. && wet < .5) {
        // Forward scattering at low sun, attenuated by the actual moving
        // shadows of the runners. The grass breaks the reflection into strands.
        float facing = max(0., dot(ray, normalize(vec3(-5.8,-6.25,35.))));
        float grain = .44 + 1.65*turf.g + .82*broad.r;
        float sunlit = smoothstep(.004,.063,reflectedLight.directDiffuse.g);
        outgoingLight += vec3(.23,.115,.034) * grain * sunlit *
          (.29 * pow(facing, 7.) + .71 * pow(facing, 38.)) * (1. - fringe*.66);
      }
      if (wet > 0.) {
        // At grazing angles the wet tips reflect the sky. Break up highlights
        // with two world-anchored grass scales so they stay behind the hoof.
        float patchiness = smoothstep(.38, .62, broad.g + turf.r * .32);
        float glints = smoothstep(.43, .72, texture2D(map, vMapUv * .49).g);
        float sheen = (.002 + .063 * tips * tips) * (.16 + patchiness + 1.9 * glints);
        vec3 skyTint = mix(vec3(.38, .63, .77), vec3(.96, .50, .26), dusk);
        skyTint = mix(skyTint, vec3(.35, .62, .93) * (.23 + pool * pool * 1.7), night);
        outgoingLight += skyTint * sheen * (1. - underTrees);
      }
      #include <opaque_fragment>
    `);
  };
}

// Paint the lower supports green and keep the white top rail continuous.
export function railFinish() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying float railHeight;\n" + shader.vertexShader.replace("#include <project_vertex>", `
      #include <project_vertex>
      railHeight = position.y;
    `);
    shader.fragmentShader = "varying float railHeight;\n" + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      diffuseColor.rgb *= mix(vec3(0.09, 0.25, 0.22), vec3(1.0), smoothstep(0.52, 0.92, railHeight));
    `);
  };
  return material;
}

// One instanced bank on each side. The inward-facing luminaires are hidden
// behind their housings from outside the course, including the finish camera.
export function floodlights(oval, conditions) {
  const positions = [], angles = [];
  for (let d = -244; d <= LENGTH + 140; d += 20) {
    const side = positions.length % 2 ? 1 : -1;
    const p = coursePoint(d, side * 22, oval);
    positions.push(p);
    angles.push(side * Math.PI / 2 - p.heading);
  }
  const face = new THREE.PlaneGeometry(10, 13);
  const material = new THREE.ShaderMaterial({
    uniforms: { conditions }, transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 metres;
      varying float depth;
      void main() {
        metres = position.xy - vec2(0., 1.5);
        vec4 pos = modelViewMatrix * instanceMatrix * vec4(position, 1.);
        depth = -pos.z;
        gl_Position = projectionMatrix * pos;
      }`,
    fragmentShader: `
      uniform vec3 conditions;
      varying vec2 metres;
      varying float depth;
      void main() {
        vec2 p = abs(metres);
        float spread = exp(-dot(p, p) * .35);
        float halo = spread * (.36 + .19 * conditions.z) + .37 * exp(-p.y * 5. - p.x * .75);
        float visibility = (1. - smoothstep(85., 210., depth)) * (.54 + .46 * conditions.y);
        vec3 tint = mix(vec3(1., .83, .58), vec3(.65, .81, 1.), conditions.y);
        if (p.x < 1.56 && p.y < .62) {
          vec2 grid = fract((metres + vec2(1.56, .62)) * vec2(3.205, 3.226)) - .5;
          float led = 1. - smoothstep(.22, .52, length(grid));
          gl_FragColor = vec4(tint * (.72 + .7 * led) + led * .4, visibility);
        } else if (p.x < .085 && metres.y < 0.) {
          gl_FragColor = vec4(vec3(.12, .17, .20) + halo * tint, visibility);
        } else {
          gl_FragColor = vec4(tint, halo * visibility);
        }
      }`,
  });
  const units = new THREE.InstancedMesh(face, material, positions.length);
  const matrix = new THREE.Matrix4();
  positions.forEach(({ x, z }, i) => {
    units.setMatrixAt(i, matrix.makeRotationY(angles[i]).setPosition(-x, 6.5, z));
  });
  const rig = new THREE.Group();
  rig.add(units);
  return rig;
}
