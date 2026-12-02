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
import { BACKUP_KEYS, NIGHT_SKY_BACKUP_KEYS, buildRestorePlan, createBackup, validateBackup, type Backup } from '@/utils/backup';
import { flushPendingWrites, withPendingWritesSuspended } from '@/utils/coalescedWriter';
import { aiRequests } from '@/utils/requestCoordinator';
import { commitRestore, recoverInterruptedRestore } from './restoreTransaction';

const backupStores = {
  'dark-study-storage': useStore,
  'dark-study-settings': useSettings,
  'dark-study-whale-memory': useWhaleMemory,
  'dark-study-whale-persona': useWhalePersona,
  'dark-study-whale-pet': useWhalePet,
  'dark-study-desktop-pet': useDesktopPet,
  'dark-study-widget-settings': useWidgetSettings,
  'dark-study-study-progress': useStudyProgress,
  'dark-study-peer-schedules': usePeerSchedules,
};
const stores = Object.values(backupStores);
const diskOnlyKeys = BACKUP_KEYS.filter(key =>
  !Object.hasOwn(backupStores, key) && key !== VOICE_KEY && key !== VOICE_CONFIG_KEY && key !== SOUND_EFFECTS_KEY,
);

export async function hydrateBackupStores() {
  await Promise.all(stores.map(store => store.persist.rehydrate()));
  if (stores.some(store => !store.persist.hasHydrated())) throw new Error('部分数据无法重新加载，正在恢复原数据');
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
export async function collectBackup() {
  await flushPendingWrites();
  await Promise.all(stores.filter(store => !store.persist.hasHydrated()).map(store => store.persist.rehydrate()));
  if (stores.some(store => !store.persist.hasHydrated())) throw new Error('数据尚未读取完成，请稍后重试');
  const [diskRecords] = await Promise.all([
    AsyncStorage.multiGet(diskOnlyKeys),
    useWhaleVoice.getState().hydrate(),
    useSoundEffects.getState().hydrate(),
  ]);
  const records = new Map<string, string | null>(diskRecords);
  // Capture live state so a just-changed preference is included even if a write is pending.
  for (const [key, store] of Object.entries(backupStores)) {
    records.set(key, JSON.stringify({ state: store.getState(), version: key === 'dark-study-storage' ? 6 : 0 }));
  }
  records.set(VOICE_KEY, useWhaleVoice.getState().on ? '1' : '0');
  records.set(VOICE_CONFIG_KEY, JSON.stringify(useWhaleVoice.getState().config));
  records.set(SOUND_EFFECTS_KEY, useSoundEffects.getState().on ? '1' : '0');
  return createBackup(BACKUP_KEYS.map(key => [key, records.get(key) ?? null]));
}
export async function restoreBackup(backup: Backup, mode: 'replace' | 'merge') {
  if (useDataSession.getState().restoring) throw new Error('数据恢复正在进行');
  if (useImportTask.getState().status === 'analyzing') throw new Error('请等待当前导入分析完成后再恢复备份');
  const checked = validateBackup(backup);
  useDataSession.setState({ restoring: true });
  aiRequests.setPaused(true);
  try {
    await withPendingWritesSuspended(async () => {
      await recoverInterruptedRestore();
      const keys = BACKUP_KEYS.filter(key => Object.hasOwn(checked.data, key) ||
        (mode === 'replace' && NIGHT_SKY_BACKUP_KEYS.some(nightKey => nightKey === key)));
      const current = await AsyncStorage.multiGet(keys);
      const plan: [string, string | null][] = buildRestorePlan(checked, current, mode);
      if (mode === 'replace') {
        const plannedKeys = new Set(plan.map(([key]) => key));
        for (const key of NIGHT_SKY_BACKUP_KEYS) if (!plannedKeys.has(key)) plan.push([key, null]);
      }
      await commitRestore(plan, hydrateBackupStores, AsyncStorage, current);
      useDataSession.setState(state => ({ revision: state.revision + 1 }));
    });
  } finally { aiRequests.setPaused(false); useDataSession.setState({ restoring: false }); }
}
