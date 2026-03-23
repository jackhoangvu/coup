import { randomUUID } from "node:crypto";
import * as functions from "firebase-functions";

export const ACTION_TIMEOUT_MS = 60_000;
export const ROOM_CODE_RE = /^[A-Z0-9]{6}$/;

const NAME_MIN = 2;
const NAME_MAX = 12;
const CHAT_MAX = 280;

export const ROOM_STATUS = Object.freeze({
  LOBBY: "LOBBY",
  ACTIVE: "ACTIVE",
  GAME_OVER: "GAME_OVER",
});

export const ACTION_STATUS = Object.freeze({
  VOTING: "VOTING",
  BLOCKED: "BLOCKED",
  CHALLENGED: "CHALLENGED",
  RESOLVING_DEATH: "RESOLVING_DEATH",
  EXCHANGING: "EXCHANGING",
  INQ_SHOWING: "INQ_SHOWING",
  INQ_LOOKING: "INQ_LOOKING",
});

export const MODE_CONFIG = Object.freeze({
  BASE: Object.freeze({
    name: "COUP: CLASSIC",
    maxPlayers: 6,
    roles: ["Duke", "Assassin", "Captain", "Ambassador", "Contessa"],
    hasTeams: false,
    deckSize: 3,
  }),
  REFORMATION: Object.freeze({
    name: "COUP: REFORMATION",
    maxPlayers: 10,
    roles: ["Duke", "Assassin", "Captain", "Inquisitor", "Contessa"],
    hasTeams: true,
    deckSize: 5,
  }),
});

const ACTIONS = Object.freeze({
  BASE: Object.freeze({
    Income: Object.freeze({ id: "Income", name: "Income", cost: 0, target: false, claim: null }),
    "Foreign Aid": Object.freeze({
      id: "Foreign Aid",
      name: "Foreign Aid",
      cost: 0,
      target: false,
      claim: null,
    }),
    Tax: Object.freeze({ id: "Tax", name: "Tax", cost: 0, target: false, claim: "Duke" }),
    Steal: Object.freeze({
      id: "Steal",
      name: "Steal",
      cost: 0,
      target: true,
      claim: "Captain",
    }),
    Assassinate: Object.freeze({
      id: "Assassinate",
      name: "Assassinate",
      cost: 3,
      target: true,
      claim: "Assassin",
    }),
    Exchange: Object.freeze({
      id: "Exchange",
      name: "Exchange",
      cost: 0,
      target: false,
      claim: "Ambassador",
    }),
    Coup: Object.freeze({ id: "Coup", name: "Coup", cost: 7, target: true, claim: null }),
  }),
  REFORMATION: Object.freeze({
    Income: Object.freeze({ id: "Income", name: "Income", cost: 0, target: false, claim: null }),
    "Foreign Aid": Object.freeze({
      id: "Foreign Aid",
      name: "Foreign Aid",
      cost: 0,
      target: false,
      claim: null,
    }),
    Tax: Object.freeze({ id: "Tax", name: "Tax", cost: 0, target: false, claim: "Duke" }),
    Steal: Object.freeze({
      id: "Steal",
      name: "Steal",
      cost: 0,
      target: true,
      claim: "Captain",
    }),
    Assassinate: Object.freeze({
      id: "Assassinate",
      name: "Assassinate",
      cost: 3,
      target: true,
      claim: "Assassin",
    }),
    Embezzle: Object.freeze({
      id: "Embezzle",
      name: "Embezzle",
      cost: 0,
      target: false,
      claim: "Duke",
    }),
    Inquisitor: Object.freeze({
      id: "Inquisitor",
      name: "Inquisitor",
      cost: 0,
      target: true,
      claim: "Inquisitor",
    }),
    Convert: Object.freeze({
      id: "Convert",
      name: "Convert",
      cost: 1,
      target: false,
      claim: null,
    }),
    Coup: Object.freeze({ id: "Coup", name: "Coup", cost: 7, target: true, claim: null }),
    Extort: Object.freeze({ id: "Extort", name: "Extort", cost: 0, target: false, claim: null }),
  }),
});

const BLOCK_CLAIMS = Object.freeze({
  BASE: Object.freeze({
    "Foreign Aid": ["Duke"],
    Steal: ["Captain", "Ambassador"],
    Assassinate: ["Contessa"],
  }),
  REFORMATION: Object.freeze({
    "Foreign Aid": ["Duke"],
    Steal: ["Captain", "Inquisitor"],
    Assassinate: ["Contessa"],
  }),
});

function fail(code, message) {
  throw new functions.https.HttpsError(code, message);
}

export function normalizeRoomCode(value) {
  if (typeof value !== "string") fail("invalid-argument", "Room code is required");
  const normalized = value.trim().toUpperCase();
  if (!ROOM_CODE_RE.test(normalized)) fail("invalid-argument", "Invalid room code");
  return normalized;
}

export function sanitizePlayerName(value) {
  if (typeof value !== "string") fail("invalid-argument", "Player name is required");
  const trimmed = value.trim().replace(/\s+/g, " ");
  const safe = trimmed.replace(/[^\w \-.'#]/g, "");
  if (safe.length < NAME_MIN) fail("invalid-argument", "Player name is too short");
  return safe.slice(0, NAME_MAX);
}

export function sanitizeChatMessage(value) {
  if (typeof value !== "string") fail("invalid-argument", "Chat text is required");
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) fail("invalid-argument", "Chat text is required");
  return trimmed.slice(0, CHAT_MAX);
}

export function createActionId() {
  return randomUUID();
}

export function getModeConfig(mode) {
  const config = MODE_CONFIG[mode];
  if (!config) fail("failed-precondition", `Unsupported mode: ${mode}`);
  return config;
}

export function getActionDefinition(mode, type) {
  const def = ACTIONS[mode]?.[type];
  if (!def) fail("failed-precondition", `Unsupported action: ${type}`);
  return def;
}

export function getLegalBlockClaims(actionType, mode = "BASE") {
  return [...(BLOCK_CLAIMS[mode]?.[actionType] || [])];
}

export function pickBlockClaim(player, legalClaims) {
  if (!Array.isArray(legalClaims) || legalClaims.length === 0) return "";
  for (const claim of legalClaims) {
    if (player?.hand?.some((card) => card?.alive && card?.type === claim)) return claim;
  }
  return legalClaims[0];
}

export function shuffleInPlace(list) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function buildDeck(mode) {
  const config = getModeConfig(mode);
  const deck = [];
  for (const role of config.roles) {
    for (let i = 0; i < config.deckSize; i += 1) deck.push(role);
  }
  return shuffleInPlace(deck);
}

export function assertAliveCard(player, cardIndex) {
  if (!player?.hand?.[cardIndex]?.alive)
    throw new functions.https.HttpsError("invalid-argument", "Card is not alive");
}

export function firstAliveCardIndex(player) {
  if (!Array.isArray(player?.hand)) return -1;
  return player.hand.findIndex((card) => card?.alive);
}

export function syncAliveState(player) {
  if (!player) return;
  player.alive = Array.isArray(player.hand) && player.hand.some((card) => card?.alive);
}

export function applyTreasuryDelta(room, player, delta) {
  if (!player) fail("failed-precondition", "Missing player for treasury update");
  const amount = Number(delta || 0);
  const nextCoins = Number(player.coins || 0) + amount;
  const nextTreasury = Number(room.treasury || 0) - amount;
  if (nextCoins < 0) fail("failed-precondition", "Player cannot spend more coins than they own");
  if (nextTreasury < 0) fail("failed-precondition", "Treasury cannot go negative");
  player.coins = nextCoins;
  room.treasury = nextTreasury;
}

export function advanceTurn(room) {
  const order = Array.isArray(room?.playerOrder) ? room.playerOrder : [];
  if (order.length === 0) return;
  let idx = Number.isInteger(room.turnIndex) ? room.turnIndex : -1;
  for (let attempts = 0; attempts < order.length; attempts += 1) {
    idx = (idx + 1) % order.length;
    const uid = order[idx];
    if (room.players?.[uid]?.alive) {
      room.turnIndex = idx;
      return;
    }
  }
}

export function alivePlayerIds(room) {
  const order = Array.isArray(room?.playerOrder) ? room.playerOrder : [];
  return order.filter((uid) => room?.players?.[uid]?.alive);
}

export function markWinnerIfNeeded(room) {
  const alive = alivePlayerIds(room);
  if (alive.length === 1 && room.status === ROOM_STATUS.ACTIVE) {
    room.status = ROOM_STATUS.GAME_OVER;
    room.winner = room.players[alive[0]]?.name || "";
    room.pendingAction = null;
  }
}

export function getCurrentTurnPlayerId(room) {
  const order = Array.isArray(room?.playerOrder) ? room.playerOrder : [];
  if (!order.length) return null;
  const idx = Number(room.turnIndex || 0) % order.length;
  return order[idx] || null;
}

export function createLobbyRecord(room) {
  return {
    hostName: room.players?.[room.host]?.name || "HOST",
    playerCount: Array.isArray(room.playerOrder) ? room.playerOrder.length : 0,
    mode: room.mode,
    status: room.status,
    updatedAt: Date.now(),
  };
}

export function createRoomState({ hostUid, hostName, mode }) {
  return {
    status: ROOM_STATUS.LOBBY,
    host: hostUid,
    mode,
    players: {
      [hostUid]: {
        name: hostName,
        presence: true,
        coins: 0,
        alive: true,
      },
    },
    playerOrder: [hostUid],
    treasury: 0,
    ready: {
      [hostUid]: true,
    },
    createdAt: Date.now(),
    winner: null,
    pendingAction: null,
  };
}

function requireRoom(room) {
  if (!room) fail("not-found", "Room not found");
  return room;
}

function requirePlayer(room, uid) {
  const player = room?.players?.[uid];
  if (!player) fail("permission-denied", "Player is not a member of this room");
  return player;
}

function requireAlivePlayer(room, uid) {
  const player = requirePlayer(room, uid);
  if (!player.alive) fail("failed-precondition", "Player is eliminated");
  return player;
}

function requirePendingAction(room) {
  if (!room?.pendingAction) fail("failed-precondition", "No pending action");
  return room.pendingAction;
}

function ensureUniqueIndices(indices, maxLength) {
  if (!Array.isArray(indices) || indices.length === 0) {
    fail("invalid-argument", "At least one index is required");
  }
  const seen = new Set();
  for (const raw of indices) {
    if (!Number.isInteger(raw) || raw < 0 || raw >= maxLength) {
      fail("invalid-argument", "Invalid card index");
    }
    if (seen.has(raw)) fail("invalid-argument", "Duplicate card index");
    seen.add(raw);
  }
  return [...seen];
}

export function shuffleDeck(room) {
  room.deck = Array.isArray(room.deck) ? room.deck : [];
  shuffleInPlace(room.deck);
}

function drawCard(room) {
  if (!Array.isArray(room.deck) || room.deck.length === 0) {
    fail("failed-precondition", "Deck is empty");
  }
  return room.deck.pop();
}

function replaceRevealedCard(room, player, cardIndex) {
  room.deck.push(player.hand[cardIndex].type);
  shuffleDeck(room);
  player.hand[cardIndex].type = drawCard(room);
}

function validateTarget(room, sourceUid, action, targetUid) {
  if (!action.target) {
    if (targetUid) fail("invalid-argument", "This action does not take a target");
    return null;
  }
  if (typeof targetUid !== "string" || !targetUid) fail("invalid-argument", "A target is required");
  if (targetUid === sourceUid) fail("invalid-argument", "You cannot target yourself");
  const target = requireAlivePlayer(room, targetUid);
  if (getModeConfig(room.mode).hasTeams && !["Convert", "Inquisitor"].includes(action.id)) {
    const source = requireAlivePlayer(room, sourceUid);
    const alive = alivePlayerIds(room);
    const allSameFaction = alive.every((uid) => room.players?.[uid]?.faction === source.faction);
    if (!allSameFaction && source.faction && target.faction === source.faction) {
      fail("failed-precondition", "You cannot target a teammate while enemies remain alive");
    }
  }
  return targetUid;
}

export function createPendingAction(room, sourceUid, payload) {
  const source = requireAlivePlayer(room, sourceUid);
  const currentTurn = getCurrentTurnPlayerId(room);
  if (room.status !== ROOM_STATUS.ACTIVE) fail("failed-precondition", "Game is not active");
  if (room.pendingAction) fail("failed-precondition", "Another action is already pending");
  if (currentTurn !== sourceUid) fail("permission-denied", "It is not your turn");

  const action = getActionDefinition(room.mode, payload?.actionType);
  if (Number(source.coins || 0) < action.cost) {
    fail("failed-precondition", "Insufficient funds");
  }
  if (Number(source.coins || 0) >= 10 && action.id !== "Coup") {
    fail("failed-precondition", "You must coup when you have 10 or more coins");
  }

  const target = validateTarget(room, sourceUid, action, payload?.target || null);
  if (action.id === "Inquisitor" && !["EXCHANGE", "EXAMINE"].includes(payload?.subType || "")) {
    fail("invalid-argument", "Inquisitor requires EXCHANGE or EXAMINE");
  }

  return {
    id: typeof payload?.actionId === "string" && payload.actionId ? payload.actionId : createActionId(),
    type: action.id,
    name: action.name,
    source: sourceUid,
    target,
    subType: payload?.subType || null,
    claim: action.claim,
    status: ACTION_STATUS.VOTING,
    votes: {},
    createdAt: Date.now(),
    deadline: Date.now() + ACTION_TIMEOUT_MS,
  };
}

export function applyActionEffect(room, act) {
  const source = requireAlivePlayer(room, act.source);
  const target = act.target ? requirePlayer(room, act.target) : null;

  if (act.type === "Exchange") {
    source.hand.push({ type: drawCard(room), alive: true, isNew: true });
    source.hand.push({ type: drawCard(room), alive: true, isNew: true });
    room.pendingAction.status = ACTION_STATUS.EXCHANGING;
    return;
  }

  if (act.type === "Inquisitor") {
    if (act.subType === "EXCHANGE") {
      source.hand.push({ type: drawCard(room), alive: true, isNew: true });
      room.pendingAction.status = ACTION_STATUS.EXCHANGING;
    } else {
      room.pendingAction.status = ACTION_STATUS.INQ_SHOWING;
    }
    return;
  }

  if (act.type === "Income") applyTreasuryDelta(room, source, 1);
  if (act.type === "Foreign Aid") applyTreasuryDelta(room, source, 2);
  if (act.type === "Tax") applyTreasuryDelta(room, source, 3);
  if (act.type === "Extort") applyTreasuryDelta(room, source, 2);

  if (act.type === "Steal") {
    const amount = Math.min(2, Number(target?.coins || 0));
    source.coins = Number(source.coins || 0) + amount;
    target.coins = Number(target.coins || 0) - amount;
  }

  if (act.type === "Embezzle") {
    const amount = Number(room.treasury || 0);
    applyTreasuryDelta(room, source, amount);
  }

  if (act.type === "Convert") {
    applyTreasuryDelta(room, source, -1);
    source.faction = source.faction === "loyalist" ? "reformist" : "loyalist";
  }

  if (act.type === "Assassinate") {
    applyTreasuryDelta(room, source, -3);
    room.pendingAction.status = ACTION_STATUS.RESOLVING_DEATH;
    room.pendingAction.deadline = Date.now() + ACTION_TIMEOUT_MS;
    return;
  }

  if (act.type === "Coup") {
    applyTreasuryDelta(room, source, -7);
    room.pendingAction.status = ACTION_STATUS.RESOLVING_DEATH;
    room.pendingAction.deadline = Date.now() + ACTION_TIMEOUT_MS;
    return;
  }

  room.pendingAction = null;
  advanceTurn(room);
}

export function allRespondersAllowed(room, act) {
  const responders = alivePlayerIds(room).filter((uid) => uid !== act.source);
  return responders.every((uid) => act.votes?.[uid] === "ALLOW");
}

export function handleVoteIntent(room, uid, payload) {
  const act = requirePendingAction(room);
  requireAlivePlayer(room, uid);

  if (uid === act.source && payload?.vote !== "CONCEDE_BLOCK") {
    fail("permission-denied", "The acting player cannot vote on their own action");
  }

  if (act.status === ACTION_STATUS.VOTING) {
    if (payload?.vote === "ALLOW") {
      act.votes = act.votes || {};
      act.votes[uid] = "ALLOW";
      return;
    }

    if (payload?.vote === "BLOCK") {
      const claim = pickBlockClaim(room.players?.[uid], getLegalBlockClaims(act.type, room.mode));
      if (!claim) fail("failed-precondition", "This action cannot be blocked");
      act.status = ACTION_STATUS.BLOCKED;
      act.blocker = uid;
      act.blockerClaim = claim;
      act.deadline = Date.now() + ACTION_TIMEOUT_MS;
      return;
    }

    if (payload?.vote === "CHALLENGE_MOVE") {
      if (!act.claim) fail("failed-precondition", "This action does not create a challengeable claim");
      act.status = ACTION_STATUS.CHALLENGED;
      act.challenger = uid;
      act.challengeTarget = act.source;
      act.claimToProve = act.claim;
      act.deadline = Date.now() + ACTION_TIMEOUT_MS;
      return;
    }
  }

  if (act.status === ACTION_STATUS.BLOCKED) {
    if (payload?.vote === "CHALLENGE_BLOCK") {
      act.status = ACTION_STATUS.CHALLENGED;
      act.challenger = uid;
      act.challengeTarget = act.blocker;
      act.claimToProve = act.blockerClaim;
      act.deadline = Date.now() + ACTION_TIMEOUT_MS;
      return;
    }

    if (payload?.vote === "CONCEDE_BLOCK") {
      if (uid !== act.source) fail("permission-denied", "Only the actor can concede a block");
      room.pendingAction = null;
      advanceTurn(room);
      return;
    }
  }

  fail("failed-precondition", "Vote is not valid in the current action state");
}

function eliminateCard(player, cardIndex) {
  assertAliveCard(player, cardIndex);
  player.hand[cardIndex].alive = false;
  syncAliveState(player);
}

function handleFailedClaim(room, act, cardIndex) {
  const claimant = requireAlivePlayer(room, act.challengeTarget);
  eliminateCard(claimant, cardIndex);
  markWinnerIfNeeded(room);
  if (room.status === ROOM_STATUS.GAME_OVER) return;

  if (act.challengeTarget === act.blocker) {
    applyActionEffect(room, act);
    return;
  }

  room.pendingAction = null;
  advanceTurn(room);
}

export function handleChallengeProof(room, uid, cardIndex) {
  const act = requirePendingAction(room);
  if (act.status !== ACTION_STATUS.CHALLENGED) {
    fail("failed-precondition", "No challenge is awaiting proof");
  }
  if (act.challengeTarget !== uid) {
    fail("permission-denied", "Only the challenged player may reveal proof");
  }

  const player = requireAlivePlayer(room, uid);
  assertAliveCard(player, cardIndex);

  if (player.hand[cardIndex].type !== act.claimToProve) {
    handleFailedClaim(room, act, cardIndex);
    return;
  }

  replaceRevealedCard(room, player, cardIndex);
  act.proven = true;
  act.status = ACTION_STATUS.RESOLVING_DEATH;
  act.target = act.challenger;
  act.deadline = Date.now() + ACTION_TIMEOUT_MS;
}

export function handleInquisitorReveal(room, uid, cardIndex) {
  const act = requirePendingAction(room);
  if (act.status !== ACTION_STATUS.INQ_SHOWING || act.target !== uid) {
    fail("permission-denied", "No inquisitor reveal is pending for this player");
  }
  const player = requireAlivePlayer(room, uid);
  assertAliveCard(player, cardIndex);
  act.status = ACTION_STATUS.INQ_LOOKING;
  act.cardShown = player.hand[cardIndex].type;
  act.cardIndex = cardIndex;
}

export function resolveDeathSelection(room, uid, cardIndex) {
  const act = requirePendingAction(room);
  if (act.status !== ACTION_STATUS.RESOLVING_DEATH || act.target !== uid) {
    fail("permission-denied", "This player is not resolving a death");
  }

  const player = requireAlivePlayer(room, uid);
  eliminateCard(player, cardIndex);
  markWinnerIfNeeded(room);
  if (room.status === ROOM_STATUS.GAME_OVER) return;

  if (act.proven) {
    if (act.challengeTarget === act.blocker) {
      room.pendingAction = null;
      advanceTurn(room);
      return;
    }

    applyActionEffect(room, act);
    return;
  }

  room.pendingAction = null;
  advanceTurn(room);
}

export function finalizeExchangeSelection(room, uid, keptIndices) {
  const act = requirePendingAction(room);
  if (act.status !== ACTION_STATUS.EXCHANGING || act.source !== uid) {
    fail("permission-denied", "No exchange is pending for this player");
  }

  const player = requirePlayer(room, uid);
  const chosen = ensureUniqueIndices(keptIndices, player.hand.length);

  const deadCards = [];
  const keepAlive = [];
  const returned = [];
  let requiredKeep = 0;

  player.hand.forEach((card, index) => {
    if (!card?.alive) {
      deadCards.push({ ...card });
      return;
    }
    if (!card.isNew) requiredKeep += 1;
    if (chosen.includes(index)) {
      keepAlive.push({ type: card.type, alive: true });
    } else {
      returned.push(card.type);
    }
  });

  if (keepAlive.length !== requiredKeep) {
    fail("invalid-argument", `You must keep exactly ${requiredKeep} live cards`);
  }

  room.deck.push(...returned);
  shuffleDeck(room);
  player.hand = [...deadCards, ...keepAlive];
  syncAliveState(player);
  room.pendingAction = null;
  advanceTurn(room);
}

export function inqForceSwap(room, uid, targetCardIndex, deckCardIndex = 0) {
  const act = requirePendingAction(room);
  if (act.type !== "Inquisitor" || act.status !== ACTION_STATUS.INQ_LOOKING) {
    fail("failed-precondition", "No inquisitor swap is available");
  }
  if (act.source !== uid) fail("permission-denied", "Only the inquisitor may force a swap");

  const target = requireAlivePlayer(room, act.target);
  assertAliveCard(target, targetCardIndex);

  if (!Number.isInteger(deckCardIndex) || deckCardIndex < 0 || deckCardIndex >= room.deck.length) {
    fail("invalid-argument", "Invalid deck card index");
  }

  const nextCard = room.deck.splice(deckCardIndex, 1)[0];
  room.deck.push(target.hand[targetCardIndex].type);
  shuffleDeck(room);
  target.hand[targetCardIndex].type = nextCard;
  room.pendingAction = null;
  advanceTurn(room);
}

export function returnInquisitorCard(room, uid) {
  const act = requirePendingAction(room);
  if (act.type !== "Inquisitor" || act.status !== ACTION_STATUS.INQ_LOOKING || act.source !== uid) {
    fail("permission-denied", "Only the inquisitor may finish this look action");
  }
  room.pendingAction = null;
  advanceTurn(room);
}

export function resolveExpiredPendingAction(room) {
  const act = requirePendingAction(room);

  if (act.status === ACTION_STATUS.VOTING) {
    applyActionEffect(room, act);
    return;
  }

  if (act.status === ACTION_STATUS.BLOCKED) {
    room.pendingAction = null;
    advanceTurn(room);
    return;
  }

  if (act.status === ACTION_STATUS.CHALLENGED) {
    const challengeTarget = requireAlivePlayer(room, act.challengeTarget);
    const firstAlive = firstAliveCardIndex(challengeTarget);
    if (firstAlive === -1) {
      room.pendingAction = null;
      advanceTurn(room);
      markWinnerIfNeeded(room);
      return;
    }
    handleFailedClaim(room, act, firstAlive);
    return;
  }

  if (act.status === ACTION_STATUS.RESOLVING_DEATH) {
    const target = requireAlivePlayer(room, act.target);
    const firstAlive = firstAliveCardIndex(target);
    if (firstAlive === -1) {
      room.pendingAction = null;
      advanceTurn(room);
      markWinnerIfNeeded(room);
      return;
    }
    resolveDeathSelection(room, act.target, firstAlive);
    return;
  }
}

export function startGameState(room) {
  requireRoom(room);
  if (room.status !== ROOM_STATUS.LOBBY) fail("failed-precondition", "Game has already started");
  if ((room.playerOrder?.length || 0) < 2) fail("failed-precondition", "Need at least 2 players");

  const missingReady = (room.playerOrder || []).filter((uid) => !room.ready?.[uid]);
  if (missingReady.length) fail("failed-precondition", "All players must be ready");

  const order = [...room.playerOrder];
  shuffleInPlace(order);

  room.deck = buildDeck(room.mode);
  room.playerOrder = order;
  room.turnIndex = 0;
  room.status = ROOM_STATUS.ACTIVE;
  room.pendingAction = null;
  room.winner = null;
  room.treasury = 50 - order.length * 2;

  order.forEach((uid, index) => {
    const player = requirePlayer(room, uid);
    player.hand = [
      { type: drawCard(room), alive: true },
      { type: drawCard(room), alive: true },
    ];
    player.coins = 2;
    player.alive = true;
    if (getModeConfig(room.mode).hasTeams) {
      player.faction = index % 2 === 0 ? "loyalist" : "reformist";
    } else {
      delete player.faction;
    }
  });
}
