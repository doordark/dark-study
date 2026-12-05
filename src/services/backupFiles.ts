import { Platform, Share } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { StorageAccessFramework } from 'expo-file-system/legacy';
import { strFromU8 } from 'fflate';

import { MAX_BACKUP_JSON_BYTES, parseBackup, type Backup } from '@/utils/backup';
import {
  decodeBackupArchive,
  MAX_BACKUP_ARCHIVE_BYTES,
  type BackupArchive,
} from '@/utils/backupArchive';
import { deleteFile } from './backupMedia';

type ExportResult = { status: 'saved' | 'download' | 'shared' | 'cancelled'; name: string };

export async function saveBackupFile(backup: Backup, bytes: Uint8Array<ArrayBuffer>, format: 'zip' | 'json'): Promise<ExportResult> {
  const type = format === 'zip' ? 'application/zip' : 'application/json';
  const date = new Date(backup.createdAt).toISOString().replace(/[:.]/g, '-');
  const name = 'DarkStudy-' + date + '.' + format;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    document.body.appendChild(anchor);
    try {
      anchor.click();
    } finally {
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return { status: 'download', name };
  }
  if (Platform.OS === 'android') {
    const permission = await StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!permission.granted) return { status: 'cancelled', name };
    let file: File | undefined;
    try {
      file = new Directory(permission.directoryUri).createFile(name, type);
      await file.write(bytes);
    } catch {
      if (file) deleteFile(file);
      throw new Error('无法保存备份，请检查文件夹权限和剩余存储空间。');
    }
    return { status: 'saved', name };
  }

  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  try {
    await file.write(bytes);
    // The result identifies dismissal. iOS decides where to send or save the file.
    const result = await Share.share({ url: file.uri }, { subject: 'Dark Study 数据备份' });
    return { status: result.action === Share.dismissedAction ? 'cancelled' : 'shared', name };
  } finally {
    deleteFile(file);
  }
}

export interface SelectedBackup {
  backup: Backup;
  name: string;
  bytes: number;
  imageCount: number;
  loadArchive?: () => Promise<BackupArchive>;
  dispose?: () => void;
}

function selectWebBackup(): Promise<globalThis.File | null> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.zip,.json,application/zip,application/json,text/plain';
    input.style.display = 'none';
    function finish(file: globalThis.File | null) {
      input.remove();
      resolve(file);
    }
    input.addEventListener('change', () => finish(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => finish(null), { once: true });
    document.body.appendChild(input);
    input.click();
  });
}

async function readBackupFile(
  name: string,
  size: number,
  read: () => Promise<Uint8Array>,
  dispose?: () => void,
): Promise<SelectedBackup> {
  try {
    if (size > MAX_BACKUP_ARCHIVE_BYTES) throw new Error('备份文件超过 64 MB');
    const bytes = await read();
    if (!bytes.length) throw new Error('备份文件为空');
    if (bytes.length > MAX_BACKUP_ARCHIVE_BYTES) throw new Error('备份文件超过 64 MB');
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
      if (bytes.length > MAX_BACKUP_JSON_BYTES) throw new Error('JSON 备份超过 20 MB');
      const backup = parseBackup(strFromU8(bytes));
      dispose?.();
      return { backup, name, bytes: bytes.length, imageCount: 0 };
    }

    const { backup, files, fingerprint } = decodeBackupArchive(bytes);
    if (!files.size || !dispose) {
      dispose?.();
      return { backup, name, bytes: bytes.length, imageCount: files.size };
    }
    return {
      backup,
      name,
      bytes: bytes.length,
      imageCount: files.size,
      async loadArchive() {
        const archive = decodeBackupArchive(await read());
        if (archive.fingerprint !== fingerprint) throw new Error('备份文件已发生变化，请重新选择');
        return archive;
      },
      dispose,
    };
  } catch (error) {
    dispose?.();
    throw error;
  }
}

export async function pickBackupFile(): Promise<SelectedBackup | null> {
  if (Platform.OS === 'web') {
    const file = await selectWebBackup();
    return file && readBackupFile(file.name, file.size, async () => new Uint8Array(await file.arrayBuffer()));
  }

  // Some providers report ZIP and JSON with generic or empty MIME types.
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (result.canceled || !result.assets.length) return null;
  const asset = result.assets[0];
  const file = new File(asset.uri);
  return readBackupFile(asset.name, asset.size ?? 0, async () => {
    const size = file.size;
    if (size > MAX_BACKUP_ARCHIVE_BYTES) throw new Error('备份文件超过 64 MB');
    if (size <= 0) throw new Error('备份文件为空或已无法读取');
    return file.bytes();
  }, () => deleteFile(file));
}
