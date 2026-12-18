"use strict";
/*global $scramjetLoadController, BareMux, GAMES, APPS, MinimalistAccount*/

const TRANSPORT = "/transport.mjs";
const WISP_URL = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/wisp/`;
const VIEWS = ["browse", "games", "watch", "ai", "apps", "diamond"];
// Inside a Diamond Desktop window, this page talks to the Desktop around it.
const EMBED = document.documentElement.dataset.embed !== undefined;

const $ = (id) => document.getElementById(id);

function tellDesktop(message, details = {}) {
  if (EMBED) parent.postMessage({ minimalist: message, ...details }, location.origin);
}

const { ScramjetController } = $scramjetLoadController();
const scramjet = new ScramjetController({
  files: {
    wasm: "/scram/scramjet.wasm.wasm",
    all: "/scram/scramjet.all.js",
    sync: "/scram/scramjet.sync.js",
  },
});
let connection = null;

/* ---------- Proxy setup ---------- */

let ready = null;

// Runs one part of the setup, naming that part if it fails, so an error on
// someone's phone says where things went wrong.
async function step(name, action) {
  try {
    return await action();
  } catch (err) {
    throw new Error(`Minimalist couldn't start (${name}): ${err?.message || err}`);
  }
}

async function setup() {
  if (!("serviceWorker" in navigator)) {
    throw new Error("This browser has service workers turned off, so Minimalist can't run. Private browsing or strict privacy settings can do this.");
  }
  await step("cleanup", async () => {
    // Remove the service worker left over from the old Ultraviolet version.
    for (const registration of await navigator.serviceWorker.getRegistrations()) {
      if (new URL(registration.scope).pathname.startsWith("/uv/")) await registration.unregister();
    }
  });
  await step("scramjet", () => scramjet.init());
  await step("service worker", async () => {
    await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
  });
  await step("connection", async () => {
    connection ??= new BareMux.BareMuxConnection("/baremux/worker.js");
    if ((await connection.getTransport()) !== TRANSPORT) {
      await connection.setTransport(TRANSPORT, [{ websocket: WISP_URL }]);
    }
  });
}

function whenReady() {
  ready ??= setup().catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}

/* ---------- Messages ---------- */

const toast = $("toast");

let toastAction = null;

// Messages stay until tapped, so there's time to read them. Tapping can also
// do something, like reloading.
function showMessage(message, { hint = "Tap to close", onTap = null } = {}) {
  const small = document.createElement("small");
  small.textContent = hint;
  toast.replaceChildren(message, small);
  toast.hidden = false;
  toastAction = onTap;
}

toast.addEventListener("click", () => {
  toast.hidden = true;
  toastAction?.();
  toastAction = null;
});

/* ---------- Sections and menu ---------- */

const dock = $("dock");
const dockButton = $("dock-button");
let currentView = null;

function showView(view) {
  if (!VIEWS.includes(view)) view = "browse";
  currentView = view;
  for (const name of VIEWS) $(`view-${name}`).hidden = name !== view;
  updateMiniPlayer();
  for (const link of dock.querySelectorAll("a")) {
    if (link.dataset.view === view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  history.replaceState(null, "", view === "browse" ? `${location.pathname}${EMBED ? "?embed=1" : ""}` : `${EMBED ? "?embed=1" : ""}#${view}`);
  // With a mouse, start typing straight away (on phones this would pop up the keyboard).
  if (view === "ai" && matchMedia("(pointer: fine)").matches) chatInput.focus({ preventScroll: true });
  if (view === "diamond") loadDiamond();
}

function closeDock() {
  dock.classList.remove("open");
  dockButton.setAttribute("aria-expanded", "false");
  if (dock.contains(document.activeElement)) document.activeElement.blur();
}

dockButton.addEventListener("click", () => {
  const open = dock.classList.toggle("open");
  dockButton.setAttribute("aria-expanded", String(open));
});

for (const link of dock.querySelectorAll("a")) {
  link.addEventListener("click", (e) => {
    e.preventDefault();
    showView(link.dataset.view);
    closeDock();
  });
}

document.addEventListener("click", (e) => {
  if (!dock.contains(e.target)) closeDock();
});

/* ---------- Browse ---------- */

const home = $("home");
const results = $("results");
const browser = $("browser");
const loader = $("loader");
const homeInput = $("home-input");
const resultsInput = $("results-input");
const resultsStatus = $("results-status");
const resultsList = $("results-list");
const barInput = $("bar-input");
const page = scramjet.createFrame($("frame"));

// Which of Browse's three screens is showing: the start page, search results,
// or a website.
function showScreen(screen) {
  home.hidden = screen !== home;
  results.hidden = screen !== results;
  browser.hidden = screen !== browser;
  if (screen !== browser) {
    page.frame.src = "about:blank";
    tellDesktop("title", { title: "" });
  }
}

// Turns what the user typed into a URL: full URLs pass through, things that
// look like a domain get https://. Anything else is a search, so it gives null.
function toUrl(input) {
  const text = input.trim();
  try {
    const url = new URL(text);
    if (url.protocol === "http:" || url.protocol === "https:") return url.href;
  } catch {}
  if (!/\s/.test(text) && /^[^/]+\.[a-z]{2,}(?:[/:?#]|$)/i.test(text)) {
    return `https://${text}`;
  }
  return null;
}

function submit(input) {
  const text = input.trim();
  if (!text) return;
  const url = toUrl(text);
  if (url) openSite(url);
  else search(text);
}

// Set when a site is opened from the results, so Back on its first page
// returns to them.
let fromResults = false;
let firstUrl = null;

async function openSite(url, { viaResults = false } = {}) {
  // In a Desktop window, games, apps and AI links open in a new Browser
  // window instead of replacing this one.
  if (EMBED && currentView !== "browse") {
    tellDesktop("open", { url });
    return;
  }
  try {
    await whenReady();
  } catch (err) {
    showMessage(err.message || String(err));
    return;
  }
  showView("browse");
  showScreen(browser);
  fromResults = viaResults;
  firstUrl = null;
  barInput.value = url;
  loader.hidden = false;
  page.go(url);
}

function showHome() {
  showScreen(home);
  homeInput.value = "";
  homeInput.focus();
}

page.addEventListener("urlchange", (e) => {
  firstUrl ??= e.url;
  if (document.activeElement !== barInput) barInput.value = e.url;
  try {
    tellDesktop("title", { title: new URL(e.url).hostname.replace(/^www\./, "") });
  } catch {}
});
page.addEventListener("navigate", () => { loader.hidden = false; });
page.frame.addEventListener("load", () => { loader.hidden = true; });

$("home-form").addEventListener("submit", (e) => {
  e.preventDefault();
  submit(homeInput.value);
});

$("results-form").addEventListener("submit", (e) => {
  e.preventDefault();
  resultsInput.blur();
  submit(resultsInput.value);
});

$("bar-form").addEventListener("submit", (e) => {
  e.preventDefault();
  barInput.blur();
  submit(barInput.value);
});

barInput.addEventListener("focus", () => barInput.select());

for (const button of document.querySelectorAll(".links button")) {
  button.addEventListener("click", () => openSite(button.dataset.url));
}

$("results-home").addEventListener("click", showHome);
$("btn-home").addEventListener("click", showHome);
$("btn-back").addEventListener("click", () => {
  if (fromResults && barInput.value === firstUrl) showScreen(results);
  else page.back();
});
$("btn-forward").addEventListener("click", () => page.forward());
$("btn-reload").addEventListener("click", () => {
  loader.hidden = false;
  page.reload();
});
$("btn-fullscreen").addEventListener("click", () => page.frame.requestFullscreen?.());

/* ---------- Search results ---------- */

let searchCount = 0;

// Typing a site's name, like "google" or "cool math games", goes straight to
// that site instead of listing pages about it.
const compact = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

function knownSite(query) {
  const name = compact(query);
  return [...APPS, ...GAMES].find((item) => compact(item.name) === name)?.url ?? null;
}

// The name a homepage goes by: "google" for www.google.com, "bbc" for
// bbc.co.uk. Subdomains like docs.google.com don't count.
function siteName(hostname) {
  const labels = hostname.replace(/^www\./, "").split(".");
  if (labels.length === 2) return labels[0];
  if (labels.length === 3 && labels[1].length <= 3) return labels[0];
  return null;
}

function siteFromResults(query, list) {
  const name = compact(query);
  if (!name || query.trim().split(/\s+/).length > 3) return null;
  const matches = list.filter((result) => compact(siteName(new URL(result.url).hostname) ?? "") === name);
  const homepage = matches.find((result) => new URL(result.url).pathname.split("/").filter(Boolean).length <= 1);
  return (homepage ?? matches[0])?.url ?? null;
}

async function search(query) {
  const current = ++searchCount;
  const known = knownSite(query);
  if (known) return openSite(known);
  showView("browse");
  showScreen(results);
  resultsInput.value = query;
  resultsStatus.hidden = false;
  resultsStatus.textContent = "Searching…";
  resultsList.replaceChildren();
  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
    const data = await res.json().catch(() => ({}));
    if (current !== searchCount) return;
    if (!res.ok) throw new Error(data.error || "Search isn't working right now.");
    resultsStatus.hidden = data.results.length > 0;
    resultsStatus.textContent = "No results.";
    resultsList.replaceChildren(...data.results.map(resultItem));
    // Open the site itself; the results stay behind it for the Back button.
    const site = siteFromResults(query, data.results);
    if (site) openSite(site, { viaResults: true });
  } catch (err) {
    if (current === searchCount) resultsStatus.textContent = err.message || "Search isn't working right now.";
  }
}

function resultItem(result) {
  const url = new URL(result.url);
  const item = document.createElement("li");
  item.className = "result";

  const link = document.createElement("button");
  link.type = "button";
  link.className = "result-link";
  link.addEventListener("click", () => openSite(result.url, { viaResults: true }));

  const site = document.createElement("span");
  site.className = "result-site";
  const icon = new Image();
  icon.src = `/api/icon/${url.hostname}`;
  icon.alt = "";
  icon.loading = "lazy";
  icon.addEventListener("error", () => icon.remove());
  let path = url.pathname;
  try { path = decodeURIComponent(path); } catch {}
  const crumbs = path.split("/").filter(Boolean);
  const label = document.createElement("span");
  label.textContent = [url.hostname.replace(/^www\./, ""), ...crumbs].join(" › ");
  site.append(icon, label);

  const title = document.createElement("span");
  title.className = "result-title";
  title.textContent = result.title;

  link.append(site, title);
  item.append(link);
  if (result.snippet) {
    const snippet = document.createElement("p");
    snippet.className = "result-snippet";
    snippet.textContent = result.snippet;
    item.append(snippet);
  }
  return item;
}

/* ---------- Tiles (Games and Apps) ---------- */

function tile({ name, url, icon, image, meta }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "tile";
  button.addEventListener("click", () => openSite(url));

  const art = document.createElement("span");
  art.className = "tile-art";
  if (image) {
    const img = new Image();
    img.src = image;
    img.alt = "";
    img.loading = "lazy";
    img.addEventListener("error", () => { art.textContent = name[0]; });
    art.append(img);
  } else {
    art.textContent = icon;
  }

  const label = document.createElement("span");
  label.className = "tile-text";
  const title = document.createElement("span");
  title.className = "tile-name";
  title.textContent = name;
  label.append(title);
  if (meta) {
    const small = document.createElement("span");
    small.className = "tile-meta";
    small.textContent = meta;
    label.append(small);
  }

  button.append(art, label);
  return button;
}

/* ---------- Games ---------- */

const gamesFilter = $("games-filter");
const gamesCats = $("games-cats");
const gamesGrid = $("games-grid");
const gamesEmpty = $("games-empty");
let gameCategory = "All";

function renderGames() {
  const query = gamesFilter.value.trim().toLowerCase();
  const list = GAMES
    .filter((game) => gameCategory === "All" || game.category === gameCategory)
    .filter((game) => game.name.toLowerCase().includes(query))
    .sort((a, b) => a.name.localeCompare(b.name));
  gamesGrid.replaceChildren(...list.map((game) => tile({ ...game, meta: game.category })));
  gamesEmpty.hidden = list.length > 0;
}

function renderCategories() {
  const counts = new Map();
  for (const game of GAMES) counts.set(game.category, (counts.get(game.category) ?? 0) + 1);
  const categories = ["All", ...[...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a))];
  gamesCats.replaceChildren(...categories.map((category) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = category;
    chip.setAttribute("aria-pressed", String(category === gameCategory));
    chip.addEventListener("click", () => {
      gameCategory = category;
      renderCategories();
      renderGames();
    });
    return chip;
  }));
}

$("games-count").textContent = `${GAMES.length} games · they open in Browse`;
gamesFilter.addEventListener("input", renderGames);
renderCategories();
renderGames();

/* ---------- Watch ---------- */

const watchInput = $("watch-input");
const watchStatus = $("watch-status");
const watchResults = $("watch-results");
const player = $("player");
const watchFrame = scramjet.createFrame($("watch-frame"));

async function searchVideos(query) {
  query = query.trim();
  if (!query) return;
  watchInput.value = query;
  watchStatus.hidden = false;
  watchStatus.textContent = "Searching…";
  watchResults.replaceChildren();
  try {
    const res = await fetch(`/api/videos?q=${encodeURIComponent(query)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Search failed.");
    watchStatus.hidden = data.videos.length > 0;
    watchStatus.textContent = "No videos found.";
    watchResults.replaceChildren(...data.videos.map(videoCard));
  } catch (err) {
    watchStatus.textContent = err.message || "Search failed.";
  }
}

function videoCard(video) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "video";
  button.addEventListener("click", () => play(video));

  const thumb = document.createElement("div");
  thumb.className = "video-thumb";
  const img = new Image();
  img.src = `/api/thumb/${video.id}`;
  img.alt = "";
  img.loading = "lazy";
  thumb.append(img);
  const time = document.createElement("span");
  time.className = "video-time";
  time.textContent = video.duration || "LIVE";
  thumb.append(time);

  const title = document.createElement("div");
  title.className = "video-title";
  title.textContent = video.title;

  const meta = document.createElement("div");
  meta.className = "video-meta";
  meta.textContent = [video.channel, video.views, video.published].filter(Boolean).join(" · ");

  button.append(thumb, title, meta);
  return button;
}

async function play(video) {
  try {
    await whenReady();
  } catch (err) {
    showMessage(err.message || String(err));
    return;
  }
  player.hidden = false;
  $("player-title").textContent = video.title;
  $("player-channel").textContent = video.channel;
  watchFrame.go(`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`);
  $("view-watch").scrollTo({ top: 0, behavior: "smooth" });
}

$("watch-form").addEventListener("submit", (e) => {
  e.preventDefault();
  watchInput.blur();
  searchVideos(watchInput.value);
});

for (const chip of document.querySelectorAll("#watch-suggest .chip")) {
  chip.addEventListener("click", () => searchVideos(chip.textContent));
}

$("player-close").addEventListener("click", () => {
  player.hidden = true;
  watchFrame.frame.src = "about:blank";
  updateMiniPlayer();
});

/* ---------- Mini player ---------- */

// Leaving Watch while a video is open shrinks it into a small floating
// player that keeps playing over the rest of Minimalist, websites included.
// It never moves in the page (that would restart the video); only its look
// and position change.
const watchView = $("view-watch");
const playerBar = player.querySelector(".player-info");
let miniSpot = null;

try { miniSpot = JSON.parse(localStorage.getItem("miniSpot")); } catch {}

function updateMiniPlayer() {
  const mini = currentView !== "watch" && !player.hidden;
  watchView.hidden = currentView !== "watch" && !mini;
  if (mini) {
    watchView.dataset.mini = "";
    placeMiniPlayer();
  } else {
    delete watchView.dataset.mini;
    player.removeAttribute("style");
  }
}

// Puts the mini player where it was last dragged to, kept on screen.
function placeMiniPlayer() {
  if (!miniSpot || watchView.dataset.mini === undefined) return;
  const { width, height } = player.getBoundingClientRect();
  const x = Math.min(Math.max(miniSpot.x, 8), innerWidth - width - 8);
  const y = Math.min(Math.max(miniSpot.y, 8), innerHeight - height - 8);
  Object.assign(player.style, { left: `${x}px`, top: `${y}px`, right: "auto", bottom: "auto" });
}

playerBar.addEventListener("pointerdown", (e) => {
  if (watchView.dataset.mini === undefined || e.target.closest("button")) return;
  const start = player.getBoundingClientRect();
  const offsetX = e.clientX - start.left;
  const offsetY = e.clientY - start.top;
  player.classList.add("dragging");
  // Keeps the drag going even if the pointer slips off the bar.
  try { playerBar.setPointerCapture(e.pointerId); } catch {}

  const move = (ev) => {
    miniSpot = { x: ev.clientX - offsetX, y: ev.clientY - offsetY };
    placeMiniPlayer();
  };
  const end = () => {
    player.classList.remove("dragging");
    playerBar.removeEventListener("pointermove", move);
    try { localStorage.setItem("miniSpot", JSON.stringify(miniSpot)); } catch {}
  };
  playerBar.addEventListener("pointermove", move);
  playerBar.addEventListener("pointerup", end, { once: true });
  playerBar.addEventListener("pointercancel", end, { once: true });
});

$("player-expand").addEventListener("click", () => showView("watch"));
addEventListener("resize", placeMiniPlayer);

/* ---------- AI ---------- */

// A chat with Claude through Minimalist's server (/api/chat), which streams
// the answer back as server-sent events.
const chatView = $("view-ai");
const chatLog = $("chat-log");
const chatEmpty = $("chat-empty");
const chatForm = $("chat-form");
const chatInput = $("chat-input");
let chatHistory = [];
let chatAbort = null;

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function inlineMarkdown(text) {
  return text
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" data-url="$2">$1</a>');
}

// A small Markdown renderer for the AI's answers. Everything is escaped
// first, so the only HTML in the result is what this function adds.
function renderMarkdown(source) {
  const html = [];
  escapeHtml(source).split("```").forEach((part, index) => {
    if (index % 2 === 1) {
      html.push(`<pre><code>${part.replace(/^[\w+-]*\n/, "")}</code></pre>`);
      return;
    }
    let list = null;
    let paragraph = [];
    const endParagraph = () => {
      if (paragraph.length) html.push(`<p>${paragraph.map(inlineMarkdown).join("<br>")}</p>`);
      paragraph = [];
    };
    const endList = () => {
      if (list) html.push(`</${list}>`);
      list = null;
    };
    for (const line of part.split("\n")) {
      const bullet = line.match(/^\s*[-*•]\s+(.*)/);
      const number = line.match(/^\s*(\d+)[.)]\s+(.*)/);
      const heading = line.match(/^\s*#{1,6}\s+(.*)/);
      if (bullet || number) {
        endParagraph();
        const type = bullet ? "ul" : "ol";
        if (list !== type) {
          endList();
          html.push(type === "ol" ? `<ol start="${number[1]}">` : "<ul>");
          list = type;
        }
        html.push(`<li>${inlineMarkdown(bullet ? bullet[1] : number[2])}</li>`);
      } else if (heading) {
        endParagraph();
        endList();
        html.push(`<h4>${inlineMarkdown(heading[1])}</h4>`);
      } else if (!line.trim()) {
        endParagraph();
        endList();
      } else {
        endList();
        paragraph.push(line);
      }
    }
    endParagraph();
    endList();
  });
  return html.join("");
}

// Reads server-sent events ("data: {...}" blocks) from a streamed response.
async function* readEvents(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    let end;
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (block.startsWith("data: ")) yield JSON.parse(block.slice(6));
    }
  }
}

function nearBottom() {
  return chatView.scrollHeight - chatView.scrollTop - chatView.clientHeight < 140;
}

function addBubble(kind, text = "") {
  const bubble = document.createElement("div");
  bubble.className = `bubble ${kind}`;
  bubble.textContent = text;
  chatLog.append(bubble);
  chatView.scrollTo({ top: chatView.scrollHeight });
  return bubble;
}

function addLine(bubble, kind, text) {
  const line = document.createElement("p");
  line.className = kind;
  line.textContent = text;
  bubble.append(line);
}

async function sendChat(text) {
  text = text.trim();
  if (!text || chatAbort) return;
  chatEmpty.hidden = true;
  chatInput.value = "";
  sizeChatInput();
  addBubble("user", text);
  chatHistory.push({ role: "user", content: text });

  const bubble = addBubble("ai");
  bubble.innerHTML = '<span class="typing" aria-label="Thinking"><i></i><i></i><i></i></span>';
  let answer = "";
  let notice = "";
  let failure = "";
  let frame = 0;
  const render = () => {
    frame = 0;
    const follow = nearBottom();
    bubble.innerHTML = renderMarkdown(answer);
    if (follow) chatView.scrollTo({ top: chatView.scrollHeight });
  };

  chatAbort = new AbortController();
  chatForm.classList.add("busy");
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: chatHistory }),
      signal: chatAbort.signal,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "The AI isn't working right now.");
    }
    for await (const event of readEvents(res.body)) {
      if (event.text) {
        answer += event.text;
        frame ||= requestAnimationFrame(render);
      }
      if (event.notice) notice = event.notice;
      if (event.error) throw new Error(event.error);
    }
  } catch (err) {
    failure = err.name === "AbortError" ? "" : err.message || "The AI isn't working right now.";
    if (err.name === "AbortError") notice = "Stopped.";
  }
  cancelAnimationFrame(frame);
  bubble.innerHTML = renderMarkdown(answer);
  if (notice) addLine(bubble, "notice", notice);
  if (failure) addLine(bubble, "error", failure);
  // Keep the conversation in turns: a message that got no answer is left out.
  if (answer) chatHistory.push({ role: "assistant", content: answer });
  else chatHistory.pop();
  chatAbort = null;
  chatForm.classList.remove("busy");
}

function sizeChatInput() {
  chatInput.style.height = "auto";
  chatInput.style.height = `${Math.min(chatInput.scrollHeight, 200)}px`;
}

chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (chatAbort) chatAbort.abort();
  else sendChat(chatInput.value);
});

chatInput.addEventListener("input", sizeChatInput);
chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    chatForm.requestSubmit();
  }
});

for (const chip of chatEmpty.querySelectorAll(".chip")) {
  chip.addEventListener("click", () => sendChat(chip.textContent));
}

// Links in answers open in Browse.
chatLog.addEventListener("click", (e) => {
  const link = e.target.closest("a[data-url]");
  if (!link) return;
  e.preventDefault();
  openSite(link.dataset.url);
});

$("chat-new").addEventListener("click", () => {
  chatAbort?.abort();
  chatHistory = [];
  chatLog.replaceChildren(chatEmpty);
  chatEmpty.hidden = false;
  chatInput.value = "";
  sizeChatInput();
});

/* ---------- Apps ---------- */

$("apps-grid").replaceChildren(...APPS.map((app) => tile({ ...app, image: `/api/icon/${app.domain}` })));

/* ---------- Diamond ---------- */

// The paid Desktop. Stripe handles the payment; the server keeps track of
// who's a member (/api/diamond).
const diamondNote = $("diamond-note");
const diamondGet = $("diamond-get");

async function postJson(path, body) {
  const res = await fetch(path, {
    method: "POST",
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Try again in a moment.");
  return data;
}

async function loadDiamond() {
  showAccount();
  try {
    const data = await (await fetch("/api/diamond", { cache: "no-store" })).json();
    $("diamond-buy").hidden = data.member;
    $("diamond-member").hidden = !data.member;
    $("diamond-billing").hidden = !data.code;
    $("diamond-restore").hidden = data.member || data.free;
    $("diamond-badge").hidden = !data.free;
    // Diamond is free until payments are set up.
    $("diamond-price").textContent = data.free ? "Free" : data.price;
    $("diamond-per").textContent = data.free ? "for now" : "a month";
    diamondNote.textContent = data.free ? "No payment needed while Diamond is new." : "Cancel any time. Payment is handled by Stripe.";
    diamondGet.disabled = false;
  } catch {
    diamondNote.textContent = "Couldn't check Diamond right now. Try again in a moment.";
  }
}

// The account button at the top of the Diamond page.
const accountPill = $("diamond-account");

async function showAccount() {
  const { ready, user } = await MinimalistAccount.get();
  accountPill.hidden = !ready;
  accountPill.classList.toggle("signed-in", Boolean(user));
  $("diamond-account-name").textContent = user ? user.name : "Sign in";
  $("diamond-avatar").textContent = user ? user.name[0].toUpperCase() : "";
}

accountPill.addEventListener("click", async () => {
  const { user } = await MinimalistAccount.get();
  if (!user) {
    MinimalistAccount.openModal({ onDone: () => loadDiamond() });
    return;
  }
  if (!confirm(`Sign out of ${user.name}?`)) return;
  try {
    await MinimalistAccount.logOut();
  } catch (err) {
    showMessage(err.message);
  }
  loadDiamond();
});

diamondGet.addEventListener("click", async () => {
  diamondGet.disabled = true;
  diamondNote.textContent = "Opening…";
  try {
    // Stripe's checkout page can't run inside a Desktop window.
    const { url } = await postJson("/api/diamond/checkout");
    if (EMBED) window.top.location.href = url;
    else location.href = url;
  } catch (err) {
    diamondNote.textContent = err.message;
    diamondGet.disabled = false;
  }
});

$("diamond-billing").addEventListener("click", async (e) => {
  const button = e.currentTarget;
  button.disabled = true;
  try {
    location.href = (await postJson("/api/diamond/billing")).url;
  } catch (err) {
    showMessage(err.message);
    button.disabled = false;
  }
});

$("diamond-restore").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = $("diamond-code").value.trim();
  if (!code) return;
  try {
    await postJson("/api/diamond/restore", { code });
    location.href = "/desktop";
  } catch (err) {
    showMessage(err.message);
  }
});

/* ---------- Keyboard ---------- */

document.addEventListener("keydown", (e) => {
  // In a Desktop window, Ctrl K opens the Desktop's search.
  if (EMBED && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    tellDesktop("launcher");
    return;
  }
  if (e.key === "Escape") closeDock();
  if (e.key !== "/" || e.target.closest?.("input, textarea")) return;
  const field = {
    browse: !results.hidden ? resultsInput : !browser.hidden ? barInput : homeInput,
    games: gamesFilter,
    watch: watchInput,
    ai: chatInput,
  }[currentView];
  if (!field) return;
  e.preventDefault();
  field.focus();
});

/* ---------- Start ---------- */

// When a new version of Minimalist goes live, its service worker takes over
// this page. Offer a reload, so an open tab isn't left running old code.
if (navigator.serviceWorker?.controller) {
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    showMessage("Minimalist was updated.", { hint: "Tap to reload", onTap: () => location.reload() });
  });
}

// A search can arrive in the address, like /?q=volcanoes.
const startQuery = new URLSearchParams(location.search).get("q");
showView(location.hash.slice(1));
if (startQuery) submit(startQuery);
// Start the proxy in the background so the first page loads fast.
whenReady().catch(() => {});
