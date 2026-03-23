const NAME_MIN = 2;
const NAME_MAX = 12;
const CHAT_MAX = 280;
const ROOM_CODE_RE = /^[A-Z0-9]{6}$/;

export function sanitizePlayerName(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim().replace(/\s+/g, " ");
  const safe = trimmed.replace(/[^\w \-.'#]/g, "");
  if (safe.length < NAME_MIN) return "";
  return safe.slice(0, NAME_MAX);
}

export function sanitizeRoomCode(value) {
  if (typeof value !== "string") return "";
  const normalized = value.trim().toUpperCase();
  if (!ROOM_CODE_RE.test(normalized)) return "";
  return normalized;
}

export function sanitizeChatMessage(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";
  return trimmed.slice(0, CHAT_MAX);
}
