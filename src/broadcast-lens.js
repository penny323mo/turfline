import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

// Keep a whole moving subject sharp. In a duel, depth is measured at both
// runners, even if a third horse crosses the sightline nearer the camera.
export function focalRange(shot, depth, rivalDepth, judging, parade) {
  if (judging || !(depth > 0)) return null;
  const pair = shot === "duel" && rivalDepth > 0;
  const close = shot === "rider", long = shot === "tele";
  if (!pair && !close && !long && shot !== "track") return null;
  const margin = close ? 1.25 : long ? 2.85 : pair ? 1.7 : 2.1;
  const last = pair ? Math.max(depth, rivalDepth) : depth;
  return {
    far: last + margin,
    radius: (close ? 0.010 : long ? 0.009 : pair ? 0.006 : 0.0075) * (parade ? 0.84 : 1),
  };
}

// One scene render, followed by one depth-aware composite. Do not sample the
// rider into the grandstand. Reject near taps instead of darkening the contour.
const lensFragment = `
  varying vec2 screen;
  uniform sampler2D plate, zBuffer;
  uniform vec2 clipPlanes, texel;
  uniform float sharpEnd, radius, pan;
  float metres(vec2 uv) {
    float depth = texture2D(zBuffer, uv).x;
    return clipPlanes.x * clipPlanes.y / mix(clipPlanes.y, clipPlanes.x, depth);
  }
  void main() {
    float depth = metres(screen);
    vec3 source = texture2D(plate, screen).rgb;
    float blur = smoothstep(0., .78, 1. - sharpEnd / depth);
    float size = radius * blur;
    if (size > .45) {
      vec3 rgb = source;
      float weight = 1.;
      vec2 tap = vec2(.97, .24);
      // Golden-angle disc, stretched along the pan as the field accelerates.
      for (int i = 0; i < 16; i++) {
        tap = mat2(-.73737,.67549,-.67549,-.73737) * tap;
        vec2 uv = screen + texel * size * vec2(1. + pan, 1.) * tap * sqrt((float(i) + .5) / 16.);
        float keep = smoothstep(sharpEnd, min(depth, sharpEnd + 2.), metres(uv));
        vec3 colour = texture2D(plate, uv).rgb;
        keep *= 1. + min(.85, dot(colour, vec3(.18,.42,.08)));
        rgb += colour * keep;
        weight += keep;
      }
      source = mix(source, rgb / weight, smoothstep(.45, 1.5, size));
    }
    gl_FragColor = vec4(source, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// The still insert needs the native, tone-mapped photo at full resolution.
// Copy only the far bank. Depth-test the soft pass behind the far post, so
// no part of the runners, line or judging housing is resampled.
function finishBackground(renderer) {
  const uniforms = { bank:{value:null}, texel:{value:new THREE.Vector2()}, clip:{value:new THREE.Vector2()} };
  const material = new THREE.ShaderMaterial({
    uniforms, depthWrite:false, toneMapped:false,
    vertexShader:`
      uniform vec2 clip;
      varying vec2 screen;
      void main() {
        screen = uv;
        gl_Position = vec4(position.x, mix(clip.y,1.,uv.y), clip.x, 1.);
      }`,
    fragmentShader:`
      uniform sampler2D bank;
      uniform vec2 texel;
      varying vec2 screen;
      void main() {
        vec3 rgb = texture2D(bank, screen).rgb;
        vec2 tap = vec2(.97,.24);
        for (int i=0;i<16;i++) {
          tap = mat2(-.73737,.67549,-.67549,-.73737)*tap;
          rgb += texture2D(bank,screen + texel*tap*sqrt((float(i)+.5)/16.)).rgb;
        }
        gl_FragColor = vec4(rgb / 17.,1.);
      }`,
  });
  const quad = new FullScreenQuad(material), start = new THREE.Vector2();
  return {
    draw(w,h,edge) {
      const y = Math.max(0,Math.floor((edge.y+1)*h/2));
      if (y>=h) return;
      const bank = new THREE.FramebufferTexture(w,h-y);
      bank.magFilter = bank.minFilter = THREE.LinearFilter;
      const clear = renderer.autoClear;
      try {
        renderer.copyFramebufferToTexture(bank,start.set(0,y));
        uniforms.bank.value = bank;
        uniforms.clip.value.set(edge.z,2*y/h-1);
        uniforms.texel.value.set(1/w,1/(h-y)).multiplyScalar(Math.min(6,h*.0042));
        renderer.autoClear = false;
        quad.render(renderer);
      } finally {
        renderer.autoClear = clear;
        bank.dispose();
        uniforms.bank.value = null;
      }
    },
    dispose() { material.dispose(); quad.dispose(); },
  };
}

export function broadcastLens(renderer, camera) {
  const gl = renderer.getContext();
  if (!renderer.extensions.has("EXT_color_buffer_float")) return null;
  const samples = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
  const count = samples?.find(n => n >= 2 && n <= 4);
  if (!count) return null;
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, samples: count,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  const uniforms = {
    plate: { value: target.texture }, zBuffer: { value: target.depthTexture },
    clipPlanes: { value: new THREE.Vector2() }, texel: { value: new THREE.Vector2() },
    radius: { value: 0 }, sharpEnd: { value: 0 }, pan: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: `
      varying vec2 screen;
      void main() {
        screen = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: lensFragment,
  });
  const quad = new FullScreenQuad(material);
  const finish = finishBackground(renderer);
  let supported = true;
  return {
    // A wide shot writes tone-mapped colours to the screen. A close shot
    // writes linear colour to the lens target. Link the other set of shaders
    // before the first cut, without drawing a second frame or reading it back.
    prepareCut(scene, focused) {
      if (!supported || gl.isContextLost()) return;
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(focused ? null : target);
        renderer.compile(scene, camera);
      } finally {
        renderer.setRenderTarget(previous);
      }
    },
    draw(scene, focus, pan) {
      if (!supported || !focus) return renderer.render(scene, camera);
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      if (focus.bank) {
        renderer.render(scene,camera);
        return finish.draw(w,h,focus.bank);
      }
      // Cap off-screen storage on high-DPI displays. Small screens keep native detail.
      const scale = Math.min(1, Math.sqrt(1500000 / (w * h)));
      const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
      const resized = width !== target.width || height !== target.height;
      if (resized) target.setSize(width, height);
      renderer.setRenderTarget(target);
      if (resized && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        renderer.setRenderTarget(null);
        supported = false;
        target.dispose();
        return renderer.render(scene, camera);
      }
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      uniforms.clipPlanes.value.set(camera.near, camera.far);
      uniforms.texel.value.set(1 / width, 1 / height);
      uniforms.radius.value = Math.min(9, focus.radius * height);
      uniforms.sharpEnd.value = focus.far;
      uniforms.pan.value = pan;
      quad.render(renderer);
    },
    dispose() {
      finish.dispose();
      target.dispose();
      material.dispose();
      quad.dispose();
    },
  };
}
