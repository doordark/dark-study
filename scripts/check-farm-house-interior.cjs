/* global __dirname */
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const { PNG } = require('pngjs');

const root = path.resolve(__dirname, '..');
const cache = new Map();

function load(relative) {
  const filename = path.resolve(root, relative);
  if (cache.has(filename)) return cache.get(filename).exports;
  const m = new Module(filename, module);
  cache.set(filename, m);
  m.require = name => {
    if (name === '@/services/farmChat') {
      return { farmChat: async () => { throw new Error('mock-disabled'); }, FarmChatError: class extends Error {} };
    }
    if (name === '@/store/useWhalePet') return {};
    if (name.startsWith('@/')) return load('src/' + name.slice(2) + '.ts');
    if (name.startsWith('.')) return load(path.relative(root, path.resolve(path.dirname(filename), name + '.ts')));
    return require(name);
  };
  m._compile(
    ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText,
    filename,
  );
  return m.exports;
}

const visitors = load('src/utils/farmVisitors.ts');
const sleep = load('src/utils/farmSleep.ts');
const houseMap = load('src/constants/farmHouseMap.ts');
const houseNav = load('src/utils/farmHouseNavigation.ts');
const houseStateMod = load('src/utils/farmHouseState.ts');
const presenceMod = load('src/utils/farmWorldPresence.ts');
const life = load('src/utils/farmLife.ts');
const memory = load('src/utils/farmMemory.ts');
const groupChat = load('src/utils/farmGroupChat.ts');
const ambientTalk = load('src/utils/farmAmbientTalk.ts');

const baseAt = new Date(2026, 10, 26, 22, 15).getTime();

// 1. Graded sleep deprivation decay & recovery (no 48h lock)
const vBase = visitors.emptyVisitorState();
const mildHorror = visitors.computeHorrorSleepDeprivation({
  triggeredAt: baseAt,
  banishedAt: baseAt + 120_000,
  day: 4,
});
assert.equal(mildHorror.sleepDeprivedSeverity, 'mild', 'banish <= 3 min triggers mild deprivation');
const mildState = { ...vBase, ...mildHorror };
const mildNow = visitors.resolveSleepDeprivationStatus(mildState, baseAt + 130_000, 4);
assert.equal(mildNow.active, true);
assert.equal(mildNow.severity, 'mild');
assert.ok(mildNow.remainingMs > 0 && mildNow.remainingMs <= 3 * 3_600_000);
assert.equal(
  visitors.resolveSleepDeprivationStatus(mildState, baseAt + 4 * 3_600_000, 5).active,
  false,
  'mild deprivation naturally clears within ~3h',
);

const severeHorror = visitors.computeHorrorSleepDeprivation({
  triggeredAt: baseAt,
  banishedAt: baseAt + 6 * 60_000,
  day: 4,
});
assert.equal(severeHorror.sleepDeprivedSeverity, 'severe', 'banish > 3 min triggers severe deprivation');
const severeState = { ...vBase, ...severeHorror };
assert.equal(visitors.resolveSleepDeprivationStatus(severeState, baseAt + 7 * 60_000, 4).severity, 'severe');
assert.equal(
  visitors.resolveSleepDeprivationStatus(severeState, baseAt + 7 * 60_000, 6).active,
  false,
  'day + 2 never locks across 48 hours',
);
assert.equal(
  visitors.resolveSleepDeprivationStatus(severeState, baseAt + 7 * 60_000, 4, 80).active,
  false,
  'resident with energy >= 78 recovers immediately',
);

const afterMealSevere = visitors.applySleepDeprivationRecovery(severeState, 'meal', baseAt + 10 * 60_000);
assert.ok(afterMealSevere.sleepDeprivedUntil < severeState.sleepDeprivedUntil, 'meal shortens severe deprivation');
const afterNapMild = visitors.applySleepDeprivationRecovery(mildState, 'nap', baseAt + 10 * 60_000);
assert.equal(visitors.resolveSleepDeprivationStatus(afterNapMild, baseAt + 10 * 60_000, 4).active, false, 'nap clears mild deprivation');
const afterSoupSevere = visitors.applySleepDeprivationRecovery(severeState, 'soup', baseAt + 10 * 60_000);
assert.equal(visitors.resolveSleepDeprivationStatus(afterSoupSevere, baseAt + 10 * 60_000, 4).active, false, 'soup clears severe deprivation');
const afterFullSleep = visitors.applySleepDeprivationRecovery(severeState, 'full_sleep', baseAt + 10 * 60_000);
assert.equal(visitors.resolveSleepDeprivationStatus(afterFullSleep, baseAt + 10 * 60_000, 4).active, false, 'full_sleep clears severe deprivation');

// 2. Night event vs bed mutual exclusion & single-presence across meals/yard feast/rain/night
function assertSinglePresence(presence, label) {
  const indoor = [];
  const outdoor = [];
  for (const id of life.RESIDENT_IDS) {
    const p = presence[id];
    assert.ok(p, `${label}: missing presence for ${id}`);
    assert.ok(p.location === 'indoor' || p.location === 'outdoor', `${label}: invalid location for ${id}`);
    if (p.location === 'indoor') {
      indoor.push(id);
      assert.ok(p.houseZone, `${label}: indoor ${id} must have houseZone`);
      assert.ok(p.indoorAction, `${label}: indoor ${id} must have indoorAction`);
    } else {
      outdoor.push(id);
      assert.equal(p.sleeping, false, `${label}: outdoor ${id} must NEVER have sleeping=true`);
      assert.ok(p.outdoorWaypoint, `${label}: outdoor ${id} must have outdoorWaypoint`);
    }
  }
  assert.equal(indoor.length + outdoor.length, life.RESIDENT_IDS.length, `${label}: every resident accounted for once`);
  assert.equal(new Set([...indoor, ...outdoor]).size, life.RESIDENT_IDS.length, `${label}: disjoint sets`);
  return { indoor, outdoor };
}

const houseInit = houseStateMod.emptyHouseState(4);

// 2a. Breakfast / lunch / dinner -> 5 humans indoor dining
for (const [h, m, expectedKind] of [[7, 45, 'breakfast'], [12, 15, 'lunch'], [18, 30, 'dinner']]) {
  const mealWin = presenceMod.resolveMealWindow(h, m, 4);
  assert.equal(mealWin.active, true);
  assert.equal(mealWin.kind, expectedKind);
  const pMeal = presenceMod.computeFarmWorldPresence({
    now: baseAt, day: 4, hour: h, minute: m, period: h === 18 ? 'evening' : 'noon',
    weather: 'clear', rainbow: false, night: false, houseState: houseInit,
  });
  assertSinglePresence(pMeal, `meal-${expectedKind}`);
  for (const hid of ['door', 'gu', 'xiaoba', 'yujie', 'weigang']) {
    assert.equal(pMeal[hid].location, 'indoor', `${hid} eats indoors during ${expectedKind}`);
    assert.equal(pMeal[hid].houseZone, 'dining');
    assert.equal(pMeal[hid].indoorAction, 'eat_meal');
  }
  const summaryMeal = presenceMod.summarizeWorldPresence(pMeal, houseInit);
  assert.ok(summaryMeal.porchBadgeText.includes('围桌吃饭'), `porch badge reflects meal: ${summaryMeal.porchBadgeText}`);
}

// 2b. Yard feast overrides meal, rain, and night sleep
const feastHouse = houseStateMod.triggerYardFeast(houseInit, baseAt);
const pFeast = presenceMod.computeFarmWorldPresence({
  now: baseAt + 1000, day: 4, hour: 22, minute: 30, period: 'night',
  weather: 'rain', rainbow: false, night: true, houseState: feastHouse,
});
const feastSets = assertSinglePresence(pFeast, 'yard-feast');
assert.equal(feastSets.indoor.length, 0, 'nobody stays indoors during active yard feast');
assert.equal(feastSets.outdoor.length, life.RESIDENT_IDS.length);

// 2c. Rain shelter (daytime)
const pRain = presenceMod.computeFarmWorldPresence({
  now: baseAt, day: 4, hour: 14, minute: 0, period: 'noon',
  weather: 'rain', rainbow: false, night: false, houseState: houseInit,
});
assertSinglePresence(pRain, 'day-rain');
for (const hid of ['door', 'gu', 'xiaoba', 'yujie']) {
  assert.equal(pRain[hid].location, 'indoor', `${hid} shelters indoors during rain`);
}

// 2d. Night event vs bed mutual exclusion
const directNightSleep = sleep.computeSleepingResidents({
  night: true, day: 4, wokenIds: [], hour: 22, minute: 30,
  activeEventParticipants: ['yujie', 'xiaoba'],
  busyResidentIds: ['door'],
});
assert.ok(!directNightSleep.sleeping.includes('yujie') && !directNightSleep.sleeping.includes('xiaoba') && !directNightSleep.sleeping.includes('door'));
const pNightWithEvent = presenceMod.computeFarmWorldPresence({
  now: baseAt, day: 4, hour: 22, minute: 30, period: 'night',
  weather: 'clear', rainbow: false, night: true,
  activeEventParticipants: ['yujie', 'xiaoba'],
  activeEventHotspot: 'plaza',
  activeEventTitle: '深夜萤火虫',
  busyResidentIds: ['door'],
  houseState: houseInit,
});
assertSinglePresence(pNightWithEvent, 'night-with-event');
assert.equal(pNightWithEvent.yujie.location, 'outdoor');
assert.equal(pNightWithEvent.yujie.sleeping, false);
assert.equal(pNightWithEvent.xiaoba.location, 'outdoor');
assert.equal(pNightWithEvent.xiaoba.sleeping, false);
assert.equal(pNightWithEvent.door.location, 'outdoor');
assert.equal(pNightWithEvent.door.sleeping, false);

// 3. House navigation connectivity & route verification
const wpIds = Object.keys(houseMap.HOUSE_WAYPOINTS);
const visitedWp = new Set(['entryMat']);
const queue = ['entryMat'];
while (queue.length > 0) {
  const cur = queue.shift();
  for (const nb of houseMap.HOUSE_WAYPOINTS[cur].neighbors) {
    assert.ok(houseMap.HOUSE_WAYPOINTS[nb], `invalid neighbor ${nb} on ${cur}`);
    if (!visitedWp.has(nb)) {
      visitedWp.add(nb);
      queue.push(nb);
    }
  }
}
assert.equal(visitedWp.size, wpIds.length, 'all house waypoints form a single connected graph');

for (const targetWp of ['masterBed', 'xiaobaBed', 'yujieBed', 'weigangBed', 'livingTV', 'diningNorth', 'diningSouth', 'kitchenStove', 'frontDoor']) {
  const dest = houseMap.HOUSE_WAYPOINTS[targetWp];
  const route = houseNav.planHouseRoute(houseMap.HOUSE_PLAYER_START, dest);
  assert.ok(route.length > 0, `player can navigate from entry to ${targetWp}`);
  let prev = houseMap.HOUSE_PLAYER_START;
  for (const pt of route) {
    assert.ok(houseNav.houseSegmentClear(prev, pt), `segment to ${targetWp} must not cross walls/furniture`);
    prev = pt;
  }
}

// 4. Yujie 5-cloth tidy & re-drop loop
let hState = houseStateMod.emptyHouseState(1);
assert.equal(hState.yujieClutter.items.length, 5, 'starts with 5 clutter items');
for (const itemId of [...houseMap.YUJIE_CLUTTER_IDS]) {
  hState = houseStateMod.removeYujieClutterItem(hState, itemId, baseAt);
}
assert.equal(hState.yujieClutter.items.length, 0, 'all 5 items removed sequentially');
assert.equal(hState.yujieClutter.tidyCount, 5);
const redropped = houseStateMod.syncDailyYujieClutter(hState, 2);
assert.ok(redropped.yujieClutter.items.length >= 1 && redropped.yujieClutter.items.length <= 2, 'next day re-drops 1-2 clutter items');
assert.equal(redropped.yujieClutter.lastDropDay, 2);
assert.deepEqual(houseStateMod.syncDailyYujieClutter(redropped, 2).yujieClutter.items, redropped.yujieClutter.items, 'same-day sync is idempotent');

// 5. AI scene awareness & lazy mount guard
const mems = memory.restoreFarmMemories(null, baseAt);
const grpMsgs = groupChat.buildGroupChatMessages({
  text: '大家在干嘛呢？',
  members: ['door', 'gu', 'yujie'],
  responders: ['gu', 'yujie'],
  memories: mems,
  recentMessages: [],
  scene: { day: 4, season: '春', growing: 2, ripe: 1, night: false, weather: 'clear', rainbow: false, period: 'noon' },
  worldPresence: pRain,
  houseState: hState,
  sleepStatus: mildNow,
  at: baseAt,
});
assert.ok(grpMsgs[0].content.includes('山谷农情早晚报'), 'group prompt includes live TV channel');
assert.ok(grpMsgs[0].content.includes('轻度困倦'), 'group prompt includes graded sleep severity');
const ambTalk = ambientTalk.ambientConversation(['yujie', 'xiaoba'], [], 'houseDoor houseDoor', false, 0.05, 'clear', false, {
  yujieClutterCount: 5,
  sleepSeverity: 'severe',
});
assert.ok(ambTalk.length >= 4);

const sheetsHostSrc = fs.readFileSync(path.join(root, 'src/components/farm/FarmSheetsHost.tsx'), 'utf8');
assert.ok(sheetsHostSrc.includes('houseOpen ?'), 'FarmSheetsHost preserves houseOpen ? lazy mount');

// 6. Compressed WebP photos, floorplans, PNG-8 atlases, 1px borders & calibration alignment
const houseDir = path.join(root, 'assets/images/farm-house');
for (const photo of ['photo-yujie.webp', 'photo-xiaoba.webp', 'photo-weigang.webp']) {
  const full = path.join(houseDir, photo);
  assert.ok(fs.existsSync(full), `missing photo ${photo}`);
  const buf = fs.readFileSync(full);
  assert.ok(buf.length > 1024 && buf.length <= 60 * 1024, `${photo} size ${buf.length} must be <= 60KB`);
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
}
for (const fp of ['house-floorplan-day.webp', 'house-floorplan-night.webp']) {
  const full = path.join(houseDir, fp);
  assert.ok(fs.existsSync(full), `missing floorplan ${fp}`);
  const buf = fs.readFileSync(full);
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
}

const cal = JSON.parse(fs.readFileSync(path.join(houseDir, 'house-layout-calibration.json'), 'utf8'));
assert.equal(cal.logicalWorld.width, houseMap.HOUSE_WORLD.width);
assert.equal(cal.logicalWorld.height, houseMap.HOUSE_WORLD.height);

for (const zoneId of Object.keys(cal.zones)) {
  assert.deepEqual(houseMap.HOUSE_ZONES[zoneId].bounds, cal.zones[zoneId].bounds, `zone ${zoneId} matches calibration`);
}
for (const bedId of Object.keys(cal.furniture.beds)) {
  assert.deepEqual(houseMap.HOUSE_FURNITURE.beds[bedId].rect, cal.furniture.beds[bedId].rect, `bed ${bedId} matches calibration`);
}
assert.deepEqual(houseMap.HOUSE_FURNITURE.tv.rect, cal.furniture.tv.rect, 'tv.rect matches calibration');
assert.deepEqual(houseMap.HOUSE_FURNITURE.dining.tableRect, cal.furniture.dining.tableRect, 'dining.tableRect matches calibration');

let totalAtlasCells = 0;
for (const [file, meta] of Object.entries(cal.atlases)) {
  const full = path.join(houseDir, file);
  assert.ok(fs.existsSync(full), `missing PNG-8 atlas ${file}`);
  const buf = fs.readFileSync(full);
  assert.equal(buf[25], 3, `${file} must be PNG-8 indexed (colorType=3)`);
  const im = PNG.sync.read(buf);
  assert.equal(im.width, meta.columns * meta.cellW, `${file} width matches calibration`);
  assert.equal(im.height, meta.rows * meta.cellH, `${file} height matches calibration`);

  const isActorSheet = file.startsWith('house-actors-') || file === 'house-chicken-nap.png';
  for (let r = 0; r < meta.rows; r++) {
    const rowHashes = new Set();
    for (let c = 0; c < meta.columns; c++) {
      let opaque = 0;
      const hash = createHash('sha256');
      for (let y = 0; y < meta.cellH; y++) {
        const start = ((r * meta.cellH + y) * im.width + c * meta.cellW) * 4;
        const line = im.data.subarray(start, start + meta.cellW * 4);
        hash.update(line);
        for (let x = 0; x < meta.cellW; x++) {
          const a = line[x * 4 + 3];
          if (x === 0 || x === meta.cellW - 1 || y === 0 || y === meta.cellH - 1) {
            assert.equal(a, 0, `${file} cell (${r},${c}) must have 1px transparent border`);
          }
          if (a >= 128) opaque++;
        }
      }
      totalAtlasCells++;
      if (isActorSheet) {
        assert.ok(opaque > 200, `${file} cell (${r},${c}) must contain actor pixels`);
        rowHashes.add(hash.digest('hex'));
      }
    }
    if (isActorSheet) {
      assert.equal(rowHashes.size, meta.columns, `${file} row ${r} must have ${meta.columns} distinct frames`);
    }
  }
}

console.log(`PASS: house interior verified (graded sleep, single-presence, nav connectivity, Yujie clutter loop, 3 photos <=60KB, ${totalAtlasCells} PNG-8 cells & calibration sync)`);
