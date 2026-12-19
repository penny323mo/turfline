import { localCantonese } from "./booth.js";
import { raceAudio } from "./race-audio.js";

const key = "turfline-sound";

function preferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && ["music", "effects", "muted"].every(k => typeof saved[k] === "boolean") &&
        (saved.music || saved.effects || saved.commentary === true)) {
      // Existing players previously opted in per session. Keep their mix.
      return { ...saved, commentary:saved.commentary === true, source:saved.source === "device" ? "device" : "booth" };
    }
  } catch { /* Storage may be unavailable in private browsing. */ }
  return { music: true, effects: true, commentary: true, source: "booth", muted: false };
}

export function soundControls(sync, status) {
  const master = document.getElementById("sound-master");
  const source = document.getElementById("call-source");
  const channels = [
    [document.getElementById("music"), "music", "音樂"],
    [document.getElementById("sound"), "effects", "音效"],
    [document.getElementById("commentary"), "commentary", "報馬"],
  ];
  const prefs = preferences();
  const audio = raceAudio(render);
  function checkVoice() {
    const device = source.querySelector('[value="device"]');
    device.disabled = !localCantonese();
    device.textContent = device.disabled ? "裝置未有粵語聲" : "裝置朗讀字幕";
    const next = prefs.source === "device" && !device.disabled ? "device" : "booth";
    if (source.value !== next) {
      source.value = next;
      if (audio.active && prefs.commentary) apply();
    }
  }
  checkVoice();
  window.speechSynthesis?.addEventListener?.("voiceschanged",checkVoice);
  source.onchange = () => {
    prefs.source = source.value;
    save();
    if (audio.active && prefs.commentary) apply();
  };
  let started = false, opening = false, request = 0;

  // The output can be connected while its only selected channel is
  // loading or unavailable. The master must reflect what can actually play.
  function soloBooth(state) {
    return audio.active && prefs.commentary && !prefs.music && !prefs.effects && audio.boothState === state;
  }
  function render() {
    const retry = soloBooth("unavailable");
    const pending = opening && !audio.active || soloBooth("loading");
    const on = audio.active && !pending && !retry;
    master.setAttribute("aria-busy", String(pending));
    master.setAttribute("aria-pressed", String(on));
    master.setAttribute("aria-label", pending ? "正在接通，撳一下取消" : on ? "全部靜音" :
      retry ? "報馬暫時未能播放，撳一下重試" : "開啟遊戲聲音");
    master.querySelector("span").textContent = pending ? "接通" : on ? "有聲" : retry ? "重試" : "開聲";
    for (const [button, name, label] of channels) {
      const selected = audio.active && prefs[name];
      if (selected && name === "commentary" && audio.boothState === "unavailable") {
        const prefix = document.createElement("span");
        prefix.textContent = "報馬";
        button.replaceChildren(prefix, "重試");
        button.setAttribute("aria-label","報馬音檔未能載入，撳一下重試");
        button.setAttribute("aria-pressed","false");
        continue;
      }
      const active = selected && (name !== "commentary" || audio.boothState !== "loading");
      const state = document.createElement("span");
      const busy = selected && !active || pending && prefs[name];
      state.textContent = active ? " 開" : busy ? " …" : " 關";
      button.replaceChildren(label,state);
      button.setAttribute("aria-label", (active || busy ? "關閉" : "開啟") + label);
      button.setAttribute("aria-pressed", String(active));
    }
  }

  async function apply(sample = false) {
    const id = ++request;
    const play = started && !prefs.muted && !document.hidden;
    opening = play && !audio.active;
    render();
    try {
      await audio.setChannels(play && prefs.music, play && prefs.effects,
        play && prefs.commentary ? source.value : undefined);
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

  function save() {
    try { localStorage.setItem(key, JSON.stringify(prefs)); } catch { /* Use this tab only. */ }
  }
  function choose(sample) {
    started = true;
    save();
    apply(sample);
  }
  master.onclick = () => {
    prefs.muted = opening || audio.active && !soloBooth("unavailable");
    choose(!prefs.music);
  };
  for (const [button, name] of channels) {
    button.onclick = () => {
      if (name === "commentary" && audio.boothState === "unavailable") {
        apply();
        return;
      }
      const others = channels.map(([,key]) => key).filter(key => key !== name);
      const enable = !(audio.active || opening) || !prefs[name];
      // The last channel doubles as mute. Remember its mix for the next unmute.
      prefs.muted = !enable && !others.some(key => prefs[key]);
      if (!audio.active && !opening) for (const key of others) prefs[key] = false;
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
