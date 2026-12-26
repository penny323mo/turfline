import * as THREE from "three";
import { createLandscape } from "./landscape.js";
import { setStandView } from "./course-detail.js";
import { loadAyanHorse, makeAyanHorse } from "./horse-ayan.js";
import { horses, duration, laneX } from "./data.js";
import { raceShot, chaseRival, fieldCamera, duelCamera, sectionCamera, tracksideSide, trackingLens, gateLens, startingLens, railCameraHeight, pursuitLens, pairChase } from "./broadcast.js";
import { predictionView } from "./prediction-view.js";
import { bendLean, coursePoint, LENGTH, raceOval, RAIL_OFFSET } from "./course.js";
import { linePose, racingDistance } from "./racing-line.js";
import { groundContact } from "./ground-contact.js";
import { rivalGlance } from "./jockey.js";
import { raceLighting, raceRain } from "./atmosphere.js";
import { broadcastLens, focalRange } from "./broadcast-lens.js";
import { lensSweep } from "./on-air.js";
import { turfKick } from "./turf-kick.js";

import { paradePoint, ringCentre } from "./parade.js";
import { makeParadeRing } from "./parade-ring.js";

const venueShots = {
  overview: { eye: [-355, 760, 600], target: [-60, 0, 600], fov: 55 },
  gate: true,
  stand: { eye: [1, 8.4, 35], target: [29, 3.0, 10], fov: 39 },
  finish: { eye: [-17, 4.1, 1217], target: [5, 1.7, 1200], fov: 37 },
};

const bankFrame = new THREE.Matrix4();
export const mountedViewBounds = { height: 1.35, radius: 3.5 };
// Local envelope of the mounted Ayan model through flight, support and bank.
export const ayanViewBox = new THREE.Box3(new THREE.Vector3(-0.54,-0.10,-2.48),new THREE.Vector3(0.54,2.70,1.78));
export function placeRunnerFrame(frame, pt, lean) {
  // Shift the centre of mass inward in proportion to its height. The
  // support plane stays level even when both sides have a hoof down.
  frame.matrixAutoUpdate = false;
  bankFrame.makeShear(0, 0, -Math.tan(lean), 0, 0, 0);
  frame.matrix.makeRotationY(pt.heading).multiply(bankFrame).setPosition(pt.x, 0, pt.z);
  frame.matrixWorldNeedsUpdate = true;
}

export async function startStage(canvas, state, refresh) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  // Software WebGL shares CPU time with input, storage and the other race tabs.
  const gl = renderer.getContext();
  const driver = gl.getExtension("WEBGL_debug_renderer_info");
  const software = Boolean(
    driver &&
      /swiftshader|llvmpipe|software rasterizer/i.test(
        gl.getParameter(driver.UNMASKED_RENDERER_WEBGL),
      ),
  );
  renderer.setPixelRatio(software ? 0.7 : Math.min(devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !software;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#bdd9df");
  scene.fog = new THREE.FogExp2("#c6d5cc", 0.0085);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.08, 2300);
  const onRaceCourse = Boolean(state.courseFrame);
  const postLens = onRaceCourse && !software && !state.photoPair ? broadcastLens(renderer, camera) : null;
  let focusRange, pan;
  const ring = onRaceCourse ? makeParadeRing() : null;
  const mirrorLayer = 1, postLayer = 2;
  const landscapes = new Map();
  function prepareLandscape(oval, paddock = null) {
    if (!landscapes.has(oval)) {
      const land = createLandscape(onRaceCourse, software, paddock, onRaceCourse ? oval : undefined);
      land.group.scale.x = -1;
      landscapes.set(oval, land.ready.then(() => {
        // Separate the two upright housings. The stripe and both rails
        // always stay in layer zero, regardless of which bank is filming.
        land.group.getObjectByName("finish-mirror").traverse(part => part.layers.set(mirrorLayer));
        land.group.getObjectByName("winning-post").layers.set(postLayer);
        return { land, cull: software ? land.prepareVisibility() : null };
      }));
    }
    return landscapes.get(oval);
  }
  let oval = state.oval ?? raceOval, wanted = oval;
  const initialLandscape = prepareLandscape(oval, ring);
  if (ring) scene.add(ring);
  const hemi = new THREE.HemisphereLight(0xd6e5ff, 0x9c9370, 1.05);
  const sun = new THREE.DirectionalLight(0xffe1b4, 3.35);
  sun.castShadow = true;
  const shadowSize = Math.min(innerWidth, innerHeight) < 650
      ? 1536
      : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, {
    left: -17,
    right: 17,
    top: 18,
    bottom: -18,
    near: 1,
    far: 110,
  });
  sun.shadow.normalBias = 0.018;
  sun.shadow.bias = -0.00035;
  sun.shadow.radius = 2.4;
  scene.add(hemi, sun, sun.target);
  // Soft sky bounce models the unlit flank as horses turn through the bend.
  const bounce = software ? null : new THREE.DirectionalLight(0xb3d6ff, 0.68);
  if (bounce) {
    bounce.position.set(22, 7, -12);
    scene.add(bounce);
  }
  const sky = new THREE.TextureLoader()
    .loadAsync("./environment/kloofendal.jpg")
    .then((texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.mapping = THREE.EquirectangularReflectionMapping;
      scene.background = texture;
      if (!software) scene.environment = texture;
      scene.environmentRotation.y = 1.2;
    });
  let [scenery] = await Promise.all([initialLandscape, sky, loadAyanHorse()]);
  const lighting = raceLighting(scene, hemi, sun, bounce);
  const rain = onRaceCourse ? raceRain(scene, software) : null;
  scene.add(scenery.land.group);
  if (state.courseMarkers) scene.add(state.courseMarkers);
  let actors = (state.field ?? horses).map(spec => makeAyanHorse(spec, { software }));
  const loadedActors = new Map([[makeAyanHorse, actors]]);
  const adjustDetail = software ? await import("./horse-detail.js")
    .then(module => module.prepareHorseDetail(actors))
    .catch(() => null) : null;
  const runnerFrames = actors.map(actor => {
    const frame = new THREE.Group();
    frame.add(actor.group);
    scene.add(frame);
    return frame;
  });
  const runnerPositions = actors.map(() => new THREE.Vector3());
  const view = new THREE.Frustum(), viewProjection = new THREE.Matrix4();
  const localView = new THREE.Frustum(), localProjection = new THREE.Matrix4();
  const mountedBounds = new THREE.Sphere(new THREE.Vector3(), mountedViewBounds.radius);
  const field = actors.map(() => ({ angle: 0, lean: 0 }));
  const framed = actors.map(() => ({ x: 0, z: 0, angle: 0, lean: 0 }));
  const kick = onRaceCourse && !software ? turfKick(scene, actors.length) : null;
  const shadowVisible = actors.map(() => true);
  const contact = groundContact(scene, actors.length);
  // The final nose offset, lean and planted-foot corrections have all reached
  // the bone world matrices at this point, including after a replay seek.
  scene.onBeforeRender = () => contact(actors, runnerPositions, field, shadowVisible);
  const eye = new THREE.Vector3(),
    look = new THREE.Vector3(),
    aim = new THREE.Vector3(),
    focus = new THREE.Vector3(), cameraEye = new THREE.Vector3(), cameraAim = new THREE.Vector3();
  const cameraFrame = new THREE.Matrix4(), inverseFrame = new THREE.Matrix4();
  const hoofMark = document.getElementById("hoof-mark"), solePoint = new THREE.Vector3();
  const replayDeck = document.getElementById("replay-deck"), orderStrip = document.getElementById("order-strip");
  const finishNose = document.getElementById("finish-nose"), finishGuide = document.getElementById("finish-guide");
  const rivalNose = document.getElementById("rival-nose");
  const nosePoint = new THREE.Vector3();
  const trackingMark = document.getElementById("tracking-mark"), rivalMark = document.getElementById("rival-mark");
  const markerPoint = new THREE.Vector3();
  const raceCall = document.getElementById("race-call");
  const lowerThird = canvas.parentElement.querySelector(".lower-third");
  let cut = true,
    lastFrame = 0,
    lastUi = -1,
    lastTime = state.time,
    lastRaceTime,
    lastShot;
  const canvasBox = canvas.parentElement;
  let fullAspect = camera.aspect, viewWidth, viewHeight;
  let clearFrame = null;
  const predictionPanel = document.getElementById("late-pick");
  if (predictionPanel) {
    const measure = new ResizeObserver(() => {
      clearFrame = predictionView(canvasBox);
      cut = true;
    });
    for (const el of [canvasBox, lowerThird, predictionPanel, predictionPanel.querySelector("#late-options")])
      measure.observe(el);
  }
  let onScreen = true;
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
  }).observe(canvasBox);
  const size = () => {
    const w = canvasBox.clientWidth,
      h = canvasBox.clientHeight;
    if (!w || !h) return;
    viewWidth = w;
    viewHeight = h;
    renderer.setSize(w, h, false);
    fullAspect = camera.aspect = w / h;
    camera.updateProjectionMatrix();
    cut = true;
  };
  new ResizeObserver(size).observe(canvasBox);
  size();
  if (state.onPick) {
    const raycaster = new THREE.Raycaster();
    const bounds = new THREE.Box3();
    canvas.addEventListener("click", (event) => {
      if (lastShot !== "pack") return;
      const rect = canvas.getBoundingClientRect();
      raycaster.setFromCamera({
        x: 2 * (event.clientX - rect.left) / rect.width - 1,
        y: 1 - 2 * (event.clientY - rect.top) / rect.height,
      }, camera);
      let closest = Infinity, runner;
      for (const [i, actor] of actors.entries()) {
        const p = runnerPositions[i];
        bounds.min.set(p.x - 2.3, -0.1, p.z - 2.3);
        bounds.max.set(p.x + 2.3, 2.9, p.z + 2.3);
        if (!raycaster.ray.intersectsBox(bounds)) continue;
        actor.group.traverseVisible((mesh) => {
          if (!mesh.isMesh) return;
          if (mesh.isSkinnedMesh) mesh.computeBoundingSphere();
          const hit = raycaster.intersectObject(mesh, false)[0];
          if (hit && hit.distance < closest) {
            closest = hit.distance;
            runner = i;
          }
        });
      }
      if (runner !== undefined) state.onPick(runner);
    });
  }
  let lastTrackSide, lastParade, lastRival, wasFreeze, wasPhoto;
  function placeMarker(marker, runner, other, launch) {
    if (lastShot === "duel" && !state.photoPair) {
      // In a side-on sprint, a tag over the near helmet can cover the far
      // rider's face. Anchor that tag over the back of the saddle instead.
      const directed = state.cam === "auto" && camera.aspect >= 0.8;
      const lateral = framed[other].x - framed[runner].x;
      const saddle = wasFreeze || (!directed && camera.aspect < 1.18) ? 0 :
        THREE.MathUtils.smoothstep(directed ? -lateral : lateral, 0, 1.4) *
        (1 - THREE.MathUtils.smoothstep(Math.abs(framed[other].z - framed[runner].z), 1, 3));
      markerPoint.copy(actors[runner].group.position);
      markerPoint.y = 2.24 - .58 * saddle;
      markerPoint.z += .32 - .95 * saddle;
      markerPoint.applyMatrix4(runnerFrames[runner].matrixWorld);
    } else {
      markerPoint.copy(runnerPositions[runner]);
      markerPoint.y = 2.8;
    }
    if (launch) {
      if (lastShot === "aerial") {
        // Move the pointer ahead of the rider instead of covering the cap.
        const heading = field[runner].angle;
        markerPoint.x += 1.28 * Math.sin(heading) * launch;
        markerPoint.z += 1.28 * Math.cos(heading) * launch;
      } else markerPoint.y = THREE.MathUtils.lerp(markerPoint.y,3.23,launch);
    }
    markerPoint.project(camera);
    let x = (markerPoint.x + 1) * viewWidth / 2;
    let y = Math.max(22, (1 - markerPoint.y) * viewHeight / 2);
    if (raceCall && !raceCall.hidden && !canvasBox.contains(orderStrip)) {
      // The top-left sprint switch is 44px high. On shallow shots move an
      // obstructed tag toward the saddle, clear of the jockey's helmet.
      const floor = viewWidth < 530 ? 68 : 75;
      if (y < floor && x < (viewWidth < 530 ? 266 : 367)) {
        const drop = floor-y;
        if (lastShot === "tele") x += x < viewWidth/2 ? -drop*.9 : drop*.9;
        else if (lastShot === "duel") x += Math.min(22,drop);
        y = floor;
      }
    }
    marker.style.left = x + "px";
    marker.style.top = y + "px";
    return { x, y };
  }
  function place(dt) {
    const t = state.time;
    const crossing = state.finishReview;
    const photoPair = state.photoPair;
    const race = state.courseFrame?.(dt);
    const start = race?.start ?? 0;
    const parade = !!state.parade;
    const paradeTime = parade ? state.paradeTime : 0;
    if (ring) ring.visible = parade;
    if (parade !== lastParade) cut = true;
    lastParade = parade;
    const z = race ? race.ds[state.selected] : 10 + t * (1190 / duration);
    const shot = raceShot(state.cam, race, state.selected);
    const ayan = actors === loadedActors.get(makeAyanHorse);
    const studioGate = !onRaceCourse && shot === "gate";
    const emptyGate = studioGate && (!ayan || state.gateEmpty);
    const waiting = studioGate || race?.t < 0;
    const freeze = shot === "duel" && state.battleFreeze;
    const rival = shot === "duel"
      ? state.ticketPartner ?? race.battle?.rival ?? chaseRival(race.order, race.order.indexOf(state.selected)) : undefined;
    if (rival !== lastRival || freeze !== wasFreeze) cut = true;
    lastRival = rival;
    const groupShot = shot === "pack" || shot === "duel";
    if (shot !== lastShot) {
      cut = true;
      lastShot = shot;
      state.onShot?.(shot);
    }
    if (race && Math.abs(race.t - lastRaceTime) > 0.8) cut = true;
    lastRaceTime = race?.t;
    for (let i = 0; i < actors.length; i++) {
      const spec = horses[i],
        g = actors[i].group;
      // Only Ayan has a fitted waiting pose. Hide both the mounted pair
      // and its ground shadow when inspecting the empty starting stalls.
      const frame = runnerFrames[i];
      if (!onRaceCourse) frame.visible = !emptyGate;
      if (emptyGate) {
        shadowVisible[i] = false;
        continue;
      }
      const d = race ? race.ds[i] : z + spec.z + 1.65 * Math.sin(t * 0.32 + i * 0.88);
      const runner = race?.plan[i];
      const lane = runner ? laneX(i) : spec.x;
      const moving = race ? THREE.MathUtils.smoothstep(race.speeds[i], 0, 3) : 1;
      const sway = race ? moving * 0.06 * Math.sin(Math.max(0, race.t) * 0.4 + i) : 0.1 * Math.sin(t * 0.38 + i);
      const pt = parade ? paradePoint(i, paradeTime) : runner?.line ? linePose(runner, i, d, race.speeds[i]) :
        onRaceCourse ? coursePoint(d, lane + sway, oval) : studioGate ? { x: laneX(i), z: 0, heading: 0 } :
        { x: lane + sway, z: d, heading: 0 };
      if (photoPair) frame.visible = photoPair.includes(i);
      else if (freeze || wasFreeze || wasPhoto) frame.visible = !freeze || i === state.selected || i === rival;
      const lean = pt.lean ?? (onRaceCourse ? bendLean(d, race ? race.speeds[i] : 15.7, lane, oval) : 0);
      field[i].angle = pt.heading;
      field[i].lean = lean;
      placeRunnerFrame(frame, pt, lean);
      g.position.set(0, 0, 0);
      g.rotation.y = parade || studioGate || runner?.line ? 0 : moving * 0.008 * Math.cos((race ? race.t : t) * 0.38 + i);
      // Sample the same stride from race time in live coverage and on replay.
      if (parade) actors[i].walk(pt.metres);
      else if (waiting) actors[i].waitAt(race?.t ?? -0.5);
      else if (race)
        actors[i].seekDistance(racingDistance(runner, i, d), race.t > 0, racingDistance(runner, i, race.stops[i]),
          lean, pt.curvature, runner.leadChanges, THREE.MathUtils.smoothstep(d, LENGTH - 400, LENGTH - 80) *
            (1 - THREE.MathUtils.smoothstep(d, LENGTH, LENGTH + 45)));
      else if (actors[i].seek && cut) actors[i].seek(t + i * 0.147, true, 15.7);
      else actors[i].update(dt, true, 15.7);
      if (race || studioGate) g.position.z = -(waiting ? actors[i].restNose : actors[i].noseLead);
      frame.localToWorld(runnerPositions[i].copy(g.position));
      shadowVisible[i] = frame.visible;
    }
    wasFreeze = freeze;
    wasPhoto = !!photoPair;
    if (race && race.t > 0 && !parade && !state.studyMode && !photoPair) {
      for (let i=0; i<actors.length; i++)
        actors[i].glance?.(rivalGlance(race,runnerPositions,i,field[i].angle));
    }
    const judging = state.studyMode || crossing || photoPair || freeze;
    kick?.(judging ? null : race, field, runnerPositions, state.wet);
    const cameraDistance = rival !== undefined ? (z + race.ds[rival]) / 2
      : shot === "pack" && race ? (Math.min(...race.ds) + Math.max(...race.ds)) / 2 : z;
    const axis = parade ? (shot === "pack" ? ringCentre : paradePoint(state.selected,paradeTime)) : onRaceCourse ? coursePoint(cameraDistance, 0, oval) : { x: 0, z: cameraDistance, heading: 0 };
    cameraFrame.makeRotationY(axis.heading).setPosition(axis.x, 0, axis.z);
    inverseFrame.copy(cameraFrame).invert();
    focus.copy(runnerPositions[state.selected]).applyMatrix4(inverseFrame);
    const clean = canvasBox.classList.contains("cinema");
    let unobstructed = crossing || state.studyMode || clean ? null : clearFrame;
    const fieldOverlay = state.fieldReplay && !crossing && canvasBox.contains(replayDeck);
    if ((shot === "duel" || fieldOverlay) && !clean && !unobstructed && canvasBox.contains(orderStrip)) {
      const { top: origin, width, height } = canvasBox.getBoundingClientRect();
      const headerBottom = width < height && canvasBox.contains(predictionPanel) && !predictionPanel.hidden
        ? predictionPanel.getBoundingClientRect().bottom : orderStrip.getBoundingClientRect().bottom;
      const top = headerBottom - origin + 12;
      const controls = fieldOverlay ? canvasBox.querySelector(".fs-tools") : lowerThird;
      const bottom = controls.getBoundingClientRect().top - origin - 8;
      if (bottom > top) unobstructed = { width, height, top, bottom };
    }
    camera.aspect = unobstructed
      ? (unobstructed.clearWidth ?? unobstructed.width) / (unobstructed.bottom - unobstructed.top)
      : fullAspect;
    const venue = shot === "gate" ? gateLens(camera.aspect, true) : venueShots[shot];
    const screenWidthBias = Math.max(1, 1.35 / camera.aspect);
    let shift = 0, shiftY = 0, fov = 32, fogDensity = shot === "overview" ? 0.00045 : 0.0085;
    if (venue) {
      eye.fromArray(venue.eye);
      look.fromArray(venue.target);
      fov = venue.fov;
      if (shot === "gate") fogDensity = Math.min(fogDensity, 0.16/eye.z);
      if (state.cam === "overview" && camera.aspect < 1.9)
        eye
          .sub(look)
          .multiplyScalar(1.9 / camera.aspect)
          .add(look);
    } else if (freeze) {
      // An off-centre side view places both noses on the same vertical line
      // at the pass. A centred view of the bodies would introduce parallax.
      const a = runnerPositions[state.selected], b = runnerPositions[rival];
      const spread = Math.abs(a.x - b.x);
      const tilt = Math.min(0.72, 1.5 / Math.max(1, spread));
      const along = Math.sqrt(1 - tilt * tilt);
      const gap = Math.abs(z - race.ds[rival]);
      fov = 14;
      const reach = Math.max((3.6 + gap) / (1.32 * camera.aspect), (1.5 + spread * tilt / 2) / 0.87);
      const radius = reach / Math.tan(THREE.MathUtils.degToRad(fov) / 2) + spread / 2 + 1;
      look.set((a.x + b.x) / 2, 1.32, Math.max(z, race.ds[rival])).applyMatrix4(inverseFrame);
      eye.copy(look);
      eye.x -= along * radius;
      eye.y += tilt * radius;
      fogDensity = Math.min(fogDensity, 0.3 / radius);
    } else if (groupShot) {
      const indices = rival === undefined ? field.keys() : [state.selected, rival];
      for (const i of indices) {
        look.copy(runnerPositions[i]).applyMatrix4(inverseFrame);
        // The contact pass still needs world headings after the camera solve.
        framed[i].x = look.x;
        framed[i].z = look.z;
        framed[i].angle = field[i].angle - axis.heading;
        framed[i].lean = field[i].lean;
      }
      const subjects = rival === undefined ? framed : [framed[state.selected], framed[rival]];
      const frame = shot === "duel" && state.directDuel
        ? sectionCamera(subjects, camera.aspect, cameraDistance, Math.abs(z - race.ds[rival])/2)
        : shot === "duel" && !judging
        ? duelCamera(subjects, camera.aspect, cameraDistance, state.cam === "auto")
        : fieldCamera(subjects, camera.aspect, !!unobstructed || shot === "duel");
      look.set(frame.x, frame.y, frame.z);
      eye.set(frame.eyeX, frame.eyeY, frame.eyeZ);
      shift = frame.shift ?? 0;
      shiftY = frame.shiftY ?? 0;
      fov = frame.fov;
      fogDensity = frame.fogDensity;
    } else if (shot === "line") {
      if (crossing) {
        const a = runnerPositions[state.selected].x, b = runnerPositions[crossing.other].x;
        const spread = Math.abs(a-b), centre = (a+b)/2-spread*0.15;
        const back = Math.max(10, 7+spread, 11/camera.aspect) + (photoPair ? 2.5 : 0);
        look.set(centre,0.85,1200);
        eye.set(centre-back,0.85+back*0.55,1200);
        fov = photoPair ? 41 : 38;
        if (state.shutter) {
          // Keep a telephoto view perpendicular to the line. Centre the
          // marked horse and leave more room on the approach side.
          const tilt = .46, reach = 19;
          look.set(a,1.12,LENGTH);
          eye.set(a-reach,1.12+reach*tilt,LENGTH);
          const height = Math.max(4.5,8.3/camera.aspect);
          fov = THREE.MathUtils.radToDeg(2*Math.atan(height/(2*reach*Math.hypot(1,tilt))));
          shift = -.30*Math.tan(THREE.MathUtils.degToRad(fov/2))*camera.aspect;
        }
      } else {
        eye.set(-17 * screenWidthBias, 8.2 * screenWidthBias, 1200);
        look.set(0, 1.2, 1200);
        fov = 36;
      }
    } else if (shot === "chase") {
      for (const [i, p] of runnerPositions.entries()) {
        look.copy(p).applyMatrix4(inverseFrame);
        framed[i].x = look.x;
        framed[i].z = look.z;
      }
      if (state.pairChase) {
        const lens = pairChase(framed,state.selected,state.ticketPartner,camera.aspect);
        eye.set(lens.x,lens.height,lens.eyeZ);
        look.set(lens.x,1.25,lens.z);
        fov = lens.fov;
      } else {
        const lens = pursuitLens(framed, state.selected, camera.aspect, z, state.reducedMotion, state.cam === "auto");
        eye.set(focus.x + lens.shoulder, lens.height, focus.z - lens.back);
        look.set(focus.x, lens.aim, focus.z + lens.lead);
        fov = lens.fov;
      }
      fogDensity = .0052;
    } else if (shot === "track") {
      const side = race && z - start > 18 ? tracksideSide(race.plan, state.selected, race.t, screenWidthBias) : -1;
      if (side !== lastTrackSide) cut = true;
      lastTrackSide = side;
      const lens = race && !state.studyMode && !photoPair ? trackingLens(z, start, oval) : null;
      const cameraWidth = (lens?.width ?? 5.95) * screenWidthBias;
      const forward = (lens?.forward ?? 2.7) * screenWidthBias;
      const baseHeight = lens ? lens.height + .3 * (screenWidthBias - 1) : 1.78 * screenWidthBias;
      let height = baseHeight;
      if (parade) {
        height = 2.22 * screenWidthBias;
        fov = 28;
      }
      if (race?.plan[state.selected].line && z - start > 18) {
        for (const [i,p] of runnerPositions.entries()) {
          if (i === state.selected) continue;
          look.copy(p).applyMatrix4(inverseFrame).sub(focus);
          const fraction = side * look.x / cameraWidth;
          if (fraction <= 0 || fraction >= 1.1) continue;
          const gap = Math.abs(look.z - fraction * forward);
          const cover = (1 - THREE.MathUtils.smoothstep(gap, 1.3, 4.5)) *
            (1 - THREE.MathUtils.smoothstep(fraction, 0.85, 1.1));
          const clearHeight = Math.min(5.2 * screenWidthBias, 0.35 + 2.4 / Math.max(0.15, fraction));
          height = Math.max(height, THREE.MathUtils.lerp(baseHeight, clearHeight, cover));
        }
      }
      eye
        .copy(focus)
        .add(
          new THREE.Vector3(
            side * cameraWidth,
            height,
            forward,
          ),
        );
      look.copy(focus).add(new THREE.Vector3(-side * 0.1, lens ? 1.26 : 1.14, lens ? 0.43 : 0.27));
    } else if (shot === "rider") {
      const side = race && z - start > 18 ? tracksideSide(race.plan,state.selected,race.t,screenWidthBias) : -1;
      if (side !== lastTrackSide) cut = true;
      lastTrackSide = side;
      const width = Math.max(1,0.95/camera.aspect);
      look.copy(focus);
      look.x -= 1.60 * Math.tan(field[state.selected].lean);
      look.y += 1.63;
      look.z += 0.58;
      eye.set(look.x+side*2.60*width,look.y+0.15*width,look.z+0.92*width);
      fov = 35;
    } else if (shot === "aerial") {
      eye
        .copy(focus)
        .add(new THREE.Vector3(-3.4, 18.5 * screenWidthBias, -6.2));
      look.copy(focus).add(new THREE.Vector3(0.4, 0.65, -0.2));
      fov = 46;
    } else {
      // Keep the long lens low by moving it closer to the rail on inside runs.
      const lateral = race ? Math.min(7.8, 2.4 * (RAIL_OFFSET + focus.x)) : 7.8;
      eye.copy(focus).add(new THREE.Vector3(-lateral, 2.48, 17 * screenWidthBias));
      look.copy(focus).add(new THREE.Vector3(0.35, 1.12, -0.25));
      fov = 11.8;
    }
    if (race && !judging && !venue && z - start < 18) {
      // A side panel can leave a tall canvas even on a landscape device.
      // Only portrait fullscreen live TV needs the closer six-stall framing.
      const fullGate = state.fieldReplay || !canvasBox.contains(orderStrip);
      const gate = startingLens(shot, camera.aspect, focus.x, framed[rival]?.x, fullGate);
      if (gate) {
        const hold = shot === "track" ? .8 : 3.2;
        const gateView = 1 - THREE.MathUtils.smoothstep(z-start, hold, 18);
        const origin = new THREE.Vector3(...gate.eye), centre = new THREE.Vector3(...gate.target);
        const reach = THREE.MathUtils.lerp(eye.distanceTo(look), origin.distanceTo(centre), gateView);
        eye.lerp(origin, gateView);
        look.lerp(centre, gateView);
        // An orbit must not take a shortcut through the runners.
        if (groupShot) eye.sub(look).setLength(reach).add(look);
        fov = THREE.MathUtils.lerp(fov, gate.fov, gateView);
        // Preserve contrast when a narrow lens moves back to fit the field.
        const radius = Math.hypot(gate.eye[1],gate.eye[2]);
        fogDensity = THREE.MathUtils.lerp(fogDensity, Math.min(fogDensity, .16/radius), gateView);
      }
    }
    const wet = !!state.wet, light = state.light ?? "day";
    for (const actor of actors) actor.setWet?.(wet);
    const sunOffset = lighting(light, wet, oval);
    if (wet && !judging) fogDensity *= 1.48;
    scene.fog.density = fogDensity;
    scenery.land.setConditions(wet, light, sunOffset);
    scenery.land.cheer?.(race);
    scenery.land.update(parade ? ringCentre.z : venue ? venue.target[2] : z,
      race?.t ?? 0, !groupShot, parade ? ringCentre : null, start,
      race && !clean && !judging && z-start < 18 ? state.selected : undefined, studioGate);
    const a = cut ? 1 : 1 - Math.exp(-15 * Math.max(dt, 1 / 60));
    cameraEye.lerp(eye, a);
    cameraAim.lerp(look, a);
    const following = shot === "track" || shot === "tele" || shot === "rider" || shot === "chase";
    camera.position.copy(cameraEye);
    if (race && following) camera.position.y = railCameraHeight(cameraEye.x, cameraEye.y, focus.x);
    aim.copy(cameraAim);
    if (!venue && shot !== "line") {
      camera.position.applyMatrix4(cameraFrame);
      aim.applyMatrix4(cameraFrame);
    }
    camera.lookAt(aim);
    const speed = !race || state.staticPose || state.studyMode ? 0 : race.speeds[state.selected];
    scenery.land.setLens(axis.heading, following ? speed : 0);
    // A side-on shot passes behind the near post at the photo itself.
    // Use the far post for the entire shot, including paused replay seeks.
    setStandView(camera, shot);
    camera.layers.enable(mirrorLayer);
    camera.layers.enable(postLayer);
    if (shot === "line" || shot === "duel")
      camera.layers.disable(camera.position.x > 0 ? postLayer : mirrorLayer);
    let near = 0.08;
    // The long lens can sit beyond the near bank of trees. Keep the complete
    // mounted envelope of every framed runner in front of the clipping plane.
    if (groupShot) {
      camera.updateMatrixWorld();
      let closest = Infinity;
      for (const [i, p] of runnerPositions.entries()) {
        if (rival !== undefined && i !== rival && i !== state.selected) continue;
        markerPoint.copy(p);
        markerPoint.y += mountedViewBounds.height;
        closest = Math.min(closest, -markerPoint.applyMatrix4(camera.matrixWorldInverse).z);
      }
      near = Math.max(near, Math.min(camera.position.distanceTo(aim) * 0.42, closest - mountedViewBounds.radius - 0.5));
    }
    camera.near = near;
    camera.fov = fov / (state.zoom || 1);
    if (unobstructed) {
      const { width, height, top, bottom } = unobstructed;
      // Treat the clear strip as the lens frame, then extend it to fill the canvas.
      camera.setViewOffset(unobstructed.clearWidth ?? width, bottom - top, 0, -top, width, height);
    } else if ((state.studyMode || crossing) && canvasBox.contains(replayDeck)) {
      const { width, height, top } = canvasBox.getBoundingClientRect();
      const bottomInset = Math.max(replayDeck.getBoundingClientRect().height,
        top+height-lowerThird.getBoundingClientRect().top) + 4;
      const topInset = Math.max(0, orderStrip.getBoundingClientRect().bottom - top) + 4;
      const usableHeight = Math.max(height * 0.35, height - topInset - bottomInset);
      const scale = Math.max(1, height / (usableHeight * screenWidthBias));
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(scale * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
      camera.setViewOffset(width, height, 0, (bottomInset - topInset) / 2, width, height);
    } else if (camera.view?.enabled) camera.clearViewOffset();
    camera.updateProjectionMatrix();
    if (freeze || shift || shiftY) {
      // Keep both noses and the post coincident while reserving the left
      // third for the judge's card on a short broadcast window.
      const offset = state.onAirPhoto && camera.aspect > 1.4 && viewHeight < 416 ? .55 : .42;
      camera.projectionMatrix.elements[8] += freeze ? -offset : shift * camera.projectionMatrix.elements[0];
      camera.projectionMatrix.elements[9] += shiftY * camera.projectionMatrix.elements[5];
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    camera.updateMatrixWorld();
    if (state.onPairFrame) {
      const overhead = shot === "duel" && camera.aspect < (state.directDuel ? .8 : 1.18);
      const project = i => {
        // On a bend follow the jockey's head, clear of the nose overhead.
        // In profile a cap pointer can land on another rider in the pack.
        // Put both numbers directly on their own saddlecloths instead.
        const saddle = shot === "duel" && !overhead;
        if (saddle) {
          markerPoint.copy(actors[i].group.position).setY(1.21);
          markerPoint.z -= .32;
          markerPoint.applyMatrix4(runnerFrames[i].matrixWorld);
        } else if (overhead) actors[i].nosePosition(markerPoint);
        else actors[i].riderPosition(markerPoint).setY(2.38);
        markerPoint.project(camera);
        const behind = markerPoint.z > 1;
        return { i, behind, saddle, x:(1 + (behind ? -1 : 1)*markerPoint.x)*viewWidth/2,
          y:(1-markerPoint.y)*viewHeight/2 };
      };
      state.onPairFrame(project(state.selected),project(state.ticketPartner),viewWidth,viewHeight);
    }
    if (postLens) {
      const depth = i => -markerPoint.copy(runnerPositions[i]).setY(1.32).applyMatrix4(camera.matrixWorldInverse).z;
      focusRange = focalRange(shot, depth(state.selected), rival == null ? null : depth(rival), judging, parade);
      if (freeze && state.onAirPhoto) {
        const bank = new THREE.Vector3(RAIL_OFFSET+1,0,LENGTH).project(camera);
        focusRange = {bank};
      }
      pan = lensSweep(speed, race?.remaining ?? LENGTH, following || shot === "duel", state.reducedMotion);
    }
    scenery.cull?.(camera,fogDensity,gl.drawingBufferHeight);
    if (ayan) adjustDetail?.(camera,gl.drawingBufferHeight);
    if (finishGuide) {
      finishGuide.hidden = !crossing && !freeze;
      if (!finishGuide.hidden) {
        const lineX = freeze ? nosePoint.copy(aim).project(camera).x : nosePoint.set(0,1.2,LENGTH).project(camera).x;
        finishGuide.style.left = (lineX+1)*50 + "%";
      }
    }
    if (finishNose) {
      finishNose.hidden = !crossing && !freeze;
      if (!finishNose.hidden) {
        runnerFrames[state.selected].updateMatrixWorld(true);
        actors[state.selected].nosePosition(nosePoint).project(camera);
        finishNose.style.left = (nosePoint.x+1)*50 + "%";
        finishNose.style.top = (1-nosePoint.y)*50 + "%";
      }
    }
    if (rivalNose) {
      rivalNose.hidden = !freeze;
      if (freeze) {
        runnerFrames[rival].updateMatrixWorld(true);
        actors[rival].nosePosition(nosePoint).project(camera);
        rivalNose.style.left = (nosePoint.x + 1) * 50 + "%";
        rivalNose.style.top = (1 - nosePoint.y) * 50 + "%";
      }
    }
    if (hoofMark) {
      const hoof = state.studyHoof;
      hoofMark.hidden = hoof == null;
      if (hoof != null) {
        runnerFrames[state.selected].updateMatrixWorld(true);
        actors[state.selected].hoofPosition(hoof,solePoint).project(camera);
        hoofMark.hidden = Math.abs(solePoint.x) > 1 || Math.abs(solePoint.y) > 1 || Math.abs(solePoint.z) > 1;
        hoofMark.style.left = (solePoint.x + 1) * 50 + "%";
        hoofMark.style.top = (1 - solePoint.y) * 50 + "%";
      }
    }
    if (software && !emptyGate) {
      // The animated meshes have no fixed bind-pose bounds. Cull the whole
      // mounted pair with room for an extended leg and the rider's lean.
      view.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const [i,p] of runnerPositions.entries()) {
        mountedBounds.center.set(p.x, p.y + mountedViewBounds.height, p.z);
        const inPhoto = freeze ? i === state.selected || i === rival : !photoPair || photoPair.includes(i);
        let visible = inPhoto && view.intersectsSphere(mountedBounds);
        if (visible && ayan) {
          const subject = actors[i].group;
          subject.updateWorldMatrix(true,false);
          localView.setFromProjectionMatrix(localProjection.multiplyMatrices(viewProjection,subject.matrixWorld));
          visible = localView.intersectsBox(ayanViewBox);
        }
        runnerFrames[i].visible = visible;
        // The ground shadow can extend into frame while its horse is outside.
        shadowVisible[i] = inPhoto && view.intersectsSphere(mountedBounds);
      }
    }
    const rainTime = wet && !judging ? (parade ? paradeTime : race?.t) : null;
    rain?.(rainTime, aim, camera.position.y, axis.heading,
      shot === "line" || parade ? 0 : race?.speeds[state.selected] ?? 0);
    sun.position.copy(aim).add(sunOffset);
    sun.target.position.copy(aim);
    const launch = race && !judging ? 1 - THREE.MathUtils.smoothstep(z-start, 1.4, 5.4) : 0;
    let focusTag;
    if (trackingMark) {
      trackingMark.hidden = !photoPair && (Boolean(venue) || !!crossing || shot === "track" || shot === "rider" || shot === "chase");
      if (!trackingMark.hidden) {
        if (photoPair) trackingMark.textContent = String(horses[state.selected].number).padStart(2, "0");
        focusTag = placeMarker(trackingMark, state.selected, rival, launch);
      }
    }
    if (rivalMark) {
      const marked = photoPair?.[1] ?? rival;
      rivalMark.hidden = marked === undefined;
      if (!rivalMark.hidden) {
        const bib = String(horses[marked].number).padStart(2, "0");
        if (rivalMark.textContent !== bib) rivalMark.textContent = bib;
        const tag = placeMarker(rivalMark, marked, state.selected, launch);
        if (focusTag && Math.abs(tag.x - focusTag.x) < 28 && Math.abs(tag.y - focusTag.y) < 23) {
          if (tag.y >= 45) trackingMark.style.top = (tag.y - 23) + "px";
          else rivalMark.style.top = (focusTag.y + 23) + "px";
        }
      }
    }
    cut = false;
  }
  const pendingFrames = [];
  let nextFrame = 0, wasStatic = false;
  function draw() {
    if (postLens) postLens.draw(scene, focusRange, pan);
    else renderer.render(scene, camera);
    state.onShutterFrame?.(canvas);
    if (software) {
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (fence) pendingFrames.push(fence);
      gl.flush();
    }
  }
  function render(now) {
    if (!state.visible || document.hidden || !onScreen || (onRaceCourse && state.oval && state.oval !== oval)) {
      lastFrame = 0;
      nextFrame = 0;
      return;
    }
    const still = state.staticPose;
    if (wasStatic !== still) cut = true;
    wasStatic = still;
    if (!cut && (state.paused || still || venueShots[state.cam])) return;
    const focused = document.hasFocus();
    const fps = software ? (state.parade ? (focused ? 20 : 5) : (focused ? 24 : 10)) : (focused ? 60 : 30);
    const interval = 1000 / fps;
    if (!cut && now + 0.8 < nextFrame) return;
    // A foreground software renderer can prepare the next frame while the
    // previous one finishes. Bound the queue to keep cuts and input responsive.
    while (pendingFrames.length) {
      if (gl.clientWaitSync(pendingFrames[0],0,0) === gl.TIMEOUT_EXPIRED) break;
      gl.deleteSync(pendingFrames.shift());
    }
    if (pendingFrames.length >= (focused ? 2 : 1)) return;
    const dt = lastFrame ? Math.min(0.24, (now - lastFrame) / 1000) : 0;
    // Carry the fractional interval across display refreshes, skipping missed
    // slots when the GPU stalls instead of trying to catch up in a burst.
    nextFrame = nextFrame && now - nextFrame < interval ? nextFrame + interval : now + interval;
    if (cut) nextFrame = now + interval;
    lastFrame = now;
    const step = state.paused || venueShots[state.cam] ? 0 : dt * state.speed;
    state.time = (state.time + step) % duration;
    if (Math.abs(state.time - lastTime) > 0.6) cut = true;
    lastTime = state.time;
    place(step);
    if (Math.floor(state.time * 10) !== lastUi) {
      refresh();
      lastUi = Math.floor(state.time * 10);
    }
    draw();
  }
  place(0);
  // The short exhibition has no parade. Allocate the dual shot's target
  // and run its depth composite before the first visible frame. Linking
  // the scene alone still leaves the fullscreen pass for the first tap.
  if (postLens && state.prepareDuel) postLens.draw(scene, focalRange("duel",6,6,false,false), 0);
  draw();
  let cancelWarmup;
  if (postLens && state.parade) {
    const focused = !!focusRange;
    const prepare = () => {
      cancelWarmup = undefined;
      if (state.parade && !document.hidden) postLens.prepareCut(scene, focused);
    };
    if (window.requestIdleCallback) {
      const id = window.requestIdleCallback(prepare, { timeout:900 });
      cancelWarmup = () => window.cancelIdleCallback(id);
    } else {
      const id = setTimeout(prepare, 150);
      cancelWarmup = () => clearTimeout(id);
    }
  }
  renderer.setAnimationLoop(render);
  return {
    screenSeparation(runner, foil) {
      const x = markerPoint.copy(runnerPositions[runner]).setY(1.25).project(camera).x;
      return markerPoint.copy(runnerPositions[foil]).setY(1.25).project(camera).x - x;
    },
    setField(field) {
      actors.forEach((actor, i) => actor.setCoat?.(field[i].coat));
      cut = true;
    },
    async setCourse(next) {
      wanted = next;
      if (next === oval) return;
      const view = await prepareLandscape(next);
      if (wanted !== next || oval === next) return;
      scene.remove(scenery.land.group);
      scenery = view;
      oval = next;
      scene.add(scenery.land.group);
      cut = true;
    },
    stop() {
      cancelWarmup?.();
      renderer.setAnimationLoop(null);
      postLens?.dispose();
    },
    cut: () => {
      cut = true;
    },
    async replace(factory) {
      let next = loadedActors.get(factory);
      if (!next) {
        next = horses.map(factory);
        loadedActors.set(factory, next);
      }
      actors.forEach((old, i) => runnerFrames[i].remove(old.group));
      actors = next;
      actors.forEach((actor, i) => runnerFrames[i].add(actor.group));
      cut = true;
    },
  };
}
