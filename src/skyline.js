import * as THREE from "three";

// One wrapping strip in angular coordinates. Red and green carry coverage
// of the two ridges, blue the built waterfront and alpha its lit windows.
// Keep the silhouettes independent of the light and wet-weather palette.
export function skyline() {
  const width = 4096, height = 144;
  const data = new Uint8Array(width * height * 4);
  let seed = 3912;
  const rand = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  const at = (x, y) => 4 * (y * width + x);
  for (let x = 0; x < width; x++) {
    const a = 2 * Math.PI * x / width;
    const ridge = phase => {
      let h = 0;
      for (const f of [5, 11, 19, 38, 75, 161, 342])
        h += Math.sin(a * f + phase * f) * 94 / f;
      return h;
    };
    const far = 77 + ridge(.91) + rand()*2, near = 51 + ridge(.7) + rand()*3.2;
    for (let y = 0; y < Math.max(far, near); y++) {
      data[at(x,y)] = y < far ? 255 : 0;
      data[at(x,y)+1] = y < near ? 255 : 0;
    }
  }
  for (let x = 0; x < width;) {
    const w = 4 + Math.floor(rand()*12);
    const cluster = Math.pow(.5 + .5 * Math.cos(x * 14 * Math.PI / width - 1.2), 2);
    const h = 4 + Math.floor((.32 + .68*rand()) * (17 + 63*cluster));
    const crown = rand() > .56 ? 4 : 0;
    for (let dx = 0; dx < w && x+dx < width; dx++) {
      const top = h + (dx > 1 && dx < w-2 ? crown : 0);
      for (let y = 0; y < top; y++) {
        const i = at(x+dx,y);
        data[i+2] = dx > w*.68 ? 174 : 244;
        if (dx%2 && y%3 === 0 && y < h-1 && rand() > .53) data[i+3] = 235;
      }
    }
    x += w + Math.floor(rand()*5);
  }
  const map = new THREE.DataTexture(data, width, height);
  map.wrapS = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
