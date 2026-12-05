const assert = require('node:assert/strict');
const { strToU8, strFromU8, zipSync, unzipSync } = require('fflate');
const createLoader = require('./load-project-ts.cjs');

const binaryFiles = new Map();
const disk = new Map();
const credentials = new Map();
const platform = { OS: 'android' };
let selection;
let failWrite = false;
let failCommit = false;
let directoryAllowed = true;
let shareResult = 'dismissedAction';
const storage = {
  getItem: async key => disk.get(key) ?? null,
  setItem: async (key, value) => { disk.set(key, value); },
  removeItem: async key => { disk.delete(key); },
  multiGet: async keys => keys.map(key => [key, disk.get(key) ?? null]),
  multiSet: async rows => {
    for (const [key, value] of rows) {
      disk.set(key, value);
      if (failCommit) {
        failCommit = false;
        throw new Error('interrupted after write');
      }
    }
  },
  multiRemove: async keys => keys.forEach(key => disk.delete(key)),
};

class MockFile {
  constructor(base, name) {
    this.uri = name ? (base.uri ?? base) + '/' + name : base;
    this.name = this.uri.split('/').at(-1);
  }
  get exists() { return binaryFiles.has(this.uri); }
  get size() { return binaryFiles.get(this.uri)?.length ?? 0; }
  create() { binaryFiles.set(this.uri, new Uint8Array()); }
  delete() { binaryFiles.delete(this.uri); }
  async bytes() { return binaryFiles.get(this.uri); }
  async write(bytes) {
    await Promise.resolve();
    if (failWrite) throw new Error('file provider refused write');
    binaryFiles.set(this.uri, bytes);
  }
  async move(target) {
    binaryFiles.set(target.uri, binaryFiles.get(this.uri));
    binaryFiles.delete(this.uri);
    this.uri = target.uri;
  }
  async copy(target) { binaryFiles.set(target.uri, binaryFiles.get(this.uri)); }
  async digest() { return load('src/utils/sha256.ts').sha256Bytes(binaryFiles.get(this.uri)); }
}

class MockDirectory {
  constructor(base, name) { this.uri = name ? base + '/' + name : base; }
  create() {}
  createFile(name) {
    const file = new MockFile(this, name);
    file.create();
    return file;
  }
}

const load = createLoader({
  '@react-native-async-storage/async-storage': storage,
  'react-native': {
    Platform: platform,
    Share: {
      dismissedAction: 'dismissedAction',
      async share({ url }) {
        assert(binaryFiles.get(url)?.length, 'sharing waits for the file write');
        return { action: shareResult };
      },
    },
  },
  'expo-secure-store': {
    isAvailableAsync: async () => true,
    getItemAsync: async key => credentials.get(key) ?? null,
    setItemAsync: async (key, value) => { credentials.set(key, value); },
    deleteItemAsync: async key => { credentials.delete(key); },
  },
  'expo-document-picker': { getDocumentAsync: async () => selection },
  'expo-file-system': { File: MockFile, Directory: MockDirectory, Paths: { document: 'file:///app', cache: 'file:///cache' } },
  'expo-file-system/legacy': {
    StorageAccessFramework: {
      requestDirectoryPermissionsAsync: async () => ({ granted: directoryAllowed, directoryUri: 'content://external/tree/backups' }),
    },
  },
});

const { createBackup, parseBackup } = load('src/utils/backup.ts');
const { saveBackupFile, pickBackupFile } = load('src/services/backupFiles.ts');
const { readLocalBackupImage, persistPickedWallpaper } = load('src/services/backupMedia.ts');
const { collectBackupSnapshot, hydrateBackupStores, restoreBackup } = load('src/services/backupStorage.ts');
const { prepareBackupArchive, decodeBackupArchive, encodeBackupJson, readImageSources } = load('src/utils/backupArchive.ts');
const settingsKey = 'dark-study-settings';
const chatKey = 'dark-study-whale-memory';
const imageUri = 'file:///cache/source.png';
const image = new Uint8Array(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ZkAAAAASUVORK5CYII=',
  'base64',
));
const row = (id, imageUri) => ({ id, imageUri, timestamp: 10, role: 'user', content: '图' });
const remoteImage = 'https://example.test/picture.png';

async function run() {
  binaryFiles.set(imageUri, image);
  const lasting = await persistPickedWallpaper(imageUri);
  assert(lasting.startsWith('file:///app/wallpaper-images/'));
  binaryFiles.delete(imageUri);
  assert.deepEqual(await readLocalBackupImage(lasting), image);

  const messages = [
    row('local', lasting),
    row('remote', remoteImage),
    row('missing', 'file:///cache/missing.jpg'),
  ];
  disk.set(settingsKey, JSON.stringify({ version: 0, state: { backgroundImage: lasting, backgroundMode: 'image' } }));
  disk.set(chatKey, JSON.stringify({ version: 0, state: { messages, petMessages: [], memory: [], facts: [] } }));
  await hydrateBackupStores();
  const { backup, images } = await collectBackupSnapshot(true);
  const portableMessages = backup.data[chatKey].state.messages;
  assert(!Object.hasOwn(backup.data[settingsKey].state, 'backgroundImage'));
  assert(!portableMessages.find(message => message.id === 'local').imageUri);
  assert.equal(portableMessages.find(message => message.id === 'remote').imageUri, remoteImage);

  const fetched = [];
  const prepared = await prepareBackupArchive(backup, images, uri => {
    fetched.push(uri);
    return readLocalBackupImage(uri);
  });
  assert.deepEqual(new Set(fetched), new Set([lasting, 'file:///cache/missing.jpg']));
  assert.equal(prepared.omitted, 1, 'duplicate references to a missing image count once');
  assert.equal(prepared.imageCount, 1, 'the background and chat image share one binary entry');
  const zip = prepared.encode();
  const archive = decodeBackupArchive(zip);
  assert.deepEqual(archive.backup, backup);
  assert.deepEqual([...archive.files.values()], [image]);
  assert(archive.images.some(image => image.slot === 'background'));
  assert(archive.images.some(image => image.messageId === 'local'));
  assert(readImageSources(backup, null, { messages }).every(source => !source.uri.startsWith('https:')));

  const rawZip = unzipSync(zip);
  assert.throws(() => decodeBackupArchive(zip.subarray(0, zip.length - 1)), /损坏/);
  assert.throws(() => decodeBackupArchive(zipSync({ ...rawZip, '../other': image }, { level: 0 })), /损坏/);
  assert.throws(() => decodeBackupArchive(zipSync(rawZip, { level: 6 })), /损坏/);
  assert.throws(() => decodeBackupArchive(zipSync({
    ...rawZip,
    'backup.json': strToU8('{}'),
  }, { level: 0 })), /数据校验/);
  const imagePath = [...archive.files.keys()][0];
  assert.throws(() => decodeBackupArchive(zipSync({
    ...rawZip,
    [imagePath]: image.map(byte => byte + 1),
  }, { level: 0 })), /图片校验/);
  const manifest = JSON.parse(strFromU8(rawZip['manifest.json']));
  manifest.version = 99;
  assert.throws(() => decodeBackupArchive(zipSync({
    ...rawZip,
    'manifest.json': strToU8(JSON.stringify(manifest)),
  }, { level: 0 })), /版本/);

  const jsonCopy = 'file:///cache/previous.sync-v2.json';
  binaryFiles.set(jsonCopy, strToU8('\uFEFF' + JSON.stringify(backup)));
  selection = { canceled: false, assets: [{ name: 'previous.sync-v2.json', uri: jsonCopy }] };
  assert.deepEqual((await pickBackupFile()).backup, parseBackup(JSON.stringify(backup)));
  assert(!binaryFiles.has(jsonCopy));
  selection = { canceled: true, assets: null };
  assert.equal(await pickBackupFile(), null);
  const oversized = 'file:///cache/oversized.zip';
  selection = { canceled: false, assets: [{ name: 'oversized.zip', uri: oversized, size: 64_000_001 }] };
  await assert.rejects(pickBackupFile(), /64 MB/);

  const chosenZip = 'file:///cache/chosen.zip';
  binaryFiles.set(chosenZip, zip);
  selection = { canceled: false, assets: [{ name: 'chosen.zip', uri: chosenZip }] };
  const picked = await pickBackupFile();
  assert.equal(picked.name, 'chosen.zip');
  assert.equal(picked.imageCount, 1);

  const before = new Map(disk);
  failCommit = true;
  await assert.rejects(restoreBackup(picked.backup, 'replace', picked.loadArchive), /interrupted after write/);
  assert.deepEqual(disk, before);
  assert(![...binaryFiles.keys()].some(uri => uri.includes('restored-backup-images')));
  await restoreBackup(picked.backup, 'merge', picked.loadArchive);
  assert.equal(JSON.parse(disk.get(settingsKey)).state.backgroundImage, lasting);
  assert(![...binaryFiles.keys()].some(uri => uri.includes('restored-backup-images')));
  await restoreBackup(picked.backup, 'replace', picked.loadArchive);
  const restored = JSON.parse(disk.get(settingsKey)).state.backgroundImage;
  assert(restored.startsWith('file:///app/restored-backup-images/'));
  assert.deepEqual(binaryFiles.get(restored), image);
  const restoredChat = JSON.parse(disk.get(chatKey)).state.messages;
  assert.equal(restoredChat.find(message => message.id === 'remote').imageUri, remoteImage);
  assert.equal(restoredChat.find(message => message.id === 'local').imageUri, restored);
  await hydrateBackupStores();
  assert.equal(load('src/store/useSettings.ts').useSettings.getState().backgroundImage, restored);
  assert.equal(load('src/store/useWhaleMemory.ts').useWhaleMemory.getState().messages.find(message => message.id === 'local').imageUri, restored);
  assert.equal((await collectBackupSnapshot(true)).images.find(image => image.slot === 'background').uri, restored);
  picked.dispose();
  assert(!binaryFiles.has(chosenZip));

  const json = encodeBackupJson(createBackup([['dark-study-whale-voice', '1']]));
  directoryAllowed = false;
  assert.equal((await saveBackupFile(backup, json, 'json')).status, 'cancelled');
  directoryAllowed = true;
  failWrite = true;
  await assert.rejects(saveBackupFile(backup, zip, 'zip'), /无法保存/);
  assert(![...binaryFiles.keys()].some(uri => uri.startsWith('content:')));
  failWrite = false;
  const exported = await saveBackupFile(backup, zip, 'zip');
  assert.equal(exported.status, 'saved');
  assert.deepEqual(binaryFiles.get('content://external/tree/backups/' + exported.name), zip);
  platform.OS = 'ios';
  assert.equal((await saveBackupFile(backup, zip, 'zip')).status, 'cancelled');
  shareResult = 'sharedAction';
  assert.equal((await saveBackupFile(backup, zip, 'zip')).status, 'shared');

  platform.OS = 'web';
  let webSelection = null;
  global.document = {
    body: { appendChild() {} },
    createElement() {
      const listeners = new Map();
      return {
        style: {},
        files: webSelection ? [webSelection] : [],
        addEventListener(name, fn) { listeners.set(name, fn); },
        remove() {},
        click() { listeners.get(webSelection ? 'change' : 'cancel')?.(); },
      };
    },
  };
  assert.equal(await pickBackupFile(), null);
  webSelection = { name: 'web.zip', size: zip.length, arrayBuffer: async () => zip.buffer };
  const webBackup = await pickBackupFile();
  assert.equal(webBackup.imageCount, 1);
  assert.equal(webBackup.loadArchive, undefined);
  assert.deepEqual(webBackup.backup, archive.backup);
  assert.equal((await saveBackupFile(backup, json, 'json')).status, 'download');
  delete global.document;

  platform.OS = 'android';
  disk.set('dark-study-webdav-settings', '{}');
  credentials.set('dark-study.webdav-password', 'retired');
  credentials.set('other-api-credential', 'active');
  await load('src/services/removeLegacyCloudBackup.ts').removeLegacyCloudBackup();
  assert(!disk.has('dark-study-webdav-settings'));
  assert(!credentials.has('dark-study.webdav-password'));
  assert.equal(credentials.get('other-api-credential'), 'active');
  console.log('PASS: offline image backup, legacy files, corrupt ZIP rejection, mobile save paths, rollback, rehydration and cloud preference retirement');
}

run().catch(error => { console.error(error); process.exitCode = 1; });
