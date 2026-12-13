import { MathUtils, Vector3 } from 'three';

const ramp = MathUtils.smoothstep;

// Ayan's bind mesh faces -X, with the two forelegs on opposite sides of Z.
// Shape each cannon and forearm around its own centre, fading into the chest.
function contour(point, out, scale, ground) {
  out.copy(point);
  const height = (point.y + ground) * scale;
  if (height <= 0.13 || height >= 1.4) return out;
  const side = Math.abs(point.z) * scale;
  const forward = -point.x * scale;
  const axisSide = 0.217 + 0.015 * ramp(height, 0.55, 1.12);
  const axisForward = 0.383 + 0.049 * ramp(height, 0.55, 1.02);
  const mask = (1 - ramp(Math.abs(forward - axisForward), 0.12, 0.32))
    * ramp(side, 0.0, 0.15);
  const cannon = ramp(height, 0.13, 0.27) * (1 - ramp(height, 0.46, 0.70));
  const muscle = ramp(height, 0.32, 0.74) * (1 - ramp(height, 0.93, 1.40));
  out.z += Math.sign(point.z) * (side - axisSide) * mask * (0.24 * cannon + 0.62 * muscle) / scale;
  out.x -= (forward - axisForward) * mask * (0.18 * cannon + 0.46 * muscle) / scale;
  return out;
}

export function shapeForelegs(geometry, scale, ground) {
  const { position, normal } = geometry.attributes;
  const point = new Vector3(), shaped = new Vector3(), n = new Vector3();
  const tangent = new Vector3(), bitangent = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    contour(point, shaped, scale, ground);
    if (point.equals(shaped)) continue;
    position.setXYZ(i, shaped.x, shaped.y, shaped.z);
    // Carry the authored smooth normal through the same deformation, including UV seams.
    n.fromBufferAttribute(normal, i).normalize();
    tangent.set(0, 1, 0);
    if (Math.abs(n.y) > 0.9) tangent.set(1, 0, 0);
    tangent.cross(n).normalize();
    bitangent.crossVectors(n, tangent);
    for (const direction of [tangent, bitangent]) {
      direction.multiplyScalar(0.0001).add(point);
      contour(direction, direction, scale, ground).sub(shaped);
    }
    n.crossVectors(tangent, bitangent).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  softenShoulder(geometry, scale, ground);
  position.needsUpdate = normal.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

// Diffuse abrupt changes of normal across the narrow edge loops over the
// breast. Duplicated vertices on texture seams share one shading normal.
function softenShoulder(geometry, scale, ground) {
  const { position, normal } = geometry.attributes;
  const weld = new Map(), points = [], ids = [];
  for (let i = 0; i < position.count; i++) {
    const x = -position.getX(i)*scale, y = (position.getY(i)+ground)*scale;
    if (x < 0.1 || x > 0.9 || y < 0.58 || y > 1.45) continue;
    const key = [position.getX(i),position.getY(i),position.getZ(i)].join(",");
    if (!weld.has(key)) {
      const point = { n: new Vector3().fromBufferAttribute(normal,i), avg: new Vector3(), neighbours: new Set(),
        blend: ramp(y,0.58,0.81) * (1-ramp(y,1.24,1.45)) * ramp(x,0.1,0.23) * (1-ramp(x,0.74,0.9)) };
      weld.set(key,point);
      points.push(point);
    }
    ids[i] = weld.get(key);
  }
  const index = geometry.index.array;
  for (let i = 0; i < index.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = ids[index[i+j]], b = ids[index[i+(j+1)%3]];
      if (a && b) { a.neighbours.add(b); b.neighbours.add(a); }
    }
  }
  for (let pass = 0; pass < 12; pass++) {
    for (const p of points) {
      p.avg.copy(p.n);
      for (const q of p.neighbours) p.avg.add(q.n);
    }
    for (const p of points) p.n.lerp(p.avg.normalize(),p.blend*0.8).normalize();
  }
  ids.forEach(({ n }, i) => normal.setXYZ(i,n.x,n.y,n.z));
}
