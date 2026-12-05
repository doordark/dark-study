let nextId = 0;
let pending: { id: string; onRevealed: () => void; blessingWrite?: Promise<void> } | undefined;

export function beginFarmHandoff(onRevealed: () => void, blessingWrite?: Promise<void>): string {
  const id = String(++nextId);
  pending = { id, onRevealed, blessingWrite };
  return id;
}

export function farmHandoffBlessing(id?: string): Promise<void> | undefined {
  return pending && pending.id === id ? pending.blessingWrite : undefined;
}

export function cancelFarmHandoff(id: string) {
  if (pending?.id === id) pending = undefined;
}

export function finishFarmHandoff(id: string) {
  if (pending?.id !== id) return;
  const { onRevealed } = pending;
  pending = undefined;
  onRevealed();
}
