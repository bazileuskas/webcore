"use strict";

// Diamond's wallpapers. Every one is drawn here with gradients and code (no
// pictures), into #wallpaper behind the Desktop. Wallpapers.show(id) swaps
// them; animated ones stop when the tab is hidden or motion is turned off.
window.Wallpapers = (() => {
  const host = document.getElementById("wallpaper");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  // Still when motion is off, or when a full-screen window hides the wallpaper.
  const moving = () => {
    const root = document.documentElement.dataset;
    return !reduced.matches && root.motion !== "off" && root.covered === undefined;
  };
  let stop = () => {};
  let photoUrl = null;

  const div = (className, parent = host) => {
    const node = document.createElement("div");
    node.className = className;
    parent.append(node);
    return node;
  };

  // A full-screen canvas that calls draw(ctx, w, h, time) about 30 times a
  // second while it should be moving, and once when it shouldn't.
  function canvasLoop(setup, draw) {
    const canvas = document.createElement("canvas");
    canvas.className = "wp-canvas";
    host.append(canvas);
    const ctx = canvas.getContext("2d");
    let w = 0;
    let h = 0;
    let frame = 0;
    let last = 0;
    let state = null;
    const size = () => {
      const ratio = Math.min(devicePixelRatio || 1, 1.5);
      w = innerWidth;
      h = innerHeight;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      state = setup(w, h);
      draw(ctx, w, h, performance.now(), state);
    };
    const tick = (time) => {
      frame = 0;
      if (document.hidden || !moving()) return;
      if (time - last > 30) {
        last = time;
        draw(ctx, w, h, time, state);
      }
      frame = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!frame && moving() && !document.hidden) frame = requestAnimationFrame(tick);
    };
    size();
    wake();
    addEventListener("resize", size);
    document.addEventListener("visibilitychange", wake);
    addEventListener("wallpaper-motion", wake);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("resize", size);
      document.removeEventListener("visibilitychange", wake);
      removeEventListener("wallpaper-motion", wake);
    };
  }

  const random = (min, max) => min + Math.random() * (max - min);

  /* ---------- Ember: a red moon in drifting smoke, with sparks ---------- */

  function ember() {
    const scene = div("wp-ember");
    for (let i = 1; i <= 5; i++) div(`smoke s${i}`, scene);
    div("moon", scene);
    div("haze", scene);
    const sparks = canvasLoop(
      (w, h) => Array.from({ length: Math.round((w * h) / 26000) }, () => ({
        x: random(0, w), y: random(0, h), r: random(0.6, 2), speed: random(0.25, 0.9), drift: random(0, Math.PI * 2), life: random(0, 1),
      })),
      (ctx, w, h, time, list) => {
        ctx.clearRect(0, 0, w, h);
        ctx.globalCompositeOperation = "lighter";
        for (const spark of list) {
          spark.y -= spark.speed;
          spark.x += Math.sin(time / 1400 + spark.drift) * 0.35;
          spark.life += 0.004;
          if (spark.y < -10 || spark.life > 1) Object.assign(spark, { y: h + 10, x: random(0, w), life: 0 });
          const glow = Math.sin(spark.life * Math.PI) * (0.6 + 0.4 * Math.sin(time / 180 + spark.drift));
          ctx.fillStyle = `rgba(255, ${120 + spark.r * 40}, 60, ${glow * 0.9})`;
          ctx.beginPath();
          ctx.arc(spark.x, spark.y, spark.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalCompositeOperation = "source-over";
      },
    );
    div("grain", scene);
    return sparks;
  }

  /* ---------- Aurora: northern lights over dark mountains ---------- */

  function aurora() {
    const scene = div("wp-aurora");
    div("stars", scene);
    for (let i = 1; i <= 3; i++) div(`ribbon r${i}`, scene);
    const hills = div("hills", scene);
    hills.innerHTML = `<svg viewBox="0 0 1440 320" preserveAspectRatio="none"><path d="M0 230 L120 170 L210 210 L330 120 L450 200 L560 150 L700 230 L820 140 L930 190 L1060 110 L1180 200 L1300 160 L1440 220 V320 H0Z" fill="#050b18"/><path d="M0 270 L160 220 L300 260 L430 210 L600 270 L760 225 L900 265 L1080 215 L1240 260 L1440 230 V320 H0Z" fill="#02060f"/></svg>`;
    div("grain", scene);
    return () => {};
  }

  /* ---------- Synthwave: neon sun, mountains and a rolling grid ---------- */

  function synthwave() {
    host.append(Object.assign(document.createElement("div"), { className: "wp-synth" }));
    return canvasLoop(
      (w, h) => {
        const horizon = h * 0.6;
        const r = Math.min(w, h) * 0.2;
        // The sun, drawn once, with stripes cut out of its bottom half.
        const sun = document.createElement("canvas");
        sun.width = sun.height = Math.ceil(r * 2);
        const s = sun.getContext("2d");
        const fill = s.createLinearGradient(0, 0, 0, r * 2);
        fill.addColorStop(0, "#ffe259");
        fill.addColorStop(0.5, "#ff7a59");
        fill.addColorStop(1, "#ff2a8a");
        s.fillStyle = fill;
        s.beginPath();
        s.arc(r, r, r, 0, Math.PI * 2);
        s.fill();
        s.globalCompositeOperation = "destination-out";
        for (let i = 0; i < 7; i++) {
          const y = r * (1.05 + i * 0.14);
          s.fillRect(0, y, r * 2, 2 + i * 1.6);
        }
        const stars = Array.from({ length: 90 }, () => ({ x: random(0, w), y: random(0, horizon * 0.75), r: random(0.4, 1.3), t: random(0, 6) }));
        const ridge = (count, height, seed) => Array.from({ length: count + 1 }, (_, i) => ({
          x: (i / count) * w,
          y: horizon - Math.abs(Math.sin(i * seed) * height + Math.sin(i * seed * 2.7) * height * 0.4),
        }));
        return { horizon, r, sun, stars, far: ridge(18, h * 0.09, 1.7), near: ridge(11, h * 0.06, 2.3) };
      },
      (ctx, w, h, time, { horizon, r, sun, stars, far, near }) => {
        const sky = ctx.createLinearGradient(0, 0, 0, horizon);
        sky.addColorStop(0, "#090018");
        sky.addColorStop(0.55, "#2b0a4f");
        sky.addColorStop(1, "#b0186b");
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, horizon);
        for (const star of stars) {
          ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(time / 900 + star.t));
          ctx.fillStyle = "#fff";
          ctx.fillRect(star.x, star.y, star.r, star.r);
        }
        ctx.globalAlpha = 1;
        ctx.shadowColor = "#ff2a8a";
        ctx.shadowBlur = 60;
        ctx.drawImage(sun, w / 2 - r, horizon - r * 1.35);
        ctx.shadowBlur = 0;
        for (const [points, color, edge] of [[far, "#1d0636", "#ff2a8a"], [near, "#12031f", "#a855f7"]]) {
          ctx.beginPath();
          ctx.moveTo(0, horizon);
          for (const point of points) ctx.lineTo(point.x, point.y);
          ctx.lineTo(w, horizon);
          ctx.closePath();
          ctx.fillStyle = color;
          ctx.fill();
          ctx.strokeStyle = edge;
          ctx.lineWidth = 1.2;
          ctx.shadowColor = edge;
          ctx.shadowBlur = 10;
          ctx.stroke();
          ctx.shadowBlur = 0;
        }
        const ground = ctx.createLinearGradient(0, horizon, 0, h);
        ground.addColorStop(0, "#1a0330");
        ground.addColorStop(1, "#05000c");
        ctx.fillStyle = ground;
        ctx.fillRect(0, horizon, w, h - horizon);
        // The grid: lines from the middle of the horizon, and rows rolling closer.
        ctx.strokeStyle = "#ff2a8a";
        ctx.shadowColor = "#ff2a8a";
        ctx.shadowBlur = 8;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let i = -24; i <= 24; i++) {
          ctx.moveTo(w / 2 + i * 6, horizon);
          ctx.lineTo(w / 2 + i * w * 0.09, h);
        }
        const roll = (time / 1600) % 1;
        for (let i = 0; i < 18; i++) {
          const t = (i + roll) / 18;
          const y = horizon + (h - horizon) * t * t;
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
        const glow = ctx.createLinearGradient(0, horizon - 30, 0, horizon + 40);
        glow.addColorStop(0, "rgba(255,42,138,0)");
        glow.addColorStop(0.5, "rgba(255,42,138,0.45)");
        glow.addColorStop(1, "rgba(255,42,138,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, horizon - 30, w, 70);
      },
    );
  }

  /* ---------- Galaxy: stars that drift, twinkle and follow the mouse ---------- */

  function galaxy() {
    div("wp-galaxy");
    let mx = 0;
    let my = 0;
    const follow = (e) => {
      mx = e.clientX / innerWidth - 0.5;
      my = e.clientY / innerHeight - 0.5;
    };
    addEventListener("pointermove", follow, { passive: true });
    const stopLoop = canvasLoop(
      (w, h) => ({
        layers: [0.2, 0.5, 1].map((depth) => Array.from({ length: Math.round((w * h) / (9000 / depth) / 3) }, () => ({
          x: random(0, w), y: random(0, h), r: random(0.4, 1.1) + depth * 0.8, t: random(0, 6), hue: random(190, 330),
        })).map((star) => ({ ...star, depth }))),
        shooting: null,
        nextShot: performance.now() + random(2500, 6000),
        px: 0,
        py: 0,
      }),
      (ctx, w, h, time, state) => {
        ctx.clearRect(0, 0, w, h);
        state.px += (mx - state.px) * 0.05;
        state.py += (my - state.py) * 0.05;
        for (const layer of state.layers) {
          for (const star of layer) {
            star.x -= 0.03 * star.depth;
            if (star.x < -5) star.x = w + 5;
            const x = star.x - state.px * 40 * star.depth;
            const y = star.y - state.py * 40 * star.depth;
            ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(time / (700 + star.depth * 500) + star.t));
            ctx.fillStyle = star.depth === 1 ? `hsl(${star.hue} 90% 85%)` : "#fff";
            ctx.beginPath();
            ctx.arc(x, y, star.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
        if (!state.shooting && time > state.nextShot) {
          state.shooting = { x: random(w * 0.2, w), y: random(0, h * 0.4), life: 0 };
        }
        const shot = state.shooting;
        if (shot) {
          shot.life += 0.025;
          const x = shot.x - shot.life * w * 0.35;
          const y = shot.y + shot.life * h * 0.2;
          const tail = ctx.createLinearGradient(x, y, x + 140, y - 80);
          tail.addColorStop(0, `rgba(255,255,255,${1 - shot.life})`);
          tail.addColorStop(1, "rgba(255,255,255,0)");
          ctx.strokeStyle = tail;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 140, y - 80);
          ctx.stroke();
          if (shot.life >= 1) {
            state.shooting = null;
            state.nextShot = time + random(4000, 9000);
          }
        }
      },
    );
    return () => {
      stopLoop();
      removeEventListener("pointermove", follow);
    };
  }

  /* ---------- Ocean: waves under a twilight sky ---------- */

  function ocean() {
    const scene = div("wp-ocean");
    div("glow", scene);
    div("moon", scene);
    div("shine", scene);
    const wave = (d) => `<svg viewBox="0 0 1440 200" preserveAspectRatio="none"><path d="${d}"/></svg>`;
    // Gentle swells that line up end to end, so they can roll forever.
    const shapes = [
      "M0 30 C 180 18 360 42 540 30 S 900 18 1080 30 S 1260 42 1440 30 V200 H0Z",
      "M0 30 C 240 14 480 46 720 30 S 1200 14 1440 30 V200 H0Z",
      "M0 30 C 160 44 320 16 480 30 S 800 44 960 30 S 1280 16 1440 30 V200 H0Z",
      "M0 30 C 200 18 400 42 600 30 S 1000 18 1200 30 S 1360 40 1440 30 V200 H0Z",
    ];
    shapes.forEach((d, i) => {
      const layer = div(`wave w${i + 1}`, scene);
      layer.innerHTML = wave(d) + wave(d);
    });
    div("grain", scene);
    return () => {};
  }

  /* ---------- Liquid: big soft colors melting into each other ---------- */

  function liquid() {
    const scene = div("wp-liquid");
    for (let i = 1; i <= 5; i++) div(`blob b${i}`, scene);
    div("grain", scene);
    return () => {};
  }

  /* ---------- Your picture ---------- */

  // Pictures stay on this device, in the browser's own storage.
  function photoDb() {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open("minimalist-diamond", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("files");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
  }

  async function savePhoto(file) {
    const db = await photoDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("files", "readwrite");
      tx.objectStore("files").put(file, "wallpaper");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  async function loadPhoto() {
    try {
      const db = await photoDb();
      return await new Promise((resolve) => {
        const get = db.transaction("files").objectStore("files").get("wallpaper");
        get.onsuccess = () => resolve(get.result ?? null);
        get.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  function photo() {
    const scene = div("wp-photo");
    loadPhoto().then((file) => {
      if (!file) return;
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      photoUrl = URL.createObjectURL(file);
      scene.style.backgroundImage = `url("${photoUrl}")`;
    });
    return () => {};
  }

  /* ---------- The list ---------- */

  const LIST = [
    { id: "ember", name: "Ember", make: ember, preview: "radial-gradient(circle at 68% 34%, #ffd0a0 0 7%, #ff6a3d 12%, transparent 22%), radial-gradient(ellipse at 35% 35%, #b3122e, transparent 60%), radial-gradient(ellipse at 75% 85%, #6d0a1c, transparent 60%), #070304" },
    { id: "aurora", name: "Aurora", make: aurora, preview: "linear-gradient(170deg, transparent 30%, #22d3ee55 42%, #34d39977 50%, #a78bfa55 60%, transparent 70%), linear-gradient(#020617, #0b1a3a 70%, #050b18 71%)" },
    { id: "synthwave", name: "Synthwave", make: synthwave, preview: "radial-gradient(circle at 50% 52%, #ffe259 0 12%, #ff2a8a 20%, transparent 21%), repeating-linear-gradient(#ff2a8a 0 1px, transparent 1px 12%) 0 62% / 100% 40% no-repeat, linear-gradient(#090018, #2b0a4f 45%, #b0186b 60%, #1a0330 60.5%, #05000c)" },
    { id: "galaxy", name: "Galaxy", make: galaxy, preview: "radial-gradient(1px 1px at 20% 30%, #fff, transparent), radial-gradient(1px 1px at 70% 60%, #fff, transparent), radial-gradient(1.5px 1.5px at 45% 80%, #fff, transparent), radial-gradient(ellipse at 30% 40%, #6d28d955, transparent 60%), radial-gradient(ellipse at 75% 65%, #db277744, transparent 55%), #03010d" },
    { id: "ocean", name: "Ocean", make: ocean, preview: "radial-gradient(circle at 70% 30%, #fff7e0 0 6%, transparent 7%), linear-gradient(#0f172a, #312e81 40%, #f472b6 58%, #0e3a5a 60%, #06223a)" },
    { id: "liquid", name: "Liquid", make: liquid, preview: "radial-gradient(circle at 25% 30%, #7c3aed, transparent 50%), radial-gradient(circle at 75% 35%, #06b6d4, transparent 50%), radial-gradient(circle at 40% 80%, #f43f5e, transparent 50%), radial-gradient(circle at 85% 85%, #f59e0b, transparent 45%), #0a0a14" },
    { id: "dots", name: "Dots", make: () => () => {}, preview: "radial-gradient(circle, #a8a29e 1px, transparent 1.4px) 0 0 / 8px 8px, #1c1917" },
    { id: "plain", name: "Plain", make: () => () => {}, preview: "linear-gradient(135deg, #e7e5e4, #a8a29e)" },
    { id: "photo", name: "Your picture", make: photo, preview: "linear-gradient(135deg, #334155, #64748b)" },
  ];

  function show(id) {
    stop();
    host.replaceChildren();
    const wallpaper = LIST.find((item) => item.id === id) ?? LIST[0];
    document.documentElement.dataset.wallpaper = wallpaper.id;
    stop = wallpaper.make() ?? (() => {});
  }

  return {
    list: LIST,
    show,
    savePhoto,
    photo: loadPhoto,
    motionChanged: () => dispatchEvent(new Event("wallpaper-motion")),
  };
})();
