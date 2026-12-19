import * as THREE from "three";
import { bayOval } from "./course.js";

// Colour the existing sky photograph in linear space, keeping the clouds and
// changing the horizon separately from the light reflected by the horses.
function raceSky(texture) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      sky: { value: texture }, night: { value: false }, wet: { value: false }, day: { value: true },
      horizon: { value: new THREE.Color() },
    },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
      }`,
    fragmentShader: `
      #include <common>
      uniform sampler2D sky;
      uniform vec3 horizon;
      uniform bool night, wet, day;
      varying vec3 direction;
      void main() {
        vec3 ray = normalize(direction);
        float y = max(ray.y, 0.);
        vec2 coord = equirectUv(ray);
        coord.x = fract(coord.x + 0.191);
        vec3 cloud = texture2D(sky, coord).rgb;
        vec3 tint;
        // The photo has a dark strip of ground just below the horizon.
        // Blend its sky into the track haze before it reaches the distant turf.
        if (day) {
          tint = mix(horizon, cloud * .92, smoothstep(.008, .17, y));
          if (y < .15) {
            float a = coord.x * PI2;
            float spine = .076 + .022 * sin(a * 7.) + .011 * sin(a * 13. + .8) + .006 * cos(a * 34.);
            float foot = .046 + .017 * cos(a * 9.) + .009 * cos(a * 15.) + .003 * sin(a * 48.);
            float mist = smoothstep(.001,.042,y);
            tint = mix(tint, horizon * vec3(.70,.82,.92), mist * (1. - smoothstep(spine-.004,spine+.004,y)));
            tint = mix(tint, horizon * vec3(.49,.68,.74), mist * (1. - smoothstep(foot-.003,foot+.003,y)));
          }
        } else {
          float textureLight = dot(cloud, vec3(.32, .51, .17));
          vec3 zenith = night ? vec3(.004, .012, .043) : vec3(.065, .135, .29);
          tint = mix(horizon, zenith, smoothstep(0., night ? .45 : .68, y));
          float detail = smoothstep(.01, .15, y);
          tint *= mix(1., .40 + 1.6 * textureLight, detail);
          if (!night && !wet) {
            float angle = max(0., dot(ray, normalize(vec3(-20., 5., 29.))));
            tint += vec3(1., .36, .08) * (pow(angle, 19.) * .9 + pow(angle, 310.) * 1.7);
          }
        }
        gl_FragColor = vec4(tint, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), material);
  dome.frustumCulled = false;
  dome.renderOrder = 100; // Depth-test after the opaque track, before the rain.
  return dome;
}

export function raceLighting(scene, hemi, sun, bounce) {
  const dome = raceSky(scene.background);
  scene.background = null;
  scene.add(dome);
  let lastLight, lastWet, lastOval;
  const offset = new THREE.Vector3();
  return (light, wet, oval) => {
    if (lastLight === light && lastWet === wet && lastOval === oval) return offset;
    lastLight = light;
    lastWet = wet;
    lastOval = oval;
    const night = light === "night", dusk = light === "dusk";
    const uniforms = dome.material.uniforms;
    uniforms.day.value = !night && !dusk && !wet;
    uniforms.night.value = night;
    uniforms.wet.value = wet;
    scene.fog.color.setHex(night ? (wet ? 0x223955 : 0x162840)
      : dusk ? (wet ? 0xbe9991 : 0xf7a062)
      : wet ? 0x91a8bb : oval === bayOval ? 0xa0bbc5 : 0xd0c5b3);
    uniforms.horizon.value.copy(scene.fog.color);
    scene.environmentIntensity = night ? 0.095 : dusk ? 0.19 : wet ? 0.26 : 0.31;
    hemi.color.setHex(night ? 0x7899e2 : dusk ? 0xc3ceff : 0xd6e5ff);
    hemi.groundColor.setHex(night ? 0x58647a : dusk ? 0xbb8462 : wet ? 0x758882 : 0x9c9370);
    hemi.intensity = night ? 1.03 : wet ? 1.2 : 1.05;
    sun.color.setHex(night ? 0xe5f1ff : dusk ? (wet ? 0xffc19a : 0xffa259) : wet ? 0xe0ecff : 0xffe1b4);
    sun.intensity = night ? 2.74 : dusk ? (wet ? 2.8 : 4.7) : wet ? 2.05 : 3.35;
    if (bounce) {
      bounce.color.setHex(night ? 0xc1dfff : dusk ? 0xffbf93 : 0xb3d6ff);
      bounce.intensity = night ? 1.73 : dusk ? 0.83 : 0.68;
    }
    return night ? offset.set(-19, 27, 11) : offset.set(-20, dusk ? 10 : 20, 29);
  };
}

// Rain occupies a fixed world lattice. Only the wrapping volume follows the
// subject, so a replay seek or camera cut does not restart a particle emitter.
export function raceRain(scene, software) {
  const count = software ? 2300 : 5200;
  const positions = new Float32Array(count * 6);
  let seed = 1729;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < positions.length; i += 6) {
    positions[i] = positions[i + 3] = random() * 40;
    positions[i + 1] = random() * 10;
    positions[i + 4] = positions[i + 1] + 10;
    positions[i + 2] = positions[i + 5] = random() * 40;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const uniforms = {
    centre: { value: new THREE.Vector3() }, clock: { value: 0 }, strength: { value: 1 },
    streak: { value: new THREE.Vector3() },
  };
  const drops = new THREE.LineSegments(geometry, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      uniform vec3 centre, streak;
      uniform float clock, strength;
      varying float opacity;
      void main() {
        float tip = step(10., position.y);
        float variation = fract(position.x * 4.235);
        float y = mod(position.y - clock * (8. + floor(variation * 5.)), 10.);
        vec2 drift = vec2(.16, -.08) * y;
        vec2 delta = mod(position.xz - drift - centre.xz + 20., 40.) - 20.;
        vec3 world = vec3(centre.x + delta.x, y, centre.z + delta.y);
        world += tip * streak * (.65 + variation * .7);
        vec4 eye = viewMatrix * vec4(world, 1.);
        float fade = (1. - smoothstep(13., 20., length(delta))) * smoothstep(1.4, 5., -eye.z);
        opacity = strength * fade * (.16 + .33 * variation) * (1. - .85 * tip);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      varying float opacity;
      void main() { gl_FragColor = vec4(.78, .89, 1., opacity); }`,
  }));
  drops.frustumCulled = false;
  drops.visible = false;
  scene.add(drops);
  return (time, aim, cameraHeight, heading, speed) => {
    drops.visible = time != null && cameraHeight < 36;
    if (!drops.visible) return;
    uniforms.clock.value = time % 10;
    uniforms.centre.value.copy(aim);
    uniforms.strength.value = 1 - THREE.MathUtils.smoothstep(cameraHeight, 8, 36);
    uniforms.streak.value.set(speed * Math.sin(heading) - 1.6, 10, speed * Math.cos(heading) + 0.8)
      .multiplyScalar(0.015);
  };
}
