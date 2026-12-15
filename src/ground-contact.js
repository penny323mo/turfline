import * as THREE from "three";

// One draw for the soft belly shadows and the darker, much smaller footprint
// under each planted sole. The per-instance alpha fades as the hoof lifts.
export function groundContact(scene, runners) {
  const size = 64, bytes = new Uint8Array(size*size*4).fill(255);
  for (let i = 0; i < size*size; i++) {
    const x = (i%size+0.5)*2/size-1, y = (Math.floor(i/size)+0.5)*2/size-1;
    bytes[4*i+3] = 255 * Math.max(0, 1 - x*x - y*y)**3;
  }
  const map = new THREE.DataTexture(bytes, size, size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const plane = new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(runners*5*4).fill(1),4);
  plane.setAttribute("color", tint.setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.MeshBasicMaterial({
    map, color: 0x100e09, transparent: true, vertexColors: true, depthWrite: false,
  });
  const patches = new THREE.InstancedMesh(plane, material, runners*5);
  patches.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  patches.frustumCulled = false;
  scene.add(patches);
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3(), point = new THREE.Vector3();
  function stamp(p, heading, width, length, opacity) {
    matrix.makeRotationY(heading).scale(scale.set(width,1,length)).setPosition(p.x,0.006,p.z);
    tint.setW(patches.count, opacity);
    patches.setMatrixAt(patches.count++, matrix);
  }
  return (actors, positions, field, visible) => {
    patches.count = 0;
    for (let i = 0; i < actors.length; i++) {
      if (!visible[i]) continue;
      const angle = field[i].angle;
      stamp(positions[i], angle, 1.65, 3.55, 0.48);
      if (!actors[i].hoofPosition) continue;
      for (let foot = 0; foot < 4; foot++) {
        actors[i].hoofPosition(foot, point);
        const lift = THREE.MathUtils.clamp(point.y/0.34, 0, 1);
        if (lift < 1) stamp(point, angle, 0.36+lift*0.68, 0.48+lift*0.72, 0.84*(1-lift)**2);
      }
    }
    patches.instanceMatrix.needsUpdate = tint.needsUpdate = true;
  };
}
