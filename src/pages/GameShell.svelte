<script>
  import { onDestroy, onMount, tick } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import { push as routerPush } from "svelte-spa-router";
  import { signInAnonymously, onAuthStateChanged } from "firebase/auth";
  import { httpsCallable } from "firebase/functions";
  import { ref, get, onValue } from "firebase/database";
  import Icon from "@iconify/svelte";
  import Modal from "../components/Modal.svelte";
  import { auth, db, funcs } from "../core/firebase.js";
  import {
    sanitizePlayerName,
    sanitizeRoomCode,
    sanitizeChatMessage,
  } from "../core/validation.js";
  import { createActionId } from "../game-engine/action-rules.js";

  let RulesComp = null;
  let AboutComp = null;
  let ChangelogComp = null;

  const createGameFn = httpsCallable(funcs, "createGame");
  const joinGameFn = httpsCallable(funcs, "joinGame");
  const startGameFn = httpsCallable(funcs, "startGame");
  const leaveGameFn = httpsCallable(funcs, "leaveGame");
  const kickPlayerFn = httpsCallable(funcs, "kickPlayer");
  const submitIntentFn = httpsCallable(funcs, "submitIntent");
  const commitActionFn = httpsCallable(funcs, "commitAction");
  const resolveDeathFn = httpsCallable(funcs, "resolveDeath");
  const finalizeExchangeFn = httpsCallable(funcs, "finalizeExchange");
  const inqForceSwapFn = httpsCallable(funcs, "inqForceSwap");

  function getRemoteErrorMessage(error, fallback = "Operation failed.") {
    const details = error?.details;
    if (typeof details === "string" && details.trim()) return details.trim();
    if (details && typeof details.message === "string" && details.message.trim()) {
      return details.message.trim();
    }

    const message = String(error?.message || "").trim();
    if (message) {
      return message.replace(/^functions\/[a-z-]+:\s*/i, "");
    }

    return fallback;
  }

  function normalizeErrorCode(error) {
    const raw =
      typeof error === "string"
        ? error
        : String(error?.code || error?.details?.code || "");

    return raw
      .replace(/^functions\//i, "")
      .replace(/^auth\//i, "")
      .replace(/-/g, "_")
      .toUpperCase();
  }

  function friendlyError(error) {
    switch (normalizeErrorCode(error)) {
      case "PERMISSION_DENIED":
        return "You don't have permission to do that.";
      case "UNAVAILABLE":
        return "Connection lost. Please try again.";
      default:
        return "Something went wrong. Please retry.";
    }
  }

  /**
   * @typedef {boolean | null | { quiet?: boolean, rethrow?: boolean }} InvokeServerOptions
   */

  /**
   * @param {(payload: unknown) => Promise<{ data?: unknown }>} callable
   * @param {unknown} payload
   * @param {string} fallback
   * @param {InvokeServerOptions} [options=false]
   */
  async function invokeServer(callable, payload, fallback, options = false) {
    const config =
      options && typeof options === "object"
        ? /** @type {{ quiet?: boolean, rethrow?: boolean }} */ (options)
        : null;
    const quiet = typeof options === "boolean" ? options : !!config?.quiet;
    const rethrow = !!config?.rethrow;

    try {
      const result = await callable(payload);
      return result?.data ?? null;
    } catch (error) {
      console.error(error);
      if (!quiet) showWarning(getRemoteErrorMessage(error, fallback));
      if (rethrow) throw error;
      return null;
    }
  }

  async function openLazyPage(which) {
    // load only when needed
    if (which === "rules" && !RulesComp) {
      RulesComp = (await import("../Rules.svelte")).default;
    }
    if (which === "about" && !AboutComp) {
      AboutComp = (await import("../About.svelte")).default;
    }
    if (which === "changelog" && !ChangelogComp) {
      ChangelogComp = (await import("../Changelog.svelte")).default;
    }
  }

  import ICONS from "../lib/icons.json";
  import { WARN, LOG } from "../lib/messages.js";
  import SOUNDS from "../lib/sounds.json";

  class AmbienceEngine {
    constructor() {
      this.enabled = true;
      this.started = false;
      this.rain = null;
      this.fire = null;
      this.volume = 0.35;
      this._fading = 0;
    }

    setRefs({ rain, fire }) {
      this.rain = rain;
      this.fire = fire;
    }

    setEnabled(v) {
      this.enabled = !!v;
      this.applyVolumes(true);
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      this.applyVolumes(true);
    }

    applyVolumes(immediate = false) {
      if (!this.rain || !this.fire) return;

      const targetRain = this.enabled ? this.volume : 0;
      const targetFire = this.enabled ? this.volume * 0.85 : 0;

      if (immediate) {
        this.rain.volume = targetRain;
        this.fire.volume = targetFire;
        return;
      }
    }

    async start() {
      if (this.started) return true;
      if (!this.rain || !this.fire) return false;

      try {
        this.rain.load();
        this.fire.load();

        this.rain.loop = true;
        this.fire.loop = true;

        // start from 0 (fade in)
        this.rain.volume = 0;
        this.fire.volume = 0;

        await Promise.all([this.rain.play(), this.fire.play()]);

        this.started = true;
        this.fadeTo(this.enabled ? this.volume : 0, 650);
        return true;
      } catch {
        this.started = false;
        return false;
      }
    }

    fadeTo(vol, ms = 500) {
      if (!this.rain || !this.fire) return;

      if (this._fading) cancelAnimationFrame(this._fading);

      const fromRain = this.rain.volume || 0;
      const fromFire = this.fire.volume || 0;

      const toRain = this.enabled ? vol : 0;
      const toFire = this.enabled ? vol * 0.85 : 0;

      const start = performance.now();
      const tick = () => {
        const t = Math.max(0, Math.min(1, (performance.now() - start) / ms));
        this.rain.volume = fromRain + (toRain - fromRain) * t;
        this.fire.volume = fromFire + (toFire - fromFire) * t;
        if (t < 1) this._fading = requestAnimationFrame(tick);
      };
      this._fading = requestAnimationFrame(tick);
    }

    stop() {
      if (this._fading) cancelAnimationFrame(this._fading);
      this._fading = 0;

      if (this.rain) {
        this.rain.pause();
        this.rain.currentTime = 0;
      }
      if (this.fire) {
        this.fire.pause();
        this.fire.currentTime = 0;
      }
      this.started = false;
    }
  }

  // Coin physics
  class CoinPhysics {
    constructor(w, h) {
      this.w = w;
      this.h = h;

      this.coins = [];

      this.gravity = 1;
      this.airDrag = 0.8;
      this.groundFriction = 0.4;
      this.restitution = 0.03;

      this.angularDamping = 0.2;
      this.maxSpin = 0.01;

      this.sleepVel = 0.01;
      this.sleepFrames = 12;

      this.baumgarte = 0.22;

      this.restAngularFriction = 0.78;

      this.player = { x: 0, y: 0, w: 0, h: 0, cx: 0, cy: 0 };

      this.box = {
        x: w / 2 - 100,
        y: h / 2,
        w: 200,
        h: 100,
        bottom: h / 2 + 100,
      };

      this.MAX_COINS = 140;

      this._lastPlayerRectUpdate = 0;
      this.canvasEl = null;
      this.playerEl = null;

      this._cellSize = 34;
      this._grid = new Map();

      this.stack = {
        perLayer: 5, // coins per row
        layerHeight: 8.5, // vertical spacing between layers
        spacingX: 9.2, // horizontal spacing inside one layer
        jitterX: 1.6,
        jitterY: 0.8,
      };
    }

    updatePlayerRect(rect, canvasEl) {
      if (!rect || !canvasEl) return;

      const cRect = canvasEl.getBoundingClientRect();
      const x = rect.left - cRect.left;
      const y = rect.top - cRect.top;

      this.player = {
        x,
        y,
        w: rect.width,
        h: rect.height,
        cx: x + rect.width * 0.5,
        cy: y + rect.height * 0.5,
      };
    }

    setDomRefs({ canvasEl, playerEl }) {
      this.canvasEl = canvasEl || null;
      this.playerEl = playerEl || null;
    }

    updateBoxRect(rect) {
      if (!rect) return;

      const nw = rect.width;
      const nh = rect.height;

      if (
        this.box &&
        Math.abs(this.box.w - nw) < 0.5 &&
        Math.abs(this.box.h - nh) < 0.5
      ) {
        return;
      }

      this.box = {
        x: 0,
        y: 0,
        w: nw,
        h: nh,
        bottom: nh,
      };

      // wake coins when box changes
      for (let i = 0; i < this.coins.length; i++) {
        const c = this.coins[i];
        if (!c) continue;
        c.sleeping = false;
        c.sleep = 0;
      }
    }

    getTowerSpawn(i = 0) {
      const box = this.box;
      const { perLayer, layerHeight, spacingX, jitterX, jitterY } = this.stack;

      const baseX = box.x + box.w * 0.76;
      const baseY = box.bottom - 14;

      const layer = Math.floor(i / perLayer);
      const idx = i % perLayer;

      const offset = idx - (perLayer - 1) / 2;

      return {
        x: baseX + offset * spacingX + (Math.random() - 0.5) * jitterX,
        y: baseY - layer * layerHeight + (Math.random() - 0.5) * jitterY,
      };
    }

    sendCoinToPlayer() {
      if (!this.coins.length) return;

      const idxFromEnd = [...this.coins]
        .reverse()
        .findIndex((c) => !c.isRemoving && c.mode === "physics");
      if (idxFromEnd === -1) return;

      const realIndex = this.coins.length - 1 - idxFromEnd;
      const coin = this.coins[realIndex];

      coin.mode = "toPlayer";
      coin.t = 0;

      coin.fromX = coin.x;
      coin.fromY = coin.y;

      coin.toX = this.box.w * 0.5;
      coin.toY = this.box.h + 40;

      coin.vx = 0;
      coin.vy = 0;
    }

    spawnCoinFromPlayer() {
      if (this.coins.length >= this.MAX_COINS) return;

      const towerIndex = this.coins.filter(
        (c) => c.mode === "physics" && !c.isRemoving
      ).length;
      const target = this.getTowerSpawn(towerIndex);

      const startX = this.box.w * 0.5;
      const startY = -40;

      this.coins.push({
        x: startX,
        y: startY,
        vx: 0,
        vy: 0,
        r: 10,
        angle: (Math.random() - 0.5) * 0.25,
        vAngle: (Math.random() - 0.5) * 0.015,

        mode: "toTreasury",
        t: 0,
        fromX: startX,
        fromY: startY,
        toX: target.x,
        toY: target.y,

        sleep: 0,
        sleeping: false,
        id: crypto.randomUUID(),
        opacity: 1,
        scale: 1,
      });
    }

    addCoin() {
      if (this.coins.length >= this.MAX_COINS) return;

      const towerIndex = this.coins.filter(
        (c) => c.mode === "physics" && !c.isRemoving
      ).length;
      const target = this.getTowerSpawn(towerIndex);

      const startX = target.x + (Math.random() - 0.5) * 10;
      const startY = this.box.y - 60;

      this.coins.push({
        id: crypto.randomUUID(),

        x: startX,
        y: startY,
        vx: (Math.random() - 0.5) * 1.5,
        vy: 0,
        r: 10,

        angle: (Math.random() - 0.5) * 0.2,
        vAngle: (Math.random() - 0.5) * 0.02,

        settled: false,
        mode: "physics",

        opacity: 1,
        scale: 1,

        sleep: 0,
        sleeping: false,
      });
    }

    removeCoin() {
      if (!this.coins.length) return;

      const idx = Math.floor(Math.random() * this.coins.length);
      const coin = this.coins[idx];

      coin.vy = -15;
      coin.vx = (Math.random() - 0.5) * 10;
      coin.isRemoving = true;
    }

    buildSpatialGrid() {
      const grid = this._grid;
      grid.clear();

      const cellSize = this._cellSize;
      const coins = this.coins;

      for (let i = 0; i < coins.length; i++) {
        const c = coins[i];
        if (!c) continue;
        if (c.isRemoving) continue;
        if (c.mode && c.mode !== "physics") continue;
        if (c.sleeping) continue;

        const gx = (c.x / cellSize) | 0;
        const gy = (c.y / cellSize) | 0;
        const key = gx + "," + gy;

        let bucket = grid.get(key);
        if (!bucket) grid.set(key, (bucket = []));
        bucket.push(i);
      }
    }

    resolveCoinCollisionsSpatial() {
      const grid = this._grid;
      const coins = this.coins;

      const neighbors = [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ];

      const iters = 2;

      for (let k = 0; k < iters; k++) {
        for (const [key, ids] of grid) {
          const comma = key.indexOf(",");
          const gx = parseInt(key.slice(0, comma), 10);
          const gy = parseInt(key.slice(comma + 1), 10);

          for (let a = 0; a < ids.length; a++) {
            const i = ids[a];
            const A = coins[i];
            if (!A || A.isRemoving) continue;

            for (let n = 0; n < neighbors.length; n++) {
              const nx = gx + neighbors[n][0];
              const ny = gy + neighbors[n][1];
              const list = grid.get(nx + "," + ny);

              if (!list) continue;

              for (let b = 0; b < list.length; b++) {
                const j = list[b];
                if (j <= i) continue;
                if (j === i) continue;

                const B = coins[j];
                if (!B || B.isRemoving) continue;

                const dx = B.x - A.x;
                const dy = B.y - A.y;
                const r = A.r + B.r;

                const d2 = dx * dx + dy * dy;
                if (d2 <= 0 || d2 >= r * r) continue;

                const dist = Math.sqrt(d2);
                const overlap = (r - dist) * 0.5;
                const nxn = dx / dist;
                const nyn = dy / dist;

                A.x -= nxn * overlap;
                A.y -= nyn * overlap;
                B.x += nxn * overlap;
                B.y += nyn * overlap;

                const rvx = B.vx - A.vx;
                const rvy = B.vy - A.vy;
                const sepVel = rvx * nxn + rvy * nyn;

                if (sepVel < 0) {
                  let impulse = -(1 + this.restitution) * sepVel * 0.5;
                  impulse += overlap * this.baumgarte;
                  const ix = impulse * nxn;
                  const iy = impulse * nyn;

                  A.vx -= ix;
                  A.vy -= iy;
                  B.vx += ix;
                  B.vy += iy;

                  A.vAngle = (A.vAngle || 0) * 0.85;
                  B.vAngle = (B.vAngle || 0) * 0.85;

                  A.sleeping = false;
                  B.sleeping = false;
                  A.sleep = 0;
                  B.sleep = 0;
                }
              }
            }
          }
        }
      }
    }

    /*
    Main physics tick
     */
    update() {
      const now = performance.now();

      if (now - this._lastPlayerRectUpdate > 120) {
        this._lastPlayerRectUpdate = now;
        const canvasEl = this.canvasEl;
        const playerEl = this.playerEl;

        if (!playerEl || !canvasEl) {
          this.player.cx = this.w * 0.5;
          this.player.cy = this.h * 0.78;
        } else {
          this.updatePlayerRect(playerEl.getBoundingClientRect(), {
            getBoundingClientRect: () => ({ left: 0, top: 0 }),
          });
        }
      }

      const box = this.box;

      for (let i = this.coins.length - 1; i >= 0; i--) {
        const c = this.coins[i];

        if (c.mode === "toTreasury") {
          c.t += 0.06;
          const tt = Math.min(1, c.t);

          const ease = 1 - Math.pow(1 - tt, 3);
          const arc = Math.sin(tt * Math.PI) * -60;

          c.x = c.fromX + (c.toX - c.fromX) * ease;
          c.y = c.fromY + (c.toY - c.fromY) * ease + arc;

          c.vAngle *= this.angularDamping;
          c.vAngle = Math.max(-this.maxSpin, Math.min(this.maxSpin, c.vAngle));
          c.angle += c.vAngle;

          if (tt >= 1) {
            c.mode = "physics";
            c.vx = (Math.random() - 0.5) * 2;
            c.vy = 2 + Math.random() * 2;
          }
          continue;
        }

        if (c.mode === "toPlayer") {
          c.t += 0.06;
          const tt = Math.min(1, c.t);

          const ease = 1 - Math.pow(1 - tt, 3);
          const arc = Math.sin(tt * Math.PI) * -80;

          c.x = c.fromX + (c.toX - c.fromX) * ease;
          c.y = c.fromY + (c.toY - c.fromY) * ease + arc;

          c.vAngle *= this.angularDamping;
          c.vAngle = Math.max(-this.maxSpin, Math.min(this.maxSpin, c.vAngle));
          c.angle += c.vAngle;

          if (tt >= 1) this.coins.splice(i, 1);
          continue;
        }

        if (c.isRemoving && c.y > this.h + 50) {
          this.coins.splice(i, 1);
          continue;
        }

        if (c.sleeping) continue;

        c.vy += this.gravity;

        c.vx *= this.airDrag;
        c.vy *= this.airDrag;

        c.vAngle = (c.vAngle || 0) * this.angularDamping;
        c.vAngle = Math.max(-this.maxSpin, Math.min(this.maxSpin, c.vAngle));

        c.x += c.vx;
        c.y += c.vy;
        c.angle += c.vAngle;

        if (!c.isRemoving) {
          const pad = 14;
          const top = box.y + pad;
          const bottom = box.bottom - pad;
          const left = box.x + pad;
          const right = box.x + box.w - pad;

          if (c.y - c.r < top) {
            c.y = top + c.r;
            c.vy *= -this.restitution;
          }

          if (c.y + c.r > bottom) {
            c.y = bottom - c.r;

            // bounce
            c.vy *= -this.restitution;

            if (Math.abs(c.vy) < 0.16) c.vy = 0;

            c.vx *= this.groundFriction;

            const resting = Math.abs(c.vy) === 0 && Math.abs(c.vx) < 0.12;
            if (resting) {
              c.vAngle = (c.vAngle || 0) * this.restAngularFriction;
              if (Math.abs(c.vAngle) < 0.004) c.vAngle = 0;
            }
          }

          if (c.x - c.r < left) {
            c.x = left + c.r;
            c.vx *= -this.restitution;
          }

          if (c.x + c.r > right) {
            c.x = right - c.r;
            c.vx *= -this.restitution;
          }
        }

        c.settled = Math.abs(c.vx) < 0.1 && Math.abs(c.vy) < 0.1;

        const stable =
          Math.abs(c.vx) < this.sleepVel &&
          Math.abs(c.vy) < this.sleepVel &&
          Math.abs(c.vAngle || 0) < this.sleepVel;

        if (stable) {
          c.sleep = (c.sleep || 0) + 1;
          if (c.sleep > this.sleepFrames) {
            c.sleeping = true;
            c.vx = 0;
            c.vy = 0;
            c.vAngle = 0;

            c.angle = +c.angle.toFixed(2);
          }
        } else {
          c.sleep = 0;
          c.sleeping = false;
        }
      }

      //spatial collisions
      this.buildSpatialGrid();
      this.resolveCoinCollisionsSpatial();
    }
  }

  // Bg particles
  class Particle {
    constructor(w, h) {
      this.w = w;
      this.h = h;
      this.reset();
    }

    reset() {
      this.x = Math.random() * this.w;
      this.y = this.h + Math.random() * 100;
      this.vx = (Math.random() - 0.5) * 0.5;
      this.vy = -(Math.random() * 1 + 0.5);
      this.life = Math.random() * 0.8 + 0.2;
      this.r = Math.random() * 1.5;

      const hue = Math.random() > 0.9 ? 340 : 200;
      this.color = `hsla(${hue}, 80%, 70%, ${Math.random() * 0.5})`;
    }

    update() {
      this.x += this.vx;
      this.y += this.vy;
      this.life -= 0.005;
      if (this.life <= 0 || this.y < -10) this.reset();
    }

    draw(ctx) {
      ctx.globalAlpha = this.life;
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Game constants
  const CONF = {
    TIMINGS: {
      ACTION_TIMEOUT: 60000,
      AUTO_PASS: 60000,
      WARN: 10000,
    },
    PATHS: {
      ROOMS: "rooms",
      LOBBIES: "public_lobbies",
    },
    ASSETS: {
      CARDS: {
        Duke: "/duke.webp",
        Assassin: "/assassin.webp",
        Captain: "/captain.webp",
        Inquisitor: "/inquisitor.webp",
        Contessa: "/contessa.webp",
        Ambassador: "/ambassador.webp",
      },
      ICONS,
    },
  };

  const CARD_DETAILS = {
    Duke: { role: "DUKE", desc: "Tax: Take 3 coins.\nBlocks Foreign Aid." },
    Assassin: { role: "ASSASSIN", desc: "Pay 3 coins to kill a character." },
    Captain: {
      role: "CAPTAIN",
      desc: "Steal 2 coins from a player.\nBlocks Stealing.",
    },
    Ambassador: {
      role: "AMBASSADOR",
      desc: "Swap 2 cards with the deck.\nBlocks Stealing.",
    },
    Inquisitor: {
      role: "INQUISITOR",
      desc: "Exchange 1 card OR Examine opponent.\nBlocks Stealing.",
    },
    Contessa: { role: "CONTESSA", desc: "Blocks Assassination." },
  };

  const MODES = {
    BASE: {
      name: "COUP: CLASSIC",
      maxPlayers: 6,
      roles: ["Duke", "Assassin", "Captain", "Ambassador", "Contessa"],
      hasTeams: false,
      hasInquisitor: false,
      deckSize: 3,
    },
    REFORMATION: {
      name: "COUP: REFORMATION",
      maxPlayers: 10,
      roles: ["Duke", "Assassin", "Captain", "Inquisitor", "Contessa"],
      hasTeams: true,
      hasInquisitor: true,
      deckSize: 5,
    },
  };

  // Moves
  const MOVES_BASE = [
    {
      id: "Income",
      n: "Income",
      d: "Take 1 Coin.",
      c: 0,
      g: 1,
      agg: false,
      icon: "Income",
    },
    {
      id: "Foreign Aid",
      n: "Foreign Aid",
      d: "Take 2 Coins.",
      c: 0,
      g: 2,
      agg: false,
      block: ["Duke"],
      icon: "ForeignAid",
    },
    {
      id: "Tax",
      n: "Tax",
      d: "Take 3 Coins.",
      c: 0,
      g: 3,
      agg: false,
      claim: "Duke",
      icon: "Tax",
    },
    {
      id: "Steal",
      n: "Steal",
      d: "Steal 2 Coins.",
      c: 0,
      g: 2,
      agg: true,
      target: true,
      claim: "Captain",
      block: ["Captain", "Ambassador"],
      icon: "Steal",
    },
    {
      id: "Assassinate",
      n: "Assassinate",
      d: "Pay 3 to Kill.",
      c: 3,
      agg: true,
      target: true,
      claim: "Assassin",
      block: ["Contessa"],
      icon: "Assassinate",
    },
    {
      id: "Exchange",
      n: "Exchange",
      d: "Draw 2, Keep 2.",
      c: 0,
      agg: false,
      claim: "Ambassador",
      icon: "Exchange",
    },
    {
      id: "Coup",
      n: "Coup",
      d: "Unblockable Kill.",
      c: 7,
      agg: true,
      target: true,
      icon: "Coup",
    },
  ];

  const MOVES_REF = [
    {
      id: "Income",
      n: "Income",
      d: "Take 1 Coin.",
      c: 0,
      g: 1,
      agg: false,
      icon: "Income",
    },
    {
      id: "Foreign Aid",
      n: "Foreign Aid",
      d: "Take 2 Coins.",
      c: 0,
      g: 2,
      agg: false,
      block: ["Duke"],
      icon: "ForeignAid",
    },
    {
      id: "Tax",
      n: "Tax",
      d: "Take 3 Coins.",
      c: 0,
      g: 3,
      agg: false,
      claim: "Duke",
      icon: "Tax",
    },
    {
      id: "Steal",
      n: "Steal",
      d: "Steal 2 Coins.",
      c: 0,
      g: 2,
      agg: true,
      target: true,
      claim: "Captain",
      block: ["Captain", "Inquisitor"],
      icon: "Steal",
    },
    {
      id: "Assassinate",
      n: "Assassinate",
      d: "Pay 3 to Kill.",
      c: 3,
      agg: true,
      target: true,
      claim: "Assassin",
      block: ["Contessa"],
      icon: "Assassinate",
    },
    {
      id: "Embezzle",
      n: "Embezzle",
      d: "Take all Treasury.",
      c: 0,
      agg: false,
      claim: "Duke",
      icon: "Embezzle",
    },
    {
      id: "Inquisitor",
      n: "Inquisitor",
      d: "Exchange or Examine.",
      c: 0,
      agg: true,
      target: true,
      claim: "Inquisitor",
      icon: "Examine",
    },
    {
      id: "Convert",
      n: "Convert",
      d: "Change Allegiance.",
      c: 1,
      agg: false,
      icon: "ConvertSelf",
    },
    {
      id: "Coup",
      n: "Coup",
      d: "Unblockable Kill.",
      c: 7,
      agg: true,
      target: true,
      icon: "Coup",
    },
  ];

  const SFX_PROFILE = {
    master: 0.92,

    perKey: {
      click: 0.65,
      toast: 0.75,
      deny: 0.8,
      ready: 0.85,
      turn: 0.85,

      coin_gain: 0.65,
      coin_spend: 0.65,

      challenge: 0.9,
      assassinate: 0.9,
      coup: 1.0,
      kick: 0.95,
    },

    limiterMax: 0.85,

    jitter: 0.04, // 4%
  };

  const SFX_MIN_GAP_MS = {
    click: 80,
    toast: 260,
    deny: 180,
    ready: 220,
    turn: 500,
    coin_gain: 140,
    coin_spend: 140,
    challenge: 420,
    block: 360,
    assassinate: 700,
    coup: 850,
    kick: 700,
  };

  // State
  let user = null;
  let view = "menu";
  let isLoading = true;
  let loadingText = "INITIALIZING SECURE CONNECTION...";
  let playerCoinRef;
  let inputName = "";
  let inputCode = "";
  let inputChat = "";
  let selectedMode = "BASE";
  let roomId = "";
  let roomData = null;
  let isHost = false;
  let me = null;
  let turnPlayerId = null;
  let isMyTurn = false;
  let publicLobbies = [];
  let lobbyListenerOff = null;
  let lobbyChatListenerOff = null;
  let isTargeting = false;
  let selectedMove = null;
  let inspectorCard = null;
  let decryptedText = { role: "", desc: "" };
  let showNotes = false;
  let notes = localStorage.getItem("coup_notes") || "";
  let warningMsg = null;
  let warningTimer = null;
  let assertiveRegion;
  let politeRegion;
  let assertiveClearTimer = 0;
  let politeClearTimer = 0;
  let winnerName = "";
  let lastActionText = "AWAITING ORDERS...";
  let exchangeSelection = [];
  let inquisitorAction = null;
  let coinSys, animFrame;
  let particles = [];
  let canvasRef;
  let roomListenerOff = null;
  let chatListenerOff = null;
  let logListenerOff = null;
  let rainAudio;
  let fireAudio;
  let ambienceEnabled = true;
  let ambienceVolume = 0.35;
  let treasuryBoxRef;
  let resizeHandler = null;
  let rectUpdateRaf = 0;
  let lastRectUpdate = 0;
  let decryptInterval = null;
  let chatMessages = [];
  let logEntries = [];
  let chatEl;
  let userScrolled = false;
  let unreadCount = 0;
  let lastChatLength = 0;
  let lastLogLength = 0;
  let chatInitialized = false;
  let logInitialized = false;
  let particlesRAF = 0;
  let deckHover = false;
  let deckScatter = [];
  let currentPath = "/";
  let sfxEnabled = true;
  let sfxVolume = 0.55;
  let kickTargetId = null;
  let kickTargetName = "";
  let showKickConfirm = false;
  let allReady = false;
  let lastActivityAt = Date.now();
  let afkTimer = null;
  let authUnsubscribe = null;
  let notesPersistTimer = 0;
  let vaultCoins = [];
  let realTreasury = 0;
  let visualTreasury = 0;
  let ambienceEngine = new AmbienceEngine();
  let opponentAliveIds;
  let loyalistAliveCount;
  let reformistAliveCount;
  let opponentAliveCount;
  let lastCoinSync = 0;
  let lastResolvedActionSfxId = null;
  let autoCommitPendingActionId = null;
  let connectingToRoom = false;
  let connectedRoomCode = null;
  let reconnectTimer = 0;
  let reconnectAttempts = 0;
  let ambienceFadeTimer = 0;
  let createGameLoading = false;
  let joinGameLoading = false;
  let startGameLoading = false;
  let voteLoading = false;
  let sendChatLoading = false;
  let exitGameLoading = false;

  function getRouterPath() {
    if (typeof window === "undefined") return "/";
    const hashPath = window.location.hash.replace(/^#/, "");
    const historyPath = window.location.pathname || "/";
    if (hashPath && hashPath !== "/") return hashPath;
    return historyPath || "/";
  }

  function clearReconnectTimer() {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = 0;
  }

  function resetReconnectState() {
    reconnectAttempts = 0;
    clearReconnectTimer();
  }

  function cleanupLobbyBrowserListeners() {
    if (lobbyListenerOff) {
      lobbyListenerOff();
      lobbyListenerOff = null;
    }
    if (lobbyChatListenerOff) {
      lobbyChatListenerOff();
      lobbyChatListenerOff = null;
    }
  }

  function scheduleReconnect() {
    if (typeof window === "undefined") return;
    if (reconnectTimer || reconnectAttempts >= 3) return;

    const delay = Math.min(500 * 2 ** reconnectAttempts, 2000);
    reconnectAttempts += 1;

    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = 0;

      if (connectedRoomCode || roomId) {
        const code = connectedRoomCode || roomId;
        connectedRoomCode = null;
        void connectToRoom(code);
        return;
      }

      if (currentPath === "/browser" || view === "browser") {
        fetchLobbies();
      }
    }, delay);
  }

  function handleListenerError(error) {
    const code = normalizeErrorCode(error);
    console.error("Listener error:", code);

    connectedRoomCode = null;
    if (roomListenerOff) {
      roomListenerOff();
      roomListenerOff = null;
    }

    if (code === "PERMISSION_DENIED") {
      leaveRoomLocalState();
      showToast("You were removed from this room.", "error");
      return;
    }

    showToast("Connection lost. Reconnecting...", "warning");
    scheduleReconnect();
  }

  onMount(() => {
    sfxEnabled = localStorage.getItem("coup_sfx_enabled") !== "0";
    ambienceEnabled = localStorage.getItem("coup_amb_enabled") !== "0";

    const sv = parseFloat(localStorage.getItem("coup_sfx_vol") || "0.55");
    const av = parseFloat(localStorage.getItem("coup_amb_vol") || "0.35");

    sfxVolume = Number.isFinite(sv) ? sv : 0.55;
    ambienceVolume = Number.isFinite(av) ? av : 0.35;

    const syncCurrentPath = () => {
      currentPath = getRouterPath();
      if (!isLoading) {
        void applyRoute(currentPath);
      }
    };

    syncCurrentPath();
    window.addEventListener("hashchange", syncCurrentPath);
    window.addEventListener("popstate", syncCurrentPath);

    return () => {
      window.removeEventListener("hashchange", syncCurrentPath);
      window.removeEventListener("popstate", syncCurrentPath);
    };
  });

  $: allReady =
    roomData?.status === "LOBBY" &&
    roomData?.playerOrder?.length > 0 &&
    roomData.playerOrder.every((uid) => roomData.ready?.[uid]);

  $: if (roomData?.deck?.length != null) {
    const n = Math.min(6, roomData.deck.length);
    if (deckScatter.length !== n) {
      deckScatter = Array.from({ length: n }, () => ({
        r: (Math.random() * 18 - 9).toFixed(2),
        x: (Math.random() * 10 - 5).toFixed(2),
        y: (Math.random() * 6 - 3).toFixed(2),
      }));
    }
  }

  function hydrateFeed(obj) {
    return Object.entries(obj ?? {})
      .map(([id, value]) => ({ id, ...value }))
      .sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));
  }

  function stopFeedListeners() {
    if (chatListenerOff) chatListenerOff();
    if (logListenerOff) logListenerOff();
    chatListenerOff = null;
    logListenerOff = null;
  }

  function startFeedListeners(code) {
    stopFeedListeners();
    chatInitialized = false;
    logInitialized = false;
    lastChatLength = 0;
    lastLogLength = 0;
    unreadCount = 0;
    userScrolled = false;

    chatListenerOff = onValue(
      ref(db, `room_chats/${code}`),
      (snap) => {
        resetReconnectState();
        applyChatMessages(hydrateFeed(snap.val()));
      },
      handleListenerError,
    );

    logListenerOff = onValue(
      ref(db, `room_logs/${code}`),
      (snap) => {
        resetReconnectState();
        applyLogEntries(hydrateFeed(snap.val()).reverse());
      },
      handleListenerError,
    );
  }

  /**
   * @param {string} type
   * @param {Record<string, unknown>} [payload={}]
   * @param {string} [code=roomId]
   * @param {InvokeServerOptions} [options=null]
   */
  async function submitRoomIntent(type, payload = {}, code = roomId, options = null) {
    if (!code || !user?.uid) return null;
    return invokeServer(
      submitIntentFn,
      {
        roomCode: code,
        intentType: type,
        payload,
      },
      "Unable to submit your action.",
      options,
    );
  }

  $: if (typeof window !== "undefined" && notes !== null) {
    clearTimeout(notesPersistTimer);
    notesPersistTimer = setTimeout(() => {
      localStorage.setItem("coup_notes", notes);
    }, 350);
  }

  $: if (coinSys && playerCoinRef) {
    coinSys.setDomRefs({ canvasEl: null, playerEl: playerCoinRef });
  }

  $: if (view === "game" && coinSys && treasuryBoxRef) {
    const rect = treasuryBoxRef.getBoundingClientRect();
    coinSys.updateBoxRect({ width: rect.width, height: rect.height });
  }

  function getOpponentMetrics(data, currentUserId) {
    if (!data || !data.playerOrder || !data.players || !currentUserId) {
      return {
        opponentAliveIds: [],
        loyalistAliveCount: 0,
        reformistAliveCount: 0,
        opponentAliveCount: 0,
      };
    }

    const nextOpponentIds = [];
    let nextLoyalist = 0;
    let nextReformist = 0;

    for (let i = 0; i < data.playerOrder.length; i++) {
      const playerId = data.playerOrder[i];
      const playerObj = data.players[playerId];
      if (!playerObj) continue;

      if (playerObj.alive && data.mode && MODES[data.mode]?.hasTeams) {
        if (playerObj.faction === "loyalist") nextLoyalist++;
        if (playerObj.faction === "reformist") nextReformist++;
      }

      if (playerId === currentUserId || !playerObj.alive) continue;
      nextOpponentIds.push(playerId);
    }

    return {
      opponentAliveIds: nextOpponentIds,
      loyalistAliveCount: nextLoyalist,
      reformistAliveCount: nextReformist,
      opponentAliveCount: nextOpponentIds.length,
    };
  }

  $: ({
    opponentAliveIds,
    loyalistAliveCount,
    reformistAliveCount,
    opponentAliveCount,
  } = getOpponentMetrics(roomData, user?.uid));

  const handleKey = (e, cb) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      cb();
    }
  };

  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  function showToast(text, typeOrMs = "info", maybeMs = 3000) {
    const ms = typeof typeOrMs === "number" ? typeOrMs : maybeMs;
    warningMsg = text;
    playSound("toast");
    if (warningTimer) clearTimeout(warningTimer);
    warningTimer = setTimeout(() => (warningMsg = null), ms);
  }

  const showWarning = (t) => showToast(t, "warning");

  function announce(message, priority = "polite") {
    const isAssertive = priority === "assertive";
    const region = isAssertive ? assertiveRegion : politeRegion;
    if (!region || !message) return;

    const timerRef = isAssertive ? assertiveClearTimer : politeClearTimer;
    if (timerRef) clearTimeout(timerRef);

    region.textContent = "";
    requestAnimationFrame(() => {
      region.textContent = message;
    });

    const clearTimer = window.setTimeout(() => {
      if (region.textContent === message) region.textContent = "";
    }, 1000);

    if (isAssertive) assertiveClearTimer = clearTimer;
    else politeClearTimer = clearTimer;
  }

  function onChatScroll() {
    if (!chatEl) return;
    userScrolled = chatEl.scrollHeight - chatEl.scrollTop - chatEl.clientHeight > 40;
    if (!userScrolled) unreadCount = 0;
  }

  function applyChatMessages(nextMessages) {
    const newCount = chatInitialized ? Math.max(0, nextMessages.length - lastChatLength) : 0;
    chatMessages = nextMessages;

    if (chatInitialized && newCount > 0) {
      const latestChat = nextMessages[nextMessages.length - 1];
      if (latestChat?.sender && latestChat?.text) {
        announce(`New chat message from ${latestChat.sender}: ${latestChat.text}`, "polite");
      }
      if (userScrolled) unreadCount += newCount;
    }

    if (!chatInitialized && nextMessages.length > 0) {
      chatInitialized = true;
      unreadCount = 0;
    }

    lastChatLength = nextMessages.length;
    void scrollToBottom();
  }

  function applyLogEntries(nextEntries) {
    const newCount = logInitialized ? Math.max(0, nextEntries.length - lastLogLength) : 0;
    logEntries = nextEntries;

    if (logInitialized && newCount > 0) {
      const latestLog = nextEntries[0];
      if (latestLog?.text) announce(latestLog.text, "polite");
    }

    if (!logInitialized && nextEntries.length > 0) {
      logInitialized = true;
    }

    lastLogLength = nextEntries.length;
  }

  async function scrollToBottom(force = false) {
    await tick();
    if (!chatEl || (userScrolled && !force)) return;
    chatEl.scrollTo({ top: chatEl.scrollHeight, behavior: "smooth" });
    userScrolled = false;
    unreadCount = 0;
  }

  function scheduleTreasuryRectUpdate() {
    if (!treasuryBoxRef || !coinSys) return;

    const now = performance.now();
    if (now - lastRectUpdate < 120) return;
    lastRectUpdate = now;

    if (rectUpdateRaf) cancelAnimationFrame(rectUpdateRaf);
    rectUpdateRaf = requestAnimationFrame(() => {
      if (!treasuryBoxRef || !coinSys) return;
      const rect = treasuryBoxRef.getBoundingClientRect();
      coinSys.updateBoxRect({ width: rect.width, height: rect.height });
    });
  }

  //Audio
  function toggleSfx() {
    const next = !sfxEnabled;
    if (next) {
      sfxEnabled = true;
      playSound("click", { force: true, bypassCooldown: true });
    } else {
      playSound("click", { force: true, bypassCooldown: true });
      sfxEnabled = false;
    }
    localStorage.setItem("coup_sfx_enabled", sfxEnabled ? "1" : "0");
  }

  function setSfxVolume(v) {
    sfxVolume = clamp01(v);
    localStorage.setItem("coup_sfx_vol", String(sfxVolume));
  }

  const _sfxPool = new SvelteMap();
  const _sfxLastAt = new SvelteMap();

  function playSound(key, options = {}) {
    const { force = false, bypassCooldown = false } = options;
    if (!force && !sfxEnabled) return;

    const src = SOUNDS[key];
    if (!src) return;

    try {
      const now = performance.now();
      const minGap = SFX_MIN_GAP_MS[key] ?? 120;
      const lastAt = _sfxLastAt.get(key) ?? -Infinity;
      if (!bypassCooldown && now - lastAt < minGap) return;
      _sfxLastAt.set(key, now);

      let arr = _sfxPool.get(src);
      if (!arr) _sfxPool.set(src, (arr = []));

      let a = arr.find((x) => x.paused || x.ended);
      if (!a) {
        a = new Audio(src);
        a.preload = "auto";
        arr.push(a);
        if (arr.length > 6) arr.shift();
      }

      //Normalized gain
      const perKey = SFX_PROFILE.perKey?.[key] ?? 0.85;
      const jitter = 1 + (Math.random() * 2 - 1) * (SFX_PROFILE.jitter ?? 0);
      const target = sfxVolume * (SFX_PROFILE.master ?? 1) * perKey * jitter;

      // limiter
      a.volume = Math.max(0, Math.min(SFX_PROFILE.limiterMax ?? 1, target));
      a.currentTime = 0;

      a.play().catch(() => {});
    } catch {
      return;
    }
  }

  function playResolvedActionSound(action) {
    if (!action?.id) return;
    if (lastResolvedActionSfxId === action.id) return;
    lastResolvedActionSfxId = action.id;

    if (action.type === "Income" || action.type === "Foreign Aid" || action.type === "Tax")
      return playSound("coin_gain");
    if (action.type === "Embezzle") return playSound("coin_gain");
    if (action.type === "Steal" || action.type === "Convert")
      return playSound("coin_spend");
    if (action.type === "Assassinate") return playSound("assassinate");
    if (action.type === "Coup") return playSound("coup");
  }

  function syncPendingActionAudio(prevAction, nextAction) {
    if (prevAction?.id && !nextAction) {
      playResolvedActionSound(prevAction);
      return;
    }

    if (!nextAction?.id) return;
    if (!prevAction?.id || prevAction.id !== nextAction.id) return;
    if (prevAction.status === nextAction.status) return;

    if (nextAction.status === "BLOCKED") {
      playSound("block");
      return;
    }
    if (nextAction.status === "CHALLENGED") {
      playSound("challenge");
    }
  }

  // Routing
  function applyRoute(path) {
    if (path !== "/browser") cleanupLobbyBrowserListeners();

    if (path === "/") return (view = "menu");

    if (path === "/browser") {
      view = "browser";
      fetchLobbies();
      return;
    }

    if (path === "/rules") {
      view = "rules";
      openLazyPage("rules");
      return;
    }
    if (path === "/about") {
      view = "about";
      openLazyPage("about");
      return;
    }
    if (path === "/changelog") {
      view = "changelog";
      openLazyPage("changelog");
      return;
    }

    if (path === "/join") return (view = "menu");
    if (path === "/create") return (view = "menu");

    const m = path.match(/^\/room\/([A-Za-z0-9]+)$/);
    if (m) return connectToRoom(m[1].toUpperCase());

    view = "menu";
  }

  async function copyRoomCode() {
    if (!roomId) return;

    playSound?.("click");

    if (!navigator?.clipboard?.writeText) {
      showWarning?.("Clipboard API unavailable. Copy manually.");
      return;
    }

    try {
      await navigator.clipboard.writeText(roomId);
      showWarning?.(`COPIED: ${roomId}`);
    } catch {
      showWarning?.("Copy failed. Please copy the room code manually.");
    }
  }

  function runDecryptionEffect(cardType) {
    if (decryptInterval) clearInterval(decryptInterval);

    const target = CARD_DETAILS[cardType] || {
      role: cardType,
      desc: "Unknown",
    };
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%&";
    let iter = 0;

    const roleName = cardType.toUpperCase();

    decryptInterval = setInterval(() => {
      decryptedText.role = roleName
        .split("")
        .map((_, i) =>
          i < iter ? roleName[i] : chars[(Math.random() * chars.length) | 0]
        )
        .join("");

      decryptedText.desc = target.desc;

      if (iter >= roleName.length) clearInterval(decryptInterval);
      iter += 0.5;
    }, 30);
  }

  function fetchLobbies() {
    cleanupLobbyBrowserListeners();
    chatInitialized = false;
    lastChatLength = 0;
    unreadCount = 0;
    userScrolled = false;

    lobbyListenerOff = onValue(
      ref(db, CONF.PATHS.LOBBIES),
      (snap) => {
        resetReconnectState();
        const d = snap.val();
        publicLobbies = d
          ? Object.entries(d)
              .map(([id, v]) => ({ id, ...v }))
              .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
              .filter((x) => x.status === "LOBBY")
          : [];
      },
      handleListenerError,
    );

    lobbyChatListenerOff = onValue(
      ref(db, "lobby_chat"),
      (snap) => {
        resetReconnectState();
        applyChatMessages(hydrateFeed(snap.val()));
      },
      handleListenerError,
    );
  }

  function toggleReady() {
    if (!roomId || !user) return;
    playSound("ready");

    const current = !!roomData?.ready?.[user.uid];
    submitRoomIntent("READY", { ready: !current });
  }

  async function createGame() {
    if (createGameLoading) return;

    try {
      createGameLoading = true;
      const name = sanitizePlayerName(inputName);
      if (!name) return showWarning(WARN.NEED_NAME);
      if (!user?.uid) return;

      playSound("click");
      const result = await invokeServer(
        createGameFn,
        {
          playerName: name,
          mode: selectedMode,
        },
        "Unable to create room.",
        { quiet: true, rethrow: true },
      );
      const data = /** @type {{ roomCode?: string } | null} */ (result);
      const code = sanitizeRoomCode(data?.roomCode || "");
      if (!code) throw new Error("unavailable");

      inputName = name;
      await routerPush(`/room/${code}`);
    } catch (e) {
      showToast(friendlyError(e), "error");
    } finally {
      createGameLoading = false;
    }
  }

  async function joinGame(codeOverride) {
    if (joinGameLoading) return;

    try {
      joinGameLoading = true;
      const name = sanitizePlayerName(inputName);
      if (!name) return showWarning(WARN.NEED_NAME);
      if (!user?.uid) return;

      const code = sanitizeRoomCode(codeOverride || inputCode);
      if (!code) return showWarning(WARN.INVALID_COORDINATES);
      playSound("click");
      const result = await invokeServer(
        joinGameFn,
        {
          roomCode: code,
          playerName: name,
        },
        "Unable to join room.",
        { quiet: true, rethrow: true },
      );
      const data = /** @type {{ roomCode?: string } | null} */ (result);
      if (!sanitizeRoomCode(data?.roomCode || code)) throw new Error("unavailable");

      inputName = name;
      await routerPush(`/room/${code}`);
    } catch (e) {
      showToast(friendlyError(e), "error");
    } finally {
      joinGameLoading = false;
    }
  }

  async function connectToRoom(code) {
    code = sanitizeRoomCode(code);
    if (!code || !user?.uid) return;
    if (connectingToRoom || connectedRoomCode === code) return;

    connectingToRoom = true;

    try {
      isLoading = true;
      loadingText = "LINKING TO ROOM...";
      connectedRoomCode = null;

      if (roomListenerOff) roomListenerOff();
      roomListenerOff = null;
      stopFeedListeners();

      const precheck = await get(ref(db, `rooms/${code}`));
      if (!precheck.exists()) {
        leaveRoomLocalState();
        showWarning(WARN.INVALID_COORDINATES);
        return;
      }

      const snapshotRoom = precheck.val();
      const member = snapshotRoom?.players?.[user.uid];
      if (!member) {
        leaveRoomLocalState();
        showWarning("ACCESS DENIED FOR THIS ROOM.");
        return;
      }

      roomId = code;
      connectedRoomCode = code;
      localStorage.setItem("coup_session", code);
      startFeedListeners(code);

      let didFirstSnapshot = false;

      roomListenerOff = onValue(
        ref(db, `rooms/${code}`),
        (snap) => {
          resetReconnectState();
          const d = snap.val();
          const prevPendingAction = roomData?.pendingAction || null;
          const prevMeAlive = roomData?.players?.[user.uid]?.alive;

          if (!d) {
            leaveRoomLocalState();
            showWarning(WARN.CONNECTION_LOST);
            return;
          }

          if (!didFirstSnapshot) {
            didFirstSnapshot = true;
            isLoading = false;
          }

          roomData = d;
          syncPendingActionAudio(prevPendingAction, d.pendingAction || null);
          isHost = d.host === user.uid;
          me = d.players?.[user.uid] || null;
          if (!me) {
            leaveRoomLocalState();
            showWarning("YOU ARE NO LONGER IN THIS ROOM.");
            return;
          }

          realTreasury = d.treasury ?? 0;
          if (visualTreasury === null || visualTreasury === undefined)
            visualTreasury = realTreasury;

          if (!d.pendingAction || d.pendingAction.id !== autoCommitPendingActionId) {
            autoCommitPendingActionId = null;
          }

          if (d.pendingAction && d.pendingAction.status === "VOTING") {
            const act = d.pendingAction;

            const opponents = d.playerOrder.filter(
              (pid) => pid !== act.source && d.players?.[pid]?.alive
            );
            const votes = act.votes || {};
            const voterIds = Object.keys(votes);

            const allVoted = opponents.every((pid) => voterIds.includes(pid));
            const allAllowed = Object.values(votes).every((v) => v === "ALLOW");

            if (
              user.uid === act.source &&
              allVoted &&
              allAllowed &&
              autoCommitPendingActionId !== act.id
            ) {
              autoCommitPendingActionId = act.id;
              invokeServer(
                commitActionFn,
                { roomCode: code, actionId: act.id },
                "Unable to resolve action.",
                true,
              ).finally(() => {
                if (autoCommitPendingActionId === act.id) {
                  autoCommitPendingActionId = null;
                }
              });
            }
          }

          if (
            d.pendingAction?.status === "CHALLENGED" &&
            (prevPendingAction?.id !== d.pendingAction.id ||
              prevPendingAction?.status !== "CHALLENGED")
          ) {
            announce("Challenge issued.", "assertive");
          }

          if (d.status === "GAME_OVER") {
            view = "game_over";
            winnerName = d.winner;
            return;
          }

          view = d.status === "LOBBY" ? "lobby" : "game";

          if (view === "game" && me) {
            scheduleTreasuryRectUpdate();

            const tId = d.playerOrder?.length
              ? d.playerOrder[d.turnIndex % d.playerOrder.length]
              : null;

            if (tId !== turnPlayerId && tId === user.uid) {
              playSound("turn");
              announce("Your turn.", "assertive");
            }

            turnPlayerId = tId;
            isMyTurn = turnPlayerId === user.uid && !d.pendingAction && me.alive;

            if (d.pendingAction) {
              const actorName = d.players?.[d.pendingAction.source]?.name || "Player";
              lastActionText = `${actorName}: ${d.pendingAction.name}`;

              if (
                d.pendingAction.status === "EXCHANGING" &&
                d.pendingAction.source === user.uid &&
                exchangeSelection.length === 0
              ) {
                exchangeSelection = me.hand
                  .map((c, i) => (c.alive && !c.isNew ? i : -1))
                  .filter((i) => i !== -1);
              }
            }
          }

          if (prevMeAlive && d.players?.[user.uid]?.alive === false) {
            announce("You were eliminated.", "assertive");
          }
        },
        handleListenerError,
      );
    } finally {
      connectingToRoom = false;
    }
  }

  function leaveRoomLocalState() {
    cleanupLobbyBrowserListeners();
    clearReconnectTimer();
    reconnectAttempts = 0;
    connectedRoomCode = null;
    connectingToRoom = false;
    visualTreasury = null;
    realTreasury = 0;
    vaultCoins = [];
    if (roomListenerOff) roomListenerOff();
    roomListenerOff = null;
    stopFeedListeners();

    roomId = "";
    roomData = null;
    me = null;
    chatMessages = [];
    logEntries = [];
    chatEl = null;
    userScrolled = false;
    unreadCount = 0;
    chatInitialized = false;
    logInitialized = false;
    lastChatLength = 0;
    lastLogLength = 0;
    view = "menu";
    isTargeting = false;
    selectedMove = null;
    turnPlayerId = null;
    isMyTurn = false;
    winnerName = "";
    showKickConfirm = false;
    kickTargetId = null;
    kickTargetName = "";

    localStorage.removeItem("coup_session");
    routerPush("/");
  }

  async function startGame() {
    if (startGameLoading) return;

    try {
      startGameLoading = true;
      const code = sanitizeRoomCode(connectedRoomCode || roomId);
      if (!code) {
        leaveRoomLocalState();
        return showWarning("ROOM SESSION EXPIRED. REJOIN THE ROOM.");
      }
      if (roomData.playerOrder.length < 2) return showWarning(WARN.NEED_2P);
      if (!allReady) return showWarning("ALL PLAYERS MUST BE READY.");

      const precheck = await get(ref(db, `rooms/${code}`));
      if (!precheck.exists()) {
        leaveRoomLocalState();
        return showWarning("ROOM NOT FOUND. CREATE OR REJOIN THE ROOM.");
      }

      playSound("click");
      await invokeServer(
        startGameFn,
        { roomCode: code },
        "Unable to start the game.",
        { quiet: true, rethrow: true },
      );
    } catch (e) {
      if (normalizeErrorCode(e) === "NOT_FOUND") {
        leaveRoomLocalState();
        showToast("Room not found. Create or rejoin the room.", "error");
        return;
      }
      showToast(friendlyError(e), "error");
    } finally {
      startGameLoading = false;
    }
  }

  function requestKick(uid, name) {
    if (!isHost) return;
    if (uid === user.uid) return;
    playSound("click");

    kickTargetId = uid;
    kickTargetName = name;
    showKickConfirm = true;
  }

  async function confirmKick() {
    if (!isHost) return;
    if (!kickTargetId) return;

    playSound("kick");

    const uid = kickTargetId;

    showKickConfirm = false;
    kickTargetId = null;
    const targetName = kickTargetName;

    const result = await invokeServer(
      kickPlayerFn,
      {
        roomCode: roomId,
        targetUid: uid,
      },
      "Unable to remove player.",
    );
    if (result) showWarning?.(`REMOVED: ${targetName}`);
  }

  function cancelKick() {
    playSound("click");
    showKickConfirm = false;
    kickTargetId = null;
    kickTargetName = "";
  }

  async function exitGame() {
    if (!roomId || !user || exitGameLoading) return;

    try {
      exitGameLoading = true;
      playSound("click");

      const result = await invokeServer(
        leaveGameFn,
        { roomCode: roomId },
        "Unable to leave the room.",
        { quiet: true, rethrow: true },
      );
      if (!result) return;

      leaveRoomLocalState();
    } catch (e) {
      showToast(friendlyError(e), "error");
    } finally {
      exitGameLoading = false;
    }
  }

  function prepAction(m) {
    if (!isMyTurn) {
      playSound("deny");
      return showWarning(WARN.WAIT_TURN);
    }

    if (me.coins < m.c) {
      playSound("deny");
      return showWarning(WARN.INSUFFICIENT_FUNDS);
    }

    if (m.c === 0 && me.coins >= 10 && m.id !== "Coup")
      return showWarning(WARN.MUST_COUP);

    playSound("click");

    if (m.target) {
      isTargeting = true;
      selectedMove = m;
      return;
    }

    commitAction(m, null);
  }

  function handleTarget(uid) {
    if (!isTargeting) return;
    if (uid === user.uid) return showWarning(WARN.CANNOT_TARGET_SELF);
    if (!roomData.players[uid].alive)
      return showWarning(WARN.TARGET_ELIMINATED);

    if (
      MODES[roomData.mode].hasTeams &&
      selectedMove.id !== "Convert" &&
      selectedMove.id !== "Inquisitor"
    ) {
      if (roomData.players[uid].faction === me.faction) {
        const mates = roomData.playerOrder.filter(
          (pid) =>
            roomData.players[pid].alive &&
            roomData.players[pid].faction === me.faction
        );
        const all = roomData.playerOrder.filter(
          (pid) => roomData.players[pid].alive
        ).length;
        if (mates.length !== all) return showWarning(WARN.CANNOT_ATTACK_ALLY);
      }
    }

    if (selectedMove.id === "Inquisitor") {
      playSound("click");
      inquisitorAction = { target: uid, move: selectedMove };
      isTargeting = false;
      return;
    }

    playSound("click");
    commitAction(selectedMove, uid);
    isTargeting = false;
  }

  async function commitInquisitor(type) {
    if (!inquisitorAction?.target || !user?.uid || !roomId) return;
    playSound("click");
    const t = inquisitorAction.target;
    const submitted = await submitRoomIntent("ACTION_INTENT", {
      kind: "DECLARE_ACTION",
      actionId: createActionId(),
      actionType: "Inquisitor",
      target: t,
      subType: type,
    });
    if (submitted) inquisitorAction = null;
  }

  async function commitAction(m, tId) {
    if (!roomId || !roomData || !me || !user?.uid) return;
    await submitRoomIntent("ACTION_INTENT", {
      kind: "DECLARE_ACTION",
      actionId: createActionId(),
      actionType: m.id,
      target: tId,
    });
  }

  //Voting / counteractions
  async function vote(type) {
    const pending = roomData?.pendingAction;
    if (!pending?.id || !roomId || !user?.uid || !me?.alive || voteLoading) return;

    try {
      voteLoading = true;
      const submitted = await submitRoomIntent(
        "ACTION_INTENT",
        {
          kind: "VOTE",
          vote: type,
        },
        roomId,
        { quiet: true, rethrow: true },
      );
      if (!submitted) return;

      if (type === "BLOCK") {
        playSound("block");
        return;
      }

      if (type === "CHALLENGE_MOVE" || type === "CHALLENGE_BLOCK") {
        playSound("challenge");
        return;
      }

      playSound("click");
    } catch (e) {
      showToast(friendlyError(e), "error");
    } finally {
      voteLoading = false;
    }
  }

  // Cards/resolution
  async function handleCard(cIdx) {
    const act = roomData.pendingAction;

    if (!act) return openInspector(me.hand[cIdx].type);

    if (act.status === "CHALLENGED" && act.challengeTarget === user.uid) {
      await submitRoomIntent("ACTION_INTENT", {
        kind: "PROVE_CLAIM",
        cardIndex: cIdx,
      });
      return;
    }

    if (act.status === "RESOLVING_DEATH" && act.target === user.uid) {
      await invokeServer(
        resolveDeathFn,
        { roomCode: roomId, cardIndex: cIdx },
        "Unable to resolve card loss.",
      );
      return;
    }

    if (act.status === "EXCHANGING" && act.source === user.uid) {
      if (exchangeSelection.includes(cIdx)) {
        exchangeSelection = exchangeSelection.filter((i) => i !== cIdx);
        return;
      }

      const max = me.hand.filter((c) => c.alive && !c.isNew).length;
      if (exchangeSelection.length < max)
        exchangeSelection = [...exchangeSelection, cIdx];
      else showWarning(WARN.SELECT_CARDS(max));

      return;
    }

    if (act.status === "INQ_SHOWING" && act.target === user.uid) {
      await submitRoomIntent("ACTION_INTENT", {
        kind: "INQUISITOR_REVEAL",
        cardIndex: cIdx,
      });
    }
  }

  async function finalizeExchange() {
    const max = me.hand.filter((c) => c.alive && !c.isNew).length;
    if (exchangeSelection.length !== max)
      return showWarning(WARN.MUST_KEEP(max));

    const result = await invokeServer(
      finalizeExchangeFn,
      {
        roomCode: roomId,
        keptIndices: exchangeSelection,
      },
      "Unable to finalize exchange.",
    );
    if (result) exchangeSelection = [];
  }

  async function inqForceSwap(doSwap) {
    if (doSwap) {
      await invokeServer(
        inqForceSwapFn,
        {
          roomCode: roomId,
          targetCardIndex: roomData?.pendingAction?.cardIndex,
          deckCardIndex: 0,
        },
        "Unable to force exchange.",
      );
      return;
    }

    await submitRoomIntent("ACTION_INTENT", {
      kind: "INQ_RETURN",
    });
  }

  async function sendChat() {
    if (sendChatLoading) return;

    try {
      sendChatLoading = true;
      const text = sanitizeChatMessage(inputChat);
      if (!text || !user?.uid) return;

      const inRoom = !!(roomId && me && roomData?.players?.[user.uid]);
      const payload = inRoom
        ? { text }
        : {
            text,
            fallbackName:
              sanitizePlayerName(inputName) || `Agent-${user.uid.slice(0, 6)}`,
          };

      const submitted = await submitRoomIntent(
        "CHAT",
        payload,
        inRoom ? roomId : "__LOBBY__",
        { quiet: true, rethrow: true },
      );
      if (!submitted) return;

      inputChat = "";
      playSound("click");
    } catch (e) {
      showToast(friendlyError(e), "error");
    } finally {
      sendChatLoading = false;
    }
  }

  const navTo = (v) => {
    playSound("click");

    if (v === "menu") return routerPush("/");
    if (v === "browser") return routerPush("/browser");
    if (v === "rules") return routerPush("/rules");
    if (v === "about") return routerPush("/about");
    if (v === "changelog") return routerPush("/changelog");

    view = v;
  };

  function openInspector(t) {
    inspectorCard = t;
    playSound("click");
    runDecryptionEffect(t);
  }

  function closeInspector() {
    playSound("click");
    inspectorCard = null;
  }

  function cancelTarget() {
    playSound("click");
    isTargeting = false;
    selectedMove = null;
  }

  function getThreatLevel(p) {
    const cards = p.hand.filter((c) => c.alive).length;
    const val = p.coins + cards * 3;
    if (val > 12) return "extreme";
    if (val > 7) return "high";
    return "low";
  }

  function isActionModalStatus(status) {
    return ["EXCHANGING", "RESOLVING_DEATH", "INQ_SHOWING", "INQ_LOOKING"].includes(
      status || "",
    );
  }

  onMount(() => {
    if (canvasRef) {
      const ctx = canvasRef.getContext("2d");
      let w = window.innerWidth;
      let h = window.innerHeight;

      canvasRef.width = w;
      canvasRef.height = h;

      resizeHandler = () => {
        w = window.innerWidth;
        h = window.innerHeight;

        canvasRef.width = w;
        canvasRef.height = h;

        if (coinSys) {
          coinSys.w = window.innerWidth;
          coinSys.h = window.innerHeight;
        }

        scheduleTreasuryRectUpdate();
      };

      window.addEventListener("resize", resizeHandler, { passive: true });

      particles = [];
      for (let i = 0; i < 50; i++) particles.push(new Particle(w, h));

      let lastT = 0;

      const animate = (t) => {
        if (document.visibilityState !== "visible") {
          particlesRAF = requestAnimationFrame(animate);
          return;
        }

        if (view === "rules" || view === "about" || view === "changelog") {
          particlesRAF = requestAnimationFrame(animate);
          return;
        }
        const frameCap = view === "game" ? 66 : 33;

        if (t - lastT < frameCap) {
          particlesRAF = requestAnimationFrame(animate);
          return;
        }

        lastT = t;

        ctx.clearRect(0, 0, w, h);

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          p.update();
          p.draw(ctx);
        }

        particlesRAF = requestAnimationFrame(animate);
      };

      particlesRAF = requestAnimationFrame(animate);
    }

    coinSys = new CoinPhysics(window.innerWidth, window.innerHeight);
    coinSys.setDomRefs({ canvasEl: null, playerEl: playerCoinRef });

    const loop = () => {
      if (document.visibilityState !== "visible") {
        animFrame = requestAnimationFrame(loop);
        return;
      }

      if (view === "game") {
        if (coinSys) {
          if (realTreasury !== visualTreasury) {
            const diff = realTreasury - visualTreasury;
            const step = Math.sign(diff) * Math.min(Math.abs(diff), 3);

            if (step > 0) {
              for (let k = 0; k < step; k++) coinSys.spawnCoinFromPlayer();
            } else if (step < 0) {
              for (let k = 0; k < -step; k++) coinSys.sendCoinToPlayer();
            }
            visualTreasury += step;
          }

          coinSys.update();
          const now = performance.now();
          if (now - lastCoinSync > 50) {
            lastCoinSync = now;
            vaultCoins = coinSys.coins;
          }
        }
      }

      animFrame = requestAnimationFrame(loop);
    };

    animFrame = requestAnimationFrame(loop);

    const resizeObserver = new ResizeObserver(() => {
      if (treasuryBoxRef && coinSys) {
        const rect = treasuryBoxRef.getBoundingClientRect();
        coinSys.updateBoxRect({ width: rect.width, height: rect.height });
      }
    });

    const delayedObserverTimer = setTimeout(() => {
      if (treasuryBoxRef) resizeObserver.observe(treasuryBoxRef);
    }, 1000);

    authUnsubscribe = onAuthStateChanged(auth, (u) => {
      if (u) {
        user = u;

        const saved = localStorage.getItem("coup_session");
        const hashPath = window.location.hash.replace(/^#/, "");
        const historyPath = window.location.pathname || "/";
        const bootPath = hashPath || historyPath;

        isLoading = false;

        const match = bootPath.match(/^\/room\/([A-Za-z0-9]+)$/);
        const rid = match ? match[1].toUpperCase() : null;

        if (rid) {
          currentPath = `/room/${rid}`;
          void applyRoute(currentPath);
          return;
        }
        if (saved) {
          void routerPush(`/room/${saved.toUpperCase()}`);
          return;
        }

        currentPath = bootPath;
        void applyRoute(bootPath);
        return;
      }

      signInAnonymously(auth).catch((e) => {
        console.error(LOG.AUTH_FAILED, e);
        showWarning(WARN.AUTH_FAIL);
      });
    });

    notes = localStorage.getItem("coup_notes") || "";

    const unlock = async () => {
      ambienceEngine.setRefs({ rain: rainAudio, fire: fireAudio });
      ambienceEngine.setEnabled(ambienceEnabled);
      ambienceEngine.setVolume(ambienceVolume);

      const ok = await ambienceEngine.start();

      if (ok) {
        window.removeEventListener("pointerdown", unlock);
        window.removeEventListener("keydown", unlock);
      }
    };

    const markActive = () => {
      lastActivityAt = Date.now();
    };

    window.addEventListener("pointermove", markActive, { passive: true });
    window.addEventListener("keydown", markActive, { passive: true });
    window.addEventListener("pointerdown", markActive, { passive: true });

    afkTimer = setInterval(() => {
      if (!roomData || view !== "game") return;
      if (!me?.alive) return;

      const now = Date.now();
      const idleMs = now - lastActivityAt;

      if (
        isMyTurn &&
        idleMs > CONF.TIMINGS.WARN &&
        idleMs < CONF.TIMINGS.WARN + 2000
      ) {
        showWarning("AFK WARNING - AUTO ACTION SOON.");
        playSound("toast");
      }

      if (isMyTurn && idleMs > CONF.TIMINGS.AUTO_PASS) {
        showWarning("AFK - AUTO PASS.");
        playSound("deny");
        const m = (roomData.mode === "BASE" ? MOVES_BASE : MOVES_REF).find(
          (x) => x.id === "Income"
        );
        if (m) prepAction(m);
        lastActivityAt = Date.now();
      }
    }, 2000);

    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);

    const fadeOutAmbience = (cb) => {
      if (ambienceFadeTimer) clearTimeout(ambienceFadeTimer);
      ambienceEngine.fadeTo(0, 220);
      ambienceFadeTimer = window.setTimeout(() => {
        ambienceFadeTimer = 0;
        cb?.();
      }, 220);
    };

    const fadeInAmbience = () => {
      ambienceEngine.setEnabled(ambienceEnabled);
      ambienceEngine.fadeTo(ambienceEnabled ? ambienceVolume : 0, 320);
    };

    const onVis = () => {
      if (document.hidden) {
        fadeOutAmbience(() => {
          fireAudio?.pause();
          rainAudio?.pause();
        });
      } else if (ambienceEnabled) {
        fireAudio?.play().catch(() => {});
        rainAudio?.play().catch(() => {});
        fadeInAmbience();
      }
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      if (roomListenerOff) roomListenerOff();
      cleanupLobbyBrowserListeners();
      if (authUnsubscribe) authUnsubscribe();
      stopFeedListeners();
      if (resizeHandler) window.removeEventListener("resize", resizeHandler);

      if (particlesRAF) cancelAnimationFrame(particlesRAF);
      if (animFrame) cancelAnimationFrame(animFrame);

      if (decryptInterval) clearInterval(decryptInterval);
      if (rectUpdateRaf) cancelAnimationFrame(rectUpdateRaf);
      document.removeEventListener("visibilitychange", onVis);
      if (ambienceFadeTimer) clearTimeout(ambienceFadeTimer);

      clearTimeout(delayedObserverTimer);

      if (rainAudio) {
        rainAudio.pause();
        rainAudio.currentTime = 0;
      }

      if (fireAudio) {
        fireAudio.pause();
        fireAudio.currentTime = 0;
      }

      resizeObserver.disconnect();

      if (afkTimer) clearInterval(afkTimer);
      if (notesPersistTimer) clearTimeout(notesPersistTimer);

      window.removeEventListener("pointermove", markActive);
      window.removeEventListener("keydown", markActive);
      window.removeEventListener("pointerdown", markActive);

      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  });

  onDestroy(() => {
    cleanupLobbyBrowserListeners();
    clearReconnectTimer();
    if (assertiveClearTimer) clearTimeout(assertiveClearTimer);
    if (politeClearTimer) clearTimeout(politeClearTimer);
  });
</script>

<div id="warning-toast" class:visible={warningMsg}>
  <Icon icon={CONF.ASSETS.ICONS.Warning} style="font-size:1.5rem;"></Icon>
  <span>{warningMsg}</span>
</div>

{#if !isLoading && (view === "lobby" || view === "game")}
  <div class="exit-btn-container">
    <button class="btn-exit" on:click={exitGame} disabled={exitGameLoading}>
      <Icon icon={CONF.ASSETS.ICONS.Exit} style="font-size:1.5rem;"></Icon>
      ABORT
    </button>

    <div class="sound-controls">
      <button
        class="btn-sound {sfxEnabled ? '' : 'off'}"
        aria-label="Toggle sound effects"
        on:click={toggleSfx}
      >
        {#if sfxEnabled}
          <Icon icon={ICONS.SoundOn}></Icon>
        {:else}
          <Icon icon={ICONS.SoundOff}></Icon>
        {/if}
      </button>

      <input
        class="sound-slider"
        type="range"
        min="0"
        max="1"
        step="0.01"
        value={sfxVolume}
        on:input={(e) => setSfxVolume(parseFloat(e.currentTarget.value))}
      />
    </div>
  </div>
{/if}

<div aria-live="assertive" aria-atomic="true" class="sr-only" bind:this={assertiveRegion}></div>
<div aria-live="polite" aria-atomic="true" class="sr-only" bind:this={politeRegion}></div>

<main class:ready={!isLoading}>
  <audio
    bind:this={rainAudio}
    preload="none"
    src={SOUNDS.rain_bg}
    loop
    playsinline
  ></audio>

  <audio
    bind:this={fireAudio}
    preload="none"
    src={SOUNDS.fire_bg}
    loop
    playsinline
  ></audio>

  <canvas bind:this={canvasRef} id="particle-bg"></canvas>

  <div class="vignette"></div>

  {#if isLoading}
    <div id="loader-screen">
      <div class="spinner"></div>
      <div class="loader-text">{loadingText}</div>
    </div>
  {/if}

  {#if !isLoading && view === "menu"}
    <div id="scene-menu" class="scene">
      <div class="menu-container">
        <h1 class="game-title">COUP</h1>
        <p class="game-subtitle">JACK'S RECREATION</p>
        <div class="menu-card">
          <div class="input-group">
            <Icon
              icon={CONF.ASSETS.ICONS.User}
              style="color: var(--flame-main); font-size: 2rem"
            ></Icon>
            <input
              bind:value={inputName}
              type="text"
              placeholder="AGENT ID"
              maxlength="12"
            />
          </div>

          <div class="mode-select">
            <button
              class:selected={selectedMode === "BASE"}
              on:click={() => (selectedMode = "BASE")}>CLASSIC</button
            >
            <button
              class:selected={selectedMode === "REFORMATION"}
              on:click={() => (selectedMode = "REFORMATION")}
              >REFORMATION</button
            >
          </div>

          <button class="btn-main" on:click={createGame} disabled={createGameLoading}
            >INITIATE OPERATION</button
          >

          <div class="divider"><span>OR</span></div>

          <div class="join-row">
            <input
              bind:value={inputCode}
              id="inp-code"
              type="text"
              placeholder="CODE"
              maxlength="6"
            />
            <button class="btn-secondary" on:click={() => joinGame(null)} disabled={joinGameLoading}
              >JOIN</button
            >
          </div>

          <button
            class="btn-secondary"
            style="margin-top:15px"
            on:click={() => navTo("browser")}>PUBLIC NETWORKS</button
          >

          <div class="menu-nav-row">
            <button class="btn-nav" on:click={() => navTo("rules")}
              >Rules</button
            >
            <button class="btn-nav" on:click={() => navTo("about")}
              >About</button
            >
          </div>
        </div>
      </div>
    </div>
  {/if}

  {#if !isLoading && (view === "rules" || view === "about" || view === "changelog")}
    <div class="page-scene scene">
      {#if view === "rules" && RulesComp}
        <svelte:component this={RulesComp} on:close={() => navTo("menu")} />
      {/if}
      {#if view === "about" && AboutComp}
        <svelte:component this={AboutComp} on:close={() => navTo("menu")} />
      {/if}
      {#if view === "changelog" && ChangelogComp}
        <svelte:component this={ChangelogComp} on:close={() => navTo("menu")} />
      {/if}
    </div>
  {/if}

  {#if !isLoading && view === "browser"}
    <div id="scene-menu" class="scene">
      <div class="lobby-container">
        <div class="lobby-header">
          <h2>PUBLIC NETWORKS</h2>
          <button
            class="icon-btn"
            aria-label="Close"
            on:click={() => navTo("menu")}
          >
            <Icon icon={CONF.ASSETS.ICONS.Close} style="font-size:2rem;"></Icon>
          </button>
        </div>

        <div class="panel comms-panel" style="margin-bottom: 1.5rem;">
          <div class="panel-header">
            <Icon icon={CONF.ASSETS.ICONS.Chat}></Icon> COMMS
          </div>

          <div
            id="chat-feed"
            style="max-height:240px;"
            bind:this={chatEl}
            on:scroll={onChatScroll}
          >
            {#if chatMessages.length}
              {#each chatMessages as m (m.id)}
                <div class="chat-msg">
                  <span
                    class="author"
                    style="color:{m.sender === inputName
                      ? 'var(--jade-main)'
                      : 'var(--gold-main)'}">{m.sender}:</span
                  >
                  {m.text}
                </div>
              {/each}
            {:else}
              <div class="chat-msg" style="opacity:0.5;">
                <span class="author">SYS:</span> Lobby channel open.
              </div>
            {/if}
          </div>
          {#if userScrolled && unreadCount > 0}
            <button class="unread-badge" on:click={() => scrollToBottom(true)}>
              {unreadCount} new
            </button>
          {/if}

          <div class="chat-input-wrapper">
            <input
              bind:value={inputChat}
              id="inp-chat"
              type="text"
              placeholder="Transmit..."
              disabled={sendChatLoading}
              on:keydown={(e) => e.key === "Enter" && sendChat()}
            />
            <button
              id="btn-chat-send"
              aria-label="Send"
              on:click={sendChat}
              disabled={sendChatLoading}
            >
              <Icon icon={CONF.ASSETS.ICONS.Send}></Icon>
            </button>
          </div>
        </div>

        <div class="lobby-panel">
          <ul id="lobby-list">
            {#if publicLobbies && publicLobbies.length > 0}
              {#each publicLobbies as l (l.id)}
                <li>
                  <span class="p-name">
                    <Icon icon={CONF.ASSETS.ICONS.Connect}></Icon>
                    {l.hostName} ({l.playerCount}/{MODES[l.mode].maxPlayers}) - {MODES[
                      l.mode
                    ].name}
                  </span>
                  <button
                    class="btn-secondary"
                    style="width:auto; padding:8px 15px;"
                    disabled={joinGameLoading}
                    on:click={() => joinGame(l.id)}>JOIN</button
                  >
                </li>
              {/each}
            {:else}
              <li style="justify-content:center; opacity:0.5;">
                <Icon icon={CONF.ASSETS.ICONS.Warning}></Icon> NO SIGNALS DETECTED
              </li>
            {/if}
          </ul>
        </div>
      </div>
    </div>
  {/if}

  {#if !isLoading && view === "lobby" && roomData}
    <div id="scene-lobby" class="scene">
      <div class="lobby-container">
        <div class="lobby-header">
          <h2>OPERATION CODE</h2>
          <button
            class="room-code"
            tabindex="0"
            title="Click to copy"
            aria-label="Copy room code"
            on:click={copyRoomCode}
            on:keydown={(e) => handleKey(e, copyRoomCode)}
          >
            {roomId}
            <span class="copy-hint touch-target"
              ><Icon icon={CONF.ASSETS.ICONS.Copy}></Icon></span
            >
          </button>
        </div>

        <div class="lobby-panel">
          <h3>ACTIVE AGENTS</h3>
          <ul id="lobby-list">
            {#each roomData.playerOrder as uid (uid)}
              <li class:host={uid === roomData.host}>
                <span class="p-name">{roomData.players[uid].name}</span>

                <span class="p-badges">
                  {#if uid === roomData.host}
                    <Icon icon={CONF.ASSETS.ICONS.User}></Icon>
                  {/if}

                  {#if roomData.players[uid].presence}
                    <div class="circle-presence green"></div>
                  {:else}
                    <div class="circle-presence red"></div>
                  {/if}
                  {#if isHost && uid !== user.uid}
                    <button
                      class="icon-btn touch-target"
                      style="width:44px; height:44px;"
                      title="Remove player"
                      aria-label={`Remove ${roomData.players[uid].name} from room`}
                      on:click={() =>
                        requestKick(uid, roomData.players[uid].name)}
                    >
                      <Icon icon={CONF.ASSETS.ICONS.Kick}></Icon>
                    </button>
                  {/if}
                </span>
              </li>
            {/each}
          </ul>
        </div>

        <button
          class="btn-secondary"
          style="margin-bottom: 14px;"
          on:click={toggleReady}
        >
          {#if roomData.ready?.[user.uid]}
            <div class="ready">READY</div>
          {:else}
            <div class="not-ready">NOT READY</div>
          {/if}
        </button>

        {#if isHost}
          <button
            class="btn-main"
            on:click={startGame}
            disabled={!allReady || startGameLoading}
          >
            {allReady ? "EXECUTE" : "WAITING FOR ALL READY"}
          </button>
        {:else}
          <div class="loader-text" style="font-size:1rem;">
            {allReady ? "AWAITING HOST COMMAND..." : "READY UP TO START..."}
          </div>
        {/if}
      </div>
    </div>
  {/if}

  {#if !isLoading && view === "game" && roomData && me}
    {@const playerCount = roomData?.playerOrder?.length || 0}
    {@const oppCount = opponentAliveCount}
    <div
      id="scene-game"
      class="scene"
      class:targeting-active={isTargeting}
      style:--ambient={MODES[roomData.mode].hasTeams &&
      loyalistAliveCount > reformistAliveCount
        ? "var(--jade-dim)"
        : "var(--flame-dim)"}
      style="--pcount: {playerCount};
    --handScale: {playerCount >= 7 ? 0.78 : playerCount >= 6 ? 0.84 : 1};
    --handCardW: {playerCount >= 7 ? 108 : playerCount >= 6 ? 122 : 140}px;"
    >
      <div class="top-bar">
        <div class="last-action">LAST: {lastActionText}</div>
        <div class="turn-ind" class:my-turn={isMyTurn}>
          {turnPlayerId === user.uid
            ? "YOUR TURN"
            : `${roomData.players?.[turnPlayerId]?.name || "UNKNOWN"}'S TURN`}
        </div>
        <div></div>
      </div>

      <div class="game-col left-col">
        <div class="panel comms-panel">
          <div class="panel-header">
            <Icon icon={CONF.ASSETS.ICONS.Chat}></Icon> COMMS
          </div>
          <div id="chat-feed" bind:this={chatEl} on:scroll={onChatScroll}>
            {#if chatMessages.length}
              {#each chatMessages as m (m.id)}
                <div class="chat-msg">
                  <span
                    class="author"
                    style="color:{m.sender === me.name
                      ? 'var(--jade-main)'
                      : 'var(--gold-main)'}">{m.sender}:</span
                  >
                  {m.text}
                </div>
              {/each}
            {/if}
          </div>
          {#if userScrolled && unreadCount > 0}
            <button class="unread-badge" on:click={() => scrollToBottom(true)}>
              {unreadCount} new
            </button>
          {/if}

          <div class="chat-input-wrapper">
            <input
              bind:value={inputChat}
              id="inp-chat"
              type="text"
              placeholder="Transmit..."
              disabled={sendChatLoading}
              on:keydown={(e) => e.key === "Enter" && sendChat()}
            />
            <button
              id="btn-chat-send"
              aria-label="Send"
              on:click={sendChat}
              disabled={sendChatLoading}
            >
              <Icon icon={CONF.ASSETS.ICONS.Send}></Icon>
            </button>
          </div>
        </div>

        <div class="panel log-panel">
          <div class="panel-header">
            <Icon icon={CONF.ASSETS.ICONS.Log}></Icon> LOGS
          </div>
          <div id="game-log">
            {#if logEntries.length}
              {#each logEntries as l (l.id)}
                <div class="log-entry {l.type}">
                  <Icon
                    icon={CONF.ASSETS.ICONS.Check}
                    style="vertical-align:middle;"
                  ></Icon>
                  {l.text}
                </div>
              {/each}
            {/if}
          </div>
        </div>
      </div>

      <div class="game-col center-col">
        <div class="table-stats">
          <div class="stat-box stat-vault" bind:this={treasuryBoxRef}>
            <div class="vault-shell">
              <div class="vault-coin-layer">
                {#if coinSys}
                  {#each vaultCoins as c (c.id)}
                    <div
                      class="coin"
                      style="
              left: {c.x}px;
              top: {c.y}px;
              transform: translate(-50%, -50%) rotate({c.angle ||
                        0}rad) scale({c.scale || 1});
              opacity: {c.opacity ?? 1};
            "
                    ></div>
                  {/each}
                {/if}
              </div>

              <div class="vault-top-glass"></div>
              <div class="vault-inner-tray"></div>
              <div class="vault-depth"></div>
              <div class="vault-shine"></div>

              <div class="vault-content">
                <span class="label">TREASURY</span>
                <span class="value">{visualTreasury}</span>
                <Icon icon={CONF.ASSETS.ICONS.Bank}></Icon>
              </div>
            </div>
          </div>

          <div class="stat-box">
            <span class="label">DECK</span>
            <span class="value">{roomData.deck ? roomData.deck.length : 0}</span
            >
            <Icon icon={CONF.ASSETS.ICONS.Deck}></Icon>
          </div>
        </div>

        <div class="table-arena">
          <div
            class="deck-stack"
            on:mouseenter={() => (deckHover = true)}
            on:mouseleave={() => (deckHover = false)}
            aria-label="Deck"
            role="group"
          >
            {#each deckScatter as t, i (i)}
              <div
                class="deck-card"
                class:deck-hovered={deckHover}
                style="
                  --rot: {t.r}deg;
                  --dx: {t.x}px;
                  --dy: {t.y}px;
                  --lift: {i * 1.4}px;
                  --z: {i};
                "
              ></div>
            {/each}
          </div>

          <div
            class="opponent-grid"
            data-count={oppCount}
            class:compact={oppCount >= 6}
            class:ultra={oppCount >= 8}
          >
            {#each opponentAliveIds as uid (uid)}
              {@const p = roomData.players[uid]}

              <button
                class="opponent-plate threat-{getThreatLevel(p)}"
                class:active-turn={turnPlayerId === uid}
                class:is-targetable={isTargeting && selectedMove?.target}
                on:click={() => handleTarget(uid)}
                on:keydown={(e) => handleKey(e, () => handleTarget(uid))}
                aria-label={"Target " + p.name}
                type="button"
              >
                <div class="opp-header">
                  {#if MODES[roomData.mode].hasTeams}
                    <div class="opp-faction-dot {p.faction}"></div>
                  {/if}
                  <div class="opp-name">{p.name}</div>
                </div>

                <div class="opp-stats">
                  <Icon icon={CONF.ASSETS.ICONS.Income}></Icon>
                  {p.coins}
                </div>

                <div class="opp-cards-row">
                  {#each p.hand as c, i (`${uid}-${i}`)}
                    {#if c.alive}
                      <div class="mini-card-back"></div>
                    {/if}
                  {/each}
                </div>
              </button>
            {/each}
          </div>
        </div>

        {#if inquisitorAction}
          <div id="decision-center">
            <div class="decision-title">INQUISITOR TACTICS</div>
            <div class="decision-desc">
              Target: {roomData.players[inquisitorAction.target].name}
            </div>
            <div class="decision-actions">
              <button
                class="btn-decision allow"
                on:click={() => commitInquisitor("EXCHANGE")}
                >EXCHANGE (Draw 1)</button
              >
              <button
                class="btn-decision challenge"
                on:click={() => commitInquisitor("EXAMINE")}
                >EXAMINE (Look)</button
              >
            </div>
            <button class="btn-decision block" on:click={cancelTarget}
              >CANCEL</button
            >
          </div>
        {:else if roomData.pendingAction && !isActionModalStatus(roomData.pendingAction.status)}
          {@const act = roomData.pendingAction}
          {@const srcName = roomData.players[act.source].name}

          <div
            id="decision-center"
            class:danger={act.status.includes("CHALLENGE")}
          >
            {#if act.status === "VOTING"}
              <div class="decision-title">{act.name} INITIATED</div>
              <div class="decision-desc">
                {srcName} targets {act.target
                  ? roomData.players[act.target].name
                  : "Treasury"}.
              </div>
              <div class="decision-actions">
                {#if act.source === user.uid}
                  <span>AWAITING RESPONSE...</span>
                {:else if act.votes?.[user.uid]}
                  <span>VOTED (WAITING FOR OTHERS)</span>
                {:else}
                  <button
                    class="btn-decision allow"
                    disabled={voteLoading}
                    on:click={() => vote("ALLOW")}
                  >
                    <Icon icon={CONF.ASSETS.ICONS.Check}></Icon> ALLOW
                  </button>

                  {#if (roomData.mode === "BASE" ? MOVES_BASE : MOVES_REF).find((m) => m.id === act.type)?.block}
                    <button
                      class="btn-decision block"
                      disabled={voteLoading}
                      on:click={() => vote("BLOCK")}
                    >
                      <Icon icon={CONF.ASSETS.ICONS.Block}></Icon> BLOCK
                    </button>
                  {/if}

                  {#if (roomData.mode === "BASE" ? MOVES_BASE : MOVES_REF).find((m) => m.id === act.type)?.claim}
                    <button
                      class="btn-decision challenge"
                      disabled={voteLoading}
                      on:click={() => vote("CHALLENGE_MOVE")}
                    >
                      <Icon icon={CONF.ASSETS.ICONS.Challenge}></Icon> CHALLENGE
                    </button>
                  {/if}
                {/if}
              </div>
            {:else if act.status === "BLOCKED"}
              <div class="decision-title">ACTION BLOCKED</div>
              <div class="decision-desc">
                {roomData.players[act.blocker].name} claims {act.blockerClaim} to
                block!
              </div>
              <div class="decision-actions">
                {#if act.source === user.uid}
                  <button
                    class="btn-decision allow"
                    disabled={voteLoading}
                    on:click={() => vote("CONCEDE_BLOCK")}
                  >
                    <Icon icon={CONF.ASSETS.ICONS.Cross}></Icon> CONCEDE
                  </button>
                  <button
                    class="btn-decision challenge"
                    disabled={voteLoading}
                    on:click={() => vote("CHALLENGE_BLOCK")}
                  >
                    <Icon icon={CONF.ASSETS.ICONS.Challenge}></Icon> CHALLENGE CLAIM
                  </button>
                {:else}
                  <span>WAITING FOR ACTIVE AGENT...</span>
                {/if}
              </div>
            {:else if act.status === "CHALLENGED"}
              <div class="decision-title">CHALLENGE ISSUED</div>
              <div class="decision-desc">
                {roomData.players[act.challenger].name} challenges {roomData
                  .players[act.challengeTarget].name}!
              </div>
              {#if act.challengeTarget === user.uid}
                <span class="flash gold">REVEAL A CARD</span>
              {:else}
                <span>WITNESSING TRIBUNAL...</span>
              {/if}
            {/if}
          </div>
        {/if}

        {#if isTargeting && selectedMove && !inquisitorAction}
          <div id="decision-center" class="danger">
            <div class="decision-title">TARGETING MODE</div>
            <div class="decision-desc">
              Selected: <strong>{selectedMove.n}</strong> - choose a target.
            </div>

            <div class="decision-actions">
              <button class="btn-decision block" on:click={cancelTarget}>
                <Icon icon={CONF.ASSETS.ICONS.Cross}></Icon>
                UNDO
              </button>
            </div>
          </div>
        {/if}

        <div id="my-dashboard">
          {#if me.alive}
            <div class="hand-dock">
              <div id="my-hand">
                {#each me.hand as c, i (i)}
                  <div
                    role="button"
                    tabindex="0"
                    class="game-card {c.alive
                      ? ''
                      : 'dead'} {exchangeSelection.includes(i)
                      ? 'selected'
                      : ''} {(roomData.pendingAction?.status ===
                      'RESOLVING_DEATH' &&
                      roomData.pendingAction.target === user.uid &&
                      c.alive) ||
                    (roomData.pendingAction?.status === 'CHALLENGED' &&
                      roomData.pendingAction.challengeTarget === user.uid &&
                      c.alive) ||
                    (roomData.pendingAction?.status === 'EXCHANGING' &&
                      roomData.pendingAction.source === user.uid) ||
                    (roomData.pendingAction?.status === 'INQ_SHOWING' &&
                      roomData.pendingAction.target === user.uid)
                      ? 'selectable'
                      : ''}"
                    on:click={() => handleCard(i)}
                    on:keydown={(e) => handleKey(e, () => handleCard(i))}
                  >
                    <img src={CONF.ASSETS.CARDS[c.type]} alt={c.type} />
                  </div>
                {/each}
              </div>

              <div class="my-stats">
                <div id="my-name">{me.name}</div>
                <div class="coin-display" bind:this={playerCoinRef}>
                  <Icon icon={CONF.ASSETS.ICONS.Income}></Icon>
                  {me.coins}
                </div>
                {#if MODES[roomData.mode].hasTeams}
                  <div
                    class="faction-badge {me.faction}"
                    style="background:{me.faction === 'loyalist'
                      ? 'var(--jade-main)'
                      : 'var(--flame-dim)'};"
                  >
                    {me.faction}
                  </div>
                {/if}
              </div>
            </div>
          {:else}
            <div class="kia-panel" aria-label="Eliminated">
              <div class="kia-glow"></div>
              <div class="kia-title">
                <span class="kia-k">K</span><span class="kia-dot">•</span><span
                  class="kia-i">I</span
                ><span class="kia-dot">•</span><span class="kia-a">A</span>
              </div>

              <div class="kia-sub">
                <span class="kia-subline">AGENT STATUS:</span>
                <span class="kia-subtext">Monitoring encrypted channels…</span>
              </div>

              <div class="kia-pulsebar"></div>
            </div>
          {/if}
        </div>
      </div>

      <div class="game-col right-col">
        <div id="tactical-deck" class="panel">
          <div class="panel-header">
            <Icon icon={CONF.ASSETS.ICONS.Tactics}></Icon> TACTICS
          </div>
          <div class="scroller">
            {#if me.alive}
              {#each roomData.mode === "BASE" ? MOVES_BASE : MOVES_REF as m (m.id)}
                <div
                  class="tac-item {m.agg ? 'aggressive' : ''} {isMyTurn &&
                  me.coins >= m.c
                    ? 'playable'
                    : 'disabled'}"
                  role="button"
                  tabindex="0"
                  aria-label={m.n}
                  on:click={() => prepAction(m)}
                  on:keydown={(e) => handleKey(e, () => prepAction(m))}
                >
                  <Icon class="tac-icon" icon={CONF.ASSETS.ICONS[m.icon]}
                  ></Icon>
                  <div class="tac-info">
                    <span class="tac-name">{m.n}</span>
                    <span class="tac-desc">{m.d}</span>
                  </div>
                  {#if m.c}
                    <span class="tac-cost loss">-{m.c}</span>
                  {:else if m.g}
                    <span class="tac-cost gain">+{m.g}</span>
                  {/if}
                </div>
              {/each}
            {/if}
          </div>
        </div>
      </div>
    </div>
  {/if}

  {#if !isLoading && view === "game_over"}
    <div id="scene-gameover" class="scene">
      <div class="winner-container">
        <div class="winner-title">OPERATION COMPLETE. VICTOR:</div>
        <div class="winner-name">{winnerName}</div>
        <button class="btn-main btn-return" on:click={leaveRoomLocalState}
          >RETURN TO BASE</button
        >
      </div>
    </div>
  {/if}

  {#if roomData?.pendingAction && isActionModalStatus(roomData.pendingAction.status)}
    {@const act = roomData.pendingAction}
    <Modal
      open={true}
      label={act.status === "RESOLVING_DEATH" ? "Choose a card to lose" : "Game action dialog"}
      closeOnBackdrop={false}
    >
      <div class="modal-card action-modal-card">
        {#if act.status === "EXCHANGING" && act.source === user.uid}
          <div class="decision-title">EXCHANGE PROTOCOL</div>
          <div class="decision-desc">Select cards to KEEP.</div>
          <div class="exchange-area">
            {#each me.hand as c, i (i)}
              <div
                role="button"
                tabindex="0"
                class="exchange-card-wrapper {exchangeSelection.includes(i) ? 'selected' : ''}"
                on:click={() => handleCard(i)}
                on:keydown={(e) => handleKey(e, () => handleCard(i))}
              >
                <img
                  src={CONF.ASSETS.CARDS[c.type]}
                  style="width:100px; border-radius:8px;"
                  alt={c.type}
                />
              </div>
            {/each}
          </div>
          <button class="btn-decision allow" on:click={finalizeExchange}>CONFIRM</button>
        {:else if act.status === "INQ_SHOWING" && act.target === user.uid}
          <div class="decision-title">INQUISITION</div>
          <div class="decision-desc flash red">CLICK CARD TO REVEAL</div>
          <div class="exchange-area">
            {#each me.hand as c, i (i)}
              {#if c.alive}
                <div
                  role="button"
                  tabindex="0"
                  class="exchange-card-wrapper"
                  on:click={() => handleCard(i)}
                  on:keydown={(e) => handleKey(e, () => handleCard(i))}
                >
                  <img
                    src={CONF.ASSETS.CARDS[c.type]}
                    style="width:100px; border-radius:8px;"
                    alt={c.type}
                  />
                </div>
              {/if}
            {/each}
          </div>
        {:else if act.status === "INQ_LOOKING" && act.source === user.uid}
          <div class="decision-title">EVIDENCE REVEALED</div>
          <div class="decision-desc">
            Opponent showed: <strong>{act.cardShown}</strong>
          </div>
          <div class="decision-actions">
            <button class="btn-decision challenge" on:click={() => inqForceSwap(true)}>
              FORCE EXCHANGE
            </button>
            <button class="btn-decision allow" on:click={() => inqForceSwap(false)}>
              RETURN
            </button>
          </div>
        {:else if act.status === "RESOLVING_DEATH"}
          <div class="decision-title" style="color:var(--blood-vivid)">
            CASUALTY REPORT
          </div>
          <div class="decision-desc">
            {roomData.players[act.target].name} must lose an influence.
          </div>
          {#if act.target === user.uid}
            <span class="flash red">CLICK A CARD BELOW TO ELIMINATE</span>
            <div class="exchange-area">
              {#each me.hand as c, i (i)}
                {#if c.alive}
                  <div
                    role="button"
                    tabindex="0"
                    class="exchange-card-wrapper"
                    on:click={() => handleCard(i)}
                    on:keydown={(e) => handleKey(e, () => handleCard(i))}
                  >
                    <img
                      src={CONF.ASSETS.CARDS[c.type]}
                      style="width:100px; border-radius:8px;"
                      alt={c.type}
                    />
                  </div>
                {/if}
              {/each}
            </div>
          {/if}
        {:else if act.status === "INQ_SHOWING" || act.status === "INQ_LOOKING"}
          <div class="decision-title">INQUISITION</div>
          <div class="decision-desc">Waiting for the current reveal to resolve.</div>
        {:else}
          <div class="decision-title">ACTION PENDING</div>
          <div class="decision-desc">Resolve the current action to continue.</div>
        {/if}
      </div>
    </Modal>
  {/if}

  {#if inspectorCard}
    <Modal open={!!inspectorCard} label="Inspect role card" on:close={closeInspector}>
      <div class="inspect-content">
        <div class="inspect-view">
          <img src={CONF.ASSETS.CARDS[inspectorCard]} alt={inspectorCard} />
        </div>
        <div class="inspect-text">
          <div class="inspect-role">{decryptedText.role}</div>
          <div class="inspect-desc">{decryptedText.desc}</div>
        </div>
      </div>
    </Modal>
  {/if}

  {#if showNotes && view === "game"}
    <div class="notes-app">
      <div class="notes-header">CLASSIFIED NOTES</div>
      <textarea bind:value={notes} placeholder="Record observations here..."
      ></textarea>
    </div>
  {/if}

  {#if view === "game"}
    <button
      class="fab-notes touch-target"
      aria-label="Toggle notes panel"
      on:click={() => (showNotes = !showNotes)}
    >
      <Icon icon={CONF.ASSETS.ICONS.Notebook}></Icon>
    </button>
  {/if}

  {#if showKickConfirm}
    <Modal open={showKickConfirm} label="Confirm player removal" on:close={cancelKick}>
      <div
        class="modal-card"
        aria-labelledby="kick-modal-title"
        aria-describedby="kick-modal-description"
      >
        <div class="modal-title" id="kick-modal-title">CONFIRM EXTRACTION</div>
        <div class="modal-text" id="kick-modal-description">
          Remove <strong>{kickTargetName}</strong> from the lobby?
          <br />
          They will be disconnected instantly.
        </div>

        <div class="modal-actions">
          <button class="btn-decision allow" on:click={cancelKick}>
            <Icon icon={CONF.ASSETS.ICONS.Cross}></Icon>
            CANCEL
          </button>

          <button class="btn-decision block" on:click={confirmKick}>
            REMOVE
          </button>
        </div>
      </div>
    </Modal>
  {/if}
</main>
