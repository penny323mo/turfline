import * as THREE from "three";

const black = "#141922", ivory = "#fff4df";
const origin = [0,0,0];

// Profiles run from the chin towards the crown, in the same local metres
// as the collar. Weld each ring around the back to avoid a lighting seam.
function shell(rows, segments, sample) {
  const positions = [], colors = [], indices = [];
  for (let i=0; i<rows.length; i++) for (let j=0; j<segments; j++) {
    const a = j*2*Math.PI/segments;
    const [x,y,z,c] = sample(rows[i],Math.sin(a),Math.cos(a),i);
    positions.push(x,y,z);
    colors.push(c.r,c.g,c.b);
    if (!i) continue;
    const v=(i-1)*segments+j, next=(i-1)*segments+(j+1)%segments;
    indices.push(v,next,v+segments,next,next+segments,v+segments);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function fitHelmet(jacket, spec, skin) {
  const trim = spec.number === 3 || spec.number === 6 ? "#16243c" : ivory;
  jacket.limb([0,2.064,.247],[0,2.173,.337],.067,.065,skin);
  // Narrow the jaw below the cheeks and bring the nose forward independently
  // of the forehead. The helmet and goggles cast a soft shade over the brow.
  const face = shell([
    [2.109,.003,.413,.004], [2.112,.034,.413,.029], [2.121,.052,.397,.058],
    [2.135,.064,.382,.076], [2.145,.07,.374,.085], [2.151,.072,.37,.091],
    [2.158,.074,.366,.094], [2.17,.079,.361,.098,.008],
    [2.177,.082,.36,.099,.028], [2.184,.085,.36,.10,.03],
    [2.196,.089,.36,.101,.018], [2.208,.09,.36,.101,.013],
    [2.226,.09,.36,.104], [2.25,.086,.356,.101], [2.275,.074,.349,.09],
  ],48,([y,w,z,d,nose=0],x,f)=>{
    const jaw = THREE.MathUtils.smoothstep(y,2.125,2.167);
    const cheek = Math.exp(-(((y-2.188)/.016)**2 + ((Math.abs(x)-.68)/.25)**2));
    const light = (0.63+0.37*jaw+0.12*cheek)*(1-0.46*THREE.MathUtils.smoothstep(y,2.182,2.213));
    return [x*(w+.003*cheek),y,z+f*d+nose*Math.max(f,0)**55,new THREE.Color(skin).multiplyScalar(light)];
  });
  jacket.put(face,"#ffffff",origin);
  jacket.joint([0,2.149,.46],[.026,.003,.004],"#733e32");
  jacket.joint([0,2.144,.459],[.018,.003,.004],"#b36b55");
  const crown = shell([
    [2.207,.102,.346,.106],[2.223,.11,.347,.114],[2.227,.115,.347,.119],
    [2.24,.117,.347,.123],[2.258,.117,.347,.126],[2.282,.111,.347,.121],
    [2.309,.096,.347,.104],[2.333,.069,.347,.078],[2.346,.038,.347,.044],[2.351,.001,.347,.001],
  ],64,([y,w,z,d],x,f,i)=>{
    const stripe = Math.abs(x*w);
    const color = i<2 ? black : i===2 || stripe<.022 ? trim : spec.color;
    const highlight = .85 + .18*Math.abs(f) + .13*x;
    return [x*w,y+.19*d*f,z+d*f,new THREE.Color(color).multiplyScalar(highlight)];
  });
  jacket.put(crown,"#ffffff",origin);
  jacket.joint([0,2.351,.347],[.018,.009,.018],trim);
  jacket.joint([0,2.255,.446],[.106,.009,.089],black);
  jacket.joint([0,2.261,.446],[.105,.008,.087],spec.color);
  for (const side of [-1,1]) {
    const at = (x,y,z) => [side*x,y,z];
    jacket.joint(at(.012,2.175,.471),[.006,.003,.005],"#764a37");
    jacket.joint(at(.086,2.183,.342),[.014,.026,.017],skin);
    jacket.joint(at(.098,2.184,.343),[.004,.015,.009],"#99583f");
    // A flat strap forks around the ear and meets a buckle below the jaw.
    const buckle = at(.076,2.153,.381);
    jacket.limb(at(.102,2.217,.296),buckle,.006,.005,black);
    jacket.limb(at(.098,2.213,.389),buckle,.007,.007,black);
    jacket.limb(buckle,at(.026,2.105,.401),.007,.006,black);
    jacket.joint(buckle,[.009,.011,.009],"#725743");
    jacket.limb(at(.105,2.209,.305),at(.094,2.213,.419),.013,.014,black);
    jacket.limb(at(.116,2.209,.323),at(.112,2.211,.377),.004,.004,trim);
    // Curved, close-fitting goggles with the horizon reflected in each lens.
    const glass = shell([
      [-.031,.008,.01,black],[-.026,.041,.02,black],[-.021,.049,.026,"#384653"],
      [-.016,.05,.029,"#111824"],[-.001,.052,.03,"#263242"],
      [.005,.052,.03,"#76acc1"],[.013,.05,.029,"#41697f"],[.019,.047,.025,"#244156"],
      [.024,.043,.022,black],[.029,.022,.01,black],
    ],32,([h,w,d,c],x,f)=>[x*w,h,d*f,new THREE.Color(c).multiplyScalar(.75+.25*f)]);
    const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),side*.48);
    jacket.put(glass,"#ffffff",at(.053,2.211,.446),rotation);
  }
}
