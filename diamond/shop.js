"use strict";
/*global APPS*/

// The Shop, a Diamond app: get programs and web apps for this visit.
//
// Getting a program downloads its code (diamond/programs/<id>.js) into this
// page and runs it; it then shows on the Desktop, the dock and the Start
// menu like any other app. Nothing is saved: it lives only in this page's
// memory, so refreshing the page, or leaving Minimalist and coming back,
// removes it. Web apps open a site through the proxy in their own window.
//
// desktop.js calls ShopApp.start(kit) once and ShopApp.build(body, win) for
// the window. Program files call Programs.add({ id, build, css }).

window.ShopApp = (() => {
  let kit;
  const views = new Set(); // Shop windows to redraw when something changes

  /* ---------- What's in the Shop ---------- */

  const PROGRAMS = [
    {
      id: "paint", name: "Paint", category: "Create", colors: ["#fb923c", "#db2777"], size: [1000, 680],
      tagline: "Draw with brushes, shapes and fill, then save your picture.",
      icon: '<path d="M14.5 4.5l5 5-8.5 8.5H6v-5z"/><path d="M12 7l5 5"/><path d="M4 20.5h6"/>',
    },
    {
      id: "piano", name: "Piano", category: "Music", colors: ["#a78bfa", "#4c1d95"], size: [900, 420],
      tagline: "Play with the mouse or the keyboard, pick a sound and record a tune.",
      icon: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M8 5v14M12 5v14M16 5v14"/><path d="M8 5v8M12 5v8" stroke-width="3.4"/>',
    },
    {
      id: "typing", name: "Typing Test", category: "Study", colors: ["#5eead4", "#0f766e"], size: [860, 520],
      tagline: "How fast can you type? Words per minute and accuracy.",
      icon: '<rect x="2.5" y="6" width="19" height="12" rx="3"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8"/>',
    },
    {
      id: "converter", name: "Converter", category: "Study", colors: ["#93c5fd", "#1d4ed8"], size: [560, 520],
      tagline: "Length, weight, temperature, speed, area, volume, time and data.",
      icon: '<path d="M4 8h13l-3-3"/><path d="M20 16H7l3 3"/>',
    },
    {
      id: "flashcards", name: "Flashcards", category: "Study", colors: ["#fda4af", "#be123c"], size: [820, 600],
      tagline: "Make cards, flip them and learn them. Paste a list to make a deck fast.",
      icon: '<rect x="3.5" y="7" width="13" height="10" rx="2"/><path d="M8 4h10.5a2 2 0 0 1 2 2v8"/>',
    },
    {
      id: "elements", name: "Periodic Table", category: "Study", colors: ["#86efac", "#15803d"], size: [1080, 660],
      tagline: "All 118 elements. Click one to see its mass, group and more.",
      icon: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M15.5 17.5h4M17.5 15.5v4"/>',
    },
    {
      id: "stopwatch", name: "Stopwatch", category: "Tools", colors: ["#fcd34d", "#b45309"], size: [420, 540],
      tagline: "Time anything to the hundredth of a second, with laps.",
      icon: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5l3-3"/><path d="M10 2.5h4"/><path d="M12 2.5V6"/>',
    },
    {
      id: "random", name: "Dice & Picker", category: "Tools", colors: ["#f9a8d4", "#9d174d"], size: [620, 560],
      tagline: "Roll dice, flip a coin, pick a number or a name, or make teams.",
      icon: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="15" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="9" cy="15" r="1.2"/>',
    },
  ];

  // More sites than the Apps page has.
  const EXTRA_SITES = [
    { name: "Excalidraw", url: "https://excalidraw.com", domain: "excalidraw.com" },
    { name: "GeoGebra", url: "https://www.geogebra.org/calculator", domain: "geogebra.org" },
    { name: "Chrome Music Lab", url: "https://musiclab.chromeexperiments.com/Experiments", domain: "musiclab.chromeexperiments.com" },
    { name: "PhET Simulations", url: "https://phet.colorado.edu/en/simulations/browse?type=html", domain: "phet.colorado.edu" },
  ];
  const SITE_INFO = {
    Excalidraw: ["Create", "A whiteboard for sketching diagrams by hand."],
    GeoGebra: ["Study", "Graphs, geometry and algebra."],
    "Chrome Music Lab": ["Music", "Make music with fun experiments."],
    "PhET Simulations": ["Study", "Science and maths simulations to play with."],
    Desmos: ["Study", "A graphing calculator."],
    "Wolfram Alpha": ["Study", "Answers to maths and science questions."],
    "Khan Academy": ["Study", "Free lessons and practice."],
    Quizlet: ["Study", "Flashcards and study sets."],
    Duolingo: ["Study", "Learn a language a little every day."],
    Wikipedia: ["Study", "The free encyclopedia."],
    "Google Translate": ["Study", "Translate words and sentences."],
    Photopea: ["Create", "A photo editor, like Photoshop."],
    Canva: ["Create", "Posters, slides and designs."],
    Scratch: ["Create", "Make games and stories with code blocks."],
    Replit: ["Create", "Write and run code."],
    GitHub: ["Create", "Code and projects."],
    "Google Docs": ["Create", "Documents."],
    "Google Drive": ["Create", "Your files."],
    Spotify: ["Music", "Music and podcasts."],
    "YouTube Music": ["Music", "Songs and playlists."],
    SoundCloud: ["Music", "Music from artists and creators."],
  };
  const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const SITES = [...EXTRA_SITES, ...(typeof APPS === "undefined" ? [] : APPS)].map((site) => ({
    id: `web-${slug(site.name)}`,
    name: site.name,
    url: site.url,
    domain: site.domain,
    category: SITE_INFO[site.name]?.[0] ?? "Social",
    tagline: SITE_INFO[site.name]?.[1] ?? `Opens ${site.domain} in its own window.`,
    image: `/api/icon/${site.domain}`,
  }));

  const ALL = [...PROGRAMS.map((p) => ({ ...p, kind: "program" })), ...SITES.map((s) => ({ ...s, kind: "web" }))];
  const BY_ID = Object.fromEntries(ALL.map((item) => [item.id, item]));

  /* ---------- Getting and removing ---------- */

  // id → { state: "getting" | "got", progress (0 to 1), bytes, abort }
  const got = new Map();

  // Program files call Programs.add() when they run.
  const waiting = new Map();
  const loaded = new Map(); // id → { build, css, script, style }
  window.Programs = {
    add(program) {
      if (!program || !waiting.has(program.id)) return;
      waiting.get(program.id)(program);
      waiting.delete(program.id);
    },
  };

  const changed = () => {
    for (const view of views) view.paint();
  };

  // Downloads a program with a real progress bar. The bar never runs ahead
  // of the download, but takes at least a moment so you can see it.
  async function download(item, entry) {
    const started = performance.now();
    const res = await fetch(`/diamond/programs/${item.id}.js`, { cache: "no-store", signal: entry.abort.signal });
    if (!res.ok) throw new Error("The Shop couldn't download that. Try again.");
    const total = Number(res.headers.get("content-length")) || 0;
    const reader = res.body.getReader();
    const parts = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      received += value.length;
      entry.bytes = received;
      entry.progress = Math.min(total ? received / total : 0.5, (performance.now() - started) / 1200) * 0.92;
      changed();
    }
    // Let the bar catch up.
    while (performance.now() - started < 1200) {
      await new Promise((resolve) => setTimeout(resolve, 60));
      entry.progress = Math.min(1, (performance.now() - started) / 1200) * 0.92;
      changed();
    }
    return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
  }

  async function get(id) {
    const item = BY_ID[id];
    if (!item || got.has(id)) return;
    const entry = { state: "getting", progress: 0, bytes: 0, abort: new AbortController() };
    got.set(id, entry);
    changed();
    try {
      if (item.kind === "program") {
        const code = await download(item, entry);
        const ready = new Promise((resolve, reject) => {
          waiting.set(id, resolve);
          setTimeout(() => reject(new Error("That program didn't start. Try again.")), 3000);
        });
        // Runs the downloaded code. It only lives in this page.
        const script = document.createElement("script");
        script.textContent = `${code}\n//# sourceURL=shop/${id}.js`;
        document.head.append(script);
        const program = await ready;
        const style = kit.el("style", {}, program.css ?? "");
        document.head.append(style);
        loaded.set(id, { ...program, script, style });
        kit.addApp({
          id, name: item.name, size: item.size, colors: item.colors, icon: item.icon,
          build: (body, win) => program.build(body, win, kit),
        });
      } else {
        // A web app has nothing to download: its site loads when it opens.
        for (let i = 1; i <= 8; i++) {
          await new Promise((resolve) => setTimeout(resolve, 70));
          entry.progress = i / 8;
          changed();
        }
        kit.addApp({ id, name: item.name, page: "browse", url: item.url, image: item.image, size: [1040, 680], colors: ["#94a3b8", "#475569"] });
      }
      entry.state = "got";
      entry.progress = 1;
      changed();
      kit.showMessage(`${item.name} is ready. It's on your Desktop until you refresh.`, "Click to open it", () => kit.openApp(id));
    } catch (err) {
      waiting.delete(id);
      got.delete(id);
      changed();
      if (err.name !== "AbortError") kit.showMessage(err instanceof TypeError ? "Couldn't reach Minimalist. Check your internet." : err.message);
    }
  }

  function remove(id) {
    const entry = got.get(id);
    if (!entry) return;
    entry.abort.abort();
    got.delete(id);
    const program = loaded.get(id);
    if (program) {
      program.script.remove();
      program.style.remove();
      loaded.delete(id);
    }
    kit.removeApp(id);
    changed();
  }

  // Back-forward cache can bring the page back as it was: the apps you got
  // last time still go.
  addEventListener("pageshow", (e) => {
    if (e.persisted) for (const id of [...got.keys()]) remove(id);
  });

  /* ---------- The window ---------- */

  const FILTERS = [["all", "All"], ["program", "Programs"], ["web", "Web apps"]];
  const kb = (bytes) => (bytes < 1024 ? `${bytes} B` : `${Math.round(bytes / 1024)} KB`);

  function iconFor(item) {
    if (item.kind === "web") {
      const box = kit.el("span", { class: "app-tile shop-site" });
      const img = kit.el("img", { src: item.image, alt: "" });
      img.addEventListener("error", () => img.replaceWith(item.name[0]));
      box.append(img);
      return box;
    }
    return kit.el("span", { class: "app-tile", style: `--c1: ${item.colors[0]}; --c2: ${item.colors[1]}`, html: kit.svg(item.icon) });
  }

  function build(body, win) {
    const { el } = kit;
    const view = { filter: "all", query: "", win };
    const root = el("div", { class: "shop" });
    body.append(root);

    const search = el("input", { class: "shop-search", type: "search", placeholder: "Search the Shop", "aria-label": "Search the Shop" });
    search.addEventListener("input", () => {
      view.query = search.value.trim().toLowerCase();
      view.paint();
    });
    const filters = el("div", { class: "seg", role: "radiogroup", "aria-label": "Show" });
    const count = el("span", { class: "shop-count" });
    const removeAll = el("button", { type: "button", class: "btn ghost small", onclick: () => {
      for (const id of [...got.keys()]) remove(id);
    } }, "Remove all");
    const list = el("div", { class: "shop-list" });

    root.append(
      el("header", { class: "shop-head" },
        el("div", { class: "shop-title" },
          kit.tile("shop"),
          el("div", {},
            el("h2", {}, "Shop"),
            el("p", {}, "Get programs and web apps for this visit. They stay until you refresh the page or leave."))),
        el("div", { class: "shop-tools" }, search, filters, count, removeAll)),
      list);

    view.paint = () => {
      filters.replaceChildren(...FILTERS.map(([key, text]) => el("button", {
        type: "button", role: "radio", "aria-checked": String(view.filter === key),
        onclick: () => { view.filter = key; view.paint(); },
      }, text)));
      const have = [...got.values()].filter((entry) => entry.state === "got").length;
      count.textContent = have ? `${have} on your Desktop` : "";
      removeAll.hidden = !have;

      const shown = ALL.filter((item) => (view.filter === "all" || item.kind === view.filter) &&
        (!view.query || `${item.name} ${item.tagline} ${item.category}`.toLowerCase().includes(view.query)));
      const programs = shown.filter((item) => item.kind === "program");
      const sites = shown.filter((item) => item.kind === "web");
      const sections = [];
      if (programs.length) {
        sections.push(el("section", {},
          el("h3", { class: "shop-section" }, "Programs", el("span", {}, "Made for Minimalist. Downloads into the page.")),
          el("div", { class: "shop-grid big" }, ...programs.map(card))));
      }
      if (sites.length) {
        sections.push(el("section", {},
          el("h3", { class: "shop-section" }, "Web apps", el("span", {}, "Sites that open in their own window.")),
          el("div", { class: "shop-grid" }, ...sites.map(card))));
      }
      if (!sections.length) sections.push(el("p", { class: "shop-none" }, "Nothing in the Shop matches that."));
      const scroll = list.scrollTop;
      list.replaceChildren(...sections);
      list.scrollTop = scroll;
    };

    function card(item) {
      const entry = got.get(item.id);
      const button = !entry
        ? el("button", { type: "button", class: "shop-get", onclick: () => get(item.id), "aria-label": `Get ${item.name}` }, "Get")
        : entry.state === "getting"
          ? el("div", { class: "shop-progress", role: "progressbar", "aria-label": `Getting ${item.name}`, "aria-valuenow": String(Math.round(entry.progress * 100)), style: `--p: ${entry.progress}` },
            el("span", {}, item.kind === "program" && entry.bytes ? kb(entry.bytes) : "…"))
          : el("button", { type: "button", class: "shop-get open", onclick: () => kit.openApp(item.id) }, "Open");
      return el("article", { class: `shop-card${entry?.state === "got" ? " got" : ""}`, "data-id": item.id },
        iconFor(item),
        el("div", { class: "shop-info" },
          el("h4", {}, item.name),
          el("p", {}, item.tagline),
          el("span", { class: "shop-meta" }, item.category, entry?.state === "got"
            ? el("button", { type: "button", class: "shop-remove", onclick: () => remove(item.id) }, "Remove")
            : "")),
        button);
    }

    views.add(view);
    win.cleanup.push(() => views.delete(view));
    view.paint();
    if (win.options?.show) reuse(win, win.options);
  }

  // The Start menu sent someone to an item.
  function reuse(win, options) {
    const view = [...views].find((v) => v.win === win);
    if (!view || !options.show) return;
    view.filter = "all";
    view.query = "";
    view.paint();
    const target = win.body.querySelector(`[data-id="${CSS.escape(options.show)}"]`);
    target?.scrollIntoView({ block: "center" });
    target?.classList.add("flash");
    setTimeout(() => target?.classList.remove("flash"), 1200);
  }

  // For the Start menu: Shop items that match and aren't on the Desktop yet.
  function search(words) {
    if (!words) return [];
    return ALL.filter((item) => !got.has(item.id) && item.name.toLowerCase().includes(words)).slice(0, 3);
  }

  function start(desktopKit) {
    kit = desktopKit;
  }

  return { start, build, reuse, search };
})();
