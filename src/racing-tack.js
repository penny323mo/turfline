import * as THREE from "three";

const origin = [0,0,0];
const hide = "#321e19", edge = "#6d4833", brass = "#b49156";

// Cross-sections taken across the Ayan belly in saddle coordinates.
// Front and rear edges have different radii at the same height. The first
// row lies beneath the barrel and the last slips under the number cloth.
const belly = [
  [0,.875,0], [.023,.881,.021], [.049,.896,.046], [.081,.915,.077],
  [.104,.926,.099], [.146,.943,.142], [.194,.974,.189], [.212,1.005,.206],
  [.227,1.032,.22], [.243,1.071,.23], [.252,1.098,.238], [.263,1.13,.25],
  [.273,1.155,.256], [.281,1.185,.265], [.288,1.211,.269], [.293,1.25,.273],
  [.285,1.289,.269], [.255,1.337,.246],
];

export function fitGirth(shape) {
  const pos=[], colours=[], faces=[];
  const profile = [
    [0,-.021,"#291f19"], [0,0,"#554134"], [.035,.004,"#beac92"], [.079,.004,"#e3d3ba"],
    [.10,.008,edge], [.14,.009,hide], [.20,.008,"#624335"],
    [.44,.006,"#331e16"], [.5,.006,hide], [.78,.008,"#674836"],
    [.85,.009,hide], [.9,.007,edge], [.92,.004,"#e6d2ad"], [1,0,"#6c564a"], [1,-.021,"#291f19"],
  ];
  const n = profile.length;
  for (const sign of [-1,1]) for (const [i,[rear,h,front]] of belly.entries()) {
    for (const [j,[t,rise,colour]] of profile.entries()) {
      const u=THREE.MathUtils.smoothstep(h,.88,1.03);
      const x=THREE.MathUtils.lerp(rear,front,t)+u*rise;
      const y=h-(1-u)*rise;
      const v=pos.length/3;
      pos.push(sign*x,y,.078+t*.102);
      const shade= .48+.43*u-.26*THREE.MathUtils.smoothstep(y,1.19,1.275);
      new THREE.Color(colour).multiplyScalar(shade).toArray(colours,v*3);
      if (!i || !j) continue;
      if (sign>0) faces.push(v-n-1,v-1,v-n, v-n,v-1,v);
      else faces.push(v-n-1,v-n,v-1, v-n,v,v-1);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute("color",new THREE.Float32BufferAttribute(colours,3));
  g.setIndex(faces);
  g.computeVertexNormals();
  shape.put(g,"#ffffff",origin);
}

function pipe(shape,points,r,colour) {
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
  shape.put(new THREE.TubeGeometry(curve,points.length*2,r,7,false),colour,origin);
}

// The tread sits under the ball of the foot. The toe extends through the
// iron and the heel stays behind it. Keep the leather on the outside of
// the number cloth until it passes under the rider's knee.
export function fitIrons(shape,legs,sign) {
  const p=(x,y,z)=>[sign*x,y,z];
  const rail=[p(.249,1.045,.039),p(.246,1.102,.052),p(.268,1.157,.072),
    p(.315,1.174,.078),p(.365,1.159,.072),p(.384,1.112,.053),p(.38,1.045,.039)];
  pipe(shape,rail,.0078,"#baab94");
  shape.put(new THREE.BoxGeometry(.148,.013,.058),brass,p(.315,1.042,.039));
  shape.put(new THREE.BoxGeometry(.134,.007,.05),"#302a25",p(.315,1.05,.039));
  const leather=[p(.263,1.556,.062),p(.325,1.442,.057),p(.339,1.313,.056),p(.33,1.186,.084)];
  pipe(shape,leather,.0125,hide);
  pipe(shape,leather.map(([x,y,z])=>[x+sign*.009,y,z-.006]),.003,edge);
  shape.put(new THREE.BoxGeometry(.041,.022,.018),brass,p(.328,1.18,.082));

  // Welt, tread and heel share the same mesh and lift curve as the boot.
  legs.joint(p(.314,1.104,.004),[.058,.049,.117],"#2c2421");
  legs.joint(p(.314,1.071,.005),[.061,.013,.122],"#5a3d2d");
  legs.joint(p(.314,1.062,.005),[.06,.011,.122],"#1c1715");
  legs.put(new THREE.BoxGeometry(.084,.024,.059),"#211b19",p(.314,1.052,-.069));
  pipe(legs,[p(.37,1.332,.139),p(.365,1.24,.055),p(.352,1.133,-.044)],.004,"#675043");
  legs.limb(p(.305,1.335,.135),p(.305,1.33,.13),.074,.073,"#a07449");
}
