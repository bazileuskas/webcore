import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { server as wisp, logging } from "@mercuryworkshop/wisp-js/server";
import { scramjetPath } from "@mercuryworkshop/scramjet/path";
import { baremuxPath } from "@mercuryworkshop/bare-mux/node";
import { searchVideos } from "./youtube.js";
import { searchWeb, SearchError } from "./search.js";
import { chatReady, cleanHistory, streamChat, chatErrorMessage } from "./chat.js";
import { makePlan, checkAnswer, StudyError, LEVELS, FILE_TYPES, MAX_FILE_BYTES } from "./study.js";
import { picturesReady, readRequest, makePicture, PictureError, SHAPES, STYLES } from "./pictures.js";
import { takeOne, leftToday } from "./usage.js";
import {
  diamondReady, diamondPrice, readCode, startCheckout, finishCheckout, isMember, billingPage, DiamondError, FREE_CODE,
} from "./diamond.js";
import {
  startAccounts, userFromSession, makeSession, signUp, logIn, changePassword, deleteAccount, setDiamond,
  saveData, readData, publicUser, AccountError,
} from "./accounts.js";
import {
  watch, listFriends, addFriend, answerRequest, removeFriend, block, unblock, readMessages, sendMessage, markRead,
} from "./friends.js";

const publicPath = fileURLToPath(new URL("../public/", import.meta.url));
const diamondPath = fileURLToPath(new URL("../diamond/", import.meta.url));
// This package has no Node entry point that gives its folder, so find it directly.
const libcurlPath = dirname(createRequire(import.meta.url).resolve("@mercuryworkshop/libcurl-transport"));
const port = Number(process.env.PORT) || 8080;

logging.set_level(logging.WARN);

const app = express();
// Render's front door passes on each visitor's address, which the search and
// AI limits below use.
app.set("trust proxy", 1);

// Diamond members start on the Desktop, unless they picked Classic Minimalist
// (the "classic" cookie). Pages inside Desktop windows (?embed) and searches
// in the address (?q=) still get the normal page.
app.get("/", async (req, res, next) => {
  if (req.query.embed !== undefined || req.query.q !== undefined || /(?:^|;\s*)classic=1/.test(req.headers.cookie ?? "")) return next();
  const member = await diamondFor(req).catch(() => null);
  if (!member) return next();
  res.set("Cache-Control", "no-store");
  res.redirect("/desktop");
});

app.use(express.static(publicPath));
app.use("/scram/", express.static(scramjetPath));
app.use("/libcurl/", express.static(libcurlPath));
app.use("/baremux/", express.static(baremuxPath));

// Lets each visitor do something `limit` times per `windowMs`, so one person
// can't use up free searches or run up the AI bill.
function perVisitorLimit(limit, windowMs) {
  const recent = new Map();
  return (ip) => {
    const now = Date.now();
    if (recent.size > 5000) recent.clear();
    const times = (recent.get(ip) ?? []).filter((time) => now - time < windowMs);
    const allowed = times.length < limit;
    if (allowed) times.push(now);
    recent.set(ip, times);
    return allowed;
  };
}

// Browse: Minimalist's own search results.
const underSearchLimit = perVisitorLimit(30, 10 * 60 * 1000);

app.get("/api/search", async (req, res) => {
  const query = String(req.query.q ?? "").trim().slice(0, 200);
  if (!query) return res.status(400).json({ error: "Type something to search for." });
  if (!underSearchLimit(req.ip)) {
    return res.status(429).json({ error: "That's a lot of searches. Wait a few minutes and try again." });
  }
  try {
    res.json({ results: await searchWeb(query) });
  } catch (err) {
    if (err instanceof SearchError) return res.status(err.status).json({ error: err.message });
    console.warn("Web search failed:", err.message);
    res.status(502).json({ error: "Search isn't working right now. Try again in a moment." });
  }
});

// AI: a chat with Claude, streamed to the page. Every message costs money, so
// besides the per-visitor limit there's a daily limit for the whole site
// (AI_DAILY_LIMIT, 150 messages unless set on Render).
const underChatLimit = perVisitorLimit(20, 10 * 60 * 1000);
const underDailyChatLimit = dailyLimit(Number(process.env.AI_DAILY_LIMIT) || 150);

// Lets the whole site do something `limit` times a day (UTC).
function dailyLimit(limit) {
  let day = "";
  let count = 0;
  return () => {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) {
      day = today;
      count = 0;
    }
    if (count >= limit) return false;
    count++;
    return true;
  };
}

app.post("/api/chat", express.json({ limit: "200kb" }), async (req, res) => {
  if (!chatReady()) {
    return res.status(503).json({ error: "The AI isn't set up yet: a parent needs to add an ANTHROPIC_API_KEY on Render." });
  }
  const messages = cleanHistory(req.body?.messages);
  if (!messages) return res.status(400).json({ error: "That message couldn't be sent. Try a new chat." });
  if (!underChatLimit(req.ip)) {
    return res.status(429).json({ error: "That's a lot of messages. Wait a few minutes and try again." });
  }
  if (!underDailyChatLimit()) {
    return res.status(429).json({ error: "The AI has reached today's message limit. Try again tomorrow." });
  }

  // Server-sent events: one "data:" line per piece of the answer.
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache",
    "x-accel-buffering": "no",
  });
  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);
  // Stop asking Claude (and paying) if the person closes the page or presses stop.
  const stop = new AbortController();
  res.on("close", () => stop.abort());

  try {
    const reason = await streamChat(messages, send, stop.signal);
    if (reason === "refusal") send({ notice: "The AI can't help with that one." });
    if (reason === "max_tokens") send({ notice: "The answer was cut off because it got too long." });
    send({ done: true });
  } catch (err) {
    if (stop.signal.aborted) return;
    console.warn("AI chat failed:", err.status ?? "", err.message);
    send({ error: chatErrorMessage(err) });
  }
  res.end();
});

/* ---------- Accounts and Diamond ---------- */

// Two cookies only the server can read: "session" (who's signed in) and
// "diamond" (the Diamond code on this device).
const DIAMOND_COOKIE = "diamond";
const SESSION_COOKIE = "session";
const COOKIE_LIFE = 400 * 24 * 60 * 60 * 1000;
const underDiamondLimit = perVisitorLimit(10, 10 * 60 * 1000);
const underLoginLimit = perVisitorLimit(10, 10 * 60 * 1000);
const underSignupLimit = perVisitorLimit(5, 60 * 60 * 1000);
const accountsOn = await startAccounts();

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) {
      try {
        return decodeURIComponent(value.join("="));
      } catch {
        return "";
      }
    }
  }
  return "";
}

function setCookie(req, res, name, value) {
  const options = { httpOnly: true, secure: req.secure, sameSite: "lax", path: "/" };
  if (value) res.cookie(name, value, { ...options, maxAge: COOKIE_LIFE });
  else res.clearCookie(name, options);
}

const siteOrigin = (req) => `${req.protocol}://${req.get("host")}`;

async function signedInUser(req) {
  try {
    return await userFromSession(readCookie(req, SESSION_COOKIE));
  } catch (err) {
    console.warn("Account lookup failed:", err.message);
    return null;
  }
}

// The Diamond code that counts for this visitor: this device's, or else the
// one saved on their account. Null if they don't have Diamond.
async function diamondFor(req, user) {
  user ??= await signedInUser(req);
  for (const code of [readCookie(req, DIAMOND_COOKIE), user?.diamond]) {
    if (code && (await isMember(code))) return code;
  }
  return null;
}

// Gives this device Diamond, and the account too if someone's signed in.
async function grantDiamond(req, res, code) {
  setCookie(req, res, DIAMOND_COOKIE, code);
  const user = await signedInUser(req);
  if (user) await setDiamond(user, code).catch((err) => console.warn("Couldn't save Diamond to the account:", err.message));
}

function diamondFailed(res, err) {
  if (!(err instanceof DiamondError)) console.warn("Diamond failed:", err.message);
  res.status(err.status ?? 502).json({ error: err instanceof DiamondError ? err.message : "Something went wrong. Try again in a moment." });
}

app.get("/api/diamond", async (req, res) => {
  const code = await diamondFor(req).catch(() => null);
  res.set("Cache-Control", "no-store");
  res.json({
    ready: diamondReady(),
    free: !diamondReady(),
    price: diamondPrice(),
    member: Boolean(code),
    // Only paid codes can unlock other devices.
    code: readCode(code) ? code : undefined,
  });
});

app.post("/api/diamond/checkout", async (req, res) => {
  if (!underDiamondLimit(req.ip)) return res.status(429).json({ error: "Too many tries. Wait a few minutes." });
  // No payments yet: Diamond is free, so this just unlocks it.
  if (!diamondReady()) {
    await grantDiamond(req, res, FREE_CODE);
    return res.json({ url: "/desktop" });
  }
  try {
    res.json({ url: await startCheckout(siteOrigin(req)) });
  } catch (err) {
    diamondFailed(res, err);
  }
});

app.get("/api/diamond/done", async (req, res) => {
  try {
    const code = diamondReady() ? await finishCheckout(String(req.query.session ?? "")) : null;
    if (!code) return res.redirect("/#diamond");
    await grantDiamond(req, res, code);
    res.redirect("/desktop");
  } catch (err) {
    console.warn("Diamond checkout check failed:", err.message);
    res.redirect("/#diamond");
  }
});

// Unlocks Diamond on another device with the member's Diamond code.
app.post("/api/diamond/restore", express.json({ limit: "2kb" }), async (req, res) => {
  if (!underDiamondLimit(req.ip)) return res.status(429).json({ error: "Too many tries. Wait a few minutes." });
  const code = String(req.body?.code ?? "").trim();
  if (!readCode(code)) return res.status(400).json({ error: "That Diamond code isn't right. Copy it again from a device that has Diamond." });
  try {
    if (!(await isMember(code))) return res.status(402).json({ error: "That Diamond subscription has ended." });
    await grantDiamond(req, res, code);
    res.json({ ok: true });
  } catch (err) {
    diamondFailed(res, err);
  }
});

app.post("/api/diamond/billing", async (req, res) => {
  try {
    res.json({ url: await billingPage(await diamondFor(req), `${siteOrigin(req)}/desktop`) });
  } catch (err) {
    diamondFailed(res, err);
  }
});

// Takes Diamond off this device (the account keeps it).
app.post("/api/diamond/signout", (req, res) => {
  setCookie(req, res, DIAMOND_COOKIE, "");
  res.json({ ok: true });
});

// The Desktop and its files are only for members.
async function membersOnly(req, res, next) {
  try {
    if (await diamondFor(req)) return next();
  } catch {
    return res.status(503).send("Couldn't check your Diamond right now. Reload in a moment.");
  }
  if (req.originalUrl.startsWith("/diamond/")) return res.status(403).end();
  res.redirect("/#diamond");
}

app.get("/desktop", membersOnly, (req, res) => {
  res.set("Cache-Control", "no-store");
  res.sendFile(join(diamondPath, "desktop.html"));
});
app.use("/diamond/", membersOnly, express.static(diamondPath, { index: false }));

/* Study (a Diamond app): Claude makes a study sheet and a quiz. Each one
   costs about as much as a few chat messages, so it has its own limits
   (STUDY_DAILY_LIMIT, 60 a day for the whole site unless set on Render). */
const underStudyLimit = perVisitorLimit(6, 10 * 60 * 1000);
const underDailyStudyLimit = dailyLimit(Number(process.env.STUDY_DAILY_LIMIT) || 60);
const field = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");

// Checks what the Study app sent. Returns the request, or a message saying
// what's wrong.
function studyRequest(body) {
  const request = {
    subject: field(body?.subject, 40),
    topic: field(body?.topic, 200),
    level: Object.hasOwn(LEVELS, body?.level ?? "") ? body.level : "11-13",
    note: field(body?.note, 500),
    previous: field(body?.previous, 80),
    text: field(body?.text, 20000),
    file: null,
  };
  const file = body?.file;
  if (file) {
    if (!FILE_TYPES.includes(file.type) || typeof file.data !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(file.data)) {
      return "That file can't be read. Use a picture (PNG or JPG) or a PDF.";
    }
    if (file.data.length * 0.75 > MAX_FILE_BYTES) return "That file is too big. Use one under 4 MB, or a screenshot of just the part you need.";
    request.file = { type: file.type, data: file.data };
  }
  if (!request.topic && !request.text && !request.file) return "Pick a topic, or add a sheet to learn from.";
  return request;
}

app.post("/api/study/plan", express.json({ limit: "7mb" }), async (req, res) => {
  try {
    if (!(await diamondFor(req))) return res.status(403).json({ error: "Study is part of Minimalist Diamond." });
  } catch {
    return res.status(503).json({ error: "Couldn't check your Diamond right now. Try again in a moment." });
  }
  if (!chatReady()) {
    return res.status(503).json({ error: "The AI isn't set up yet: a parent needs to add an ANTHROPIC_API_KEY on Render.", noAi: true });
  }
  const request = studyRequest(req.body);
  if (typeof request === "string") return res.status(400).json({ error: request });
  if (!underStudyLimit(req.ip)) return res.status(429).json({ error: "That's a lot of study sheets. Wait a few minutes and try again." });
  if (!underDailyStudyLimit()) return res.status(429).json({ error: "Study has made all of today's sheets. Try again tomorrow, or study without a sheet." });

  // Stop asking Claude (and paying) if the person leaves.
  const stop = new AbortController();
  res.on("close", () => stop.abort());
  try {
    res.json({ plan: await makePlan(request, stop.signal) });
  } catch (err) {
    if (stop.signal.aborted) return;
    if (err instanceof StudyError) return res.status(err.status).json({ error: err.message });
    console.warn("Study plan failed:", err.status ?? "", err.message);
    res.status(502).json({ error: chatErrorMessage(err) });
  }
});

// "Check my answer" on a Study task: a small request, so cheaper than a sheet
// (STUDY_CHECK_DAILY_LIMIT, 200 a day for the whole site unless set on Render).
const underCheckLimit = perVisitorLimit(30, 10 * 60 * 1000);
const underDailyCheckLimit = dailyLimit(Number(process.env.STUDY_CHECK_DAILY_LIMIT) || 200);

function checkRequest(body) {
  const check = {
    kind: ["research", "speaking"].includes(body?.kind) ? body.kind : "practice",
    // Said out loud and turned into text by the browser.
    spoken: body?.spoken === true,
    topic: field(body?.topic, 80),
    title: field(body?.title, 80),
    task: field(body?.task, 1000),
    answer: field(body?.answer, 1500),
    reply: field(body?.reply, 3000),
    level: Object.hasOwn(LEVELS, body?.level ?? "") ? body.level : "11-13",
  };
  if (!check.task) return "That task can't be checked.";
  if (!check.reply) return "Write your answer first.";
  return check;
}

app.post("/api/study/check", express.json({ limit: "64kb" }), async (req, res) => {
  try {
    if (!(await diamondFor(req))) return res.status(403).json({ error: "Study is part of Minimalist Diamond." });
  } catch {
    return res.status(503).json({ error: "Couldn't check your Diamond right now. Try again in a moment." });
  }
  if (!chatReady()) return res.status(503).json({ error: "The AI isn't set up, so it can't check answers. Use Show answer instead.", noAi: true });
  const check = checkRequest(req.body);
  if (typeof check === "string") return res.status(400).json({ error: check });
  if (!underCheckLimit(req.ip)) return res.status(429).json({ error: "That's a lot of checks. Wait a few minutes, or use Show answer." });
  if (!underDailyCheckLimit()) return res.status(429).json({ error: "The AI has checked all it can today. Use Show answer instead." });

  const stop = new AbortController();
  res.on("close", () => stop.abort());
  try {
    res.json(await checkAnswer(check, stop.signal));
  } catch (err) {
    if (stop.signal.aborted) return;
    if (err instanceof StudyError) return res.status(err.status).json({ error: err.message });
    console.warn("Study check failed:", err.status ?? "", err.message);
    res.status(502).json({ error: chatErrorMessage(err) });
  }
});

/* Bananapad: pictures from a prompt (see pictures.js). Each one costs about
   4 cents of the studio's Gemini money, so there are limits for each visitor,
   each day and each month (PICTURES_DAILY_LIMIT, 30, and
   PICTURES_MONTHLY_LIMIT, 300, unless set on Render). */

const underPictureLimit = perVisitorLimit(8, 10 * 60 * 1000);
const pictureLimits = {
  day: Number(process.env.PICTURES_DAILY_LIMIT) || 30,
  month: Number(process.env.PICTURES_MONTHLY_LIMIT) || 300,
};

async function diamondOnly(req, res) {
  try {
    if (await diamondFor(req)) return true;
    res.status(403).json({ error: "Bananapad is part of Minimalist Diamond." });
  } catch {
    res.status(503).json({ error: "Couldn't check your Diamond right now. Try again in a moment." });
  }
  return false;
}

app.get("/api/pictures", async (req, res) => {
  if (!(await diamondOnly(req, res))) return;
  res.set("Cache-Control", "no-store");
  res.json({
    ready: picturesReady(),
    shapes: SHAPES,
    styles: Object.keys(STYLES),
    left: picturesReady() ? await leftToday("pictures", pictureLimits) : 0,
  });
});

app.post("/api/pictures", express.json({ limit: "9mb" }), async (req, res) => {
  if (!(await diamondOnly(req, res))) return;
  if (!picturesReady()) return res.status(503).json({ error: "Bananapad isn't set up yet: it needs the studio's GEMINI_API_KEY on Render." });
  let request;
  try {
    request = readRequest(req.body);
  } catch (err) {
    return res.status(err.status ?? 400).json({ error: err.message });
  }
  if (!underPictureLimit(req.ip)) return res.status(429).json({ error: "That's a lot of pictures. Wait a few minutes." });
  const allowance = await takeOne("pictures", pictureLimits);
  if (allowance.over) {
    return res.status(429).json({ error: allowance.over === "day" ? "Bananapad has made all its pictures for today. Try again tomorrow." : "Bananapad has made all its pictures for this month." });
  }

  const stop = new AbortController();
  res.on("close", () => stop.abort());
  try {
    const picture = await makePicture(request, stop.signal);
    res.json({ ...picture, left: await leftToday("pictures", pictureLimits) });
  } catch (err) {
    // Closed the page while it was being made: Google may still charge, so it counts.
    if (stop.signal.aborted) return;
    // No picture, no cost: it doesn't count.
    await allowance.giveBack();
    if (err instanceof PictureError) return res.status(err.status).json({ error: err.message });
    console.warn("Bananapad failed:", err.message);
    res.status(502).json({ error: "Couldn't make the picture right now. Try again in a moment." });
  }
});

/* Accounts */

function accountFailed(res, err) {
  if (err instanceof AccountError) return res.status(err.status).json({ error: err.message });
  console.warn("Account error:", err.message);
  res.status(500).json({ error: "Something went wrong. Try again in a moment." });
}

function accountsOff(res) {
  if (accountsOn) return false;
  res.status(503).json({ error: "Accounts aren't switched on yet: a parent needs to add a database (DATABASE_URL) on Render." });
  return true;
}

async function needUser(req, res) {
  if (accountsOff(res)) return null;
  const user = await signedInUser(req);
  if (!user) res.status(401).json({ error: "You're signed out. Sign in again." });
  return user;
}

async function describe(req, user) {
  return publicUser(user, Boolean(await diamondFor(req, user).catch(() => null)));
}

// Signing in: Diamond on this device joins the account, and Diamond on the
// account works on this device.
async function startSession(req, res, user) {
  setCookie(req, res, SESSION_COOKIE, makeSession(user));
  const code = readCookie(req, DIAMOND_COOKIE);
  if (code && !user.diamond && (await isMember(code).catch(() => false))) {
    await setDiamond(user, code);
    user.diamond = code;
  }
}

// Signing out on a shared computer also takes the account's Diamond off it.
function endSession(req, res, user) {
  setCookie(req, res, SESSION_COOKIE, "");
  if (user?.diamond && readCookie(req, DIAMOND_COOKIE) === user.diamond) setCookie(req, res, DIAMOND_COOKIE, "");
}

const smallJson = express.json({ limit: "4kb" });

app.get("/api/account", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const user = await signedInUser(req);
  res.json({ ready: accountsOn, user: user ? await describe(req, user) : null });
});

app.post("/api/account/signup", smallJson, async (req, res) => {
  if (accountsOff(res)) return;
  if (!underSignupLimit(req.ip)) return res.status(429).json({ error: "Too many new accounts from here. Try again later." });
  try {
    const user = await signUp(req.body?.name, req.body?.password);
    await startSession(req, res, user);
    res.json({ user: await describe(req, user) });
  } catch (err) {
    accountFailed(res, err);
  }
});

app.post("/api/account/login", smallJson, async (req, res) => {
  if (accountsOff(res)) return;
  if (!underLoginLimit(req.ip)) return res.status(429).json({ error: "Too many tries. Wait a few minutes." });
  try {
    const user = await logIn(req.body?.name, req.body?.password);
    await startSession(req, res, user);
    res.json({ user: await describe(req, user) });
  } catch (err) {
    accountFailed(res, err);
  }
});

app.post("/api/account/logout", async (req, res) => {
  endSession(req, res, await signedInUser(req));
  res.json({ ok: true });
});

app.post("/api/account/password", smallJson, async (req, res) => {
  const user = await needUser(req, res);
  if (!user) return;
  if (!underLoginLimit(req.ip)) return res.status(429).json({ error: "Too many tries. Wait a few minutes." });
  try {
    const updated = await changePassword(user, req.body?.current, req.body?.password);
    setCookie(req, res, SESSION_COOKIE, makeSession(updated));
    res.json({ ok: true });
  } catch (err) {
    accountFailed(res, err);
  }
});

app.post("/api/account/delete", smallJson, async (req, res) => {
  const user = await needUser(req, res);
  if (!user) return;
  if (!underLoginLimit(req.ip)) return res.status(429).json({ error: "Too many tries. Wait a few minutes." });
  try {
    await deleteAccount(user, req.body?.password);
    endSession(req, res, user);
    res.json({ ok: true });
  } catch (err) {
    accountFailed(res, err);
  }
});

// The Desktop's settings, notes and code, kept on the account.
app.get("/api/account/data", async (req, res) => {
  const user = await needUser(req, res);
  if (!user) return;
  res.set("Cache-Control", "no-store");
  res.json(readData(user));
});

app.put("/api/account/data", express.json({ limit: "300kb" }), async (req, res) => {
  const user = await needUser(req, res);
  if (!user) return;
  try {
    await saveData(user, req.body?.data, req.body?.at);
    res.json({ ok: true });
  } catch (err) {
    accountFailed(res, err);
  }
});

/* Chat: friends and messages (see friends.js). Everything needs an account. */

// Runs a chat action for the signed-in person and sends back its result.
const forUser = (action) => async (req, res) => {
  const user = await needUser(req, res);
  if (!user) return;
  res.set("Cache-Control", "no-store");
  try {
    res.json((await action(user, req)) ?? { ok: true });
  } catch (err) {
    accountFailed(res, err);
  }
};

// New messages and friend requests, as they happen.
app.get("/api/live", async (req, res) => {
  const user = await needUser(req, res);
  if (!user) return;
  if (!watch(user, res)) res.status(429).json({ error: "Chat is open in too many tabs. Close some." });
});

app.get("/api/friends", forUser((user) => listFriends(user)));
app.post("/api/friends/add", smallJson, forUser((user, req) => addFriend(user, req.body?.name)));
app.post("/api/friends/answer", smallJson, forUser((user, req) => answerRequest(user, req.body?.name, req.body?.accept === true)));
app.post("/api/friends/remove", smallJson, forUser((user, req) => removeFriend(user, req.body?.name)));
app.post("/api/friends/block", smallJson, forUser((user, req) => block(user, req.body?.name)));
app.post("/api/friends/unblock", smallJson, forUser((user, req) => unblock(user, req.body?.name)));
app.get("/api/messages/:name", forUser((user, req) => readMessages(user, req.params.name, req.query.before)));
app.post("/api/messages/:name", express.json({ limit: "16kb" }), forUser((user, req) => sendMessage(user, req.params.name, req.body?.text)));
app.post("/api/messages/:name/read", smallJson, forUser((user, req) => markRead(user, req.params.name, req.body?.upTo)));

// Watch: video search, and thumbnails served from here so they load even
// where YouTube's image server is blocked.
app.get("/api/videos", async (req, res) => {
  const query = String(req.query.q ?? "").trim().slice(0, 100);
  if (!query) return res.status(400).json({ error: "Type something to search for." });
  try {
    res.json({ videos: await searchVideos(query) });
  } catch (err) {
    console.warn("Video search failed:", err.message);
    res.status(502).json({ error: "Couldn't reach YouTube. Try again in a moment." });
  }
});

app.get("/api/thumb/:id", (req, res) => {
  if (!/^[\w-]{11}$/.test(req.params.id)) return res.status(400).end();
  return sendImage(res, `https://i.ytimg.com/vi/${req.params.id}/mqdefault.jpg`);
});

// Apps: site icons, served from here for the same reason.
app.get("/api/icon/:domain", (req, res) => {
  const { domain } = req.params;
  if (domain.length > 100 || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(domain)) return res.status(400).end();
  return sendImage(res, `https://www.google.com/s2/favicons?domain=${domain}&sz=64`);
});

async function sendImage(res, url) {
  const upstream = await fetch(url, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  const type = upstream?.headers.get("content-type") ?? "";
  if (!upstream?.ok || !type.startsWith("image/")) return res.status(404).end();
  res.set("Content-Type", type);
  res.set("Cache-Control", "public, max-age=86400");
  res.send(Buffer.from(await upstream.arrayBuffer()));
}

app.use((req, res) => {
  res.status(404).sendFile(join(publicPath, "404.html"));
});

const server = createServer(app);

// Proxied traffic goes through a Wisp websocket at /wisp/.
server.on("upgrade", (req, socket, head) => {
  if (req.url.endsWith("/wisp/")) {
    wisp.routeRequest(req, socket, head);
  } else {
    socket.end();
  }
});

server.listen(port, () => {
  console.log(`Minimalist is running at http://localhost:${port}`);
});

function shutdown() {
  console.log("Shutting down...");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
