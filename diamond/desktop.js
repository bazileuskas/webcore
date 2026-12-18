"use strict";
/*global GAMES, APPS*/

// The Minimalist Desktop (Diamond): windows you can drag, resize and stack,
// a taskbar, a clock, and a launcher (Ctrl K). Browse, Games, Watch, AI and
// Apps are the normal Minimalist pages, loaded in windows with ?embed=1; the
// other apps are built here.

const $ = (id) => document.getElementById(id);

const store = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(`diamond.${key}`)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try { localStorage.setItem(`diamond.${key}`, JSON.stringify(value)); } catch {}
  },
};

// Makes an element: el("button", { class: "x", onclick: fn }, "text").
// "html" is only ever given this file's own icons.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name === "class") node.className = value;
    else if (name === "html") node.innerHTML = value;
    else if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (value === true) node.setAttribute(name, "");
    else if (value !== false && value != null) node.setAttribute(name, value);
  }
  node.append(...children);
  return node;
}

const svg = (paths) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;

const ICONS = {
  browse: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18"/>'),
  games: svg('<rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M7.5 10.5v4"/><path d="M5.5 12.5h4"/><path d="M15.5 11.5h.01"/><path d="M17.5 13.5h.01"/>'),
  watch: svg('<rect x="3" y="5" width="18" height="14" rx="3.5"/><path d="M10 9.5v5l4.5-2.5z"/>'),
  ai: svg('<path d="M11 3.5l1.9 4.6 4.6 1.9-4.6 1.9L11 16.5l-1.9-4.6L4.5 10l4.6-1.9z"/><path d="M18 14.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/>'),
  apps: svg('<rect x="4" y="4" width="6.5" height="6.5" rx="1.75"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.75"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.75"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.75"/>'),
  notes: svg('<path d="M6.5 3.5h7.5l4 4v12a1 1 0 0 1-1 1h-10.5a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z"/><path d="M13.5 3.5V8h4.5"/><path d="M9 12.5h6"/><path d="M9 16h4"/>'),
  code: svg('<path d="M8.5 8 4.5 12l4 4"/><path d="M15.5 8l4 4-4 4"/><path d="M13.5 5.5l-3 13"/>'),
  calc: svg('<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M8.5 7.5h7"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01"/>'),
  focus: svg('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V10"/><path d="M9.5 2.5h5"/><path d="M18.5 6.5l1.2-1.2"/>'),
  settings: svg('<path d="M4 7h9"/><path d="M17 7h3"/><path d="M4 17h3"/><path d="M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
};

const APP_LIST = [
  { id: "browse", name: "Browser", page: "browse", multi: true, size: [1040, 680] },
  { id: "games", name: "Games", page: "games", size: [940, 640] },
  { id: "watch", name: "Watch", page: "watch", size: [920, 640] },
  { id: "ai", name: "AI", page: "ai", size: [760, 660] },
  { id: "apps", name: "Apps", page: "apps", size: [880, 600] },
  { id: "notes", name: "Notepad", size: [720, 500], build: buildNotes },
  { id: "code", name: "Code", size: [1020, 620], build: buildCode },
  { id: "calc", name: "Calculator", size: [300, 450], fixed: true, build: buildCalc },
  { id: "focus", name: "Focus", size: [340, 440], fixed: true, build: buildFocus },
  { id: "settings", name: "Settings", size: [540, 560], build: buildSettings },
];
const APP = Object.fromEntries(APP_LIST.map((app) => [app.id, app]));
const PINNED = ["browse", "games", "watch", "ai", "notes", "code"];
const MAC = /Mac|iPhone|iPad/.test(navigator.platform);

/* ---------- Messages ---------- */

const toast = $("toast");

function showMessage(message, hint = "Tap to close") {
  toast.replaceChildren(message, el("small", {}, hint));
  toast.hidden = false;
}

toast.addEventListener("click", () => { toast.hidden = true; });

/* ---------- Settings ---------- */

const settings = { wallpaper: "dots", bigClock: true, clock24: false, ...store.get("settings", {}) };

function applySettings() {
  document.documentElement.dataset.wallpaper = settings.wallpaper;
  document.documentElement.dataset.bigClock = settings.bigClock ? "on" : "off";
  tickClock();
}

function saveSettings() {
  store.set("settings", settings);
  applySettings();
}

/* ---------- Clock ---------- */

function tickClock() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", hour12: !settings.clock24 }).formatToParts(now);
  const time = parts.filter((part) => part.type !== "dayPeriod").map((part) => part.value).join("").trim();
  const period = parts.find((part) => part.type === "dayPeriod")?.value ?? "";
  $("clock-time").textContent = time;
  $("clock-period").textContent = period;
  $("clock-date").textContent = now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  $("task-clock").textContent = period ? `${time} ${period}` : time;
}

/* ---------- Windows ---------- */

const layer = $("windows");
const small = matchMedia("(max-width: 719px)");
const windows = [];
const spots = store.get("spots", {});
let active = null;
let topZ = 10;
let cascade = 0;

function openApp(id, options = {}) {
  const app = APP[id];
  if (!app) return null;
  if (!app.multi) {
    const open = windows.find((win) => win.app === app);
    if (open) {
      showWindow(open);
      return open;
    }
  }
  const win = createWindow(app, options);
  windows.push(win);
  layer.append(win.el);
  place(win);
  showWindow(win);
  return win;
}

function createWindow(app, options) {
  const win = { app, el: null, frame: null, rect: null, max: false, min: false, cleanup: [] };
  const title = el("span", { class: "win-title" }, app.name);
  const button = (kind, label, paths, action) =>
    el("button", { type: "button", class: kind, title: label, "aria-label": label, html: svg(paths), onclick: action });
  const bar = el("header", { class: "win-bar" },
    el("span", { class: "win-icon", html: ICONS[app.id] }),
    title,
    el("div", { class: "win-buttons" },
      button("min", "Minimize", '<path d="M6.5 12h11"/>', () => minimize(win)),
      button("max", "Maximize", '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>', () => setMax(win, !win.max)),
      button("close", "Close", '<path d="M7 7l10 10"/><path d="M17 7 7 17"/>', () => closeWindow(win))));
  const body = el("div", { class: "win-body" });
  win.el = el("section", { class: app.fixed ? "win fixed" : "win", role: "dialog", "aria-label": app.name }, bar, body);
  win.title = title;

  if (app.page) {
    const params = new URLSearchParams({ embed: "1" });
    if (options.q) params.set("q", options.q);
    win.frame = el("iframe", {
      src: `/?${params}#${app.page}`,
      title: app.name,
      allow: "fullscreen; autoplay; gamepad; clipboard-write; encrypted-media; picture-in-picture",
      allowfullscreen: true,
    });
    // Clicks on a window in the back only bring it to the front, since
    // clicks inside a page can't be seen from here.
    body.append(win.frame, el("div", { class: "win-shield" }));
    win.el.classList.add("has-frame");
  } else {
    app.build(body, win);
  }

  if (!app.fixed) {
    const grip = el("span", { class: "win-resize", "aria-hidden": "true" });
    grip.addEventListener("pointerdown", (e) => startResize(win, e));
    win.el.append(grip);
  }
  win.el.addEventListener("pointerdown", () => focusWindow(win), true);
  bar.addEventListener("pointerdown", (e) => startDrag(win, e));
  bar.addEventListener("dblclick", (e) => {
    if (!e.target.closest("button")) setMax(win, !win.max);
  });
  return win;
}

const area = () => ({ w: layer.clientWidth, h: layer.clientHeight });

// Where a new window goes: where this app was last left, or near the middle,
// each new one a little lower and to the right.
function place(win) {
  const { w: width, h: height } = area();
  const saved = spots[win.app.id];
  let [w, h] = win.app.size;
  if (saved && !win.app.fixed) ({ w, h } = saved);
  w = Math.min(w, width - 16);
  h = Math.min(h, height - 16);
  let x;
  let y;
  if (saved && !win.app.multi) {
    ({ x, y } = saved);
  } else {
    x = (width - w) / 2 + cascade;
    y = Math.max(8, (height - h) / 2.5) + cascade;
    cascade = (cascade + 28) % 140;
  }
  setRect(win, { x, y, w, h });
  if (small.matches) setMax(win, true);
}

// Moves and sizes a window, keeping its title bar on screen.
function setRect(win, rect) {
  const { w: width, h: height } = area();
  const w = Math.round(Math.max(280, Math.min(rect.w, width)));
  const h = Math.round(Math.max(180, Math.min(rect.h, height)));
  const x = Math.round(Math.min(Math.max(rect.x, 120 - w), width - 120));
  const y = Math.round(Math.min(Math.max(rect.y, 0), height - 44));
  win.rect = { x, y, w, h };
  Object.assign(win.el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
}

function remember(win) {
  spots[win.app.id] = { ...win.rect };
  store.set("spots", spots);
}

function focusWindow(win) {
  if (active === win && Number(win.el.style.zIndex) === topZ) return;
  win.el.style.zIndex = String(++topZ);
  if (active !== win) {
    active?.el.classList.remove("active");
    active = win;
    win.el.classList.add("active");
    renderTaskbar();
  }
}

function showWindow(win) {
  win.min = false;
  win.el.hidden = false;
  focusWindow(win);
  renderTaskbar();
}

// Gives the front to the highest window still showing, if there is one.
function focusTopmost() {
  const showing = windows.filter((win) => !win.min);
  const top = showing.sort((a, b) => Number(a.el.style.zIndex) - Number(b.el.style.zIndex)).at(-1);
  active?.el.classList.remove("active");
  active = null;
  if (top) focusWindow(top);
  renderTaskbar();
}

function minimize(win) {
  win.min = true;
  win.el.hidden = true;
  if (active === win) focusTopmost();
  else renderTaskbar();
}

function setMax(win, on) {
  if (small.matches) on = true;
  win.max = on;
  win.el.classList.toggle("max", on);
}

function closeWindow(win) {
  for (const undo of win.cleanup) undo();
  windows.splice(windows.indexOf(win), 1);
  win.el.classList.add("closing");
  win.el.style.pointerEvents = "none";
  setTimeout(() => win.el.remove(), 160);
  if (active === win) focusTopmost();
  else renderTaskbar();
}

// Follows the pointer for a drag. Pages in windows would swallow the pointer
// as it passes over them, so they ignore it until the drag ends.
function track(e, target, onMove, onEnd) {
  document.body.classList.add("moving");
  try { target.setPointerCapture(e.pointerId); } catch {}
  const end = () => {
    document.body.classList.remove("moving");
    target.removeEventListener("pointermove", onMove);
    target.removeEventListener("pointerup", end);
    target.removeEventListener("pointercancel", end);
    onEnd();
  };
  target.addEventListener("pointermove", onMove);
  target.addEventListener("pointerup", end);
  target.addEventListener("pointercancel", end);
}

function startDrag(win, e) {
  if (e.button !== 0 || win.max || e.target.closest("button")) return;
  e.preventDefault();
  const { x, y } = win.rect;
  const startX = e.clientX;
  const startY = e.clientY;
  track(e, e.currentTarget,
    (ev) => setRect(win, { ...win.rect, x: x + ev.clientX - startX, y: y + ev.clientY - startY }),
    () => remember(win));
}

function startResize(win, e) {
  if (e.button !== 0 || win.max) return;
  e.preventDefault();
  const { w, h } = win.rect;
  const startX = e.clientX;
  const startY = e.clientY;
  track(e, e.currentTarget,
    (ev) => setRect(win, { ...win.rect, w: w + ev.clientX - startX, h: h + ev.clientY - startY }),
    () => remember(win));
}

addEventListener("resize", () => {
  for (const win of windows) {
    setRect(win, win.rect);
    if (small.matches) setMax(win, true);
  }
});

/* ---------- Desktop icons and taskbar ---------- */

function renderIcons() {
  $("icons").replaceChildren(...APP_LIST.map((app) =>
    el("button", { type: "button", class: "icon-app", onclick: () => openApp(app.id) },
      el("span", { class: "glyph", html: ICONS[app.id] }),
      el("span", { class: "icon-name" }, app.name))));
}

function renderTaskbar() {
  const ids = [...new Set([...PINNED, ...windows.map((win) => win.app.id)])];
  $("task-apps").replaceChildren(...ids.map((id) => {
    const app = APP[id];
    const open = windows.some((win) => win.app === app);
    const front = active?.app === app;
    return el("button", {
      type: "button",
      class: `task${open ? " running" : ""}${front ? " active" : ""}`,
      title: app.name,
      "aria-label": app.name,
      html: ICONS[id],
      onclick: () => taskClick(app),
    });
  }));
}

// Taskbar buttons open an app, bring it to the front, or tuck it away if
// it's already in front.
function taskClick(app) {
  const open = windows.filter((win) => win.app === app);
  if (!open.length) return openApp(app.id);
  if (active?.app === app) return minimize(active);
  const latest = open.sort((a, b) => Number(a.el.style.zIndex) - Number(b.el.style.zIndex)).at(-1);
  showWindow(latest);
}

$("start").addEventListener("click", () => (launcher.hidden ? openLauncher() : closeLauncher()));

/* ---------- Launcher (Ctrl K) ---------- */

const launcher = $("launcher");
const launcherInput = $("launcher-input");
const launcherList = $("launcher-list");
let picks = [];
let picked = 0;

// Same rule as Browse: URLs and things like "example.com" open as sites;
// everything else is a search.
function toUrl(input) {
  const text = input.trim();
  try {
    const url = new URL(text);
    if (url.protocol === "http:" || url.protocol === "https:") return url.href;
  } catch {}
  if (!/\s/.test(text) && /^[^/]+\.[a-z]{2,}(?:[/:?#]|$)/i.test(text)) return `https://${text}`;
  return null;
}

function findPicks(query) {
  const text = query.trim();
  const words = text.toLowerCase();
  const matches = (name) => name.toLowerCase().includes(words);
  const found = APP_LIST.filter((app) => matches(app.name))
    .map((app) => ({ label: app.name, kind: "App", icon: ICONS[app.id], run: () => openApp(app.id) }));
  if (!text) return found;
  for (const site of APPS.filter((site) => matches(site.name)).slice(0, 4)) {
    found.push({ label: site.name, kind: "Site", image: `/api/icon/${site.domain}`, run: () => openApp("browse", { q: site.url }) });
  }
  for (const game of GAMES.filter((game) => matches(game.name)).slice(0, 6)) {
    found.push({ label: game.name, kind: game.category, letter: game.icon, run: () => openApp("browse", { q: game.url }) });
  }
  const url = toUrl(text);
  found.push(url
    ? { label: `Open ${url.replace(/^https:\/\//, "")}`, kind: "Web", icon: ICONS.browse, run: () => openApp("browse", { q: url }) }
    : { label: `Search the web for “${text}”`, kind: "Web", icon: ICONS.search, run: () => openApp("browse", { q: text }) });
  return found;
}

function renderPicks() {
  launcherList.replaceChildren(...picks.map((pick, index) => {
    const glyph = el("span", { class: "glyph" });
    if (pick.icon) glyph.innerHTML = pick.icon;
    else if (pick.image) {
      const img = el("img", { src: pick.image, alt: "" });
      img.addEventListener("error", () => img.replaceWith(pick.label[0]));
      glyph.append(img);
    } else glyph.textContent = pick.letter;
    const item = el("li", { role: "option", id: `pick-${index}`, "aria-selected": String(index === picked) },
      glyph, el("span", { class: "pick-label" }, pick.label), el("span", { class: "pick-kind" }, pick.kind));
    item.addEventListener("pointermove", () => {
      if (picked !== index) choose(index);
    });
    item.addEventListener("click", () => runPick(index));
    return item;
  }));
  launcherInput.setAttribute("aria-activedescendant", picks.length ? `pick-${picked}` : "");
}

function choose(index) {
  picked = (index + picks.length) % picks.length;
  for (const [i, item] of [...launcherList.children].entries()) item.setAttribute("aria-selected", String(i === picked));
  launcherList.children[picked]?.scrollIntoView({ block: "nearest" });
  launcherInput.setAttribute("aria-activedescendant", `pick-${picked}`);
}

function runPick(index) {
  const pick = picks[index];
  closeLauncher();
  pick?.run();
}

function openLauncher() {
  launcher.hidden = false;
  launcherInput.value = "";
  picks = findPicks("");
  picked = 0;
  renderPicks();
  launcherInput.focus();
}

function closeLauncher() {
  launcher.hidden = true;
  launcherInput.blur();
}

launcherInput.addEventListener("input", () => {
  picks = findPicks(launcherInput.value);
  picked = 0;
  renderPicks();
});

launcherInput.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (picks.length) choose(picked + (e.key === "ArrowDown" ? 1 : -1));
  }
});

$("launcher-form").addEventListener("submit", (e) => {
  e.preventDefault();
  runPick(picked);
});

launcher.addEventListener("pointerdown", (e) => {
  if (e.target === launcher) closeLauncher();
});

addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (launcher.hidden) openLauncher();
    else closeLauncher();
  } else if (e.key === "Escape" && !launcher.hidden) {
    closeLauncher();
  }
});

/* ---------- Messages from the pages in windows ---------- */

addEventListener("message", (e) => {
  if (e.origin !== location.origin || typeof e.data?.minimalist !== "string") return;
  const win = windows.find((w) => w.frame?.contentWindow === e.source);
  switch (e.data.minimalist) {
    case "open": // a game, app or link chosen inside a window
      if (typeof e.data.url === "string") openApp("browse", { q: e.data.url });
      break;
    case "title": // the site showing in a Browser window
      if (win) win.title.textContent = e.data.title || win.app.name;
      break;
    case "launcher":
      openLauncher();
      break;
  }
});

/* ---------- Notepad ---------- */

function buildNotes(body) {
  const blank = () => ({ id: Date.now(), text: "", at: Date.now() });
  let notes = store.get("notes", []);
  if (!notes.length) notes = [blank()];
  let current = notes[0].id;

  const list = el("ul", { class: "notes-list" });
  const text = el("textarea", { class: "notes-text", placeholder: "Start typing…", "aria-label": "Note" });
  const nameOf = (note) => note.text.trim().split("\n")[0].slice(0, 60) || "New note";
  const when = (time) => {
    const date = new Date(time);
    return date.toDateString() === new Date().toDateString()
      ? date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
      : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };
  const save = () => store.set("notes", notes);

  function render() {
    list.replaceChildren(...notes.map((note) => el("li", { class: note.id === current ? "current" : "" },
      el("button", { type: "button", class: "notes-pick", onclick: () => { current = note.id; show(); } },
        el("span", { class: "notes-name" }, nameOf(note)),
        el("span", { class: "notes-when" }, when(note.at))),
      el("button", {
        type: "button",
        class: "notes-delete",
        title: "Delete note",
        "aria-label": `Delete ${nameOf(note)}`,
        html: svg('<path d="M5 7h14"/><path d="M10 7V5h4v2"/><path d="M7 7l1 12h8l1-12"/>'),
        onclick: () => remove(note),
      }))));
  }

  function show() {
    text.value = notes.find((note) => note.id === current).text;
    render();
  }

  function remove(note) {
    if (note.text.trim() && !confirm(`Delete “${nameOf(note)}”?`)) return;
    notes = notes.filter((other) => other !== note);
    if (!notes.length) notes = [blank()];
    if (current === note.id) current = notes[0].id;
    save();
    show();
  }

  text.addEventListener("input", () => {
    const note = notes.find((n) => n.id === current);
    note.text = text.value;
    note.at = Date.now();
    notes = [note, ...notes.filter((n) => n !== note)];
    save();
    render();
  });

  const add = el("button", { type: "button", class: "notes-new", onclick: () => {
    const note = blank();
    notes.unshift(note);
    current = note.id;
    save();
    show();
    text.focus();
  } }, "New note");

  body.append(el("div", { class: "notes" }, el("aside", { class: "notes-side" }, add, list), text));
  show();
}

/* ---------- Calculator ---------- */

function buildCalc(body, win) {
  let shown = "0";
  let stored = null;
  let op = null;
  let fresh = true;

  const expr = el("div", { class: "calc-expr" });
  const out = el("output", { class: "calc-out", "aria-live": "polite" }, "0");
  const KEYS = ["AC", "±", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "0", ".", "="];
  const kind = (key) => (/[\d.]/.test(key) ? "num" : "÷×−+".includes(key) ? "op" : key === "=" ? "eq" : "fn");
  const pad = el("div", { class: "calc-keys" }, ...KEYS.map((key) =>
    el("button", { type: "button", class: `calc-key ${kind(key)}${key === "0" ? " wide" : ""}`, onclick: () => press(key) }, key)));

  const apply = (a, b, sign) => ({ "+": a + b, "−": a - b, "×": a * b, "÷": a / b })[sign];
  const format = (n) => (Number.isFinite(n) ? String(Number(n.toPrecision(12))) : "Error");

  function press(key) {
    if (/\d/.test(key)) {
      if (fresh || shown === "0" || shown === "Error") shown = key;
      else if (shown.replace(/\D/g, "").length < 15) shown += key;
      fresh = false;
    } else if (key === ".") {
      if (fresh || shown === "Error") shown = "0.";
      else if (!shown.includes(".")) shown += ".";
      fresh = false;
    } else if (key === "⌫") {
      if (!fresh) shown = shown.length > 1 && shown !== "Error" ? shown.slice(0, -1) : "0";
      if (shown === "-") shown = "0";
    } else if (key === "AC") {
      shown = "0";
      stored = null;
      op = null;
      fresh = true;
    } else if (key === "±") {
      if (shown !== "0" && shown !== "Error") shown = shown.startsWith("-") ? shown.slice(1) : `-${shown}`;
    } else if (key === "%") {
      shown = format(Number(shown) / 100);
      fresh = true;
    } else if (key === "=") {
      if (op) shown = format(apply(stored, Number(shown), op));
      stored = null;
      op = null;
      fresh = true;
    } else {
      if (op && !fresh) shown = format(apply(stored, Number(shown), op));
      stored = Number(shown);
      op = key;
      fresh = true;
    }
    out.textContent = shown;
    out.style.fontSize = shown.length > 9 ? `${Math.max(22, 44 - (shown.length - 9) * 3)}px` : "";
    expr.textContent = op ? `${format(stored)} ${op}` : "";
    for (const button of pad.children) button.classList.toggle("on", button.textContent === op && fresh);
  }

  const onKey = (e) => {
    if (active !== win || e.ctrlKey || e.metaKey || e.altKey || !launcher.hidden) return;
    const keys = { "*": "×", x: "×", "/": "÷", "-": "−", "+": "+", Enter: "=", "=": "=", Escape: "AC", Delete: "AC", Backspace: "⌫", ",": ".", ".": ".", "%": "%" };
    const key = /^\d$/.test(e.key) ? e.key : keys[e.key];
    if (!key) return;
    e.preventDefault();
    press(key);
  };
  addEventListener("keydown", onKey);
  win.cleanup.push(() => removeEventListener("keydown", onKey));

  body.append(el("div", { class: "calc" }, el("div", { class: "calc-screen" }, expr, out), pad));
}

/* ---------- Focus timer ---------- */

// The timer keeps running with its window closed; the taskbar shows it.
const MODES = {
  focus: { label: "Focus", minutes: 25 },
  short: { label: "Short break", minutes: 5 },
  long: { label: "Long break", minutes: 15 },
};
const timer = { mode: "focus", left: 25 * 60, endAt: 0, running: false, done: 0 };
const timerViews = new Set();
const timerLength = () => MODES[timer.mode].minutes * 60;
const minSec = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function setMode(mode) {
  timer.mode = mode;
  timer.running = false;
  timer.left = timerLength();
  renderTimer();
}

function toggleTimer() {
  if (timer.running) {
    timer.left = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
    timer.running = false;
  } else {
    timer.endAt = Date.now() + timer.left * 1000;
    timer.running = true;
  }
  renderTimer();
}

function tickTimer() {
  if (!timer.running) return;
  timer.left = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
  if (timer.left === 0) {
    timer.running = false;
    chime();
    if (timer.mode === "focus") {
      timer.done++;
      timer.mode = timer.done % 4 === 0 ? "long" : "short";
      showMessage("Focus session done. Time for a break.");
    } else {
      timer.mode = "focus";
      showMessage("Break's over. Ready to focus?");
    }
    timer.left = timerLength();
  }
  renderTimer();
}

function renderTimer() {
  const taskTimer = $("task-timer");
  taskTimer.hidden = !timer.running;
  taskTimer.textContent = minSec(timer.left);
  for (const view of timerViews) view();
}

// Two soft notes when a session ends.
function chime() {
  try {
    const audio = new AudioContext();
    [660, 880].forEach((pitch, i) => {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      const start = audio.currentTime + i * 0.22;
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
      tone.connect(volume).connect(audio.destination);
      tone.start(start);
      tone.stop(start + 1);
    });
    setTimeout(() => audio.close(), 2000);
  } catch {}
}

function buildFocus(body, win) {
  const R = 88;
  const ROUND = 2 * Math.PI * R;
  const ring = el("div", {
    class: "focus-ring",
    html: `<svg viewBox="0 0 200 200" aria-hidden="true"><circle class="track" cx="100" cy="100" r="${R}"/><circle class="bar" cx="100" cy="100" r="${R}" stroke-dasharray="${ROUND}"/></svg>`,
  });
  const time = el("div", { class: "focus-time" });
  const label = el("div", { class: "focus-label" });
  ring.append(el("div", { class: "focus-center" }, time, label));
  const modes = el("div", { class: "focus-modes" }, ...Object.entries(MODES).map(([mode, { label: name }]) =>
    el("button", { type: "button", class: "chip", "data-mode": mode, onclick: () => setMode(mode) }, name)));
  const go = el("button", { type: "button", class: "focus-go", onclick: toggleTimer });
  const reset = el("button", {
    type: "button",
    class: "focus-reset",
    title: "Start over",
    "aria-label": "Start over",
    html: svg('<path d="M5 12a7 7 0 1 0 2.05-4.95"/><path d="M5 4v4h4"/>'),
    onclick: () => setMode(timer.mode),
  });
  const bar = ring.querySelector(".bar");

  const view = () => {
    const full = timer.left === timerLength();
    time.textContent = minSec(timer.left);
    label.textContent = timer.running ? MODES[timer.mode].label : full ? "Ready" : "Paused";
    bar.style.strokeDashoffset = String(ROUND * (timer.left / timerLength()));
    go.textContent = timer.running ? "Pause" : full ? "Start" : "Resume";
    for (const chip of modes.children) chip.setAttribute("aria-pressed", String(chip.dataset.mode === timer.mode));
  };
  timerViews.add(view);
  win.cleanup.push(() => timerViews.delete(view));
  body.append(el("div", { class: "focus" }, modes, ring, el("div", { class: "focus-controls" }, reset, go)));
  view();
}

$("task-timer").addEventListener("click", () => openApp("focus"));

/* ---------- Code ---------- */

const STARTER = {
  html: '<h1>Hello!</h1>\n<p>Change the code and watch this page change.</p>\n<button id="button">Click me</button>\n',
  css: "body {\n  font-family: system-ui, sans-serif;\n  padding: 24px;\n}\n\nh1 {\n  font-weight: 300;\n}\n",
  js: 'document.getElementById("button").onclick = () => {\n  alert("It works!");\n};\n',
};

function buildCode(body) {
  const code = { ...STARTER, tab: "html", ...store.get("code", {}) };
  const editor = el("textarea", { class: "code-text", spellcheck: "false", autocapitalize: "off", autocomplete: "off", "aria-label": "Code" });
  // The preview runs in a sandbox: its scripts can't reach Minimalist.
  const preview = el("iframe", { class: "code-preview", title: "Preview", sandbox: "allow-scripts allow-modals" });
  const tabs = el("div", { class: "code-tabs", role: "tablist" }, ...["html", "css", "js"].map((tab) =>
    el("button", { type: "button", role: "tab", class: "code-tab", "data-tab": tab, onclick: () => pick(tab) }, tab.toUpperCase())));
  let waiting = 0;

  function run() {
    const script = code.js.replace(/<\/script/gi, "<\\/script");
    preview.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><style>${code.css}</style></head><body>${code.html}<script>${script}<\/script></body></html>`;
  }

  function pick(tab) {
    code.tab = tab;
    editor.value = code[tab];
    for (const button of tabs.children) button.setAttribute("aria-selected", String(button.dataset.tab === tab));
    store.set("code", code);
  }

  editor.addEventListener("input", () => {
    code[code.tab] = editor.value;
    store.set("code", code);
    clearTimeout(waiting);
    waiting = setTimeout(run, 500);
  });

  // Tab indents instead of leaving the editor.
  editor.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    editor.setRangeText("  ", editor.selectionStart, editor.selectionEnd, "end");
    editor.dispatchEvent(new Event("input"));
  });

  const startOver = () => {
    if (!confirm("Start over with the example code? Your code here will be replaced.")) return;
    Object.assign(code, STARTER);
    pick(code.tab);
    run();
  };

  body.append(el("div", { class: "code" },
    el("div", { class: "code-head" }, tabs,
      el("button", { type: "button", class: "chip", onclick: startOver }, "Start over"),
      el("button", { type: "button", class: "chip", onclick: run }, "Run")),
    el("div", { class: "code-split" }, editor, preview)));
  pick(code.tab);
  run();
}

/* ---------- Settings ---------- */

async function post(path) {
  const res = await fetch(path, { method: "POST" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Try again in a moment.");
  return data;
}

function buildSettings(body) {
  const choice = (name, options) => el("div", { class: "seg", role: "radiogroup", "aria-label": name },
    ...options.map(([value, label]) => el("button", {
      type: "button",
      role: "radio",
      "aria-checked": String(settings[name] === value),
      onclick: (e) => {
        settings[name] = value;
        saveSettings();
        for (const button of e.currentTarget.parentNode.children) button.setAttribute("aria-checked", String(button === e.currentTarget));
      },
    }, label)));
  const row = (title, control) => el("div", { class: "set-row" }, el("span", { class: "set-title" }, title), control);

  const codeField = el("input", { class: "set-code", readonly: true, "aria-label": "Your Diamond code" });
  codeField.value = "Loading…";
  // While Diamond is free there's no code or subscription to show.
  const paidOnly = [];
  fetch("/api/diamond", { cache: "no-store" }).then((res) => res.json()).then((data) => {
    codeField.value = data.code ?? "Not available";
    if (data.free) {
      for (const part of paidOnly) part.hidden = true;
      freeNote.hidden = false;
    }
  }).catch(() => {
    codeField.value = "Couldn't load it. Reopen Settings to try again.";
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(codeField.value);
      showMessage("Diamond code copied.");
    } catch {
      codeField.select();
      showMessage("Select the code and copy it.");
    }
  };

  const manage = async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      location.href = (await post("/api/diamond/billing")).url;
    } catch (err) {
      showMessage(err.message);
      button.disabled = false;
    }
  };

  const classic = () => {
    document.cookie = "classic=1; path=/; max-age=31536000; samesite=lax";
    location.href = "/";
  };

  const signOut = async () => {
    if (!confirm("Sign out of Diamond on this device? You can come back with your Diamond code.")) return;
    try {
      await post("/api/diamond/signout");
      location.href = "/";
    } catch (err) {
      showMessage(err.message);
    }
  };

  const freeNote = el("p", { class: "set-note", hidden: true }, "Diamond is free for now. On another device, just open Minimalist, go to Diamond and press Get Diamond.");
  const codeNote = el("p", { class: "set-note" }, "Your Diamond code unlocks Diamond on your other devices: open Minimalist there, go to Diamond, and paste it in. Keep it to yourself.");
  const codeRow = el("div", { class: "set-code-row" }, codeField, el("button", { type: "button", class: "chip", onclick: copy }, "Copy"));
  const manageButton = el("button", { type: "button", class: "chip", onclick: manage }, "Manage subscription");
  paidOnly.push(codeNote, codeRow, manageButton);

  body.append(el("div", { class: "settings" },
    el("h3", {}, "Desktop"),
    row("Wallpaper", choice("wallpaper", [["dots", "Dots"], ["plain", "Plain"]])),
    row("Big clock", choice("bigClock", [[true, "On"], [false, "Off"]])),
    row("Clock", choice("clock24", [[false, "12-hour"], [true, "24-hour"]])),
    row("Find anything", el("span", { class: "set-note" }, el("kbd", {}, MAC ? "⌘" : "Ctrl"), " ", el("kbd", {}, "K"))),
    el("h3", {}, "Diamond"),
    freeNote,
    codeNote,
    codeRow,
    el("div", { class: "set-actions" },
      manageButton,
      el("button", { type: "button", class: "chip", onclick: classic }, "Classic Minimalist"),
      el("button", { type: "button", class: "chip", onclick: signOut }, "Sign out of Diamond"))));
}

/* ---------- Start ---------- */

// Opening the Desktop makes it the start page again (Settings → Classic
// Minimalist turns that off).
document.cookie = "classic=; path=/; max-age=0; samesite=lax";
applySettings();
renderIcons();
renderTaskbar();
setInterval(() => {
  tickClock();
  tickTimer();
}, 1000);

if (!store.get("welcomed", false)) {
  store.set("welcomed", true);
  showMessage(`Welcome to Diamond. Press ${MAC ? "⌘" : "Ctrl"} K to find anything.`);
}
