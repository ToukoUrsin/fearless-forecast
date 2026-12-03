// Rerank a list in place: rows keep their identity (data-key) and slide to their new rank (FLIP).

const EASE_OUT_EXPO = "cubic-bezier(0.16, 1, 0.3, 1)";
const SLIDE_MS = 380;
const ENTER_MS = 220;
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

export function reducedMotion() {
  return reduce.matches;
}

export function rerank(list, items, render) {
  const old = new Map([...list.children].map((li) => [li.dataset.key, li]));
  const before = new Map([...old].map(([key, li]) => [key, li.getBoundingClientRect().top]));
  const keys = new Set(items.map((item) => item.key));
  for (const [key, li] of old) if (!keys.has(key)) li.remove();
  const rows = items.map((item) => {
    const li = render(old.get(item.key) || null, item);
    li.dataset.key = item.key;
    return li;
  });
  rows.forEach((li) => list.append(li));
  if (reducedMotion()) return;
  for (const li of rows) {
    const top = before.get(li.dataset.key);
    if (top === undefined) {
      li.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ENTER_MS, easing: "ease-out" });
      continue;
    }
    const dy = top - li.getBoundingClientRect().top;
    if (Math.abs(dy) > 0.5) {
      li.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: SLIDE_MS, easing: EASE_OUT_EXPO });
    }
  }
}
