import * as THREE from "three";
import { horses } from "./data.js";

export const span = 36;
const tau = 2*Math.PI;
const shirts = [0x304758,0xa49573,0x182c37,0x7c3d30,0x9dabaa,0x232731,0xa08768,0x465761,0x557870,0xe2dfd4,0x635863,0xaca49d];
const complexions = [0xba805c,0x9c6346,0x805336,0xe2a879,0xe9b892];
const haircuts = [0x30221c,0x624433,0x272525,0x121719,0x443634,0x857e70];

// All figures, props and barriers in a section share one indexed draw.
// Position the hands, printed cards and flags in the same shoulder space.
export function terrace(seed) {
  const rand = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296);
  const pick = choices => choices[Math.floor(rand()*choices.length)];
  const positions=[], colors=[], pivots=[], phases=[], faces=[];
  const tint = new THREE.Color();
  let x=0, y=0, z=0, action=0, phase=-1, shade=1;
  function vertex(dx,dy,dz,color,light=1) {
    positions.push(x+dx,y+dy,z+dz);
    tint.set(color).multiplyScalar(light*shade);
    colors.push(tint.r,tint.g,tint.b);
    pivots.push(x,y,z,action);
    phases.push(phase);
    return positions.length/3-1;
  }
  function join(a,b,n) {
    if (a===undefined) return;
    for (let j=0; j<n; j++) {
      const k=(j+1)%n;
      faces.push(a+j,b+j,a+k,a+k,b+j,b+k);
    }
  }
  function ring(dx,dy,dz,w,d,color,light,prev,n=7) {
    const base=positions.length/3;
    for (let j=0; j<n; j++) {
      const a=j*tau/n;
      vertex(dx+w*Math.cos(a),dy,dz+d*Math.sin(a),color,light*(.79+.37*Math.cos(a-.68)));
    }
    join(prev,base,n);
    return base;
  }
  function panel(dx,y0,y1,z0,z1,color,light=1) {
    const start=vertex(dx,y0,z0,color,light*.64);
    vertex(dx,y0,z1,color,light*.64);
    vertex(dx,y1,z0,color,light);
    vertex(dx,y1,z1,color,light);
    faces.push(start,start+1,start+2,start+1,start+3,start+2);
  }
  function shadow(x,y,z,w,d,color,gain) {
    const v=vertex(x,y-d,z,color,gain*.91);
    vertex(x-.011,y,z-w,color,gain);
    vertex(x+.005,y+d,z,color,gain*1.11);
    vertex(x-.011,y,z+w,color,gain);
    faces.push(v,v+1,v+2,v,v+2,v+3);
  }
  // Orient each sleeve cross-section across the upper arm, elbow, and wrist.
  const along = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
  function sleeve(points) {
    let prev;
    for (let i=0; i<points.length; i++) {
      const [dx,dy,dz,r,color,light] = points[i];
      const a=points[Math.max(i-1,0)], b=points[Math.min(i+1,points.length-1)];
      along.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
      side.set(-along.y,along.x,0).normalize();
      up.crossVectors(along,side);
      const start=positions.length/3;
      for (let j=0; j<5; j++) {
        const c=Math.cos(tau*j/5), s=Math.sin(tau*j/5);
        const nx=c*side.x+s*up.x, ny=c*side.y+s*up.y;
        vertex(dx+r*nx,dy+r*ny,dz+r*s*up.z,color,light*(.8+.2*ny+.18*nx));
      }
      join(prev,start,5);
      prev=start;
    }
  }
  function figure(row,seat) {
    z=(seat-27)*.644+(rand()-.5)*.115+row*.23;
    if (Math.abs(z)<.64 || rand()<.10) return;
    const pose=rand(), filming=pose<.17, reading=pose<.29 && !filming;
    const clap=pose>=.29 && pose<.54, upOne=pose>=.54 && pose<.75;
    const upBoth=pose>.895, flag=upOne && rand()<.30;
    const hand=rand()<.5 ? 1 : -1;
    const jacket=rand()<.36, shirt=pick(shirts), hair=pick(haircuts), skin=pick(complexions);
    const hat=rand()<.27, accent=pick(horses).color, cap=hat ? pick([accent,shirt,0xdacbbb]) : hair;
    const glasses=rand()<.34, fringe=!hat && rand()<.28, width=.165+rand()*.053;
    const lean=(pose>=.75 && !upBoth) ? .105 : rand()*.055;
    const turn=(rand()-.5)*.126;
    x=-21.68-.72*row+rand()*.129;
    y=1.24+.33*row+rand()*.315-(lean>.09 ? .13 : 0);
    phase=rand()*tau; shade=(.86+rand()*.26)*(row ? .67 : 1); action=0;
    const hip=ring(-.07,.38-y,0,.12,width*.8,0x272935,.29);
    const belt=ring(-.055,-.39,0,.135,width*.87,shirt,.49,hip);
    const chest=ring(-.018,-.167,0,.156,width,shirt,.88,belt);
    const shoulders=ring(0,-.046,0,.138,width*1.12,shirt,1,chest);
    const collar=ring(lean*.4,.015,turn*.23,.097,.126,shirt,.87,shoulders);
    const neck=ring(lean,.073,turn*.35,.066,.067,skin,.49,collar);
    if (jacket || phase<1.8) {
      const edge=jacket ? 0xe5dfcc : shirt;
      const v=vertex(.136,jacket ? -.26 : -.101,0,edge,jacket ? .49 : .25);
      vertex(.146,.01,-.067,edge,1.13); vertex(.146,.01,.067,edge,.91);
      faces.push(v,v+1,v+2);
      if (jacket) {
        const tie=vertex(.148,-.224,0,0x26262c);
        vertex(.153,-.012,-.014,accent,.73); vertex(.153,-.012,.014,accent,.93);
        faces.push(tie,tie+1,tie+2);
        for (const sign of [-1,1]) {
          const lapel=vertex(.141,-.238,0,shirt,.48);
          vertex(.144,.002,sign*.062,shirt,.97);
          vertex(.146,-.071,sign*.102,shirt,1.38);
          faces.push(lapel,lapel+1,lapel+2);
        }
      }
    } else if (phase>4.7) {
      panel(.143,-.119,-.085,-.098,-.042,0xe7ddc8,.84);
    }
    const forward=.043+lean;
    const beard=!fringe && phase>4.34 ? hair : skin;
    const chin=ring(forward+.011,.079,turn,.067,.061,beard,.56,neck);
    const cheek=ring(forward,.144,turn,.114,.103,skin,.94,chin);
    const brow=ring(forward,.203,turn,.118,.107,skin,hat ? .52 : .7,cheek);
    const hairline=ring(lean+.014,.245,turn,.128,.111,cap,.52,brow);
    const crown=ring(lean-.009,.296,turn,.105,.104,cap,1.03,hairline);
    ring(lean-.017,.334,turn,.002,.002,cap,1.2,crown);
    if (hat) {
      const brim=ring(forward+.061,.229,turn,.13,.125,cap,.52);
      ring(forward+.061,.253,turn,.111,.114,cap,1.22,brim);
    } else if (fringe) {
      const n=ring(lean-.045,-.059,turn,.07,.133,hair,.61);
      ring(lean-.052,.23,turn,.108,.13,hair,.9,n);
    }
    // Small areas of contrast stay legible at the actual 10–25 px face size.
    for (const sign of [-1,1]) {
      const j=vertex(lean+.036,.227,turn+.115*sign,hair,.55);
      vertex(lean+.058,.108,turn+.103*sign,hair,.4);
      vertex(forward+.075,.218,turn+.092*sign,hair,.99);
      faces.push(j,j+1,j+2);
      const dz=turn+sign*.044;
      if (glasses) shadow(forward+.119,.184,dz,.046,.031,0x25292f,.86);
      else shadow(forward+.114,.18,dz,.033,.014,0x6b4632,.74);
    }
    if (glasses) panel(forward+.123,.181,.19,turn-.023,turn+.023,hair,.4);
    const mouth=clap || upBoth || upOne;
    if (!filming) {
      shadow(forward+.118,.149,turn,.016,.032,skin,1.08);
      shadow(forward+.109,.114,turn,.033,mouth ? .021 : .009,0x804538,.65);
    }
    for (const dir of [-1,1]) {
      const lift=upBoth || (upOne && dir===hand), pennant=flag && dir===hand;
      action=dir*(lift ? (pennant ? 2 : 1) : clap ? 3 : 0);
      const ex=.09+lean, ez=dir*(width+.053), ey=filming ? -.111 : -.233;
      let hx=.372+lean, hy=-.353, hz=dir*width;
      if (lift) { hx=.436; hy=-.12; hz+=dir*(.026+rand()*.104); }
      if (clap) { hy=-.024; hz=dir*.045; }
      if (filming) { hx=.36+lean; hy=.135; hz=dir*.072; }
      if (reading) { hy=-.112; hz=dir*.11; }
      const elbow=jacket || phase<1.1 ? shirt : skin;
      sleeve([
        [0,-.011,dir*(width-.02),.068,shirt,1.2],
        [ex*.73,ey*.7,ez,.067,shirt,.87],
        [ex,ey,ez,.052,elbow,.69],
        [ex*.24+hx*.76,ey*.24+hy*.76,ez*.24+hz*.76,.037,elbow,.81],
        [hx,hy,hz,.05,skin,1],
        [hx+.032,hy+.017,hz,.018,skin,1.05],
      ]);
      if (pennant) {
        // The stick starts inside the fist. It lies along the arm before
        // the shoulder rotates towards the head.
        const root=hx-.025;
        const start=vertex(root,hy-.013,hz,0x80694b);
        vertex(hx+.495,hy-.013,hz,0xbfa984);
        vertex(hx+.495,hy+.013,hz,0xdac695);
        vertex(root,hy+.013,hz,0x80694b);
        faces.push(start,start+1,start+2,start,start+2,start+3);
        const tip=vertex(hx+.474,hy,hz,accent,1.21);
        vertex(hx+.249,hy,hz,accent,.7);
        vertex(hx+.381,hy+.046,hz+dir*.382,accent,1.1);
        faces.push(tip,tip+1,tip+2);
      }
    }
    action=0;
    if (filming) {
      panel(lean+.383,.102,.192,-.078,.078,0x151b21);
      panel(lean+.384,.152,.177,.029,.054,0xa7b9bd,.92);
    } else if (reading) {
      panel(lean+.388,-.165,-.023,-.11,.11,0xd2cdbc);
      panel(lean+.389,-.076,-.053,-.09,.063,shirt,.79);
    }
  }
  for (let row=0;row<2;row++) for (let i=0;i<55;i++) figure(row,i);
  x=y=z=action=0; phase=-1; shade=1;
  const end=span/2;
  panel(-21.11,.03,.71,-end,end,0x193b33);
  panel(-21.102,.71,.759,-end,end,0x61756c);
  panel(-21.095,.759,.783,-end,end,0xbdc7b9);
  panel(-21.082,.943,1.004,-end,end,0x8f9b90);
  panel(-21.079,1.004,1.032,-end,end,0xe6e1ce);
  for (let i=-end+1.5;i<end;i+=3) {
    panel(-21.09,.03,.74,i-.032,i+.032,0x143329);
    panel(-21.093,.74,.975,i-.025,i+.025,0xd5cfb9);
  }
  const geo=new THREE.BufferGeometry();
  geo.setIndex(faces);
  geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute("pivot",new THREE.Float32BufferAttribute(pivots,4));
  geo.setAttribute("phase",new THREE.Float32BufferAttribute(phases,1));
  geo.computeBoundingBox();
  geo.boundingBox.expandByScalar(1.4);
  geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
  return geo;
}
