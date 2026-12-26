import * as THREE from "three";

// One ground pass for the two closed rails. The eight-metre GLB has a
// support at the start and at half-span. Its neighbour owns the end post.
// Heights are measured from the track after the rail's 0.92 vertical scale.
export function runningRailShadow(edges) {
  const count = edges.reduce((sum, edge) => sum + edge.length, 0) * 4;
  const position = new THREE.BufferAttribute(new Float32Array(count * 12), 3);
  const profile = new THREE.BufferAttribute(new Float32Array(count * 8), 2);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", position);
  geometry.setAttribute("uv", profile);
  const indices = [];
  for (let i = 0; i < count * 4; i += 4)
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  geometry.setIndex(indices);

  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), strength: { value: 0 } },
    vertexShader: `
      varying vec2 profile;
      varying float depth;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.);
        profile = uv;
        depth = -eye.z;
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      uniform float strength, fogDensity;
      varying vec2 profile;
      varying float depth;
      void main() {
        // Preserve the coverage of a subpixel beam as it recedes.
        float blur = max(0.035, fwidth(profile.x) * .65);
        float width = profile.y;
        float coverage = smoothstep(-blur, blur, width - abs(profile.x))
                       - smoothstep(-blur, blur, -width - abs(profile.x));
        float haze = fogDensity * depth;
        gl_FragColor = vec4(.012, .025, .035, strength * coverage * exp(-haze*haze));
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "running-rail-shadow";
  mesh.renderOrder = -1;

  // Adjacent spans share a cross-section at the joint. Independent flat
  // caps leave a wedge of daylight on the outside of each bend.
  const rings = edges.map(edge => edge.map(([x, z], i) => {
    const a = edge[(i + edge.length - 1) % edge.length], b = edge[(i + 1) % edge.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { x, z, nx: (a[1] - b[1]) / length, nz: (b[0] - a[0]) / length };
  }));
  let cursor, dx, dz;
  function section(x, z, nx, nz, width) {
    const pad = width + .12;
    // Just above the verge and the outer exercise path, behind the horses.
    position.setXYZ(cursor, x - nx * pad, .011, z - nz * pad);
    profile.setXY(cursor++, -pad, width);
    position.setXYZ(cursor, x + nx * pad, .011, z + nz * pad);
    profile.setXY(cursor++, pad, width);
  }
  function beamEnd({ x, z, nx, nz }, h, halfWidth, halfHeight) {
    // Only the component perpendicular to a beam widens its footprint.
    const width = halfWidth + halfHeight * Math.abs(dx * nx + dz * nz);
    section(x + h * dx, z + h * dz, nx, nz, width);
  }
  function post(x, z, nx, nz) {
    section(x, z, nx, nz, .055);
    section(x + dx, z + dz, nx, nz, .055);
  }
  function project(sun, strength) {
    material.uniforms.strength.value = strength;
    // The landscape parent reflects X. Convert the world-space direction
    // to its local ground plane once, independent of the moving sun target.
    const xSlope = sun.x / sun.y, zSlope = -sun.z / sun.y;
    if (dx === xSlope && dz === zSlope) return;
    dx = xSlope;
    dz = zSlope;
    cursor = 0;
    const reach = Math.hypot(dx, dz);
    const nx = reach ? -dz / reach : 1, nz = reach ? dx / reach : 0;
    for (const ring of rings) for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      beamEnd(a, 1.03, .025, .035);
      beamEnd(b, 1.03, .025, .035);
      beamEnd(a, .567, .02, .025);
      beamEnd(b, .567, .02, .025);
      post(a.x, a.z, nx, nz);
      post((a.x + b.x) / 2, (a.z + b.z) / 2, nx, nz);
    }
    position.needsUpdate = profile.needsUpdate = true;
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
  }
  return { mesh, project };
}
