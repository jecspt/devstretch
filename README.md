# ▸ DevStretch Plus — Antiburnout Protocol

**[🚀 Live App](https://devstretchplus.vercel.app)**

A PWA for developers who forget they have a body. Dev-themed exercises organized into 6 progressive Sets (roughly 4–6 min each), with automatic timers, voice guidance, and a stretch reminder that can auto-start the next set when it fires.

Workout content lives in **`exercises.json`** (fetched at boot) — edit it by hand or via the backoffice TUI.

---

## Features

- **Stretch reminder countdown** — 25/50/60 min; alarm + voice when it fires, then queues the next set. Start / pause / reset independently. Controls lock while a set is in progress (running or paused mid-set); starting, skipping, or completing a set true-resets the reminder to idle
- **6 progressive Sets** — *Building*, *Committing*, *Introspection*, *Pushing*, *Lifting*, *Stabilizing*. Cycle with `◀ ▶` or start on demand
- **Dev-themed exercises** — `git remove pee && git add water`, `Lint Your Posture`, `Full Stack Reach`, and more
- **Voice guidance** — announces each exercise (**name + subtitle + description**); the exercise countdown starts only after that announce finishes. Halfway / last-10s / transitions also spoken (toggleable). Pick any English browser voice (Microsoft/Google neural voices sort first when installed) and apply FX presets (Default / Robotic / Cartoon / Deep / Bright); choice persists under `localStorage` key `devstretch.voice`. Preview speaks even when `VOX:OFF`
- **Sound effects** — beeps, completion sounds (toggleable)
- **CLI progress bar** — `[████████░░░░░░░░] 50%`
- **Boot sequence** — because every good dev tool needs a startup screen
- **PWA** — installable on desktop and mobile, works fully offline
- **Docker** — self-hostable with a single `docker compose up -d --build`
- **Dark terminal aesthetic** — green on black, JetBrains Mono

---

## Exercises & Sets

Source of truth: [`exercises.json`](exercises.json). Tables below mirror current master.

### Exercises

| # | Exercise | Section | Duration |
|---|----------|---------|----------|
| 1 | Boot Sequence - Stand up to stretch and move | 🧘 BOOT SEQUENCE | 30s |
| 2 | Clear Cache | 🧘 BOOT SEQUENCE | 10s |
| 3 | Refactor Your Spine | 🦴 BACKEND MAINTENANCE | 30s |
| 7 | Offline Mode | 🦴 BACKEND MAINTENANCE | 240s |
| 8 | Memory Garbage Collection | 🧠 PROCESS MANAGEMENT | 120s |
| 9 | Extend Your Reach | 🧘 SHUTDOWN SEQUENCE | 15s |
| 10 | Lint Your Posture - Shoulder Rolls | 🧘 SHUTDOWN SEQUENCE | 15s |
| 11 | git remove pee && git add water | 🧘 SHUTDOWN SEQUENCE | 15s |
| 12 | Full Stack Reach with Deep Squat Rotation | ⚙️ CORE SYSTEMS | 30s |
| 13 | Building the Core - Squats | ⚙️ CORE SYSTEMS | 40s |
| 14 | Building the Core - Planks | ⚙️ CORE SYSTEMS | 60s |
| 15 | Spider Crawl Protocol | 🦴 BACKEND MAINTENANCE | 30s |
| 16 | Cat Stretch Protocol | 🦴 BACKEND MAINTENANCE | 30s |
| 17 | git pull fresh air | 🧘 SHUTDOWN SEQUENCE | 30s |
| 18 | Committing Protocol - Time to commit more work?! | 🧘 SHUTDOWN SEQUENCE | 10s |
| 19 | Building the Core - Pushups | ⚙️ CORE SYSTEMS | 60s |
| 20 | Core Deployment - Ab Wheel Rollouts | ⚙️ CORE SYSTEMS | 40s |
| 21 | Backend Stability - Bird Dogs | 🦴 BACKEND MAINTENANCE | 45s |
| 22 | Posterior Commit - Barbell Glute Bridge | ⚙️ CORE SYSTEMS | 55s |
| 23 | Log Shipping - Supermans | 🦴 BACKEND MAINTENANCE | 30s |
| 24 | Hinge Sync - Band Good Mornings | 🦴 BACKEND MAINTENANCE | 40s |
| 25 | Unstable Core - Stability Ball Planks | ⚙️ CORE SYSTEMS | 45s |
| 26 | Heavy Deploy - Barbell Squats | ⚙️ CORE SYSTEMS | 60s |

### Set composition

| Set | Sequence | ~Duration |
|-----|----------|-----------|
| 1 — **Building** | Clear Cache → Refactor Your Spine → Extend Your Reach → Lint Your Posture → git remove pee && git add water → Memory Garbage Collection → git pull fresh air → Committing Protocol | ~5 min |
| 2 — **Committing** | Boot Sequence → Extend Your Reach → Full Stack Reach → Spider Crawl Protocol → Cat Stretch Protocol → git remove pee && git add water → git pull fresh air → Committing Protocol | ~4 min |
| 3 — **Introspection** | Clear Cache → Refactor Your Spine → Extend Your Reach → Lint Your Posture → Memory Garbage Collection → git remove pee && git add water → Committing Protocol | ~4 min |
| 4 — **Pushing** | Boot Sequence → Full Stack Reach → Squats → Planks → Lint Your Posture → Pushups → git remove pee && git add water → Cat Stretch Protocol → git pull fresh air → Committing Protocol | ~6 min |
| 5 — **Lifting** | Boot Sequence → Full Stack Reach → Lint Your Posture → Barbell Squats → Ab Wheel Rollouts → git remove pee && git add water → Barbell Glute Bridge → Band Good Mornings → git pull fresh air → Committing Protocol | ~6 min |
| 6 — **Stabilizing** | Clear Cache → Extend Your Reach → Bird Dogs → Ab Wheel Rollouts → Supermans → Stability Ball Planks → git remove pee && git add water → git pull fresh air → Committing Protocol | ~5 min |

---

## Usage

### Running locally

Any static file server works — no build step required:

```bash
npx serve .
# or
python -m http.server 8080
```

Then open `http://localhost:8080`. Hard-refresh (`Ctrl+Shift+R`) after changes to bypass the service worker cache.

### Self-hosting with Docker

```bash
git clone <repo>
cd devstretch
make up
# or on Windows without make:
.\up.ps1
```

The container uses `nginx:alpine` and runs on port **7300**. `restart: always` means it survives reboots and crashes automatically. Both commands also register a [portless](https://github.com/vercel-labs/portless) alias so the app is reachable at `https://devstrechplus.localhost` in addition to `http://localhost:7300`.

#### Makefile targets

| Target | What it does |
|--------|-------------|
| `make up` | Build image, start container, register portless alias |
| `make down` | Stop and remove the container |
| `make build` | Rebuild the image without starting |
| `make restart` | Restart the container (no rebuild) |
| `make logs` | Tail container logs |
| `make backoffice` | Open the backoffice TUI inside the running container |
| `make clean` | Stop container and remove image and volumes |

To update content after editing `exercises.json`:

```bash
make up   # rebuilds the image with the new file
```

### Versioning

The app version is stored in two places that are always kept in sync: `version.js` (read by the UI) and `sw.js` (hardcoded directly). `sw.js` owns its own copy because the browser's service worker update check does a **byte-diff on `sw.js`** — if `sw.js` never changes bytes, users stay on the old cached version forever. When `sw.js` changes, the browser installs a new service worker with a new `CACHE_NAME`, evicting the old cache automatically.

The patch version is auto-bumped in **both** files by:

1. **Local:** `.githooks/pre-commit` on commits to `master` (enable once per clone with `git config core.hooksPath .githooks`). Skips when `version.js` is already staged — how minor/major bumps are done manually.
2. **CI:** `.github/workflows/bump-version.yml` on pushes to `master` that did not already change `version.js` (covers PR merges). Commits with `[version-bump]` using `GITHUB_TOKEN` so the Action does not re-trigger itself; Vercel still deploys from that Git push.

### Backoffice (content management TUI)

A zero-dependency terminal UI for editing exercises, sets, and sections without touching `exercises.json` by hand.

**Locally:**

```bash
npx ./tools/backoffice
# or
node tools/backoffice/cli.js
```

**Inside the running Docker container:**

```bash
make backoffice
# or manually:
docker exec -it -w /usr/share/nginx/html devstretch-plus node /app/backoffice/cli.js
```

Edits made inside the container take effect immediately (nginx serves the file live). Commit the updated `exercises.json` afterwards to keep git and the image in sync.

Features:
- **Exercises** — table view; edit any field inline, pick the section from a dropdown (or create a new one), add/delete. Renumbering an exercise updates every set that references it.
- **Sets** — edit name/number and the exercise sequence: replace in-place (`Enter`), add after (`a`), remove (`d`), reorder (`[` / `]`).
- **Sections** — list, add, and rename (renames cascade to all exercises).
- Saving validates first: sets referencing missing exercise numbers are flagged with an option to strip them.

### Testing the stretch reminder

1. Select an interval (25/50/60 min) in the reminder row
2. Click `▶ START` — the main timer display counts down
3. Try `⏸ PAUSE` and `↺ RESET`
4. When the countdown hits zero, an alarm plays and voice says it's time to stretch
5. Start a set — reminder controls disable until the set ends / is skipped / is reset

To test the fired state instantly, open the browser console and run:

```javascript
window.workoutTimer.reminder.start(0.05) // fires in ~3 seconds
```

### Testing Sets

1. Use `◀` / `▶` to cycle between all six sets (*Building* … *Stabilizing*)
2. Click `▶ START SET` to play the current set on demand
3. To test auto-advance on reminder fire: `window.workoutTimer.reminder.start(0.05)` in the console

### Testing voice picker

1. Hard-refresh, ensure `🎤 VOX:ON`
2. Pick a voice and FX preset in the voice row; click **Preview** (works even if `VOX:OFF`)
3. Confirm `localStorage` key `devstretch.voice` holds `{ v:1, voiceURI, presetId }`

---

## Stack

- **Vanilla HTML / CSS / JS** — no frameworks, no build tools
- **Web Speech API** — voice guidance (picker + rate/pitch FX; no cloud TTS)
- **Web Notifications API** — stretch reminders via service worker
- **Service Worker** — offline support and PWA installability
- **nginx:alpine + Docker** — self-hosting
- **JetBrains Mono** — because the font matters

---

## Roadmap

- [x] Stretch reminder countdown with start/pause/reset
- [x] Sets — curated exercise groups, auto-queued by the reminder
- [x] Background-tab resilience — wall-clock timers survive browser throttling
- [x] Backoffice TUI — manage exercises/sets/sections without editing JSON by hand
- [x] Docker self-hosting
- [x] Voice picker + novelty FX (`devstretch.voice`)
- [x] Exercise announce (name + subtitle + description); countdown gated on announce end
- [x] Reminder locked during active set; true-reset on start / skip / complete
- [x] CI patch bump on master merges (`.github/workflows/bump-version.yml`)
- [ ] More exercises and sets — eyes, hands, full body...

---

## License

[MIT](LICENSE)

---

## Credits

Forked from [highflyer910/devstretch](https://github.com/highflyer910/devstretch) — the original project by [@highflyer910](https://github.com/highflyer910).

---

*// It's a feature, not a bug.*
