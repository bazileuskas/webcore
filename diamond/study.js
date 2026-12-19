"use strict";
/*global STUDY_MAP, Voice*/

// Study, a Diamond app. Say what you're learning (or drop in a worksheet,
// notes or a homework screenshot) and the AI makes a study sheet, tasks
// (practice questions and things to research) and a quiz. Check it's right,
// then study: with a timer, or on a "flight" across a dotted world map that
// lasts as long as the real flight would. While you study, do the tasks (the
// AI can check your answers) and take the quiz. Land, get a stamp in your
// passport.
//
// desktop.js calls StudyApp.start(kit) once and StudyApp.build(body, win)
// for the window. The AI parts are POST /api/study/plan and
// /api/study/check (src/study.js).

window.StudyApp = (() => {
  let el;
  let svg;
  let store;
  let showMessage;
  let chime;
  let openApp;
  // The open Study window: { win, root, map, off: [cleanups for this screen] }.
  let ui = null;

  const SUBJECTS = ["Maths", "English", "Biology", "Chemistry", "Physics", "Science", "History", "Geography", "French", "Spanish", "German", "Computing", "Business", "RE", "Other"];
  const HINTS = {
    Maths: "e.g. Simultaneous equations", English: "e.g. Persuasive writing", Biology: "e.g. Photosynthesis",
    Chemistry: "e.g. The periodic table", Physics: "e.g. Forces and motion", Science: "e.g. Cells",
    History: "e.g. The causes of World War One", Geography: "e.g. Rivers and flooding", French: "e.g. Talking about school",
    Spanish: "e.g. The past tense", German: "e.g. Numbers and time", Computing: "e.g. Binary", Business: "e.g. Marketing",
    RE: "e.g. Buddhism",
  };
  const LEVELS = [["11-13", "Ages 11–13"], ["14-16", "Ages 14–16"], ["16-18", "Ages 16–18"]];
  const LOADING = ["Reading what you sent…", "Finding the key points…", "Writing a worked example…", "Making tasks for you…", "Making quiz questions…", "Checking the answers…", "Nearly there…"];
  const KIND_NAME = { practice: "Practice", research: "Research", speaking: "Speaking" };
  const VERDICT_WORDS = { right: "Spot on! ", close: "Nearly! ", notyet: "Not yet. " };

  // Cities on the map. Codes are just short names for passport stamps.
  const PLACES = {
    Spain: [["MAD", "Madrid", 40.42, -3.7], ["BCN", "Barcelona", 41.39, 2.17], ["VLC", "Valencia", 39.47, -0.38], ["SVQ", "Seville", 37.39, -5.98], ["BIO", "Bilbao", 43.26, -2.93], ["AGP", "Málaga", 36.72, -4.42], ["PMI", "Palma", 39.57, 2.65], ["LPA", "Las Palmas", 28.12, -15.44]],
    "UK and Ireland": [["LON", "London", 51.51, -0.13], ["MAN", "Manchester", 53.48, -2.24], ["EDI", "Edinburgh", 55.95, -3.19], ["DUB", "Dublin", 53.35, -6.26]],
    Europe: [["PAR", "Paris", 48.86, 2.35], ["LIS", "Lisbon", 38.72, -9.14], ["AMS", "Amsterdam", 52.37, 4.9], ["BRU", "Brussels", 50.85, 4.35], ["BER", "Berlin", 52.52, 13.4], ["ZRH", "Zurich", 47.37, 8.54], ["MIL", "Milan", 45.46, 9.19], ["ROM", "Rome", 41.9, 12.5], ["VIE", "Vienna", 48.21, 16.37], ["PRG", "Prague", 50.08, 14.44], ["CPH", "Copenhagen", 55.68, 12.57], ["OSL", "Oslo", 59.91, 10.75], ["STO", "Stockholm", 59.33, 18.07], ["HEL", "Helsinki", 60.17, 24.94], ["WAW", "Warsaw", 52.23, 21.01], ["ATH", "Athens", 37.98, 23.73], ["IST", "Istanbul", 41.01, 28.98], ["REK", "Reykjavik", 64.15, -21.94]],
    Africa: [["RAK", "Marrakesh", 31.63, -7.99], ["CAI", "Cairo", 30.04, 31.24], ["LOS", "Lagos", 6.52, 3.38], ["NBO", "Nairobi", -1.29, 36.82], ["CPT", "Cape Town", -33.92, 18.42]],
    Asia: [["DXB", "Dubai", 25.2, 55.27], ["DEL", "Delhi", 28.61, 77.21], ["BOM", "Mumbai", 19.08, 72.88], ["BKK", "Bangkok", 13.76, 100.5], ["SIN", "Singapore", 1.35, 103.82], ["DPS", "Bali", -8.65, 115.22], ["HKG", "Hong Kong", 22.32, 114.17], ["SHA", "Shanghai", 31.23, 121.47], ["PEK", "Beijing", 39.9, 116.41], ["SEL", "Seoul", 37.57, 126.98], ["TYO", "Tokyo", 35.68, 139.69]],
    Oceania: [["SYD", "Sydney", -33.87, 151.21], ["PER", "Perth", -31.95, 115.86], ["AKL", "Auckland", -36.85, 174.76], ["HNL", "Honolulu", 21.31, -157.86]],
    "North America": [["NYC", "New York", 40.71, -74.01], ["TOR", "Toronto", 43.65, -79.38], ["CHI", "Chicago", 41.88, -87.63], ["MIA", "Miami", 25.76, -80.19], ["MEX", "Mexico City", 19.43, -99.13], ["LAX", "Los Angeles", 34.05, -118.24], ["SFO", "San Francisco", 37.77, -122.42], ["YVR", "Vancouver", 49.28, -123.12]],
    "South America": [["BOG", "Bogotá", 4.71, -74.07], ["LIM", "Lima", -12.05, -77.04], ["RIO", "Rio de Janeiro", -22.91, -43.17], ["BUE", "Buenos Aires", -34.6, -58.38], ["SCL", "Santiago", -33.45, -70.67]],
  };
  const CITIES = Object.entries(PLACES).flatMap(([region, list]) =>
    list.map(([id, name, lat, lon]) => ({ id, name, lat, lon, region })));
  const CITY = Object.fromEntries(CITIES.map((city) => [city.id, city]));

  // Map views: the edges in degrees, and which dot grid to draw.
  const VIEWS = {
    world: { w: -180, e: 180, n: 84, s: -58.5, grid: "world" },
    europe: { w: -26, e: 42, n: 66, s: 26, grid: "europe" },
  };

  // What's on screen, kept while the window is closed.
  const state = {
    screen: "start", // start, loading, check, time, map, session, arrived, quiz, tasks
    tab: "topic",
    side: "tasks", // what the panel beside the session shows: tasks, sheet or quiz
    draft: { subject: "Maths", topic: "", level: "11-13", text: "" },
    file: null, // { name, type, data, preview }
    error: "",
    noAi: false,
    fixing: false,
    plan: null,
    request: null,
    minutes: 25,
    from: null,
    to: null,
    view: "world",
    quiz: null, // { at, picked, right }
    loading: null,
  };

  /* ---------- Saved things ---------- */

  // Synced to the account: { minutes, flights, stamps: { MAD: 2 }, here, trips }.
  const EMPTY = { minutes: 0, flights: 0, stamps: {}, here: null, trips: [] };
  const stats = () => ({ ...EMPTY, ...clean(store.get("study", {})) });

  // Keeps only good values (from this device or the account).
  function clean(data) {
    if (!data || typeof data !== "object") return { ...EMPTY };
    const stamps = {};
    for (const [id, count] of Object.entries(data.stamps ?? {})) if (CITY[id] && count > 0) stamps[id] = Math.floor(count);
    const trips = (Array.isArray(data.trips) ? data.trips : []).filter((trip) => trip && typeof trip === "object").slice(0, 30)
      .map((trip) => ({
        mode: trip.mode === "fly" ? "fly" : "timer",
        from: CITY[trip.from] ? trip.from : null,
        to: CITY[trip.to] ? trip.to : null,
        minutes: Math.max(0, Math.round(Number(trip.minutes) || 0)),
        title: String(trip.title ?? "").slice(0, 80),
        landed: Boolean(trip.landed),
        score: typeof trip.score === "string" ? trip.score.slice(0, 10) : undefined,
        at: Number(trip.at) || 0,
      }));
    return {
      minutes: Math.max(0, Math.round(Number(data.minutes) || 0)),
      flights: Math.max(0, Math.round(Number(data.flights) || 0)),
      stamps,
      here: CITY[data.here] ? data.here : null,
      trips,
    };
  }

  // The study session on this device (not synced): { id, mode, from, to, km,
  // length, endAt, paused, left, done, early, studied, plan, title, level,
  // work, quizzed, score }. Saved data comes back from storage, so check its
  // shape before using it.
  const strings = (list) => Array.isArray(list) && list.every((item) => typeof item === "string");
  const goodTask = (task) => Boolean(task) && typeof task === "object" && Object.hasOwn(KIND_NAME, task.kind) &&
    ["title", "task", "hint", "answer", "search"].every((key) => typeof task[key] === "string") && Number.isFinite(task.minutes) &&
    (task.voice === undefined || typeof task.voice === "string");
  function goodPlan(plan) {
    return Boolean(plan) && typeof plan === "object" &&
      typeof plan.title === "string" && typeof plan.subject === "string" && typeof plan.summary === "string" &&
      Number.isFinite(plan.minutes) && strings(plan.points) && strings(plan.tips) &&
      typeof plan.example?.question === "string" && strings(plan.example.steps) && typeof plan.example.answer === "string" &&
      (plan.tasks === undefined || (Array.isArray(plan.tasks) && plan.tasks.every(goodTask))) &&
      Array.isArray(plan.quiz) && plan.quiz.every((item) => typeof item?.q === "string" && strings(item.options) &&
        item.options.length === 4 && Number.isInteger(item.answer) && item.answer >= 0 && item.answer < 4 && typeof item.why === "string");
  }
  // Sheets made before tasks existed have none.
  const tasksOf = (plan) => plan?.tasks ?? [];

  // What was written and done for each task: session.work = { 0: {...} }.
  function workOf(session, i) {
    const work = session?.work?.[i];
    return {
      text: typeof work?.text === "string" ? work.text : "",
      done: Boolean(work?.done),
      verdict: Object.hasOwn(VERDICT_WORDS, work?.verdict ?? "") ? work.verdict : "",
      feedback: typeof work?.feedback === "string" ? work.feedback : "",
      hint: Boolean(work?.hint),
      shown: Boolean(work?.shown),
      spoken: Boolean(work?.spoken),
    };
  }
  function saveWork(i, changes) {
    const session = getSession();
    if (!session) return null;
    const work = session.work && typeof session.work === "object" && !Array.isArray(session.work) ? session.work : {};
    work[i] = { ...workOf(session, i), ...changes };
    session.work = work;
    setSession(session);
    return session;
  }
  const tasksDone = (session) => tasksOf(session?.plan).filter((_, i) => workOf(session, i).done).length;
  function getSession() {
    const session = store.get("studySession", null);
    if (!session || typeof session !== "object") return null;
    const fly = session.mode === "fly" && CITY[session.from] && CITY[session.to];
    if (!(fly || session.mode === "timer") || ![session.length, session.endAt].every(Number.isFinite)) return null;
    if (session.plan && !goodPlan(session.plan)) session.plan = null;
    return session;
  }
  const setSession = (session) => store.raw("studySession", session ?? undefined);
  const timeLeft = (session) => (session.done ? 0 : session.paused ? session.left : Math.max(0, session.endAt - Date.now()));

  function saveDraft() {
    store.raw("studyDraft", { ...state.draft, tab: state.tab });
  }

  /* ---------- Numbers ---------- */

  const RAD = Math.PI / 180;
  const vec = (city) => [Math.cos(city.lat * RAD) * Math.cos(city.lon * RAD), Math.cos(city.lat * RAD) * Math.sin(city.lon * RAD), Math.sin(city.lat * RAD)];
  const angle = (a, b) => {
    const [x, y] = [vec(a), vec(b)];
    return Math.acos(Math.min(1, Math.max(-1, x[0] * y[0] + x[1] * y[1] + x[2] * y[2])));
  };
  const distance = (a, b) => Math.round(angle(a, b) * 6371);
  // About 800 km an hour in the air, plus 10 minutes to take off and land.
  const flightMinutes = (km) => Math.round((km / 800) * 60 + 10);

  // The point a fraction t of the way along the shortest path from a to b.
  function along(a, b, t) {
    const w = angle(a, b);
    if (w < 1e-6) return [a.lon, a.lat];
    const [p, q] = [vec(a), vec(b)];
    const k1 = Math.sin((1 - t) * w) / Math.sin(w);
    const k2 = Math.sin(t * w) / Math.sin(w);
    const v = [0, 1, 2].map((i) => k1 * p[i] + k2 * q[i]);
    return [Math.atan2(v[1], v[0]) / RAD, Math.asin(Math.max(-1, Math.min(1, v[2]))) / RAD];
  }

  function duration(minutes) {
    const m = Math.round(minutes);
    if (m < 60) return `${m} min`;
    return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
  }

  function clock(ms) {
    const total = Math.ceil(ms / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = String(total % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
  }

  const fits = (city, view) => city.lon >= VIEWS[view].w && city.lon <= VIEWS[view].e && city.lat <= VIEWS[view].n && city.lat >= VIEWS[view].s;
  const routeView = (a, b) => (fits(a, "europe") && fits(b, "europe") ? "europe" : "world");

  // A view close around a flight's path, so short hops are big enough to see.
  function fitRoute(a, b) {
    const points = Array.from({ length: 33 }, (_, i) => along(a, b, i / 32));
    const lons = points.map(([lon]) => lon);
    const lats = points.map(([, lat]) => lat);
    const [w, e, s, n] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
    if (e - w > 180) return VIEWS.world; // it crosses the date line
    // At least about 40° by 22° of map, so short hops still show the region.
    const padX = Math.max(20 - (e - w) / 2, (e - w) * 0.3);
    const padY = Math.max(11 - (n - s) / 2, (n - s) * 0.3);
    const view = { w: w - padX, e: e + padX, n: Math.min(84, n + padY), s: Math.max(-58.5, s - padY) };
    if (view.e - view.w > 220) return VIEWS.world;
    const eu = VIEWS.europe;
    view.grid = view.w >= eu.w && view.e <= eu.e && view.n <= eu.n && view.s >= eu.s ? "europe" : "world";
    return view;
  }

  /* ---------- The map ---------- */

  // The land dots of a grid ("world" or "europe"): [lon, lat] for each, and the step.
  const landCache = {};
  function landDots(name) {
    if (landCache[name]) return landCache[name];
    const grid = STUDY_MAP[name] ?? STUDY_MAP.world;
    const bits = Uint8Array.from(atob(grid.land), (c) => c.charCodeAt(0));
    const dots = [];
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        const i = r * grid.cols + c;
        if (bits[i >> 3] & (1 << (i & 7))) dots.push([grid.left + grid.step / 2 + c * grid.step, grid.top - r * grid.step]);
      }
    }
    landCache[name] = { dots, step: grid.step };
    return landCache[name];
  }

  // A dotted world map on a canvas. Set map.from / to / hover / glow /
  // progress / view, then call map.draw().
  function makeMap(holder, { onPick } = {}) {
    const canvas = el("canvas", { class: "study-map-canvas", role: "img", "aria-label": "World map" });
    holder.append(canvas);
    const map = { from: null, to: null, hover: null, glow: new Set(), progress: null, view: "world", draw };
    let frame = null;
    let layer = null;
    let layerKey = "";

    function measure() {
      const W = holder.clientWidth;
      const H = holder.clientHeight;
      const v = typeof map.view === "string" ? VIEWS[map.view] : map.view;
      const scale = Math.min(W / (v.e - v.w), H / (v.n - v.s));
      frame = { W, H, v, scale, ox: (W - (v.e - v.w) * scale) / 2, oy: (H - (v.n - v.s) * scale) / 2, dpr: Math.min(2, devicePixelRatio || 1) };
    }
    const project = (lon, lat) => [frame.ox + (lon - frame.v.w) * frame.scale, frame.oy + (frame.v.n - lat) * frame.scale];

    function colors() {
      const css = getComputedStyle(canvas);
      return {
        fg: css.getPropertyValue("--fg").trim() || "#fff",
        bg: css.getPropertyValue("--bg").trim() || "#000",
        accent: css.getPropertyValue("--accent").trim() || "#8b5cf6",
      };
    }

    // The land dots, drawn once per size, view and theme.
    function landLayer(fg) {
      const key = `${frame.W}x${frame.H}:${JSON.stringify(frame.v)}:${fg}:${frame.dpr}`;
      if (layer && key === layerKey) return layer;
      layerKey = key;
      layer = document.createElement("canvas");
      layer.width = Math.max(1, frame.W * frame.dpr);
      layer.height = Math.max(1, frame.H * frame.dpr);
      const ctx = layer.getContext("2d");
      ctx.scale(frame.dpr, frame.dpr);
      const { dots, step } = landDots(frame.v.grid);
      const r = Math.min(3, Math.max(0.9, frame.scale * step * 0.28));
      ctx.fillStyle = fg;
      ctx.globalAlpha = 0.2;
      ctx.beginPath();
      for (const [lon, lat] of dots) {
        const [x, y] = project(lon, lat);
        if (x < -4 || y < -4 || x > frame.W + 4 || y > frame.H + 4) continue;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();
      return layer;
    }

    function line(ctx, a, b, from, to) {
      const steps = Math.max(2, Math.ceil(64 * (to - from)));
      let last = null;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const [x, y] = project(...along(a, b, from + ((to - from) * i) / steps));
        // A path across the date line comes back in on the other side.
        if (last === null || Math.abs(x - last) > (frame.v.e - frame.v.w) * frame.scale * 0.5) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        last = x;
      }
      ctx.stroke();
    }

    // A name tag above the city (or below, so From and To don't overlap).
    function label(ctx, city, color, fg, below = false) {
      const [x, y] = project(city.lon, city.lat);
      ctx.font = "600 12px ui-sans-serif, system-ui, sans-serif";
      const width = ctx.measureText(city.name).width + 14;
      const left = Math.min(frame.W - width - 4, Math.max(4, x - width / 2));
      const top = (below && y + 34 < frame.H) || y - 30 < 4 ? y + 12 : y - 32;
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(left, top, width, 20, 7);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = color === fg ? getComputedStyle(canvas).getPropertyValue("--bg").trim() || "#000" : "#fff";
      ctx.fillText(city.name, left + 7, top + 14);
    }

    function plane(ctx, a, b, t, color, bg) {
      const [x, y] = project(...along(a, b, t));
      const step = t < 0.99 ? 0.01 : -0.01;
      let [nx, ny] = project(...along(a, b, Math.min(1, Math.max(0, t + step))));
      if (Math.abs(nx - x) > frame.W / 2) nx = x + (nx > x ? -1 : 1) * Math.abs(nx - x - frame.W);
      let heading = Math.atan2(ny - y, nx - x);
      if (step < 0) heading += Math.PI;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(heading + Math.PI / 2);
      ctx.scale(1.35, 1.35);
      const half = [[0, -11], [1.8, -4], [10, 1.5], [10, 3.6], [1.8, 1.5], [1.3, 7], [4.5, 9.5], [4.5, 11], [0, 9.8]];
      ctx.beginPath();
      half.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      [...half].reverse().forEach(([px, py]) => ctx.lineTo(-px, py));
      ctx.closePath();
      ctx.lineJoin = "round";
      ctx.lineWidth = 3;
      ctx.strokeStyle = bg;
      ctx.stroke();
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    }

    function draw() {
      if (!canvas.isConnected) return;
      measure();
      if (!frame.W || !frame.H) return;
      const { fg, bg, accent } = colors();
      canvas.width = frame.W * frame.dpr;
      canvas.height = frame.H * frame.dpr;
      canvas.style.width = `${frame.W}px`;
      canvas.style.height = `${frame.H}px`;
      const ctx = canvas.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(landLayer(fg), 0, 0);
      ctx.scale(frame.dpr, frame.dpr);

      const a = CITY[map.from];
      const b = CITY[map.to];
      if (a && b) {
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.55;
        ctx.setLineDash([2, 6]);
        line(ctx, a, b, map.progress ?? 0, 1);
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        if (map.progress) line(ctx, a, b, 0, map.progress);
      }

      for (const city of CITIES) {
        const [x, y] = project(city.lon, city.lat);
        if (x < -10 || y < -10 || x > frame.W + 10 || y > frame.H + 10) continue;
        const picked = city.id === map.from || city.id === map.to;
        if (map.glow.has(city.id) && !picked) {
          ctx.globalAlpha = 0.35;
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(x, y, 8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = picked || city.id === map.hover ? 1 : 0.6;
        ctx.fillStyle = city.id === map.to ? accent : fg;
        ctx.beginPath();
        ctx.arc(x, y, picked ? 5 : city.id === map.hover ? 4 : 2.6, 0, Math.PI * 2);
        ctx.fill();
        if (picked) {
          ctx.strokeStyle = city.id === map.to ? accent : fg;
          ctx.globalAlpha = 0.4;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, 10, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      if (a && b && map.progress != null) plane(ctx, a, b, map.progress, accent, bg);
      if (map.hover && map.hover !== map.from && map.hover !== map.to) label(ctx, CITY[map.hover], fg, fg);
      if (a && map.progress == null) label(ctx, a, fg, fg, Boolean(b) && project(a.lon, a.lat)[1] >= project(b.lon, b.lat)[1]);
      if (b) label(ctx, b, accent, fg, Boolean(a) && project(b.lon, b.lat)[1] > project(a.lon, a.lat)[1]);
    }

    function cityAt(e) {
      if (!frame) return null;
      const box = canvas.getBoundingClientRect();
      // Settings → Size zooms the window, so screen pixels are scaled back
      // to the map's own.
      const zoom = box.width / frame.W || 1;
      const px = (e.clientX - box.left) / zoom;
      const py = (e.clientY - box.top) / zoom;
      let best = null;
      let bestDistance = 16;
      for (const city of CITIES) {
        const [x, y] = project(city.lon, city.lat);
        const d = Math.hypot(x - px, y - py);
        if (d < bestDistance) {
          best = city.id;
          bestDistance = d;
        }
      }
      return best;
    }

    if (onPick) {
      canvas.addEventListener("pointermove", (e) => {
        const hover = cityAt(e);
        canvas.style.cursor = hover ? "var(--cursor-click)" : "";
        if (hover !== map.hover) {
          map.hover = hover;
          draw();
        }
      });
      canvas.addEventListener("pointerleave", () => {
        map.hover = null;
        draw();
      });
      canvas.addEventListener("click", (e) => {
        const city = cityAt(e);
        if (city) onPick(city);
      });
    }

    const watch = new ResizeObserver(() => draw());
    watch.observe(holder);
    const redraw = () => {
      layer = null;
      draw();
    };
    addEventListener("theme-change", redraw);
    map.stop = () => {
      watch.disconnect();
      removeEventListener("theme-change", redraw);
    };
    return map;
  }

  /* ---------- Bits of screens ---------- */

  const icon = (paths) => el("span", { class: "study-icon", html: svg(paths) });
  const ICON = {
    plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18"/>',
    stamp: '<rect x="4" y="4" width="16" height="16" rx="8"/><path d="M8.5 12.5l2.3 2.3 4.7-5"/>',
    file: '<path d="M6.5 3.5h7.5l4 4v12a1 1 0 0 1-1 1h-10.5a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z"/><path d="M13.5 3.5V8h4.5"/>',
    upload: '<path d="M12 15.5V4.5"/><path d="m7.5 9 4.5-4.5L16.5 9"/><path d="M4.5 15v3.5a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1V15"/>',
    back: '<path d="M14.5 6 8.5 12l6 6"/>',
    swap: '<path d="M7 7h11l-3-3"/><path d="M17 17H6l3 3"/>',
    spark: '<path d="M11 3.5l1.9 4.6 4.6 1.9-4.6 1.9L11 16.5l-1.9-4.6L4.5 10l4.6-1.9z"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    tick: '<path d="m6 12.5 4 4 8-9"/>',
    tasks: '<path d="M9.5 6.5h10M9.5 12h10M9.5 17.5h10"/><path d="m4 6.5 1.2 1.2 2.3-2.4M4 12l1.2 1.2 2.3-2.4M4 17.5l1.2 1.2 2.3-2.4"/>',
    picture: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9.5" r="1.8"/><path d="m4 17 5-5 4 4 3-3 4 4"/>',
    speaker: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  };

  const button = (text, onclick, kind = "") => el("button", { type: "button", class: `btn ${kind}`.trim(), onclick }, text);

  function seg(name, options, value, onPick) {
    return el("div", { class: "seg", role: "radiogroup", "aria-label": name },
      ...options.map(([key, text]) => el("button", {
        type: "button",
        role: "radio",
        "aria-checked": String(key === value),
        onclick: () => onPick(key),
      }, text)));
  }

  function back(to) {
    return el("button", { type: "button", class: "study-back", onclick: () => go(to) }, icon(ICON.back), "Back");
  }

  function go(screen) {
    state.screen = screen;
    state.error = "";
    render();
  }

  function head(title, text) {
    return el("header", { class: "study-head" }, el("h1", {}, title), text ? el("p", {}, text) : "");
  }

  function errorBox() {
    if (!state.error) return "";
    const box = el("div", { class: "study-error", role: "alert" }, el("p", {}, state.error));
    if (state.noAi) box.append(button("Study without a sheet", noSheet, "small ghost"));
    return box;
  }

  // The study sheet the AI made. Its text only ever goes in as text.
  function sheetCard(plan, compact = false) {
    const card = el("article", { class: compact ? "study-sheet compact" : "study-sheet" });
    card.append(
      el("p", { class: "study-sheet-subject" }, plan.subject || "Study sheet"),
      el("h2", {}, plan.title),
      plan.summary ? el("p", { class: "study-sheet-summary" }, plan.summary) : "");
    if (plan.points.length) {
      card.append(el("h3", {}, "Key points"), el("ul", {}, ...plan.points.map((point) => el("li", {}, point))));
    }
    if (plan.example.question) {
      card.append(el("h3", {}, "Worked example"), el("div", { class: "study-example" },
        el("p", { class: "study-example-q" }, plan.example.question),
        el("ol", {}, ...plan.example.steps.map((step) => el("li", {}, step))),
        plan.example.answer ? el("p", { class: "study-example-a" }, plan.example.answer) : ""));
    }
    if (plan.tips.length) {
      card.append(el("h3", {}, "Tips"), el("ul", { class: "study-tips" }, ...plan.tips.map((tip) => el("li", {}, tip))));
    }
    // A picture of the topic, made in Bananapad.
    card.append(el("button", {
      type: "button",
      class: "btn ghost small study-picture",
      title: "Opens Bananapad with a picture idea for this topic",
      onclick: () => openApp("bananapad", {
        prompt: `A diagram that explains ${plan.title}${plan.subject ? ` (${plan.subject})` : ""}. Show: ${plan.points.slice(0, 3).join(" ")}`.slice(0, 600),
        style: "diagram",
      }),
    }, icon(ICON.picture), "Make a picture of this"));
    return card;
  }

  function passport(st) {
    const stamps = Object.keys(st.stamps);
    const bits = [
      el("span", {}, icon(ICON.clock), `${duration(st.minutes)} studied`),
      el("span", {}, icon(ICON.plane), `${st.flights} ${st.flights === 1 ? "flight" : "flights"}`),
      el("span", {}, icon(ICON.stamp), `${stamps.length} ${stamps.length === 1 ? "stamp" : "stamps"}`),
    ];
    if (st.here) bits.push(el("span", {}, icon(ICON.globe), `You're in ${CITY[st.here].name}`));
    const row = el("div", { class: "study-passport" }, el("div", { class: "study-stats" }, ...bits));
    if (stamps.length) {
      row.append(el("div", { class: "study-stamps" }, ...stamps.slice(-14).map((id) =>
        el("span", { class: "study-mini-stamp", title: CITY[id].name }, id))));
    }
    return row;
  }

  /* ---------- Tasks ---------- */

  // The list shown on the check screen before studying.
  function taskPreview(tasks) {
    const total = tasks.reduce((sum, task) => sum + task.minutes, 0);
    return el("section", { class: "study-preview" },
      el("h3", {}, icon(ICON.tasks), `${tasks.length} tasks · about ${duration(total)}`),
      el("ol", {}, ...tasks.map((task) => el("li", {},
        el("span", { class: `study-kind ${task.kind}` }, KIND_NAME[task.kind]),
        el("span", {}, task.title || task.task)))));
  }

  // Tasks the AI is checking right now (index → session id), and messages
  // for ones that couldn't be checked. Kept outside the cards, which get
  // drawn again often.
  const checking = new Map();
  const taskErrors = new Map();

  // One task: what to do, a box for the answer, and Check / Hint / Show answer.
  function taskCard(i) {
    const session = getSession();
    const task = tasksOf(session?.plan)[i];
    if (!task) return el("div");
    const work = workOf(session, i);
    const busy = checking.has(i);
    const card = el("article", { class: `study-task${work.done ? " done" : ""}`, "data-task": String(i) });

    const box = el("textarea", {
      class: "study-input study-answer",
      placeholder: task.kind === "research" ? "Write what you found out…"
        : task.kind === "speaking" ? (Voice.supported ? "Press the microphone and say it (or type it)…" : "Type what you'd say…")
        : "Write your answer (and your working)…",
      maxlength: "3000",
      rows: "3",
      "aria-label": `Your answer to task ${i + 1}`,
    });
    box.value = work.text;
    box.disabled = busy;
    // Saves what's typed a moment after typing stops (and before the card is
    // drawn again: see flushTasks).
    let saveTimer = 0;
    const keep = () => {
      clearTimeout(saveTimer);
      saveTimer = 0;
      saveWork(i, { text: box.value });
    };
    card.flush = () => saveTimer && keep();
    box.addEventListener("input", () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(keep, 400);
    });
    box.addEventListener("blur", () => saveTimer && keep());

    const tick = el("button", {
      type: "button",
      class: "study-task-tick",
      "aria-pressed": String(work.done),
      title: work.done ? "Done (click to undo)" : "Mark as done",
      "aria-label": `Task ${i + 1} done`,
      html: svg(ICON.tick),
      onclick: () => {
        card.flush();
        saveWork(i, { done: !workOf(getSession(), i).done });
        refreshTask(i);
      },
    });
    card.append(
      el("header", {},
        el("span", { class: `study-kind ${task.kind}` }, KIND_NAME[task.kind]),
        el("span", { class: "study-task-time" }, `${task.minutes} min`),
        tick),
      el("h3", {}, `${i + 1}. ${task.title || KIND_NAME[task.kind]}`),
      el("p", { class: "study-task-text" }, task.task));
    if (task.kind === "research") {
      const query = task.search || task.title || task.task.slice(0, 100);
      card.append(el("button", { type: "button", class: "study-search", title: "Opens a Browser window", onclick: () => openApp("browse", { q: query }) },
        icon(ICON.search), el("span", {}, query)));
    }
    // Voice typing, in the language the answer will be in.
    const mic = Voice.attach(box, {
      lang: task.voice || Voice.langFor(session.plan.subject),
      onMessage: showMessage,
      onSpoken: () => saveWork(i, { text: box.value, spoken: true }),
      label: task.kind === "speaking" ? "Say your answer" : "Speak instead of typing",
    });
    if (mic && busy) mic.disabled = true;
    card.append(el("div", { class: `study-answer-row${task.kind === "speaking" ? " speaking" : ""}` }, box, mic ?? ""));
    if (task.kind === "speaking" && !mic) {
      card.append(el("p", { class: "study-task-hint" }, "This browser can't listen. Type what you'd say, or open Minimalist in Chrome, Edge or Safari."));
    }

    const reveal = (changes) => {
      card.flush();
      saveWork(i, changes);
      refreshTask(i);
    };
    card.append(el("div", { class: "study-task-actions" },
      el("button", { type: "button", class: "btn small", disabled: busy, onclick: () => checkTask(i, box.value) }, busy ? "Checking…" : "Check my answer"),
      task.hint && !work.hint ? button("Hint", () => reveal({ hint: true }), "ghost small") : "",
      task.answer && !work.shown ? button("Show answer", () => {
        if (!box.value.trim() && !work.verdict) {
          taskErrors.set(i, "Have a go first, then you can see the answer.");
          return refreshTask(i);
        }
        taskErrors.delete(i);
        reveal({ shown: true });
      }, "ghost small") : ""));

    if (work.hint && task.hint) card.append(el("p", { class: "study-task-hint" }, el("strong", {}, "Hint: "), task.hint));
    if (taskErrors.has(i)) card.append(el("p", { class: "study-task-error", role: "alert" }, taskErrors.get(i)));
    if (work.verdict) {
      card.append(el("p", { class: `study-why ${work.verdict}`, role: "status" }, el("strong", {}, VERDICT_WORDS[work.verdict]), work.feedback));
    }
    if (work.shown && task.answer) {
      card.append(el("div", { class: "study-task-answer" },
        el("p", { class: "study-label" }, task.kind === "research" ? "A good answer mentions" : task.kind === "speaking" ? "You could say" : "Answer"),
        el("p", {}, task.answer),
        task.kind === "speaking" ? listenButton(task.answer, task.voice) : ""));
    }
    return card;
  }

  // Reads text out loud with the browser's voice (to hear how it's said).
  function listenButton(text, lang) {
    if (!("speechSynthesis" in window)) return "";
    return el("button", { type: "button", class: "btn ghost small study-listen", onclick: () => {
      speechSynthesis.cancel();
      const speech = new SpeechSynthesisUtterance(text);
      if (lang) speech.lang = lang;
      speech.rate = 0.9;
      speechSynthesis.speak(speech);
    } }, icon(ICON.speaker), "Listen");
  }

  // Draws one task again, wherever it's showing.
  function refreshTask(i) {
    const old = ui?.root.querySelector(`.study-task[data-task="${i}"]`);
    if (old) {
      old.flush?.();
      old.replaceWith(taskCard(i));
    }
    ui?.updateTaskCount?.();
  }

  // Saves anything still being typed in the tasks inside `holder`.
  function flushTasks(holder) {
    for (const card of holder?.querySelectorAll(".study-task") ?? []) card.flush?.();
  }

  async function checkTask(i, text) {
    taskErrors.delete(i);
    const session = saveWork(i, { text });
    const task = tasksOf(session?.plan)[i];
    if (!task || checking.has(i)) return;
    if (!text.trim()) {
      taskErrors.set(i, "Write your answer first.");
      return refreshTask(i);
    }
    const id = session.id ?? 0;
    checking.set(i, id);
    refreshTask(i);
    try {
      const res = await fetch("/api/study/check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: task.kind, spoken: workOf(session, i).spoken, topic: session.title, title: task.title,
          task: task.task, answer: task.answer, reply: text, level: session.level,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.verdict) throw new Error(data.error || "Couldn't check that. Try again.");
      const now = getSession();
      if ((now?.id ?? 0) === id) {
        saveWork(i, { verdict: data.verdict, feedback: data.feedback, done: data.verdict === "right" || workOf(now, i).done });
      }
    } catch (err) {
      taskErrors.set(i, err instanceof TypeError ? "Couldn't reach Minimalist. Check your internet and try again." : err.message);
    } finally {
      if (checking.get(i) === id) checking.delete(i);
    }
    refreshTask(i);
  }

  function taskList(session) {
    return el("div", { class: "study-tasks" }, ...tasksOf(session.plan).map((_, i) => taskCard(i)));
  }

  // The panel beside the session: Tasks, Sheet and Quiz tabs.
  function sidePanel(session) {
    const tasks = tasksOf(session.plan);
    const tabs = [["tasks", "Tasks"], ["sheet", "Sheet"], ["quiz", "Quiz"]]
      .filter(([key]) => (key === "tasks" ? tasks.length : key === "quiz" ? session.plan.quiz.length : true));
    if (!tabs.some(([key]) => key === state.side)) state.side = tabs[0][0];
    const top = el("div", { class: "study-side-tabs" });
    const body = el("div", { class: "study-side-body" });
    const drawTabs = () => {
      const now = getSession();
      const labels = tabs.map(([key, name]) => [key, key === "tasks" && now ? `${name} ${tasksDone(now)}/${tasks.length}` : name]);
      top.replaceChildren(seg("Study panel", labels, state.side, (key) => {
        state.side = key;
        drawTabs();
        drawBody();
      }));
    };
    const drawBody = () => {
      flushTasks(body);
      const now = getSession();
      if (!now?.plan) return;
      body.replaceChildren(state.side === "tasks" ? taskList(now) : state.side === "quiz" ? quizView(true, drawBody) : sheetCard(now.plan, true));
      body.scrollTop = 0;
    };
    ui.updateTaskCount = drawTabs;
    drawTabs();
    drawBody();
    return [top, body];
  }

  /* ---------- Start: pick a topic or use a sheet ---------- */

  function startScreen() {
    const st = stats();
    const session = getSession();
    const page = el("div", { class: "study-page" },
      el("header", { class: "study-head big" },
        el("p", { class: "study-kicker" }, icon(ICON.spark), "Study"),
        el("h1", {}, "What are you learning today?"),
        el("p", {}, "Pick a topic or drop in a worksheet. You'll get a study sheet, tasks to do, a quiz and a study trip.")),
      passport(st));

    if (session && !session.done) {
      const where = session.mode === "fly" ? `Flying to ${CITY[session.to].name}` : "Studying";
      page.append(el("div", { class: "study-banner" },
        icon(session.mode === "fly" ? ICON.plane : ICON.clock),
        el("p", {}, el("strong", {}, where), ` · ${clock(timeLeft(session))} left${session.paused ? " (paused)" : ""}`),
        button(session.mode === "fly" ? "Back to my flight" : "Back to my timer", () => go("session"), "small")));
    } else if (session?.done && session.plan && !session.quizzed) {
      page.append(el("div", { class: "study-banner" }, icon(ICON.spark),
        el("p", {}, el("strong", {}, "Your quiz is waiting"), ` · ${session.title}`),
        button("Take the quiz", startQuiz, "small")));
    } else if (state.plan) {
      page.append(el("div", { class: "study-banner" }, icon(ICON.file),
        el("p", {}, el("strong", {}, "Your last sheet"), ` · ${state.plan.title}`),
        button("Use it", () => go("check"), "small ghost")));
    }

    const d = state.draft;
    page.append(seg("How to start", [["topic", "Pick a topic"], ["sheet", "Use a sheet"]], state.tab, (tab) => {
      state.tab = tab;
      state.error = "";
      saveDraft();
      render();
    }));

    if (state.tab === "topic") {
      const topic = el("input", {
        class: "study-input",
        placeholder: HINTS[d.subject] ?? "Type your topic",
        maxlength: "200",
        "aria-label": "Topic",
        oninput: (e) => {
          d.topic = e.target.value;
          saveDraft();
        },
        onkeydown: (e) => e.key === "Enter" && makeSheet(),
      });
      topic.value = d.topic;
      page.append(el("section", { class: "study-panel" },
        el("p", { class: "study-label" }, "Subject"),
        el("div", { class: "chips study-subjects" }, ...SUBJECTS.map((name) => el("button", {
          type: "button",
          class: "chip",
          "aria-pressed": String(d.subject === name),
          onclick: () => {
            d.subject = name;
            saveDraft();
            render();
            ui?.root.querySelector(".study-input")?.focus();
          },
        }, name))),
        el("p", { class: "study-label" }, "Topic"),
        topic));
    } else {
      page.append(sheetPanel());
    }

    page.append(
      el("div", { class: "study-level" }, el("span", { class: "study-label" }, "Level"),
        seg("Level", LEVELS, d.level, (level) => {
          d.level = level;
          saveDraft();
          render();
        })),
      errorBox(),
      el("div", { class: "study-actions" },
        button("Make my study sheet", makeSheet),
        el("button", { type: "button", class: "study-link", onclick: noSheet }, "Just study, no sheet")));
    return page;
  }

  function sheetPanel() {
    const d = state.draft;
    const input = el("input", { type: "file", accept: "image/*,application/pdf,.txt,.md,.csv,text/plain", hidden: true, onchange: (e) => takeFile(e.target.files[0]) });
    const drop = el("label", { class: "study-drop" }, input);
    if (state.file) {
      drop.classList.add("has-file");
      drop.append(
        state.file.preview ? el("img", { src: state.file.preview, alt: "" }) : icon(ICON.file),
        el("span", { class: "study-drop-text" }, el("strong", {}, state.file.name), el("small", {}, "Click to pick a different file")),
        el("button", {
          type: "button",
          class: "btn small ghost",
          onclick: (e) => {
            e.preventDefault();
            state.file = null;
            render();
          },
        }, "Remove"));
    } else {
      drop.append(icon(ICON.upload),
        el("span", { class: "study-drop-text" },
          el("strong", {}, "Drop a worksheet, notes or a screenshot"),
          el("small", {}, "A picture or a PDF · or press Ctrl V to paste a screenshot")));
    }
    drop.addEventListener("dragover", (e) => {
      e.preventDefault();
      drop.classList.add("over");
    });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      drop.classList.remove("over");
      takeFile(e.dataTransfer.files[0]);
    });

    const text = el("textarea", {
      class: "study-input study-paste",
      placeholder: "…or paste the questions or notes here",
      maxlength: "20000",
      "aria-label": "Text to learn from",
      oninput: (e) => {
        d.text = e.target.value;
        saveDraft();
      },
    });
    text.value = d.text;

    return el("section", { class: "study-panel" },
      drop,
      text,
      el("div", { class: "study-drfrost" },
        el("span", { class: "app-tile", style: "--c1: #fca5a5; --c2: #dc2626", html: svg('<path d="M5 18 10 6l3 7 2-4 4 9z"/>') }),
        el("p", {},
          el("strong", {}, "Dr Frost homework? "),
          "Dr Frost can't be connected to other apps, so take a screenshot of your task (Windows key + Shift + S) and paste it here. Study turns it into a sheet and quiz questions like it, without just giving away your answers.")));
  }

  function readBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = () => reject(new Error("That file couldn't be read."));
      reader.readAsDataURL(blob);
    });
  }

  // Big pictures are made smaller first: the AI reads them just as well.
  async function shrinkImage(file) {
    const keep = ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type) && file.size < 3.5 * 1024 * 1024;
    const picture = await createImageBitmap(file).catch(() => null);
    if (!picture) throw new Error("That picture couldn't be opened. Try a PNG or JPG.");
    const big = Math.max(picture.width, picture.height);
    if (keep && big <= 2000) {
      const data = await readBase64(file);
      return { name: file.name || "Screenshot", type: file.type, data, preview: `data:${file.type};base64,${data}` };
    }
    const scale = Math.min(1, 1800 / big);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", 0.88);
    return { name: file.name || "Screenshot", type: "image/jpeg", data: url.split(",")[1], preview: url };
  }

  async function takeFile(file) {
    if (!file) return;
    state.error = "";
    try {
      if (file.type.startsWith("text/") || /\.(txt|md|csv)$/i.test(file.name)) {
        state.draft.text = (await file.text()).slice(0, 20000);
        state.file = null;
        saveDraft();
      } else if (file.type === "application/pdf") {
        if (file.size > 4.4 * 1024 * 1024) throw new Error("That PDF is too big (over 4 MB). Try a screenshot of just the page you need.");
        state.file = { name: file.name, type: file.type, data: await readBase64(file), preview: null };
      } else if (file.type.startsWith("image/")) {
        state.file = await shrinkImage(file);
      } else {
        throw new Error("Study can read pictures, PDFs and text files.");
      }
    } catch (err) {
      state.error = err.message;
    }
    render();
  }

  // Ctrl V with a screenshot on the clipboard, while the Study start page shows.
  function onPaste(e) {
    if (!ui || state.screen !== "start" || !ui.win.el.classList.contains("active")) return;
    const file = [...(e.clipboardData?.files ?? [])].find((item) => item.type.startsWith("image/"));
    if (!file) return;
    e.preventDefault();
    state.tab = "sheet";
    takeFile(file);
  }

  /* ---------- Asking the AI ---------- */

  function makeSheet() {
    const d = state.draft;
    let request;
    if (state.tab === "topic") {
      if (!d.topic.trim()) {
        state.error = "Type your topic first, like the name of what you're doing in class.";
        return render();
      }
      request = { subject: d.subject === "Other" ? "" : d.subject, topic: d.topic.trim(), level: d.level };
    } else {
      if (!d.text.trim() && !state.file) {
        state.error = "Add a sheet first: drop in a file, paste a screenshot or paste some text.";
        return render();
      }
      request = { level: d.level, text: d.text.trim(), file: state.file && { type: state.file.type, data: state.file.data } };
    }
    state.request = request;
    askForPlan(request);
  }

  async function askForPlan(body) {
    const fixing = Boolean(body.previous);
    state.error = "";
    state.noAi = false;
    state.screen = "loading";
    render();
    const stop = new AbortController();
    state.loading = stop;
    try {
      const res = await fetch("/api/study/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: stop.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.plan) throw Object.assign(new Error(data.error || "Couldn't make a study sheet. Try again."), { noAi: data.noAi });
      state.plan = data.plan;
      state.minutes = data.plan.minutes;
      state.fixing = false;
      state.screen = "check";
      store.raw("studyPlan", { plan: state.plan, request: { ...state.request, file: null } });
    } catch (err) {
      if (stop.signal.aborted) return;
      state.error = err instanceof TypeError ? "Couldn't reach Minimalist. Check your internet and try again." : err.message;
      state.noAi = Boolean(err.noAi);
      state.screen = fixing ? "check" : "start";
    } finally {
      if (state.loading === stop) state.loading = null;
    }
    render();
  }

  function noSheet() {
    state.plan = null;
    state.minutes = 25;
    go("time");
  }

  function loadingScreen() {
    const line = el("p", { class: "study-loading-line" }, LOADING[0]);
    let at = 0;
    const timer = setInterval(() => {
      at = Math.min(LOADING.length - 1, at + 1);
      line.textContent = LOADING[at];
    }, 2600);
    ui.off.push(() => clearInterval(timer));
    return el("div", { class: "study-page study-loading" },
      el("div", { class: "study-orbit", "aria-hidden": "true" }, el("i"), el("i"), el("i")),
      el("h1", {}, "Making your study sheet"),
      line,
      button("Cancel", () => {
        state.loading?.abort();
        go("start");
      }, "ghost small"));
  }

  /* ---------- Check: is this what you're learning? ---------- */

  function checkScreen() {
    const plan = state.plan;
    const page = el("div", { class: "study-page" },
      back("start"),
      head("Is this what you're learning?", "Check the sheet. If it's right, you'll study it and do the tasks while the clock runs, then take the quiz."),
      sheetCard(plan),
      tasksOf(plan).length ? taskPreview(tasksOf(plan)) : "",
      plan.quiz.length ? el("p", { class: "study-note" }, icon(ICON.spark), `Plus a quiz with ${plan.quiz.length} questions.`) : "",
      errorBox());
    if (state.fixing) {
      const note = el("textarea", { class: "study-input", placeholder: "What's different? e.g. We're doing it with fractions, or it's for my French test", maxlength: "500", "aria-label": "What's different" });
      page.append(el("div", { class: "study-fix" },
        note,
        el("div", { class: "study-actions" },
          button("Make it again", () => {
            if (!note.value.trim()) return note.focus();
            askForPlan({ ...(state.request ?? {}), previous: plan.title, note: note.value.trim() });
          }),
          button("Cancel", () => {
            state.fixing = false;
            render();
          }, "ghost"))));
      setTimeout(() => note.focus(), 50);
    } else {
      page.append(el("div", { class: "study-actions" },
        button("Yes, that's it", () => go("time")),
        button("Not quite", () => {
          state.fixing = true;
          render();
        }, "ghost")));
    }
    return page;
  }

  /* ---------- Time: how long, and how ---------- */

  function timeScreen() {
    const minutes = el("strong", {}, duration(state.minutes));
    const change = (by) => {
      state.minutes = Math.min(180, Math.max(5, state.minutes + by));
      minutes.textContent = duration(state.minutes);
      timerText.textContent = `A simple countdown for ${duration(state.minutes)}.`;
    };
    const timerText = el("small", {}, `A simple countdown for ${duration(state.minutes)}.`);
    const choice = (iconPaths, title, text, onclick) =>
      el("button", { type: "button", class: "study-choice", onclick }, icon(iconPaths), el("strong", {}, title), text);
    return el("div", { class: "study-page" },
      back(state.plan ? "check" : "start"),
      head(state.plan ? `Study time: ${state.plan.title}` : "Study time",
        state.plan ? `The AI thinks this needs about ${duration(state.plan.minutes)}. Change it if you like.` : "How long do you want to study for?"),
      el("div", { class: "study-minutes" },
        el("button", { type: "button", class: "study-step", "aria-label": "5 minutes less", onclick: () => change(-5) }, "−"),
        minutes,
        el("button", { type: "button", class: "study-step", "aria-label": "5 minutes more", onclick: () => change(5) }, "+")),
      el("div", { class: "study-choices" },
        choice(ICON.globe, "Fly somewhere", el("small", {}, "Pick two cities on the map. You study for as long as the flight takes, then land and get a passport stamp."), openMap),
        choice(ICON.clock, "Just a timer", timerText, () => takeOff("timer"))));
  }

  /* ---------- Map: pick where to fly ---------- */

  function openMap() {
    const st = stats();
    state.from = state.from ?? st.here;
    state.to = null;
    state.view = state.from && fits(CITY[state.from], "europe") ? "europe" : "world";
    go("map");
  }

  // Cities about as far as the study time, from where you are.
  function goodMatches() {
    const from = CITY[state.from];
    if (!from) return new Set();
    const slack = Math.max(8, state.minutes * 0.25);
    return new Set(CITIES.filter((city) => city !== from && Math.abs(flightMinutes(distance(from, city)) - state.minutes) <= slack).map((city) => city.id));
  }

  function mapScreen() {
    const holder = el("div", { class: "study-map" });
    const side = el("aside", { class: "study-map-side" });
    const page = el("div", { class: "study-mapwrap" }, holder, side);
    const map = makeMap(holder, {
      onPick: (id) => {
        if (!state.from || (state.from && state.to)) {
          state.from = id;
          state.to = null;
        } else if (id !== state.from) {
          state.to = id;
        }
        update(true);
      },
    });
    ui.map = map;

    const select = (name, value, onPick) => el("label", { class: "study-pick" },
      el("span", { class: "study-label" }, name),
      el("select", { class: "study-select", "aria-label": name, onchange: (e) => onPick(e.target.value || null) },
        el("option", { value: "" }, "Pick a city"),
        ...Object.entries(PLACES).map(([region, list]) => el("optgroup", { label: region },
          ...list.map(([id, cityName]) => el("option", { value: id, selected: id === value }, cityName))))));

    // After the cities change, the map zooms to Europe for trips there.
    function update(moved = false) {
      const from = CITY[state.from];
      const to = CITY[state.to];
      if (moved && from) state.view = to ? routeView(from, to) : fits(from, "europe") && state.minutes <= 120 ? "europe" : "world";
      map.from = state.from;
      map.to = state.to;
      map.view = state.view;
      map.glow = to ? new Set() : goodMatches();
      map.draw();
      const glowing = [...map.glow].some((id) => fits(CITY[id], state.view));

      const info = el("div", { class: "study-trip" });
      if (from && to) {
        const km = distance(from, to);
        const minutes = flightMinutes(km);
        info.append(
          el("p", { class: "study-trip-route" }, `${from.name} → ${to.name}`),
          el("p", { class: "study-trip-time" }, duration(minutes)),
          el("p", { class: "study-trip-km" }, `${km.toLocaleString()} km · you'll study for the whole flight`));
        if (minutes > 180) {
          info.append(el("p", { class: "study-warn" }, "That's a long flight. You can pause, close the window and come back, and land early any time (but only full flights get a stamp)."));
        }
      } else {
        info.append(el("p", { class: "study-trip-route" }, from ? "Now pick where to fly." : "Tap the city you're in."),
          el("p", { class: "study-trip-km" }, from
            ? glowing
              ? `Glowing cities are about ${duration(state.minutes)} away. Longer flights are great for big revision days.`
              : `Nothing here is about ${duration(state.minutes)} away. Pick any city, or let Pick for me find the closest match.`
            : "Then pick a city to fly to. The flight time is how long you'll study."));
      }

      side.replaceChildren(
        back("time"),
        el("h2", {}, "Where are you flying?"),
        el("div", { class: "study-pickers" },
          select("From", state.from, (id) => {
            state.from = id;
            if (id === state.to) state.to = null;
            update(true);
          }),
          el("button", {
            type: "button",
            class: "study-swap",
            title: "Swap",
            "aria-label": "Swap cities",
            html: svg(ICON.swap),
            onclick: () => {
              if (!state.from || !state.to) return;
              [state.from, state.to] = [state.to, state.from];
              update(true);
            },
          }),
          select("To", state.to, (id) => {
            state.to = id === state.from ? null : id;
            update(true);
          })),
        seg("Map", [["world", "World"], ["europe", "Europe"]], state.view, (view) => {
          state.view = view;
          update();
        }),
        info,
        el("div", { class: "study-actions" },
          el("button", { type: "button", class: "btn", disabled: !(from && to), onclick: () => takeOff("fly") }, icon(ICON.plane), "Take off"),
          button("Pick for me", pickForMe, "ghost")));
    }

    function pickForMe() {
      if (!state.from) {
        const st = stats();
        state.from = st.here ?? CITIES[Math.floor(Math.random() * CITIES.length)].id;
      }
      const from = CITY[state.from];
      const options = CITIES.filter((city) => city !== from)
        .map((city) => ({ city, off: Math.abs(flightMinutes(distance(from, city)) - state.minutes) }))
        .sort((a, b) => a.off - b.off);
      const close = options.filter((option) => option.off <= options[0].off + 3);
      state.to = close[Math.floor(Math.random() * close.length)].city.id;
      update(true);
    }

    requestAnimationFrame(() => update());
    return page;
  }

  /* ---------- The study session ---------- */

  function takeOff(mode) {
    let length = state.minutes;
    let km = 0;
    if (mode === "fly") {
      km = distance(CITY[state.from], CITY[state.to]);
      length = flightMinutes(km);
    }
    setSession({
      id: Date.now(),
      mode,
      from: mode === "fly" ? state.from : null,
      to: mode === "fly" ? state.to : null,
      km,
      length: length * 60000,
      endAt: Date.now() + length * 60000,
      paused: false,
      left: 0,
      done: false,
      plan: state.plan,
      title: state.plan?.title ?? "",
      level: state.request?.level ?? state.draft.level,
      work: {},
      quizzed: false,
    });
    checking.clear();
    taskErrors.clear();
    state.quiz = null;
    state.side = "tasks";
    go("session");
  }

  function pause() {
    const session = getSession();
    if (!session || session.done) return;
    if (session.paused) {
      session.endAt = Date.now() + session.left;
      session.paused = false;
    } else {
      session.left = Math.max(0, session.endAt - Date.now());
      session.paused = true;
    }
    setSession(session);
    render();
  }

  // Ends the session: counts the time, and the stamp if the flight landed.
  function finish(early) {
    const session = getSession();
    if (!session || session.done) return null;
    const studied = Math.round((session.length - timeLeft(session)) / 60000);
    const landed = !early && session.mode === "fly";
    const st = stats();
    st.minutes += studied;
    if (landed) {
      st.flights++;
      st.stamps[session.to] = (st.stamps[session.to] ?? 0) + 1;
      st.here = session.to;
    }
    const score = typeof session.score === "string" ? session.score : undefined;
    st.trips = [{ mode: session.mode, from: session.from, to: session.to, minutes: studied, title: session.title, landed, score, at: Date.now() }, ...st.trips].slice(0, 30);
    store.set("study", st);
    Object.assign(session, { done: true, early, studied, paused: false, left: 0 });
    setSession(session);
    return session;
  }

  function landEarly() {
    if (!getSession()) return;
    finish(true);
    go("arrived");
  }

  function sessionScreen() {
    const session = getSession();
    if (!session) return startScreen();
    const time = el("strong", { class: "study-left" });
    const bar = el("i");
    const sub = el("span", { class: "study-sub" });
    const controls = el("div", { class: "study-session-controls" });
    // Landing early asks first, right here in the bar.
    const showControls = (asking = false) => {
      const fly = session.mode === "fly";
      controls.replaceChildren(...(asking
        ? [
            el("span", { class: "study-ask" }, fly ? "Land now? Your time counts, but stamps are for full flights." : "Stop now? Your time still counts."),
            button(fly ? "Land" : "Stop", landEarly, "small"),
            button(fly ? "Keep flying" : "Keep going", () => showControls(false), "ghost small"),
          ]
        : [
            button(session.paused ? "Resume" : "Pause", pause, "ghost small"),
            button(fly ? "Land early" : "Stop", () => showControls(true), "ghost small"),
          ]));
    };
    showControls();
    const top = el("div", { class: "study-session-top" },
      el("div", {},
        el("p", { class: "study-session-route" }, session.mode === "fly" ? `${CITY[session.from].name} → ${CITY[session.to].name}` : session.title || "Study time"),
        time, sub),
      controls,
      el("div", { class: "study-progress", "aria-hidden": "true" }, bar));

    const main = el("div", { class: "study-session-main" });
    let map = null;
    let ring = null;
    if (session.mode === "fly") {
      const holder = el("div", { class: "study-map" });
      main.append(holder, top);
      map = makeMap(holder);
      map.from = session.from;
      map.to = session.to;
      map.view = fitRoute(CITY[session.from], CITY[session.to]);
      ui.map = map;
    } else {
      const R = 88;
      ring = { round: 2 * Math.PI * R };
      ring.el = el("div", { class: "study-ring", html: `<svg viewBox="0 0 200 200" aria-hidden="true"><circle class="track" cx="100" cy="100" r="${R}"/><circle class="bar" cx="100" cy="100" r="${R}" stroke-dasharray="${ring.round}" style="stroke-dashoffset: ${ring.round}px"/></svg>` });
      main.append(top, ring.el);
      main.classList.add("timer");
    }

    const parts = [main];
    if (session.plan) parts.push(el("aside", { class: "study-aside" }, ...sidePanel(session)));

    ui.updateSession = () => {
      const now = getSession();
      if (!now || now.done) return;
      const left = timeLeft(now);
      const progress = 1 - left / now.length;
      time.textContent = clock(left);
      bar.style.width = `${progress * 100}%`;
      if (now.mode === "fly") {
        sub.textContent = now.paused ? "Paused: the plane is circling" : `${Math.round(now.km * (1 - progress)).toLocaleString()} km to go`;
        map.progress = Math.max(0.0001, progress);
        map.draw();
      } else {
        sub.textContent = now.paused ? "Paused" : `${Math.round(progress * 100)}% done`;
        ring.el.querySelector(".bar").style.strokeDashoffset = String(ring.round * (left / now.length));
      }
    };
    requestAnimationFrame(() => ui?.updateSession?.());
    return el("div", { class: session.plan ? "study-session with-sheet" : "study-session" }, ...parts);
  }

  /* ---------- Arrived ---------- */

  function arrivedScreen() {
    const session = getSession();
    if (!session) return startScreen();
    const st = stats();
    const landed = session.mode === "fly" && !session.early;
    const city = CITY[session.to];
    const page = el("div", { class: "study-page study-arrived" });
    if (landed) {
      const date = new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
      page.append(el("div", { class: "study-stamp", "aria-hidden": "true" },
        el("small", {}, "Arrived"), el("strong", {}, city.id), el("span", {}, city.name), el("small", {}, date)));
    } else {
      page.append(el("div", { class: "study-orbit done", "aria-hidden": "true" }, icon(session.mode === "fly" ? ICON.plane : ICON.clock)));
    }
    const title = landed ? `Welcome to ${city.name}!` : session.mode === "fly" ? "You landed early" : session.early ? "Nice work" : "Time's up, nice work!";
    const stampCount = Object.keys(st.stamps).length;
    const tasks = tasksOf(session.plan);
    const tasksLeft = tasks.length - tasksDone(session);
    const hasQuiz = Boolean(session.plan?.quiz.length);
    const results = [];
    if (tasks.length) results.push(`Tasks done: ${tasks.length - tasksLeft} of ${tasks.length}`);
    if (session.quizzed && session.score) results.push(`Quiz: ${session.score}`);
    // The first thing still to do gets the main button.
    const next = hasQuiz && !session.quizzed ? "quiz" : tasksLeft > 0 ? "tasks" : "back";
    page.append(
      el("h1", {}, title),
      el("p", {}, `You studied for ${duration(session.studied)}.${landed ? ` That's ${stampCount} ${stampCount === 1 ? "stamp" : "stamps"} in your passport.` : ""}`),
      results.length ? el("p", { class: "study-results" }, results.join(" · ")) : "",
      el("div", { class: "study-actions" },
        hasQuiz ? button(session.quizzed ? "Try the quiz again" : "Take the quiz", startQuiz, next === "quiz" ? "" : "ghost") : "",
        tasksLeft > 0 ? button(tasksLeft === tasks.length ? "Do the tasks" : "Finish my tasks", () => go("tasks"), next === "tasks" ? "" : "ghost") : "",
        button("Back to Study", done, next === "back" ? "" : "ghost")));
    return page;
  }

  /* ---------- Tasks, after the session ---------- */

  function tasksScreen() {
    const session = getSession();
    if (!session?.done || !tasksOf(session.plan).length) return startScreen();
    return el("div", { class: "study-page" },
      back("arrived"),
      head("Your tasks", session.title),
      taskList(session),
      el("div", { class: "study-actions" },
        session.plan.quiz.length ? button(session.quizzed ? "Try the quiz again" : "Take the quiz", startQuiz) : "",
        button("Back to Study", done, "ghost")));
  }

  /* ---------- Quiz ---------- */

  function startQuiz() {
    state.quiz = { at: 0, picked: null, right: 0 };
    go("quiz");
  }

  function quizScreen() {
    const session = getSession();
    if (!session?.plan?.quiz.length || !state.quiz) return startScreen();
    return quizView(false, render);
  }

  // The quiz, full size (after the session) or small (in the panel beside
  // it). `redraw` draws it again after each answer.
  function quizView(small, redraw) {
    const session = getSession();
    const quiz = session?.plan?.quiz ?? [];
    if (!quiz.length) return el("div");
    const again = () => {
      state.quiz = { at: 0, picked: null, right: 0 };
      redraw();
    };

    if (small && !state.quiz) {
      const box = el("div", { class: "study-quiz-start" },
        el("div", { class: "study-score small" }, el("strong", {}, session.quizzed && session.score ? session.score : String(quiz.length))),
        el("h3", {}, session.quizzed ? "Your quiz score" : `${quiz.length} questions`),
        el("p", {}, session.quizzed ? "Try again to beat it." : "Take it now, or when your time's up."),
        button(session.quizzed ? "Try again" : "Start the quiz", again, "small"));
      return box;
    }
    const q = state.quiz;

    if (q.at >= quiz.length) {
      const score = `${q.right}/${quiz.length}`;
      const share = q.right / quiz.length;
      const words = share === 1 ? "Perfect score!" : share >= 0.7 ? "Great job!" : share >= 0.4 ? "Good start. Have another look at the sheet." : "Keep going: read the sheet again and retry.";
      const left = tasksOf(session.plan).length - tasksDone(session);
      return el("div", { class: small ? "study-quiz-start" : "study-page study-arrived" },
        el("div", { class: small ? "study-score small" : "study-score" }, el("strong", {}, score)),
        el(small ? "h3" : "h1", {}, words),
        small ? "" : el("p", {}, session.title),
        el("div", { class: "study-actions" },
          small ? "" : left > 0 && session.done ? button("Finish my tasks", () => go("tasks")) : "",
          small ? "" : button("Study something else", done, left > 0 && session.done ? "ghost" : ""),
          button("Try the quiz again", again, small ? "ghost small" : "ghost")));
    }

    const item = quiz[q.at];
    const options = el("div", { class: "study-options" }, ...item.options.map((option, i) => {
      const classes = ["study-option"];
      if (q.picked !== null && i === item.answer) classes.push("right");
      if (q.picked === i && i !== item.answer) classes.push("wrong");
      return el("button", {
        type: "button",
        class: classes.join(" "),
        disabled: q.picked !== null,
        onclick: () => {
          q.picked = i;
          if (i === item.answer) q.right++;
          redraw();
        },
      }, el("span", { class: "study-letter" }, "ABCD"[i]), el("span", {}, option));
    }));
    const page = el("div", { class: small ? "study-quiz small" : "study-page study-quiz" },
      el("p", { class: "study-label" }, `Question ${q.at + 1} of ${quiz.length}`),
      el("div", { class: "study-progress", "aria-hidden": "true" }, el("i", { style: `width: ${(q.at / quiz.length) * 100}%` })),
      el(small ? "h3" : "h1", {}, item.q),
      options);
    if (q.picked !== null) {
      const right = q.picked === item.answer;
      page.append(
        el("div", { class: right ? "study-why right" : "study-why" }, el("strong", {}, right ? "Correct! " : "Not quite. "), item.why),
        el("div", { class: "study-actions" }, button(q.at + 1 < quiz.length ? "Next question" : "See my score", () => {
          q.at++;
          q.picked = null;
          if (q.at >= quiz.length) saveScore(`${q.right}/${quiz.length}`);
          redraw();
        }, small ? "small" : "")));
    }
    return page;
  }

  // Keeps the score with the session, and with the trip once it has ended.
  function saveScore(score) {
    const session = getSession();
    if (!session) return;
    session.quizzed = true;
    session.score = score;
    setSession(session);
    if (!session.done) return;
    const st = stats();
    if (st.trips[0]) {
      st.trips[0].score = score;
      store.set("study", st);
    }
  }

  // Back to the start, ready for something new.
  function done() {
    const session = getSession();
    if (session?.done) setSession(null);
    state.plan = null;
    state.request = null;
    state.quiz = null;
    state.to = null;
    state.file = null;
    store.raw("studyPlan", undefined);
    go("start");
  }

  /* ---------- Drawing the window ---------- */

  const SCREENS = { start: startScreen, loading: loadingScreen, check: checkScreen, time: timeScreen, map: mapScreen, session: sessionScreen, arrived: arrivedScreen, quiz: quizScreen, tasks: tasksScreen };

  function render() {
    if (!ui) return;
    flushTasks(ui.root);
    for (const undo of ui.off.splice(0)) undo();
    ui.map?.stop();
    ui.map = null;
    ui.updateSession = null;
    ui.updateTaskCount = null;
    if (state.screen === "check" && !state.plan) state.screen = "start";
    const screen = (SCREENS[state.screen] ?? startScreen)();
    ui.root.replaceChildren(screen);
    ui.root.scrollTop = 0;
    ui.root.dataset.screen = state.screen;
    updateTitle();
  }

  function updateTitle() {
    if (!ui) return;
    const session = getSession();
    ui.win.title.textContent = session && !session.done ? `Study · ${clock(timeLeft(session))}${session.paused ? " (paused)" : ""}` : "Study";
  }

  // Runs every second, with or without the window: lands the plane.
  function tick() {
    const session = getSession();
    if (session && !session.done && !session.paused && Date.now() >= session.endAt) {
      const ended = finish(false);
      chime();
      const words = ended.mode === "fly" ? `You landed in ${CITY[ended.to].name}!` : "Study time's up, nice work!";
      if (ui && !ui.win.min) {
        state.screen = "arrived";
        render();
      } else {
        showMessage(`${words} ${ended.plan ? "Open Study for your quiz and tasks." : "Open Study to see your passport."}`);
        if (ui) {
          state.screen = "arrived";
          render();
        }
      }
      return;
    }
    if (ui?.updateSession) ui.updateSession();
    updateTitle();
  }

  function build(body, win) {
    const root = el("div", { class: "study" });
    body.append(root);
    ui = { win, root, map: null, off: [], updateSession: null };
    const session = getSession();
    if (session && !session.done) state.screen = "session";
    else if (session?.done && state.screen === "session") state.screen = "arrived";
    addEventListener("paste", onPaste);
    win.cleanup.push(() => {
      removeEventListener("paste", onPaste);
      for (const undo of ui?.off ?? []) undo();
      ui?.map?.stop();
      // A sheet still being made carries on, and shows next time.
      ui = null;
    });
    render();
  }

  function start(kit) {
    ({ el, svg, store, showMessage, chime, openApp } = kit);
    const draft = store.get("studyDraft", {});
    for (const key of ["subject", "topic", "level", "text"]) if (typeof draft[key] === "string") state.draft[key] = draft[key];
    if (!SUBJECTS.includes(state.draft.subject)) state.draft.subject = "Maths";
    if (!LEVELS.some(([key]) => key === state.draft.level)) state.draft.level = "11-13";
    if (draft.tab === "sheet") state.tab = "sheet";
    const saved = store.get("studyPlan", null);
    if (goodPlan(saved?.plan)) {
      state.plan = saved.plan;
      state.request = saved.request;
      state.minutes = saved.plan.minutes;
    }
    setInterval(tick, 1000);
    tick();
  }

  return { start, build, clean, running: () => Boolean(getSession() && !getSession().done) };
})();
