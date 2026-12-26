import { MathUtils, Skeleton, Vector3 } from "three";
import { limbs } from "./gallop.js";

// Paired joints in this rig sit at different heights. Half-angle support bones
// let the skin wrap around each pivot without rotating the feet or changing
// the stride. Work in bind space so replays use exactly the same correction.
export function fitLegJoints(body, scale, ground) {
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
    return { thigh: bones.findIndex(bone => bone.name === names[0]), upper, lower, chest, centre, index, distal, support, rest:distal.quaternion.clone() };
  });
  const pelvis = bones.findIndex(bone => bone.name === "pelvis_62");
  for (let i=0; i<position.count; i++) {
    const front = position.getX(i) < 0;
    const joint = joints[(front ? 2 : 0) + (position.getZ(i) < 0 ? 0 : 1)];
    const y = scale * (position.getY(i) - joint.centre.y);
    if (!front) {
      // Ease the inside of the thigh into the pelvis. Save the strongest
      // unrelated influence in the fourth slot and normalise the result.
      const h = scale * (position.getY(i) + ground);
      const z = scale * Math.abs(position.getZ(i));
      const amount = .86 * MathUtils.smoothstep(h, .79, 1.11) * (1 - MathUtils.smoothstep(h, 1.12, 1.39)) *
        (1 - .55 * MathUtils.smoothstep(z, .015, .23));
      if (amount) {
        let thigh = 0, shin = 0, base = 0, other = 0, keep = 0;
        for (let j=0; j<4; j++) {
          const bone = skinIndex.getComponent(i,j), weight = skinWeight.getComponent(i,j);
          if (bone === joint.thigh) thigh += weight;
          else if (bone === joint.upper) shin += weight;
          else if (bone === pelvis) base += weight;
          else if (weight > keep) { other = bone; keep = weight; }
        }
        if (thigh + shin > 0) {
          const total = base + thigh + shin + keep;
          skinIndex.setXYZW(i, joint.thigh, joint.upper, pelvis, other);
          skinWeight.setXYZW(i, thigh*(1-amount)/total, shin*(1-amount)/total,
            (base + (thigh+shin)*amount)/total, keep/total);
          continue;
        }
      }
    }
    if (y < (front ? -.135 : -.11) || y > (front ? .25 : .22)) continue;
    // The carpus needs a longer transition up the forearm than down the cannon.
    let limb = 0, anchor = 0;
    for (let j=0; j<4; j++) {
      const index = skinIndex.getComponent(i,j);
      if (index === joint.upper || index === joint.lower) limb += skinWeight.getComponent(i,j);
      if (index === joint.chest) anchor += skinWeight.getComponent(i,j);
    }
    if (limb < .1 || limb + anchor < .99999) continue;
    // Keep the soft breast attachment above the knee but don't pull the
    // crown of the folding joint back toward the saddle.
    anchor *= MathUtils.smoothstep(y, 0.02, 0.16);
    const w = front ? Math.min(1, Math.abs(y) / (y < 0 ? .135 : 0.25)) : MathUtils.smoothstep(Math.abs(y), 0, .105);
    skinIndex.setXYZW(i, y > 0 ? joint.upper : joint.lower, joint.index, front ? joint.chest : 0, 0);
    skinWeight.setXYZW(i, w*(1-anchor), (1-w)*(1-anchor), anchor, 0);
  }
  body.skeleton = new Skeleton(bones, inverses);
  return () => {
    for (const { distal, support, rest } of joints)
      support.quaternion.copy(rest).slerp(distal.quaternion,.5);
  };
}
