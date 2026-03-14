# Project Audit Report

## Critical Issues

### C-01 Client-authoritative game state and trust model
File path: [src/pages/GameShell.svelte:1758](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1758)
Code snippet:
```svelte
await update(ref(db, `rooms/${roomId}`), updates);
if (m.id === "Income" || m.id === "Convert") resolveAction(act, false);
```
Explanation: Core game actions, resolution, and economy updates are fully executed by the client.
Why problematic: Any user can tamper with requests/devtools to forge moves, bypass turn rules, alter coins, or corrupt room state.
Suggested fix: Move all authoritative game mutations to trusted backend logic (Firebase Functions or strict RTDB rules + server-written state machine); clients should only submit intents.
Severity: Critical

### C-02 Unauthorized room mutation in `connectToRoom`
File path: [src/pages/GameShell.svelte:1444](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1444)
Code snippet:
```svelte
const pRef = ref(db, `rooms/${code}/players/${user.uid}/presence`);
onDisconnect(pRef).set(false);
set(pRef, true);
```
Explanation: Presence is written before validating room existence, membership, or room status.
Why problematic: Visiting `#/room/<code>` can create/modify arbitrary room paths, including malformed room records and unauthorized player insertion.
Suggested fix: Validate room existence and membership first; only then write presence. Enforce this in Firebase rules so unauthorized writes are impossible.
Severity: Critical

### C-03 Browser chat path corruption and null dereference
File path: [src/pages/GameShell.svelte:2118](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:2118)
Code snippet:
```svelte
push(ref(db, `rooms/${roomId}/chat`), {
  sender: me.name,
  text: inputChat,
  timestamp: serverTimestamp(),
});
```
Explanation: `sendChat` assumes `roomId` and `me` are valid even when called in browser/menu scenes.
Why problematic: Can write to invalid paths like `rooms//chat` and throw runtime errors when `me` is `null`.
Suggested fix: Guard `sendChat` with strict checks (`roomId`, `me`, membership, non-empty trimmed text), or split global chat and room chat handlers.
Severity: Critical

### C-04 Non-idempotent side effects inside Firebase transaction callbacks
File path: [src/pages/GameShell.svelte:1642](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1642)
Code snippet:
```svelte
await runTransaction(roomRef, (room) => {
  if (remainingCount === 0) {
    remove(ref(db, `public_lobbies/${roomId}`));
    return null;
  }
  update(ref(db, `public_lobbies/${roomId}`), { playerCount: remainingCount });
  return room;
});
```
Explanation: `remove()` and `update()` are executed inside transaction callbacks (also present in `src/stores.js` and `src/core/roomActions.js`).
Why problematic: Transaction callbacks may retry; side effects can run multiple times and become inconsistent.
Suggested fix: Keep transaction callbacks pure. Compute state in transaction, then run side effects once after success.
Severity: Critical

### C-05 Action replay/race due stale `act` object application
File path: [src/pages/GameShell.svelte:1950](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1950)
Code snippet:
```svelte
async function resolveAction(act, blocked) {
  await runTransaction(ref(db, `rooms/${roomId}`), (room) => {
    if (!blocked) {
      applyEffect(room, act);
    }
```
Explanation: `resolveAction` applies caller-provided `act` without confirming `room.pendingAction` still matches.
Why problematic: Re-entrant callbacks or concurrent snapshots can apply the same effect multiple times.
Suggested fix: Validate action identity/version in transaction (`room.pendingAction?.id === act.id`) and abort if mismatched/already resolved.
Severity: Critical

### C-06 Rule-integrity bug in challenge/block claims
File path: [src/pages/GameShell.svelte:1791](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1791)
Code snippet:
```svelte
if (at === "Steal") claim = "Captain";
...
if (act.type === "Steal" && claim === "Captain") {
  if (["Captain", "Ambassador", "Inquisitor"].includes(card.type)) valid = true;
}
```
Explanation: Blocking `Steal` always records `Captain` claim; challenge resolution also accepts unrelated cards.
Why problematic: Core game rules can be bypassed; challenges can incorrectly succeed/fail.
Suggested fix: Persist explicit blocker claim choice (`Captain`/`Ambassador`/`Inquisitor`) and validate exact legal claims per move+mode.
Severity: Critical

### C-07 Deadlines are written but never enforced
File path: [src/pages/GameShell.svelte:1770](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1770)
Code snippet:
```svelte
deadline: Date.now() + CONF.TIMINGS.ACTION_TIMEOUT,
```
Explanation: `deadline` is persisted but never read to expire pending actions.
Why problematic: Rooms can stall permanently with unresolved pending actions; attackers can intentionally freeze games.
Suggested fix: Enforce timeout resolution server-side (scheduled function/transaction gate) and apply deterministic fallback outcomes.
Severity: Critical

### C-08 Missing backend security artifacts for Firebase production hardening
File path: [src/core/firebase.js:6](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/core/firebase.js:6)
Code snippet:
```js
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  ...
}
```
Explanation: Repository contains client Firebase config but no rules/config files proving hardened RTDB authz or App Check policy.
Why problematic: If DB rules are permissive, exposed client config enables direct abuse from any script.
Suggested fix: Add and version Firebase RTDB rules, App Check enforcement, and deployment policy docs; validate rules in CI.
Severity: Critical

## Major Issues

### M-01 Router architecture is effectively bypassed
File path: [src/main.js:3](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/main.js:3)
Code snippet:
```js
import App from "./pages/GameShell.svelte";
const app = mount(App, { target });
```
Explanation: App mounts `GameShell` directly; `App.svelte` router tree is never mounted.
Why problematic: `routes.js` and `NotFound.svelte` are dead, route ownership is split and fragile.
Suggested fix: Mount `App.svelte` in `main.js` and centralize routing in one place.
Severity: Major

### M-02 `/changelog` route renders empty scene
File path: [src/pages/GameShell.svelte:2532](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:2532)
Code snippet:
```svelte
{#if !isLoading && (view === "rules" || view === "about" || view === "changelog")}
  <div class="page-scene scene">
    {#if view === "rules" && RulesComp} ... {/if}
    {#if view === "about" && AboutComp} ... {/if}
  </div>
{/if}
```
Explanation: `changelog` view is reachable but has no rendered component.
Why problematic: Broken navigation path and inconsistent UX.
Suggested fix: Implement `Changelog.svelte` and lazy-load it, or remove the route/button.
Severity: Major

### M-03 Single-file complexity is extreme
File path: [src/pages/GameShell.svelte](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte)
Code snippet:
```txt
3257 lines
```
Explanation: UI, game logic, Firebase I/O, audio, animation, and routing are all coupled in one component.
Why problematic: High regression risk, poor testability, and very slow onboarding.
Suggested fix: Split into domain modules (`game-engine`, `firebase-adapter`, `audio`, `ui-scenes`) and smaller components.
Severity: Major

### M-04 Global stylesheet is oversized and tightly coupled
File path: [src/app.css](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/app.css)
Code snippet:
```txt
3997 lines
```
Explanation: Nearly all visual systems and scene-specific styling live in one global file.
Why problematic: Cascade conflicts, dead-style accumulation, and difficult refactoring.
Suggested fix: Break into scene/component CSS modules and tokens; remove dead selectors iteratively.
Severity: Major

### M-05 Large ambience audio preloaded on initial app load
File path: [src/pages/GameShell.svelte:2436](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:2436)
Code snippet:
```svelte
<audio bind:this={rainAudio} preload="auto" src={SOUNDS.rain_bg} ...></audio>
<audio bind:this={fireAudio} preload="auto" src={SOUNDS.fire_bg} ...></audio>
```
Explanation: Two large background tracks are preloaded before user intent.
Why problematic: Multi-megabyte startup bandwidth and slower first interaction.
Suggested fix: Use `preload="none"`, lazy load on user interaction, and ship compressed/short-loop ambience assets.
Severity: Major

### M-06 Full-object realtime listeners increase read costs and render churn
File path: [src/pages/GameShell.svelte:1450](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1450)
Code snippet:
```svelte
roomListenerOff = onValue(ref(db, `rooms/${code}`), (snap) => {
  const d = snap.val();
  roomData = d;
  rebuildChatAndLog(d);
});
```
Explanation: Entire room object is watched and reprocessed on each write.
Why problematic: Expensive reads, unnecessary sorting/rendering, and poor scalability.
Suggested fix: Split listeners by concern (`state`, `chat`, `log`, `presence`) and query only needed slices.
Severity: Major

### M-07 Chat/log retention is only client-side
File path: [src/pages/GameShell.svelte:1046](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1046)
Code snippet:
```svelte
chatMessages = chatObj ? Object.values(chatObj).sort(...).slice(-80) : [];
logEntries = logObj ? Object.values(logObj).sort(...).slice(0, 80) : [];
```
Explanation: UI trims to 80 entries, but backend data is never pruned.
Why problematic: Unbounded DB growth and rising read costs.
Suggested fix: Enforce capped log/chat length at write time (transaction/cloud function cleanup).
Severity: Major

### M-08 LocalStorage write on every note mutation
File path: [src/pages/GameShell.svelte:1069](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1069)
Code snippet:
```svelte
$: if (notes !== null) localStorage.setItem("coup_notes", notes);
```
Explanation: Notes persist every reactive update.
Why problematic: Main-thread synchronous storage writes can cause typing jank.
Suggested fix: Debounce writes (e.g., 300-500ms) and flush on blur/unmount.
Severity: Major

### M-09 Dual animation loops and high-frequency DOM updates
File path: [src/pages/GameShell.svelte:2201](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:2201)
Code snippet:
```svelte
particlesRAF = requestAnimationFrame(animate);
animFrame = requestAnimationFrame(loop);
```
Explanation: Background particle loop and coin physics loop run continuously with frequent state writes.
Why problematic: Elevated CPU/GPU usage on low-end devices and battery drain.
Suggested fix: Pause loops when not visible, lower update cadence, and reduce DOM-bound coin updates.
Severity: Major

### M-10 `assassinate` sound path mismatch causes runtime 404
File path: [src/lib/sounds.json:12](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/lib/sounds.json:12)
Code snippet:
```json
"assassinate": "/audio/assassin_sound.mp3"
```
Explanation: Actual tracked file is `public/audio/assasin_sound.mp3`.
Why problematic: Missing effect at runtime and repeated failed requests.
Suggested fix: Rename file or JSON key path to match exactly; add asset-existence test in CI.
Severity: Major

### M-11 Room code generation can overwrite existing rooms
File path: [src/pages/GameShell.svelte:1357](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1357)
Code snippet:
```svelte
const code = Math.random().toString(36).slice(2, 8).toUpperCase();
await update(ref(db), { [`rooms/${code}`]: initData, ... });
```
Explanation: New code is not checked for collisions before write.
Why problematic: Rare collision can overwrite active room/lobby data.
Suggested fix: Use transaction-based reservation or deterministic unique IDs with retry checks.
Severity: Major

### M-12 Inconsistent readiness model (`players.ready` vs `ready` map)
File path: [src/pages/GameShell.svelte:1364](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1364)
Code snippet:
```svelte
players: { [user.uid]: { name: inputName, ready: true, ... } },
ready: { [user.uid]: true }
```
Explanation: Two readiness sources are maintained.
Why problematic: Data drift and hard-to-debug lobby logic.
Suggested fix: Keep a single canonical readiness field and migrate reads/writes.
Severity: Major

### M-13 `leaveRoomLocalState` typo prevents treasury reset
File path: [src/pages/GameShell.svelte:1526](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1526)
Code snippet:
```svelte
treasuryVisual = null;
```
Explanation: Active state variable is `visualTreasury`, not `treasuryVisual`.
Why problematic: Old treasury animation state can leak into next session.
Suggested fix: Reset `visualTreasury` (and related coin state) explicitly.
Severity: Major

### M-14 Host kick flow does not update public lobby count
File path: [src/pages/GameShell.svelte:1608](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1608)
Code snippet:
```svelte
await runTransaction(ref(db, `rooms/${roomId}`), (room) => {
  ...
  return room;
});
```
Explanation: `confirmKick` mutates room players but never syncs `public_lobbies/{roomId}.playerCount`.
Why problematic: Browser lobby list can show stale player counts.
Suggested fix: Update public lobby metadata after successful kick transaction.
Severity: Major

### M-15 Dead feature/data drift: tutorial/skin/wins/settings state unused
File path: [src/pages/GameShell.svelte:945](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:945)
Code snippet:
```svelte
let showTutorial = false;
let showSettings = false;
let currentSkin = localStorage.getItem("coup_skin") || "CLASSIC";
let winCount = parseInt(localStorage.getItem("coup_wins") || "0", 10);
```
Explanation: State is declared/set but not rendered or behaviorally connected.
Why problematic: Feature debt and misleading code paths.
Suggested fix: Implement or remove these states and related localStorage keys.
Severity: Major

### M-16 `onAuthStateChanged` unsubscribe not retained
File path: [src/pages/GameShell.svelte:2272](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:2272)
Code snippet:
```svelte
onAuthStateChanged(auth, (u) => { ... });
```
Explanation: Listener return value is not stored or unsubscribed in cleanup.
Why problematic: Potential listener leaks if component remounts in future architectures.
Suggested fix: Save unsubscribe handle and call it in `onMount` cleanup.
Severity: Major

### M-17 Accessibility issue: interactive modal marked `aria-hidden`
File path: [src/pages/GameShell.svelte:3224](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:3224)
Code snippet:
```svelte
<div class="modal-overlay" on:click={cancelKick} aria-hidden="true">
```
Explanation: Modal content includes actionable controls but parent is hidden from assistive tech.
Why problematic: Screen readers can miss critical confirmation UI.
Suggested fix: Remove `aria-hidden`, use proper dialog semantics (`role="dialog"`, `aria-modal="true"`, focus trap).
Severity: Major

### M-18 Dead architecture modules increase cognitive load
File path: [src/stores.js:1](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/stores.js:1)
Code snippet:
```js
import { initializeApp } from 'firebase/app';
export const gameState = writable({ board: Array(64).fill(null), ... });
```
Explanation: `stores.js`, `core/*`, `components/*`, and router shell files are largely unwired.
Why problematic: Confuses ownership, duplicates Firebase initialization, and raises maintenance risk.
Suggested fix: Remove dead files or wire them fully; enforce import graph checks.
Severity: Major

## Moderate Issues

### O-01 Dependency vulnerabilities present (`npm audit`)
File path: [package-lock.json](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/package-lock.json)
Code snippet:
```json
"metadata": { "vulnerabilities": { "moderate": 2, "total": 2 } }
```
Explanation: Audit reports moderate vulnerabilities in `svelte`/`devalue` chain.
Why problematic: Known advisories remain unresolved in shipped dependency graph.
Suggested fix: Upgrade to patched versions (`svelte` >= 5.53.x and transitive fixes), rerun audit in CI.
Severity: Moderate

### O-02 Multiple packages are outdated
File path: [package.json](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/package.json)
Code snippet:
```json
"firebase": "^12.7.0",
"svelte": "^5.43.8",
"svelte-spa-router": "^4.0.1"
```
Explanation: `npm outdated` shows newer versions available.
Why problematic: Missed bug/security/perf fixes.
Suggested fix: Perform controlled dependency upgrade with changelog review and regression tests.
Severity: Moderate

### O-03 Unused or mis-scoped dependencies
File path: [package.json:20](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/package.json:20)
Code snippet:
```json
"brotli-compress": "^1.3.3",
"gzip": "^0.1.0",
"esbuild": "^0.25.12",
"terser": "^5.44.1"
```
Explanation: `brotli-compress`/`gzip` are not referenced in source; build-only tooling is in runtime deps.
Why problematic: Larger install surface and dependency risk.
Suggested fix: Remove unused packages; move build-only packages to `devDependencies`.
Severity: Moderate

### O-04 Missing Node engine declaration for strict toolchain compatibility
File path: [package-lock.json:2695](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/package-lock.json:2695)
Code snippet:
```json
"node_modules/vite": { "engines": { "node": "^20.19.0 || >=22.12.0" } }
```
Explanation: Toolchain requires modern Node, but root package does not declare `engines`.
Why problematic: Inconsistent local/CI environments and hard-to-debug install/runtime failures.
Suggested fix: Add `engines` in `package.json` and enforce with CI.
Severity: Moderate

### O-05 Deprecated Vite optimizeDeps setting with Rolldown
File path: [vite.config.js:53](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/vite.config.js:53)
Code snippet:
```js
optimizeDeps: {
  include: ["firebase/app", "firebase/auth", "firebase/database"],
  esbuildOptions: { target: "es2020" },
}
```
Explanation: Build logs show this option is deprecated in Rolldown-based Vite.
Why problematic: Future breakage risk and noisy builds.
Suggested fix: Migrate to `optimizeDeps.rolldownOptions` or remove unnecessary overrides.
Severity: Moderate

### O-06 Experimental build stack warning
File path: [vite.config.js:1](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/vite.config.js:1)
Code snippet:
```js
import { defineConfig } from "vite";
```
Explanation: Build output indicates experimental support path (`rolldown-vite` + `vite-plugin-svelte`).
Why problematic: Increased risk of edge-case build/runtime behavior in production.
Suggested fix: Pin to stable tested stack or maintain explicit compatibility test matrix.
Severity: Moderate

### O-07 Stale `jsconfig` include entries
File path: [jsconfig.json:15](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/jsconfig.json:15)
Code snippet:
```json
"include": ["src/**/*.d.ts", "src/**/*.js", "src/**/*.svelte", "src/App2.svelte", "../Changelog.svelte"]
```
Explanation: `src/App2.svelte` and `../Changelog.svelte` do not exist.
Why problematic: Misleading project metadata and editor tooling noise.
Suggested fix: Remove stale entries and keep includes project-local.
Severity: Moderate

### O-08 README is template-level and missing project operations docs
File path: [README.md:1](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/README.md:1)
Code snippet:
```md
# Svelte + Vite
This template should help get you started...
```
Explanation: No project-specific setup, env var, Firebase architecture, or deployment steps.
Why problematic: High onboarding risk and production misconfiguration risk.
Suggested fix: Replace with real docs: setup, env schema, Firebase rules strategy, release process.
Severity: Moderate

### O-09 Missing `.env.example` despite `.gitignore` contract
File path: [.gitignore:27](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/.gitignore:27)
Code snippet:
```gitignore
!.env.example
```
Explanation: `.env.example` is expected but absent.
Why problematic: Environment setup is undocumented and error-prone.
Suggested fix: Add `.env.example` with non-secret placeholder values and comments.
Severity: Moderate

### O-10 SEO metadata is minimal
File path: [index.html:4](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/index.html:4)
Code snippet:
```html
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>COUP: REFORMATION</title>
```
Explanation: Missing description/OpenGraph/Twitter/canonical/robots metadata.
Why problematic: Poor sharing previews and discoverability.
Suggested fix: Add complete SEO/social metadata and favicon manifest set.
Severity: Moderate

### O-11 Hash-based routing limits SEO and deep-link behavior
File path: [src/pages/GameShell.svelte:2277](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:2277)
Code snippet:
```svelte
const hashPath = window.location.hash.replace(/^#/, "") || "/";
```
Explanation: Routing logic depends on hash fragments.
Why problematic: Weaker crawlability and less clean URLs.
Suggested fix: Move to history API routing with proper server rewrites or SvelteKit.
Severity: Moderate

### O-12 Input validation is weak and client-only
File path: [src/pages/GameShell.svelte:1352](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1352)
Code snippet:
```svelte
if (!inputName) return showWarning(WARN.NEED_NAME);
```
Explanation: No trim/length/rate validation on writes beyond UI-level constraints.
Why problematic: Malformed or abusive payloads can be written directly to DB.
Suggested fix: Add strict client validation and enforce limits in Firebase rules/functions.
Severity: Moderate

### O-13 `document.execCommand("copy")` legacy fallback
File path: [src/pages/GameShell.svelte:1298](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1298)
Code snippet:
```svelte
document.execCommand("copy");
```
Explanation: Uses deprecated legacy clipboard API fallback.
Why problematic: Inconsistent browser behavior and maintainability debt.
Suggested fix: Prefer async clipboard API with feature detection and robust fallback UX.
Severity: Moderate

### O-14 Font strategy uses heavy OTF/TTF and includes unused faces
File path: [src/app.css:58](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/app.css:58)
Code snippet:
```css
@font-face { font-family: TrajanPro-Bold; src: url('/fonts/TrajanPro-Bold.otf') ... }
```
Explanation: Large desktop font formats are shipped; several faces are not referenced by active vars.
Why problematic: Extra bandwidth and slower rendering.
Suggested fix: Convert/subset to WOFF2 and remove unused font files.
Severity: Moderate

### O-15 Build observability settings hide bundle regressions
File path: [vite.config.js:27](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/vite.config.js:27)
Code snippet:
```js
reportCompressedSize: false,
chunkSizeWarningLimit: 800,
```
Explanation: Compressed-size reports are disabled and warning threshold is high.
Why problematic: Performance regressions can slip into production unnoticed.
Suggested fix: Enable compressed-size reporting and lower warning thresholds.
Severity: Moderate

## Minor Issues

### N-01 Unused imports and handlers in About page
File path: [src/About.svelte:3](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/About.svelte:3)
Code snippet:
```svelte
import ICONS from "./lib/icons.json";
function onKeyDown(e) { if (e.key === "Escape") close(); }
```
Explanation: `ICONS` and `onKeyDown` are defined but not used.
Why problematic: Minor clutter and misleading intent.
Suggested fix: Remove or wire keyboard handling through `<svelte:window on:keydown>`.
Severity: Minor

### N-02 Unused Escape handler in Rules page
File path: [src/Rules.svelte:62](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/Rules.svelte:62)
Code snippet:
```svelte
function onKeyDown(e) {
  if (e.key === "Escape") close();
}
```
Explanation: Escape handler exists but is never attached.
Why problematic: Expected keyboard behavior does not exist.
Suggested fix: Add `<svelte:window on:keydown={onKeyDown}>` or remove dead function.
Severity: Minor

### N-03 Unused `onDestroy` import
File path: [src/pages/GameShell.svelte:2](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:2)
Code snippet:
```svelte
import { onMount, onDestroy } from "svelte";
```
Explanation: `onDestroy` is imported but not used.
Why problematic: Minor readability noise.
Suggested fix: Remove unused import.
Severity: Minor

### N-04 Unused variables in `GameShell`
File path: [src/pages/GameShell.svelte:949](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:949)
Code snippet:
```svelte
let heartbeatInterval;
let coinLayerEl;
let showSettings = false;
```
Explanation: Multiple declarations are unused (`heartbeatInterval`, `coinLayerEl`, `showSettings`, `particleFrame`, etc.).
Why problematic: Increases code entropy.
Suggested fix: Remove dead state or fully implement the feature.
Severity: Minor

### N-05 Global `img { pointer-events: none; }`
File path: [src/app.css:2](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/app.css:2)
Code snippet:
```css
button:disabled,
img {
  pointer-events: none;
}
```
Explanation: All images are non-interactive globally.
Why problematic: Can block expected interactions/context actions and complicate accessibility behavior.
Suggested fix: Scope this rule only to specific UI containers.
Severity: Minor

### N-06 Workspace artifact present (`.DS_Store`)
File path: [.DS_Store](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/.DS_Store)
Code snippet:
```txt
.DS_Store exists in workspace root.
```
Explanation: Finder metadata artifact is present locally.
Why problematic: Repository hygiene issue if accidentally staged.
Suggested fix: Remove local file and keep `.gitignore` rule.
Severity: Minor

## Asset Problems

1. Duplicate card/logo asset strategy across `public/` and `src/assets/`.
File path: [src/assets](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/assets)
Code snippet:
```txt
public/duke.png (1.0M) + src/assets/duke.png (448K)
```
Explanation: Same logical assets are maintained in two locations.
Why problematic: Drift risk and unclear source of truth.
Suggested fix: Keep one canonical asset location.
Severity: Major

2. Unused asset file detected.
File path: [public/audio/fire_background.mp3](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/public/audio/fire_background.mp3)
Code snippet:
```txt
Referenced nowhere in source.
```
Explanation: File is tracked but not used.
Why problematic: Repo and deployment bloat.
Suggested fix: Remove unused file or wire it intentionally.
Severity: Moderate

3. Extremely large media payloads tracked in Git.
File path: [public/audio/fireplace_background_sound.mp3](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/public/audio/fireplace_background_sound.mp3)
Code snippet:
```txt
~9.1 MB (single audio file)
```
Explanation: Several large binary assets are versioned directly.
Why problematic: Slower clone/deploy and higher CDN transfer costs.
Suggested fix: Compress/re-encode assets, use Git LFS for large binaries.
Severity: Major

4. Non-web-optimal audio/image/font formats used.
File path: [public/fonts](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/public/fonts)
Code snippet:
```txt
OTF/TTF + AIF used in production assets.
```
Explanation: Web delivery favors WOFF2/modern compressed media.
Why problematic: Higher transfer and slower start render.
Suggested fix: Convert to WOFF2/optimized audio codecs.
Severity: Moderate

## Dependency Problems

1. Security advisories in transitive tree (`svelte`/`devalue`).
File path: [package-lock.json](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/package-lock.json)
Code snippet:
```json
"moderate": 2
```
Explanation: Audit reports unresolved moderate vulnerabilities.
Why problematic: Known security debt in production dependency graph.
Suggested fix: Update to patched versions and gate merges with audit checks.
Severity: Moderate

2. Outdated direct dependencies.
File path: [package.json](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/package.json)
Code snippet:
```json
firebase 12.7.0 -> 12.10.0, svelte 5.46.4 -> 5.53.11
```
Explanation: Several upgrades are available.
Why problematic: Missed patches and performance fixes.
Suggested fix: Upgrade with changelog-driven migration plan.
Severity: Moderate

3. Unused dependency footprint.
File path: [package.json:22](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/package.json:22)
Code snippet:
```json
"brotli-compress": "^1.3.3",
"gzip": "^0.1.0"
```
Explanation: No code references found.
Why problematic: Extra attack surface and install overhead.
Suggested fix: Remove unused packages.
Severity: Moderate

## Build Problems

1. Deprecated optimizeDeps config with Rolldown.
File path: [vite.config.js:53](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/vite.config.js:53)
Code snippet:
```js
optimizeDeps.esbuildOptions
```
Explanation: Build warns this is deprecated.
Why problematic: Forward compatibility risk.
Suggested fix: Use `optimizeDeps.rolldownOptions`.
Severity: Moderate

2. Experimental plugin/toolchain warning in production build.
File path: [vite.config.js:1](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/vite.config.js:1)
Code snippet:
```txt
Support for vite 8 beta in vite-plugin-svelte is experimental
```
Explanation: Current stack is on an experimental compatibility path.
Why problematic: Unexpected build/runtime edge cases.
Suggested fix: Move to fully supported stack or pin known-good versions with CI matrix.
Severity: Moderate

3. Compression strategy is gzip-only; brotli path absent.
File path: [vite.config.js:15](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/vite.config.js:15)
Code snippet:
```js
compression({ algorithm: "gzip", ext: ".gz" })
```
Explanation: Brotli is typically better for JS/CSS delivery and is currently not generated.
Why problematic: Leaves transfer savings on the table.
Suggested fix: Add brotli output and ensure hosting serves precompressed variants correctly.
Severity: Moderate

## Security Concerns

1. Client can mutate authoritative game state directly.
File path: [src/pages/GameShell.svelte:1758](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1758)
Code snippet:
```svelte
await update(ref(db, `rooms/${roomId}`), updates);
```
Explanation: No trusted server authority for move validation.
Why problematic: Tampering/cheating risk.
Suggested fix: Backend-authoritative action pipeline.
Severity: Critical

2. Room existence/membership not verified before presence write.
File path: [src/pages/GameShell.svelte:1444](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1444)
Code snippet:
```svelte
set(ref(db, `rooms/${code}/players/${user.uid}/presence`), true);
```
Explanation: Arbitrary path writes are possible.
Why problematic: Data integrity risk.
Suggested fix: Verify first; enforce in rules.
Severity: Critical

3. Missing repository-level evidence of Firebase rules/App Check.
File path: [src/core/firebase.js:6](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/core/firebase.js:6)
Code snippet:
```js
import.meta.env.VITE_FIREBASE_*
```
Explanation: Config is public-facing by design; backend controls are not versioned here.
Why problematic: Misconfiguration can expose write surface broadly.
Suggested fix: Commit and validate hardened Firebase rules + App Check policy.
Severity: Critical

## Firebase Usage Problems

1. `onValue` on full room object drives heavy read/write coupling.
File path: [src/pages/GameShell.svelte:1450](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1450)
Code snippet:
```svelte
onValue(ref(db, `rooms/${code}`), ...)
```
Explanation: Entire room is observed and reprocessed each change.
Why problematic: Cost/scalability pressure.
Suggested fix: Fine-grained listeners and indexed schema paths.
Severity: Major

2. Transaction callbacks contain non-transactional side effects.
File path: [src/core/roomActions.js:92](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/core/roomActions.js:92)
Code snippet:
```js
await runTransaction(roomRef, (room) => { ... remove(ref(db, ...)) ... })
```
Explanation: Side effects can run multiple times during retries.
Why problematic: Inconsistent state.
Suggested fix: Side effects after successful transaction only.
Severity: Critical

3. Anonymous auth flow has no abuse controls shown.
File path: [src/core/session.js:24](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/core/session.js:24)
Code snippet:
```js
await signInAnonymously(auth);
```
Explanation: No rate limiting/App Check/anti-abuse wiring shown in codebase.
Why problematic: Spam and automated abuse risk.
Suggested fix: Enforce App Check and server-side limits.
Severity: Major

## Performance Optimization Opportunities

1. Remove preloaded multi-MB ambience on startup.
File path: [src/pages/GameShell.svelte:2436](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:2436)
Code snippet:
```svelte
preload="auto"
```
Explanation: Aggressive preload costs startup bandwidth.
Why problematic: Slower FCP/TTI on constrained networks.
Suggested fix: `preload="none"` and lazy start.
Severity: Major

2. Reduce room listener payload and sorting frequency.
File path: [src/pages/GameShell.svelte:1046](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1046)
Code snippet:
```svelte
Object.values(chatObj).sort(...)
```
Explanation: Sorting large objects every update is expensive.
Why problematic: Jank under active rooms.
Suggested fix: Incremental append strategy and capped server lists.
Severity: Major

3. Split monolith for better code-splitting and memoization boundaries.
File path: [src/pages/GameShell.svelte](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte)
Code snippet:
```txt
Single 3257-line component controls all scenes.
```
Explanation: Tight coupling increases rerender scope.
Why problematic: Hard to optimize selectively.
Suggested fix: Scene-level components + derived stores + memoized selectors.
Severity: Major

## Structural Improvements

1. Reinstate a real app shell/router boundary.
File path: [src/main.js:3](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/main.js:3)
Code snippet:
```js
import App from "./pages/GameShell.svelte";
```
Explanation: App shell indirection is bypassed.
Why problematic: Dead files and fragmented route logic.
Suggested fix: Mount `App.svelte`, keep `GameShell` scene-focused.
Severity: Major

2. Remove or isolate legacy modules (`stores.js`, `core/*`) until used.
File path: [src/stores.js:1](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/stores.js:1)
Code snippet:
```js
board: Array(64).fill(null)
```
Explanation: Legacy logic from unrelated gameplay remains.
Why problematic: Architectural confusion.
Suggested fix: Delete dead modules or migrate them into active architecture with tests.
Severity: Major

3. Consolidate asset source-of-truth location.
File path: [public](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/public)
Code snippet:
```txt
Cards/logos duplicated in public/ and src/assets/.
```
Explanation: Multiple copies of same logical assets.
Why problematic: Drift and wasted storage.
Suggested fix: Keep one canonical location and import strategy.
Severity: Major

## Suggested Refactors

1. Extract Firebase adapter layer from UI component.
File path: [src/pages/GameShell.svelte:674](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:674)
Code snippet:
```svelte
const app = initializeApp(ENV_CONFIG);
const auth = getAuth(app);
const db = getDatabase(app);
```
Explanation: Network/database concerns are embedded in view code.
Why problematic: Hard to test and secure.
Suggested fix: Move into dedicated service modules with typed action APIs.
Severity: Major

2. Introduce deterministic game-engine module with pure reducers.
File path: [src/pages/GameShell.svelte:1966](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1966)
Code snippet:
```svelte
function applyEffect(room, act) { ... }
```
Explanation: Core game logic is entangled with side effects.
Why problematic: Difficult correctness testing and race handling.
Suggested fix: Pure reducer + command/event model + server-side commit.
Severity: Major

3. Split CSS into token/base/scene/component layers.
File path: [src/app.css](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/app.css)
Code snippet:
```txt
Single global 3997-line stylesheet
```
Explanation: Global cascade controls everything.
Why problematic: Refactors are high-risk.
Suggested fix: Modularize styles and enforce naming boundaries.
Severity: Major

## Files That Should Not Exist In The Repo

1. Local Finder artifact.
File path: [.DS_Store](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/.DS_Store)
Code snippet:
```txt
MacOS metadata file
```
Explanation: Non-source artifact.
Why problematic: Pollution risk if staged.
Suggested fix: Remove local artifact before commits.
Severity: Minor

2. Generated build directory in working tree.
File path: [dist](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/dist)
Code snippet:
```txt
Production bundle output present locally.
```
Explanation: Generated artifacts should be ephemeral unless explicitly versioned strategy exists.
Why problematic: Easy to accidentally ship stale bundles.
Suggested fix: Keep build artifacts out of source control and release from CI artifacts.
Severity: Minor

3. Unused duplicate source assets.
File path: [src/assets](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/assets)
Code snippet:
```txt
Card image set duplicated against public/ usage.
```
Explanation: Duplicated logical assets not used as imports in app runtime.
Why problematic: Maintenance and storage bloat.
Suggested fix: Remove unused duplicates or migrate to import-based usage.
Severity: Major

## Files That Should Be Ignored In Git

1. Environment files beyond templates.
File path: [.gitignore:25](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/.gitignore:25)
Code snippet:
```gitignore
.env
.env.*
```
Explanation: Rules exist, but `.env.example` is missing.
Why problematic: Team setup friction and accidental secret handling mistakes.
Suggested fix: Keep ignore rules and add `.env.example` only.
Severity: Moderate

2. Build outputs and dependencies.
File path: [.gitignore:10](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/.gitignore:10)
Code snippet:
```gitignore
node_modules
dist
```
Explanation: Correctly ignored, but both directories are present locally.
Why problematic: Accidental staging risk in manual workflows.
Suggested fix: Keep ignore rules and rely on CI/CD build artifacts.
Severity: Minor

3. OS/editor artifacts.
File path: [.gitignore:19](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/.gitignore:19)
Code snippet:
```gitignore
.DS_Store
.vscode/*
```
Explanation: Rules are correct; local `.DS_Store` still exists.
Why problematic: Hygiene drift.
Suggested fix: Periodic cleanup and pre-commit checks.
Severity: Minor

## Potential Future Problems

1. Data model corruption from malformed writes will crash rendering.
File path: [src/pages/GameShell.svelte:2723](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:2723)
Code snippet:
```svelte
`${roomData.players[turnPlayerId].name}'S TURN`
```
Explanation: UI assumes room/player structures are always valid.
Why problematic: Any malformed data can trigger runtime exceptions.
Suggested fix: Add defensive guards and schema validation before rendering.
Severity: Major

2. Rising Firebase read/write costs with room growth.
File path: [src/pages/GameShell.svelte:1450](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:1450)
Code snippet:
```svelte
onValue(ref(db, `rooms/${code}`), ...)
```
Explanation: Full-room listeners and unbounded logs/chats will scale poorly.
Why problematic: Cost and latency increase with active usage.
Suggested fix: Path-sharded listeners, capped collections, and archival strategy.
Severity: Major

3. Build/tooling drift risk from experimental stack and deprecated settings.
File path: [vite.config.js:53](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/vite.config.js:53)
Code snippet:
```js
optimizeDeps.esbuildOptions
```
Explanation: Current config already emits deprecation warnings.
Why problematic: Future upgrades may break unexpectedly.
Suggested fix: Proactively migrate config and pin tested toolchain versions.
Severity: Moderate

4. Accessibility debt may compound as UI grows.
File path: [src/pages/GameShell.svelte:3224](/Users/hoangvu/Desktop/Code/HTML/coup-reformation/coup/src/pages/GameShell.svelte:3224)
Code snippet:
```svelte
aria-hidden="true" on interactive modal root
```
Explanation: Existing dialog semantics and interactive-role patterns are inconsistent.
Why problematic: Future features can become increasingly inaccessible.
Suggested fix: Adopt reusable accessible dialog/button primitives.
Severity: Major
