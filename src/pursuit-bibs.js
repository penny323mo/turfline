import { horses } from "./data.js";

// Measure only on a layout change. Positions are CSS pixels from the same
// camera used for this frame, including the off-axis finish lens.
export function trackBibs() {
  const $ = id => document.getElementById(id);
  const header = document.querySelector("header");
  let top, bottom, left, right, gap;
  const measure = () => {
    const review = !$("review").hidden;
    const head = (review ? $("review-head") : header).getBoundingClientRect();
    top = Math.max(head.bottom,$("progress").getBoundingClientRect().bottom)+20;
    bottom = (review ? $("deck") : $("live")).getBoundingClientRect().top-22;
    left = head.left+20;
    right = head.right-20;
    gap = review ? [$("segment").parentElement.getBoundingClientRect().right+24,
      $("review-gap").getBoundingClientRect().left-24] : null;
  };
  const observer = new ResizeObserver(measure);
  for (const el of [header,$("progress"),$("live"),$("deck"),$("review-head")]) observer.observe(el);
  return pairLabels((w,h) => {
    if ($("live").hidden && $("review").hidden) return;
    if (!bottom || bottom<top) measure();
    return {top,bottom,left,right,gap};
  });
}

// A split-screen board has a separate viewport and no overlay deck.
export function pairLabels(bounds) {
  const labels = [...document.getElementById("bibs").children];
  let top,bottom,left,right,gap;
  const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
  function place(point, slot, w, h) {
    const el = labels[slot];
    if (el.runner !== point.i) {
      el.runner = point.i;
      el.textContent = String(point.i+1).padStart(2,"0");
      el.style.setProperty("--silk",horses[point.i].color);
    }
    const edge = point.behind ? (point.x < w/2 ? -1 : 1) : point.x<0 ? -1 : point.x>w ? 1 : 0;
    const x = edge < 0 ? left : edge > 0 ? right : clamp(point.x,left,right);
    const ceiling = gap && x>gap[0] && x<gap[1] ? 24 : top;
    const y = clamp(edge ? h*.49 : point.y-(point.saddle ? 0 : 24),ceiling,bottom);
    const side = edge < 0 ? "left" : edge > 0 ? "right" : point.saddle ? "saddle" : "";
    if (el.dataset.side !== side) el.dataset.side = side;
    return {x,y,ceiling};
  }
  return (focus,other,w,h) => {
    const box = bounds(w,h);
    if (!box) return;
    ({top,bottom,left,right,gap} = box);
    const a = place(focus,0,w,h), b = place(other,1,w,h);
    if (Math.abs(a.x-b.x)<42 && Math.abs(a.y-b.y)<36) {
      const upper = a.y < b.y ? a : b;
      const lower = a.y < b.y ? b : a;
      upper.y = Math.max(upper.ceiling,lower.y-38);
      lower.y = Math.min(bottom,upper.y+38);
    }
    for (const [i,p] of [a,b].entries()) {
      labels[i].style.transform = "translate3d("+Math.round(p.x)+"px,"+Math.round(p.y)+"px,0)";
    }
  };
}
