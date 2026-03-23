# COUP GAME — COMPLETE CODEBASE AUDIT
## 🔴 CRITICAL (fix immediately — broken/insecure)
**[SECURITY] Any room member can rewrite the entire game state** · `database.rules.json:49`
> `rooms/$roomId` grants `.write` to every current player, and the child validators only check shape, not ownership. A malicious client can set `status: "GAME_OVER"`, change `winner`, overwrite `deck`, edit other players' `hand`/`coins`, or replace `pendingAction` outright. Exact fix: make `rooms/**` server-authoritative (`".write": false` for clients), accept only narrow intents under `room_intents/{roomId}/{intentId}`, and resolve them in Cloud Functions/Admin SDK.
---
**[GAME LOGIC] All action resolution is client-authoritative, so cheating only requires DevTools** · `src/pages/GameShell.svelte:1709`, `src/pages/GameShell.svelte:1971`, `src/pages/GameShell.svelte:2141`, `src/pages/GameShell.svelte:2195`, `src/pages/GameShell.svelte:2283`, `src/pages/GameShell.svelte:2320`, `functions/index.js:40`
> Dealing, turn advancement, action commits, challenge resolution, deaths, exchanges, and inquisitor swaps all happen in client code. The backend only processes `SET_READY` and room chat. Any player can call these functions from the console or write equivalent RTDB payloads directly. Exact fix: move `startGame`, `commitAction`, `vote`, `resolveDeath`, `finalizeExchange`, `inqForceSwap`, and all turn advancement into Functions/Admin transactions; keep the client read-only except for intents.
---
**[SECURITY] Chat and log identity are forgeable** · `database.rules.json:31`, `database.rules.json:42`, `src/pages/GameShell.svelte:1098`, `src/pages/GameShell.svelte:2364`, `functions/index.js:62`
> `room_logs` are writable by any room member, and `CHAT_SEND` trusts a client-supplied `payload.sender`. A player can impersonate the host, another player, or the system in both chat and logs. Exact fix: never accept display names from the client for privileged writes; look up `rooms/{roomId}/players/{auth.uid}/name` on the server and make `room_logs/**` server-only.
---
**[GAME LOGIC] Dead cards still satisfy challenge proof, inquisitor reveal, and casualty selection** · `src/pages/GameShell.svelte:2080`, `src/pages/GameShell.svelte:2131`, `src/pages/GameShell.svelte:2147`
> `handleCard()` and `resolveDeath()` never verify `card.alive`. A player can prove a bluff with a dead card, reveal a dead card to the Inquisitor, or "lose" an already-dead influence and keep their last live card. Exact fix: reject any selection where `!p.hand[cIdx]?.alive` before mutating state.
```js
if (!p.hand?.[cIdx]?.alive) return room;
```
---
**[GAME LOGIC] Timeout handling lets players dodge coups, assassinations, and challenges by stalling** · `functions/game-engine.js:70`, `functions/index.js:78`, `src/pages/GameShell.svelte:1450`
> Expired `RESOLVING_DEATH` actions are cleared instead of forcing the target to lose a card. A couped player can simply wait until timeout and survive. On top of that, the server only checks once per minute, so a 60s action can hang for nearly 120s. Exact fix: expire each status explicitly server-side: auto-lose a live card for `RESOLVING_DEATH`, auto-fail the unrevealed claimant for `CHALLENGED`, and drive deadlines from a dedicated queue/Cloud Task instead of a full-minute cron scan.
---
**[GAME LOGIC] Treasury economy is internally inconsistent and can hard-fail on legitimate moves** · `src/pages/GameShell.svelte:1752`, `src/pages/GameShell.svelte:1975`, `src/pages/GameShell.svelte:2248`, `database.rules.json:74`
> `startGame()` initializes a finite treasury, `Income` subtracts from it, but `Foreign Aid` and `Tax` do not; `Assassinate`/`Coup` deduct coins from the player without refunding them to treasury; `Embezzle` can then grant more than the rules allow because `coins <= 30` is enforced. In 10-player Reformation, a legal embezzle can exceed the rules cap immediately. Exact fix: decide whether treasury is real or cosmetic, then update it consistently in the same transaction as every coin gain/spend; raise or remove the artificial `coins <= 30` cap if the rules permit larger totals.
---
**[BUILD] Production build is broken out of the box** · `vite.config.js:41`, `package.json:24`, `package.json:34`
> `npm run build` fails because Vite 8 now requires `esbuild` to be installed when `minify: "esbuild"` triggers `transformWithEsbuild`. The repo cannot produce a deployable bundle, and `check:bundle` is dead behind it. Exact fix: add `esbuild` as a direct dev dependency or remove the explicit minifier override.
---
**[REACTIVITY] Route sync can trigger duplicate room connections, listeners, and writes** · `src/pages/GameShell.svelte:1138`, `src/pages/GameShell.svelte:1140`, `src/pages/GameShell.svelte:1336`, `src/pages/GameShell.svelte:1568`
> `currentPath` is reactive, `applyRoute(currentPath)` is reactive, and `connectToRoom()` itself does `routerPush(target)`. Before `roomData` is populated, the route change can call `connectToRoom()` again, duplicating prechecks, `presence` writes, and listeners. Exact fix: make route handling one-way: either route changes call `connectToRoom()`, or `connectToRoom()` updates state without pushing a route that re-enters the same function; add an in-flight guard keyed by room code.
---
## 🟠 HIGH (severely degrades quality/perf/UX)
**[RACE CONDITION] Joining a room is split across four writes, so capacity and player order can corrupt under concurrency** · `src/pages/GameShell.svelte:1537`
> `joinGame()` does `get()`, then `update(players)`, then `set(ready)`, then a separate `runTransaction(playerOrder)`, then a separate `update(public_lobbies)`. Two users joining at once can overfill the room, drift `playerCount`, or insert the same UID twice. Exact fix: collapse join into one backend transaction on `rooms/{code}` that validates status/capacity/duplicate membership and updates lobby metadata atomically.
---
**[RACE CONDITION] Game start is non-transactional and not host-enforced in code** · `src/pages/GameShell.svelte:1709`
> `startGame()` never checks `isHost` or current room status, and it writes shuffled order, hands, deck, treasury, and status in one client-side `update()` with no compare-and-swap protection. A late join, stale `roomData`, or malicious client can start a broken game. Exact fix: move start-game to a server transaction that asserts `room.status === "LOBBY"`, `auth.uid === room.host`, `allReady === true`, and no pending action exists.
---
**[ROBUSTNESS] Listener permission failures and disconnect errors are never handled** · `src/pages/GameShell.svelte:1067`, `src/pages/GameShell.svelte:1389`, `src/pages/GameShell.svelte:1611`
> Every `onValue()` call omits the cancel/error callback. When a player is kicked and loses `.read` permission, or the network drops, the UI has no explicit recovery path and can sit on stale state. Exact fix: provide the third `onValue` callback and route failures to `leaveRoomLocalState()` plus a reconnect/kicked message.
---
**[PERFORMANCE] Timeout resolution full-scans the entire `/rooms` tree every minute** · `functions/index.js:78`
> `resolveExpiredActions` reads every room, every minute, then runs a transaction per expired room. That is O(total rooms) database read load regardless of whether any action is expiring. Exact fix: store expirations in a dedicated indexed path such as `pending_action_deadlines/{roomId}` or queue per-action Cloud Tasks at write time.
---
**[PERFORMANCE] Lobby listeners keep running outside the lobby browser** · `src/pages/GameShell.svelte:1387`, `src/pages/GameShell.svelte:1691`
> `fetchLobbies()` creates `lobbyListenerOff`, but `leaveRoomLocalState()` never calls it, and route changes away from `/browser` do not tear it down. Users keep paying realtime reads for public lobbies they are no longer viewing. Exact fix: add `if (lobbyListenerOff) lobbyListenerOff(); lobbyListenerOff = null;` when leaving the browser scene or joining a room.
---
**[STATE INTEGRITY] Exchange and inquisitor finalization trust the caller completely** · `src/pages/GameShell.svelte:2283`, `src/pages/GameShell.svelte:2320`
> `finalizeExchange()` and `inqForceSwap()` do not verify `room.pendingAction`, `status`, `source`, `target`, or `id`. Any caller with room write access can invoke them at the wrong time and clear `pendingAction` or mutate the deck/hand. Exact fix: assert the expected action ID and role inside the transaction before doing any mutation.
---
**[VALIDATION] Corrupted room data can white-screen the client because no schema check exists after reads** · `src/core/validation.js:1`, `src/pages/GameShell.svelte:1542`, `src/pages/GameShell.svelte:1626`, `src/pages/GameShell.svelte:2919`
> `validation.js` only sanitizes name/code/chat strings. Once room data is read, the UI assumes `mode`, `playerOrder`, `players[uid].hand`, `pendingAction.target`, and other nested fields all exist. With the current loose write model, one malformed room object can crash every connected client. Exact fix: validate snapshots against a room schema before assigning `roomData`, and reject/render an error state if the shape is invalid.
---
**[PERFORMANCE] Feed hydration discards message IDs, forcing unkeyed DOM updates on every realtime tick** · `src/pages/GameShell.svelte:1046`, `src/pages/GameShell.svelte:2836`, `src/pages/GameShell.svelte:3007`, `src/pages/GameShell.svelte:3041`
> `hydrateFeed()` uses `Object.values(obj)`, so the list items lose stable keys. The chat and log loops are therefore unkeyed, which increases DOM churn and can cause scroll jumps when messages arrive quickly. Exact fix: return `Object.entries(obj).map(([id, value]) => ({ id, ...value }))` and key every loop with `(item.id)`.
---
**[ACCESSIBILITY] Dialogs are not real dialogs for keyboard and screen-reader users** · `src/pages/GameShell.svelte:3462`, `src/pages/GameShell.svelte:3496`
> The inspector overlay is a clickable `div` with `role="button"`, the kick modal has no focus trap or initial focus handoff, and background controls remain tabbable behind it. Exact fix: use a real dialog pattern: set focus into the modal on open, trap tab navigation, close on `Escape`, and return focus to the opener on close.
---
**[ACCESSIBILITY] Critical game events are visual-only; there is no live region for turn changes, warnings, chat, or logs** · `src/pages/GameShell.svelte:2666`, `src/pages/GameShell.svelte:2990`, `src/pages/GameShell.svelte:3005`, `src/pages/GameShell.svelte:3039`
> `warning-toast`, turn indicator, chat feed, and log feed have no `role="status"`/`aria-live`. Screen-reader users do not get notified when it becomes their turn, when a challenge is issued, or when a warning appears. Exact fix: add a polite live region for routine updates and an assertive one for critical warnings.
---
**[TYPE SAFETY] Router usage is invalid and already fails static checks** · `src/App.svelte:6`
> `RouterProps` does not accept `useHash`, so `npm run check` currently fails. Even if runtime behavior happens to be okay, CI is already red. Exact fix: remove the unsupported prop and configure history mode via the router/documented options only.
---
**[PERFORMANCE] Ambience assets are large and continue playing muted when the tab is hidden** · `src/lib/sounds.json:16`, `src/lib/sounds.json:17`, `src/pages/GameShell.svelte:2614`
> The app references a ~3.5MB fireplace track and a ~1.0MB rain track. When the document is hidden, `onVis()` only fades them to `0` instead of pausing/suspending playback, so decoding and playback keep burning resources. Exact fix: pause background loops after fade-out and restart them on visibility regain; compress or stream the ambient tracks more aggressively.
---
**[CODE QUALITY] Core game engine logic is duplicated in client and Cloud Functions** · `src/pages/GameShell.svelte:2214`, `src/pages/GameShell.svelte:2344`, `functions/game-engine.js:1`
> `applyEffect()` and `advanceTurn()` live in two places. Any future rules fix can land in one copy and not the other, creating split-brain bugs between client-timeout resolution and server-timeout resolution. Exact fix: keep a single server-authoritative engine module and make the client render-only.
---
## 🟡 MEDIUM (bad practice, tech debt, UX friction)
**[UX] Most async gameplay handlers have no recovery path when Firebase writes fail** · `src/pages/GameShell.svelte:1494`, `src/pages/GameShell.svelte:1529`, `src/pages/GameShell.svelte:1709`, `src/pages/GameShell.svelte:2000`, `src/pages/GameShell.svelte:2360`
> `createGame`, `joinGame`, `startGame`, `vote`, and `sendChat` all await network writes without `try/catch`, user-visible retry, or disabled-submit state. Failures fall into console noise and leave the UI ambiguous. Exact fix: wrap each handler, surface a toast, and block repeat input while the request is in flight.
---
**[STATE HYGIENE] Leaving a room does not reset several per-game UI flags** · `src/pages/GameShell.svelte:1691`
> `leaveRoomLocalState()` clears `roomData` and chat, but it leaves `isTargeting`, `selectedMove`, `turnPlayerId`, `isMyTurn`, `winnerName`, `showKickConfirm`, and kick-target state untouched. Stale state can bleed into the next session. Exact fix: reset every session-scoped variable there, not just the networking fields.
---
**[PERFORMANCE] Multiple unkeyed loops still exist outside the chat/log hot paths** · `src/About.svelte:125`, `src/About.svelte:170`, `src/Changelog.svelte:35`, `src/Changelog.svelte:40`, `src/Rules.svelte:180`, `src/Rules.svelte:243`, `src/Rules.svelte:273`, `src/Rules.svelte:285`, `src/pages/GameShell.svelte:2919`, `src/pages/GameShell.svelte:3151`, `src/pages/GameShell.svelte:3196`, `src/pages/GameShell.svelte:3343`, `src/pages/GameShell.svelte:3417`
> ESLint is right here: these loops are all unkeyed. On reorder, insertion, or filtered updates, Svelte reuses DOM nodes incorrectly and can produce animation/focus glitches. Exact fix: key by stable identity (`uid`, `entry.date`, `section.id`, card index only if the array is immutable).
---
**[GAME LOGIC] AFK timing constants disagree with actual behavior** · `src/pages/GameShell.svelte:684`, `src/pages/GameShell.svelte:2595`
> `CONF.TIMINGS.AUTO_PASS` says `120000`, but the real auto-pass fires after `60000`, with a warning at `10000`. This is confusing for maintenance and makes balancing harder. Exact fix: replace the magic numbers with the config constants and keep one source of truth.
---
**[UX] Chat and log panes never auto-scroll or preserve a “new messages” state** · `src/pages/GameShell.svelte:1067`, `src/pages/GameShell.svelte:1071`, `src/app.css:2155`, `src/app.css:2302`
> New chat and log entries arrive, but there is no logic to keep the viewport pinned when the user is already at the bottom, and no unread badge when they are not. Exact fix: track scroll position and auto-scroll only when the user is already near the end.
---
**[ACCESSIBILITY] Several icon-only or non-obvious controls are missing explicit labels** · `src/pages/GameShell.svelte:2902`, `src/pages/GameShell.svelte:2934`, `src/pages/GameShell.svelte:3489`
> The room-code copy button exposes only the raw code, the kick icon button relies on `title`, and the notes FAB has no accessible name. Exact fix: add `aria-label="Copy room code"`, `aria-label={"Remove " + name}`, and `aria-label="Toggle notes panel"`.
---
**[ACCESSIBILITY] Rules page uses fake table semantics without real table relationships** · `src/Rules.svelte:240`
> The action matrix uses `role="table"` on a `div`, but the children are generic sections with no `rowgroup`, `cell`, or header relationships. Screen readers do not get a usable matrix. Exact fix: use a real `<table>` for the action matrix or fully implement the ARIA grid/table pattern.
---
**[MOBILE / A11Y] Some interactive targets still fall under the 44px minimum** · `src/pages/GameShell.svelte:2936`, `src/app.css:1812`, `src/app.css:1580`
> The kick button is hard-coded to `42x42`, the room-code copy hint is `42x42`, and the sound slider thumb is `14x14`. These are awkward on touch devices and fail the usual WCAG target-size guidance. Exact fix: bump tap targets to at least `44px` and give the slider a larger hit area.
---
**[INPUT CONSISTENCY] UI name length and validation rules disagree** · `src/pages/GameShell.svelte:2743`, `src/core/validation.js:2`, `database.rules.json:68`
> The menu input caps names at `12` characters, while validation and RTDB rules allow `24`. Players get truncated in the UI long before the actual backend limit. Exact fix: pick one limit and use it everywhere.
---
**[CODE QUALITY] `src/lib/vars.js` is dead, and several state fields are legacy leftovers** · `src/lib/vars.js:1`, `src/pages/GameShell.svelte:987`
> `Vars` is not imported anywhere, and `mouseDownHandler` is declared/cleaned up but never assigned. This is misleading during debugging because it suggests a centralized store and listeners that do not exist. Exact fix: delete unused files/fields or wire them up for real.
---
**[UX] `exitGame()` swallows failures with only a console error** · `src/pages/GameShell.svelte:1879`
> If the leave transaction fails, users get silently dumped back to menu with no explanation. Exact fix: show a toast on failure and only clear local state after the user sees what happened.
---
## 🟢 LOW (polish, consistency, minor improvements)
**[CODE QUALITY] `console.error` is still present on production paths** · `src/core/firebase.js:28`, `src/pages/GameShell.svelte:1880`, `src/pages/GameShell.svelte:2560`
> Error logging itself is fine, but right now these are the only recovery path in several user-facing failures. Exact fix: pair each with user-visible handling or centralize them in a telemetry/logger layer.
---
**[SEO / DEPLOYMENT] `index.html` still points canonical traffic at `https://example.com/`** · `index.html:26`
> This will poison canonical signals the moment the site is deployed. Exact fix: replace it with the real production URL or omit the tag until that URL exists.
---
**[DOCS] README version and quality-gate claims are already stale** · `README.md:8`, `README.md:52`
> The README says Vite 7, but `package.json` is on Vite 8, and it presents `npm run ci` as a full quality gate even though `npm run build` and `npm run check` currently fail. Exact fix: update the version text and only advertise the gate once it passes.
---
**[ACCESSIBILITY] NotFound binds Enter/Escape globally instead of scoping hotkeys to explicit controls** · `src/pages/NotFound.svelte:15`
> Pressing `Enter` anywhere on the 404 screen triggers navigation, which is surprising and can conflict with assistive tech expectations. Exact fix: keep Escape for close/home if you want, but let Enter activate only the focused button.
---
**[UX] Public lobbies are rendered in database iteration order, not by freshness or occupancy** · `src/pages/GameShell.svelte:1389`
> `Object.entries(d)` is mapped directly with no sort, so the browser list order is effectively arbitrary. Exact fix: sort by `updatedAt` descending or by `playerCount` before rendering.
---
**[CODE QUALITY] `GameShell.svelte` is a 3.5k-line god component that mixes routing, audio, physics, RTDB, rules, and UI** · `src/pages/GameShell.svelte:1`
> The file currently owns page routing, Firebase bootstrap usage, intent writes, realtime listeners, animation loops, audio pooling, physics, lobby UI, board UI, and the game engine. That makes every bug harder to reason about and every change higher risk. Exact fix: split it into at least `LobbyScene.svelte`, `GameScene.svelte`, `DecisionCenter.svelte`, `ChatLogPanel.svelte`, `useRoomConnection.js`, and a server-only action resolver.
---
## 📊 SUMMARY SCORECARD
| Category | Issues Found | Critical | High | Medium | Low |
| --- | ---: | ---: | ---: | ---: | ---: |
| Security | 4 | 3 | 1 | 0 | 0 |
| Performance | 6 | 0 | 5 | 1 | 0 |
| Accessibility | 6 | 0 | 2 | 3 | 1 |
| Code Quality | 8 | 1 | 2 | 3 | 2 |
| UX | 7 | 0 | 2 | 4 | 1 |
| Game Logic | 8 | 4 | 2 | 2 | 0 |
Security: **2/10**
Performance: **4/10**
Accessibility: **3/10**
Code Quality: **3/10**
UX: **4/10**
Game Logic: **1/10**
**Overall Health Score: 28/100**
**Top 5 Must-Fix list**
1. Lock down RTDB writes and move all room mutations to Cloud Functions/Admin transactions. Estimated fix time: **2-4 days**.
2. Fix the dead-card / skipped-death exploits and rewrite timeout resolution so stalled players cannot dodge elimination. Estimated fix time: **0.5-1 day**.
3. Make room join/start/action flows atomic and server-authoritative. Estimated fix time: **1.5-3 days**.
4. Repair the build pipeline (`esbuild` dependency / minifier config) and remove the invalid Router prop so CI can pass again. Estimated fix time: **30-60 minutes**.
5. Break up `GameShell.svelte` and add proper listener/error cleanup, live regions, and dialog focus management. Estimated fix time: **1-2 days**.
