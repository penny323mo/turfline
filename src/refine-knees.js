import { BufferAttribute, Vector3 } from "three";

// Preserve IDs used by the stride solver. Insert two rings in the 54 mm
// gap above each carpus and another in the longer adjoining strip. Only
// split edges crossing the band so the boundary stays watertight.
export function refineKnees(geometry, scale, ground) {
  const src = geometry.attributes, count = src.position.count;
  const height = i => (src.position.getY(i)+ground)*scale;
  const bands = [[.61,3],[.69,2]];
  const extra = [], shared = new Map(), index = [], tri = geometry.index.array;
  function split(a,b,t,n) {
    if (t === n) return b;
    if (a>b) return split(b,a,n-t,n);
    const key = [a,b,t,n].join("/");
    if (!shared.has(key)) shared.set(key,count+extra.push([a,b,t/n])-1);
    return shared.get(key);
  }
  for (let i=0; i<tri.length; i+=3) {
    const v = [tri[i],tri[i+1],tri[i+2]];
    const band = src.position.getX(v[0])<0 && bands.find(([y]) =>
      v.some(j=>height(j)>y) && v.some(j=>height(j)<y));
    if (!band) { index.push(...v); continue; }
    const [y,n] = band;
    const side = v.map(j=>height(j)>y);
    const h = side.findIndex((s,k)=>s!==side[(k+1)%3] && s!==side[(k+2)%3]);
    const a=v[h], b=v[(h+1)%3], c=v[(h+2)%3];
    let u=a,w=a;
    for (let t=1; t<=n; t++) {
      const p=split(a,b,t,n), q=split(a,c,t,n);
      index.push(u,p,q);
      if (t>1) index.push(u,q,w);
      u=p; w=q;
    }
  }
  const result = {};
  for (const [name,attr] of Object.entries(src)) {
    const data = new attr.array.constructor((count+extra.length)*attr.itemSize);
    data.set(attr.array);
    result[name] = new BufferAttribute(data,attr.itemSize);
  }
  const normal = new Vector3();
  extra.forEach(([a,b,t],j) => {
    const i=count+j;
    for (const name of ["position","normal","uv"]) {
      const s=src[name];
      for (let k=0; k<s.itemSize; k++)
        result[name].setComponent(i,k,s.getComponent(a,k)*(1-t)+s.getComponent(b,k)*t);
    }
    normal.fromBufferAttribute(result.normal,i).normalize().toArray(result.normal.array,3*i);
    const weights=new Map();
    for (const [v,blend] of [[a,1-t],[b,t]]) for (let k=0; k<4; k++) {
      const n=src.skinIndex.getComponent(v,k), w=src.skinWeight.getComponent(v,k)*blend;
      if (w) weights.set(n,(weights.get(n)??0)+w);
    }
    // Adjacent rings share at most three influences in this rig.
    if (weights.size>4) throw new Error("Unexpected foreleg skin on Ayan");
    let k=0;
    for (const [n,w] of weights) {
      result.skinIndex.setComponent(i,k,n);
      result.skinWeight.setComponent(i,k++,w);
    }
  });
  for (const [name,attr] of Object.entries(result)) geometry.setAttribute(name,attr);
  geometry.setIndex(index);
}
