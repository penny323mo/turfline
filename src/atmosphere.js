import * as THREE from "three";
import { skyline } from "./skyline.js";
import { bayOval } from "./course.js";

// Colour the existing sky photograph in linear space, keeping the clouds and
// changing the horizon separately from the light reflected by the horses.
function raceSky(texture) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      sky: { value: texture }, night: { value: false }, wet: { value: false }, day: { value: true },
      horizon: { value: new THREE.Color() }, city: { value: skyline() },
      lightDir: { value: new THREE.Vector3() },
    },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
      }`,
    fragmentShader: `
      #include <common>
      uniform sampler2D sky, city;
      uniform vec3 horizon, lightDir;
      uniform bool night, wet, day;
      varying vec3 direction;
      void main() {
        vec3 ray = normalize(direction);
        float y = max(ray.y, 0.);
        vec2 coord = equirectUv(ray);
        vec3 cloud = texture2D(sky, vec2(fract(coord.x + .191), coord.y)).rgb;
        vec3 tint;
        bool sunset = !day && !night && !wet;
        float halo = max(0., dot(ray, lightDir));
        if (sunset) {
          // Distinguish the cool openings, the shaded underside of each cloud
          // and the warm fringe visible through a thinner layer of water.
          vec3 detail = texture2D(sky, vec2(fract(coord.x - .116), .518 + y * .50)).rgb;
          float vapour = smoothstep(.19, .67, detail.r / max(.01,detail.b));
          float bank = smoothstep(.28, .72, cloud.r / max(.01,cloud.b));
          float rim = 4. * vapour * (1. - vapour);
          vec3 clearSky = mix(vec3(1.21,.52,.24), vec3(.055,.146,.31), smoothstep(.0,.38,y));
          vec3 cloudBase = mix(vec3(.31,.19,.16), vec3(.046,.061,.10), smoothstep(.03,.38,y));
          tint = mix(clearSky, cloudBase, .75*vapour + .24*bank);
          float lit = smoothstep(.40,.96,detail.r) * vapour;
          tint += vec3(.63,.39,.21) * (.52*lit + .37*rim + .21*bank) * (.27 + .73*pow(halo,4.));
          float spread = pow(halo,16.)*.54 + pow(halo,175.)*.95 + pow(halo,1150.)*1.45;
          float sun = 1. - smoothstep(.015,.018, length(ray-lightDir));
          tint += vec3(1.,.65,.29) * (spread + sun * 12.) * (1. - .66*vapour);
          tint = mix(horizon, tint, smoothstep(.0, .105, y));
        } else if (day) {
          tint = mix(horizon, cloud * .92, smoothstep(.008, .17, y));
        } else {
          float textureLight = dot(cloud, vec3(.32, .51, .17));
          vec3 zenith = night ? vec3(.004, .012, .043) : vec3(.065, .135, .29);
          tint = mix(horizon, zenith, smoothstep(0., night ? .45 : .68, y));
          tint *= mix(1., .40 + 1.6 * textureLight, smoothstep(.01, .15, y));
        }
        vec4 layers = texture2D(city, vec2(coord.x, y / .206));
        if (y < .206) {
          layers *= 1. - smoothstep(.17,.204,y);
          float mist = smoothstep(.0, .055, y) * (wet ? .55 : 1.);
          vec3 rock = night ? vec3(.005,.012,.03) :
              (sunset ? vec3(.125,.104,.152) : vec3(.079,.184,.213));
          float haze = sunset ? .225 * pow(halo, 13.) : 0.;
          tint = mix(tint, mix(rock, horizon, .55+haze), layers.r * mist);
          tint = mix(tint, mix(rock, horizon, .25+haze), layers.g * mist);
          vec3 street = mix(rock*.72, horizon, .13 + haze + .21*(1.-layers.b));
          street += vec3(2.,1.08,.38) * layers.a * (night ? 1. : sunset ? .055 : .013);
          tint = mix(tint, street, layers.b * smoothstep(.0,.038,y) * (wet ? .7 : 1.));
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
      : dusk ? (wet ? 0xbe9991 : 0xf2b383)
      : wet ? 0x91a8bb : oval === bayOval ? 0xa0bbc5 : 0xd0c5b3);
    uniforms.horizon.value.copy(scene.fog.color);
    scene.environmentIntensity = night ? 0.095 : dusk ? 0.19 : wet ? 0.26 : 0.31;
    hemi.color.setHex(night ? 0x7899e2 : dusk ? 0xdae3ff : 0xd6e5ff);
    hemi.groundColor.setHex(night ? 0x58647a : dusk ? 0xa0816e : wet ? 0x758882 : 0x9c9370);
    hemi.intensity = night ? 1.03 : wet ? 1.2 : 1.05;
    sun.color.setHex(night ? 0xe5f1ff : dusk ? (wet ? 0xffc19a : 0xffbd78) : wet ? 0xe0ecff : 0xffe1b4);
    sun.intensity = night ? 2.74 : dusk ? (wet ? 2.8 : 5.25) : wet ? 2.05 : 3.35;
    if (bounce) {
      bounce.color.setHex(night ? 0xc1dfff : dusk ? 0xffbf93 : 0xb3d6ff);
      bounce.intensity = night ? 1.73 : dusk ? 1.02 : 0.68;
    }
    if (night) offset.set(-19, 27, 11);
    else if (dusk) offset.set(-5.8, 6.25, 35);
    else offset.set(-20, 20, 29);
    uniforms.lightDir.value.copy(offset).normalize();
    return offset;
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
