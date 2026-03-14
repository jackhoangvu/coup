import { onValueCreated } from "firebase-functions/v2/database";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger, setGlobalOptions } from "firebase-functions/v2";
import admin from "firebase-admin";
import { expirePendingAction } from "./game-engine.js";

if (!admin.apps.length) {
  admin.initializeApp();
}

setGlobalOptions({
  region: "us-central1",
  maxInstances: 20,
});

const db = admin.database();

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

export const processRoomIntent = onValueCreated(
  "/room_intents/{roomId}/{intentId}",
  async (event) => {
    const roomId = event.params.roomId;
    const intentId = event.params.intentId;
    const intent = event.data?.val();
    if (!intent?.actorId || !intent?.type) return;

    const roomRef = db.ref(`rooms/${roomId}`);

    await roomRef.transaction((room) => {
      if (!room?.players?.[intent.actorId]) return room;

      if (intent.type === "SET_READY" && room.status === "LOBBY") {
        room.ready = room.ready || {};
        room.ready[intent.actorId] = !!intent.payload?.ready;
      }

      return room;
    });

    if (intent.type === "CHAT_SEND") {
      const text = String(intent.payload?.text || "").trim().slice(0, 280);
      const sender = String(intent.payload?.sender || "Agent").slice(0, 32);
      if (text) {
        await appendCapped(`room_chats/${roomId}`, {
          sender,
          senderId: intent.actorId,
          text,
          timestamp: Date.now(),
        });
      }
    }

    await db.ref(`room_intents/${roomId}/${intentId}`).remove();
  },
);

export const resolveExpiredActions = onSchedule("every 1 minutes", async () => {
  const now = Date.now();
  const roomsSnap = await db.ref("rooms").get();
  const tasks = [];

  roomsSnap.forEach((roomSnap) => {
    const roomId = roomSnap.key;
    const room = roomSnap.val();
    const deadline = Number(room?.pendingAction?.deadline ?? 0);
    if (!roomId || !room?.pendingAction || !deadline || deadline > now) return;

    tasks.push(
      db.ref(`rooms/${roomId}`).transaction((current) => {
        if (!current?.pendingAction) return current;
        const currentDeadline = Number(current.pendingAction.deadline ?? 0);
        if (!currentDeadline || currentDeadline > Date.now()) return current;
        expirePendingAction(current);
        return current;
      }),
    );
  });

  await Promise.all(tasks);
  logger.info(`Resolved ${tasks.length} expired action(s).`);
});
