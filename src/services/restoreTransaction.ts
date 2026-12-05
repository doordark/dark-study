import AsyncStorage from '@react-native-async-storage/async-storage';

const JOURNAL = 'dark-study-restore-journal';
const JOURNAL_ENTRY_PREFIX = `${JOURNAL}:`;
const JOURNAL_VERSION = 2;

type Storage = Pick<
  typeof AsyncStorage,
  'getItem' | 'setItem' | 'removeItem' | 'multiGet' | 'multiSet' | 'multiRemove'
>;
type Records = readonly (readonly [string, string | null])[];

interface JournalEntryMeta {
  key: string;
  existed: boolean;
}

interface JournalManifestV2 {
  version: typeof JOURNAL_VERSION;
  entries: JournalEntryMeta[];
}

function journalEntryKey(key: string): string {
  return `${JOURNAL_ENTRY_PREFIX}${key}`;
}

async function applyRecords(records: Records, storage: Storage) {
  const saved: [string, string][] = [];
  const absent: string[] = [];
  for (const [key, value] of records) {
    if (value === null) absent.push(key);
    else saved.push([key, value]);
  }
  if (saved.length) await storage.multiSet(saved);
  if (absent.length) await storage.multiRemove(absent);
}

async function removeEntryKeysBestEffort(entryKeys: string[], storage: Storage) {
  if (!entryKeys.length) return;
  try {
    await storage.multiRemove(entryKeys);
  } catch {
    // Best-effort cleanup after manifest removal or aborted staging.
  }
}

export class RestoreRecoveryPendingError extends Error {
  constructor() {
    super('恢复未完成，原数据恢复日志已保留。请重试恢复原数据。');
    this.name = 'RestoreRecoveryPendingError';
  }
}

function isValidBackupKey(
  key: unknown,
  backupKeys: readonly string[],
): key is string {
  return typeof key === 'string' && backupKeys.includes(key);
}

function isV2Manifest(
  value: unknown,
  backupKeys: readonly string[],
): value is JournalManifestV2 {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const manifest = value as Partial<JournalManifestV2>;
  if (manifest.version !== JOURNAL_VERSION || !Array.isArray(manifest.entries)) {
    return false;
  }
  const seen = new Set<string>();
  return manifest.entries.every((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    if (!isValidBackupKey(entry.key, backupKeys) || typeof entry.existed !== 'boolean') {
      return false;
    }
    if (seen.has(entry.key)) return false;
    seen.add(entry.key);
    return true;
  });
}

export async function recoverInterruptedRestore(
  storage: Storage = AsyncStorage,
  hydrate?: () => Promise<void>,
): Promise<boolean> {
  const raw = await storage.getItem(JOURNAL);
  if (!raw) return false;
  const { BACKUP_KEYS } = await import('@/utils/backup');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('恢复日志损坏，请保留应用数据后重试');
  }

  let records: [string, string | null][];
  let entryKeysToClean: string[] = [];

  if (Array.isArray(parsed)) {
    // Backward-compatible recovery for older single-key array journals.
    if (
      !parsed.every(
        (row) =>
          Array.isArray(row) &&
          row.length === 2 &&
          isValidBackupKey(row[0], BACKUP_KEYS) &&
          (row[1] === null || typeof row[1] === 'string'),
      )
    ) {
      throw new Error('恢复日志损坏，请保留应用数据后重试');
    }
    records = parsed as [string, string | null][];
  } else if (isV2Manifest(parsed, BACKUP_KEYS)) {
    // Per-key split journal keeps each AsyncStorage row below Android's SQLite CursorWindow cap.
    const presentMeta = parsed.entries.filter((entry) => entry.existed);
    entryKeysToClean = presentMeta.map((entry) => journalEntryKey(entry.key));
    const stored = entryKeysToClean.length
      ? new Map(await storage.multiGet(entryKeysToClean))
      : new Map<string, string | null>();
    records = parsed.entries.map((entry) => {
      if (!entry.existed) return [entry.key, null];
      const value = stored.get(journalEntryKey(entry.key));
      if (typeof value !== 'string') {
        throw new Error('恢复日志损坏，请保留应用数据后重试');
      }
      return [entry.key, value];
    });
  } else {
    throw new Error('恢复日志损坏，请保留应用数据后重试');
  }

  await applyRecords(records, storage);
  await hydrate?.();
  await storage.removeItem(JOURNAL);
  await removeEntryKeysBestEffort(entryKeysToClean, storage);
  return true;
}

/** Journal per-key snapshots + lightweight manifest first; commit only after disk and in-memory stores both succeed. */
export async function commitRestore(
  plan: Records,
  hydrate: () => Promise<void>,
  storage: Storage = AsyncStorage,
  current?: Records,
  rollbackMemory: (diskRestored: boolean) => Promise<void> = hydrate,
) {
  const keys = plan.map(([key]) => key);
  const snapshot = new Map(current ?? (await storage.multiGet(keys)));
  const before = keys.map((key) => [key, snapshot.get(key) ?? null] as const);

  const journalEntries: [string, string][] = [];
  const journalEntryKeys: string[] = [];
  const entriesMeta: JournalEntryMeta[] = [];
  for (const [key, value] of before) {
    const existed = value !== null;
    entriesMeta.push({ key, existed });
    if (existed) {
      const entryKey = journalEntryKey(key);
      journalEntryKeys.push(entryKey);
      journalEntries.push([entryKey, value]);
    }
  }
  const manifest: JournalManifestV2 = {
    version: JOURNAL_VERSION,
    entries: entriesMeta,
  };

  try {
    if (journalEntries.length) await storage.multiSet(journalEntries);
    await storage.setItem(JOURNAL, JSON.stringify(manifest));
  } catch (stageError) {
    try {
      await storage.removeItem(JOURNAL);
    } catch {
      // Manifest was not written or cannot be removed.
    }
    await removeEntryKeysBestEffort(journalEntryKeys, storage);
    throw stageError;
  }

  try {
    await applyRecords(plan, storage);
    await hydrate();
    await storage.removeItem(JOURNAL);
  } catch (error) {
    let diskRestored = false;
    try {
      try {
        await applyRecords(before, storage);
        diskRestored = true;
      } finally {
        await rollbackMemory(diskRestored);
      }
      await storage.removeItem(JOURNAL);
      await removeEntryKeysBestEffort(journalEntryKeys, storage);
    } catch {
      throw new RestoreRecoveryPendingError();
    }
    throw error;
  }

  await removeEntryKeysBestEffort(journalEntryKeys, storage);
}
