// Paint, a Shop program: brushes, shapes, fill, undo, and saving as a PNG.
// The Shop downloads this file and runs it; it lives only in the page.
(() => {
  const W = 1280;
  const H = 800;
  const UNDO_STEPS = 12;

  const COLORS = ["#111827", "#ffffff", "#9ca3af", "#ef4444", "#f97316", "#facc15", "#22c55e", "#14b8a6", "#3b82f6", "#8b5cf6", "#ec4899", "#92400e"];
  const TOOLS = [
    ["brush", "Brush (B)", '<path d="M14.5 4.5l5 5-8.5 8.5H6v-5z"/><path d="M12 7l5 5"/>'],
    ["marker", "Highlighter (M)", '<path d="M13 17l7-7-6-6-7 7z"/><path d="M7 11l-3 9h6l3-3"/>'],
    ["eraser", "Eraser (E)", '<path d="M8 20h12"/><path d="M4.5 15.5l9-9a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8L13 19H8z"/>'],
    ["line", "Line (L)", '<path d="M5 19L19 5"/>'],
    ["rect", "Box (R)", '<rect x="4.5" y="6" width="15" height="12" rx="1.5"/>'],
    ["ellipse", "Circle (C)", '<ellipse cx="12" cy="12" rx="8" ry="6.5"/>'],
    ["fill", "Fill (F)", '<path d="M4.5 11.5l7-7 7 7-7 7z"/><path d="M19.5 15s2 2.3 2 3.5a2 2 0 0 1-4 0c0-1.2 2-3.5 2-3.5z"/>'],
  ];
  const KEYS = { b: "brush", m: "marker", e: "eraser", l: "line", r: "rect", c: "ellipse", f: "fill" };
  const ICON = {
    undo: '<path d="M9 6L4 11l5 5"/><path d="M4 11h10a5 5 0 0 1 0 10h-3"/>',
    redo: '<path d="M15 6l5 5-5 5"/><path d="M20 11H10a5 5 0 0 0 0 10h3"/>',
    clear: '<path d="M5 7h14"/><path d="M10 7V5h4v2"/><path d="M7 7l1 12h8l1-12"/>',
    save: '<path d="M12 4v11"/><path d="m7 10.5 5 5 5-5"/><path d="M5 20h14"/>',
  };

  const css = `
.pg-paint { position: absolute; inset: 0; display: flex; flex-direction: column; }
.pg-paint-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 9px 12px; border-bottom: 1px solid var(--glass-line); }
.pg-paint-group { display: flex; flex-wrap: wrap; align-items: center; gap: 3px; }
.pg-paint-tool { display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 0; border-radius: 10px; background: none; color: var(--muted); cursor: var(--cursor-click, pointer); }
.pg-paint-tool svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.pg-paint-tool:hover:not(:disabled) { background: color-mix(in srgb, var(--fg) 9%, transparent); color: var(--fg); }
.pg-paint-tool[aria-pressed="true"] { background: var(--accent); color: #fff; }
.pg-paint-tool:disabled { opacity: 0.35; cursor: default; }
.pg-paint-tool:focus-visible, .pg-paint-swatch:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.pg-paint-swatch { width: 22px; height: 22px; padding: 0; border: 2px solid color-mix(in srgb, var(--fg) 22%, transparent); border-radius: 50%; cursor: var(--cursor-click, pointer); }
.pg-paint-swatch[aria-pressed="true"] { outline: 2px solid var(--fg); outline-offset: 2px; }
.pg-paint-custom { width: 28px; height: 26px; padding: 0; border: 0; background: none; cursor: var(--cursor-click, pointer); }
.pg-paint-size { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 12px; }
.pg-paint-size input { width: 110px; accent-color: var(--accent); }
.pg-paint-dot { display: grid; place-items: center; width: 30px; height: 30px; }
.pg-paint-dot span { border-radius: 50%; background: var(--fg); }
.pg-paint-filled { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 12.5px; cursor: var(--cursor-click, pointer); }
.pg-paint-filled input { accent-color: var(--accent); }
.pg-paint-stage { display: grid; flex: 1; place-items: center; min-height: 0; padding: 14px; background: color-mix(in srgb, var(--fg) 4%, transparent); }
.pg-paint-canvas { max-width: 100%; max-height: 100%; border-radius: 6px; background: #fff; box-shadow: 0 12px 40px -14px rgb(0 0 0 / 0.7); cursor: crosshair; touch-action: none; }
.pg-paint-spacer { flex: 1; }
`;

  function rgbOf(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  Programs.add({
    id: "paint",
    css,
    build(body, win, kit) {
      const { el, svg } = kit;
      const canvas = el("canvas", { class: "pg-paint-canvas", width: W, height: H, "aria-label": "Drawing" });
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, W, H);

      let tool = "brush";
      let color = "#111827";
      let size = 8;
      let filled = false;
      const undos = [];
      const redos = [];
      const snapshot = () => ctx.getImageData(0, 0, W, H);

      function beforeChange() {
        undos.push(snapshot());
        if (undos.length > UNDO_STEPS) undos.shift();
        redos.length = 0;
        paintBar();
      }
      function undo() {
        if (!undos.length) return;
        redos.push(snapshot());
        ctx.putImageData(undos.pop(), 0, 0);
        paintBar();
      }
      function redo() {
        if (!redos.length) return;
        undos.push(snapshot());
        ctx.putImageData(redos.pop(), 0, 0);
        paintBar();
      }

      /* Drawing */

      const point = (e) => {
        const box = canvas.getBoundingClientRect();
        return { x: ((e.clientX - box.left) * W) / box.width, y: ((e.clientY - box.top) * H) / box.height };
      };

      function stroke(points, alpha = 1, paint = color) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = paint;
        ctx.fillStyle = paint;
        ctx.lineWidth = size;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        if (points.length === 1) {
          ctx.beginPath();
          ctx.arc(points[0].x, points[0].y, size / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(points[0].x, points[0].y);
          for (let i = 1; i < points.length - 1; i++) {
            const mid = { x: (points[i].x + points[i + 1].x) / 2, y: (points[i].y + points[i + 1].y) / 2 };
            ctx.quadraticCurveTo(points[i].x, points[i].y, mid.x, mid.y);
          }
          const last = points.at(-1);
          ctx.lineTo(last.x, last.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      function shape(a, b, square) {
        let w = b.x - a.x;
        let h = b.y - a.y;
        if (square) {
          const side = Math.max(Math.abs(w), Math.abs(h));
          w = Math.sign(w || 1) * side;
          h = Math.sign(h || 1) * side;
        }
        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = size;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        if (tool === "line") {
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(square ? a.x + w : b.x, square ? a.y + h : b.y);
        } else if (tool === "rect") {
          ctx.rect(a.x, a.y, w, h);
        } else {
          ctx.ellipse(a.x + w / 2, a.y + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2);
        }
        if (filled && tool !== "line") ctx.fill();
        else ctx.stroke();
        ctx.restore();
      }

      // Fills the area of one color that was clicked (a scanline flood fill).
      function fill(start) {
        const x0 = Math.floor(start.x);
        const y0 = Math.floor(start.y);
        if (x0 < 0 || y0 < 0 || x0 >= W || y0 >= H) return;
        const image = ctx.getImageData(0, 0, W, H);
        const data = new Uint32Array(image.data.buffer);
        const target = data[y0 * W + x0];
        const [r, g, b] = rgbOf(color);
        const paint = (255 << 24) | (b << 16) | (g << 8) | r;
        const tr = target & 255;
        const tg = (target >> 8) & 255;
        const tb = (target >> 16) & 255;
        if (Math.abs(tr - r) + Math.abs(tg - g) + Math.abs(tb - b) < 4) return;
        const like = (c) => Math.abs((c & 255) - tr) + Math.abs(((c >> 8) & 255) - tg) + Math.abs(((c >> 16) & 255) - tb) <= 90;
        const done = new Uint8Array(W * H);
        const stack = [x0, y0];
        while (stack.length) {
          const y = stack.pop();
          let x = stack.pop();
          let i = y * W + x;
          while (x > 0 && !done[i - 1] && like(data[i - 1])) {
            x--;
            i--;
          }
          let up = false;
          let down = false;
          while (x < W && !done[i] && like(data[i])) {
            data[i] = paint;
            done[i] = 1;
            if (y > 0) {
              const above = i - W;
              const open = !done[above] && like(data[above]);
              if (open && !up) stack.push(x, y - 1);
              up = open;
            }
            if (y < H - 1) {
              const below = i + W;
              const open = !done[below] && like(data[below]);
              if (open && !down) stack.push(x, y + 1);
              down = open;
            }
            x++;
            i++;
          }
        }
        ctx.putImageData(image, 0, 0);
      }

      canvas.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const from = point(e);
        if (tool === "fill") {
          beforeChange();
          fill(from);
          return;
        }
        try { canvas.setPointerCapture(e.pointerId); } catch {}
        beforeChange();
        const base = undos.at(-1);
        const points = [from];
        const draw = (ev) => {
          const to = point(ev);
          if (tool === "brush" || tool === "eraser") {
            points.push(to);
            // Only the newest bit, so long lines stay fast.
            stroke(points.slice(-3), 1, tool === "eraser" ? "#ffffff" : color);
          } else if (tool === "marker") {
            points.push(to);
            ctx.putImageData(base, 0, 0);
            stroke(points, 0.35);
          } else {
            ctx.putImageData(base, 0, 0);
            shape(from, to, ev.shiftKey);
          }
        };
        if (tool === "brush" || tool === "eraser") stroke(points, 1, tool === "eraser" ? "#ffffff" : color);
        if (tool === "marker") stroke(points, 0.35);
        const move = (ev) => {
          // Fast pens send several points per event; some browsers send none.
          const all = ev.getCoalescedEvents?.();
          for (const one of all?.length ? all : [ev]) draw(one);
        };
        const end = () => {
          canvas.removeEventListener("pointermove", move);
          canvas.removeEventListener("pointerup", end);
          canvas.removeEventListener("pointercancel", end);
        };
        canvas.addEventListener("pointermove", move);
        canvas.addEventListener("pointerup", end);
        canvas.addEventListener("pointercancel", end);
      });

      /* The toolbar */

      const button = (label, paths, onclick) => el("button", { type: "button", class: "pg-paint-tool", title: label, "aria-label": label, html: svg(paths), onclick });
      const tools = TOOLS.map(([key, label, paths]) => {
        const b = button(label, paths, () => { tool = key; paintBar(); });
        b.dataset.tool = key;
        return b;
      });
      const swatches = COLORS.map((hex) => {
        const b = el("button", { type: "button", class: "pg-paint-swatch", style: `background: ${hex}`, title: hex, "aria-label": `Color ${hex}`, onclick: () => { color = hex; custom.value = hex; paintBar(); } });
        b.dataset.color = hex;
        return b;
      });
      const custom = el("input", { type: "color", class: "pg-paint-custom", value: color, title: "Any color", "aria-label": "Pick any color" });
      custom.addEventListener("input", () => { color = custom.value; paintBar(); });
      const dot = el("span");
      const sizeInput = el("input", { type: "range", min: "1", max: "80", value: String(size), "aria-label": "Brush size" });
      sizeInput.addEventListener("input", () => { size = Number(sizeInput.value); paintBar(); });
      const filledBox = el("input", { type: "checkbox" });
      filledBox.addEventListener("change", () => { filled = filledBox.checked; });
      const undoButton = button("Undo (Ctrl Z)", ICON.undo, undo);
      const redoButton = button("Redo (Ctrl Y)", ICON.redo, redo);

      function paintBar() {
        for (const b of tools) b.setAttribute("aria-pressed", String(b.dataset.tool === tool));
        for (const b of swatches) b.setAttribute("aria-pressed", String(b.dataset.color === color));
        const shown = Math.max(2, Math.min(26, size / 2.4));
        Object.assign(dot.style, { width: `${shown}px`, height: `${shown}px`, background: tool === "eraser" ? "var(--muted)" : color });
        undoButton.disabled = !undos.length;
        redoButton.disabled = !redos.length;
      }

      const root = el("div", { class: "pg-paint" },
        el("div", { class: "pg-paint-bar" },
          el("div", { class: "pg-paint-group", role: "group", "aria-label": "Tools" }, ...tools),
          el("div", { class: "pg-paint-group", role: "group", "aria-label": "Colors" }, ...swatches, custom),
          el("label", { class: "pg-paint-size" }, el("span", { class: "pg-paint-dot" }, dot), sizeInput),
          el("label", { class: "pg-paint-filled", title: "Boxes and circles come out filled in" }, filledBox, "Filled"),
          el("span", { class: "pg-paint-spacer" }),
          el("div", { class: "pg-paint-group" },
            undoButton, redoButton,
            button("Clear", ICON.clear, () => {
              beforeChange();
              ctx.fillStyle = "#fff";
              ctx.fillRect(0, 0, W, H);
            }),
            button("Save as a picture", ICON.save, () => {
              canvas.toBlob((blob) => {
                const url = URL.createObjectURL(blob);
                const link = el("a", { href: url, download: "painting.png" });
                document.body.append(link);
                link.click();
                link.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }, "image/png");
            }))),
        el("div", { class: "pg-paint-stage" }, canvas));
      body.append(root);
      paintBar();

      // Shortcuts, when this window is in front.
      const onKey = (e) => {
        if (!win.el.classList.contains("active") || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
        const key = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && key === "z") {
          e.preventDefault();
          if (e.shiftKey) redo();
          else undo();
        } else if ((e.ctrlKey || e.metaKey) && key === "y") {
          e.preventDefault();
          redo();
        } else if (!e.ctrlKey && !e.metaKey && !e.altKey && KEYS[key]) {
          tool = KEYS[key];
          paintBar();
        }
      };
      document.addEventListener("keydown", onKey);
      win.cleanup.push(() => document.removeEventListener("keydown", onKey));
    },
  });
})();
