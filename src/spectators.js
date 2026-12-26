import * as THREE from "three";
import { crowdLevel } from "./grandstand.js";
import { LENGTH } from "./course.js";
import { span, terrace } from "./terrace.js";

// Use race coordinates, including in a paused replay. The audio mix supplies
// the reaction to a close finish; each section responds as the field passes.
export function crowdCue(frame, target) {
  if (!frame || frame.t < 0) return target.set(0,0,0);
  const winner = frame.plan[frame.order[0]].finish;
  return target.set(Math.min(frame.t,winner+6), Math.max(...frame.ds),
    Math.min(1,1.75*crowdLevel(frame,winner)));
}

export function addSpectators(group, oval) {
  const cue={value:new THREE.Vector3()};
  const material = new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,color:0xd9dbdc});
  material.onBeforeCompile = shader => {
    shader.uniforms.crowd=cue;
    shader.vertexShader="uniform vec3 crowd;\nattribute vec4 pivot;\nattribute float phase;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      if (phase >= 0.0) {
        float dz = modelMatrix[3].z + pivot.z - crowd.y;
        float response = sin(phase*3.0);
        float rush = (1.0-smoothstep(6.0,61.0,abs(dz-8.0-7.5*response))) * smoothstep(0.0,0.14,crowd.z);
        float cheer = min(1.0, crowd.z*0.43 + rush*0.79);
        float beat = crowd.x*(3.8+0.56*phase) + phase*3.0;
        float scale = smoothstep(0.24,0.94,cheer + response*0.16);
        float kind = abs(pivot.w);
        vec3 p = position.xyz-pivot.xyz;
        if (kind > 0.5 && kind < 2.5) {
          float angle = 0.15 + (1.32+0.38*response)*scale + (0.06+0.23*scale)*sin(beat+pivot.w);
          if (kind>1.5) angle = 1.39+scale*0.35+0.18*sin(beat);
          float c=cos(angle), s=sin(angle);
          p.xy = mat2(c,s,-s,c)*p.xy;
          if (kind>1.5 && abs(p.z)>0.55) {
            p.x += sin(beat*1.75)*0.095;
            p.y += cos(beat*1.75)*0.05;
          }
        } else if (kind>2.5) {
          float apart = .32 + (.38+scale*.62)*.34*sin(beat*2.8);
          p.z += sign(pivot.w)*apart*smoothstep(.08,.41,p.x)*.157;
          p.y += scale*smoothstep(.04,.37,p.x)*.119;
        }
        float reach = smoothstep(-.62,.03,p.y);
        float yaw = -.65*clamp(dz*.029,-1.0,1.0)*reach+.16*response;
        yaw += smoothstep(.04,.185,p.y)*.42*sin(phase+beat*.16);
        float c=cos(yaw),s=sin(yaw);
        p.xz = mat2(c,s,-s,c)*p.xz;
        p.y += reach*scale*(.065+.057*sin(beat));
        p.z += reach*(.022+.036*scale)*sin(beat*.43);
        transformed = pivot.xyz+p;
      }
    `);
  };
  const sections = [319,713,975].map(terrace);
  const count = 2 + Math.floor((LENGTH - oval.near) / span);
  for (let i=0; i<count; i++) {
    const centre=LENGTH+span*(1.5-i);
    const section = new THREE.Mesh(sections[i%sections.length], material);
    section.name = "Home straight terrace";
    section.position.z = centre;
    group.add(section);
  }
  return frame => crowdCue(frame,cue.value);
}
