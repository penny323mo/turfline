import { icon } from "./icons.js";
import { liveCameras } from "./broadcast.js";

const $ = id => document.getElementById(id);
const select = selector => document.querySelector(selector);
const prefKey = "turfline.interface";

function preferences() {
  try {
    const stored = JSON.parse(localStorage.getItem(prefKey));
    return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
  } catch { return {}; }
}

export function preferredView(view) {
  const camera = preferences().camera;
  if (!liveCameras.some(c => c.id === camera)) return view;
  return { horse: view.horse, cam: camera };
}

// Inner displays have room for a feed and controls on separate halves.
// Safari may expose only the viewport size. The manual choice works in that case.
function splitLayout(mode) {
  const button = $("split-screen");
  const roomy = matchMedia("(orientation:portrait) and (min-width:560px) and (min-height:700px), " +
    "(orientation:landscape) and (min-width:800px) and (min-height:510px)");
  const folded = matchMedia("(device-posture: folded)");
  const app = $("race-app");
  let lastWidth = innerWidth;
  const splitByDevice = () => folded.matches || window.viewport?.segments?.length === 2;
  function update() {
    // Reflowing the bet form from one to two columns invalidates its old
    // scroll offset. Keep the selection in sight without resetting its inputs.
    if (lastWidth !== innerWidth && !app.hidden && !$("pane-slip").hidden && !$("bet-form").hidden) {
      $("pane-slip").scrollTop = 0;
      const focused = document.activeElement;
      if (focused.matches("#bet-form input:focus, #bet-form select:focus"))
        focused.scrollIntoView({ block: "nearest" });
    }
    lastWidth = innerWidth;
    button.hidden = !roomy.matches;
    const segments = window.viewport?.segments;
    const active = roomy.matches && (mode.value === "split" || (mode.value === "auto" && splitByDevice()));
    button.setAttribute("aria-pressed", String(active));
    if (active) {
      const stacked = innerHeight >= innerWidth;
      const edge = stacked ? "top" : "left";
      const second = segments?.length === 2 && Math.max(...segments.map(s => s[edge]));
      app.style.setProperty("--split-at", second ? second + "px" : stacked ? "50dvh" : "50vw");
      app.dataset.split = stacked ? "rows" : "columns";
    } else {
      app.removeAttribute("data-split");
      app.style.removeProperty("--split-at");
    }
  }
  button.onclick = () => {
    const standard = splitByDevice() ? "flat" : "auto";
    mode.value = app.dataset.split ? standard : "split";
    mode.dispatchEvent(new Event("change"));
  };
  // WebKit can deliver resize before MediaQueryList reflects the new viewport.
  roomy.addEventListener("change", update);
  window.addEventListener("resize", update);
  folded.addEventListener("change", update);
  return update;
}

// Screens own navigation only. The race, wallet and replay still have a single
// owner, even while a player changes tabs or temporarily leaves the broadcast.
export function mountShell({ version, special, challenge, onCamera, onReturn }) {
  const body = document.body;
  const panels = { home: $("lobby"), challenges: $("challenges"), settings: $("settings"), race: $("race-app") };
  const tabs = [...$("race-tabs").querySelectorAll("button")];
  const controls = select(".live-controls");
  const prefs = preferences();
  const camera = $("preferred-camera");
  camera.add(new Option("沿用上次", "last"));
  for (const c of liveCameras) camera.add(new Option(c.name, c.id));
  const settings = { camera, size: $("touch-size"), motion: $("transitions"), layout: $("display-mode") };
  const layout = splitLayout(settings.layout);
  function apply() {
    body.dataset.touch = settings.size.value;
    body.dataset.motion = settings.motion.value;
    layout();
  }
  for (const [key, element] of Object.entries(settings)) {
    if ([...element.options].some(o => o.value === prefs[key])) element.value = prefs[key];
    element.onchange = () => {
      prefs[key] = element.value;
      try { localStorage.setItem(prefKey, JSON.stringify(prefs)); } catch { /* tab only */ }
      apply();
      if (key === "camera" && element.value !== "last") onCamera(element.value);
    };
  }
  apply();
  $("version-stamp").textContent = "V" + version;
  $("home-sound").onclick = () => $("sound-master").click();
  const master = $("sound-master");
  function soundIcon() {
    const active = master.getAttribute("aria-pressed");
    const button = $("home-sound");
    button.setAttribute("aria-busy", master.getAttribute("aria-busy") || "false");
    button.setAttribute("aria-pressed", active);
    button.setAttribute("aria-label", master.getAttribute("aria-label"));
    button.innerHTML = icon(active === "true" ? "speaker" : "muted");
  }
  new MutationObserver(soundIcon).observe(master, { attributes: true, attributeFilter: ["aria-pressed","aria-busy"] });
  soundIcon();
  const slipTab = select('#race-tabs [data-pane="slip"]');
  slipTab.hidden = !!challenge;
  select('[data-action="history-button"]').hidden = !!challenge;
  let phase, lastRound;
  let enter;
  const entered = new Promise(resolve => { enter = resolve; });

  function pane(name, focus = false) {
    const next = tabs.find(tab => tab.dataset.pane === name && !tab.hidden);
    if (!next) return;
    const changed = name !== body.dataset.pane;
    body.dataset.pane = name;
    for (const tab of tabs) {
      const panel = $("pane-" + tab.dataset.pane);
      panel.hidden = tab !== next;
      tab.setAttribute("aria-pressed", String(tab === next));
      if (tab === next) {
        if (changed || (name === "track" && phase === "settled")) panel.scrollTop = 0;
        if (focus) panel.focus({ preventScroll: true });
      }
    }
  }
  for (const tab of tabs) tab.onclick = () => pane(tab.dataset.pane);
  for (const action of document.querySelectorAll("[data-action]"))
    action.onclick = () => $(action.dataset.action).click();

  // Share controls between the camera tray, the settings screen and fullscreen.
  function restore() {
    $("replay-home").append($("replay-deck"));
    $("track-features").prepend($("order-strip"), $("live-story"), $("podium-watch"), $("late-pick"));
    controls.append($("light-picker"), $("audio-controls"));
    $("watch-replay").before($("start"), $("speed"));
  }
  function render() {
    let name = location.hash.slice(1);
    if (name !== "settings" && (!Object.hasOwn(panels, name) || special))
      name = special ? "race" : "home";
    const previous = body.dataset.screen;
    if (previous === "settings" && name !== "settings") controls.append($("light-picker"), $("audio-controls"));
    if (name === "settings") {
      $("mix-options").append($("audio-controls"));
      $("light-options").append($("light-picker"));
    }
    for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== name;
    body.dataset.screen = name;
    if (name === "race") {
      if (previous !== "settings") pane("track");
      enter();
      onReturn();
    }
    if (name !== previous) {
      const page = panels[name];
      page.scrollTop = 0;
      const first = page.querySelector("[data-back], #enter-race, #to-lobby");
      first?.focus({ preventScroll: true });
    }
  }
  function go(name) {
    history.pushState({ turflineFrom: body.dataset.screen }, "", "#" + name);
    render();
  }
  function back() {
    if (body.dataset.screen === "race" && body.dataset.pane !== "track") {
      pane("track", true);
      return;
    }
    if (history.state?.turflineFrom) history.back();
    else if (special && body.dataset.screen === "race") location.assign("./");
    else {
      history.replaceState(null, "", location.pathname + location.search + (special ? "#race" : ""));
      render();
    }
  }
  for (const button of document.querySelectorAll("[data-route]"))
    button.onclick = () => go(button.dataset.route);
  for (const button of document.querySelectorAll("[data-back]")) button.onclick = back;
  $("to-lobby").onclick = () => {
    if (special) location.assign("./");
    else { pane("track"); back(); }
  };
  window.addEventListener("popstate", render);
  window.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.defaultPrevented || $("dialog").open || document.fullscreenElement ||
        $("stage").classList.contains("expanded") || body.dataset.screen === "home") return;
    if (body.dataset.screen === "race" && body.dataset.pane === "track" && phase === "replay")
      $("replay-exit").click();
    else back();
  });
  render();
  return {
    entered, pane, restore,
    sync(race, replay) {
      const current = replay ? "replay" : race.phase;
      if (phase !== current || lastRound !== race.number) {
        phase = current;
        lastRound = race.number;
        body.dataset.phase = phase;
        pane("track");
        $("pane-track").scrollTop = 0;
      }
      if (race.phase === "running") {
        if (!$("pane-slip").contains($("closed"))) $("pane-slip").append($("closed"));
      } else if (!$("pane-track").contains($("closed"))) $("result-context").after($("closed"));
      const next = $("closed").querySelector("#next");
      if (next && !challenge) $("watch-replay").after(next);
      $("entry-title").textContent = race.phase === "running" ? "繼續觀賽" :
        race.phase === "settled" ? "查看賽果" : race.tickets.length ? "繼續賽事" : "進入馬場";
      $("entry-info").textContent = [$("meet-number"), $("meet-name"), $("meet-distance")].map(el => el.textContent).join(" · ");
      $("live-notice").hidden = race.phase !== "running";
      select('#race-tabs [data-pane="track"] span').textContent =
        { open: "亮相圈", running: "直播", settled: "賽果", replay: "重播" }[phase];
      slipTab.querySelector("span").textContent = (phase === "open" ? "投注" : "注單") +
        (race.tickets.length ? " " + race.tickets.length : "");
    },
  };
}
