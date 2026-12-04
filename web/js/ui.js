// Small DOM helpers shared by the screens: elements, champion tiles, icons, runner rows, notices.

const ICONS = {
  play: '<path d="M6 4.5v11l9-5.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M6.5 4.5v11M13.5 4.5v11"/>',
  back: '<path d="M12.5 4.5 7 10l5.5 5.5"/>',
  forward: '<path d="M7.5 4.5 13 10l-5.5 5.5"/>',
  check: '<path d="m4 10.5 4 4 8-9"/>',
  cross: '<path d="m5 5 10 10M15 5 5 15"/>',
  retry: '<path d="M15.5 7.5A6 6 0 1 0 16 12"/><path d="M16 3.5v4h-4"/>',
  out: '<path d="M8 4.5H4.5v11h11V12"/><path d="M11 4.5h4.5V9M15.5 4.5 9 11"/>',
  flag: '<path d="M5 17V3.5M5 4h9l-2 3.5 2 3.5H5"/>',
  search: '<circle cx="8.5" cy="8.5" r="5"/><path d="m12.5 12.5 4 4"/>',
};

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value === null || value === undefined) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export function icon(name) {
  const t = document.createElement("template");
  t.innerHTML = `<svg class="icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}

// A champion name; scratched greys it out, read aloud with label (default "scratched").
export function tile(name, { scratched = false, label = "scratched", tag = "span", ...attrs } = {}) {
  const node = el(tag, { class: scratched ? "tile is-scratched" : "tile", ...attrs }, name);
  if (scratched) node.append(el("span", { class: "visually-hidden", text: ` (${label})` }));
  return node;
}

export function pct(p) {
  const v = p * 100;
  return v < 1 ? "<1%" : `${Math.round(v)}%`;
}

export function ordinal(n) {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th";
  return `${n}${tail}`;
}

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function formatDate(iso) {
  return DATE.format(new Date(iso));
}

export function cleanName(name) {
  return name.trim();
}

export const SIDE_NAMES = { blue: "Blue side", red: "Red side" };

// One side of a draft board: its team, then numbered ban and pick slots. slots: {ban: [li], pick: [li]}.
export function boardSide(side, team, slots) {
  return el("section", { class: `side side-${side}`, "aria-label": `${SIDE_NAMES[side]}: ${team}` },
    el("header", { class: "side-head" }, el("span", { class: "side-name", text: SIDE_NAMES[side] }), el("span", { class: "side-team", text: team })),
    el("p", { class: "col-head", text: "Bans" }), el("ol", { class: "slots bans" }, slots.ban),
    el("p", { class: "col-head", text: "Picks" }), el("ol", { class: "slots picks" }, slots.pick));
}

// An empty slot for action index (0-based), numbered as in the draft order.
export function boardSlot(index) {
  return el("li", { class: "slot" }, el("span", { class: "slot-no", text: index + 1 }), el("span", { class: "slot-champ" }));
}

// One runner row: rank, champion, chance, why, and a thin bar relative to the top runner. Reused across reranks.
// With item.onpick the champion is a button that takes it.
export function runnerRow(li, item) {
  if (!li) {
    const name = item.onpick
      ? tile(item.champion, { tag: "button", type: "button", onclick: item.onpick, "aria-label": `Put ${item.champion} on the board` })
      : tile(item.champion);
    li = el("li", { class: "runner" },
      el("span", { class: "runner-rank" }),
      el("span", { class: "runner-name" }, name, el("span", { class: "mark" })),
      el("span", { class: "runner-pct" }),
      el("span", { class: "runner-why" }),
      el("span", { class: "runner-bar", "aria-hidden": "true" }, el("i")));
  }
  li.querySelector(".runner-rank").textContent = item.rank;
  const why = li.querySelector(".runner-why");
  why.textContent = item.why || "";
  why.hidden = !item.why;
  const chance = item.p !== null && item.p !== undefined;
  li.querySelector(".runner-pct").textContent = chance ? pct(item.p) : "";
  li.querySelector(".runner-bar").hidden = !chance;
  if (chance) li.querySelector(".runner-bar i").style.width = `${Math.max(2, (item.p / item.top) * 100)}%`;
  li.classList.toggle("is-called", item.called === true);
  const mark = li.querySelector(".mark");
  mark.replaceChildren(...(item.called ? [icon("check"), "Called"] : []));
  return li;
}

// top: [{champion, p, why}], why being the runner's one-line reason (optional).
export function runnerItems(top) {
  const best = top.length ? top[0].p : 1;
  return top.map((r, i) => ({ key: r.champion, champion: r.champion, p: r.p, why: r.why, top: best, rank: i + 1 }));
}

// The forecast list in a slot that folds it behind a closed disclosure (summary: its title) when another list is the
// one to act on. {node, details, list}; setFolded moves the list in and out.
export function forecastFold(list, summary) {
  const details = el("details", { class: "forecast-fold" }, el("summary", { class: "col-head", text: summary }));
  return { node: el("div", { class: "forecast-slot" }, details, list), details, list };
}

// folded: the list goes into the disclosure, closed; otherwise it shows openly and the disclosure is hidden.
export function setFolded(fold, folded) {
  const inside = fold.list.parentNode === fold.details;
  if (folded && !inside) {
    fold.details.open = false;
    fold.details.append(fold.list);
  } else if (!folded && inside) {
    fold.node.append(fold.list);
  }
  fold.details.hidden = !folded;
}

export function notice(message, retry) {
  return el("div", { class: "notice", role: "alert" },
    el("p", { text: message }),
    retry && el("button", { class: "btn", type: "button", onclick: retry }, icon("retry"), "Try again"));
}

export const LOAD_FAILED = "The draft data did not load. Check your connection and try again.";
