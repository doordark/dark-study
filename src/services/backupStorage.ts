import AsyncStorage from '@react-native-async-storage/async-storage';
import { useStore } from '@/store/useStore';
import { useSettings } from '@/store/useSettings';
import { useWhaleMemory } from '@/store/useWhaleMemory';
import { useWhalePersona } from '@/store/useWhalePersona';
import { useWhalePet } from '@/store/useWhalePet';
import { useDesktopPet } from '@/store/useDesktopPet';
import { useWidgetSettings } from '@/store/useWidgetSettings';
import { useStudyProgress } from '@/store/useStudyProgress';
import { usePeerSchedules } from '@/store/usePeerSchedules';
import { normalizeWhaleVoiceConfig, useWhaleVoice, VOICE_CONFIG_KEY, VOICE_KEY } from '@/store/useWhaleVoice';
import { SOUND_EFFECTS_KEY, useSoundEffects } from '@/store/useSoundEffects';
import { useDataSession } from '@/store/useDataSession';
import { useImportTask } from '@/store/useImportTask';
import { BACKUP_KEYS, PORTABLE_MAIN_STORE_VERSION, buildRestorePlan, createBackup, validateBackup, type Backup } from '@/utils/backup';
import { readImageSources, type BackupArchive } from '@/utils/backupArchive';
import { flushPendingWrites, withPendingWritesSuspended } from '@/utils/coalescedWriter';
import { aiRequests } from '@/utils/requestCoordinator';
import { commitRestore, recoverInterruptedRestore, RestoreRecoveryPendingError } from './restoreTransaction';

function backupStore<S>(store: {
  getState: () => S;
  getInitialState: () => S;
  setState: (state: S, replace: true) => unknown;
  persist: { hasHydrated: () => boolean; rehydrate: () => Promise<void> | void };
}, portableVersion = 0, legacyKey?: string) {
  return {
    ...store.persist,
    reset: () => store.setState(store.getInitialState(), true),
    capture() {
      const state = store.getState();
      return () => store.setState(state, true);
    },
    serialize: () => JSON.stringify({ state: store.getState(), version: portableVersion }),
    legacyKey,
  };
}

const backupStores = {
  'dark-study-storage': backupStore(useStore, PORTABLE_MAIN_STORE_VERSION, 'courseflow-storage'),
  'dark-study-settings': backupStore(useSettings, 0, 'courseflow-settings'),
  'dark-study-whale-memory': backupStore(useWhaleMemory, 0, 'courseflow-whale'),
  'dark-study-whale-persona': backupStore(useWhalePersona),
  'dark-study-whale-pet': backupStore(useWhalePet, 0, 'courseflow-whale-pet'),
  'dark-study-desktop-pet': backupStore(useDesktopPet),
  'dark-study-widget-settings': backupStore(useWidgetSettings),
  'dark-study-study-progress': backupStore(useStudyProgress),
  'dark-study-peer-schedules': backupStore(usePeerSchedules),
};
const stores = Object.values(backupStores);
const diskOnlyKeys = BACKUP_KEYS.filter(key =>
  !Object.hasOwn(backupStores, key) && key !== VOICE_KEY && key !== VOICE_CONFIG_KEY && key !== SOUND_EFFECTS_KEY,
);

export async function hydrateBackupStores(resetToInitial = false) {
  if (resetToInitial) stores.forEach(store => store.reset());
  await Promise.all(stores.map(store => store.rehydrate()));
  if (stores.some(store => !store.hasHydrated())) throw new Error('部分数据无法重新加载，正在恢复原数据');
  await useSettings.getState().hydrateApiKey().catch(() => {});
  const [voice, voiceConfigRaw, sfx] = await Promise.all([
    AsyncStorage.getItem(VOICE_KEY),
    AsyncStorage.getItem(VOICE_CONFIG_KEY),
    AsyncStorage.getItem(SOUND_EFFECTS_KEY),
  ]);
  let parsedVoiceConfig: unknown = null;
  if (voiceConfigRaw) {
    try { parsedVoiceConfig = JSON.parse(voiceConfigRaw); } catch { parsedVoiceConfig = null; }
  }
  useWhaleVoice.setState({ on: voice !== '0', config: normalizeWhaleVoiceConfig(parsedVoiceConfig), loaded: true });
  useSoundEffects.setState({ on: sfx !== '0', loaded: true });
}
function assertBackupAvailable() {
  const session = useDataSession.getState();
  if (session.recoveryError) throw new Error(session.recoveryError);
  if (session.restoring) throw new Error('数据恢复正在进行');
}

async function readMergeBase(current: readonly (readonly [string, string | null])[]) {
  return Promise.all(current.map(async ([key, raw]) => {
    const store = backupStores[key as keyof typeof backupStores];
    if (raw !== null && (key === 'dark-study-storage' || key === 'dark-study-whale-memory')) {
      return [key, store.serialize()] as const;
    }
    if (raw === null && store?.legacyKey) {
      const legacy = await AsyncStorage.getItem(store.legacyKey);
      if (legacy !== null) {
        // Read only the old disk value for settings; the live state includes the SecureStore key.
        return [key, key === 'dark-study-settings' ? legacy : store.serialize()] as const;
      }
    }
    return [key, raw] as const;
  }));
}

export async function collectBackup() {
  return (await collectBackupSnapshot(false)).backup;
}

export async function collectBackupSnapshot(includeImages: boolean) {
  assertBackupAvailable();
  await flushPendingWrites();
  await Promise.all(stores.filter(store => !store.hasHydrated()).map(store => store.rehydrate()));
  if (stores.some(store => !store.hasHydrated())) throw new Error('数据尚未读取完成，请稍后重试');
  const [diskRecords] = await Promise.all([
    AsyncStorage.multiGet(diskOnlyKeys),
    useWhaleVoice.getState().hydrate(),
    useSoundEffects.getState().hydrate(),
  ]);
  assertBackupAvailable();
  const records = new Map<string, string | null>(diskRecords);
  // Capture live state so a just-changed preference is included even if a write is pending.
  for (const [key, store] of Object.entries(backupStores)) {
    records.set(key, store.serialize());
  }
  records.set(VOICE_KEY, useWhaleVoice.getState().on ? '1' : '0');
  records.set(VOICE_CONFIG_KEY, JSON.stringify(useWhaleVoice.getState().config));
  records.set(SOUND_EFFECTS_KEY, useSoundEffects.getState().on ? '1' : '0');
  const backup = createBackup(BACKUP_KEYS.map(key => [key, records.get(key) ?? null]));
  const images = includeImages ? readImageSources(backup, useSettings.getState().backgroundImage, useWhaleMemory.getState()) : [];
  return { backup, images };
}
export async function restoreBackup(
  backup: Backup,
  mode: 'replace' | 'merge',
  loadArchive?: () => Promise<BackupArchive>,
) {
  assertBackupAvailable();
  if (useImportTask.getState().status === 'analyzing') throw new Error('请等待当前导入分析完成后再恢复备份');
  const checked = validateBackup(backup);
  useDataSession.setState({ restoring: true });
  aiRequests.setPaused(true);
  let cleanupImages: (() => void) | undefined;
  let committed = false;
  try {
    return await withPendingWritesSuspended(async () => {
      await recoverInterruptedRestore(AsyncStorage, () => hydrateBackupStores(true));
      await Promise.all(stores.filter(store => !store.hasHydrated()).map(store => store.rehydrate()));
      if (stores.some(store => !store.hasHydrated())) throw new Error('原有数据尚未读取完成，无法安全恢复');
      const beforeStores = stores.map(store => store.capture());
      const beforeVoice = useWhaleVoice.getState();
      const beforeSound = useSoundEffects.getState();
      const keys = Object.keys(checked.data);
      if (mode === 'replace' && Object.hasOwn(checked.data, 'dark-study-night-chronicle') &&
          !Object.hasOwn(checked.data, 'dark-study-night-visits')) {
        keys.push('dark-study-night-visits');
      }
      const current = await AsyncStorage.multiGet(keys);
      const mergeBase = await readMergeBase(current);
      const conflicts = new Set<string>();
      const plan = buildRestorePlan(checked, mergeBase, mode, { conflicts });
      if (loadArchive) {
        const { stageBackupImages } = await import('./backupMedia');
        cleanupImages = await stageBackupImages(await loadArchive(), plan, mergeBase, mode);
      }
      await commitRestore(plan, () => hydrateBackupStores(mode === 'replace'), AsyncStorage, current, async diskRestored => {
        try {
          if (diskRestored) await hydrateBackupStores(true);
        } finally {
          beforeStores.forEach(restore => restore());
          useWhaleVoice.setState(beforeVoice, true);
          useSoundEffects.setState(beforeSound, true);
        }
      });
      committed = true;
      useDataSession.setState(state => ({ revision: state.revision + 1 }));
      return { conflicts: [...conflicts] };
    });
  } catch (error) {
    if (error instanceof RestoreRecoveryPendingError) {
      useDataSession.setState({ recoveryError: error.message });
    } else if (!committed) {
      cleanupImages?.();
    }
    throw error;
  } finally {
    aiRequests.setPaused(false);
    useDataSession.setState({ restoring: false });
  }
}

export async function previewBackupMerge(backup: Backup): Promise<string[]> {
  assertBackupAvailable();
  await flushPendingWrites();
  await Promise.all(stores.filter(store => !store.hasHydrated()).map(store => store.rehydrate()));
  if (stores.some(store => !store.hasHydrated())) throw new Error('原有数据尚未读取完成，无法预览合并');
  const current = await readMergeBase(await AsyncStorage.multiGet(Object.keys(backup.data)));
  assertBackupAvailable();
  const conflicts = new Set<string>();
  buildRestorePlan(backup, current, 'merge', { conflicts });
  return [...conflicts];
}
