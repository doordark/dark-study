import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import type { BackupKey } from '@/utils/backup';
import {
  backupChatData,
  backupSettingsData,
  MAX_BACKUP_IMAGE_BYTES,
  type BackupArchive,
} from '@/utils/backupArchive';

export async function readLocalBackupImage(uri: string): Promise<Uint8Array> {
  if (!/^(file|content):\/\//.test(uri)) throw new Error('无法读取本机图片');
  const file = new File(uri);
  if (!file.exists || file.size <= 0 || file.size > MAX_BACKUP_IMAGE_BYTES) {
    throw new Error('图片不可读或超过 16 MB');
  }
  return file.bytes();
}

let pendingSequence = 0;
async function writeManagedImage(directory: Directory, path: string, bytes: Uint8Array, created: File[]) {
  const name = path.slice('images/'.length);
  const target = new File(directory, name);
  const alreadyExists = target.exists;
  if (alreadyExists && target.size === bytes.length) {
    const digest = await target.digest('SHA-256');
    if (name.startsWith(digest.toLowerCase() + '.')) return target.uri;
  }
  const temp = new File(directory, 'pending-' + Date.now() + '-' + pendingSequence++);
  temp.create();
  try {
    await temp.write(bytes);
    await temp.move(target, { overwrite: true });
  } catch (error) {
    deleteFile(temp);
    throw error;
  }
  if (!alreadyExists) created.push(target);
  return target.uri;
}

export function deleteFile(file: File) {
  try {
    if (file.exists) file.delete();
  } catch {
    // Temporary files and unused assets can remain when the provider is unavailable.
  }
}

export async function persistPickedWallpaper(uri: string): Promise<string> {
  if (Platform.OS === 'web') return uri;
  const source = new File(uri);
  const directory = new Directory(Paths.document, 'wallpaper-images');
  directory.create({ idempotent: true, intermediates: true });
  const extension = /\.[a-z\d]{1,8}$/i.exec(source.name)?.[0] ?? '.img';
  const target = new File(directory, 'wallpaper-' + Date.now() + '-' + pendingSequence++ + extension);
  try {
    await source.copy(target);
  } catch (error) {
    deleteFile(target);
    throw error;
  }
  return target.uri;
}

function readStoredRecord(raw: string | null | undefined): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

const SETTINGS: BackupKey = 'dark-study-settings';
const CHAT: BackupKey = 'dark-study-whale-memory';

export async function stageBackupImages(
  archive: BackupArchive,
  plan: [string, string][],
  current: readonly (readonly [string, string | null])[],
  mode: 'merge' | 'replace',
): Promise<() => void> {
  const existing = new Map(current);
  const settingsRow = plan.find(([key]) => key === SETTINGS);
  const chatRow = plan.find(([key]) => key === CHAT);
  const settingsRecord: unknown = settingsRow && JSON.parse(settingsRow[1]);
  const chatRecord: unknown = chatRow && JSON.parse(chatRow[1]);
  const settings = backupSettingsData(settingsRecord);
  const chats = backupChatData(chatRecord);
  const localSettings = backupSettingsData(readStoredRecord(existing.get(SETTINGS)));
  const localChats = backupChatData(readStoredRecord(existing.get(CHAT)));
  const localMemoryIds = new Set(localChats?.memory?.map(message => message.id));
  const localChatIds = new Set([
    ...(localChats?.messages ?? []).map(message => message.id),
    ...(localChats?.petMessages ?? []).map(message => message.id),
  ]);
  const primaryIds = new Set(chats?.messages?.map(message => message.id));
  const created: File[] = [];
  const cleanup = () => created.forEach(deleteFile);
  let directory: Directory | undefined;
  const locations = new Map<string, string>();
  const persist = async (path: string) => {
    const saved = locations.get(path);
    if (saved) return saved;
    const bytes = archive.files.get(path);
    if (!bytes) throw new Error('备份中缺少图片文件');
    if (!directory) {
      directory = new Directory(Paths.document, 'restored-backup-images');
      directory.create({ idempotent: true, intermediates: true });
    }
    const uri = await writeManagedImage(directory, path, bytes, created);
    locations.set(path, uri);
    return uri;
  };

  try {
    for (const image of archive.images) {
      if (image.slot === 'background') {
        if (settings && (mode === 'replace' || !localSettings?.backgroundImage)) {
          settings.backgroundImage = await persist(image.path);
        }
        continue;
      }
      if (image.slot === 'petMessages' && primaryIds.has(image.messageId)) continue;
      const currentIds = image.slot === 'memory' ? localMemoryIds : localChatIds;
      if (mode === 'merge' && currentIds.has(image.messageId)) continue;
      const message = chats?.[image.slot]?.find(row => row.id === image.messageId);
      if (message) message.imageUri = await persist(image.path);
    }
    if (settingsRow) settingsRow[1] = JSON.stringify(settingsRecord);
    if (chatRow) chatRow[1] = JSON.stringify(chatRecord);
  } catch (error) {
    cleanup();
    throw error;
  }
  return cleanup;
}
