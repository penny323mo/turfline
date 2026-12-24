import * as THREE from "three";
import { LENGTH, RAIL_OFFSET } from "./course.js";
import { sectors } from "./pursuit.js";

// Both courses have at least 320 m of home straight. The chalk and the
// distance boards share the station used to adjudicate each comparison.
export function pursuitMarkers() {
  const group = new THREE.Group();
  const chalk = new THREE.MeshLambertMaterial({ color:0xfffae5, transparent:true, opacity:.76 });
  const band = new THREE.PlaneGeometry(RAIL_OFFSET * 2, .17).rotateX(-Math.PI/2);
  const support = new THREE.BoxGeometry(.13,3.8,.13);
  const steel = new THREE.MeshLambertMaterial({ color:0xebeeda });
  const face = new THREE.PlaneGeometry(2.55,1.34);
  for (const metres of sectors) {
    if (!metres) continue;
    const z = LENGTH - metres;
    const line = new THREE.Mesh(band, chalk);
    line.position.set(0, .006, z);
    line.receiveShadow = true;
    group.add(line);
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#e4ff86";
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = "#082025";
    ctx.fillRect(9, 9, 494, 238);
    ctx.fillStyle = "#e4ff86";
    for (let x=40; x<485; x+=24) ctx.fillRect(x, 26, 14, 10);
    ctx.font = "italic 900 184px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(metres), 244, 209);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const sign = new THREE.MeshBasicMaterial({ map, toneMapped:false });
    for (const side of [-1,1]) {
      const pole = new THREE.Mesh(support,steel), board = new THREE.Mesh(face,sign);
      pole.position.set(side * (RAIL_OFFSET + 1.62),1.9,z);
      board.position.set(pole.position.x,3.45,z-.11);
      board.rotation.y = Math.PI + side*.36;
      group.add(pole,board);
    }
  }
  return group;
}
