import { createHash, randomBytes } from "node:crypto";
import { getFunctions } from "firebase-admin/functions";
import { onValueCreated } from "firebase-functions/v2/database";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger, setGlobalOptions } from "firebase-functions/v2";
import { onTaskDispatched } from "firebase-functions/v2/tasks";
import admin from "firebase-admin";
import {
  ACTION_STATUS,
  ROOM_STATUS,
  MODE_CONFIG,
  normalizeRoomCode,
  sanitizePlayerName,
  sanitizeChatMessage,
  createRoomState,
  createLobbyRecord,
  startGameState,
  createPendingAction,
  handleVoteIntent,
  handleChallengeProof,
  handleInquisitorReveal,
  resolveDeathSelection,
  finalizeExchangeSelection,
  inqForceSwap as applyInqForceSwap,
  returnInquisitorCard,
  resolveExpiredPendingAction,
  applyActionEffect,
  allRespondersAllowed,
} from "./game-engine.js";

if (!admin.apps.length) {
  admin.initializeApp();
}

setGlobalOptions({
  region: "us-central1",
  maxInstances: 20,
});

const db = admin.database();
const taskQueue = getFunctions().taskQueue("resolvePendingActionTask");

function requireAuth(request) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Authentication required");
  return uid;
}

function getRoomRef(roomCode) {
  return db.ref(`rooms/${roomCode}`);
}

function getIntentRef(roomCode) {
  return db.ref(`room_intents/${roomCode}`).push();
}

function getLobbyRef(roomCode) {
  return db.ref(`public_lobbies/${roomCode}`);
}

function generateRoomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(6);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

function validateMode(mode) {
  if (!MODE_CONFIG[mode]) {
    throw new HttpsError("invalid-argument", "Unsupported mode");
  }
  return mode;
}

function getPlayerName(room, uid) {
  const name = room?.players?.[uid]?.name;
  if (!name) throw new HttpsError("permission-denied", "Player is not in this room");
  return name;
}

async function getPersistedPlayerName(roomCode, uid) {
  const snap = await db.ref(`rooms/${roomCode}/players/${uid}/name`).get();
  const name = snap.val();
  if (!name) throw new HttpsError("permission-denied", "Player name is not available");
  return String(name);
}

function buildTaskId(roomCode, pendingAction) {
  return createHash("sha256")
    .update(`${roomCode}:${pendingAction.id}:${pendingAction.status}:${pendingAction.deadline}`)
    .digest("hex")
    .slice(0, 40);
}

async function enqueuePendingActionTask(roomCode, pendingAction) {
  if (!pendingAction?.id || !pendingAction?.deadline) return;
  if (
    ![
      ACTION_STATUS.VOTING,
      ACTION_STATUS.BLOCKED,
      ACTION_STATUS.CHALLENGED,
      ACTION_STATUS.RESOLVING_DEATH,
    ].includes(pendingAction.status)
  ) {
    return;
  }

  await taskQueue.enqueue(
    {
      roomCode,
      actionId: pendingAction.id,
      expectedStatus: pendingAction.status,
      deadline: pendingAction.deadline,
    },
    {
      id: buildTaskId(roomCode, pendingAction),
      scheduleTime: new Date(Number(pendingAction.deadline) + 2_000),
      dispatchDeadlineSeconds: 120,
    },
  );
}

async function appendCapped(path, item, max = 80) {
  const ref = db.ref(path);
  await ref.transaction((prev) => {
    const base = prev && typeof prev === "object" ? { ...prev } : {};
    const key = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    base[key] = item;

    const keys = Object.keys(base).sort((a, b) => {
      const aTs = Number(base[a]?.timestamp ?? 0);
      const bTs = Number(base[b]?.timestamp ?? 0);
      return aTs - bTs;
    });

    while (keys.length > max) {
      const stale = keys.shift();
      if (stale) delete base[stale];
    }

    return base;
  });
}

async function appendRoomLog(roomCode, text, type = "sys") {
  await appendCapped(`room_logs/${roomCode}`, {
    text: String(text).slice(0, 200),
    type: String(type).slice(0, 24),
    timestamp: Date.now(),
  });
}

async function upsertPublicLobby(roomCode, room) {
  if (room?.status === ROOM_STATUS.LOBBY) {
    await getLobbyRef(roomCode).set(createLobbyRecord(room));
    return;
  }

  if (room?.status === ROOM_STATUS.ACTIVE) {
    await getLobbyRef(roomCode).set(createLobbyRecord(room));
    return;
  }

  await getLobbyRef(roomCode).remove();
}

function applyLeaveMutation(room, uid) {
  if (!room?.players?.[uid]) return room;

  delete room.players[uid];
  room.playerOrder = (room.playerOrder || []).filter((id) => id !== uid);
  if (room.ready) delete room.ready[uid];

  if (!room.playerOrder.length) return null;

  if (room.host === uid) {
    room.host = room.playerOrder[0];
  }

  if (room.pendingAction) {
    const act = room.pendingAction;
    if (
      act.source === uid ||
      act.target === uid ||
      act.blocker === uid ||
      act.challenger === uid ||
      act.challengeTarget === uid
    ) {
      room.pendingAction = null;
    }
  }

  if (room.status === ROOM_STATUS.ACTIVE) {
    const alive = room.playerOrder.filter((id) => room.players?.[id]?.alive);
    if (alive.length === 1) {
      room.status = ROOM_STATUS.GAME_OVER;
      room.winner = room.players[alive[0]]?.name || "";
      room.pendingAction = null;
    }
  }

  return room;
}

function getDisplayNameForIntent(roomId, room, uid, payload) {
  if (roomId === "__LOBBY__") {
    return sanitizePlayerName(payload?.fallbackName || `Agent-${uid.slice(0, 6)}`);
  }
  return getPlayerName(room, uid);
}

async function createRoomForHost(uid, playerName, mode) {
  const safeName = sanitizePlayerName(playerName);
  const safeMode = validateMode(mode);

  for (let attempt = 0; attempt < 12; attempt += 1) {
    const roomCode = generateRoomCode();
    const roomRef = getRoomRef(roomCode);
    const tx = await roomRef.transaction((existing) => {
      if (existing) return;
      return createRoomState({
        hostUid: uid,
        hostName: safeName,
        mode: safeMode,
      });
    });

    if (!tx.committed) continue;

    const room = tx.snapshot.val();
    await getLobbyRef(roomCode).set(createLobbyRecord(room));
    await appendRoomLog(roomCode, "Protocol initiated.", "sys");
    return roomCode;
  }

  throw new HttpsError("resource-exhausted", "Unable to reserve a unique room code");
}

export const createGame = onCall(async (request) => {
  const uid = requireAuth(request);
  const roomCode = await createRoomForHost(uid, request.data?.playerName, request.data?.mode);
  return { roomCode };
});

export const joinGame = onCall(async (request) => {
  const uid = requireAuth(request);
  const roomCode = normalizeRoomCode(request.data?.roomCode);
  const playerName = sanitizePlayerName(request.data?.playerName);
  const roomRef = getRoomRef(roomCode);

  const tx = await roomRef.transaction((room) => {
    if (!room) throw new HttpsError("not-found", "Room not found");
    if (room.status !== ROOM_STATUS.LOBBY) {
      throw new HttpsError("failed-precondition", "Game is already active");
    }
    const mode = MODE_CONFIG[room.mode];
    if (!mode) throw new HttpsError("failed-precondition", "Room mode is invalid");
    if (room.players?.[uid]) {
      throw new HttpsError("already-exists", "Player already joined this room");
    }
    if ((room.playerOrder?.length || 0) >= mode.maxPlayers) {
      throw new HttpsError("resource-exhausted", "Room is full");
    }

    room.players = room.players || {};
    room.ready = room.ready || {};
    room.playerOrder = room.playerOrder || [];

    room.players[uid] = {
      name: playerName,
      presence: true,
      coins: 0,
      alive: true,
    };
    room.ready[uid] = false;
    room.playerOrder.push(uid);
    return room;
  });

  if (!tx.committed) throw new HttpsError("aborted", "Failed to join room");

  const room = tx.snapshot.val();
  const displayName = await getPersistedPlayerName(roomCode, uid);
  await upsertPublicLobby(roomCode, room);
  await appendRoomLog(roomCode, `${displayName} joined the room.`, "sys");
  return { roomCode };
});

export const startGame = onCall(async (request) => {
  const uid = requireAuth(request);
  const roomCode = normalizeRoomCode(request.data?.roomCode);
  const roomRef = getRoomRef(roomCode);

  const tx = await roomRef.transaction((room) => {
    if (!room) throw new HttpsError("not-found", "Room not found");
    if (room.host !== uid) throw new HttpsError("permission-denied", "Only the host can start the game");
    startGameState(room);
    return room;
  });

  if (!tx.committed) throw new HttpsError("aborted", "Failed to start the game");

  const room = tx.snapshot.val();
  await upsertPublicLobby(roomCode, room);
  await appendRoomLog(roomCode, "Operation started.", "sys");
  return { roomCode, status: room.status };
});

export const leaveGame = onCall(async (request) => {
  const uid = requireAuth(request);
  const roomCode = normalizeRoomCode(request.data?.roomCode);
  const roomRef = getRoomRef(roomCode);
  const leaveName = await getPersistedPlayerName(roomCode, uid).catch(() => "A player");

  const tx = await roomRef.transaction((room) => applyLeaveMutation(room, uid));
  const room = tx.snapshot?.val() ?? null;

  if (!tx.committed && room !== null) {
    throw new HttpsError("aborted", "Failed to leave the room");
  }

  if (!room) {
    await getLobbyRef(roomCode).remove();
    await appendRoomLog(roomCode, `${leaveName} left the room.`, "sys").catch(() => {});
    return { roomCode, removed: true };
  }

  await upsertPublicLobby(roomCode, room);
  await appendRoomLog(roomCode, `${leaveName} left the room.`, "sys").catch(() => {});
  return { roomCode, removed: false };
});

export const kickPlayer = onCall(async (request) => {
  const uid = requireAuth(request);
  const roomCode = normalizeRoomCode(request.data?.roomCode);
  const targetUid = String(request.data?.targetUid || "");
  if (!targetUid) throw new HttpsError("invalid-argument", "Target uid is required");

  const roomRef = getRoomRef(roomCode);
  const tx = await roomRef.transaction((room) => {
    if (!room) throw new HttpsError("not-found", "Room not found");
    if (room.host !== uid) throw new HttpsError("permission-denied", "Only the host can remove players");
    if (room.status !== ROOM_STATUS.LOBBY) {
      throw new HttpsError("failed-precondition", "Players can only be removed in the lobby");
    }
    if (targetUid === uid) throw new HttpsError("failed-precondition", "Host cannot remove themselves");
    if (!room.players?.[targetUid]) throw new HttpsError("not-found", "Player not found");
    delete room.players[targetUid];
    room.playerOrder = (room.playerOrder || []).filter((id) => id !== targetUid);
    if (room.ready) delete room.ready[targetUid];
    if (room.host === targetUid) room.host = room.playerOrder[0];
    if (!room.playerOrder.length) return null;
    return room;
  });

  const room = tx.snapshot?.val() ?? null;
  if (!room) {
    await getLobbyRef(roomCode).remove();
    return { roomCode, removed: true };
  }

  await upsertPublicLobby(roomCode, room);
  await appendRoomLog(roomCode, "Host removed a player from the lobby.", "warn");
  return { roomCode, removed: false };
});

export const submitIntent = onCall(async (request) => {
  const uid = requireAuth(request);
  const roomCode =
    request.data?.roomCode === "__LOBBY__"
      ? "__LOBBY__"
      : normalizeRoomCode(request.data?.roomCode);
  const intentType = String(request.data?.intentType || "");
  const payload = request.data?.payload ?? {};

  if (!/^(JOIN|LEAVE|CHAT|READY|ACTION_INTENT)$/.test(intentType)) {
    throw new HttpsError("invalid-argument", "Unsupported intent type");
  }

  const intentRef = getIntentRef(roomCode);
  await intentRef.set({
    uid,
    type: intentType,
    payload,
    createdAt: admin.database.ServerValue.TIMESTAMP,
  });

  return { intentId: intentRef.key };
});

export const commitAction = onCall(async (request) => {
  const uid = requireAuth(request);
  const roomCode = normalizeRoomCode(request.data?.roomCode);
  const actionId = String(request.data?.actionId || "");
  if (!actionId) throw new HttpsError("invalid-argument", "Action id is required");

  const roomRef = getRoomRef(roomCode);
  const tx = await roomRef.transaction((room) => {
    if (!room) throw new HttpsError("not-found", "Room not found");
    const act = room.pendingAction;
    if (!act || act.id !== actionId) {
      throw new HttpsError("failed-precondition", "Pending action does not match");
    }
    if (act.source !== uid) throw new HttpsError("permission-denied", "Only the actor can commit this action");
    if (act.status !== ACTION_STATUS.VOTING) {
      throw new HttpsError("failed-precondition", "Action is not ready to commit");
    }
    if (!allRespondersAllowed(room, act)) {
      throw new HttpsError("failed-precondition", "Not all responders have allowed this action");
    }
    applyActionEffect(room, act);
    return room;
  });

  if (!tx.committed) throw new HttpsError("aborted", "Failed to commit action");

  const room = tx.snapshot.val();
  await enqueuePendingActionTask(roomCode, room?.pendingAction);
  return { roomCode, pendingAction: room?.pendingAction || null };
});

export const resolveDeath = onCall(async (request) => {
  const uid = requireAuth(request);
  const roomCode = normalizeRoomCode(request.data?.roomCode);
  const cardIndex = Number(request.data?.cardIndex);
  if (!Number.isInteger(cardIndex)) throw new HttpsError("invalid-argument", "Card index is required");

  const roomRef = getRoomRef(roomCode);
  const tx = await roomRef.transaction((room) => {
    if (!room) throw new HttpsError("not-found", "Room not found");
    resolveDeathSelection(room, uid, cardIndex);
    return room;
  });

  if (!tx.committed) throw new HttpsError("aborted", "Failed to resolve death");

  const room = tx.snapshot.val();
  await enqueuePendingActionTask(roomCode, room?.pendingAction);
  return { roomCode, pendingAction: room?.pendingAction || null };
});

export const finalizeExchange = onCall(async (request) => {
  const uid = requireAuth(request);
  const roomCode = normalizeRoomCode(request.data?.roomCode);
  const keptIndices = request.data?.keptIndices;

  const roomRef = getRoomRef(roomCode);
  const tx = await roomRef.transaction((room) => {
    if (!room) throw new HttpsError("not-found", "Room not found");
    finalizeExchangeSelection(room, uid, keptIndices);
    return room;
  });

  if (!tx.committed) throw new HttpsError("aborted", "Failed to finalize exchange");
  return { roomCode };
});

export const inqForceSwap = onCall(async (request) => {
  const uid = requireAuth(request);
  const roomCode = normalizeRoomCode(request.data?.roomCode);
  const targetCardIndex = Number(request.data?.targetCardIndex);
  const deckCardIndex = Number.isInteger(request.data?.deckCardIndex)
    ? Number(request.data.deckCardIndex)
    : 0;

  if (!Number.isInteger(targetCardIndex)) {
    throw new HttpsError("invalid-argument", "Target card index is required");
  }

  const roomRef = getRoomRef(roomCode);
  const tx = await roomRef.transaction((room) => {
    if (!room) throw new HttpsError("not-found", "Room not found");
    applyInqForceSwap(room, uid, targetCardIndex, deckCardIndex);
    return room;
  });

  if (!tx.committed) throw new HttpsError("aborted", "Failed to force inquisitor swap");
  return { roomCode };
});

export const processRoomIntent = onValueCreated(
  {
    ref: "/room_intents/{roomId}/{intentId}",
    region: "asia-southeast1",
  },
  async (event) => {
    const roomId = event.params.roomId;
    const intentId = event.params.intentId;
    const intent = event.data?.val();
    if (!intent?.uid || !intent?.type) return;

    try {
      if (intent.type === "CHAT") {
        if (roomId === "__LOBBY__") {
          const sender = getDisplayNameForIntent(roomId, null, intent.uid, intent.payload);
          const text = sanitizeChatMessage(intent.payload?.text);
          await appendCapped("lobby_chat", {
            sender,
            senderId: intent.uid,
            text,
            timestamp: Date.now(),
          });
        } else {
          const roomSnap = await getRoomRef(roomId).get();
          const room = roomSnap.val();
          if (!room?.players?.[intent.uid]) throw new HttpsError("permission-denied", "Not a room member");
          const sender = getDisplayNameForIntent(roomId, room, intent.uid, intent.payload);
          const text = sanitizeChatMessage(intent.payload?.text);
          await appendCapped(`room_chats/${roomId}`, {
            sender,
            senderId: intent.uid,
            text,
            timestamp: Date.now(),
          });
        }

        return;
      }

      const roomRef = getRoomRef(roomId);
      const tx = await roomRef.transaction((room) => {
        if (!room) throw new HttpsError("not-found", "Room not found");
        if (intent.type !== "JOIN") {
          getPlayerName(room, intent.uid);
        }

        if (intent.type === "READY") {
          if (room.status !== ROOM_STATUS.LOBBY) {
            throw new HttpsError("failed-precondition", "Ready state is only valid in the lobby");
          }
          room.ready = room.ready || {};
          room.ready[intent.uid] = !!intent.payload?.ready;
          return room;
        }

        if (intent.type === "LEAVE") {
          return applyLeaveMutation(room, intent.uid);
        }

        if (intent.type === "ACTION_INTENT") {
          const kind = String(intent.payload?.kind || "");
          if (kind === "DECLARE_ACTION") {
            room.pendingAction = createPendingAction(room, intent.uid, intent.payload);
            if (["Income", "Convert", "Coup", "Extort"].includes(room.pendingAction.type)) {
              applyActionEffect(room, room.pendingAction);
            }
            return room;
          }

          if (kind === "VOTE") {
            handleVoteIntent(room, intent.uid, intent.payload);
            return room;
          }

          if (kind === "PROVE_CLAIM") {
            handleChallengeProof(room, intent.uid, Number(intent.payload?.cardIndex));
            return room;
          }

          if (kind === "INQUISITOR_REVEAL") {
            handleInquisitorReveal(room, intent.uid, Number(intent.payload?.cardIndex));
            return room;
          }

          if (kind === "INQ_RETURN") {
            returnInquisitorCard(room, intent.uid);
            return room;
          }

          if (kind === "CONCEDE_BLOCK") {
            handleVoteIntent(room, intent.uid, { vote: "CONCEDE_BLOCK" });
            return room;
          }

          throw new HttpsError("invalid-argument", "Unsupported action intent");
        }

        return room;
      });

      const room = tx.snapshot?.val?.() ?? tx.snapshot?.val() ?? null;
      if (roomId !== "__LOBBY__") {
        if (room) await upsertPublicLobby(roomId, room);
        else await getLobbyRef(roomId).remove();
        await enqueuePendingActionTask(roomId, room?.pendingAction);
      }
    } catch (error) {
      logger.error("Failed to process room intent", {
        roomId,
        intentId,
        type: intent?.type,
        uid: intent?.uid,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      await db.ref(`room_intents/${roomId}/${intentId}`).remove();
    }
  },
);

export const resolvePendingActionTask = onTaskDispatched(
  {
    retryConfig: {
      maxAttempts: 1,
    },
    rateLimits: {
      maxConcurrentDispatches: 20,
      maxDispatchesPerSecond: 50,
    },
  },
  async (request) => {
    const roomCode = normalizeRoomCode(request.data?.roomCode);
    const actionId = String(request.data?.actionId || "");
    const expectedStatus = String(request.data?.expectedStatus || "");
    const deadline = Number(request.data?.deadline || 0);
    if (!actionId || !expectedStatus || !deadline) return;

    const roomRef = getRoomRef(roomCode);
    const tx = await roomRef.transaction((room) => {
      if (!room?.pendingAction) return room;
      const act = room.pendingAction;
      if (act.id !== actionId) return room;
      if (act.status !== expectedStatus) return room;
      if (Number(act.deadline || 0) !== deadline) return room;
      if (Number(act.deadline || 0) > Date.now()) return room;
      resolveExpiredPendingAction(room);
      return room;
    });

    const room = tx.snapshot?.val?.() ?? tx.snapshot?.val() ?? null;
    if (!room) return;
    await upsertPublicLobby(roomCode, room);
    await enqueuePendingActionTask(roomCode, room.pendingAction);
  },
);
