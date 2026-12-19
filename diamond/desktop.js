"use strict";
/*global GAMES, APPS, Wallpapers, MinimalistAccount, StudyApp, ChatApp, BananaPad, ShopApp*/

// The Minimalist Desktop (Diamond): wallpapers, windows you can drag, resize
// and stack, a dock, a Start menu (Ctrl K), a first-time setup, and syncing
// to a Minimalist account, Chat with friends, Bananapad for pictures, and a Shop
// for apps that last one visit. Browse, Games, Watch, AI and Apps are the normal
// Minimalist pages, loaded in windows with ?embed=1; the other apps are
// built here.

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
const stillMotion = matchMedia("(prefers-reduced-motion: reduce)");
const deviceDark = matchMedia("(prefers-color-scheme: dark)");

// Notes, code, settings and Study's passport are saved on this device, and
// to the account when someone's signed in (see "Account sync").
const SYNCED = ["settings", "notes", "code", "study"];

const store = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(`diamond.${key}`)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  // Saves without counting as a change (for things that came from the account).
  raw(key, value) {
    try {
      if (value === undefined) localStorage.removeItem(`diamond.${key}`);
      else localStorage.setItem(`diamond.${key}`, JSON.stringify(value));
    } catch {}
  },
  set(key, value) {
    store.raw(key, value);
    if (SYNCED.includes(key)) {
      store.raw("changedAt", Date.now());
      sync.later();
    }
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
  study: svg('<path d="M12 6.5c-2-1.6-4.9-2-8-1.5v13c3.1-.5 6 0 8 1.5 2-1.5 4.9-2 8-1.5V5c-3.1-.5-6-.1-8 1.5z"/><path d="M12 6.5v13"/>'),
  chat: svg('<path d="M5.5 4.5h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H12l-4.5 3.5v-3.5h-2a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z"/><path d="M8.5 9h7"/><path d="M8.5 12.5h4"/>'),
  bananapad: svg('<path d="M4.5 16.5c5 3 12.5 1 15-7 .4-1.3.5-2.6.4-3.8"/><path d="M4.5 16.5c4 .2 9.5-2.5 11.5-8.5.3-1 .5-2 .5-2.8"/><path d="M19.9 5.7l.7-2.2"/><path d="M4.5 16.5l-1.2 1.6"/>'),
  shop: svg('<path d="M5 8.5h14l-1.2 10.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 10.5V7a3 3 0 0 1 6 0v3.5"/>'),
  focus: svg('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V10"/><path d="M9.5 2.5h5"/><path d="M18.5 6.5l1.2-1.2"/>'),
  settings: svg('<path d="M4 7h9"/><path d="M17 7h3"/><path d="M4 17h3"/><path d="M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  wallpaper: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9.5" r="1.8"/><path d="m4 17 5-5 4 4 3-3 4 4"/>'),
  look: svg('<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.9-.6-1.3-.6-2.1 0-.9.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>'),
  size: svg('<path d="M2.5 19 7.5 6l5 13"/><path d="M4.4 14.5h6.2"/><path d="M14 19l3.5-9 3.5 9"/><path d="M15.2 16h4.6"/>'),
  user: svg('<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>'),
  gem: svg('<path d="M7 4.5h10l3.5 5L12 19.5 3.5 9.5z"/><path d="M3.5 9.5h17"/><path d="M10 4.5 8.5 9.5l3.5 10 3.5-10L14 4.5"/>'),
  keys: svg('<rect x="2.5" y="6" width="19" height="12" rx="3"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8"/>'),
  move: svg('<path d="M12 3v18M3 12h18"/><path d="m9 6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>'),
};

const APP_LIST = [
  { id: "browse", name: "Browser", page: "browse", multi: true, size: [1040, 680], colors: ["#60a5fa", "#2563eb"] },
  { id: "games", name: "Games", page: "games", size: [940, 640], colors: ["#4ade80", "#15803d"] },
  { id: "watch", name: "Watch", page: "watch", size: [920, 640], colors: ["#fb7185", "#e11d48"] },
  { id: "ai", name: "AI", page: "ai", size: [760, 660], colors: ["#c084fc", "#7c3aed"] },
  { id: "apps", name: "Apps", page: "apps", size: [880, 600], colors: ["#fcd34d", "#ea580c"] },
  { id: "study", name: "Study", size: [1120, 720], full: true, build: (body, win) => StudyApp.build(body, win), colors: ["#38bdf8", "#4f46e5"] },
  { id: "chat", name: "Chat", size: [880, 600], build: (body, win) => ChatApp.build(body, win), colors: ["#34d399", "#0e7490"] },
  { id: "notes", name: "Notepad", size: [720, 500], build: buildNotes, colors: ["#fde68a", "#f59e0b"] },
  {
    id: "bananapad", name: "Bananapad", size: [1000, 660],
    build: (body, win) => BananaPad.build(body, win),
    reuse: (win, options) => BananaPad.reuse(win, options),
    colors: ["#fde047", "#65a30d"],
  },
  {
    id: "shop", name: "Shop", size: [1000, 680],
    build: (body, win) => ShopApp.build(body, win),
    reuse: (win, options) => ShopApp.reuse(win, options),
    colors: ["#f9a8d4", "#c026d3"],
  },
  { id: "code", name: "Code", size: [1020, 620], build: buildCode, colors: ["#64748b", "#0f172a"] },
  { id: "calc", name: "Calculator", size: [300, 450], fixed: true, build: buildCalc, colors: ["#fdba74", "#c2410c"] },
  { id: "focus", name: "Focus", size: [340, 440], fixed: true, build: buildFocus, colors: ["#5eead4", "#0d9488"] },
  { id: "settings", name: "Settings", size: [720, 580], build: buildSettings, colors: ["#d4d4d8", "#52525b"] },
];
const APP = Object.fromEntries(APP_LIST.map((app) => [app.id, app]));
const PINNED = ["browse", "games", "watch", "ai", "chat", "study", "notes", "bananapad", "shop", "code"];

// A colored app icon. Other icons (Settings' pages, tips) borrow the look.
function tile(id, colors = APP[id]?.colors) {
  // Web apps from the Shop use their site's own icon.
  const image = APP[id]?.image;
  if (image) {
    const img = el("img", { src: image, alt: "" });
    img.addEventListener("error", () => img.replaceWith(APP[id]?.name[0] ?? ""));
    return el("span", { class: "app-tile site-tile" }, img);
  }
  return el("span", { class: "app-tile", style: `--c1: ${colors[0]}; --c2: ${colors[1]}`, html: ICONS[id] });
}

/* ---------- Messages ---------- */

const toast = $("toast");
let toastTimer = 0;
let toastAction = null;

// A message at the bottom of the screen. With an action, clicking it runs
// the action (like opening a chat).
function showMessage(message, hint = "Tap to close", action = null) {
  toast.replaceChildren(message, el("small", {}, hint));
  toast.classList.remove("leaving");
  toast.hidden = false;
  toastAction = action;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideMessage, 7000);
}

// The message slides away (or just goes, with animations off).
function hideMessage() {
  clearTimeout(toastTimer);
  if (toast.hidden) return;
  if (!smooth()) {
    toast.hidden = true;
    return;
  }
  toast.classList.add("leaving");
  toastTimer = setTimeout(() => {
    toast.hidden = true;
    toast.classList.remove("leaving");
  }, 220);
}

toast.addEventListener("click", () => {
  hideMessage();
  const action = toastAction;
  toastAction = null;
  action?.();
});

/* ---------- Settings ---------- */

const ACCENTS = [
  ["#8b5cf6", "Violet"], ["#3b82f6", "Blue"], ["#06b6d4", "Cyan"], ["#10b981", "Green"],
  ["#f59e0b", "Amber"], ["#f97316", "Orange"], ["#f43f5e", "Red"], ["#ec4899", "Pink"],
];
// Each wallpaper's own color, used until someone picks one themselves.
const WALL_ACCENT = { ember: "#f43f5e", aurora: "#10b981", synthwave: "#ec4899", galaxy: "#8b5cf6", ocean: "#f97316", liquid: "#06b6d4" };
const CHOICES = {
  theme: ["dark", "light", "auto"],
  taskbar: ["dock", "bar"],
  clockFont: ["thin", "bold", "mono", "serif"],
};
const DEFAULTS = {
  wallpaper: "ember", accent: "#f43f5e", theme: "dark", taskbar: "dock", clockFont: "thin",
  bigClock: true, clock24: false, motion: true, glass: true, animations: true,
  // Settings → Size, in percent.
  sizeAll: 100, sizeButtons: 100, sizeIcons: 100, sizeDock: 100,
};
// The smallest and biggest each size can be.
const RANGES = { sizeAll: [80, 150], sizeButtons: [80, 160], sizeIcons: [60, 170], sizeDock: [60, 160] };

// Only settings this Desktop knows, with the right kind of value (they can
// come from the account).
function cleanSettings(saved) {
  const clean = {};
  if (!saved || typeof saved !== "object") return clean;
  for (const [key, fallback] of Object.entries(DEFAULTS)) {
    const value = saved[key];
    if (typeof value !== typeof fallback) continue;
    if (key === "wallpaper" && !Wallpapers.list.some((item) => item.id === value)) continue;
    if (key === "accent" && !/^#[0-9a-f]{6}$/i.test(value)) continue;
    if (CHOICES[key] && !CHOICES[key].includes(value)) continue;
    if (RANGES[key]) {
      if (!Number.isFinite(value)) continue;
      clean[key] = Math.round(Math.min(RANGES[key][1], Math.max(RANGES[key][0], value)));
      continue;
    }
    clean[key] = value;
  }
  return clean;
}

const settings = { ...DEFAULTS, ...cleanSettings(store.get("settings", {})) };
let shownWallpaper = null;
let shownTheme = null;
let shownSize = null;

// Windows, the dock and everything else move only when animations are on
// (and the computer isn't set to reduce motion).
const smooth = () => settings.animations && !stillMotion.matches;

// Settings → Size: zoom amounts for desktop.css. Everything zooms windows,
// title bars, menus, the dock and icons; the dock, icons and buttons can be
// bigger or smaller on top of that.
function applySizes() {
  const all = settings.sizeAll / 100;
  const zoom = {
    "--ui-z": all,
    "--btn-z": settings.sizeButtons / 100,
    "--icon-z": (all * settings.sizeIcons) / 100,
    "--dock-z": (all * settings.sizeDock) / 100,
  };
  for (const [name, value] of Object.entries(zoom)) root.style.setProperty(name, String(Math.round(value * 1000) / 1000));
  dockMoved();
  if (shownSize === settings.sizeAll) return;
  shownSize = settings.sizeAll;
  // The Calculator and Focus keep their shape, so they grow and shrink too.
  for (const win of windows) {
    if (win.app.fixed) setRect(win, { ...win.rect, ...fixedSize(win.app) });
  }
}

const fixedSize = (app) => ({ w: Math.round(app.size[0] * settings.sizeAll / 100), h: Math.round(app.size[1] * settings.sizeAll / 100) });

function applySettings() {
  if (settings.theme === "auto") delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
  root.style.setProperty("--accent", settings.accent);
  root.dataset.taskbar = settings.taskbar;
  root.dataset.clockFont = settings.clockFont;
  root.dataset.bigClock = settings.bigClock ? "on" : "off";
  root.dataset.motion = settings.motion ? "on" : "off";
  root.dataset.glass = settings.glass ? "on" : "off";
  root.dataset.anim = settings.animations ? "on" : "off";
  applySizes();

  const dark = settings.theme === "dark" || (settings.theme === "auto" && deviceDark.matches);
  // Dots and Plain follow light or dark; the others are always dark.
  root.dataset.wallTone = ["dots", "plain"].includes(settings.wallpaper) && !dark ? "light" : "dark";
  if (shownWallpaper !== settings.wallpaper) {
    shownWallpaper = settings.wallpaper;
    Wallpapers.show(settings.wallpaper);
  }
  Wallpapers.motionChanged();

  if (shownTheme !== settings.theme) {
    shownTheme = settings.theme;
    dispatchEvent(new Event("theme-change"));
    // Pages in windows match the Desktop.
    for (const win of windows) {
      try {
        const page = win.frame?.contentDocument?.documentElement;
        if (!page) continue;
        if (settings.theme === "auto") delete page.dataset.theme;
        else page.dataset.theme = settings.theme;
      } catch {}
    }
  }
  tickClock();
}

function saveSettings() {
  store.set("settings", { ...settings });
  applySettings();
}

deviceDark.addEventListener("change", () => {
  shownTheme = null;
  applySettings();
});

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
  $("task-date").textContent = now.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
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
  if (id === "settings" && options.page) settingsPage = options.page;
  if (!app.multi) {
    const open = windows.find((win) => win.app === app);
    if (open) {
      if (id === "settings" && options.page) rebuild(open);
      // An app that's already open can take new options (Bananapad: a picture idea).
      if (app.reuse && Object.keys(options).length) app.reuse(open, options);
      showWindow(open);
      return open;
    }
  }
  const win = createWindow(app, options);
  windows.push(win);
  layer.append(win.el);
  place(win);
  showWindow(win);
  // It grows out of what was clicked (an icon, a dock button, a menu), or
  // out of its dock button.
  const press = lastPress && performance.now() - lastPress.at < 800 ? lastPress : dockSpot(app.id);
  play(win, [{ transform: "scale(0.3)", opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: "none", opacity: 1 }],
    { duration: 520, easing: "cubic-bezier(0.22, 1.2, 0.36, 1)", from: press });
  return win;
}

// Where the pointer last went down, for windows to grow out of.
let lastPress = null;
addEventListener("pointerdown", (e) => {
  lastPress = { x: e.clientX, y: e.clientY, at: performance.now() };
}, true);

// The middle of an app's dock button (or of the dock).
function dockSpot(id) {
  const task = $("task-apps").querySelector(`[data-id="${CSS.escape(id)}"]`);
  const box = (task ?? $("taskbar")).getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

// Animates a window (transform and opacity), growing from or shrinking to
// a point on the screen. Only one animation runs per window at a time.
function play(win, frames, { duration, easing, from }, done) {
  win.anim?.cancel();
  win.anim = null;
  if (!smooth() || win.el.hidden) return done?.();
  const box = win.el.getBoundingClientRect();
  const origin = from ? `${Math.round(from.x - box.left)}px ${Math.round(from.y - box.top)}px` : "50% 50%";
  const anim = win.el.animate(frames.map((frame) => ({ transformOrigin: origin, ...frame })), { duration, easing });
  win.anim = anim;
  anim.onfinish = () => {
    if (win.anim === anim) win.anim = null;
    done?.();
  };
}

// Changes a window's place or size (full screen, a snapped half), sliding it
// smoothly from where it was.
function morph(win, change) {
  if (!smooth() || win.el.hidden) return change();
  win.anim?.cancel();
  win.anim = null;
  const first = win.el.getBoundingClientRect();
  change();
  const last = win.el.getBoundingClientRect();
  if (!last.width || !last.height) return;
  const dx = first.left - last.left;
  const dy = first.top - last.top;
  const sx = first.width / last.width;
  const sy = first.height / last.height;
  if (Math.abs(dx) + Math.abs(dy) < 1 && Math.abs(sx - 1) + Math.abs(sy - 1) < 0.01) return;
  win.anim = win.el.animate([
    { transformOrigin: "0 0", transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
    { transformOrigin: "0 0", transform: "none" },
  ], { duration: 340, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)" });
}

function createWindow(app, options) {
  const win = { app, options, el: null, body: null, frame: null, rect: null, max: false, min: false, cleanup: [] };
  const title = el("span", { class: "win-title" }, app.name);
  const light = (kind, label, paths, action) =>
    el("button", { type: "button", class: kind, title: label, "aria-label": label, html: svg(paths), onclick: action });
  const bar = el("header", { class: "win-bar" },
    el("div", { class: "win-lights" },
      light("close", "Close", '<path d="M7 7l10 10"/><path d="M17 7 7 17"/>', () => closeWindow(win)),
      light("min", "Minimize", '<path d="M6 12h12"/>', () => minimize(win)),
      light("max", "Full screen", '<path d="M6 12h12"/><path d="M12 6v12"/>', () => setMax(win, !win.max, true))),
    el("div", { class: "win-name" }, tile(app.id), title));
  win.body = el("div", { class: "win-body" });
  win.el = el("section", { class: app.fixed ? "win fixed" : "win", role: "dialog", "aria-label": app.name }, bar, win.body);
  win.title = title;

  if (app.page) {
    const params = new URLSearchParams({ embed: "1" });
    const q = options.q ?? app.url;
    if (q) params.set("q", q);
    win.frame = el("iframe", {
      src: `/?${params}#${app.page}`,
      title: app.name,
      allow: "fullscreen; autoplay; gamepad; clipboard-write; encrypted-media; picture-in-picture",
      allowfullscreen: true,
    });
    // Clicks on a window in the back only bring it to the front, since
    // clicks inside a page can't be seen from here.
    win.body.append(win.frame, el("div", { class: "win-shield" }));
    win.el.classList.add("has-frame");
  } else {
    app.build(win.body, win);
  }

  // Every edge and corner resizes the window.
  if (!app.fixed) {
    for (const edge of ["n", "e", "s", "w", "ne", "nw", "se", "sw"]) {
      const grip = el("span", { class: `win-resize ${edge}`, "aria-hidden": "true" });
      grip.addEventListener("pointerdown", (e) => startResize(win, e, edge));
      win.el.append(grip);
    }
  }
  win.el.addEventListener("pointerdown", () => focusWindow(win), true);
  bar.addEventListener("pointerdown", (e) => startDrag(win, e));
  bar.addEventListener("dblclick", (e) => {
    if (!e.target.closest("button")) setMax(win, !win.max, true);
  });
  return win;
}

// Builds a built-in app's window again (after its saved data changed).
function rebuild(win) {
  for (const undo of win.cleanup.splice(0)) undo();
  win.body.replaceChildren();
  win.app.build(win.body, win);
}

function rebuildApps(ids) {
  for (const win of windows) if (ids.includes(win.app.id)) rebuild(win);
}

const area = () => ({ w: layer.clientWidth, h: layer.clientHeight });

// Where a new window goes: where this app was last left, or near the middle,
// each new one a little lower and to the right.
function place(win) {
  const { w: width, h: height } = area();
  const saved = spots[win.app.id];
  // New windows are as much bigger as everything else (Settings → Size).
  let { w, h } = fixedSize(win.app);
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
  // A new window starts fully on the screen.
  x = Math.min(Math.max(x, 0), Math.max(0, width - w));
  y = Math.min(Math.max(y, 0), Math.max(0, height - h));
  setRect(win, { x, y, w, h });
  // Study opens as big as the screen (the green light makes it smaller).
  if (small.matches || win.app.full) setMax(win, true);
}

// The smallest a window can be.
const MIN_W = 280;
const MIN_H = 180;

// Moves and sizes a window, keeping its title bar on screen.
function setRect(win, rect) {
  const { w: width, h: height } = area();
  const w = Math.round(Math.max(MIN_W, Math.min(rect.w, width)));
  const h = Math.round(Math.max(MIN_H, Math.min(rect.h, height)));
  const x = Math.round(Math.min(Math.max(rect.x, 120 - w), width - 120));
  const y = Math.round(Math.min(Math.max(rect.y, 0), height - 44));
  win.rect = { x, y, w, h };
  Object.assign(win.el.style, { translate: `${x}px ${y}px`, width: `${w}px`, height: `${h}px` });
}

function remember(win) {
  // Apps from the Shop leave nothing behind.
  if (win.app.temporary) return;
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

// A full-screen window hides the wallpaper, so it stops moving.
function updateCovered() {
  const covered = windows.some((win) => win.max && !win.min);
  if (covered === (root.dataset.covered !== undefined)) return;
  if (covered) root.dataset.covered = "";
  else delete root.dataset.covered;
  Wallpapers.motionChanged();
}

function showWindow(win) {
  const tucked = win.min;
  win.min = false;
  win.el.hidden = false;
  focusWindow(win);
  renderTaskbar();
  updateCovered();
  // Coming back from the dock, it grows out of its dock button.
  if (tucked) {
    play(win, [{ transform: "scale(0.06)", opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: "none", opacity: 1 }],
      { duration: 460, easing: "cubic-bezier(0.22, 1.12, 0.36, 1)", from: dockSpot(win.app.id) });
  }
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

// Tucks a window into the dock: it shrinks into its dock button.
function minimize(win) {
  win.min = true;
  if (active === win) focusTopmost();
  else renderTaskbar();
  updateCovered();
  play(win, [{ transform: "none", opacity: 1 }, { opacity: 1, offset: 0.55 }, { transform: "scale(0.06)", opacity: 0 }],
    { duration: 380, easing: "cubic-bezier(0.55, 0, 0.35, 1)", from: dockSpot(win.app.id) },
    () => { if (win.min) win.el.hidden = true; });
}

// Full screen on or off. "animate" slides it there (not when it's opening
// or being dragged).
function setMax(win, on, animate = false) {
  if (small.matches) on = true;
  const change = () => {
    win.max = on;
    win.el.classList.toggle("max", on);
  };
  if (animate && win.max !== on) morph(win, change);
  else change();
  updateCovered();
}

function closeWindow(win) {
  for (const undo of win.cleanup) undo();
  windows.splice(windows.indexOf(win), 1);
  win.el.style.pointerEvents = "none";
  play(win, [{ transform: "none", opacity: 1 }, { transform: "scale(0.92) translateY(10px)", opacity: 0 }],
    { duration: 190, easing: "cubic-bezier(0.4, 0, 1, 1)" },
    () => win.el.remove());
  // (The animation's last frame isn't kept, so hide it until it's removed.)
  if (win.anim) win.anim.effect.updateTiming({ fill: "forwards" });
  if (active === win) focusTopmost();
  else renderTaskbar();
  updateCovered();
}

// Follows the pointer for a drag, once per frame. Pages in windows would
// swallow the pointer as it passes over them, so they ignore it until the
// drag ends.
function track(e, target, onMove, onEnd) {
  document.body.classList.add("moving");
  try { target.setPointerCapture(e.pointerId); } catch {}
  let latest = null;
  let frame = 0;
  const step = () => {
    frame = 0;
    if (latest) onMove(latest);
    latest = null;
  };
  const move = (ev) => {
    latest = ev;
    if (!frame) frame = requestAnimationFrame(step);
  };
  const end = () => {
    cancelAnimationFrame(frame);
    step();
    document.body.classList.remove("moving");
    target.removeEventListener("pointermove", move);
    target.removeEventListener("pointerup", end);
    target.removeEventListener("pointercancel", end);
    onEnd();
  };
  target.addEventListener("pointermove", move);
  target.addEventListener("pointerup", end);
  target.addEventListener("pointercancel", end);
}

// Dropping a window at the top of the screen makes it full screen, and at
// the left or right edge makes it fill that half. This shows where it'll go.
const snapGhost = el("div", { class: "snap-ghost", hidden: true });
layer.append(snapGhost);

function snapZone(ev) {
  const box = layer.getBoundingClientRect();
  if (ev.clientY - box.top <= 4) return "max";
  if (ev.clientX - box.left <= 4) return "left";
  if (box.right - ev.clientX <= 4) return "right";
  return null;
}

function snapRect(zone) {
  const { w, h } = area();
  const half = Math.round(w / 2);
  return zone === "left" ? { x: 0, y: 0, w: half, h } : zone === "right" ? { x: half, y: 0, w: w - half, h } : { x: 0, y: 0, w, h };
}

function startDrag(win, e) {
  if (e.button !== 0 || e.target.closest("button") || (win.max && small.matches)) return;
  e.preventDefault();
  let { x, y } = win.rect;
  const startX = e.clientX;
  const startY = e.clientY;
  let zone = null;
  win.anim?.cancel();
  win.el.classList.add("dragging");
  track(e, e.currentTarget,
    (ev) => {
      // Dragging a full-screen window shrinks it back, under the pointer.
      if (win.max) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 8) return;
        const share = startX / Math.max(1, area().w);
        setMax(win, false);
        x = startX - win.rect.w * share;
        y = 0;
      }
      setRect(win, { ...win.rect, x: x + ev.clientX - startX, y: y + ev.clientY - startY });
      zone = win.app.fixed ? null : snapZone(ev);
      snapGhost.hidden = !zone;
      if (zone) {
        const r = snapRect(zone);
        Object.assign(snapGhost.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
      }
    },
    () => {
      win.el.classList.remove("dragging");
      snapGhost.hidden = true;
      if (zone === "max") return setMax(win, true, true);
      if (zone) morph(win, () => setRect(win, snapRect(zone)));
      if (!win.max) remember(win);
    });
}

function startResize(win, e, edge) {
  if (e.button !== 0 || win.max) return;
  e.preventDefault();
  e.stopPropagation();
  const start = { ...win.rect };
  const startX = e.clientX;
  const startY = e.clientY;
  track(e, e.currentTarget,
    (ev) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      let { x, y, w, h } = start;
      if (edge.includes("e")) w = start.w + dx;
      if (edge.includes("s")) h = start.h + dy;
      if (edge.includes("w")) {
        w = Math.max(MIN_W, start.w - dx);
        x = start.x + start.w - w;
      }
      if (edge.includes("n")) {
        h = Math.max(MIN_H, start.h - dy);
        y = start.y + start.h - h;
        if (y < 0) {
          h += y;
          y = 0;
        }
      }
      setRect(win, { x, y, w, h });
    },
    () => remember(win));
}

addEventListener("resize", () => {
  for (const win of windows) {
    setRect(win, win.rect);
    if (small.matches) setMax(win, true);
  }
  dockMoved();
});

/* ---------- Apps from the Shop ---------- */

// They're only in this page's memory, so refreshing the page (or leaving and
// coming back) removes them. shop.js downloads them and calls these.
const shopApps = [];

function addApp(app) {
  if (APP[app.id]) return;
  if (app.icon) ICONS[app.id] = svg(app.icon);
  app.temporary = true;
  APP_LIST.push(app);
  APP[app.id] = app;
  shopApps.push(app.id);
  renderIcons();
  renderTaskbar();
}

function removeApp(id) {
  const app = APP[id];
  if (!app?.temporary) return;
  for (const win of windows.filter((open) => open.app === app)) closeWindow(win);
  APP_LIST.splice(APP_LIST.indexOf(app), 1);
  delete APP[id];
  delete ICONS[id];
  delete badges[id];
  shopApps.splice(shopApps.indexOf(id), 1);
  renderIcons();
  renderTaskbar();
}

/* ---------- Desktop icons and dock ---------- */

function renderIcons() {
  $("icons").replaceChildren(...APP_LIST.map((app, i) =>
    el("button", { type: "button", class: "icon-app", style: `--i: ${i}`, onclick: () => openApp(app.id) },
      tile(app.id),
      el("span", { class: "icon-name" }, app.name))));
}

// Numbers on dock icons (Chat's unread messages).
const badges = {};

function setBadge(id, count) {
  if ((badges[id] ?? 0) === count) return;
  badges[id] = count;
  renderTaskbar();
}

function renderTaskbar() {
  const ids = [...new Set([...PINNED, ...shopApps, ...windows.map((win) => win.app.id)])];
  $("task-apps").replaceChildren(...ids.map((id) => {
    const app = APP[id];
    const open = windows.some((win) => win.app === app);
    const front = active?.app === app;
    const count = badges[id] ?? 0;
    return el("button", {
      type: "button",
      class: `task${open ? " running" : ""}${front ? " active" : ""}`,
      "data-id": id,
      "data-name": app.name,
      "aria-label": count ? `${app.name} (${count} new)` : app.name,
      onclick: () => taskClick(app),
    }, tile(id), count ? el("span", { class: "task-badge" }, count > 99 ? "99+" : String(count)) : "");
  }));
  dockMoved();
}

/* ---------- Dock magnification ---------- */

// Like a real dock: the icon under the pointer grows, and its neighbors a
// little less the farther away they are. Each icon's middle is measured
// while nothing is grown, so the icons don't chase the pointer.
const dock = $("taskbar");
const roomy = matchMedia("(hover: hover) and (min-width: 720px)");
const magnifier = { x: null, centers: null, frame: 0, settledAt: 0 };
const GROW = 0.6;   // how much bigger the icon under the pointer gets
const REACH = 170;  // how far the growing reaches, in pixels at normal size

const canMagnify = () => smooth() && settings.taskbar === "dock" && roomy.matches;
const dockTasks = () => [...dock.querySelectorAll(".task")];

function measureDock() {
  magnifier.centers = dockTasks().map((task) => {
    const box = task.getBoundingClientRect();
    return box.left + box.width / 2;
  });
}

function growDock() {
  magnifier.frame = 0;
  const tasks = dockTasks();
  const reach = REACH * (settings.sizeAll * settings.sizeDock) / 10000;
  tasks.forEach((task, i) => {
    const d = magnifier.x == null ? Infinity : Math.abs(magnifier.x - (magnifier.centers?.[i] ?? Infinity));
    const near = d < reach ? (1 + Math.cos((d / reach) * Math.PI)) / 2 : 0;
    if (near > 0.001) task.style.setProperty("--s", (1 + GROW * near).toFixed(3));
    else task.style.removeProperty("--s");
  });
}

// The dock changed (new buttons, a new size): measure again. If the pointer
// is on it, the new buttons are grown right away, without a jump.
function dockMoved() {
  magnifier.centers = null;
  if (magnifier.x == null) return;
  dock.classList.add("instant");
  for (const task of dockTasks()) task.style.removeProperty("--s");
  if (canMagnify()) {
    measureDock();
    growDock();
  } else {
    magnifier.x = null;
  }
  requestAnimationFrame(() => requestAnimationFrame(() => dock.classList.remove("instant")));
}

dock.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || !canMagnify()) return;
  // Measure when nothing is grown (just arrived, and the last time has settled).
  if (!magnifier.centers || (magnifier.x == null && performance.now() > magnifier.settledAt)) measureDock();
  magnifier.x = e.clientX;
  dock.classList.add("magnify");
  if (!magnifier.frame) magnifier.frame = requestAnimationFrame(growDock);
});

dock.addEventListener("pointerleave", () => {
  if (magnifier.x == null) return;
  magnifier.x = null;
  magnifier.settledAt = performance.now() + 400;
  dock.classList.remove("magnify");
  if (!magnifier.frame) magnifier.frame = requestAnimationFrame(growDock);
});

// Dock buttons open an app, bring it to the front, or tuck it away if it's
// already in front.
function taskClick(app) {
  const open = windows.filter((win) => win.app === app);
  if (!open.length) return openApp(app.id);
  if (active?.app === app) return minimize(active);
  const latest = open.sort((a, b) => Number(a.el.style.zIndex) - Number(b.el.style.zIndex)).at(-1);
  showWindow(latest);
}

/* ---------- Start menu (also Ctrl K) ---------- */

const startMenu = $("start-menu");
const startButton = $("start");
const startInput = $("start-input");
const startResults = $("start-results");
const startHome = $("start-home");
let picks = [];
let picked = 0;

// The Start button takes the accent color (from desktop.css).
$("start").replaceChildren(el("span", { class: "app-tile", html: ICONS.gem }));
$("start-keys").replaceChildren(el("kbd", {}, MAC ? "⌘" : "Ctrl"), el("kbd", {}, "K"));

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
    .map((app) => ({ label: app.name, kind: "App", app: app.id, run: () => openApp(app.id) }));
  const sizeWords = ["size", "bigger", "smaller", "zoom", "buttons", "animations", "smooth"];
  if (matches("wallpaper") || matches("theme") || matches("account") || sizeWords.some(matches)) {
    const page = matches("account") ? "account" : matches("wallpaper") ? "wallpaper" : matches("theme") ? "look" : "size";
    found.push({ label: `Settings: ${page[0].toUpperCase() + page.slice(1)}`, kind: "Setting", app: "settings", run: () => openApp("settings", { page }) });
  }
  for (const item of ShopApp.search(words)) {
    found.push({ label: `${item.name} (in the Shop)`, kind: "Shop", app: "shop", run: () => openApp("shop", { show: item.id }) });
  }
  for (const site of APPS.filter((site) => matches(site.name)).slice(0, 4)) {
    found.push({ label: site.name, kind: "Site", image: `/api/icon/${site.domain}`, run: () => openApp("browse", { q: site.url }) });
  }
  for (const game of GAMES.filter((game) => matches(game.name)).slice(0, 6)) {
    found.push({ label: game.name, kind: game.category, letter: game.icon, run: () => openApp("browse", { q: game.url }) });
  }
  const url = toUrl(text);
  found.push(url
    ? { label: `Open ${url.replace(/^https:\/\//, "")}`, kind: "Web", app: "browse", run: () => openApp("browse", { q: url }) }
    : { label: `Search the web for “${text}”`, kind: "Web", icon: "search", run: () => openApp("browse", { q: text }) });
  return found;
}

function pickIcon(pick) {
  if (pick.app) return tile(pick.app);
  if (pick.icon) return tile(pick.icon, ["#94a3b8", "#475569"]);
  const box = el("span", { class: "game-tile" });
  if (pick.image) {
    const img = el("img", { src: pick.image, alt: "" });
    img.addEventListener("error", () => img.replaceWith(pick.label[0]));
    box.append(img);
  } else {
    box.textContent = pick.letter;
  }
  return box;
}

function renderPicks() {
  startResults.replaceChildren(...picks.map((pick, index) => {
    const item = el("li", { role: "option", id: `pick-${index}`, "aria-selected": String(index === picked) },
      pickIcon(pick), el("span", { class: "pick-label" }, pick.label), el("span", { class: "pick-kind" }, pick.kind));
    item.addEventListener("pointermove", () => {
      if (picked !== index) choose(index);
    });
    item.addEventListener("click", () => runPick(index));
    return item;
  }));
  startInput.setAttribute("aria-activedescendant", picks.length ? `pick-${picked}` : "");
}

function choose(index) {
  picked = (index + picks.length) % picks.length;
  for (const [i, item] of [...startResults.children].entries()) item.setAttribute("aria-selected", String(i === picked));
  startResults.children[picked]?.scrollIntoView({ block: "nearest" });
  startInput.setAttribute("aria-activedescendant", `pick-${picked}`);
}

function runPick(index) {
  const pick = picks[index];
  closeStart();
  pick?.run();
}

function renderStartHome() {
  $("start-apps").replaceChildren(...APP_LIST.map((app, i) =>
    el("button", { type: "button", class: "start-app", style: `--i: ${i}`, onclick: () => { closeStart(); openApp(app.id); } },
      tile(app.id), el("span", {}, app.name))));
  // Six games, different every time.
  const games = [...GAMES].sort(() => Math.random() - 0.5).slice(0, 6);
  $("start-games").replaceChildren(...games.map((game, i) =>
    el("button", { type: "button", class: "start-game", style: `--i: ${APP_LIST.length + i}`, title: game.name, onclick: () => { closeStart(); openApp("browse", { q: game.url }); } },
      el("span", { class: "game-tile" }, game.icon), el("span", {}, game.name))));
}

function showStartHome(home) {
  startHome.hidden = !home;
  startResults.hidden = home;
}

let startClosing = 0;
const startOpen = () => !startMenu.hidden && !startClosing;

function openStart() {
  hideMessage();
  clearTimeout(startClosing);
  startClosing = 0;
  startMenu.classList.remove("closing");
  startMenu.hidden = false;
  startButton.setAttribute("aria-expanded", "true");
  startInput.value = "";
  picks = [];
  showStartHome(true);
  renderStartHome();
  startInput.focus();
}

// It slides away, then hides.
function closeStart() {
  if (!startOpen()) return;
  startButton.setAttribute("aria-expanded", "false");
  startInput.blur();
  if (!smooth()) {
    startMenu.hidden = true;
    return;
  }
  startMenu.classList.add("closing");
  startClosing = setTimeout(() => {
    startClosing = 0;
    startMenu.classList.remove("closing");
    startMenu.hidden = true;
  }, 160);
}

startButton.addEventListener("click", () => (startOpen() ? closeStart() : openStart()));

startInput.addEventListener("input", () => {
  const typed = Boolean(startInput.value.trim());
  showStartHome(!typed);
  picks = typed ? findPicks(startInput.value) : [];
  picked = 0;
  renderPicks();
});

startInput.addEventListener("keydown", (e) => {
  if ((e.key === "ArrowDown" || e.key === "ArrowUp") && picks.length) {
    e.preventDefault();
    choose(picked + (e.key === "ArrowDown" ? 1 : -1));
  }
});

$("start-form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (picks.length) runPick(picked);
});

startMenu.addEventListener("pointerdown", (e) => {
  if (e.target === startMenu) closeStart();
});

$("start-settings").addEventListener("click", () => {
  closeStart();
  openApp("settings");
});

$("start-classic").addEventListener("click", goClassic);

$("start-user").addEventListener("click", () => {
  closeStart();
  if (sync.user) openApp("settings", { page: "account" });
  else if (sync.ready) MinimalistAccount.openModal({ onDone: afterSignIn });
  else openApp("settings", { page: "account" });
});

addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (startOpen()) closeStart();
    else openStart();
  } else if (e.key === "Escape" && startOpen()) {
    closeStart();
  }
});

/* ---------- A light that follows the pointer ---------- */

// Buttons, tiles and the dock light up softly where the pointer is
// (desktop.css draws it from --gx and --gy).
const GLOWS = ".btn, .icon-app, .start-app, .start-game, .start-user, .set-group, .tip, .taskbar";
let glowAt = null;
let glowFrame = 0;

addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse") return;
  glowAt = e;
  if (glowFrame) return;
  glowFrame = requestAnimationFrame(() => {
    glowFrame = 0;
    const target = glowAt.target instanceof Element ? glowAt.target.closest(GLOWS) : null;
    if (!target) return;
    const box = target.getBoundingClientRect();
    target.style.setProperty("--gx", `${(((glowAt.clientX - box.left) / box.width) * 100).toFixed(1)}%`);
    target.style.setProperty("--gy", `${(((glowAt.clientY - box.top) / box.height) * 100).toFixed(1)}%`);
  });
}, { passive: true });

function goClassic() {
  document.cookie = "classic=1; path=/; max-age=31536000; samesite=lax";
  location.href = "/";
}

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
      openStart();
      break;
  }
});

/* ---------- Account sync ---------- */

// Signed in: settings, notes and code are saved to the account a moment
// after each change, and the newest copy wins when the Desktop opens.
const sync = {
  ready: false,
  user: null,
  state: "off", // off, saving, saved, error
  error: "",
  timer: 0,

  later() {
    if (!this.user) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.push(), 1500);
    this.show("saving");
  },

  async push() {
    if (!this.user) return false;
    clearTimeout(this.timer);
    this.show("saving");
    const at = store.get("changedAt", 0) || Date.now();
    try {
      await MinimalistAccount.save(snapshot(), at);
      this.show("saved");
      return true;
    } catch (err) {
      this.show("error", err.message);
      return false;
    }
  },

  // Gets the account's copy. With preferAccount (just signed in), the
  // account's copy wins if it has one; otherwise the newest copy wins.
  async pull(preferAccount = false) {
    if (!this.user) return false;
    try {
      const { data, at } = await MinimalistAccount.load();
      const localAt = store.get("changedAt", 0);
      if (data && (preferAccount || at > localAt)) {
        useAccountCopy(data, at);
        this.show("saved");
        return true;
      }
      if (!data || localAt > at) await this.push();
      else this.show("saved");
    } catch (err) {
      this.show("error", err.message);
    }
    return false;
  },

  show(state, error = "") {
    this.state = this.user ? state : "off";
    this.error = error;
    for (const badge of document.querySelectorAll(".sync-badge")) paintBadge(badge);
  },
};

function snapshot() {
  return { settings: { ...settings }, notes: store.get("notes", []), code: store.get("code", null), study: store.get("study", null) };
}

function useAccountCopy(data, at) {
  Object.assign(settings, cleanSettings(data.settings));
  store.raw("settings", { ...settings });
  if (Array.isArray(data.notes)) {
    store.raw("notes", data.notes.filter((note) => note && typeof note.text === "string" && Number.isFinite(note.id))
      .map((note) => ({ id: note.id, text: note.text, at: Number(note.at) || note.id })));
  }
  if (data.code && typeof data.code === "object") {
    const code = {};
    for (const key of ["html", "css", "js", "tab"]) if (typeof data.code[key] === "string") code[key] = data.code[key];
    store.raw("code", code);
  }
  if (data.study && typeof data.study === "object") store.raw("study", StudyApp.clean(data.study));
  store.raw("changedAt", at);
  applySettings();
  rebuildApps(["notes", "code", "settings", "study"]);
}

function paintBadge(badge) {
  const words = {
    off: "Saved on this device only",
    saving: "Saving to your account…",
    saved: "Saved to your account",
    error: sync.error || "Couldn't save to your account",
  };
  badge.textContent = words[sync.state];
  badge.classList.toggle("off", sync.state === "off" || sync.state === "error");
}

function renderUser() {
  const user = sync.user;
  const avatar = $("start-avatar");
  avatar.textContent = user ? user.name[0].toUpperCase() : "";
  avatar.classList.toggle("on", Boolean(user));
  $("start-user-name").textContent = user ? user.name : "Sign in";
  $("start-user-note").textContent = user ? "Your account" : sync.ready ? "Keep your stuff on every device" : "Accounts aren't switched on yet";
}

MinimalistAccount.onChange((user) => {
  sync.user = user;
  if (user) sync.ready = true;
  sync.show(user ? "saved" : "off");
  renderUser();
  ChatApp.setUser(sync.ready, user);
});

// After signing in (here, in Settings or in the setup): an account that
// already has a desktop brings it here; a new one gets this desktop.
async function afterSignIn(user, how) {
  sync.user = user;
  renderUser();
  if (how === "login") {
    const restored = await sync.pull(true);
    showMessage(restored ? `Welcome back, ${user.name}. Your desktop is restored.` : `Signed in as ${user.name}.`);
  } else {
    await sync.push();
    showMessage(`Account made. Your desktop now saves to ${user.name}.`);
  }
  rebuildApps(["settings"]);
}

async function signOut() {
  if (!confirm("Sign out? Your notes and code leave this computer (they stay safe in your account).")) return;
  const saved = await sync.push();
  if (!saved && !confirm("Your latest changes couldn't be saved to your account. Sign out anyway?")) return;
  try {
    await MinimalistAccount.logOut();
  } catch (err) {
    return showMessage(err.message);
  }
  store.raw("notes", undefined);
  store.raw("code", undefined);
  store.raw("study", undefined);
  store.raw("changedAt", undefined);
  // If Diamond came from the account, it leaves with it.
  const diamond = await fetch("/api/diamond", { cache: "no-store" }).then((res) => res.json()).catch(() => ({ member: true }));
  if (!diamond.member) location.href = "/#diamond";
  else location.reload();
}

/* ---------- Wallpaper choices (Settings and the setup) ---------- */

function pickPhoto() {
  return new Promise((resolve) => {
    const input = el("input", { type: "file", accept: "image/*" });
    input.addEventListener("change", async () => {
      const file = input.files[0];
      if (!file) return resolve(false);
      if (!file.type.startsWith("image/")) {
        showMessage("That isn't a picture. Try a JPG or PNG.");
        return resolve(false);
      }
      if (file.size > 20e6) {
        showMessage("That picture is too big (20 MB at most).");
        return resolve(false);
      }
      try {
        await Wallpapers.savePhoto(file);
        resolve(true);
      } catch {
        showMessage("Couldn't save that picture on this device.");
        resolve(false);
      }
    });
    input.click();
  });
}

function wallPicker(onPick = () => {}) {
  const grid = el("div", { class: "wall-grid", role: "radiogroup", "aria-label": "Wallpaper" });
  let hasPhoto = false;
  let photoUrl = null;

  const mark = () => {
    for (const button of grid.children) button.setAttribute("aria-checked", String(button.dataset.id === settings.wallpaper));
  };

  const use = (item) => {
    settings.wallpaper = item.id;
    onPick(item);
    saveSettings();
    mark();
  };

  const showPhoto = async (button) => {
    const file = await Wallpapers.photo();
    if (!file) return;
    hasPhoto = true;
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = URL.createObjectURL(file);
    button.style.setProperty("--preview", `center / cover no-repeat url("${photoUrl}")`);
    button.classList.add("has-photo");
  };

  for (const item of Wallpapers.list) {
    const button = el("button", {
      type: "button",
      role: "radio",
      class: "wall-pick",
      "data-id": item.id,
      "aria-checked": String(settings.wallpaper === item.id),
      style: `--preview: ${item.preview}`,
      title: item.id === "photo" ? "Use your own picture (it stays on this device)" : item.name,
    }, el("span", {}, item.name));
    button.addEventListener("click", async () => {
      // Your picture: pick one, or a new one if it's already showing.
      if (item.id === "photo" && (!hasPhoto || settings.wallpaper === "photo")) {
        if (!(await pickPhoto())) return;
        await showPhoto(button);
        shownWallpaper = null;
      }
      use(item);
    });
    if (item.id === "photo") showPhoto(button);
    grid.append(button);
  }
  return grid;
}

function choice(name, options, after = () => {}) {
  return el("div", { class: "seg", role: "radiogroup", "aria-label": name },
    ...options.map(([value, label]) => el("button", {
      type: "button",
      role: "radio",
      "aria-checked": String(settings[name] === value),
      onclick: (e) => {
        settings[name] = value;
        saveSettings();
        after(value);
        for (const button of e.currentTarget.parentNode.children) button.setAttribute("aria-checked", String(button === e.currentTarget));
      },
    }, label)));
}

function accentPicker(after = () => {}) {
  return el("div", { class: "swatches", role: "radiogroup", "aria-label": "Accent color" },
    ...ACCENTS.map(([color, name]) => el("button", {
      type: "button",
      role: "radio",
      class: "swatch",
      title: name,
      "aria-label": name,
      "aria-checked": String(settings.accent === color),
      style: `--swatch: ${color}`,
      onclick: (e) => {
        settings.accent = color;
        saveSettings();
        after(color);
        for (const button of e.currentTarget.parentNode.children) button.setAttribute("aria-checked", String(button === e.currentTarget));
      },
    })));
}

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
    if (active !== win || e.ctrlKey || e.metaKey || e.altKey || !startMenu.hidden || document.querySelector(".setup, .acct-modal")) return;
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

// The timer keeps running with its window closed; the dock shows it.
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
  const go = el("button", { type: "button", class: "btn focus-go", onclick: toggleTimer });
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

  function pick(tab, save = true) {
    code.tab = tab;
    editor.value = code[tab];
    for (const button of tabs.children) button.setAttribute("aria-selected", String(button.dataset.tab === tab));
    if (save) store.set("code", code);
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
  pick(code.tab, false);
  run();
}

/* ---------- Settings ---------- */

let settingsPage = "wallpaper";

const SETTING_PAGES = [
  { id: "wallpaper", name: "Wallpaper", icon: "wallpaper", colors: ["#f472b6", "#9333ea"], build: wallpaperPage },
  { id: "look", name: "Look", icon: "look", colors: ["#60a5fa", "#4f46e5"], build: lookPage },
  { id: "size", name: "Size", icon: "size", colors: ["#bef264", "#0d9488"], build: sizePage },
  { id: "account", name: "Account", icon: "user", colors: ["#22d3ee", "#0369a1"], build: accountPage },
  { id: "diamond", name: "Diamond", icon: "gem", colors: ["#fb923c", "#db2777"], build: diamondPage },
];

async function post(path) {
  const res = await fetch(path, { method: "POST" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Try again in a moment.");
  return data;
}

const row = (title, control) => el("div", { class: "set-row" }, el("span", { class: "set-title" }, title), control);

function buildSettings(body) {
  const page = el("div", { class: "set-page" });
  const nav = el("nav", { class: "set-nav", "aria-label": "Settings" });

  function show(id) {
    settingsPage = id;
    const current = SETTING_PAGES.find((item) => item.id === id) ?? SETTING_PAGES[0];
    for (const button of nav.children) button.setAttribute("aria-current", String(button.dataset.page === current.id));
    page.replaceChildren(el("h2", {}, current.name), ...current.build());
    page.style.animation = "none";
    void page.offsetWidth;
    page.style.animation = "";
  }

  for (const item of SETTING_PAGES) {
    nav.append(el("button", { type: "button", "data-page": item.id, onclick: () => show(item.id) },
      tile(item.icon, item.colors), el("span", {}, item.name)));
  }
  body.append(el("div", { class: "settings" }, nav, page));
  show(settingsPage);
}

function wallpaperPage() {
  return [
    wallPicker(),
    el("p", { class: "set-note", style: "margin-top: 14px" }, "Your picture stays on this device. Pick “Your picture” again to change it."),
    el("div", { class: "set-group" },
      row("Moving wallpaper", choice("motion", [[true, "On"], [false, "Off"]])),
      row("Glass windows", choice("glass", [[true, "On"], [false, "Off"]]))),
    el("p", { class: "set-note" }, "Turn these off if the computer feels slow."),
  ];
}

function lookPage() {
  return [
    el("p", { class: "set-label" }, "Accent color"),
    el("div", { class: "set-group pad" }, accentPicker()),
    el("div", { class: "set-group" },
      row("Theme", choice("theme", [["dark", "Dark"], ["light", "Light"], ["auto", "Auto"]])),
      row("Taskbar", choice("taskbar", [["dock", "Dock"], ["bar", "Bar"]]))),
    el("p", { class: "set-label" }, "Clock"),
    el("div", { class: "set-group" },
      row("Style", choice("clockFont", [["thin", "Thin"], ["bold", "Bold"], ["mono", "Mono"], ["serif", "Serif"]])),
      row("Big clock", choice("bigClock", [[true, "On"], [false, "Off"]])),
      row("Hours", choice("clock24", [[false, "12-hour"], [true, "24-hour"]]))),
    el("div", { class: "set-actions" },
      el("button", { type: "button", class: "btn ghost small", onclick: runSetup }, "Run the setup again")),
  ];
}

// Quick sizes set Everything and put the rest back to normal.
const QUICK_SIZES = [[90, "Small"], [100, "Normal"], [115, "Big"], [130, "Huge"]];

function sizePage() {
  const custom = ["sizeButtons", "sizeIcons", "sizeDock"].some((key) => settings[key] !== 100);
  const quick = (all) => {
    Object.assign(settings, { sizeAll: all, sizeButtons: 100, sizeIcons: 100, sizeDock: 100 });
    saveSettings();
    rebuildApps(["settings"]);
  };
  return [
    el("div", { class: "set-group pad size-quick" },
      el("span", { class: "set-title" }, "Quick sizes"),
      el("div", { class: "seg", role: "radiogroup", "aria-label": "Quick sizes" },
        ...QUICK_SIZES.map(([all, label]) => el("button", {
          type: "button",
          role: "radio",
          "aria-checked": String(!custom && settings.sizeAll === all),
          onclick: () => quick(all),
        }, label)))),
    el("div", { class: "set-group" },
      sizeSlider("sizeAll", "Everything", "Windows, menus, the dock, icons and all the text in them. Changes when you let go."),
      sizeSlider("sizeButtons", "Buttons", "Every button in the apps and menus."),
      sizeSlider("sizeIcons", "Desktop icons"),
      sizeSlider("sizeDock", "Dock")),
    el("div", { class: "set-group" },
      row("Animations", choice("animations", [[true, "Smooth"], [false, "Off"]]))),
    el("p", { class: "set-note" }, "Animations off makes windows and menus open right away, which helps on slow computers."),
    el("div", { class: "set-actions" },
      el("button", { type: "button", class: "btn ghost small", onclick: () => quick(100) }, "Put all sizes back")),
  ];
}

function sizeSlider(key, label, note = "") {
  const [min, max] = RANGES[key];
  const value = el("output", { class: "size-value" });
  const input = el("input", { type: "range", class: "size-slider", min, max, step: 5, value: settings[key], "aria-label": label });
  const show = () => {
    input.style.setProperty("--fill", `${((input.value - min) / (max - min)) * 100}%`);
    value.textContent = `${input.value}%`;
  };
  input.addEventListener("input", () => {
    show();
    // Everything also resizes this window, which would move the slider away
    // from the pointer, so it waits until the slider is let go.
    if (key === "sizeAll") return;
    settings[key] = Number(input.value);
    applySizes();
  });
  input.addEventListener("change", () => {
    settings[key] = Number(input.value);
    saveSettings();
    // The quick sizes show whether they still match.
    for (const page of document.querySelectorAll(".set-page")) {
      const custom = ["sizeButtons", "sizeIcons", "sizeDock"].some((name) => settings[name] !== 100);
      const quick = page.querySelector('[aria-label="Quick sizes"]');
      if (!quick) continue;
      [...quick.children].forEach((button, i) => button.setAttribute("aria-checked", String(!custom && settings.sizeAll === QUICK_SIZES[i][0])));
    }
  });
  show();
  return el("div", { class: "size-row" },
    el("div", { class: "size-head" }, el("span", { class: "set-title" }, label), value),
    input,
    note ? el("p", { class: "set-note" }, note) : "");
}

function accountPage() {
  const user = sync.user;
  if (!sync.ready) {
    return [el("div", { class: "set-group pad" },
      el("p", { class: "set-note", style: "margin: 0" }, "Accounts aren't switched on yet: a parent needs to add a database (DATABASE_URL) on Render. Until then, everything is saved on this device."))];
  }
  if (!user) {
    return [
      el("p", { class: "set-note" }, "Sign in on any computer and your Diamond, notes, code and settings come with you. No email needed."),
      el("div", { class: "set-group pad" }, MinimalistAccount.form({ onDone: afterSignIn })),
    ];
  }

  const badge = el("span", { class: "sync-badge" });
  paintBadge(badge);

  const fields = (...inputs) => el("div", { class: "set-fields" }, ...inputs);
  const current = el("input", { type: "password", placeholder: "Current password", autocomplete: "current-password", "aria-label": "Current password" });
  const next = el("input", { type: "password", placeholder: "New password (8 or more characters)", autocomplete: "new-password", "aria-label": "New password" });
  const changeButton = el("button", { type: "button", class: "btn small", onclick: async () => {
    changeButton.disabled = true;
    try {
      await MinimalistAccount.changePassword(current.value, next.value);
      current.value = "";
      next.value = "";
      showMessage("Password changed. Other devices are signed out.");
    } catch (err) {
      showMessage(err.message);
    }
    changeButton.disabled = false;
  } }, "Change password");

  const confirmPassword = el("input", { type: "password", placeholder: "Your password", autocomplete: "current-password", "aria-label": "Password to delete the account" });
  const deleteButton = el("button", { type: "button", class: "btn danger small", onclick: async () => {
    if (!confirm(`Delete the account ${user.name} for good? Its saved notes, code and settings are deleted too. This can't be undone.`)) return;
    deleteButton.disabled = true;
    try {
      await MinimalistAccount.remove(confirmPassword.value);
      showMessage("Account deleted.");
      const diamond = await fetch("/api/diamond", { cache: "no-store" }).then((res) => res.json()).catch(() => ({ member: true }));
      if (!diamond.member) location.href = "/#diamond";
      else rebuildApps(["settings"]);
    } catch (err) {
      showMessage(err.message);
      deleteButton.disabled = false;
    }
  } }, "Delete account");

  const avatar = el("span", { class: "avatar on" }, user.name[0].toUpperCase());
  const since = new Date(user.created).toLocaleDateString(undefined, { month: "long", year: "numeric" });

  return [
    el("div", { class: "set-group pad" },
      el("div", { class: "set-profile" }, avatar,
        el("div", {}, el("strong", {}, user.name), el("small", {}, `Since ${since}`))),
      el("div", { style: "margin-top: 14px" }, badge)),
    el("div", { class: "set-actions", style: "margin-bottom: 18px" },
      el("button", { type: "button", class: "btn ghost small", onclick: signOut }, "Sign out")),
    el("p", { class: "set-label" }, "Change password"),
    el("div", { class: "set-group pad" }, fields(current, next, el("div", {}, changeButton))),
    el("p", { class: "set-label" }, "Delete account"),
    el("div", { class: "set-group pad" },
      el("p", { class: "set-note" }, "Deletes the account and everything saved in it. What's on this computer stays."),
      fields(confirmPassword, el("div", {}, deleteButton))),
  ];
}

function diamondPage() {
  const box = el("div", { class: "set-group pad" }, el("p", { class: "set-note", style: "margin: 0" }, "Loading…"));
  const leave = el("button", { type: "button", class: "btn ghost small", hidden: true, onclick: async () => {
    if (!confirm("Remove Diamond from this device? You can get it back on the Diamond page.")) return;
    try {
      await post("/api/diamond/signout");
      location.href = "/";
    } catch (err) {
      showMessage(err.message);
    }
  } }, "Remove from this device");

  fetch("/api/diamond", { cache: "no-store" }).then((res) => res.json()).then((data) => {
    if (data.free) {
      box.replaceChildren(el("p", { class: "set-note", style: "margin: 0" },
        "Diamond is free for now. On another device, open Minimalist, go to Diamond and press Get Diamond",
        sync.user ? ", or just sign in." : "."));
    } else if (data.code) {
      const codeField = el("input", { class: "set-code", readonly: true, "aria-label": "Your Diamond code", value: data.code });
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
      box.replaceChildren(
        el("p", { class: "set-note" }, "Your Diamond code unlocks Diamond on your other devices: open Minimalist there, go to Diamond, and paste it in. Keep it to yourself."),
        el("div", { class: "set-code-row" }, codeField, el("button", { type: "button", class: "chip", onclick: copy }, "Copy")),
        el("div", { class: "set-actions", style: "margin-top: 12px" },
          el("button", { type: "button", class: "btn small", onclick: manage }, "Manage subscription")));
    } else {
      box.replaceChildren(el("p", { class: "set-note", style: "margin: 0" }, "You have Diamond through your account."));
    }
    leave.hidden = Boolean(sync.user);
  }).catch(() => {
    box.replaceChildren(el("p", { class: "set-note", style: "margin: 0" }, "Couldn't check Diamond right now. Reopen Settings to try again."));
  });

  return [
    box,
    el("div", { class: "set-actions" },
      el("button", { type: "button", class: "btn ghost small", onclick: goClassic }, "Classic Minimalist"),
      leave),
  ];
}

/* ---------- First-time setup ---------- */

function runSetup() {
  if (document.querySelector(".setup")) return;
  closeStart();
  let index = 0;
  let accentChosen = false;

  const dots = el("div", { class: "setup-dots", "aria-hidden": "true" });
  const stepBox = el("div", { class: "setup-stage" });
  const foot = el("div", { class: "setup-foot" });
  const card = el("div", { class: "setup-card", role: "dialog", "aria-label": "Set up Diamond" },
    el("div", { class: "setup-top" }, dots, el("button", { type: "button", class: "setup-skip", onclick: finish }, "Skip setup")),
    stepBox, foot);
  const overlay = el("div", { class: "setup" }, card);

  const button = (label, onclick, kind = "btn") => el("button", { type: "button", class: kind, onclick }, label);
  const next = () => go(index + 1);
  const back = () => go(index - 1, true);
  const keys = () => [el("kbd", {}, MAC ? "⌘" : "Ctrl"), " ", el("kbd", {}, "K")];

  const STEPS = [
    () => ({
      hero: true,
      body: [
        el("div", { class: "setup-gem", html: ICONS.gem }),
        el("h2", {}, "Welcome to ", el("span", {}, "Diamond")),
        el("p", {}, "Your own desktop inside Minimalist. Let's make it yours: it takes about 30 seconds."),
      ],
      foot: [button("Let's go", next)],
    }),
    () => ({
      body: [
        el("h2", {}, "Pick a wallpaper"),
        el("p", {}, "They move! Change it any time in Settings."),
        wallPicker((item) => {
          if (!accentChosen && WALL_ACCENT[item.id]) settings.accent = WALL_ACCENT[item.id];
        }),
      ],
      foot: [button("Back", back, "btn ghost"), el("span", { class: "spacer" }), button("Next", next)],
    }),
    () => ({
      body: [
        el("h2", {}, "Make it yours"),
        el("p", {}, "Everything changes right away, so you can see it behind this box."),
        el("div", { class: "setup-rows" },
          el("div", { class: "setup-row" }, el("span", {}, "Color"), accentPicker(() => { accentChosen = true; })),
          el("div", { class: "setup-row" }, el("span", {}, "Theme"), choice("theme", [["dark", "Dark"], ["light", "Light"], ["auto", "Auto"]])),
          el("div", { class: "setup-row" }, el("span", {}, "Taskbar"), choice("taskbar", [["dock", "Dock"], ["bar", "Bar"]])),
          el("div", { class: "setup-row" }, el("span", {}, "Clock"), choice("clockFont", [["thin", "Thin"], ["bold", "Bold"], ["mono", "Mono"], ["serif", "Serif"]]))),
      ],
      foot: [button("Back", back, "btn ghost"), el("span", { class: "spacer" }), button("Next", next)],
    }),
    () => {
      const user = sync.user;
      let content;
      if (!sync.ready) {
        content = el("p", {}, "Accounts aren't switched on yet, so your desktop is saved on this device. You can sign in later from Settings.");
      } else if (user) {
        content = el("div", { class: "setup-account-done" },
          el("span", { class: "avatar on" }, user.name[0].toUpperCase()),
          el("div", {}, el("strong", {}, `Signed in as ${user.name}`), el("br"), el("small", { class: "set-note" }, "Your desktop saves to your account.")));
      } else {
        content = MinimalistAccount.form({ onDone: async (signedIn, how) => {
          await afterSignIn(signedIn, how);
          next();
        } });
      }
      return {
        body: [
          el("h2", {}, "Save it to an account"),
          el("p", {}, "Sign in on any computer and your Diamond, notes, code and settings come with you. No email needed."),
          content,
        ],
        foot: [button("Back", back, "btn ghost"), el("span", { class: "spacer" }),
          user || !sync.ready ? button("Next", next) : button("Skip for now", next, "btn ghost")],
      };
    },
    () => ({
      body: [
        el("h2", {}, "A few tricks"),
        el("p", {}, "That's all you need to know."),
        el("div", { class: "setup-tips" },
          el("div", { class: "tip" }, tile("keys", ["#a78bfa", "#6d28d9"]),
            el("div", {}, el("strong", {}, "Find anything"), el("span", {}, "Press ", ...keys(), " to open any app, game or website."))),
          el("div", { class: "tip" }, tile("move", ["#60a5fa", "#1d4ed8"]),
            el("div", {}, el("strong", {}, "Move windows around"), el("span", {}, "Drag a window by its top. Double-click the top to make it fill the screen."))),
          el("div", { class: "tip" }, tile("focus"),
            el("div", {}, el("strong", {}, "Stay focused"), el("span", {}, "Start a Focus timer. It keeps going in the dock while you work."))),
          el("div", { class: "tip" }, tile("settings"),
            el("div", {}, el("strong", {}, "Change it later"), el("span", {}, "Wallpaper, colors, your account and Classic Minimalist are in Settings.")))),
      ],
      foot: [button("Back", back, "btn ghost"), el("span", { class: "spacer" }), button("Next", next)],
    }),
    () => ({
      hero: true,
      body: [
        el("div", { class: "setup-gem", html: ICONS.gem }),
        el("h2", {}, "You're all ", el("span", {}, "set")),
        el("p", {}, "Have fun, and don't forget your homework."),
      ],
      foot: [button("Open my desktop", finish)],
    }),
  ];

  function go(to, backwards = false) {
    index = Math.max(0, Math.min(STEPS.length - 1, to));
    const step = STEPS[index]();
    const section = el("section", { class: `setup-step${step.hero ? " setup-hero" : ""}${backwards ? " back" : ""}` }, ...step.body);
    stepBox.replaceChildren(section);
    foot.replaceChildren(...step.foot);
    dots.replaceChildren(...STEPS.map((_, i) => el("i", { class: i === index ? "on" : i < index ? "done" : "" })));
    (section.querySelector("input") ?? foot.querySelector(".btn:last-child"))?.focus({ preventScroll: true });
  }

  function finish() {
    store.raw("setupDone", true);
    overlay.classList.add("closing");
    setTimeout(() => overlay.remove(), 350);
    sparkle();
    showMessage(`Welcome to Diamond. Press ${MAC ? "⌘" : "Ctrl"} K to find anything.`);
  }

  document.body.append(overlay);
  go(0);
}

// A little burst of sparkles from the middle of the screen.
function sparkle() {
  if (stillMotion.matches) return;
  const colors = [settings.accent, "#ffffff", "#fbbf24", "#f472b6", "#60a5fa", "#34d399"];
  for (let i = 0; i < 44; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 120 + Math.random() * 300;
    const piece = el("i", {
      class: "burst",
      style: [
        `left: ${innerWidth / 2}px`, `top: ${innerHeight / 2}px`,
        `background: ${colors[i % colors.length]}`,
        `--dx: ${Math.cos(angle) * distance}px`, `--dy: ${Math.sin(angle) * distance}px`,
        `--spin: ${Math.round(Math.random() * 720 - 360)}deg`,
      ].join("; "),
    });
    document.body.append(piece);
    setTimeout(() => piece.remove(), 1200);
  }
}

/* ---------- Start ---------- */

// Opening the Desktop makes it the start page again (Settings → Classic
// Minimalist turns that off).
document.cookie = "classic=; path=/; max-age=0; samesite=lax";
applySettings();
StudyApp.start({ el, svg, store, showMessage, chime, openApp });
BananaPad.start({
  el, svg, tile, showMessage,
  // A Bananapad picture becomes "Your picture" in Settings → Wallpaper.
  setWallpaper: async (blob) => {
    await Wallpapers.savePhoto(blob);
    settings.wallpaper = "photo";
    shownWallpaper = null;
    saveSettings();
  },
});
ShopApp.start({ el, svg, tile, showMessage, openApp, addApp, removeApp });
ChatApp.start({
  el, svg, tile, showMessage, openApp, setBadge,
  signedIn: afterSignIn,
  setTitle: (win, text) => { win.title.textContent = text; },
});
renderIcons();
// The icons come in one after another, only when the Desktop opens.
if (smooth()) {
  $("icons").classList.add("intro");
  setTimeout(() => $("icons").classList.remove("intro"), 2000);
}
renderTaskbar();
renderUser();
setInterval(() => {
  tickClock();
  tickTimer();
}, 1000);

MinimalistAccount.get().then(({ ready, user }) => {
  sync.ready = ready;
  sync.user = user;
  renderUser();
  if (user) sync.pull();
  else sync.show("off");
  ChatApp.setUser(ready, user);
  rebuildApps(["settings"]);
});

if (!store.get("setupDone", false)) runSetup();
