import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

import { MAX_BACKUP_JSON_BYTES, parseBackup, type Backup } from './backup';
import { sha256Bytes } from './sha256';

export const MAX_BACKUP_ARCHIVE_BYTES = 64_000_000;
export const MAX_BACKUP_IMAGE_BYTES = 16_000_000;
const MAX_MANIFEST_BYTES = 512_000;
const MAX_IMAGE_REFERENCES = 601;
const DATA_ENTRY = 'backup.json';
const MANIFEST_ENTRY = 'manifest.json';
const FORMAT = 'dark-study-backup-archive';
const IMAGE_PATH = /^images\/([a-f0-9]{64})\.(jpg|png|gif|webp|heic|heif|avif|bmp)$/;

export const CHAT_IMAGE_LISTS = ['messages', 'memory', 'petMessages'] as const;
type ChatImageList = typeof CHAT_IMAGE_LISTS[number];
export type ImageSlot =
  | { slot: 'background' }
  | { slot: ChatImageList; messageId: string };
export type ImageSource = ImageSlot & { uri: string };
export type ArchiveImage = ImageSlot & { path: string };

type StoredImage = { id: string; content: string; role: string; timestamp: number; imageUri?: string };
type ChatData = { state?: Partial<Record<ChatImageList, StoredImage[]>> };
type SettingsData = { state?: { backgroundImage?: string | null; backgroundMode?: string } };

export function backupChatData(value: unknown) {
  return (value as ChatData | undefined)?.state;
}

export function backupSettingsData(value: unknown) {
  return (value as SettingsData | undefined)?.state;
}

function slotKey(slot: ImageSlot) {
  return slot.slot === 'background' ? slot.slot : slot.slot + ':' + slot.messageId;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function startsWith(bytes: Uint8Array, prefix: number[]) {
  return prefix.every((byte, index) => bytes[index] === byte);
}

function asciiAt(bytes: Uint8Array, offset: number, length: number) {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

export function backupImageExtension(bytes: Uint8Array) {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (asciiAt(bytes, 0, 4) === 'GIF8') return 'gif';
  if (asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WEBP') return 'webp';
  if (asciiAt(bytes, 0, 2) === 'BM') return 'bmp';
  if (asciiAt(bytes, 4, 4) === 'ftyp') {
    const brands = asciiAt(bytes, 8, 24).match(/.{4}/g) ?? [];
    if (brands.some(brand => ['avif', 'avis'].includes(brand))) return 'avif';
    if (brands.some(brand => ['heic', 'heix', 'hevc', 'hevx'].includes(brand))) return 'heic';
    if (brands.some(brand => ['mif1', 'msf1'].includes(brand))) return 'heif';
  }
  return null;
}

export function backupImagePath(bytes: Uint8Array): string | null {
  if (!bytes.length || bytes.length > MAX_BACKUP_IMAGE_BYTES) return null;
  const ext = backupImageExtension(bytes);
  return ext ? 'images/' + sha256Bytes(bytes) + '.' + ext : null;
}

export function readImageSources(backup: Backup, background: string | null, chats: ChatData['state']): ImageSource[] {
  const result: ImageSource[] = [];
  const local = (uri?: string | null): uri is string => !!uri && !/^https?:\/\//i.test(uri);
  if (local(background) && backup.data['dark-study-settings']) {
    result.push({ slot: 'background', uri: background });
  }
  const portable = backupChatData(backup.data['dark-study-whale-memory']);
  const primaryIds = new Set(portable?.messages?.map(message => message.id));
  for (const slot of CHAT_IMAGE_LISTS) {
    const retained = new Set(portable?.[slot]?.map(message => message.id));
    const sources = new Map<string, string>();
    for (const message of chats?.[slot]?.slice(-200) ?? []) {
      if (slot === 'petMessages' && primaryIds.has(message.id)) continue;
      if (local(message.imageUri) && retained.has(message.id)) sources.set(message.id, message.imageUri);
    }
    for (const [messageId, uri] of sources) result.push({ slot, messageId, uri });
  }
  return result;
}

export function encodeBackupJson(backup: Backup) {
  const bytes = strToU8(JSON.stringify(backup));
  if (bytes.length > MAX_BACKUP_JSON_BYTES) throw new Error('备份数据超过 20 MB');
  return bytes;
}

export async function prepareBackupArchive(
  backup: Backup,
  sources: readonly ImageSource[],
  readImage: (uri: string) => Promise<Uint8Array>,
) {
  const data = encodeBackupJson(backup);
  const files = new Map<string, Uint8Array>();
  const images: ArchiveImage[] = [];
  const pathsByUri = new Map<string, string | null>();
  let total = data.length;
  const omitted = new Set<string>();
  for (const source of sources) {
    const { uri, ...slot } = source;
    if (slot.slot !== 'background' && (!slot.messageId || slot.messageId.length > 256)) {
      omitted.add(uri);
      continue;
    }
    if (!pathsByUri.has(uri)) {
      try {
        const bytes = await readImage(uri);
        const path = backupImagePath(bytes);
        if (!path || (!files.has(path) && total + bytes.length > MAX_BACKUP_ARCHIVE_BYTES - 1_000_000)) {
          pathsByUri.set(uri, null);
        } else {
          pathsByUri.set(uri, path);
          if (!files.has(path)) {
            total += bytes.length;
            files.set(path, bytes);
          }
        }
      } catch {
        pathsByUri.set(uri, null);
      }
    }
    const path = pathsByUri.get(uri);
    if (path) images.push({ ...slot, path });
    else omitted.add(uri);
  }
  return {
    omitted: omitted.size,
    imageCount: files.size,
    encode() {
      const manifest = strToU8(JSON.stringify({ format: FORMAT, version: 1, dataHash: sha256Bytes(data), images }));
      if (manifest.length > MAX_MANIFEST_BYTES) throw new Error('备份图片清单过大');
      const zip = zipSync({ [DATA_ENTRY]: data, [MANIFEST_ENTRY]: manifest, ...Object.fromEntries(files) }, { level: 0 });
      if (zip.length > MAX_BACKUP_ARCHIVE_BYTES) throw new Error('备份包超过 64 MB');
      return zip;
    },
  };
}

export interface BackupArchive {
  backup: Backup;
  fingerprint: string;
  images: ArchiveImage[];
  files: ReadonlyMap<string, Uint8Array>;
}

export function decodeBackupArchive(bytes: Uint8Array): BackupArchive {
  if (bytes.length > MAX_BACKUP_ARCHIVE_BYTES) throw new Error('备份包超过 64 MB');
  const entries = new Map<string, number>();
  let total = 0;
  let unpacked: Record<string, Uint8Array>;
  try {
    unpacked = unzipSync(bytes, {
      filter({ name, size, originalSize, compression }) {
        const limit = name === DATA_ENTRY ? MAX_BACKUP_JSON_BYTES
          : name === MANIFEST_ENTRY ? MAX_MANIFEST_BYTES
          : IMAGE_PATH.test(name) ? MAX_BACKUP_IMAGE_BYTES : 0;
        total += size;
        if (entries.has(name) || entries.size >= MAX_IMAGE_REFERENCES + 2 || compression !== 0 ||
            size !== originalSize || size <= 0 || size > limit || total > bytes.length) {
          throw new Error('无效 ZIP 条目');
        }
        entries.set(name, size);
        return true;
      },
    });
    for (const [name, size] of entries) if (unpacked[name]?.length !== size) throw new Error('ZIP 文件不完整');
  } catch {
    throw new Error('备份包损坏，或包含不支持的文件');
  }
  const data = unpacked[DATA_ENTRY];
  const manifestBytes = unpacked[MANIFEST_ENTRY];
  if (!data || !manifestBytes) throw new Error('缺少 Dark Study 备份文件');
  let manifest: unknown;
  try {
    manifest = JSON.parse(strFromU8(manifestBytes));
  } catch {
    throw new Error('备份图片清单损坏');
  }
  if (!isObject(manifest) || manifest.format !== FORMAT || manifest.version !== 1) {
    throw new Error('备份包版本不兼容');
  }
  if (manifest.dataHash !== sha256Bytes(data)) throw new Error('备份数据校验失败');
  const backup = parseBackup(strFromU8(data));
  if (!Array.isArray(manifest.images) || manifest.images.length > MAX_IMAGE_REFERENCES) {
    throw new Error('备份图片清单无效');
  }

  const files = new Map<string, Uint8Array>();
  const images: ArchiveImage[] = [];
  const usedSlots = new Set<string>();
  const chats = backupChatData(backup.data['dark-study-whale-memory']);
  for (const row of manifest.images) {
    if (!isObject(row) || typeof row.path !== 'string' || !IMAGE_PATH.test(row.path)) {
      throw new Error('备份图片路径无效');
    }
    let slot: ImageSlot;
    if (row.slot === 'background' && backup.data['dark-study-settings']) {
      slot = { slot: 'background' };
    } else if (typeof row.messageId === 'string' && row.messageId.length <= 256 &&
        CHAT_IMAGE_LISTS.some(list => list === row.slot) &&
        chats?.[row.slot as ChatImageList]?.some(message => message.id === row.messageId)) {
      slot = { slot: row.slot as ChatImageList, messageId: row.messageId };
    } else {
      throw new Error('备份图片缺少对应的数据');
    }
    const key = slotKey(slot);
    if (usedSlots.has(key)) throw new Error('备份图片清单包含重复记录');
    usedSlots.add(key);
    if (!files.has(row.path)) {
      const image = unpacked[row.path];
      if (!image || backupImagePath(image) !== row.path) throw new Error('备份图片校验失败');
      files.set(row.path, image);
    }
    images.push({ ...slot, path: row.path });
  }
  if (files.size + 2 !== entries.size) throw new Error('备份包包含多余文件');
  return { backup, fingerprint: sha256Bytes(manifestBytes), images, files };
}
