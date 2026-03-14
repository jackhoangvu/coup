export function advanceTurn(room) {
  const order = Array.isArray(room?.playerOrder) ? room.playerOrder : [];
  if (order.length === 0) return;

  let idx = Number(room.turnIndex || 0);
  let attempts = 0;
  while (attempts <= order.length) {
    idx = (idx + 1) % order.length;
    const uid = order[idx];
    if (room.players?.[uid]?.alive) {
      room.turnIndex = idx;
      return;
    }
    attempts += 1;
  }
}

export function applyEffect(room, act) {
  const source = room.players?.[act.source];
  const target = act.target ? room.players?.[act.target] : null;
  if (!source) return;

  if (act.type === "Exchange") {
    source.hand.push({ type: room.deck.pop(), alive: true, isNew: true });
    source.hand.push({ type: room.deck.pop(), alive: true, isNew: true });
    room.pendingAction.status = "EXCHANGING";
    return;
  }

  if (act.type === "Inquisitor") {
    if (act.subType === "EXCHANGE") {
      source.hand.push({ type: room.deck.pop(), alive: true, isNew: true });
      room.pendingAction.status = "EXCHANGING";
    } else {
      room.pendingAction.status = "INQ_SHOWING";
    }
    return;
  }

  if (act.type === "Income") source.coins += 1;
  if (act.type === "Foreign Aid") source.coins += 2;
  if (act.type === "Tax") source.coins += 3;

  if (act.type === "Steal" && target) {
    const amount = Math.min(2, Number(target.coins || 0));
    source.coins += amount;
    target.coins -= amount;
  }

  if (act.type === "Embezzle") {
    source.coins += Number(room.treasury || 0);
    room.treasury = 0;
  }

  if (act.type === "Convert") {
    source.faction = source.faction === "loyalist" ? "reformist" : "loyalist";
    room.treasury = Number(room.treasury || 0) + 1;
  }

  if (act.type === "Assassinate" || act.type === "Coup") {
    room.pendingAction.status = "RESOLVING_DEATH";
    room.pendingAction.deadline = Date.now() + 60000;
    return;
  }

  room.pendingAction = null;
  advanceTurn(room);
}

export function expirePendingAction(room) {
  const act = room?.pendingAction;
  if (!act) return;

  if (act.status === "PENDING") {
    applyEffect(room, act);
    return;
  }

  if (act.type === "Assassinate") {
    const source = room.players?.[act.source];
    if (source) source.coins += 3;
  }

  room.pendingAction = null;
  advanceTurn(room);
}
