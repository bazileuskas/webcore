// Minimalist Diamond: a monthly subscription, paid through Stripe, that
// unlocks the Desktop. There's no database: after paying, the visitor gets a
// signed "Diamond code" (kept in a cookie) naming their Stripe subscription,
// and Stripe is asked now and then whether that subscription is still paid.
//
// Needs STRIPE_SECRET_KEY (a parent sets it on Render). Optional:
//   DIAMOND_PRICE     price in cents, default 599
//   DIAMOND_CURRENCY  default "eur"
//   DIAMOND_SECRET    signs Diamond codes; made from the Stripe key if unset
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const STRIPE_API = process.env.STRIPE_API_BASE || "https://api.stripe.com";
const PRICE = Number(process.env.DIAMOND_PRICE) || 599;
const CURRENCY = (process.env.DIAMOND_CURRENCY || "eur").toLowerCase();
const CHECK_EVERY = 10 * 60 * 1000;
// "past_due" means a payment failed and Stripe is still retrying it, so the
// member keeps Diamond for those few days.
const PAID = new Set(["active", "trialing", "past_due"]);

export class DiamondError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

const key = () => process.env.STRIPE_SECRET_KEY || "";

export const diamondReady = () => Boolean(key());

export const diamondPrice = () =>
  new Intl.NumberFormat("en", { style: "currency", currency: CURRENCY.toUpperCase() }).format(PRICE / 100);

function secret() {
  return process.env.DIAMOND_SECRET || createHash("sha256").update(`minimalist-diamond:${key()}`).digest("hex");
}

/* ---------- Diamond codes ---------- */

function sign(text) {
  return createHmac("sha256", secret()).update(text).digest("base64url");
}

export function makeCode(subscription, customer) {
  const body = `${subscription}.${customer}`;
  return `md1.${body}.${sign(body)}`;
}

// Returns { subscription, customer } for a real code, or null.
export function readCode(code) {
  const match = /^md1\.(sub_\w+)\.(cus_\w+)\.([\w-]{43})$/.exec(String(code ?? "").trim());
  if (!match || !diamondReady()) return null;
  const [, subscription, customer, signature] = match;
  const expected = Buffer.from(sign(`${subscription}.${customer}`));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return { subscription, customer };
}

/* ---------- Stripe ---------- */

// Stripe takes form fields, with nested ones written like line_items[0][price].
function formBody(fields, prefix = "", out = new URLSearchParams()) {
  for (const [name, value] of Object.entries(fields)) {
    const field = prefix ? `${prefix}[${name}]` : name;
    if (value && typeof value === "object") formBody(value, field, out);
    else if (value !== undefined) out.append(field, String(value));
  }
  return out;
}

async function stripe(method, path, fields) {
  const res = await fetch(`${STRIPE_API}/v1/${path}`, {
    method,
    headers: { authorization: `Bearer ${key()}` },
    body: fields ? formBody(fields) : undefined,
    signal: AbortSignal.timeout(15000),
  }).catch((err) => {
    throw new DiamondError(`Couldn't reach Stripe (${err.message}).`);
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.warn("Stripe said:", res.status, data.error?.message ?? "");
    if (res.status === 401) throw new DiamondError("Diamond's payment setup has a wrong Stripe key. A parent needs to check STRIPE_SECRET_KEY on Render.", 503);
    throw new DiamondError("Payments aren't working right now. Try again in a moment.");
  }
  return data;
}

// Starts a payment on Stripe's own checkout page; returns its address.
export async function startCheckout(origin) {
  const session = await stripe("POST", "checkout/sessions", {
    mode: "subscription",
    line_items: [{
      quantity: 1,
      price_data: {
        currency: CURRENCY,
        unit_amount: PRICE,
        recurring: { interval: "month" },
        product_data: { name: "Minimalist Diamond", description: "The Minimalist Desktop: windows, Notepad, Code, Calculator, Focus timer and more." },
      },
    }],
    success_url: `${origin}/api/diamond/done?session={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/#diamond`,
  });
  return session.url;
}

// After paying, Stripe sends the visitor back with the checkout's id.
// Returns a Diamond code if that checkout really was paid.
export async function finishCheckout(sessionId) {
  if (!/^cs_\w+$/.test(sessionId)) return null;
  const session = await stripe("GET", `checkout/sessions/${sessionId}`);
  const subscription = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
  const customer = typeof session.customer === "string" ? session.customer : session.customer?.id;
  if (session.status !== "complete" || !subscription || !customer) return null;
  checks.set(subscription, { paid: true, at: Date.now() });
  return makeCode(subscription, customer);
}

const checks = new Map();

// Until payments are set up, Diamond is free: "Get Diamond" hands out this
// code instead of a paid one. It stops working once a Stripe key is added.
export const FREE_CODE = "free";

// Whether the subscription behind a Diamond code is still paid. Asks Stripe
// at most every 10 minutes per member; if Stripe can't be reached, the last
// answer stands.
export async function isMember(code) {
  if (code === FREE_CODE) return !diamondReady();
  const member = readCode(code);
  if (!member) return false;
  const known = checks.get(member.subscription);
  if (known && Date.now() - known.at < CHECK_EVERY) return known.paid;
  try {
    const sub = await stripe("GET", `subscriptions/${member.subscription}`);
    if (checks.size > 5000) checks.clear();
    checks.set(member.subscription, { paid: PAID.has(sub.status), at: Date.now() });
  } catch (err) {
    if (!known) throw err;
    return known.paid;
  }
  return checks.get(member.subscription).paid;
}

// Stripe's page where members change their card or cancel.
export async function billingPage(code, returnUrl) {
  const member = readCode(code);
  if (!member) throw new DiamondError("That Diamond code isn't valid.", 400);
  const portal = await stripe("POST", "billing_portal/sessions", { customer: member.customer, return_url: returnUrl });
  return portal.url;
}
