# minimalist.

A clean, simple web proxy. Type a website or a search, and it loads inside
Minimalist through your own server.

The **•••** button in the bottom-left corner opens the menu:

- **Browse**: the browser itself, with Minimalist's own search results page.
  Typing a site's name (like `google` or `cool math games`) goes straight to
  that site.
- **Games**: 130+ free web games, searchable and sorted by category.
- **Watch**: search and watch YouTube videos without going to youtube.com.
- **AI**: a chat with Claude, set up as a friendly schoolwork helper.
- **Apps**: Discord, Spotify, Google Docs, Desmos and more.
- **Diamond**: free for now (one click on Get Diamond). It turns Minimalist into a
  whole desktop: moving wallpapers (Ember, Aurora, Synthwave, Galaxy, Ocean,
  Liquid, or your own picture), glass windows you can drag, stack and resize
  from any edge or corner (drag one to the top of the screen for full screen,
  or to the left or right edge for half), a dock that grows under the pointer,
  a Start menu (<kbd>Ctrl</kbd> <kbd>K</kbd>), a first-time setup, extra apps
  (Chat, Notepad, Bananapad, Shop, Code, Calculator, Focus timer, Study), and
  syncing to an account. Windows grow out of what you click and shrink into the
  dock. **Settings → Size** makes everything, the buttons, the desktop icons
  and the dock bigger or smaller, and can turn the animations off.

**Study** (in Diamond) turns studying into a trip. Pick a subject and topic, or
drop in a worksheet (a photo, screenshot, PDF or pasted text), and Claude makes
a study sheet with a worked example, 4 to 8 tasks and a 6-question quiz. Tasks
are practice questions and research tasks (with a button that searches the web
in a Browser window); you write your answers and Claude checks them, or you
use the hint and the answer. You check the sheet is what you're learning, pick
how long to study, then fly between two cities on a dotted world map: the
flight time is your study time. The tasks, the sheet and the quiz sit beside
the map while you fly. Some tasks are speaking tasks (more of them in languages
like French or Spanish): you press the microphone and say your answer, and the
browser types what you said; "Listen" reads a good answer out loud. Every
answer box has a microphone too. The sheet has a "Make a picture of this"
button that opens Bananapad with a diagram idea. When the plane lands you get a passport stamp. Homework from sites like Dr Frost works
by screenshot (<kbd>Win</kbd> <kbd>Shift</kbd> <kbd>S</kbd>), since those sites
don't let other apps sign in to them. Studying without a sheet works even with
no AI key.

**Chat** (in Diamond) lets you message friends. It's friends only, because
it's made for kids: you add a friend by typing their exact account name, and
they have to say yes before either of you can send anything. There's no list
of people, no search and no group rooms. Messages are text only (links don't
open), up to 1,000 characters, and the newest 500 between two friends are
kept. Either friend can remove or block the other, which deletes their
messages. New messages arrive straight away, with a number on the dock.
Chat needs accounts, so it needs the database below.

**Bananapad** (in Diamond) is a notepad that makes pictures. Write what you
want (or say it with the microphone), pick a shape (square, wide, tall,
portrait, banner…) and a style (photo, drawing, cartoon, pixel art, diagram…),
and Gemini's image model ("Nano Banana") draws it. Then change it with words
("make it night time"), download it, copy it into a doc, or make it your
wallpaper. The last 40 pictures stay on the device. Only pictures Bananapad
made can be changed (they carry a signature), so it can't be used to edit
people's photos.

**Shop** (in Diamond) has programs and web apps to get for one visit. The
programs are made for Minimalist: Paint, Piano, Typing Test, Converter,
Flashcards, Periodic Table, Stopwatch, and Dice & Picker. "Get" downloads the
program's code from `/diamond/programs/` into the page itself (nothing is
saved on the computer or in the browser's storage), and it shows up on the
Desktop, the dock and in the Start menu. Web apps (Excalidraw, GeoGebra, Chrome
Music Lab, PhET and the sites from Apps) get a Desktop icon that opens them in
a Browser window. Everything from the Shop goes away when the page is
refreshed or left, or with Remove.

Voice typing uses the browser's own speech recognition. It's free, and works
in Chrome, Edge and Safari (Chrome and Edge send the sound to Google or
Microsoft to turn it into text). Firefox can't, so there's no microphone there.

Built on [Scramjet](https://github.com/MercuryWorkshop/scramjet) (rewrites
pages so they work inside the proxy) and
[Wisp](https://github.com/MercuryWorkshop/wisp-js) (carries the traffic over a
websocket).

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm start
```

Then open http://localhost:8080. To use a different port, set `PORT`
(for example `PORT=3000 npm start`).

## Put it online

It only works from other devices once it's hosted somewhere with **https**
(browsers won't run the proxy's service worker without it). Any host that runs
Node.js and supports websockets works. For example, on [Render](https://render.com):

1. Push this folder to a GitHub repository.
2. On Render, create a **Web Service** from that repository.
3. Build command: `npm install`. Start command: `npm start`.

Render sets `PORT` for you and gives you an `https://…onrender.com` address.

## Set up search

Search results come from [Tavily](https://tavily.com), whose free plan gives
1,000 searches a month with no credit card. Each visitor can do 30 searches
every 10 minutes, so one person can't use them all up.

1. Make a free account at https://app.tavily.com and copy your API key
   (it starts with `tvly-`).
2. On Render, open the service, go to **Environment**, and add a variable
   named `TAVILY_API_KEY` with your key as the value. Save, and Render restarts
   the site.

To use search when running it on your computer, set the variable before
starting: `$env:TAVILY_API_KEY = "tvly-..."` in PowerShell, then `npm start`.
Never put the key in the code: anyone who can see the code could use it.

## Set up the AI (for a parent)

The AI section talks to [Claude](https://claude.com) through Anthropic's API.
Anthropic accounts are for adults and are paid per use: with the model
Minimalist uses (Claude Opus 5.5), a typical message costs about 1 to 2 cents.

1. Make an account at https://platform.claude.com, add credit, and create an
   API key.
2. In the Console's limits settings, set a monthly spend limit you're
   comfortable with.
3. On Render, open the service, go to **Environment**, and add a variable
   named `ANTHROPIC_API_KEY` with the key as the value. Save. (A key named
   `ANTHROPIC_KEY`, for example from a linked environment group, works too.)

Minimalist also limits the AI itself: 20 messages per person every 10 minutes,
answers of at most about 3,000 words, and 150 messages a day for the whole
site. Change the daily limit by adding an `AI_DAILY_LIMIT` variable on Render.

The same key makes Diamond's Study sheets. A sheet is one bigger request
(roughly 5 to 15 cents, more with a long PDF), so it has its own limits: 6
sheets per person every 10 minutes and 60 a day for the whole site
(`STUDY_DAILY_LIMIT` changes that). Checking a task answer is a small request
(about 1 to 2 cents): 30 per person every 10 minutes and 200 a day for the
whole site (`STUDY_CHECK_DAILY_LIMIT`).
To make it cheaper, change `MODEL` in `src/chat.js` to `claude-haiku-5-5`
(far cheaper per message, but less smart).

## Set up Bananapad (for a parent)

Bananapad uses Google's Gemini image model with the key in `GEMINI_API_KEY`
(on Render it comes from the linked environment group). `GEMINI_IMAGE_MODEL`
picks the model (`gemini-nano-banana-2.1` if it isn't set). A picture costs
about 4 cents. Minimalist limits it: 8 pictures per person every 10 minutes, 30
a day and 300 a month for the whole site (`PICTURES_DAILY_LIMIT` and
`PICTURES_MONTHLY_LIMIT` change that). The day and month counts are kept in
the database, so they survive Render restarting the server; a picture that
fails isn't counted. Without `GEMINI_API_KEY`, Bananapad says it isn't set up.

## Set up Diamond payments (for a parent)

Diamond is sold through [Stripe](https://stripe.com), which shows its own
checkout page, takes the card, and sends receipts. Stripe accounts are for
adults, and the money, Stripe's fees, taxes and refunds belong to whoever owns
the account. **Until a key is added, Diamond is free:** Get Diamond unlocks it
on that device with one click, no payment. Adding a key switches on the
€5.99 subscription (people who got it free keep it until then).

1. Make an account at https://dashboard.stripe.com. Start in **test mode**:
   test keys start with `sk_test_`, and the card `4242 4242 4242 4242` (any
   future date, any CVC) pays without real money.
2. Turn on Stripe's **customer portal** (search the Dashboard for "Customer
   portal"). That's where members change their card or cancel.
3. On Render, open the service, go to **Environment**, and add
   `STRIPE_SECRET_KEY` with the secret key. A restricted key works too, if it
   can create Checkout Sessions and customer portal sessions and read
   Subscriptions.
4. Buy Diamond on the site with the test card and check that the Desktop
   opens. Then switch Stripe to live mode and replace the key with the live
   one (`sk_live_…`).

The price is set by `DIAMOND_PRICE` (in cents, default `599`) and
`DIAMOND_CURRENCY` (default `eur`). There's no database: after paying, the
member's browser keeps a signed **Diamond code** naming their Stripe
subscription, and the server asks Stripe every 10 minutes whether it's still
paid. Members can copy the code from the Desktop's Settings to unlock Diamond on
another device. `DIAMOND_SECRET` signs the codes (Render makes one; if it
changes, members need to buy or restore again).

## Accounts (optional, for a parent)

Minimalist can have accounts (a name and a password, no email). Signing in on
another device or browser brings Diamond, the Desktop's settings, notes, code
and Study passport along, and Chat needs an account. Passwords are stored
hashed (scrypt), never as plain text. Chat messages are stored in the same
database as plain text, so whoever runs the database can read them. Accounts
need somewhere to keep them:

- **On Render:** set `DATABASE_URL` on the service to a Postgres database's
  address (on Render, its Internal Database URL). This one uses the
  Unlimiteds Team studio's database (a paid one: Render's free Postgres is
  deleted after 30 days). Without `DATABASE_URL`, accounts and Chat stay
  switched off. The tables all start with `minimalist_`, so the database can
  be shared with another app.
- **On your own computer:** they're saved in `data/accounts.json` (or in the
  folder named by `DATA_DIR`). Don't commit that folder.

## Change things

| What | Where |
| --- | --- |
| Games and apps | `public/catalog.js`: copy a line and change it |
| Quick links on the home page | `public/index.html` (the `.links` buttons) |
| Search | `src/search.js` (server) and the "Search results" part of `public/app.js` |
| AI | `src/chat.js` (model, limits, instructions) and the "AI" part of `public/app.js` |
| Diamond payments | `src/diamond.js` (Stripe, price, Diamond codes) |
| Accounts | `src/accounts.js` (server and storage) and `public/account.js` (sign-in form) |
| Bananapad | `src/pictures.js` (Gemini, shapes, styles, the rules for pictures), the "Bananapad" part of `src/index.js` (limits), `src/usage.js` (daily counts) and `diamond/bananapad.js`, `diamond/bananapad.css` (the app) |
| Voice typing | `diamond/voice.js` (used by Bananapad and Study) |
| Shop | `diamond/shop.js`, `diamond/shop.css` (the Shop, getting and removing, the web apps it lists) and `diamond/programs/` (one file per program; each calls `Programs.add`) |
| Chat | `src/friends.js` (friends, messages, limits, live updates) and `diamond/chat.js`, `diamond/chat.css` (the app) |
| Diamond Desktop | `diamond/desktop.js` and `diamond/desktop.css` (only members can load these) |
| Diamond wallpapers | `diamond/wallpapers.js` and `diamond/wallpapers.css` |
| Study app | `diamond/study.js` and `diamond/study.css` (screens, cities, map), `src/study.js` (the instructions for sheets, tasks and quizzes, and for checking answers) |
| Study map | `diamond/study-map.js`, made from [Natural Earth](https://www.naturalearthdata.com) land shapes (public domain) |
| Colors | the variables at the top of `public/style.css` |
| Server | `src/index.js` (video search is in `src/youtube.js`) |

## Good to know

- Most sites work, but some don't. Big sites can be slow, and sites that
  need you to sign in may block logins from a proxy.
- Watch finds videos on the server and plays them in YouTube's embedded
  player. If YouTube changes its search page, `src/youtube.js` may need
  updating.
- Hosting on a cloud server can make YouTube and some games show CAPTCHAs or
  refuse to load, because many people share those IP addresses.
- The proxy refuses to connect to `localhost` or private network addresses,
  so people using your proxy can't reach things on your own network.
