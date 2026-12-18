"use strict";
/*global MinimalistAccount*/

// Chat, a Diamond app: message your friends. It's friends only: you add
// someone by their exact account name and they have to say yes. It needs an
// account, and accounts need a database on Render. The server side is
// src/friends.js.
//
// desktop.js calls ChatApp.start(kit) once, ChatApp.setUser(ready, user)
// whenever the account changes, and ChatApp.build(body, win) for the window.
// While someone's signed in, new messages arrive through /api/live even when
// the window is closed, so the dock can show how many are unread.

window.ChatApp = (() => {
  let kit;
  let ready = false; // accounts are switched on
  let me = null; // the signed-in account
  let friends = [];
  let blocked = [];
  let loaded = false;
  let loadedOnce = false; // so the first load doesn't announce old requests
  let loadError = "";
  let live = null;
  let retryTimer = 0;
  let retries = 0;
  let refreshTimer = 0;
  const drafts = new Map();
  // The open Chat window: { win, root, side, main, open, messages, more, log, ... }.
  let ui = null;

  const MAX = 1000;
  const SAFETY = "Only add people you know in real life. If anyone is mean or makes you feel uncomfortable, block them and tell a parent or teacher.";

  async function call(path, body) {
    const res = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Something went wrong. Try again in a moment.");
    return data;
  }

  const path = (name) => `/api/messages/${encodeURIComponent(name)}`;
  const friend = (name) => friends.find((f) => f.name === name);
  const requests = () => friends.filter((f) => f.status === "asked");

  /* ---------- Keeping up to date ---------- */

  async function refresh() {
    if (!me) return;
    try {
      const before = new Set(requests().map((f) => f.name));
      ({ friends, blocked } = await call("/api/friends"));
      loaded = true;
      loadError = "";
      for (const f of requests()) {
        if (!before.has(f.name) && loadedOnce) kit.showMessage(`${f.name} wants to be your friend.`, "Click to answer in Chat", () => openWith(null));
      }
      loadedOnce = true;
    } catch (err) {
      loadError = err.message;
    }
    updateBadge();
    renderSide();
    if (ui?.open && !friend(ui.open)?.status) closeChat();
  }

  function refreshSoon() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refresh, 250);
  }

  function updateBadge() {
    const count = friends.reduce((sum, f) => sum + f.unread, 0) + requests().length;
    kit.setBadge("chat", count);
  }

  function connect() {
    disconnect();
    if (!me || typeof EventSource === "undefined") return;
    live = new EventSource("/api/live");
    live.addEventListener("open", () => {
      retries = 0;
      // Catch up on anything sent while the connection was down.
      refresh();
      if (ui?.open) loadMessages(ui.open);
    });
    live.addEventListener("friends", (e) => {
      const { gone } = JSON.parse(e.data || "{}");
      if (gone && ui?.open === gone) closeChat();
      refreshSoon();
    });
    live.addEventListener("read", refreshSoon);
    live.addEventListener("presence", (e) => {
      const { name, online } = JSON.parse(e.data);
      const f = friend(name);
      if (!f) return;
      f.online = online;
      renderSide();
      if (ui?.open === name) paintStatus();
    });
    live.addEventListener("chat", (e) => received(JSON.parse(e.data)));
    // The browser tries again by itself after a dropped connection, but not
    // after an error reply, so try again later in that case.
    live.addEventListener("error", () => {
      if (live?.readyState !== EventSource.CLOSED) return;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(connect, Math.min(60000, 5000 * 2 ** retries++));
    });
  }

  function disconnect() {
    clearTimeout(retryTimer);
    live?.close();
    live = null;
  }

  // A message arrived (or one you sent from another tab).
  async function received({ from, message }) {
    if (ui?.open === from) {
      addMessage(message);
      if (!message.mine && looking()) await markRead();
    } else if (!message.mine) {
      const preview = message.text.length > 60 ? `${message.text.slice(0, 60)}…` : message.text;
      kit.showMessage(`${from}: ${preview}`, "Click to open the chat", () => openWith(from));
    }
    refreshSoon();
  }

  /* ---------- The account ---------- */

  function setUser(accountsReady, user) {
    ready = accountsReady;
    const changed = (user?.name ?? null) !== (me?.name ?? null);
    me = user;
    if (!changed && (loaded || !me)) return;
    friends = [];
    blocked = [];
    loaded = false;
    loadedOnce = false;
    drafts.clear();
    if (ui) ui.open = null;
    updateBadge();
    if (me) {
      connect();
      refresh();
    } else {
      disconnect();
    }
    if (ui) render();
  }

  /* ---------- The window ---------- */

  function build(body, win) {
    const root = kit.el("div", { class: "dm" });
    body.append(root);
    ui = { win, root, open: null, messages: [], more: false };
    // Clicking the window counts as reading what's showing.
    root.addEventListener("pointerdown", () => {
      if (ui?.open && friend(ui.open)?.unread) markRead();
    });
    win.cleanup.push(() => {
      if (ui?.root === root) ui = null;
    });
    render();
    if (me) refresh();
  }

  // Opens Chat, at one friend's messages if given.
  function openWith(name) {
    kit.openApp("chat");
    if (name && ui && friend(name)?.status === "friend") openChat(name);
  }

  function render() {
    const { el } = kit;
    kit.setTitle?.(ui.win, "Chat");
    if (!ready) {
      ui.root.replaceChildren(el("div", { class: "dm-gate" },
        kit.tile("chat"),
        el("h2", {}, "Chat with your friends"),
        el("p", {}, "Chat needs accounts, and they aren't switched on yet: a parent needs to add a database (DATABASE_URL) on Render.")));
      return;
    }
    if (!me) {
      ui.root.replaceChildren(el("div", { class: "dm-gate" },
        kit.tile("chat"),
        el("h2", {}, "Chat with your friends"),
        el("p", {}, "Sign in or make an account (no email needed). Then add friends by their account name."),
        el("div", { class: "dm-gate-form" }, MinimalistAccount.form({ onDone: kit.signedIn })),
        el("p", { class: "dm-tip" }, SAFETY)));
      return;
    }
    ui.side = el("aside", { class: "dm-side" });
    ui.main = el("section", { class: "dm-main" });
    ui.root.replaceChildren(ui.side, ui.main);
    renderSide();
    renderMain();
  }

  /* The list of friends */

  function renderSide() {
    if (!ui?.side) return;
    const { el } = kit;
    const input = el("input", {
      name: "friend", placeholder: "Their account name", autocomplete: "off", spellcheck: "false",
      autocapitalize: "off", maxlength: "20", "aria-label": "Your friend's account name",
    });
    const addButton = el("button", { type: "submit", class: "btn small" }, "Add");
    const addForm = el("form", { class: "dm-add", onsubmit: async (e) => {
      e.preventDefault();
      if (!input.value.trim()) return input.focus();
      addButton.disabled = true;
      try {
        const result = await call("/api/friends/add", { name: input.value.trim() });
        input.value = "";
        if (result.status === "friend") {
          kit.showMessage(`You and ${result.name} are friends now!`);
          await refresh();
          openChat(result.name);
        } else {
          kit.showMessage(`Friend request sent to ${result.name}. You can chat once they say yes.`);
          refresh();
        }
      } catch (err) {
        kit.showMessage(err.message);
      }
      addButton.disabled = false;
    } }, input, addButton);

    const rows = [];
    const label = (text) => el("p", { class: "dm-label" }, text);
    const asked = requests();
    if (asked.length) {
      rows.push(label("Friend requests"));
      for (const f of asked) {
        rows.push(el("div", { class: "dm-row request" },
          avatar(f.name),
          el("div", { class: "dm-row-text" }, el("strong", {}, f.name), el("small", {}, "wants to be your friend")),
          el("div", { class: "dm-row-actions" },
            el("button", { type: "button", class: "btn small", onclick: () => answer(f.name, true) }, "Accept"),
            el("button", { type: "button", class: "btn ghost small", onclick: () => answer(f.name, false) }, "No"))));
      }
    }

    const mates = friends.filter((f) => f.status === "friend");
    if (mates.length || asked.length) rows.push(label("Friends"));
    for (const f of mates) {
      const preview = f.last ? `${f.last.mine ? "You: " : ""}${f.last.text.replace(/\s+/g, " ")}` : "Say hi!";
      rows.push(el("button", {
        type: "button",
        class: `dm-row friend${ui.open === f.name ? " open" : ""}${f.unread ? " unread" : ""}`,
        onclick: () => openChat(f.name),
      },
      avatar(f.name, f.online),
      el("div", { class: "dm-row-text" },
        el("strong", {}, f.name),
        el("small", {}, preview)),
      el("div", { class: "dm-row-end" },
        f.last ? el("time", {}, when(f.last.at, true)) : "",
        f.unread ? el("span", { class: "dm-count" }, f.unread > 99 ? "99+" : String(f.unread)) : "")));
    }
    if (loaded && !mates.length) {
      rows.push(el("div", { class: "dm-none" },
        el("strong", {}, "No friends here yet"),
        el("span", {}, "Type a friend's account name above. They'll get a request, and once they say yes you can chat.")));
    }

    const sent = friends.filter((f) => f.status === "sent");
    if (sent.length) {
      rows.push(label("Waiting for them to say yes"));
      for (const f of sent) {
        rows.push(el("div", { class: "dm-row" },
          avatar(f.name),
          el("div", { class: "dm-row-text" }, el("strong", {}, f.name), el("small", {}, "Request sent")),
          el("div", { class: "dm-row-actions" },
            el("button", { type: "button", class: "btn ghost small", onclick: () => remove(f.name, false) }, "Cancel"))));
      }
    }

    if (blocked.length) {
      rows.push(el("details", { class: "dm-blocked" },
        el("summary", {}, `Blocked (${blocked.length})`),
        ...blocked.map((name) => el("div", { class: "dm-row" },
          avatar(name),
          el("div", { class: "dm-row-text" }, el("strong", {}, name)),
          el("div", { class: "dm-row-actions" },
            el("button", { type: "button", class: "btn ghost small", onclick: () => unblock(name) }, "Unblock"))))));
    }
    if (loadError) rows.push(el("p", { class: "dm-error" }, loadError));

    // Keep what's typed in the add box when the list redraws.
    const old = ui.side.querySelector(".dm-add input");
    if (old) {
      input.value = old.value;
      if (document.activeElement === old) queueMicrotask(() => input.focus());
    }
    const list = el("div", { class: "dm-list" }, ...rows);
    const oldList = ui.side.querySelector(".dm-list");
    ui.side.replaceChildren(
      el("header", { class: "dm-side-head" },
        el("h2", {}, "Chat"),
        el("span", { class: "dm-me", title: "Your account name: friends add you with it" }, avatar(me.name, true), me.name)),
      addForm,
      list);
    if (oldList) list.scrollTop = oldList.scrollTop;
  }

  function avatar(name, online = false) {
    // A color from the name, so each friend looks a little different.
    let hash = 0;
    for (const char of name.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return kit.el("span", { class: `dm-avatar${online ? " online" : ""}`, style: `--hue: ${hash % 360}`, "aria-hidden": "true" }, name[0].toUpperCase());
  }

  /* One conversation */

  function renderMain() {
    if (!ui?.main) return;
    const { el } = kit;
    ui.root.classList.toggle("talking", Boolean(ui.open));
    kit.setTitle?.(ui.win, ui.open ? `Chat · ${ui.open}` : "Chat");
    if (!ui.open) {
      ui.log = null;
      ui.main.replaceChildren(el("div", { class: "dm-empty" },
        kit.tile("chat"),
        el("h2", {}, "Your chats"),
        el("p", {}, `Friends add you with your account name, ${me.name}. Pick a friend on the left to chat.`),
        el("p", { class: "dm-tip" }, SAFETY)));
      return;
    }

    const name = ui.open;
    ui.status = el("small", {});
    ui.headAvatar = avatar(name);
    const head = el("header", { class: "dm-head" },
      el("button", { type: "button", class: "dm-back", "aria-label": "Back to friends", onclick: closeChat, html: kit.svg('<path d="M15 5l-7 7 7 7"/>') }),
      ui.headAvatar,
      el("div", { class: "dm-head-text" }, el("strong", {}, name), ui.status),
      el("div", { class: "dm-head-actions" },
        el("button", { type: "button", class: "btn ghost small", onclick: () => remove(name, true) }, "Remove"),
        el("button", { type: "button", class: "btn danger small", onclick: () => blockFriend(name) }, "Block")));
    paintStatus();

    ui.log = el("div", { class: "dm-log", role: "log", "aria-live": "polite" });
    const box = el("textarea", { rows: "1", maxlength: String(MAX), placeholder: `Message ${name}`, "aria-label": `Message ${name}` });
    box.value = drafts.get(name) ?? "";
    const counter = el("span", { class: "dm-counter" });
    const send = el("button", { type: "submit", class: "dm-send", "aria-label": "Send", html: kit.svg('<path d="M5 12h13"/><path d="M13 6l6 6-6 6"/>') });
    // The box grows with what's typed, up to a few lines (2px for its border).
    const grow = () => {
      box.style.height = "auto";
      box.style.height = `${Math.min(box.scrollHeight + 2, 140)}px`;
      box.style.overflowY = box.scrollHeight + 2 > 140 ? "auto" : "hidden";
      const left = MAX - box.value.length;
      counter.textContent = left < 150 ? String(left) : "";
      send.disabled = !box.value.trim();
    };
    box.addEventListener("input", () => {
      drafts.set(name, box.value);
      grow();
    });
    box.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
    const form = el("form", { class: "dm-compose", onsubmit: async (e) => {
      e.preventDefault();
      const text = box.value.trim();
      if (!text || send.disabled) return;
      send.disabled = true;
      try {
        const message = await call(path(name), { text });
        box.value = "";
        drafts.delete(name);
        if (ui?.open === name) addMessage(message);
        refreshSoon();
      } catch (err) {
        kit.showMessage(err.message);
      }
      grow();
      box.focus();
    } }, box, counter, send);

    ui.main.replaceChildren(head, ui.log, form);
    grow();
    ui.log.append(el("p", { class: "dm-loading" }, "Loading…"));
    loadMessages(name);
    if (matchMedia("(hover: hover)").matches) box.focus();
  }

  function paintStatus() {
    if (!ui?.status || !ui.open) return;
    const online = Boolean(friend(ui.open)?.online);
    ui.status.textContent = online ? "Online" : "Offline";
    ui.status.classList.toggle("online", online);
    ui.headAvatar.classList.toggle("online", online);
  }

  function openChat(name) {
    if (!ui) return;
    ui.open = name;
    ui.messages = [];
    ui.more = false;
    renderSide();
    renderMain();
  }

  function closeChat() {
    if (!ui) return;
    ui.open = null;
    renderSide();
    renderMain();
  }

  async function loadMessages(name, older = false) {
    try {
      const before = older ? ui.messages[0]?.id : undefined;
      const data = await call(`${path(name)}${before ? `?before=${before}` : ""}`);
      if (ui?.open !== name) return;
      if (older) {
        ui.messages = [...data.messages, ...ui.messages];
      } else {
        // Keep anything that arrived while this was loading.
        const ids = new Set(data.messages.map((m) => m.id));
        ui.messages = [...data.messages, ...ui.messages.filter((m) => !ids.has(m.id) && m.id > (data.messages.at(-1)?.id ?? 0))];
      }
      ui.more = data.more;
      paintLog(older ? "keep" : "bottom");
      if (looking() && friend(name)?.unread) markRead();
    } catch (err) {
      if (ui?.open !== name || !ui.log) return;
      ui.log.replaceChildren(kit.el("p", { class: "dm-error" }, err.message));
    }
  }

  function addMessage(message) {
    if (!ui?.log || ui.messages.some((m) => m.id === message.id)) return;
    ui.messages.push(message);
    const nearBottom = ui.log.scrollHeight - ui.log.scrollTop - ui.log.clientHeight < 120;
    paintLog(nearBottom || message.mine ? "bottom" : "keep");
  }

  function paintLog(scroll) {
    const { el } = kit;
    const log = ui.log;
    if (!log) return;
    const fromBottom = log.scrollHeight - log.scrollTop;
    const items = [];
    if (ui.more) {
      items.push(el("button", { type: "button", class: "btn ghost small dm-older", onclick: () => loadMessages(ui.open, true) }, "Show older messages"));
    }
    if (!ui.messages.length) {
      items.push(el("div", { class: "dm-start" },
        avatar(ui.open, false),
        el("strong", {}, `You and ${ui.open} are friends`),
        el("span", {}, "Say hi! Messages are just text, and links don't open.")));
    }
    let day = "";
    let previous = null;
    for (const message of ui.messages) {
      const date = new Date(message.at);
      const thisDay = date.toDateString();
      if (thisDay !== day) {
        day = thisDay;
        previous = null;
        items.push(el("p", { class: "dm-day" }, dayName(date)));
      }
      // Messages sent close together sit closer together.
      const grouped = previous && previous.mine === message.mine && message.at - previous.at < 3 * 60 * 1000;
      items.push(el("div", { class: `dm-msg ${message.mine ? "mine" : "theirs"}${grouped ? " grouped" : ""}` },
        el("p", {}, message.text),
        el("time", { datetime: date.toISOString(), title: date.toLocaleString() }, when(message.at))));
      previous = message;
    }
    log.replaceChildren(...items);
    if (scroll === "bottom") log.scrollTop = log.scrollHeight;
    else log.scrollTop = log.scrollHeight - fromBottom;
  }

  // Whether the person can see the open conversation right now.
  const looking = () => Boolean(ui?.open && !ui.win.min && document.visibilityState === "visible");

  async function markRead() {
    const name = ui?.open;
    const last = ui?.messages.filter((m) => !m.mine).at(-1);
    if (!name || !last) return;
    const f = friend(name);
    if (f) f.unread = 0;
    updateBadge();
    renderSide();
    await call(`${path(name)}/read`, { upTo: last.id }).catch(() => {});
  }

  /* Friends: answering, removing and blocking */

  async function answer(name, accept) {
    try {
      await call("/api/friends/answer", { name, accept });
      await refresh();
      if (accept) {
        kit.showMessage(`You and ${name} are friends now!`);
        openChat(name);
      }
    } catch (err) {
      kit.showMessage(err.message);
      refresh();
    }
  }

  async function remove(name, isFriend) {
    if (isFriend && !confirm(`Remove ${name} from your friends? Your messages with ${name} are deleted for both of you.`)) return;
    try {
      await call("/api/friends/remove", { name });
      if (ui?.open === name) closeChat();
      refresh();
    } catch (err) {
      kit.showMessage(err.message);
    }
  }

  async function blockFriend(name) {
    if (!confirm(`Block ${name}? They're removed from your friends, your messages are deleted, and they can't send you friend requests. You can unblock them later.`)) return;
    try {
      await call("/api/friends/block", { name });
      if (ui?.open === name) closeChat();
      kit.showMessage(`${name} is blocked. If they were mean or made you uncomfortable, tell a parent or teacher.`);
      refresh();
    } catch (err) {
      kit.showMessage(err.message);
    }
  }

  async function unblock(name) {
    try {
      await call("/api/friends/unblock", { name });
      kit.showMessage(`${name} is unblocked. Add them again if you want to be friends.`);
      refresh();
    } catch (err) {
      kit.showMessage(err.message);
    }
  }

  /* Dates */

  function when(at, short = false) {
    const date = new Date(at);
    const today = new Date().toDateString() === date.toDateString();
    if (short && !today) return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
    return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }

  function dayName(date) {
    const days = Math.round((new Date(new Date().toDateString()) - new Date(date.toDateString())) / 86400000);
    if (days === 0) return "Today";
    if (days === 1) return "Yesterday";
    return date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  }

  function start(desktopKit) {
    kit = desktopKit;
    // Coming back to the tab reads what's showing, and catches up.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible" || !me) return;
      if (looking() && friend(ui.open)?.unread) markRead();
      if (!live || live.readyState === EventSource.CLOSED) connect();
    });
  }

  return { start, setUser, build, openWith };
})();
