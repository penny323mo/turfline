import { MathUtils, Skeleton, Vector3 } from "three";
import { limbs } from "./gallop.js";

// The hocks of this rig sit at different heights. Half-angle support bones
// let the skin wrap around each pivot without rotating the feet or changing
// the stride. Work in bind space so the same correction holds on a replay.
export function fitHocks(body, scale) {
  const { skinIndex, skinWeight, position } = body.geometry.attributes;
  const bones = body.skeleton.bones.slice();
  const inverses = body.skeleton.boneInverses.slice();
  const toMesh = body.bindMatrix.clone().invert();
  const joints = limbs.filter(leg => !leg.front).map(({ names }) => {
    const upper = bones.findIndex(bone => bone.name === names[1]);
    const lower = bones.findIndex(bone => bone.name === names[2]);
    const foot = bones[lower];
    const centre = new Vector3().setFromMatrixPosition(inverses[lower].clone().invert()).applyMatrix4(toMesh);
    const support = foot.clone(false);
    support.name = "Hock_" + foot.name;
    foot.parent.add(support);
    const index = bones.length;
    bones.push(support);
    inverses.push(inverses[lower].clone());
    return { upper, lower, centre, index, foot, support, rest:foot.quaternion.clone() };
  });
  for (let i=0; i<position.count; i++) {
    const joint = joints[position.getZ(i) < 0 ? 0 : 1];
    const y = scale * (position.getY(i) - joint.centre.y);
    if (y < -.11 || y > .22) continue;
    // Sole, fetlock, stifle and body vertices retain their original weights.
    let limb = 0;
    for (let j=0; j<4; j++) {
      const index = skinIndex.getComponent(i,j);
      if (index === joint.upper || index === joint.lower) limb += skinWeight.getComponent(i,j);
    }
    if (limb < .99999) continue;
    const w = MathUtils.smoothstep(Math.abs(y), 0, .105);
    skinIndex.setXYZW(i, y > 0 ? joint.upper : joint.lower, joint.index, 0, 0);
    skinWeight.setXYZW(i, w, 1-w, 0, 0);
  }
  body.skeleton = new Skeleton(bones, inverses);
  return () => {
    for (const { foot, support, rest } of joints)
      support.quaternion.copy(rest).slerp(foot.quaternion,.5);
  };
}
