"use strict";
/*global Voice*/

// Bananapad, a Diamond app: describe a picture, pick its shape and style, and
// Gemini's image model ("Nano Banana") makes it, for studying or a creative
// project. Then change it ("make it night time"), download it, copy it, or
// use it as the wallpaper. Pictures are kept on this device (IndexedDB).
//
// desktop.js calls BananaPad.start(kit) once, BananaPad.build(body, win) for
// the window, and BananaPad.reuse(win, { prompt, style }) when something (like
// Study's "Make a picture of this") opens it with an idea. The server side is
// src/pictures.js (POST /api/pictures).

window.BananaPad = (() => {
  let kit;
  let ui = null;

  const SHAPES = [
    ["1:1", "Square"], ["16:9", "Wide"], ["9:16", "Tall"], ["4:3", "Landscape"],
    ["3:4", "Portrait"], ["3:2", "Photo"], ["2:3", "Poster"], ["21:9", "Banner"],
  ];
  const STYLES = [
    ["any", "Any"], ["photo", "Photo"], ["drawing", "Drawing"], ["cartoon", "Cartoon"], ["anime", "Anime"],
    ["pixel", "Pixel art"], ["watercolor", "Watercolor"], ["3d", "3D"], ["diagram", "Diagram"], ["sticker", "Sticker"],
  ];
  const IDEAS = [
    ["A volcano cut in half, showing the magma chamber, with labels", "diagram", "16:9"],
    ["A cozy library inside a giant tree at night", "pixel", "16:9"],
    ["The water cycle over mountains and the sea", "diagram", "4:3"],
    ["A friendly robot teaching maths to cats", "cartoon", "1:1"],
    ["A Roman street market 2000 years ago", "watercolor", "3:2"],
    ["A banana astronaut floating past Saturn", "3d", "9:16"],
  ];
  const WAITING = ["Peeling the banana…", "Sketching…", "Mixing the colors…", "Adding the details…", "Nearly there…"];
  const KEEP = 40;

  const ICON = {
    banana: '<path d="M5 17.5c4.5 2.5 11 1 14-5.5.6-1.4.9-3 .9-4.5"/><path d="M5 17.5c3.5.5 9-1.5 11.5-7 .6-1.4.9-2.5.9-3.5"/><path d="M19.6 6.2l.8-2.2"/><path d="M5 17.5l-1 1.5"/>',
    download: '<path d="M12 4v11"/><path d="m7 10.5 5 5 5-5"/><path d="M5 20h14"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    wall: '<rect x="3" y="4" width="18" height="13" rx="2.5"/><path d="M8 21h8"/><path d="M12 17v4"/>',
    change: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    trash: '<path d="M5 7h14"/><path d="M10 7V5h4v2"/><path d="M7 7l1 12h8l1-12"/>',
    spark: '<path d="M12 3.5l1.9 4.6 4.6 1.9-4.6 1.9L12 16.5l-1.9-4.6L5.5 10l4.6-1.9z"/>',
  };
  const icon = (name) => kit.el("span", { class: "bp-icon", html: kit.svg(ICON[name]) });

  /* ---------- Pictures on this device ---------- */

  let dbPromise = null;
  function db() {
    dbPromise ??= new Promise((resolve, reject) => {
      const open = indexedDB.open("minimalist-bananapad", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("pictures", { keyPath: "id" });
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    return dbPromise;
  }

  async function run(mode, action) {
    const base = await db();
    return new Promise((resolve, reject) => {
      const tx = base.transaction("pictures", mode);
      const request = action(tx.objectStore("pictures"));
      tx.oncomplete = () => resolve(request?.result);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function allPictures() {
    try {
      const list = await run("readonly", (shelf) => shelf.getAll());
      return list.filter((p) => p?.blob instanceof Blob).sort((a, b) => b.at - a.at);
    } catch {
      return [];
    }
  }

  async function keepPicture(picture) {
    await run("readwrite", (shelf) => shelf.put(picture));
    const list = await allPictures();
    for (const old of list.slice(KEEP)) await run("readwrite", (shelf) => shelf.delete(old.id));
  }

  /* ---------- Talking to the server ---------- */

  async function call(body) {
    const res = await fetch("/api/pictures", {
      method: body ? "POST" : "GET",
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Something went wrong. Try again in a moment.");
    return data;
  }

  const toBlob = (data, type) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    return new Blob([bytes], { type });
  };

  const toBase64 = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

  /* ---------- The window ---------- */

  function build(body, win) {
    const { el } = kit;
    const options = win.options ?? {};
    ui = {
      win,
      shape: "1:1",
      style: options.style && STYLES.some(([key]) => key === options.style) ? options.style : "any",
      current: null, // the picture showing
      changing: false, // "change this picture" mode
      busy: false,
      urls: new Set(),
      left: null,
      ready: true,
    };
    const root = el("div", { class: "bp" });
    body.append(root);
    ui.root = root;

    ui.prompt = el("textarea", { class: "bp-prompt", maxlength: "1000", rows: "4", placeholder: "Describe your picture… e.g. a labeled diagram of a plant cell", "aria-label": "Describe your picture" });
    ui.prompt.value = options.prompt ?? "";
    ui.prompt.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) make();
    });
    const mic = Voice.attach(ui.prompt, { onMessage: kit.showMessage, label: "Say what to draw" });

    ui.shapes = el("div", { class: "bp-shapes", role: "radiogroup", "aria-label": "Shape" });
    ui.styles = el("div", { class: "bp-styles", role: "radiogroup", "aria-label": "Style" });
    ui.makeButton = el("button", { type: "button", class: "btn bp-make", onclick: make });
    ui.leftNote = el("p", { class: "bp-left" });
    ui.modeNote = el("div", { class: "bp-mode", hidden: true },
      el("span", {}, "Changing the picture on the right."),
      el("button", { type: "button", class: "bp-link", onclick: () => setChanging(false) }, "Make a new one instead"));
    const ideas = el("div", { class: "bp-ideas" }, ...IDEAS.map(([text, style, shape]) =>
      el("button", { type: "button", class: "chip", onclick: () => {
        setChanging(false);
        ui.prompt.value = text;
        ui.style = style;
        ui.shape = shape;
        paintChoices();
        ui.prompt.focus();
      } }, text)));

    const controls = el("section", { class: "bp-controls" },
      el("header", { class: "bp-title" }, kit.tile("bananapad"), el("div", {}, el("h2", {}, "Bananapad"), el("p", {}, "Write it, get a picture."))),
      ui.modeNote,
      el("div", { class: "bp-prompt-row" }, ui.prompt, mic ?? ""),
      el("p", { class: "bp-label" }, "Shape"), ui.shapes,
      el("p", { class: "bp-label bp-style-label" }, "Style"), ui.styles,
      ui.makeButton, ui.leftNote,
      el("details", { class: "bp-ideas-box" }, el("summary", {}, "Need an idea?"), ideas));

    ui.stage = el("div", { class: "bp-stage" });
    ui.actions = el("div", { class: "bp-actions" });
    ui.caption = el("p", { class: "bp-caption" });
    ui.gallery = el("div", { class: "bp-gallery", "aria-label": "Your pictures" });
    root.append(controls, el("section", { class: "bp-view" }, ui.stage, ui.caption, ui.actions, ui.gallery));

    win.cleanup.push(() => {
      for (const url of ui?.urls ?? []) URL.revokeObjectURL(url);
      ui = null;
    });

    paintChoices();
    paintMake();
    showEmpty();
    paintGallery();
    call().then((status) => {
      if (!ui) return;
      ui.ready = status.ready;
      ui.left = status.left;
      paintMake();
    }).catch(() => {});
  }

  // Study (or anything else) opened Bananapad with an idea.
  function reuse(win, options = {}) {
    if (!ui || ui.win !== win || ui.busy) return;
    setChanging(false);
    if (options.prompt) ui.prompt.value = options.prompt;
    if (options.style && STYLES.some(([key]) => key === options.style)) ui.style = options.style;
    paintChoices();
    ui.prompt.focus();
  }

  function paintChoices() {
    const { el } = kit;
    ui.shapes.replaceChildren(...SHAPES.map(([key, name]) => {
      const [w, h] = key.split(":").map(Number);
      const scale = 22 / Math.max(w, h);
      return el("button", {
        type: "button", role: "radio", "aria-checked": String(ui.shape === key), title: `${name} (${key})`,
        onclick: () => {
          ui.shape = key;
          paintChoices();
          if (!ui.current) showEmpty();
        },
      }, el("span", { class: "bp-shape-box", style: `width: ${Math.round(w * scale)}px; height: ${Math.round(h * scale)}px` }), el("span", {}, name));
    }));
    ui.styles.replaceChildren(...STYLES.map(([key, name]) => el("button", {
      type: "button", role: "radio", class: "chip", "aria-checked": String(ui.style === key),
      onclick: () => {
        ui.style = key;
        paintChoices();
      },
    }, name)));
    // Changing a picture keeps its shape and style.
    ui.root.classList.toggle("changing", ui.changing);
  }

  function paintMake() {
    if (!ui) return;
    ui.makeButton.replaceChildren(icon(ui.changing ? "change" : "spark"), ui.busy ? "Making it…" : ui.changing ? "Change picture" : "Make picture");
    ui.makeButton.disabled = ui.busy || !ui.ready || ui.left === 0;
    ui.leftNote.textContent = !ui.ready
      ? "Bananapad isn't set up yet: it needs the studio's Gemini key on Render."
      : ui.left === null ? "" : ui.left === 0 ? "No pictures left today. More tomorrow!" : `${ui.left} ${ui.left === 1 ? "picture" : "pictures"} left today`;
  }

  function setChanging(on) {
    if (!ui) return;
    ui.changing = on && Boolean(ui.current);
    ui.modeNote.hidden = !ui.changing;
    ui.prompt.placeholder = ui.changing ? "What should change? e.g. make it night time, add a dragon" : "Describe your picture… e.g. a labeled diagram of a plant cell";
    if (ui.changing) {
      ui.prompt.value = "";
      ui.prompt.focus();
    }
    paintChoices();
    paintMake();
  }

  function frame(shape) {
    const [w, h] = shape.split(":").map(Number);
    return kit.el("div", { class: "bp-frame", style: `aspect-ratio: ${w} / ${h}` });
  }

  function showEmpty() {
    const box = frame(ui.shape);
    box.append(kit.el("div", { class: "bp-empty" }, icon("banana"), kit.el("span", {}, "Your picture shows up here")));
    ui.stage.replaceChildren(box);
    ui.caption.textContent = "";
    ui.actions.replaceChildren();
  }

  function showWaiting() {
    const box = frame(ui.changing && ui.current ? ui.current.shape : ui.shape);
    box.classList.add("waiting");
    const words = kit.el("span", {}, WAITING[0]);
    box.append(kit.el("div", { class: "bp-empty" }, icon("banana"), words));
    let n = 0;
    const timer = setInterval(() => {
      n = Math.min(n + 1, WAITING.length - 1);
      words.textContent = WAITING[n];
    }, 4000);
    ui.stage.replaceChildren(box);
    ui.actions.replaceChildren();
    return () => clearInterval(timer);
  }

  function urlFor(picture) {
    picture.url ??= URL.createObjectURL(picture.blob);
    ui.urls.add(picture.url);
    return picture.url;
  }

  function show(picture) {
    const { el } = kit;
    ui.current = picture;
    const img = el("img", { class: "bp-image", src: urlFor(picture), alt: picture.prompt });
    const box = frame(picture.shape);
    box.classList.add("has-image");
    box.append(img);
    img.addEventListener("load", () => {
      ui && ui.current === picture && (ui.caption.textContent = `${picture.prompt}  ·  ${img.naturalWidth} × ${img.naturalHeight}`);
    });
    ui.stage.replaceChildren(box);
    ui.caption.textContent = picture.prompt;
    const action = (name, text, onclick, extra = "") => el("button", { type: "button", class: `btn ghost small ${extra}`.trim(), onclick }, icon(name), text);
    ui.actions.replaceChildren(
      action("change", "Change it", () => setChanging(true)),
      action("download", "Download", () => download(picture)),
      action("copy", "Copy", () => copy(picture)),
      action("wall", "Wallpaper", () => wallpaper(picture)),
      action("trash", "", () => remove(picture), "bp-delete"));
    ui.actions.lastChild.setAttribute("aria-label", "Delete picture");
    ui.actions.lastChild.title = "Delete picture";
    paintGallery();
  }

  async function paintGallery() {
    const list = await allPictures();
    if (!ui) return;
    ui.gallery.replaceChildren(...list.map((picture) => {
      const known = ui.current?.id === picture.id ? ui.current : picture;
      return kit.el("button", {
        type: "button",
        class: `bp-thumb${ui.current?.id === picture.id ? " on" : ""}`,
        title: picture.prompt,
        "aria-label": picture.prompt,
        onclick: () => {
          setChanging(false);
          show(known);
        },
      }, kit.el("img", { src: urlFor(known), alt: "" }));
    }));
    ui.gallery.hidden = !list.length;
  }

  /* ---------- Making ---------- */

  async function make() {
    if (!ui || ui.busy) return;
    const words = ui.prompt.value.trim();
    if (!words) {
      ui.prompt.focus();
      return kit.showMessage(ui.changing ? "Write what should change." : "Write what the picture should show.");
    }
    Voice.stopAll();
    const changing = ui.changing && ui.current;
    const base = changing ? ui.current : null;
    const request = {
      prompt: words,
      shape: base ? base.shape : ui.shape,
      style: base ? base.style : ui.style,
    };
    ui.busy = true;
    paintMake();
    const stopWaiting = showWaiting();
    try {
      if (base) request.edit = { data: await toBase64(base.blob), type: base.blob.type, sig: base.sig };
      const result = await call(request);
      const picture = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        prompt: base ? `${base.prompt} → ${words}` : words,
        shape: request.shape,
        style: request.style,
        at: Date.now(),
        sig: result.sig,
        blob: toBlob(result.data, result.type),
      };
      await keepPicture(picture).catch(() => kit.showMessage("Couldn't save the picture on this device, so download it to keep it."));
      if (!ui) return;
      ui.left = result.left;
      ui.prompt.value = base ? "" : ui.prompt.value;
      show(picture);
    } catch (err) {
      if (!ui) return;
      kit.showMessage(err instanceof TypeError ? "Couldn't reach Minimalist. Check your internet and try again." : err.message);
      if (ui.current) show(ui.current);
      else showEmpty();
    } finally {
      stopWaiting();
      if (ui) {
        ui.busy = false;
        paintMake();
      }
    }
  }

  /* ---------- Using a picture ---------- */

  const fileName = (picture) => {
    const words = picture.prompt.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "picture";
    const ext = picture.blob.type === "image/jpeg" ? "jpg" : picture.blob.type === "image/webp" ? "webp" : "png";
    return `bananapad-${words}.${ext}`;
  };

  function download(picture) {
    const link = kit.el("a", { href: urlFor(picture), download: fileName(picture) });
    document.body.append(link);
    link.click();
    link.remove();
  }

  // Clipboards only take PNG, so other pictures are turned into one first.
  async function copy(picture) {
    try {
      let blob = picture.blob;
      if (blob.type !== "image/png") {
        const bitmap = await createImageBitmap(blob);
        const canvas = kit.el("canvas", { width: bitmap.width, height: bitmap.height });
        canvas.getContext("2d").drawImage(bitmap, 0, 0);
        blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      kit.showMessage("Copied! Paste it into your doc or slides.");
    } catch {
      kit.showMessage("This browser won't copy pictures. Use Download instead.");
    }
  }

  async function wallpaper(picture) {
    try {
      await kit.setWallpaper(picture.blob);
      kit.showMessage("It's your wallpaper now. Change it back in Settings.");
    } catch {
      kit.showMessage("Couldn't set the wallpaper.");
    }
  }

  async function remove(picture) {
    if (!confirm("Delete this picture from this device?")) return;
    await run("readwrite", (shelf) => shelf.delete(picture.id)).catch(() => {});
    if (!ui) return;
    if (picture.url) {
      URL.revokeObjectURL(picture.url);
      ui.urls.delete(picture.url);
    }
    if (ui.current?.id === picture.id) {
      ui.current = null;
      setChanging(false);
      showEmpty();
    }
    paintGallery();
  }

  function start(desktopKit) {
    kit = desktopKit;
  }

  return { start, build, reuse };
})();
