import { BufferAttribute, MathUtils, Vector3 } from 'three';
import { legBeat } from './gallop-lead.js';
import { supportFraction } from './gallop.js';
import { walkBeats, walkSupport } from './parade.js';

const ramp = MathUtils.smoothstep;
const arc = (x, y) => Math.exp(-x*x - y*y);

// Cross-sections in metres on the standing mesh. Keep the breast between the
// forelegs, the saddle bed and the inner surfaces of the limbs stationary.
function relief(fore, height, side) {
  const outside = ramp(Math.abs(side), 0.18, 0.29) * ramp(height, 0.62, 0.93)
    * (1 - ramp(height, 1.38, 1.57)) * ramp(Math.abs(fore), 0.12, 0.25);
  if (!outside) return 0;
  const y = height - 1.19;
  if (fore > 0) {
    const blade = fore - 0.49 + 0.46*y;
    const arm = fore - 0.39 - 0.38*y;
    return outside * (0.020 * arc(blade/0.115, (y-0.11)/0.29)
      + 0.017 * arc(arm/0.106, (y+0.14)/0.195)
      - 0.007 * arc((blade+0.145)/0.063, y/0.24));
  }
  const thigh = fore + 0.63 + 0.40*y;
  return outside * (0.025 * arc(thigh/0.145, y/0.275)
    + 0.014 * arc((fore+0.855-0.14*y)/0.092, y/0.29)
    - 0.008 * arc((thigh-0.18)/0.07, (y+0.05)/0.20));
}

// Four independent relative shapes in RH, LH, RF, LF order, shared by the
// field. Each vertex belongs to at most one shape. Transform its authored
// smooth normal by the inverse transpose of the lateral displacement.
export function muscleShapes(geometry, scale, ground) {
  const { position, normal } = geometry.attributes;
  const channels = () => Array.from({length: 4}, () =>
    new BufferAttribute(new Float32Array(position.count * 3), 3));
  const shapes = { position: channels(), normal: channels() };
  const names = ['QuarterRight', 'QuarterLeft', 'ShoulderRight', 'ShoulderLeft'];
  shapes.position.forEach((shape,i) => { shape.name = names[i]; });
  const n = new Vector3(), step = 0.001;
  for (let i = 0; i < position.count; i++) {
    const x = -position.getX(i)*scale, y = (position.getY(i)+ground)*scale, z = position.getZ(i)*scale;
    const amount = relief(x,y,z);
    if (!amount) continue;
    const limb = (x > 0 ? 2 : 0) + (z > 0 ? 1 : 0);
    const sign = Math.sign(z);
    shapes.position[limb].setZ(i, sign * amount / scale);
    const dx = -sign * (relief(x+step,y,z) - relief(x-step,y,z))/(2*step);
    const dy = sign * (relief(x,y+step,z) - relief(x,y-step,z))/(2*step);
    const dz = sign * (relief(x,y,z+step) - relief(x,y,z-step))/(2*step);
    n.fromBufferAttribute(normal,i);
    const nz = n.z / (1 + dz);
    n.set(n.x - dx*nz, n.y - dy*nz, nz).normalize();
    shapes.normal[limb].setXYZ(i, n.x-normal.getX(i), n.y-normal.getY(i), n.z-normal.getZ(i));
  }
  return shapes;
}

export function flexMuscles(influences, phase, weight, short, walking, lead) {
  const support = walking ? walkSupport : supportFraction(short);
  const effort = walking ? 0.32 : weight * (1 - short*0.5);
  for (let foot = 0; foot < 4; foot++) {
    const strike = walking ? walkBeats[foot] : legBeat(foot, lead?.kind ?? 'left', lead?.time ?? phase);
    // Shoulder takes the load early. Hindquarters peak closer to push-off.
    const peak = strike + support * (foot < 2 ? 0.72 : 0.32);
    const pulse = 0.5 + 0.5 * Math.cos((phase - peak) * Math.PI * 2);
    influences[foot] = 0.20 + 0.80 * effort * pulse**(walking ? 1 : 3);
  }
}
