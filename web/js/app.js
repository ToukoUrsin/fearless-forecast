// Hash router: #lint (default), #series, #replay, #plan, #proof, each optionally with ?state (see hash.js). Each screen's module
// loads the first time it is shown; a hash change within a screen goes to its hashChanged.

import { parseHash } from "./hash.js";

const SCREENS = {
  lint: () => import("./linter.js"),
  series: () => import("./series.js"),
  replay: () => import("./replay.js"),
  plan: () => import("./plan.js"),
  proof: () => import("./proof.js"),
};
const EARLIER = new Set(["series", "replay", "plan"]);
const TITLES = { lint: "Draft Linter", series: "Series", replay: "Replay", plan: "Plan", proof: "Proof" };

let current = null;
const modules = {};

function routeName() {
  const { route } = parseHash(location.hash);
  return SCREENS[route] ? route : "lint";
}

async function show() {
  const name = routeName();
  if (name === current) {
    if (modules[name] && modules[name].hashChanged) await modules[name].hashChanged();
    return;
  }
  const moving = current !== null;
  if (current && modules[current] && modules[current].pause) modules[current].pause();
  current = name;
  document.body.dataset.route = name;
  for (const section of document.querySelectorAll("[data-screen]")) section.hidden = section.dataset.screen !== name;
  const strip = document.querySelector(".earlier-strip");
  if (strip) strip.hidden = !EARLIER.has(name);
  for (const link of document.querySelectorAll("[data-nav]")) {
    if (link.dataset.nav === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  document.title = `${TITLES[name]} · Fearless Forecast`;
  const section = document.querySelector(`[data-screen="${name}"]`);
  modules[name] = modules[name] || (await SCREENS[name]());
  if (current !== name) return;
  await modules[name].mount(section);
  if (moving && current === name) {
    window.scrollTo(0, 0);
    const heading = section.querySelector("h2");
    if (heading) heading.focus({ preventScroll: true });
  }
}

function onKey(e) {
  if (current === "replay" && modules.replay) modules.replay.onKey(e);
}

window.addEventListener("hashchange", show);
document.addEventListener("keydown", onKey);
show();
