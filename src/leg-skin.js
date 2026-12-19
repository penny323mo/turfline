import { MathUtils, Skeleton, Vector3 } from "three";
import { limbs } from "./gallop.js";

// Paired joints in this rig sit at different heights. Half-angle support bones
// let the skin wrap around each pivot without rotating the feet or changing
// the stride. Work in bind space so replays use exactly the same correction.
export function fitLegJoints(body, scale) {
  const { skinIndex, skinWeight, position } = body.geometry.attributes;
  const bones = body.skeleton.bones.slice();
  const inverses = body.skeleton.boneInverses.slice();
  const toMesh = body.bindMatrix.clone().invert();
  const joints = limbs.map(({ names, front }) => {
    const upper = bones.findIndex(bone => bone.name === names[1]);
    const lower = bones.findIndex(bone => bone.name === names[2]);
    const chest = front ? bones.findIndex(bone =>
      bone.name === (names[0] === "shoulderR_45" ? "breastR_46" : "breastL_40")) : -1;
    const distal = bones[lower];
    const centre = new Vector3().setFromMatrixPosition(inverses[lower].clone().invert()).applyMatrix4(toMesh);
    const support = distal.clone(false);
    support.name = (front ? "Knee_" : "Hock_") + distal.name;
    distal.parent.add(support);
    const index = bones.length;
    bones.push(support);
    inverses.push(inverses[lower].clone());
    return { upper, lower, chest, centre, index, distal, support, rest:distal.quaternion.clone() };
  });
  for (let i=0; i<position.count; i++) {
    const front = position.getX(i) < 0;
    const joint = joints[(front ? 2 : 0) + (position.getZ(i) < 0 ? 0 : 1)];
    const y = scale * (position.getY(i) - joint.centre.y);
    if (y < -.11 || y > (front ? .19 : .22)) continue;
    // Sole, fetlock, stifle and body vertices retain their original weights.
    let limb = 0, anchor = 0;
    for (let j=0; j<4; j++) {
      const index = skinIndex.getComponent(i,j);
      if (index === joint.upper || index === joint.lower) limb += skinWeight.getComponent(i,j);
      if (index === joint.chest) anchor += skinWeight.getComponent(i,j);
    }
    if (limb < .1 || limb + anchor < .99999) continue;
    // Keep the soft breast attachment above the knee but don't pull the
    // crown of the folding joint back toward the saddle.
    anchor *= MathUtils.smoothstep(y, .027, .155);
    const w = MathUtils.smoothstep(Math.abs(y), 0, front ? .076 : .105);
    skinIndex.setXYZW(i, y > 0 ? joint.upper : joint.lower, joint.index, front ? joint.chest : 0, 0);
    skinWeight.setXYZW(i, w*(1-anchor), (1-w)*(1-anchor), anchor, 0);
  }
  body.skeleton = new Skeleton(bones, inverses);
  return () => {
    for (const { distal, support, rest } of joints)
      support.quaternion.copy(rest).slerp(distal.quaternion,.5);
  };
}
