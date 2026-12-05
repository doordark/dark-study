const assert = require('node:assert/strict');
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

const emotion = load('src/utils/farmEmotion.ts');
const sleep = load('src/utils/farmSleep.ts');
const events = load('src/utils/farmRandomEvents.ts');
const ambient = load('src/utils/farmAmbientTalk.ts');
const memory = load('src/utils/farmMemory.ts');
const town = load('src/utils/farmTown.ts');
const stories = load('src/utils/farmStories.ts');
const residentAI = load('src/utils/farmResidentAI.ts');
const farmMap = load('src/constants/farmMap.ts');
const life = load('src/utils/farmLife.ts');

const now = new Date(2026, 10, 25, 22, 30).getTime();

// 1. Validate 4D numerical emotion system (baselines, delta, clamping, decay, pose mapping, whale sync)
const doorInit = emotion.createInitialFarmEmotion('door', now);
assert.ok(doorInit.joy >= 0 && doorInit.joy <= 100);
const doorHappy = emotion.applyFarmEmotionDelta(doorInit, 'door', { joy: 30, energy: 20, reason: '大丰收' }, now);
assert.equal(emotion.describeFarmEmotion(doorHappy).pose, 'happy');
const doorAngry = emotion.applyFarmEmotionDelta(doorInit, 'door', { calm: -60, joy: -30, reason: '被吵醒' }, now);
assert.equal(emotion.describeFarmEmotion(doorAngry).pose, 'angry');
const doorSad = emotion.applyFarmEmotionDelta(doorInit, 'door', { joy: -40, calm: 5, reason: '雨夜伤感' }, now);
assert.equal(emotion.describeFarmEmotion(doorSad).pose, 'sad');
const doorSleepy = emotion.applyFarmEmotionDelta(doorInit, 'door', { energy: -50, reason: '熬夜' }, now);
assert.equal(emotion.describeFarmEmotion(doorSleepy).pose, 'sleepy');
const decayed = emotion.decayFarmEmotion(doorHappy, 'door', now + 6 * 3600_000);
assert.ok(decayed.joy < doorHappy.joy && decayed.reason === '', 'emotion decays smoothly back toward baseline');

// Dafeiyu loves rain & bridges PAD whale emotion cleanly
const fishRain = emotion.weatherEmotionPulse('dafeiyu', 'rain', false, 'noon');
assert.ok((fishRain.joy ?? 0) > 10, 'Dafeiyu gains joy on rainy days');
const bridged = emotion.whaleEmotionToFarmEmotion(
  { pleasure: 65, arousal: 45, dominance: 10, reason: '刚吃完白米饭', updatedAt: now },
  { fullness: 92, mood: 95, bond: 70, lastSeenAt: now },
  undefined,
  now,
);
assert.equal(emotion.describeFarmEmotion(bridged).pose, 'happy');

// Memory persistence preserves 4D numerical emotion
const persistedMoods = {
  gu: { affinity: 40, turns: [], emotion: { joy: 88, energy: 77, calm: 90, social: 80, reason: '收到花束', updatedAt: now } },
};
const mems = memory.restoreFarmMemories(persistedMoods, now);
assert.equal(mems.gu.emotion.joy, 88);
assert.equal(mems.gu.emotion.reason, '收到花束');
const afterOffline = memory.restoreFarmMemories(persistedMoods, now + 24 * 3_600_000);
assert.ok(afterOffline.gu.emotion.joy < 88, 'restoring after time away still decays saved emotions');

// 1b. Validate unified 4-archetype social reaction impacts across residents, vendors & AI visitors
for (const actorId of ['door', 'gu', 'xiaoba', 'yujie', 'weigang', 'chicken', 'smith', 'farmer', 'chemist', 'traveler', 'huboqi', 'xushuiyin', 'huangbingqi', 'dafeiyu', 'claude', 'gpt', 'gemini']) {
  const init = emotion.createInitialFarmEmotion(actorId, now);
  const teased = emotion.evaluateNpcSocialImpact({ actorId, current: init, reaction: 'teasing', interested: false, now });
  const insulted = emotion.evaluateNpcSocialImpact({ actorId, current: init, reaction: 'insult', interested: false, now });
  assert.ok(teased.nextEmotion.joy <= init.joy, `${actorId} joy must NEVER increase on teasing`);
  assert.ok(insulted.nextEmotion.joy < init.joy, `${actorId} joy must decrease on insult`);
}
// Anti-sycophancy guard: LLM returning 'warm' when player says 'hbq儿子' is forced to 'teasing'
assert.equal(memory.resolveEffectiveSocialReaction('hbq儿子', 'warm'), 'teasing');
assert.equal(memory.resolveEffectiveSocialReaction('你个废物', 'warm'), 'insult');
assert.equal(memory.localSocialReaction('door有几个儿子？'), 'neutral');

// Fiery Yujie plunges into angry pose immediately without silent stonewalling; Stonewall Xiaoba enters refusal immediately on insult
const yujieHit = emotion.evaluateNpcSocialImpact({ actorId: 'yujie', current: emotion.createInitialFarmEmotion('yujie', now), reaction: 'insult', interested: false, now });
assert.equal(emotion.describeFarmEmotion(yujieHit.nextEmotion, now).pose, 'angry');
assert.equal(yujieHit.enteredRefusal, false, 'fiery Yujie stays vocal to clap back');
const xiaobaHit = emotion.evaluateNpcSocialImpact({ actorId: 'xiaoba', current: emotion.createInitialFarmEmotion('xiaoba', now), reaction: 'insult', interested: false, now });
assert.equal(xiaobaHit.enteredRefusal, true, 'stonewall Xiaoba enters refusal on insult');
assert.equal(emotion.describeFarmEmotion(xiaobaHit.nextEmotion, now).id, 'refusing');
const xiaobaHealed = emotion.evaluateNpcSocialImpact({ actorId: 'xiaoba', current: xiaobaHit.nextEmotion, reaction: 'apology', interested: false, now: now + 5000 });
assert.equal(xiaobaHealed.brokeIce, true);
assert.equal(emotion.isNpcRefusingChat(xiaobaHealed.nextEmotion, now + 5000), false);

// 2. Multi-room & double-bed sleep system
assert.equal(sleep.FARM_ROOM_IDS.length, 4);
assert.equal(sleep.FARM_ROOMS.master.bedType, 'double');
assert.deepEqual([...sleep.FARM_ROOMS.master.occupants], ['door', 'gu']);
assert.equal(sleep.FARM_ROOMS.master.sleepSlots.length, 2, 'master bedroom double bed holds both door and gu');
const grouped = sleep.sleepersByRoom(['door', 'gu', 'xiaoba', 'yujie', 'weigang']);
assert.deepEqual(grouped.master, ['door', 'gu']);
assert.deepEqual(grouped.xiaoba, ['xiaoba']);
assert.deepEqual(grouped.yujie, ['yujie']);
assert.deepEqual(grouped.weigang, ['weigang']);
const nap = sleep.resolvePlayerSleep({ mode: 'nap', currentGrowthNow: now, epoch: now - 86400_000 });
assert.equal(nap.jumpMs, 3 * 3600_000);
const full = sleep.resolvePlayerSleep({ mode: 'full', currentGrowthNow: now, epoch: now - 86400_000 });
assert.ok(full.jumpMs > 3 * 3600_000);

// 3. Random events pool, weather filtering, no-repeat & persistence
assert.ok(events.FARM_RANDOM_EVENTS.length >= 16);
const rainEv = events.pickFarmRandomEvent({
  state: events.emptyRandomEventState(),
  weather: 'rain',
  rainbow: false,
  period: 'noon',
  activeVisitor: 'dafeiyu',
  at: now,
  roll: 0.99,
  force: true,
});
assert.ok(rainEv && (rainEv.weather === 'rain' || rainEv.weather === 'any'));
const rainbowEv = events.pickFarmRandomEvent({
  state: events.emptyRandomEventState(),
  weather: 'clear',
  rainbow: true,
  period: 'morning',
  at: now,
  roll: 0.1,
  force: true,
});
assert.ok(rainbowEv && (rainbowEv.weather === 'rainbow' || rainbowEv.weather === 'clear' || rainbowEv.weather === 'any'));
const restoredTown = town.restoreTownState({
  ...town.emptyTownState(),
  whaleSyncEnabled: false,
  randomEventsEnabled: true,
  emotionSpritesEnabled: true,
  tuckedIn: { day: 3, ids: ['door', 'gu'] },
  randomEvents: { activeEventId: rainEv.id, activeTriggeredAt: now, lastResolvedAt: now - 5000, recentIds: [rainEv.id], resolvedCount: 2 },
}, 2, now);
assert.equal(restoredTown.whaleSyncEnabled, false);
assert.deepEqual(restoredTown.tuckedIn.ids, ['door', 'gu']);
assert.equal(restoredTown.randomEvents.activeEventId, rainEv.id);

// 3b. Upgraded 24 random events metadata, rewards, chronicle records/milestones, albumMoments, scene assets & AI hotspot gathering
assert.equal(events.FARM_RANDOM_EVENTS.length, 24, 'exactly 24 farm random events');
const VALID_SCENE_KEYS = new Set([
  'meadow_butterflies',
  'coop_haystack',
  'plaza_stage',
  'pond_day',
  'porch_rain',
  'porch_night_rain',
  'forest_mushrooms',
  'rainbow_meadow',
  'night_starpond',
  'winter_hearth',
  'winter_fields',
]);
const VALID_WORLD_PROPS = new Set([
  'butterflies',
  'hay_sparkle',
  'music_notes',
  'golden_koi',
  'bamboo_pipe',
  'treasure_note',
  'soup_steam',
  'mushrooms',
  'pond_ripples',
  'rain_canopy',
  'water_puddle',
  'double_rainbow',
  'tea_table',
  'fireflies',
  'meteor_glow',
  'porch_lantern',
]);
const VALID_MECHANICS = new Set([
  'catch_tap',
  'rhythm_beat',
  'forage_search',
  'craft_puzzle',
  'cozy_stir',
  'camera_snap',
  'heart_choice',
]);
const VALID_EMOTIONS = new Set(['happy', 'neutral', 'sad', 'angry', 'sleepy', 'shy']);
const VALID_SPEAKERS = new Set([...life.RESIDENT_IDS, 'dafeiyu', 'narrator']);
const HIGHLIGHT_ALBUM_IDS = new Set([
  'rainbow_wish',
  'weigang_golden_koi',
  'night_fireflies',
  'yujie_street_concert',
  'dafeiyu_rain_splash',
  'night_couple_porch',
]);

for (const ev of events.FARM_RANDOM_EVENTS) {
  assert.ok(VALID_SCENE_KEYS.has(ev.sceneKey), `${ev.id} invalid sceneKey: ${ev.sceneKey}`);
  assert.ok(VALID_WORLD_PROPS.has(ev.worldProp), `${ev.id} invalid worldProp: ${ev.worldProp}`);
  assert.ok(Boolean(farmMap.WAYPOINTS[ev.hotspot]), `${ev.id} invalid hotspot: ${ev.hotspot}`);
  assert.ok(typeof ev.worldCallout === 'string' && ev.worldCallout.trim().length > 0, `${ev.id} empty worldCallout`);
  assert.ok(Array.isArray(ev.introBeats) && ev.introBeats.length >= 2, `${ev.id} introBeats >= 2`);
  for (const beat of ev.introBeats) {
    assert.ok(VALID_SPEAKERS.has(beat.speaker), `${ev.id} invalid beat speaker: ${beat.speaker}`);
    assert.ok(VALID_EMOTIONS.has(beat.emotion), `${ev.id} invalid beat emotion: ${beat.emotion}`);
    assert.ok(typeof beat.line === 'string' && beat.line.trim().length > 0, `${ev.id} empty beat line`);
  }
  assert.ok(ev.mechanic && VALID_MECHANICS.has(ev.mechanic.kind), `${ev.id} invalid mechanic kind`);
  assert.ok(typeof ev.mechanic.variant === 'string' && ev.mechanic.variant.trim().length > 0, `${ev.id} empty mechanic variant`);
  assert.ok(ev.mechanic.durationSec >= 10 && ev.mechanic.durationSec <= 20, `${ev.id} durationSec (${ev.mechanic.durationSec}) must be 10..20`);
  assert.ok(ev.mechanic.targetCount > 0, `${ev.id} targetCount > 0`);
  assert.ok(
    ev.mechanic.twoStarThreshold > 0 && ev.mechanic.threeStarThreshold >= ev.mechanic.twoStarThreshold,
    `${ev.id} invalid star thresholds`,
  );
  assert.ok(typeof ev.perfectReaction === 'string' && ev.perfectReaction.trim().length > 0, `${ev.id} empty perfectReaction`);
  if (HIGHLIGHT_ALBUM_IDS.has(ev.id)) {
    assert.ok(ev.albumMoment, `${ev.id} highlight event must include albumMoment`);
    assert.ok(life.RESIDENT_IDS.includes(ev.albumMoment.resident), `${ev.id} invalid albumMoment resident`);
    assert.ok(ev.albumMoment.title.trim().length > 0 && ev.albumMoment.quote.trim().length > 0, `${ev.id} invalid albumMoment text`);
  }
}

// Verify 11 scene backdrops & 6 mini-game stage backdrops exist on disk (> 10 KB) and are mapped in eventScenes.ts
const SCENE_BACKDROP_FILES = [
  'event-meadow-butterflies.webp',
  'event-coop-haystack.webp',
  'event-plaza-stage.webp',
  'event-pond-day.webp',
  'event-porch-rain.webp',
  'event-porch-night-rain.webp',
  'event-forest-mushrooms.webp',
  'event-rainbow-meadow.webp',
  'event-night-starpond.webp',
  'event-winter-hearth.webp',
  'event-winter-fields.webp',
];
const MINIGAME_STAGE_FILES = [
  'mg-flower-meadow.webp',
  'mg-rain-puddles.webp',
  'mg-morning-crops.webp',
  'mg-forage-woods.webp',
  'mg-stove-table.webp',
  'mg-study-desk.webp',
];
const eventScenesSource = fs.readFileSync(path.join(root, 'src/components/farm/events/eventScenes.ts'), 'utf8');
for (const key of VALID_SCENE_KEYS) {
  assert.ok(eventScenesSource.includes(`${key}:`), `eventScenes.ts missing sceneKey ${key}`);
}
for (const file of SCENE_BACKDROP_FILES) {
  const full = path.join(root, 'assets/images/farm-events', file);
  assert.ok(fs.existsSync(full), `missing random event backdrop: ${file}`);
  const size = fs.statSync(full).size;
  assert.ok(size > 10 * 1024, `random event backdrop ${file} too small (${size} bytes)`);
  assert.ok(eventScenesSource.includes(file), `eventScenes.ts missing require for ${file}`);
}
for (const file of MINIGAME_STAGE_FILES) {
  const full = path.join(root, 'assets/images/farm-events', file);
  assert.ok(fs.existsSync(full), `missing mini-game backdrop: ${file}`);
  const size = fs.statSync(full).size;
  assert.ok(size > 10 * 1024, `mini-game backdrop ${file} too small (${size} bytes)`);
}

// Verify seasonal, weather, time-of-day, and sleeping resident compatibility filtering
const butterflyEv = events.getRandomEventById('golden_butterflies');
const fireflyEv = events.getRandomEventById('night_fireflies');
assert.equal(
  events.isRandomEventCompatible(butterflyEv, { weather: 'rain', rainbow: false, period: 'night', season: 3 }),
  false,
  'golden_butterflies must not match winter rainy night',
);
assert.equal(
  events.isRandomEventCompatible(butterflyEv, { weather: 'clear', rainbow: false, period: 'noon', season: 3 }),
  false,
  'golden_butterflies must not match winter clear day',
);
assert.equal(
  events.isRandomEventCompatible(butterflyEv, { weather: 'clear', rainbow: false, period: 'noon', season: 0 }),
  true,
  'golden_butterflies matches spring clear day',
);
assert.equal(
  events.isRandomEventCompatible(fireflyEv, { weather: 'clear', rainbow: false, period: 'night', season: 3 }),
  false,
  'night_fireflies must not match winter night',
);
const winterRainNightPick = events.pickFarmRandomEvent({
  state: events.emptyRandomEventState(),
  weather: 'rain',
  rainbow: false,
  period: 'night',
  season: 3,
  sleepingResidents: ['door', 'gu', 'xiaoba', 'weigang'],
  at: now,
  roll: 0.2,
  force: true,
});
assert.ok(winterRainNightPick, 'winter rainy night should pick an authentic event');
assert.equal(
  events.isRandomEventCompatible(winterRainNightPick, {
    weather: 'rain',
    rainbow: false,
    period: 'night',
    season: 3,
    sleepingResidents: ['door', 'gu', 'xiaoba', 'weigang'],
  }),
  true,
  'picked winter rainy-night event must satisfy compatibility check',
);
assert.notEqual(winterRainNightPick.id, 'golden_butterflies');
assert.notEqual(winterRainNightPick.id, 'night_fireflies');

// Verify computeRandomEventReward scaling (1/2/3 stars) & negative/zero protection
const coinChoice = {
  id: 'scale_test',
  label: '测试选项',
  tone: 'sage',
  outcomeText: '测试结果',
  coins: 20,
  compost: 0,
  waterRefill: 0,
  growthBoostMinutes: 15,
  affinityDelta: 3,
  emotionDelta: { joy: 10 },
};
const r1 = events.computeRandomEventReward(coinChoice, 1);
assert.equal(r1.coins, 20);
assert.equal(r1.compost, 0);
assert.equal(r1.affinityDelta, 3);
assert.equal(r1.emotionDelta.joy, 10);
assert.equal(r1.perfectTriggered, false);
const r2 = events.computeRandomEventReward(coinChoice, 2);
assert.equal(r2.coins, 24);
assert.equal(r2.compost, 0);
assert.equal(r2.affinityDelta, 4);
assert.equal(r2.perfectTriggered, false);
const r3 = events.computeRandomEventReward(coinChoice, 3);
assert.equal(r3.coins, 29);
assert.equal(r3.compost, 0);
assert.equal(r3.affinityDelta, 5);
assert.equal(r3.emotionDelta.joy, 16);
assert.equal(r3.perfectTriggered, true);

const growthChoice = {
  id: 'growth_only',
  label: '加速选项',
  tone: 'sage',
  outcomeText: '加速完成',
  coins: 0,
  compost: 0,
  waterRefill: 0,
  growthBoostMinutes: 25,
  affinityDelta: 3,
  emotionDelta: { joy: 10 },
};
assert.equal(events.computeRandomEventReward(growthChoice, 3).compost, 1);

const waterChoice = {
  id: 'water_only',
  label: '补水选项',
  tone: 'sage',
  outcomeText: '补水完成',
  coins: 0,
  compost: 0,
  waterRefill: 8,
  affinityDelta: 2,
  emotionDelta: { calm: 8 },
};
const w3 = events.computeRandomEventReward(waterChoice, 3);
assert.equal(w3.waterRefill, 12);
assert.equal(w3.compost, 0);

const negativeChoice = {
  id: 'neg_guard',
  label: '负值防护',
  tone: 'paper',
  outcomeText: '防护',
  coins: -50,
  compost: -3,
  waterRefill: -10,
  growthBoostMinutes: -20,
  affinityDelta: -5,
  emotionDelta: { joy: 5 },
};
for (const star of [1, 2, 3]) {
  const guarded = events.computeRandomEventReward(negativeChoice, star);
  assert.equal(guarded.coins, star === 3 ? -40 : -50, `cost branch scales cleanly at ${star} stars`);
  assert.ok(guarded.compost >= 0 && guarded.waterRefill >= 0 && guarded.growthBoostMinutes >= 0 && guarded.affinityDelta >= 0,
    `negative guard failed at ${star} stars`);
}

// Verify recordRandomEventCompletion (live vs replay) & restoreRandomEventState (legacy vs new save)
const legacyRestored = events.restoreRandomEventState({
  activeEventId: rainEv.id,
  activeTriggeredAt: now,
  lastResolvedAt: now - 5000,
  recentIds: [rainEv.id],
  resolvedCount: 2,
});
assert.equal(legacyRestored.activeEventId, rainEv.id);
assert.equal(legacyRestored.resolvedCount, 2);
assert.equal(events.getUnlockedRandomEventCount(legacyRestored), 0);

const targetEv = events.FARM_RANDOM_EVENTS[0];
const otherEv = events.FARM_RANDOM_EVENTS[1];
const liveCompleted = events.recordRandomEventCompletion(
  { ...events.emptyRandomEventState(), activeEventId: targetEv.id, activeTriggeredAt: now - 1000 },
  targetEv.id,
  targetEv.choices[0].id,
  2,
  now,
  false,
);
assert.equal(liveCompleted.activeEventId, null);
assert.equal(liveCompleted.resolvedCount, 1);
assert.equal(liveCompleted.lastResolvedAt, now);
assert.deepEqual(liveCompleted.recentIds, [targetEv.id]);
assert.equal(liveCompleted.records[targetEv.id].count, 1);
assert.equal(liveCompleted.records[targetEv.id].bestStars, 2);
assert.deepEqual(liveCompleted.records[targetEv.id].unlockedChoices, [targetEv.choices[0].id]);

const replayCompleted = events.recordRandomEventCompletion(
  { ...liveCompleted, activeEventId: otherEv.id, activeTriggeredAt: now + 500 },
  targetEv.id,
  targetEv.choices[1].id,
  3,
  now + 2000,
  true,
);
assert.equal(replayCompleted.activeEventId, otherEv.id, 'replay must not clear activeEventId');
assert.equal(replayCompleted.resolvedCount, 1, 'replay must not increment resolvedCount');
assert.equal(replayCompleted.lastResolvedAt, now, 'replay must not alter lastResolvedAt');
assert.equal(replayCompleted.records[targetEv.id].count, 2);
assert.equal(replayCompleted.records[targetEv.id].bestStars, 3);
assert.deepEqual(replayCompleted.records[targetEv.id].unlockedChoices, [targetEv.choices[0].id, targetEv.choices[1].id]);

const restoredNew = events.restoreRandomEventState({
  ...replayCompleted,
  records: {
    ...replayCompleted.records,
    non_existent_event: { firstAt: now, lastAt: now, count: 1, bestStars: 3, unlockedChoices: ['x'] },
    [otherEv.id]: { firstAt: now, lastAt: now, count: 1, bestStars: 3, unlockedChoices: [otherEv.choices[0].id, 'bogus_choice'] },
  },
  claimedMilestones: [8, 4, 4, 999],
});
assert.equal(restoredNew.records.non_existent_event, undefined);
assert.deepEqual(restoredNew.records[otherEv.id].unlockedChoices, [otherEv.choices[0].id]);
assert.deepEqual(restoredNew.claimedMilestones, [4, 8]);
const restoredTownWithNewRE = town.restoreTownState({ ...town.emptyTownState(), randomEvents: restoredNew }, 2, now);
assert.deepEqual(restoredTownWithNewRE.randomEvents.claimedMilestones, [4, 8]);
assert.equal(restoredTownWithNewRE.randomEvents.records[targetEv.id].bestStars, 3);

// Verify claimRandomEventMilestone (4/8/12/20 tiers & duplicate protection)
const topMilestone = events.FARM_RANDOM_EVENTS.length;
assert.deepEqual(events.RANDOM_EVENT_MILESTONES.map(m => m.count), [4, 8, 12, topMilestone]);
let mState = events.emptyRandomEventState();
assert.equal(events.claimRandomEventMilestone(mState, 4), null, 'cannot claim before 4 unlocked');
for (let i = 0; i < topMilestone; i++) {
  const ev = events.FARM_RANDOM_EVENTS[i];
  mState = events.recordRandomEventCompletion(mState, ev.id, ev.choices[0].id, 3, now + i * 1000, false);
  const count = i + 1;
  if (count === 4 || count === 8 || count === 12 || count === topMilestone) {
    const claimed = events.claimRandomEventMilestone(mState, count);
    assert.ok(claimed && claimed.milestone.count === count, `milestone ${count} should be claimable at ${count}`);
    mState = claimed.nextState;
    assert.equal(events.claimRandomEventMilestone(mState, count), null, `milestone ${count} must prevent duplicate claim`);
  }
}
assert.deepEqual(mState.claimedMilestones, [4, 8, 12, topMilestone]);

// Verify appendEncounterAlbumMoment deduplication by id & title + restoreStoryProgress compatibility
let storyProg = stories.emptyStoryProgress();
storyProg = stories.appendEncounterAlbumMoment(storyProg, {
  id: 're-rainbow_wish',
  resident: 'xiaoba',
  title: '双彩虹许愿石',
  quote: '愿望写进画里了。',
  day: 3,
  at: now,
});
assert.equal(storyProg.album.length, 1);
const dupById = stories.appendEncounterAlbumMoment(storyProg, {
  id: 're-rainbow_wish',
  resident: 'xiaoba',
  title: '不同标题但同ID',
  quote: '不应重复写入',
  day: 4,
  at: now + 1000,
});
assert.equal(dupById.album.length, 1, 'appendEncounterAlbumMoment deduplicates by id');
const dupByTitle = stories.appendEncounterAlbumMoment(storyProg, {
  id: 're-other-id',
  resident: 'xiaoba',
  title: '双彩虹许愿石',
  quote: '同标题不应重复写入',
  day: 4,
  at: now + 2000,
});
assert.equal(dupByTitle.album.length, 1, 'appendEncounterAlbumMoment deduplicates by title');
const restoredStory = stories.restoreStoryProgress(storyProg);
assert.equal(restoredStory.album.length, 1);
assert.equal(restoredStory.album[0].title, '双彩虹许愿石');

// Verify farmResidentAI hotspot gathering & worldCallout when activeRandomEvent is set
const aiEngine = new residentAI.FarmResidentEngine(now, () => 0.1);
const gatherEv = events.FARM_RANDOM_EVENTS[0]; // golden_butterflies -> farmCenter, ['gu', 'xiaoba']
aiEngine.setTownContext({
  activeRandomEvent: {
    id: gatherEv.id,
    hotspot: gatherEv.hotspot,
    participants: gatherEv.participants,
    callout: gatherEv.worldCallout,
  },
});
// Advance enough ticks so participants make a movement decision and reach/approach hotspot
let sawParticipantTargetingHotspot = false;
let sawCalloutBubble = false;
const hotspotPt = farmMap.WAYPOINTS[gatherEv.hotspot];
for (let step = 1; step <= 80; step++) {
  aiEngine.tick(now + step * 500, { autonomous: true, night: false });
  const snap = aiEngine.snapshot();
  for (const pid of gatherEv.participants) {
    const r = snap.find(item => item.id === pid);
    if (!r) continue;
    if (r.targetWaypoint === gatherEv.hotspot || (r.destination && Math.hypot(r.destination.x - hotspotPt.x, r.destination.y - hotspotPt.y) < 36)) {
      sawParticipantTargetingHotspot = true;
    }
    if (r.bubble && r.bubble.text === gatherEv.worldCallout) {
      sawCalloutBubble = true;
    }
  }
}
assert.ok(sawParticipantTargetingHotspot, 'farmResidentAI moves activeRandomEvent participants toward hotspot');
assert.ok(sawCalloutBubble, 'farmResidentAI emits activeRandomEvent worldCallout near hotspot');

// Night random event participants must NEVER be marked sleeping simultaneously
const nightSleepWithEv = sleep.computeSleepingResidents({
  night: true,
  day: 5,
  wokenIds: [],
  weather: 'rain',
  hour: 22,
  activeEventParticipants: winterRainNightPick.participants,
});
for (const pid of winterRainNightPick.participants) {
  assert.ok(!nightSleepWithEv.sleeping.includes(pid), `night event participant ${pid} must not sleep in bed simultaneously`);
}
assert.equal(
  events.isRandomEventCompatible(winterRainNightPick, {
    weather: 'rain',
    rainbow: false,
    period: 'night',
    season: 3,
    sleepingResidents: nightSleepWithEv.sleeping,
    activeEventId: winterRainNightPick.id,
  }),
  true,
  'active night random event remains compatible when its participants are excluded from sleeping',
);

// 4. Weather-driven ambient dialogues differ between rain and rainbow
const rainTalk = ambient.ambientConversation(['door', 'gu'], [], 'houseDoor houseDoor', false, 0.05, 'rain', false);
const rainbowTalk = ambient.ambientConversation(['door', 'gu'], [], 'plaza plaza', false, 0.05, 'clear', true);
assert.ok(rainTalk.length >= 4 && rainbowTalk.length >= 4);
assert.notEqual(rainTalk[0].text, rainbowTalk[0].text, 'rain and rainbow generate distinct weather discussions');

// 5. Validate all 6 newly packed transparent sprite atlases (5 emotion sheets + vertical sleep sheet) & 4 room files
const newAtlases = [
  ['assets/images/farm-runtime/family-emotions-pos.png', 8, 5, 112, 112],
  ['assets/images/farm-runtime/family-emotions-neg.png', 8, 5, 112, 112],
  ['assets/images/farm-runtime/misc-emotions.png', 8, 4, 112, 112],
  ['assets/images/farm-runtime/visitors-emotions-pos.png', 8, 8, 112, 112],
  ['assets/images/farm-runtime/visitors-emotions-neg.png', 8, 8, 112, 112],
  ['assets/images/farm-runtime/farm-sleep-sprites.png', 4, 6, 112, 128],
  ['assets/images/farm-runtime/farm-sleep-heads-night.png', 4, 5, 112, 128],
];
let totalNewCells = 0;
for (const [rel, cols, rows, cw, ch] of newAtlases) {
  const im = PNG.sync.read(fs.readFileSync(path.join(root, rel)));
  assert.equal(im.width, cols * cw, `${rel} width`);
  assert.equal(im.height, rows * ch, `${rel} height`);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let opaque = 0;
      let transparent = 0;
      for (let y = r * ch; y < (r + 1) * ch; y++) {
        for (let x = c * cw; x < (c + 1) * cw; x++) {
          const a = im.data[(y * im.width + x) * 4 + 3];
          if (a >= 180) opaque++;
          if (a === 0) transparent++;
          if (x === c * cw || x === (c + 1) * cw - 1 || y === r * ch || y === (r + 1) * ch - 1) {
            assert.equal(a, 0, `${rel} cell (${r},${c}) border clipped`);
          }
        }
      }
      assert.ok(opaque > 500 && transparent > 1000, `${rel} cell (${r},${c}) valid art & alpha`);
      totalNewCells++;
    }
  }
}
const miniGameAtlases = [
  ['assets/images/farm-events/mg-catch-sprites.png', 4, 2, 128, 128],
  ['assets/images/farm-events/mg-props-sprites.png', 4, 4, 128, 128],
];
for (const [rel, cols, rows, cw, ch] of miniGameAtlases) {
  const buf = fs.readFileSync(path.join(root, rel));
  assert.equal(buf[25], 3, `${rel} must be 256-color indexed PNG-8 (colorType=3)`);
  const im = PNG.sync.read(buf);
  assert.equal(im.width, cols * cw, `${rel} width`);
  assert.equal(im.height, rows * ch, `${rel} height`);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let opaque = 0;
      let transparent = 0;
      for (let y = r * ch; y < (r + 1) * ch; y++) {
        for (let x = c * cw; x < (c + 1) * cw; x++) {
          const a = im.data[(y * im.width + x) * 4 + 3];
          if (a >= 180) opaque++;
          if (a === 0) transparent++;
          if (x === c * cw || x === (c + 1) * cw - 1 || y === r * ch || y === (r + 1) * ch - 1) {
            assert.equal(a, 0, `${rel} cell (${r},${c}) border clipped`);
          }
        }
      }
      assert.ok(opaque > 400 && transparent > 1000, `${rel} cell (${r},${c}) valid art & alpha`);
      totalNewCells++;
    }
  }
}

for (const roomFile of [
  'assets/images/farm-house-interior-v2.png',
  'assets/images/farm-house-interior-night-v2.png',
  'assets/images/farm-room-xiaoba-day.webp',
  'assets/images/farm-room-xiaoba-night.webp',
  'assets/images/farm-room-yujie-day.webp',
  'assets/images/farm-room-yujie-night.webp',
  'assets/images/farm-room-weigang-day.webp',
  'assets/images/farm-room-weigang-night.webp',
]) {
  assert.ok(fs.existsSync(path.join(root, roomFile)), `missing room texture: ${roomFile}`);
}

// 6. Enforce asset footprint budget (< 20 MB total across entire assets/ directory!)
function dirSize(dir) {
  let sum = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    sum += entry.isDirectory() ? dirSize(p) : fs.statSync(p).size;
  }
  return sum;
}
const totalMB = dirSize(path.join(root, 'assets')) / (1024 * 1024);
assert.ok(totalMB < 20, `assets/ footprint (${totalMB.toFixed(2)} MB) must stay under 20 MB`);

console.log(`PASS: 4D numerical emotions, 4-room double-bed sleep, ${events.FARM_RANDOM_EVENTS.length} random events, weather talks, ${totalNewCells} emotion/sleep sprite cells, and lean assets (${totalMB.toFixed(2)} MB) verified!`);
