import * as THREE from "three";
import { crowdLevel } from "./grandstand.js";
import { LENGTH } from "./course.js";
import { horses } from "./data.js";

const span = 36, tau = 2*Math.PI;

// Use race coordinates, including in a paused replay. The audio mix supplies
// the reaction to a close finish; each section responds as the field passes.
export function crowdCue(frame, target) {
  if (!frame || frame.t < 0) return target.set(0,0,0);
  const winner = frame.plan[frame.order[0]].finish;
  return target.set(Math.min(frame.t,winner+6), Math.max(...frame.ds),
    Math.min(1,1.75*crowdLevel(frame,winner)));
}

function terrace(seed) {
  const rand = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296);
  const pick = choices => choices[Math.floor(rand()*choices.length)];
  const positions=[], colors=[], pivots=[], faces=[];
  const tint = new THREE.Color();
  let shoulder, centre, arm, phase;
  function vertex(x,y,z,color,shade=1) {
    positions.push(x,y,z);
    tint.set(color).multiplyScalar(shade);
    colors.push(tint.r,tint.g,tint.b);
    pivots.push(shoulder,centre,arm,phase);
    return positions.length/3-1;
  }
  // Rounded sections have baked shading. Arms rotate around the shoulder
  // without needing a separate skinned mesh or animation mixer per person.
  function ring(x,y,z,w,d,color,light,prev,n=6) {
    const base=positions.length/3;
    for (let j=0; j<n; j++) {
      const a=j*tau/n;
      vertex(x+w*Math.cos(a),y,z+d*Math.sin(a),color,light*(.86+.24*Math.cos(a-.8)));
      if (prev === undefined) continue;
      const next=(j+1)%n;
      faces.push(prev+j,base+j,prev+next,prev+next,base+j,base+next);
    }
    return base;
  }
  function fascia(x,y0,y1,colour) {
    const i=vertex(x,y0,-span/2,colour,.48);
    vertex(x,y0,span/2,colour,.48);
    vertex(x,y1,-span/2,colour);
    vertex(x,y1,span/2,colour);
    faces.push(i,i+1,i+2,i+1,i+3,i+2);
  }
  const outfits = [0x405e6b,0xefe3c8,0x29414d,0x934a3b,0xb6c2bd,0x1e303c,0xcfa875,0x556366,0x67877f,0xebece2];
  for (let row=0; row<2; row++) for (let i=0; i<55; i++) {
    const z=(i-27)*.644 + (rand()-.5)*.14 + row*.22;
    if (Math.abs(z)<.77 || rand()<.12) continue;
    const x=-21.47-.76*row+rand()*.16;
    const y=1.35+.23*row+rand()*.21;
    const shirt=pick(outfits), hair=pick([0x392d24,0x735343,0x282626,0x181d20,0x574939]);
    const skin=pick([0xc48968,0xb27451,0x80563f,0xe2ad89,0xf0c8ab]);
    const colour=pick(horses).color, hat=rand()<.34;
    shoulder=y; centre=z; arm=0; phase=rand()*tau;
    const waist=ring(x,.37,z,.15,.19,0x263136,.5);
    const belt=ring(x,y-.38,z,.16,.19,shirt,.55,waist);
    const chest=ring(x+.038,y-.06,z,.155,.24,shirt,.97,belt);
    const collar=ring(x+.045,y+.04,z,.10,.12,shirt,1.16,chest);
    const jaw=ring(x+.09,y+.1,z,.105,.095,skin,.77,collar);
    const cheek=ring(x+.094,y+.178,z,.122,.113,skin,.99,jaw);
    const eye=ring(x+.094,y+.211,z,.127,.114,rand()<.32?hair:skin,.65,cheek);
    const cap=ring(x+.06,y+.233,z,hat ? .178 : .13,.119,hat?colour:hair,.86,eye);
    const crown=ring(x+.055,y+.305,z,.105,.097,hat?colour:hair,1.2,cap);
    ring(x+.05,y+.335,z,.005,.005,hat?colour:hair,1.18,crown);
    for (const side of [-1,1]) {
      const flag=side>0 && rand()<.12;
      arm=flag ? 2 : side;
      centre=z+side*.19;
      const root=ring(x,y-.073,centre,.074,.082,shirt,.74,undefined,4);
      const elbow=ring(x+.04,y+.205,centre+side*.09,.056,.059,shirt,1,root,4);
      const wrist=ring(x+.17,y+.452,centre+.03*side,.037,.038,skin,.94,elbow,4);
      ring(x+.20,y+.54,centre+.02*side,.025,.029,skin,1.16,wrist,4);
      if (flag) {
        // A short fabric pennant in one of the six sets of racing colours.
        const stem=ring(x+.18,y+.48,centre+.03,.012,.012,0xd4baa1,.95,undefined,3);
        ring(x+.18,y+1.08,centre+.03,.012,.012,0xd4baa1,1,stem,3);
        const start=vertex(x+.18,y+1.08,centre+.03,colour,1.2);
        vertex(x+.18,y+.78,centre+.03,colour,.78);
        vertex(x+.09,y+.88,centre+.61,colour,1.25);
        faces.push(start,start+1,start+2);
      }
    }
  }
  shoulder=centre=arm=phase=0;
  fascia(-21.08,.03,.85,0x22443d);
  fascia(-21.07,.85,.93,0xeee7cf);
  const geo=new THREE.BufferGeometry();
  geo.setIndex(faces);
  geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute("pivot",new THREE.Float32BufferAttribute(pivots,4));
  geo.computeBoundingBox();
  geo.boundingBox.expandByScalar(1.4);
  geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
  return geo;
}

export function addSpectators(group, oval) {
  const cue={value:new THREE.Vector3()};
  const material = new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,color:0xd9dbdc});
  material.onBeforeCompile = shader => {
    shader.uniforms.crowd=cue;
    shader.vertexShader="uniform vec3 crowd;\nattribute vec4 pivot;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      float dz = modelMatrix[3].z + pivot.y - crowd.y;
      float rush = (1.0-smoothstep(10.0,63.0,abs(dz-9.0))) * smoothstep(0.0,0.14,crowd.z);
      float cheer = min(1.0, crowd.z*0.55 + rush*0.78);
      float beat = crowd.x * (4.2+0.46*pivot.w) + pivot.w*3.0;
      if (abs(pivot.z)>0.5) {
        bool flag = pivot.z > 1.5;
        float raise = smoothstep(0.13,0.92,cheer+0.31*sin(pivot.w*2.0+pivot.z));
        float angle = (flag ? 0.32 : 2.32-raise*2.08) + (0.065+0.31*cheer)*sin(beat + pivot.z);
        float c=cos(angle), s=sin(angle)*sign(pivot.z);
        transformed.yz = pivot.xy + mat2(c,s,-s,c)*(position.yz-pivot.xy);
        if (flag && position.z-pivot.y>0.5) {
          transformed.x += sin(beat*1.75)*0.12;
          transformed.y += cos(beat*1.75)*0.055;
        }
      }
      if (pivot.x>0.0) {
        float reach = smoothstep(0.45,1.35,position.y);
        transformed.y += reach*cheer*(0.09+0.072*sin(beat));
        transformed.z += reach*(0.03+0.048*cheer)*sin(beat*0.43);
      }
    `);
  };
  const sections = [319,713,975].map(terrace);
  for (let i=0; i<10; i++) {
    const centre=LENGTH+span*(1.5-i);
    if (centre-span/2 < oval.near) break;
    const section = new THREE.Mesh(sections[i%sections.length], material);
    section.name = "Home straight terrace";
    section.position.z = centre;
    group.add(section);
  }
  return frame => crowdCue(frame,cue.value);
}
