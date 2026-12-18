// Minimalist accounts: a name and a password, nothing else (no email, no
// real names). An account keeps someone's Diamond and their Desktop stuff
// (settings, notes, code) so it follows them to any device.
//
// Where accounts are kept:
//   DATABASE_URL set  -> that Postgres database (the live site needs this)
//   otherwise         -> data/accounts.json next to the code (fine on your
//                        own computer; on Render that file is wiped on every
//                        restart, so accounts stay off there without a database)
import { createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const NAME_RULE = /^[A-Za-z0-9_]{3,20}$/;
export const DATA_LIMIT = 256 * 1024;

export class AccountError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/* ---------- Storage ---------- */

const TABLE = `CREATE TABLE IF NOT EXISTS minimalist_users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  diamond TEXT,
  data TEXT,
  data_at BIGINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
)`;
const FIELDS = ["password", "version", "diamond", "data", "data_at"];

// Chat (see friends.js): friendships (asked or accepted), blocks, messages
// between two friends, and how far each person has read. A pair of people is
// always stored as (a, b) with a < b. Deleting an account deletes all of it.
const CHAT_TABLES = [
  `CREATE TABLE IF NOT EXISTS minimalist_friends (
    a INTEGER NOT NULL REFERENCES minimalist_users(id) ON DELETE CASCADE,
    b INTEGER NOT NULL REFERENCES minimalist_users(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    asked_by INTEGER NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (a, b)
  )`,
  `CREATE TABLE IF NOT EXISTS minimalist_blocks (
    blocker INTEGER NOT NULL REFERENCES minimalist_users(id) ON DELETE CASCADE,
    blocked INTEGER NOT NULL REFERENCES minimalist_users(id) ON DELETE CASCADE,
    PRIMARY KEY (blocker, blocked)
  )`,
  `CREATE TABLE IF NOT EXISTS minimalist_messages (
    id BIGSERIAL PRIMARY KEY,
    a INTEGER NOT NULL REFERENCES minimalist_users(id) ON DELETE CASCADE,
    b INTEGER NOT NULL REFERENCES minimalist_users(id) ON DELETE CASCADE,
    sender INTEGER NOT NULL,
    body TEXT NOT NULL,
    created_at BIGINT NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS minimalist_messages_pair ON minimalist_messages (a, b, id)",
  // Counts that must survive restarts, like how many pictures were made today.
  `CREATE TABLE IF NOT EXISTS minimalist_usage (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS minimalist_reads (
    user_id INTEGER NOT NULL REFERENCES minimalist_users(id) ON DELETE CASCADE,
    other_id INTEGER NOT NULL REFERENCES minimalist_users(id) ON DELETE CASCADE,
    last_read BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, other_id)
  )`,
];
// Only the newest messages between two people are kept.
export const KEEP_MESSAGES = 500;

const fromRow = (row) => (row ? { ...row, id: Number(row.id), data_at: Number(row.data_at), created_at: Number(row.created_at) } : null);
const pair = (x, y) => (x < y ? [x, y] : [y, x]);
const friendRow = (row) => row && { a: Number(row.a), b: Number(row.b), status: row.status, asked_by: Number(row.asked_by), created_at: Number(row.created_at) };
const messageRow = (row) => ({ id: Number(row.id), sender: Number(row.sender), body: row.body, at: Number(row.created_at) });

// Accounts in a SQL database. `query(text, params)` returns { rows }, like
// pg's Pool.query.
export async function sqlStore(query) {
  await query(TABLE);
  for (const table of CHAT_TABLES) await query(table);
  return {
    kind: "database",
    async byName(key) {
      return fromRow((await query("SELECT * FROM minimalist_users WHERE name_key = $1", [key])).rows[0]);
    },
    async byId(id) {
      return fromRow((await query("SELECT * FROM minimalist_users WHERE id = $1", [id])).rows[0]);
    },
    async create({ name, password }) {
      const { rows } = await query(
        "INSERT INTO minimalist_users (name, name_key, password, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT (name_key) DO NOTHING RETURNING *",
        [name, name.toLowerCase(), password, Date.now()],
      );
      return fromRow(rows[0]) ?? null;
    },
    async update(id, changes) {
      const keys = Object.keys(changes).filter((key) => FIELDS.includes(key));
      if (!keys.length) return;
      const sets = keys.map((key, i) => `${key} = $${i + 2}`).join(", ");
      await query(`UPDATE minimalist_users SET ${sets} WHERE id = $1`, [id, ...keys.map((key) => changes[key])]);
    },
    async remove(id) {
      await query("DELETE FROM minimalist_users WHERE id = $1", [id]);
    },

    /* Chat */
    async friendship(x, y) {
      const [a, b] = pair(x, y);
      return friendRow((await query("SELECT * FROM minimalist_friends WHERE a = $1 AND b = $2", [a, b])).rows[0]) ?? null;
    },
    async saveFriendship(x, y, status, askedBy) {
      const [a, b] = pair(x, y);
      await query(
        `INSERT INTO minimalist_friends (a, b, status, asked_by, created_at) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (a, b) DO UPDATE SET status = $3, asked_by = $4`,
        [a, b, status, askedBy, Date.now()],
      );
    },
    // Ends a friendship (or a request) and deletes their messages.
    async endFriendship(x, y) {
      const [a, b] = pair(x, y);
      await query("DELETE FROM minimalist_friends WHERE a = $1 AND b = $2", [a, b]);
      await query("DELETE FROM minimalist_messages WHERE a = $1 AND b = $2", [a, b]);
      await query("DELETE FROM minimalist_reads WHERE (user_id = $1 AND other_id = $2) OR (user_id = $2 AND other_id = $1)", [a, b]);
    },
    // Everyone this person is friends with or has a request with: [{ id, name, status, asked_by }].
    async friendshipsOf(id) {
      const { rows } = await query(
        `SELECT f.status, f.asked_by, f.created_at, u.id, u.name FROM minimalist_friends f
         JOIN minimalist_users u ON u.id = CASE WHEN f.a = $1 THEN f.b ELSE f.a END
         WHERE f.a = $1 OR f.b = $1`,
        [id],
      );
      return rows.map((row) => ({ id: Number(row.id), name: row.name, status: row.status, asked_by: Number(row.asked_by), at: Number(row.created_at) }));
    },
    async block(blocker, blocked) {
      await query("INSERT INTO minimalist_blocks (blocker, blocked) VALUES ($1, $2) ON CONFLICT DO NOTHING", [blocker, blocked]);
    },
    async unblock(blocker, blocked) {
      await query("DELETE FROM minimalist_blocks WHERE blocker = $1 AND blocked = $2", [blocker, blocked]);
    },
    async blocksOf(id) {
      const { rows } = await query(
        "SELECT u.id, u.name FROM minimalist_blocks k JOIN minimalist_users u ON u.id = k.blocked WHERE k.blocker = $1",
        [id],
      );
      return rows.map((row) => ({ id: Number(row.id), name: row.name }));
    },
    // True if either has blocked the other.
    async blocked(x, y) {
      const { rows } = await query(
        "SELECT 1 FROM minimalist_blocks WHERE (blocker = $1 AND blocked = $2) OR (blocker = $2 AND blocked = $1) LIMIT 1",
        [x, y],
      );
      return rows.length > 0;
    },
    async addMessage(sender, to, body) {
      const [a, b] = pair(sender, to);
      const { rows } = await query(
        "INSERT INTO minimalist_messages (a, b, sender, body, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING *",
        [a, b, sender, body, Date.now()],
      );
      await query(
        `DELETE FROM minimalist_messages WHERE a = $1 AND b = $2 AND id <= (
           SELECT id FROM minimalist_messages WHERE a = $1 AND b = $2 ORDER BY id DESC OFFSET $3 LIMIT 1)`,
        [a, b, KEEP_MESSAGES],
      );
      return messageRow(rows[0]);
    },
    // Up to `limit` messages before message `before` (or the newest), oldest first.
    async messages(x, y, before, limit) {
      const [a, b] = pair(x, y);
      const { rows } = await query(
        "SELECT * FROM minimalist_messages WHERE a = $1 AND b = $2 AND id < $3 ORDER BY id DESC LIMIT $4",
        [a, b, before || Number.MAX_SAFE_INTEGER, limit],
      );
      return rows.map(messageRow).reverse();
    },
    // The newest message with each person: { otherId: message }.
    async lastMessages(id) {
      const { rows } = await query(
        `SELECT DISTINCT ON (a, b) * FROM minimalist_messages WHERE a = $1 OR b = $1 ORDER BY a, b, id DESC`,
        [id],
      );
      return Object.fromEntries(rows.map((row) => [Number(row.a) === id ? Number(row.b) : Number(row.a), messageRow(row)]));
    },
    // How many messages from each person haven't been read: { otherId: count }.
    async unreadCounts(id) {
      const { rows } = await query(
        `SELECT m.sender, COUNT(*) AS count FROM minimalist_messages m
         LEFT JOIN minimalist_reads r ON r.user_id = $1 AND r.other_id = m.sender
         WHERE (m.a = $1 OR m.b = $1) AND m.sender <> $1 AND m.id > COALESCE(r.last_read, 0)
         GROUP BY m.sender`,
        [id],
      );
      return Object.fromEntries(rows.map((row) => [Number(row.sender), Number(row.count)]));
    },
    // Adds to a count and returns the new count.
    async addUse(key, amount) {
      const { rows } = await query(
        `INSERT INTO minimalist_usage (key, count) VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET count = minimalist_usage.count + $2 RETURNING count`,
        [key, amount],
      );
      return Number(rows[0].count);
    },
    async setRead(id, other, upTo) {
      await query(
        `INSERT INTO minimalist_reads (user_id, other_id, last_read) VALUES ($1, $2, $3)
         ON CONFLICT (user_id, other_id) DO UPDATE SET last_read = GREATEST(minimalist_reads.last_read, $3)`,
        [id, other, upTo],
      );
    },
  };
}

// Accounts in a JSON file. Writes go one at a time, through a temporary
// file, so a crash can't leave half a file.
export async function fileStore(folder) {
  const file = join(folder, "accounts.json");
  let saved = { secret: randomBytes(32).toString("hex"), next: 1, users: [] };
  try {
    saved = JSON.parse(await readFile(file, "utf8"));
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  let writing = Promise.resolve();
  const save = () => {
    writing = writing.then(async () => {
      await mkdir(folder, { recursive: true });
      await writeFile(`${file}.tmp`, JSON.stringify(saved));
      await rename(`${file}.tmp`, file);
    });
    return writing;
  };
  // Chat, in the same file (see sqlStore for what each part is).
  saved.friends ??= [];
  saved.blocks ??= [];
  saved.messages ??= {};
  saved.nextMessage ??= 1;
  saved.reads ??= {};
  saved.usage ??= {};
  await save();
  const find = (test) => {
    const user = saved.users.find(test);
    return user ? { ...user } : null;
  };
  const nameOf = (id) => saved.users.find((user) => user.id === id)?.name;
  const chatKey = (x, y) => pair(x, y).join(":");
  const forget = (x, y) => {
    delete saved.messages[chatKey(x, y)];
    delete saved.reads[`${x}:${y}`];
    delete saved.reads[`${y}:${x}`];
  };
  return {
    kind: "file",
    secret: saved.secret,
    async byName(key) {
      return find((user) => user.name_key === key);
    },
    async byId(id) {
      return find((user) => user.id === id);
    },
    async create({ name, password }) {
      if (saved.users.some((user) => user.name_key === name.toLowerCase())) return null;
      const user = { id: saved.next++, name, name_key: name.toLowerCase(), password, version: 1, diamond: null, data: null, data_at: 0, created_at: Date.now() };
      saved.users.push(user);
      await save();
      return { ...user };
    },
    async update(id, changes) {
      const user = saved.users.find((u) => u.id === id);
      if (!user) return;
      for (const key of Object.keys(changes)) if (FIELDS.includes(key)) user[key] = changes[key];
      await save();
    },
    async remove(id) {
      saved.users = saved.users.filter((user) => user.id !== id);
      for (const f of saved.friends) if (f.a === id || f.b === id) forget(f.a, f.b);
      saved.friends = saved.friends.filter((f) => f.a !== id && f.b !== id);
      saved.blocks = saved.blocks.filter((k) => k.blocker !== id && k.blocked !== id);
      await save();
    },

    /* Chat */
    async friendship(x, y) {
      const [a, b] = pair(x, y);
      const row = saved.friends.find((f) => f.a === a && f.b === b);
      return row ? { ...row } : null;
    },
    async saveFriendship(x, y, status, askedBy) {
      const [a, b] = pair(x, y);
      const row = saved.friends.find((f) => f.a === a && f.b === b);
      if (row) Object.assign(row, { status, asked_by: askedBy });
      else saved.friends.push({ a, b, status, asked_by: askedBy, created_at: Date.now() });
      await save();
    },
    async endFriendship(x, y) {
      const [a, b] = pair(x, y);
      saved.friends = saved.friends.filter((f) => !(f.a === a && f.b === b));
      forget(a, b);
      await save();
    },
    async friendshipsOf(id) {
      return saved.friends.filter((f) => f.a === id || f.b === id).map((f) => {
        const other = f.a === id ? f.b : f.a;
        return { id: other, name: nameOf(other), status: f.status, asked_by: f.asked_by, at: f.created_at };
      }).filter((f) => f.name);
    },
    async block(blocker, blocked) {
      if (!saved.blocks.some((k) => k.blocker === blocker && k.blocked === blocked)) saved.blocks.push({ blocker, blocked });
      await save();
    },
    async unblock(blocker, blocked) {
      saved.blocks = saved.blocks.filter((k) => !(k.blocker === blocker && k.blocked === blocked));
      await save();
    },
    async blocksOf(id) {
      return saved.blocks.filter((k) => k.blocker === id).map((k) => ({ id: k.blocked, name: nameOf(k.blocked) })).filter((k) => k.name);
    },
    async blocked(x, y) {
      return saved.blocks.some((k) => (k.blocker === x && k.blocked === y) || (k.blocker === y && k.blocked === x));
    },
    async addMessage(sender, to, body) {
      const list = (saved.messages[chatKey(sender, to)] ??= []);
      const message = { id: saved.nextMessage++, sender, body, at: Date.now() };
      list.push(message);
      if (list.length > KEEP_MESSAGES) list.splice(0, list.length - KEEP_MESSAGES);
      await save();
      return { ...message };
    },
    async messages(x, y, before, limit) {
      const list = (saved.messages[chatKey(x, y)] ?? []).filter((m) => !before || m.id < before);
      return list.slice(-limit).map((m) => ({ ...m }));
    },
    async lastMessages(id) {
      const out = {};
      for (const f of saved.friends) {
        if (f.a !== id && f.b !== id) continue;
        const last = saved.messages[chatKey(f.a, f.b)]?.at(-1);
        if (last) out[f.a === id ? f.b : f.a] = { ...last };
      }
      return out;
    },
    async unreadCounts(id) {
      const out = {};
      for (const f of saved.friends) {
        if (f.a !== id && f.b !== id) continue;
        const other = f.a === id ? f.b : f.a;
        const read = saved.reads[`${id}:${other}`] ?? 0;
        const count = (saved.messages[chatKey(id, other)] ?? []).filter((m) => m.sender === other && m.id > read).length;
        if (count) out[other] = count;
      }
      return out;
    },
    async addUse(key, amount) {
      saved.usage[key] = (saved.usage[key] ?? 0) + amount;
      await save();
      return saved.usage[key];
    },
    async setRead(id, other, upTo) {
      const key = `${id}:${other}`;
      saved.reads[key] = Math.max(saved.reads[key] ?? 0, upTo);
      await save();
    },
  };
}

let store = null;
let secret = "";

// Picks where accounts live. Returns false if accounts can't be switched on.
export async function startAccounts() {
  const url = process.env.DATABASE_URL;
  try {
    if (url) {
      const { default: pg } = await import("pg");
      const pool = new pg.Pool({ connectionString: url, max: 5 });
      pool.on("error", (err) => console.warn("Account database:", err.message));
      store = await sqlStore((text, params) => pool.query(text, params));
      secret = process.env.SESSION_SECRET || process.env.DIAMOND_SECRET || createHash("sha256").update(`minimalist-session:${url}`).digest("hex");
    } else if (process.env.RENDER && !process.env.DATA_DIR) {
      console.log("Accounts are off: add DATABASE_URL to switch them on.");
      return false;
    } else {
      const folder = process.env.DATA_DIR || fileURLToPath(new URL("../data/", import.meta.url));
      store = await fileStore(folder);
      secret = process.env.SESSION_SECRET || store.secret;
    }
    return true;
  } catch (err) {
    console.warn("Accounts couldn't start:", err.message);
    store = null;
    return false;
  }
}

export const accountsReady = () => store !== null;
// Where accounts are kept, for chat (friends.js).
export const accountStore = () => store;
export const findUser = (name) => store.byName(String(name ?? "").trim().toLowerCase());

/* ---------- Passwords ---------- */

async function hashPassword(password, salt = randomBytes(16)) {
  const hash = await scrypt(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

async function checkPassword(password, saved) {
  const [kind, salt, hash] = String(saved).split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const again = (await hashPassword(password, Buffer.from(salt, "base64"))).split("$")[2];
  const a = Buffer.from(again, "base64");
  const b = Buffer.from(hash, "base64");
  return a.length === b.length && timingSafeEqual(a, b);
}

// Spent on logins for names that don't exist, so they take as long as real ones.
const DECOY = hashPassword("not a real password");

function checkName(name) {
  name = String(name ?? "").trim();
  if (!NAME_RULE.test(name)) throw new AccountError("Names are 3 to 20 letters, numbers or _ (no spaces).");
  return name;
}

function checkNewPassword(password, name) {
  password = String(password ?? "");
  if (password.length < 8) throw new AccountError("Use a password of at least 8 characters.");
  if (password.length > 200) throw new AccountError("That password is too long.");
  if (password.toLowerCase() === name.toLowerCase()) throw new AccountError("Your password can't be your name.");
  return password;
}

/* ---------- Sessions ---------- */

// A session is "id.version.signature" in a cookie. Changing the password
// bumps the version, which signs out every other device.
export function makeSession(user) {
  const body = `${user.id}.${user.version}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

export async function userFromSession(token) {
  if (!store) return null;
  const match = /^(\d{1,10})\.(\d{1,10})\.([\w-]{43})$/.exec(String(token ?? ""));
  if (!match) return null;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${match[1]}.${match[2]}`).digest("base64url"));
  const given = Buffer.from(match[3]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const user = await store.byId(Number(match[1]));
  return user && user.version === Number(match[2]) ? user : null;
}

/* ---------- Accounts ---------- */

export async function signUp(name, password) {
  name = checkName(name);
  password = checkNewPassword(password, name);
  const user = await store.create({ name, password: await hashPassword(password) });
  if (!user) throw new AccountError("That name is taken. Try another one.", 409);
  return user;
}

export async function logIn(name, password) {
  const user = await store.byName(String(name ?? "").trim().toLowerCase());
  if (!user) {
    await checkPassword(String(password ?? ""), await DECOY);
    throw new AccountError("Wrong name or password.", 401);
  }
  if (!(await checkPassword(String(password ?? ""), user.password))) throw new AccountError("Wrong name or password.", 401);
  return user;
}

export async function changePassword(user, current, next) {
  if (!(await checkPassword(String(current ?? ""), user.password))) throw new AccountError("Your current password isn't right.", 401);
  const password = checkNewPassword(next, user.name);
  const version = user.version + 1;
  await store.update(user.id, { password: await hashPassword(password), version });
  return { ...user, version };
}

export async function deleteAccount(user, password) {
  if (!(await checkPassword(String(password ?? ""), user.password))) throw new AccountError("That password isn't right.", 401);
  await store.remove(user.id);
}

export async function setDiamond(user, code) {
  await store.update(user.id, { diamond: code });
}

// The Desktop's saved stuff, as JSON text.
export async function saveData(user, data, at) {
  const text = JSON.stringify(data ?? null);
  if (text.length > DATA_LIMIT) throw new AccountError("That's too much to save to your account (notes and code are limited to about 250 KB).", 413);
  await store.update(user.id, { data: text, data_at: Math.round(Number(at) || Date.now()) });
}

export function readData(user) {
  try {
    return { data: JSON.parse(user.data ?? "null"), at: user.data_at };
  } catch {
    return { data: null, at: 0 };
  }
}

export const publicUser = (user, diamond) => user && { name: user.name, created: user.created_at, diamond };
