import { RAIL_OFFSET } from "./course.js";
import { laneX } from "./data.js";

export const GATE_OPEN_SECONDS = 0.28;
export const gateEdge = RAIL_OFFSET - 0.14;
export const stallPitch = laneX(1) - laneX(0);

// The GLB is scaled differently along the course and across it. Project
// the same pivot and leaf travel on the map, including at partial opening.
const pitch = 0.92;
export const stallUnit = {
  pitch, hinge: 0.40, hingeZ: 1.44, scaleX: stallPitch / pitch, scaleZ: 1.16,
  front: 0.24, rear: -3.25,
};

// Offsets are measured on the course, before the imported 3D unit is mirrored.
export function closedWing(side, count) {
  const inner = laneX(side < 0 ? 0 : count - 1) + side * stallPitch / 2;
  const span = gateEdge - Math.abs(inner), bays = Math.round(span / stallPitch);
  return { inner, span, bays, width: span / bays };
}

export function gateAngle(seconds) {
  const progress = Math.max(0, Math.min(1, seconds / GATE_OPEN_SECONDS));
  return Math.PI / 2 * (1 - (1 - progress) ** 3);
}
