// Chat: friends and messages between Minimalist accounts.
//
// It's made for kids, so it's friends only: you add someone by typing their
// exact account name, they have to say yes, and only then can you message
// each other. There's no list of people, no search and no group rooms.
// Messages are text only (the page shows links as plain text). Either person
// can remove or block the other, which also deletes their messages.
//
// New messages and friend requests reach open pages straight away through
// server-sent events (watch()).

import { AccountError, accountStore, findUser } from "./accounts.js";

export const MESSAGE_MAX = 1000;
const PAGE = 50;
const MAX_FRIENDS = 200;
const MAX_WAITING = 20; // requests sent that haven't been answered yet

const store = () => accountStore();

// Counts what one account does, so nobody can flood others.
function perUserLimit(limit, windowMs) {
  const recent = new Map();
  return (id) => {
    const now = Date.now();
    if (recent.size > 5000) recent.clear();
    const times = (recent.get(id) ?? []).filter((time) => now - time < windowMs);
    const allowed = times.length < limit;
    if (allowed) times.push(now);
    recent.set(id, times);
    return allowed;
  };
}

const underRequestLimit = perUserLimit(20, 60 * 60 * 1000);
const underMessageLimit = perUserLimit(30, 60 * 1000);
const underBurstLimit = perUserLimit(6, 5 * 1000);

/* ---------- Live updates ---------- */

// Open pages, by account id.
const listeners = new Map();
const MAX_PAGES = 6;

// Streams events to one open page until it closes. Returns false if this
// account already has too many pages open.
export function watch(user, res) {
  const pages = listeners.get(user.id) ?? new Set();
  if (pages.size >= MAX_PAGES) return false;
  const wasOnline = pages.size > 0;
  pages.add(res);
  listeners.set(user.id, pages);
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    "x-accel-buffering": "no",
  });
  res.write("retry: 5000\n\n");
  // Something every 25 seconds keeps the connection open through
  // Cloudflare and Render, which close quiet ones.
  const ping = setInterval(() => res.write(": ping\n\n"), 25000);
  res.on("close", () => {
    clearInterval(ping);
    pages.delete(res);
    if (pages.size) return;
    listeners.delete(user.id);
    // Reloading the page shouldn't flash "offline", so wait a moment.
    setTimeout(() => {
      if (!listeners.has(user.id)) announce(user, false);
    }, 4000);
  });
  if (!wasOnline) announce(user, true);
  return true;
}

function tell(id, event, data = {}) {
  for (const res of listeners.get(id) ?? []) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export const isOnline = (id) => listeners.has(id);

// Tells someone's friends that they came online or went offline.
async function announce(user, online) {
  try {
    for (const f of await store().friendshipsOf(user.id)) {
      if (f.status === "friend") tell(f.id, "presence", { name: user.name, online });
    }
  } catch (err) {
    console.warn("Chat presence failed:", err.message);
  }
}

/* ---------- Friends ---------- */

// The other person, by name. Errors are the same whether the name doesn't
// exist or they've blocked you, so blocking can't be detected.
async function other(user, name, { forFriend = false } = {}) {
  const clean = String(name ?? "").trim();
  if (!clean) throw new AccountError("Type your friend's account name.");
  const them = await findUser(clean);
  if (them?.id === user.id) throw new AccountError("That's you!");
  if (!them) throw new AccountError(forFriend ? `There's no account called ${clean.slice(0, 20)}. Check the spelling.` : "That person isn't in your friends.", 404);
  return them;
}

async function friendOnly(user, name) {
  const them = await other(user, name);
  const friendship = await store().friendship(user.id, them.id);
  if (friendship?.status !== "friend") throw new AccountError(`You and ${them.name} aren't friends.`, 403);
  return them;
}

// Friends, requests and blocked people, with the latest message and how
// many are unread for each friend.
export async function listFriends(user) {
  const [all, blocked, last, unread] = await Promise.all([
    store().friendshipsOf(user.id),
    store().blocksOf(user.id),
    store().lastMessages(user.id),
    store().unreadCounts(user.id),
  ]);
  const friends = all.map((f) => {
    const message = last[f.id];
    return {
      name: f.name,
      status: f.status === "friend" ? "friend" : f.asked_by === user.id ? "sent" : "asked",
      online: f.status === "friend" && isOnline(f.id),
      since: f.at,
      unread: f.status === "friend" ? unread[f.id] ?? 0 : 0,
      last: message && { text: message.body.slice(0, 120), at: message.at, mine: message.sender === user.id },
    };
  });
  friends.sort((a, b) => (b.last?.at ?? b.since) - (a.last?.at ?? a.since));
  return { friends, blocked: blocked.map((b) => b.name) };
}

export async function addFriend(user, name) {
  const them = await other(user, name, { forFriend: true });
  const blockedThem = (await store().blocksOf(user.id)).some((b) => b.id === them.id);
  if (blockedThem) throw new AccountError(`You blocked ${them.name}. Unblock them first (in Chat, under Blocked).`, 409);
  const friendship = await store().friendship(user.id, them.id);
  if (friendship?.status === "friend") throw new AccountError(`You and ${them.name} are already friends.`, 409);
  if (friendship?.asked_by === user.id) throw new AccountError(`You already asked ${them.name}. They need to say yes.`, 409);
  // They asked first: this says yes.
  if (friendship) return answerRequest(user, them.name, true);

  if (!underRequestLimit(user.id)) throw new AccountError("That's a lot of friend requests. Try again in an hour.", 429);
  const mine = await store().friendshipsOf(user.id);
  if (mine.filter((f) => f.status === "friend").length >= MAX_FRIENDS) throw new AccountError("You have a lot of friends already. Remove someone first.", 409);
  if (mine.filter((f) => f.status !== "friend" && f.asked_by === user.id).length >= MAX_WAITING) {
    throw new AccountError("You have a lot of requests waiting. Wait for people to answer, or cancel some.", 409);
  }
  // Someone who blocked you never sees the request, but it looks sent to you.
  if (await store().blocked(user.id, them.id)) return { name: them.name, status: "sent" };
  await store().saveFriendship(user.id, them.id, "asked", user.id);
  tell(them.id, "friends");
  tell(user.id, "friends");
  return { name: them.name, status: "sent" };
}

export async function answerRequest(user, name, accept) {
  const them = await other(user, name);
  const friendship = await store().friendship(user.id, them.id);
  if (!friendship || friendship.status === "friend" || friendship.asked_by === user.id) {
    throw new AccountError("That request isn't there anymore.", 404);
  }
  if (accept) await store().saveFriendship(user.id, them.id, "friend", friendship.asked_by);
  else await store().endFriendship(user.id, them.id);
  tell(them.id, "friends");
  tell(user.id, "friends");
  return { name: them.name, status: accept ? "friend" : "none" };
}

// Unfriends, cancels a request or turns one down. Their messages are deleted.
export async function removeFriend(user, name) {
  const them = await other(user, name);
  await store().endFriendship(user.id, them.id);
  tell(them.id, "friends", { gone: user.name });
  tell(user.id, "friends");
}

export async function block(user, name) {
  const them = await other(user, name, { forFriend: true });
  await store().endFriendship(user.id, them.id);
  await store().block(user.id, them.id);
  tell(them.id, "friends", { gone: user.name });
  tell(user.id, "friends");
}

export async function unblock(user, name) {
  const them = await other(user, name);
  await store().unblock(user.id, them.id);
  tell(user.id, "friends");
}

/* ---------- Messages ---------- */

// Keeps line breaks, removes other invisible control characters.
export function cleanText(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F​-‏‪-‮⁦-⁩]/g, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

const shown = (message, user) => ({ id: message.id, text: message.body, at: message.at, mine: message.sender === user.id });

export async function readMessages(user, name, before) {
  const them = await friendOnly(user, name);
  const list = await store().messages(user.id, them.id, Number(before) || 0, PAGE);
  return { name: them.name, messages: list.map((m) => shown(m, user)), more: list.length === PAGE };
}

export async function sendMessage(user, name, text) {
  const them = await friendOnly(user, name);
  const body = cleanText(text);
  if (!body) throw new AccountError("Write something first.");
  if (body.length > MESSAGE_MAX) throw new AccountError(`Messages can be up to ${MESSAGE_MAX} characters.`, 413);
  if (!underBurstLimit(user.id) || !underMessageLimit(user.id)) throw new AccountError("Slow down a little, then send it again.", 429);
  if (await store().blocked(user.id, them.id)) throw new AccountError(`You and ${them.name} aren't friends.`, 403);
  const message = await store().addMessage(user.id, them.id, body);
  // Your own message counts as read up to here.
  await store().setRead(user.id, them.id, message.id);
  tell(them.id, "chat", { from: user.name, message: shown(message, them) });
  tell(user.id, "chat", { from: them.name, message: shown(message, user) });
  return shown(message, user);
}

export async function markRead(user, name, upTo) {
  const them = await friendOnly(user, name);
  const id = Math.floor(Number(upTo));
  if (!Number.isSafeInteger(id) || id < 1) throw new AccountError("That message isn't there.");
  await store().setRead(user.id, them.id, id);
  tell(user.id, "read", { name: them.name });
}
