import { courseOval, courseStart, LENGTH } from "./course.js";
import { horses } from "./data.js";
import { PHOTO_FPS, photoFinish } from "./photo-finish.js";
import { distance, snapshotAt, stopDistance } from "./race.js";
import { lightForRace } from "./race-light.js";
import { surfaceOf } from "./turf-surface.js";

const $ = id => document.getElementById(id);
const player = $("photo-stage"), canvas = $("photo-map"), scene = $("photo-scene");
const slider = $("photo-frame"), verdict = $("photo-verdict");
const randomCase = () => crypto.getRandomValues(new Uint32Array(1))[0];
let clip, cursor, frameNumber, answered, view, pending = true, map, played = 0, correct = 0;

const state = {
  cam: "line", staticPose: true, paused: true, visible: true, time: 0, speed: 1,
  get selected() { return clip.pair[0]; },
  get photoPair() { return clip.pair; },
  get finishReview() { return { other: clip.pair[1] }; },
  get oval() { return courseOval(clip.race); },
  get light() { return lightForRace(clip.race.number); },
  get wet() { return surfaceOf(clip.race).id === "wet"; },
  courseFrame() {
    const { race } = clip, frame = snapshotAt(race, cursor);
    frame.plan = race.plan;
    frame.start = courseStart(race);
    frame.oval = this.oval;
    frame.speeds = race.plan.map((runner, i) => (frame.ds[i] - distance(runner, cursor - 0.05)) / 0.05);
    frame.stops = race.plan.map(stopDistance);
    return frame;
  },
};

function paint() {
  if (!map) return;
  const width = player.clientWidth, height = player.clientHeight;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  if (!width || !height) return;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  map.setTransform(ratio, 0, 0, ratio, 0, 0);
  map.fillStyle = state.wet ? "#283c3a" : "#253b28";
  map.fillRect(0, 0, width, height);
  const line = width * 0.58;
  map.fillStyle = "#f5f1d8";
  map.fillRect(line, height * 0.1, 2, height * 0.8);
  clip.pair.forEach((runner, i) => {
    const horse = horses[runner];
    const head = line + (distance(clip.race.plan[runner], cursor) - LENGTH) * width * 0.065;
    const y = height * (0.35 + i * 0.30);
    map.strokeStyle = "#ffffff25";
    map.beginPath(); map.moveTo(0, y); map.lineTo(width, y); map.stroke();
    map.fillStyle = horse.color;
    map.fillRect(head - 52, y - 12, 44, 24);
    map.beginPath(); map.arc(head - 8, y, 8, 0, 2 * Math.PI); map.fill();
    map.fillStyle = "#081713";
    map.textAlign = "center";
    map.font = "bold 14px system-ui";
    map.fillText(String(horse.number), head - 33, y + 4);
  });
}

function render() {
  slider.max = String(clip.lastFrame - clip.firstFrame);
  slider.value = String(frameNumber - clip.firstFrame);
  const label = "第 " + (frameNumber - clip.firstFrame + 1) + "／" + (clip.lastFrame - clip.firstFrame + 1) + " 格";
  $("photo-frame-label").textContent = label;
  slider.setAttribute("aria-valuetext", label);
  slider.disabled = pending;
  $("photo-back").disabled = pending || frameNumber <= clip.firstFrame;
  $("photo-forward").disabled = pending || frameNumber >= clip.lastFrame;
  $("photo-next").disabled = pending || !answered;
  for (const button of $("photo-answers").children) button.disabled = pending || answered;
  view?.cut();
  paint();
}

function seek(frame) {
  frameNumber = Math.min(clip.lastFrame, Math.max(clip.firstFrame, frame));
  cursor = frameNumber / PHOTO_FPS;
  render();
}

function judge(runner) {
  if (pending || answered) return;
  answered = true;
  played++;
  const hit = runner === clip.winner;
  if (hit) correct++;
  verdict.textContent = (hit ? "判中" : "判錯") + " · " + horses[clip.winner].name + " 先過線，快 " +
    clip.gap.toFixed(3) + " 秒 · 判中 " + correct + "／" + played;
  $("photo-answers").querySelector('[data-runner="' + clip.winner + '"]').dataset.winner = "true";
  cursor = clip.crossing;
  frameNumber = Math.round(cursor * PHOTO_FPS);
  render();
}

function useMap() {
  view?.stop();
  view = null;
  scene.hidden = true;
  canvas.hidden = false;
  for (const id of ["finish-guide", "tracking-mark", "rival-mark"]) $(id).hidden = true;
  if (!map) new ResizeObserver(paint).observe(player);
  map = canvas.getContext("2d");
  player.dataset.render = "2d";
}

async function present(seed) {
  clip = photoFinish(seed);
  answered = false;
  pending = true;
  verdict.textContent = "揀一匹馬交判決。";
  const buttons = clip.pair.map(runner => {
    const button = document.createElement("button"), horse = horses[runner];
    button.type = "button";
    button.dataset.runner = String(runner);
    button.style.setProperty("--silk", horse.color);
    button.textContent = horse.number + " 號 " + horse.name;
    button.onclick = () => judge(runner);
    return button;
  });
  $("photo-answers").replaceChildren(...buttons);
  $("photo-loading").hidden = false;
  seek(clip.firstFrame);
  try {
    if (view) await view.setCourse(state.oval);
    else if (!map) {
      const { startStage } = await import("./stage.js");
      view = await startStage(scene, state, () => {});
      player.dataset.render = "3d";
    }
  } catch (error) {
    console.warn("Photo finish 3D unavailable", error);
    useMap();
  }
  player.dataset.venue = state.oval.id;
  pending = false;
  $("photo-loading").hidden = true;
  render();
}

$("photo-back").onclick = () => seek(frameNumber - 1);
$("photo-forward").onclick = () => seek(frameNumber + 1);
slider.oninput = () => seek(clip.firstFrame + Number(slider.value));
$("photo-next").onclick = () => present(randomCase());
scene.addEventListener("webglcontextlost", () => { useMap(); render(); });
const code = new URLSearchParams(location.search).get("case");
present(/^\d{1,10}$/.test(code ?? "") && Number(code) <= 0xffffffff ? Number(code) : randomCase());
