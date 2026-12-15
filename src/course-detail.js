import * as THREE from "three";
import { coursePoint, LENGTH } from "./course.js";

let artwork;
// The distant seating and canopy sit on separate planes. Even on a low tracking
// shot the rail, apron, lower rows, upper deck and tree line move at different speeds.
export async function addCourseDetail(group, oval, ring, shutter) {
  artwork ??= new THREE.TextureLoader().loadAsync("./environment/course-stands.webp").catch(() => null);
  const map = await artwork;
  if (!map) return;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const geometry = new Map();
  function sheet(top, bottom) {
    if (geometry.has(top)) return geometry.get(top);
    const plane = new THREE.PlaneGeometry(1, 1);
    const uv = plane.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setY(i, 1 - (uv.getY(i) ? top : bottom) / 1024);
    geometry.set(top, plane);
    return plane;
  }
  const material = new THREE.MeshBasicMaterial({
    map, alphaTest: 0.42, toneMapped: false,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.shutter = shutter;
    shader.fragmentShader = "uniform float shutter;\n" + shader.fragmentShader.replace("#include <map_fragment>", `
      vec2 shift = vec2(shutter * 0.0019, 0.0);
      vec4 texel = texture2D(map, vMapUv);
      if (shutter > 0.0) {
        texel = texel * 0.4 + (texture2D(map, vMapUv - shift) + texture2D(map, vMapUv + shift)) * 0.3;
      }
      diffuseColor *= texel;
    `);
  };
  function panel(parent, geo, x, z, angle, width, y, height) {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y + height / 2, z);
    mesh.rotation.y = angle;
    mesh.scale.set(width, height, 1);
    parent.add(mesh);
  }
  const foliage = sheet(575, 984), lower = sheet(311, 480), upper = sheet(144, 317);
  function section(d, offset, geo, width, base, height) {
    const pt = coursePoint(d, offset, oval);
    // Only the faces looking onto the course are visible. A long lens can
    // sit behind the tree line on the photographer's side.
    panel(group, geo, -pt.x, pt.z, Math.sign(offset)*Math.PI/2 - pt.heading, width, base, height);
  }
  for (let i = -6; i <= 30; i++) {
    const d = i * 44;
    for (const side of [-1, 1]) {
      const home = side === 1 && d > LENGTH - 360;
      // Neighbouring sheets overlap. Stagger their depths so the long lens
      // never resolves two different tree crowns at the same depth.
      const depth = (home ? 46 : side > 0 ? 23 : 19) + (i % 2 ? 1.4 : 0);
      const height = (home ? 16 : 10.3) + 1.7 * Math.sin(i * 9.1 + side);
      section(d, side * depth, foliage, (i % 2 ? -1 : 1) * (side < 0 ? 55 : 65), -0.45, height);
    }
  }
  for (let d = LENGTH - 310; d < LENGTH + 105; d += 75) {
    section(d, 24, lower, 75, -0.25, 8.5);
    section(d, 26.5, upper, 75, 8.05, 8.6);
  }
  if (ring) {
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * i / 4;
      const radius = i === 4 ? 27 : 22;
      panel(ring, foliage, radius * Math.sin(a), radius * Math.cos(a), a + Math.PI, i%2 ? -29 : 29, -0.3, 7.8 + Math.cos(3*a));
    }
  }
}

// Integrate a short shutter along the direction of travel in turf texture space.
// No full-screen intermediate buffer, and the animated subjects stay sharp.
export function turfShader(material, travel) {
  material.onBeforeCompile = shader => {
    shader.uniforms.travel = travel;
    shader.fragmentShader = "uniform vec2 travel;\n" + shader.fragmentShader.replace("#include <map_fragment>", `
      vec4 turf = texture2D(map, vMapUv);
      vec4 broad = texture2D(map, vMapUv.yx * 0.118);
      if (dot(travel, travel) > 0.0) {
        turf = (turf + texture2D(map, vMapUv + travel) + texture2D(map, vMapUv - travel)
          + texture2D(map, vMapUv + travel * 0.5) + texture2D(map, vMapUv - travel * 0.5)) * 0.2;
      }
      // The blade tips scatter warm light at a low viewing angle. Vary it
      // with the turf itself, so a tracking shot never drags the grain along.
      float height = abs(inverseTransformDirection(normalize(vViewPosition), viewMatrix).y);
      float tips = 1.0 - smoothstep(0.05, 0.55, height);
      float growth = clamp(0.81 + broad.g * 1.3, 0.78, 1.37);
      vec3 blades = turf.rgb + vec3(0.24, 0.075, 0.035) * turf.g;
      blades += tips * vec3(0.065, 0.044, 0.008) * growth;
      diffuseColor.rgb *= blades * growth;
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
