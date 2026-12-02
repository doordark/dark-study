import AsyncStorage from '@react-native-async-storage/async-storage';
const JOURNAL = 'dark-study-restore-journal';
type Storage = Pick<typeof AsyncStorage, 'getItem' | 'setItem' | 'removeItem' | 'multiGet' | 'multiSet' | 'multiRemove'>;
type Records = readonly (readonly [string, string | null])[];

async function applyRecords(records: Records, storage: Storage) {
  const saved: [string, string][] = [], absent: string[] = [];
  for (const [key, value] of records) { if (value === null) absent.push(key); else saved.push([key, value]); }
  if (saved.length) await storage.multiSet(saved);
  if (absent.length) await storage.multiRemove(absent);
}
export async function recoverInterruptedRestore(storage: Storage = AsyncStorage): Promise<boolean> {
  const raw = await storage.getItem(JOURNAL);
  if (!raw) return false;
  const { BACKUP_KEYS } = await import('@/utils/backup');
  const records: [string, string | null][] = JSON.parse(raw);
  if (!Array.isArray(records) || !records.every(row => Array.isArray(row) && row.length === 2 && BACKUP_KEYS.includes(row[0] as typeof BACKUP_KEYS[number]) && (row[1] === null || typeof row[1] === 'string'))) throw new Error('恢复日志损坏，请保留应用数据后重试');
  await applyRecords(records, storage);
  await storage.removeItem(JOURNAL);
  return true;
}
/** Journal first; commit only after disk and in-memory stores both succeed. */
export async function commitRestore(plan: Records, hydrate: () => Promise<void>, storage: Storage = AsyncStorage, current?: Records) {
  const keys = plan.map(([key]) => key);
  const snapshot = new Map(current ?? await storage.multiGet(keys));
  const before = keys.map(key => [key, snapshot.get(key) ?? null] as const);
  await storage.setItem(JOURNAL, JSON.stringify(before));
  try {
    await applyRecords(plan, storage);
    await hydrate();
    await storage.removeItem(JOURNAL);
  } catch (error) {
    try { await applyRecords(before, storage); await hydrate(); await storage.removeItem(JOURNAL); }
    catch { throw new Error('恢复未完成，原数据恢复日志已保留。重新打开应用会重试恢复原数据。'); }
    throw error;
  }
}
