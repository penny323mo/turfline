import { raceAudio } from "./race-audio.js";

const key = "turfline-sound";

function preferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && ["music", "effects", "muted"].every(k => typeof saved[k] === "boolean") &&
        (saved.music || saved.effects)) return saved;
  } catch { /* Storage may be unavailable in private browsing. */ }
  return { music: true, effects: true, muted: false };
}

export function soundControls(sync, status) {
  const master = document.getElementById("sound-master");
  const commentary = document.getElementById("commentary");
  const channels = [
    [document.getElementById("music"), "music", "音樂"],
    [document.getElementById("sound"), "effects", "音效"],
  ];
  const prefs = preferences();
  const audio = raceAudio(render);
  const speaking = () => commentary.getAttribute("aria-pressed") === "true";
  let started = false, opening = false, request = 0;

  function render() {
    const on = audio.active || speaking();
    const pending = opening && !on;
    master.setAttribute("aria-busy", String(pending));
    master.setAttribute("aria-pressed", String(on));
    master.setAttribute("aria-label", pending ? "正在接通，撳一下取消" : on ? "全部靜音" : "開啟遊戲聲音");
    master.querySelector("span").textContent = pending ? "接通" : on ? "有聲" : "開聲";
    for (const [button, name, label] of channels) {
      const active = audio.active && prefs[name];
      button.textContent = label + (active ? " 開" : pending && prefs[name] ? " …" : " 關");
      button.setAttribute("aria-label", (active ? "關閉" : "開啟") + label);
      button.setAttribute("aria-pressed", String(active));
    }
  }

  async function apply(sample = false) {
    const id = ++request;
    const play = started && !prefs.muted && !document.hidden;
    opening = play && !audio.active;
    render();
    try {
      await audio.setChannels(play && prefs.music, play && prefs.effects);
      if (id !== request) return;
      if (audio.active) {
        sync();
        if (sample) audio.cue();
      }
    } catch {
      if (id === request && play) status("暫時未能播放，請再撳「開聲」。");
    }
    if (id === request) {
      opening = false;
      render();
    }
  }

  function choose(sample) {
    started = true;
    try { localStorage.setItem(key, JSON.stringify(prefs)); } catch { /* Use this tab only. */ }
    apply(sample);
  }
  master.onclick = () => {
    prefs.muted = opening || audio.active || speaking();
    if (speaking()) commentary.click();
    choose(!prefs.music);
  };
  commentary.addEventListener("click", render);
  for (const [button, name] of channels) {
    button.onclick = () => {
      const other = name === "music" ? "effects" : "music";
      const enable = !(audio.active || opening) || !prefs[name];
      // The last channel doubles as mute. Remember its mix for the next unmute.
      prefs.muted = !enable && !prefs[other];
      if (!audio.active && !opening) prefs[other] = false;
      if (!prefs.muted) prefs[name] = enable;
      choose(enable && name === "effects");
    };
  }

  function unlock() {
    if (prefs.muted || opening || audio.active || document.hidden) return;
    started = true;
    apply();
  }
  function hide() {
    ++request;
    opening = false;
    audio.setChannels(false, false).catch(() => {});
    render();
  }
  function restore() {
    if (started && !prefs.muted && !document.hidden && !audio.active) apply();
  }
  document.addEventListener("visibilitychange", () => document.hidden ? hide() : restore());
  window.addEventListener("pagehide", hide);
  window.addEventListener("pageshow", restore);
  render();
  return { audio, unlock };
}
