export const LENGTH = 1200;
export const RAIL_OFFSET = 11;

function venue(id, name, straight, radius) {
  const near = LENGTH - straight;
  const bendEntry = near - Math.PI * radius;
  // Leave room on the back straight for the 1,400 m stalls and vehicle.
  const far = Math.max(LENGTH + 144, near + bendEntry + 260);
  return { id, name, near, far, radius, bendEntry, straight };
}

export const raceOval = venue("valley", "翠谷馬場", 480, 120);
export const bayOval = venue("bay", "銀灣馬場", 320, 90);
export const studioOval = { near: -30, far: 1230, radius: 60 };
export const bendExit = raceOval.near;
export const bendEntry = raceOval.bendEntry;

export const courseOval = entry => entry?.venue === "bay" ? bayOval : raceOval;
export const venueForRace = number => number % 2 === 0 ? bayOval.id : raceOval.id;

// All trips share the same winning post. Existing cards and plans start at zero.
export const courseLength = entry => entry.metres ?? LENGTH;
export const courseStart = entry => LENGTH - courseLength(entry);

// Official race distance follows the centreline. Positive offsets are on
// the outside of the right-hand bend and travel farther around it.
export function coursePoint(distance, offset = 0, oval = raceOval) {
  const { radius, near, bendEntry } = oval;
  if (distance <= bendEntry)
    return { x: -2 * radius - offset, z: near + bendEntry - distance, heading: Math.PI };
  if (distance >= near) return { x: offset, z: distance, heading: 0 };
  const angle = (distance - bendEntry) / radius;
  return {
    x: -radius - (radius + offset) * Math.cos(angle),
    z: near - (radius + offset) * Math.sin(angle),
    heading: Math.PI - angle,
  };
}

export function laneTravel(distance, offset, oval = raceOval) {
  const arc = Math.max(0, Math.min(distance - oval.bendEntry, oval.near - oval.bendEntry));
  return distance + offset * arc / oval.radius;
}

export function bendLean(distance, speed, offset, oval = raceOval) {
  const t = Math.max(0, Math.min(1, (distance - oval.bendEntry) / 24, (oval.near - distance) / 24));
  const angularSpeed = speed / oval.radius;
  const acceleration = angularSpeed * angularSpeed * (oval.radius + offset);
  return t * t * (3 - 2 * t) * Math.atan(acceleration / 9.81);
}
