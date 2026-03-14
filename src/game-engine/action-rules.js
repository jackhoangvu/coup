const BLOCK_CLAIMS_BASE = {
  "Foreign Aid": ["Duke"],
  Steal: ["Captain", "Ambassador"],
  Assassinate: ["Contessa"],
};

const BLOCK_CLAIMS_REFORMATION = {
  "Foreign Aid": ["Duke"],
  Steal: ["Captain", "Inquisitor"],
  Assassinate: ["Contessa"],
};

export function createActionId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export function getLegalBlockClaims(actionType, mode = "BASE") {
  const table = mode === "REFORMATION" ? BLOCK_CLAIMS_REFORMATION : BLOCK_CLAIMS_BASE;
  return table[actionType] ? [...table[actionType]] : [];
}

export function pickBlockClaim(player, legalClaims) {
  if (!Array.isArray(legalClaims) || legalClaims.length === 0) return "";
  if (!player?.hand) return legalClaims[0];

  for (const claim of legalClaims) {
    const hasAliveClaim = player.hand.some((card) => card?.alive && card?.type === claim);
    if (hasAliveClaim) return claim;
  }

  return legalClaims[0];
}
