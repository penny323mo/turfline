// Measure the part of the fullscreen broadcast shared by the camera and radar.
export function predictionView(stage) {
  if (stage.classList.contains("cinema")) return null;
  const panel = stage.querySelector("#late-pick");
  if (!panel || panel.hidden || (panel.querySelector("#late-options").hidden && !panel.classList.contains("relay-playing") &&
      !panel.classList.contains("cup-playing") &&
      !panel.querySelector("#duel-live:not([hidden]) #duel-contest:not([hidden])"))) return null;
  const { top: origin, left, width, height } = stage.getBoundingClientRect();
  const bounds = panel.getBoundingClientRect();
  const landscape = width > height;
  const top = (landscape ? stage.querySelector("#order-strip").getBoundingClientRect().bottom : bounds.bottom) - origin + 12;
  const bottom = stage.querySelector(".lower-third").getBoundingClientRect().top - origin - 6;
  if (bottom <= top) return null;
  const clearWidth = landscape ? bounds.left - left - 8 : width;
  return { width, height, top, bottom, clearWidth };
}
