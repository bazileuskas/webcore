// Stopwatch, a Shop program: start, stop, laps (fastest in green, slowest
// in red) and reset. Space starts and stops, L takes a lap, R resets. It
// lives only in the page.
(() => {
  const css = `
.pg-sw { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; gap: 18px; padding: 26px 22px 18px; }
.pg-sw-time { font-size: clamp(44px, 15cqi, 76px); font-weight: 250; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; line-height: 1; }
.pg-sw-time small { font-size: 0.55em; color: var(--muted); }
.pg-sw-buttons { display: flex; gap: 16px; }
.pg-sw-round { width: 84px; height: 84px; border: 0; border-radius: 50%; font: inherit; font-size: 16px; font-weight: 600; cursor: var(--cursor-click, pointer); transition: transform 0.12s, filter 0.15s; }
.pg-sw-round:active { transform: scale(0.94); }
.pg-sw-round:hover { filter: brightness(1.1); }
.pg-sw-round:disabled { opacity: 0.4; cursor: default; filter: none; transform: none; }
.pg-sw-round:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.pg-sw-go { background: color-mix(in srgb, #22c55e 28%, transparent); color: #4ade80; box-shadow: inset 0 0 0 2px color-mix(in srgb, #22c55e 50%, transparent); }
.pg-sw-go.stop { background: color-mix(in srgb, #ef4444 26%, transparent); color: #f87171; box-shadow: inset 0 0 0 2px color-mix(in srgb, #ef4444 50%, transparent); }
.pg-sw-lap { background: color-mix(in srgb, var(--fg) 10%, transparent); color: var(--fg); box-shadow: inset 0 0 0 2px var(--glass-line); }
.pg-sw-laps { width: 100%; max-width: 420px; flex: 1; min-height: 0; margin: 0; padding: 0; overflow-y: auto; list-style: none; border-top: 1px solid var(--glass-line); }
.pg-sw-laps li { display: grid; grid-template-columns: 70px 1fr 1fr; gap: 8px; padding: 9px 4px; border-bottom: 1px solid var(--glass-line); font-size: 14px; font-variant-numeric: tabular-nums; }
.pg-sw-laps li span:nth-child(2) { text-align: right; }
.pg-sw-laps li span:last-child { color: var(--muted); text-align: right; }
.pg-sw-laps li.fast span:nth-child(-n+2) { color: #4ade80; }
.pg-sw-laps li.slow span:nth-child(-n+2) { color: #f87171; }
.pg-sw-tip { margin: 0; color: var(--faint); font-size: 12px; }
`;

  // 83456 ms → "01:23.45" (and hours when there are some).
  function show(ms) {
    const total = Math.floor(ms / 10);
    const cs = total % 100;
    const s = Math.floor(total / 100) % 60;
    const m = Math.floor(total / 6000) % 60;
    const h = Math.floor(total / 360000);
    const two = (n) => String(n).padStart(2, "0");
    return `${h ? `${h}:` : ""}${two(m)}:${two(s)}.${two(cs)}`;
  }

  Programs.add({
    id: "stopwatch",
    css,
    build(body, win, kit) {
      const { el } = kit;
      let running = false;
      let startedAt = 0; // performance.now() when last started
      let before = 0; // time from earlier runs
      let laps = []; // lap lengths
      let frame = 0;

      const elapsed = () => before + (running ? performance.now() - startedAt : 0);
      const time = el("div", { class: "pg-sw-time", role: "timer", "aria-label": "Time" });
      const go = el("button", { type: "button", class: "pg-sw-round pg-sw-go" });
      const lap = el("button", { type: "button", class: "pg-sw-round pg-sw-lap" });
      const list = el("ol", { class: "pg-sw-laps", "aria-label": "Laps" });

      function paintTime() {
        const text = show(elapsed());
        const dot = text.lastIndexOf(".");
        time.replaceChildren(text.slice(0, dot), el("small", {}, text.slice(dot)));
      }

      function loop() {
        paintTime();
        frame = running ? requestAnimationFrame(loop) : 0;
      }

      function paintButtons() {
        go.textContent = running ? "Stop" : elapsed() ? "Go on" : "Start";
        go.classList.toggle("stop", running);
        lap.textContent = running || !elapsed() ? "Lap" : "Reset";
        lap.disabled = !running && !elapsed();
      }

      function paintLaps() {
        const fastest = laps.length > 2 ? Math.min(...laps) : null;
        const slowest = laps.length > 2 ? Math.max(...laps) : null;
        let sum = 0;
        const rows = laps.map((length, i) => {
          sum += length;
          return el("li", { class: length === fastest ? "fast" : length === slowest ? "slow" : "" },
            el("span", {}, `Lap ${i + 1}`), el("span", {}, show(length)), el("span", {}, show(sum)));
        });
        list.replaceChildren(...rows.reverse());
      }

      function toggle() {
        if (running) {
          before = elapsed();
          running = false;
        } else {
          startedAt = performance.now();
          running = true;
          if (!frame) loop();
        }
        paintButtons();
        paintTime();
      }

      function lapOrReset() {
        if (running) {
          const done = laps.reduce((a, b) => a + b, 0);
          laps.push(elapsed() - done);
          paintLaps();
        } else {
          before = 0;
          laps = [];
          paintLaps();
          paintTime();
          paintButtons();
        }
      }

      go.addEventListener("click", toggle);
      lap.addEventListener("click", lapOrReset);
      const onKey = (e) => {
        if (!win.el.classList.contains("active") || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, textarea, button")) return;
        const key = e.key.toLowerCase();
        if (key === " ") {
          e.preventDefault();
          toggle();
        } else if (key === "l" && running) {
          lapOrReset();
        } else if (key === "r" && !running) {
          lapOrReset();
        }
      };
      document.addEventListener("keydown", onKey);
      win.cleanup.push(() => {
        document.removeEventListener("keydown", onKey);
        cancelAnimationFrame(frame);
        running = false;
      });

      body.append(el("div", { class: "pg-sw" },
        time,
        el("div", { class: "pg-sw-buttons" }, lap, go),
        list,
        el("p", { class: "pg-sw-tip" }, "Space starts and stops. L takes a lap. R resets.")));
      paintTime();
      paintButtons();
    },
  });
})();
