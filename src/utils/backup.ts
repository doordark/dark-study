import { mergeBackupRows } from "./backupMerge";
import { utf8ByteLength } from "./boundedResponse";
import { resolveTabAnimation } from "@/theme/prismTokens";
import { isAiProviderId, normalizeBaseUrl } from '../constants/aiProviders';
import { normalizeHexColor } from '../theme/hct';
import { resolveWidgetSurfaceStyle } from './courseWidget';
import { isWhaleSticker } from './whaleExpression';
import { normalizeCourseTasks } from './courseTasks';
import {
  normalizeAttendanceRecord,
  normalizeCourseFocusLog,
  normalizePendingFarmReward,
} from './studyProgress';
export const NIGHT_SKY_BACKUP_KEYS = [
  'dark-study-night-chronicle',
  'dark-study-night-favorites',
  'dark-study-night-visits',
  'dark-study-night-wishes',
] as const;

export const BACKUP_KEYS = [
  'dark-study-storage', 'dark-study-settings', 'dark-study-whale-memory', 'dark-study-whale-persona',
  'dark-study-whale-pet', 'dark-study-desktop-pet', 'dark-study-widget-settings', 'dark-study-whale-voice',
  'dark-study-whale-voice-config', 'dark-study-sound-effects',
  'dark-study-farm', 'dark-study-farm-life-settings', 'dark-study-farm-life-log',
  'dark-study-study-progress', 'dark-study-peer-schedules',
  ...NIGHT_SKY_BACKUP_KEYS,
] as const;
export type BackupKey = typeof BACKUP_KEYS[number];
// Portable v1 snapshots keep the v6 wire shape so older installs can import them.
export const PORTABLE_MAIN_STORE_VERSION = 6;
export interface Backup { format: 'dark-study-backup'; version: 1; createdAt: string; data: Partial<Record<BackupKey, unknown>> }
type Obj = Record<string, any>;
const object = (value: unknown): value is Obj => !!value && typeof value === 'object' && !Array.isArray(value);
export const MAX_BACKUP_JSON_BYTES = 20_000_000;
const NIGHT_QUOTE_CATEGORIES = new Set(['book', 'film', 'anime', 'essay', 'online']);
const fields: Partial<Record<BackupKey, string[]>> = {
  'dark-study-storage': ['schedules', 'activeScheduleId', 'periodPresets', 'defaultPeriodPresetId', 'grades', 'gradeYears', 'activeGradeYearId', 'gradeTypes', 'gradeRules', 'activeGradeRuleId', 'activeGradeSemester', 'courseTasks', 'taskFarmRewards'],
  'dark-study-settings': ['farmWebSearch', 'reminderEnabled', 'reminderMinutes', 'reminderCount', 'appearance', 'primaryColor', 'customColors', 'colorStyle', 'floatingNavBar', 'tabAnimation', 'liquidGlassMode', 'minimalMode', 'textScale', 'useLegacyBackdrop', 'material', 'showCourseAccentBar', 'backgroundMode', 'backgroundSolidColor', 'backgroundDim', 'backgroundTint', 'backgroundEffect', 'defaultScheduleView', 'showWeekend', 'showOtherWeeks', 'compactWeekGrid', 'whalePhrase', 'renderQuality', 'gpaScale', 'graduationCreditTargets', 'aiProvider', 'aiBaseUrl', 'aiTextModel', 'aiVisionModel', 'updateMirrorPrefix', 'whaleShareGrades', 'liveClassNotification'],
  'dark-study-whale-memory': [
    'active', 'messages', 'memory', 'petMessages', 'facts', 'episodes', 'openLoops', 'reflections',
    'emotion', 'bond', 'autoMemory', 'autoReflect', 'turnsSinceReflect', 'lastReflectedAt', 'lastInteractionAt',
  ],
  'dark-study-whale-persona': ['persona'], 'dark-study-whale-pet': ['care'],
  'dark-study-desktop-pet': ['autoFollowBackground', 'overlayMode', 'petScale', 'petOpacity', 'panelTheme', 'tapAction', 'showBubbles'],
  'dark-study-widget-settings': ['shape', 'theme', 'accent', 'style', 'mode', 'count'],
  // Transient activeFocusSession (containing device-local notificationId) is intentionally omitted on backup.
  'dark-study-study-progress': ['attendanceByCourse', 'customAbsenceLimits', 'focusLogs', 'pendingFarmRewards'],
  'dark-study-peer-schedules': ['peers'],
};
function safeTree(value: unknown, depth = 0) {
  if (depth > 24) throw new Error('备份数据嵌套过深');
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('备份含无效数值');
  if (Array.isArray(value)) {
    if (value.length > 30000) throw new Error('备份列表过大');
    for (const item of value) safeTree(item, depth + 1);
  } else if (object(value)) {
    for (const key in value) {
      if (!Object.hasOwn(value, key)) continue;
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new Error('备份含无效字段');
      safeTree(value[key], depth + 1);
    }
  }
}
function check(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
function cleanModule(key: BackupKey, value: unknown): unknown {
  if (key === 'dark-study-whale-voice') { check(value === '0' || value === '1', '语音设置无效'); return value; }
  if (key === 'dark-study-sound-effects') { check(value === '0' || value === '1', '音效设置无效'); return value; }
  if (key === 'dark-study-night-visits') {
    const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
    check(/^\d{1,9}$/.test(raw), '夜空访问次数无效');
    const visits = Math.min(1_000_000, Number(raw));
    check(Number.isInteger(visits) && visits >= 0, '夜空访问次数无效');
    return String(visits);
  }
  if (key === 'dark-study-night-chronicle') {
    check(object(value), '夜航志数据无效');
    const cleanCount = (v: unknown, label: string): number => {
      if (v === undefined) return 0;
      check(typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1_000_000, `${label}无效`);
      return Math.floor(v);
    };
    const cleanIdList = (v: unknown, label: string): string[] => {
      if (v === undefined) return [];
      check(Array.isArray(v), `${label}无效`);
      const seen = new Set<string>();
      const out: string[] = [];
      for (const item of v) {
        check(typeof item === 'string' && item.trim().length > 0 && item.trim().length <= 48, `${label}条目无效`);
        const trimmed = item.trim();
        if (!seen.has(trimmed)) {
          seen.add(trimmed);
          out.push(trimmed);
        }
        if (out.length >= 32) break;
      }
      return out;
    };
    if (value.owlPathUnlocked !== undefined) check(typeof value.owlPathUnlocked === 'boolean', '夜航志小径状态无效');
    let lastConstellationId: string | undefined;
    if (value.lastConstellationId !== undefined) {
      check(typeof value.lastConstellationId === 'string' && value.lastConstellationId.trim().length > 0 && value.lastConstellationId.trim().length <= 48, '夜航志星象无效');
      lastConstellationId = value.lastConstellationId.trim();
    }
    return {
      visits: cleanCount(value.visits, '夜航志访问次数'),
      totalStarsCollected: cleanCount(value.totalStarsCollected, '夜航志拾星数'),
      unlockedConstellations: cleanIdList(value.unlockedConstellations, '夜航志星象列表'),
      owlPathUnlocked: Boolean(value.owlPathUnlocked),
      ...(lastConstellationId ? { lastConstellationId } : {}),
      secretBadges: cleanIdList(value.secretBadges, '夜航志徽章列表'),
      wishesSent: cleanCount(value.wishesSent, '夜航志星愿计数'),
      meteorsTapped: cleanCount(value.meteorsTapped, '夜航志流星计数'),
    };
  }
  if (key === 'dark-study-night-favorites') {
    check(Array.isArray(value), '收藏星笺数据无效');
    const seen = new Set<string>();
    const out: Obj[] = [];
    for (const item of value) {
      check(
        object(item) &&
          typeof item.id === 'string' && item.id.trim().length > 0 && item.id.length <= 64 &&
          typeof item.text === 'string' && item.text.trim().length > 0 && item.text.length <= 500 &&
          typeof item.work === 'string' && item.work.length <= 120 &&
          typeof item.category === 'string' && NIGHT_QUOTE_CATEGORIES.has(item.category),
        '收藏星笺条目无效',
      );
      if (item.author !== undefined) {
        check(typeof item.author === 'string' && item.author.length <= 80, '收藏星笺作者无效');
      }
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const author = typeof item.author === 'string' && item.author.trim() ? item.author.trim() : undefined;
      out.push({
        id: item.id,
        text: item.text,
        work: item.work,
        ...(author ? { author } : {}),
        category: item.category,
      });
      if (out.length >= 40) break;
    }
    return out;
  }
  if (key === 'dark-study-night-wishes') {
    check(Array.isArray(value), '星愿胶囊数据无效');
    const seen = new Set<string>();
    const out: Obj[] = [];
    for (const item of value) {
      check(
        object(item) &&
          typeof item.id === 'string' && item.id.trim().length > 0 && item.id.trim().length <= 48 &&
          typeof item.text === 'string' && item.text.replace(/[\r\n]+/g, ' ').trim().length > 0 && item.text.length <= 120 &&
          typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) && item.createdAt > 0 &&
          typeof item.constellationName === 'string' && item.constellationName.trim().length > 0 && item.constellationName.trim().length <= 24,
        '星愿胶囊条目无效',
      );
      if (item.echoedAt !== undefined) {
        check(typeof item.echoedAt === 'number' && Number.isFinite(item.echoedAt) && item.echoedAt > 0, '星愿胶囊回响时间无效');
      }
      const id = item.id.trim();
      if (seen.has(id)) continue;
      seen.add(id);
      const cleanText = item.text.replace(/[\r\n]+/g, ' ').trim().slice(0, 36);
      out.push({
        id,
        text: cleanText,
        createdAt: Math.floor(item.createdAt),
        constellationName: item.constellationName.trim(),
        ...(item.echoedAt !== undefined ? { echoedAt: Math.floor(item.echoedAt) } : {}),
      });
      if (out.length >= 30) break;
    }
    return out;
  }
  if (key === 'dark-study-whale-voice-config') {
    check(object(value), '语音配置无效');
    const clean: Obj = {};
    if (typeof value.engine === 'string' && ['auto', 'breezeblue', 'siliconflow', 'edge', 'cute_sfx', 'system'].includes(value.engine)) clean.engine = value.engine;
    if (typeof value.breezeVoiceId === 'string') clean.breezeVoiceId = value.breezeVoiceId.slice(0, 128);
    if (typeof value.breezeVoiceName === 'string') clean.breezeVoiceName = value.breezeVoiceName.slice(0, 64);
    if (typeof value.siliconVoice === 'string') clean.siliconVoice = value.siliconVoice.slice(0, 180);
    if (typeof value.edgeVoice === 'string' && ['zh-CN-XiaoyiNeural', 'zh-CN-XiaoshuangNeural'].includes(value.edgeVoice)) clean.edgeVoice = value.edgeVoice;
    if (typeof value.fallbackToSystem === 'boolean') clean.fallbackToSystem = value.fallbackToSystem;
    return clean;
  }
  if (key === 'dark-study-farm-life-log') { check(Array.isArray(value), '居民记录无效'); return value.slice(-40); }
  check(object(value), `${key} 数据无效`);
  const allowed = fields[key];
  if (!allowed) {
    if (key === 'dark-study-farm') check(value.v === 4 && Array.isArray(value.plots) && value.plots.length === 16, '农场存档版本或田地数据无效');
    if (key === 'dark-study-farm-life-settings') check(value.version === 3, '居民设置版本不兼容');
    return value;
  }
  check(object(value.state) && Number.isInteger(value.version ?? 0), '设置存储格式无效');
  check((value.version ?? 0) === (key === 'dark-study-storage' ? PORTABLE_MAIN_STORE_VERSION : 0), '备份中的数据版本不兼容，请使用对应版本的应用恢复');
  const state = Object.fromEntries(allowed.filter(field => Object.hasOwn(value.state, field)).map(field => [field, value.state[field]]));
  if (key === 'dark-study-storage') {
    if ('taskFarmRewards' in state) {
      check(Array.isArray(state.taskFarmRewards), '待结算课程奖励无效');
      state.taskFarmRewards = state.taskFarmRewards.map((item: unknown) => {
        const reward = normalizePendingFarmReward(item);
        check(reward !== null, '待结算课程奖励无效');
        return reward;
      });
    }
    if ('courseTasks' in state) {
      const tasks = normalizeCourseTasks(state.courseTasks);
      check(Array.isArray(state.courseTasks) && tasks.length === state.courseTasks.length, '课程待办数据无效');
      state.courseTasks = tasks;
    }
    for (const field of ['schedules', 'grades', 'gradeYears', 'gradeTypes', 'gradeRules']) check(Array.isArray(state[field]), '课表或成绩列表无效');
    check(state.schedules.length && state.gradeYears.length && state.gradeTypes.length && state.gradeRules.length, '课表或成绩分组为空');
    for (const schedule of state.schedules) {
      check(object(schedule) && typeof schedule.id === 'string' && typeof schedule.name === 'string' && Array.isArray(schedule.courses) && Array.isArray(schedule.periods) && typeof schedule.startDate === 'string' && Number.isFinite(schedule.totalWeeks), '课表结构无效');
      for (const course of schedule.courses) check(object(course) && typeof course.id === 'string' && typeof course.name === 'string' && Array.isArray(course.weeks) && course.weeks.every((week: unknown) => Number.isInteger(week) && Number(week) > 0) && Number.isInteger(course.weekday) && course.weekday >= 1 && course.weekday <= 7 && Number.isInteger(course.startPeriod) && Number.isInteger(course.endPeriod), '课程数据无效');
      for (const period of schedule.periods) check(object(period) && typeof period.startTime === 'string' && typeof period.endTime === 'string' && Number.isInteger(period.index), '作息数据无效');
    }
    for (const field of ['grades', 'gradeYears', 'gradeTypes', 'gradeRules']) for (const row of state[field]) check(object(row) && typeof row.id === 'string' && typeof row.name === 'string', '成绩数据无效');
    for (const grade of state.grades) check(typeof grade.score === 'string' && typeof grade.yearId === 'string' && typeof grade.type === 'string', '成绩记录无效');
    for (const rule of state.gradeRules) {
      check(Array.isArray(rule.excludedTypes) && Array.isArray(rule.excludedCourseIds), '成绩规则无效');
      if (rule.retakePolicy !== undefined) {
        check(['all', 'highest', 'latest'].includes(rule.retakePolicy), '成绩规则重修策略无效');
      }
      if (rule.gpaScale !== undefined) {
        check(['five', 'four_std', 'four_pku', 'four_three', 'four_linear', 'custom'].includes(rule.gpaScale), '成绩规则绩点制式无效');
      }
      if (rule.customGpaScale !== undefined) {
        check(
          object(rule.customGpaScale) &&
            ['linear', 'segments'].includes(rule.customGpaScale.mode) &&
            typeof rule.customGpaScale.maxGpa === 'number' &&
            Number.isFinite(rule.customGpaScale.maxGpa) &&
            rule.customGpaScale.maxGpa > 0 &&
            rule.customGpaScale.maxGpa <= 10 &&
            typeof rule.customGpaScale.passScore === 'number' &&
            Number.isFinite(rule.customGpaScale.passScore) &&
            typeof rule.customGpaScale.baseGpa === 'number' &&
            Number.isFinite(rule.customGpaScale.baseGpa) &&
            typeof rule.customGpaScale.stepPerPoint === 'number' &&
            Number.isFinite(rule.customGpaScale.stepPerPoint) &&
            Array.isArray(rule.customGpaScale.segments),
          '自定义绩点制式配置无效',
        );
      }
    }
    for (const [field, collection] of [['activeScheduleId', 'schedules'], ['activeGradeYearId', 'gradeYears'], ['activeGradeRuleId', 'gradeRules']]) check(state[collection].some((row: Obj) => row.id === state[field]), '备份中的当前分组不存在');
    if ('periodPresets' in state) {
      check(Array.isArray(state.periodPresets), '作息方案列表无效');
      for (const preset of state.periodPresets) {
        check(object(preset) && typeof preset.id === 'string' && typeof preset.name === 'string' && Array.isArray(preset.periods) && preset.periods.length > 0, '作息方案结构无效');
        for (const period of preset.periods) check(object(period) && typeof period.startTime === 'string' && typeof period.endTime === 'string' && Number.isInteger(period.index), '作息方案节次无效');
      }
    }
    if ('defaultPeriodPresetId' in state) check(typeof state.defaultPeriodPresetId === 'string', '默认作息方案无效');
  }
  if (key === 'dark-study-whale-memory') for (const field of ['messages', 'memory', 'petMessages']) {
    check(Array.isArray(state[field]), '聊天记忆无效');
    state[field] = state[field].slice(-200).map((message: unknown) => {
      check(object(message) && typeof message.id === 'string' && typeof message.content === 'string' && ['user', 'assistant'].includes(message.role) && Number.isFinite(message.timestamp), '聊天消息无效');
      if (message.sticker !== undefined) check(isWhaleSticker(message.sticker), '聊天表情数据无效');
      if (message.sources !== undefined) check(Array.isArray(message.sources) && message.sources.every((source: unknown) => object(source) && typeof source.title === 'string' && typeof source.url === 'string' && /^https?:\/\//.test(source.url)), '聊天来源无效');
      // Pending course actions and device-local image files are not portable.
      const { actions: _actions, imageUri, ...rest } = message;
      return { ...rest, ...(typeof imageUri === 'string' && /^https?:\/\//.test(imageUri) ? { imageUri } : {}) };
    });
  }
  if (key === 'dark-study-whale-memory') {
    for (const field of ['active', 'autoMemory', 'autoReflect']) if (field in state) check(typeof state[field] === 'boolean', '记忆开关无效');
    check(Array.isArray(state.facts), '长期记忆无效');
    for (const fact of state.facts) check(object(fact) && typeof fact.id === 'string' && typeof fact.key === 'string' && typeof fact.text === 'string', '长期记忆条目无效');
    state.facts = state.facts.slice(-100);
    if ('episodes' in state) {
      check(Array.isArray(state.episodes), '情景回忆无效');
      for (const ep of state.episodes) check(object(ep) && typeof ep.id === 'string' && typeof ep.summary === 'string', '情景回忆条目无效');
      state.episodes = state.episodes.slice(-50);
    }
    if ('openLoops' in state) {
      check(Array.isArray(state.openLoops), '近期牵挂无效');
      for (const loop of state.openLoops) check(object(loop) && typeof loop.id === 'string' && typeof loop.topic === 'string', '牵挂条目无效');
      state.openLoops = state.openLoops.slice(-20);
    }
    if ('reflections' in state) {
      check(Array.isArray(state.reflections), '反思手账无效');
      for (const ref of state.reflections) check(object(ref) && typeof ref.id === 'string' && typeof ref.text === 'string', '反思条目无效');
      state.reflections = state.reflections.slice(-24);
    }
    if ('emotion' in state) check(object(state.emotion), '情绪状态无效');
    if ('bond' in state) check(object(state.bond), '羁绊数据无效');
  }
  if (key === 'dark-study-whale-persona') check(object(state.persona), '人设数据无效');
  if (key === 'dark-study-whale-pet') check(object(state.care), '桌宠数据无效');
  if (key === 'dark-study-desktop-pet') {
    for (const name of ['autoFollowBackground', 'showBubbles']) if (name in state) check(typeof state[name] === 'boolean', '桌面桌宠设置无效');
    if ('overlayMode' in state) check(['auto', 'always'].includes(state.overlayMode), '桌面桌宠显示模式无效');
    if ('panelTheme' in state) check(['auto', 'dark', 'light'].includes(state.panelTheme), '桌面桌宠主题无效');
    if ('tapAction' in state) check(['interact', 'panel'].includes(state.tapAction), '桌面桌宠交互设置无效');
    if ('petScale' in state) check(typeof state.petScale === 'number' && Number.isFinite(state.petScale) && state.petScale >= 0.5 && state.petScale <= 2, '桌面桌宠缩放设置无效');
    if ('petOpacity' in state) check(typeof state.petOpacity === 'number' && Number.isFinite(state.petOpacity) && state.petOpacity >= 0.2 && state.petOpacity <= 1, '桌面桌宠透明度设置无效');
  }
  if (key === 'dark-study-settings') {
    for (const name of ['farmWebSearch', 'reminderEnabled', 'showWeekend', 'showOtherWeeks', 'compactWeekGrid', 'whaleShareGrades', 'liveClassNotification', 'floatingNavBar', 'useLegacyBackdrop', 'showCourseAccentBar', 'minimalMode']) if (name in state) check(typeof state[name] === 'boolean', '偏好设置无效');
    for (const name of ['reminderMinutes', 'reminderCount']) if (name in state) check(Number.isFinite(state[name]), '提醒设置无效');
    if ('backgroundDim' in state) check(typeof state.backgroundDim === 'number' && Number.isFinite(state.backgroundDim) && state.backgroundDim >= 0 && state.backgroundDim <= 0.7, '背景遮罩设置无效');
    if ('defaultScheduleView' in state) check(['day', 'week'].includes(state.defaultScheduleView), '默认课表视图设置无效');
    if ('appearance' in state) check(['system', 'light', 'dark'].includes(state.appearance), '主题设置无效');
    if ('colorStyle' in state) check(['vivid', 'tinted', 'soft', 'monochrome'].includes(state.colorStyle), '配色风格设置无效');
    if ('tabAnimation' in state) state.tabAnimation = resolveTabAnimation(state.tabAnimation);
    if ('liquidGlassMode' in state) check(['none', 'standard', 'ultra'].includes(state.liquidGlassMode), '液态玻璃设置无效');
    if ('primaryColor' in state) {
      const cleanPrimary = normalizeHexColor(state.primaryColor);
      check(cleanPrimary !== null, '主题主色设置无效');
      state.primaryColor = cleanPrimary;
    }
    if ('backgroundMode' in state) {
      check(['gradient', 'solid', 'image'].includes(state.backgroundMode), '背景类型设置无效');
    }
    if ('backgroundSolidColor' in state) {
      const cleanBackground = normalizeHexColor(state.backgroundSolidColor);
      check(cleanBackground !== null, '纯色背景设置无效');
      state.backgroundSolidColor = cleanBackground;
    }
    if ('customColors' in state) {
      check(Array.isArray(state.customColors) && state.customColors.length <= 24, '自定义色板设置无效');
      const seen = new Set<string>();
      const cleanedColors: string[] = [];
      for (const item of state.customColors) {
        const cleanHex = normalizeHexColor(item);
        check(cleanHex !== null, '自定义色板含无效颜色值');
        if (!seen.has(cleanHex)) {
          seen.add(cleanHex);
          cleanedColors.push(cleanHex);
        }
      }
      state.customColors = cleanedColors;
    }
    if ('textScale' in state) check(typeof state.textScale === 'number' && Number.isFinite(state.textScale) && state.textScale >= 0.8 && state.textScale <= 1.4, '字体缩放设置无效');
    if ('material' in state) check(['prism', 'flat', 'glass', 'frosted', 'clear'].includes(state.material), '材质设置无效');
    if ('whalePhrase' in state) check(typeof state.whalePhrase === 'string' && state.whalePhrase.length >= 2 && state.whalePhrase.length <= 12, '召唤口令无效');
    if ('renderQuality' in state) check(['smooth', 'standard', 'beautiful'].includes(state.renderQuality), '画质设置无效');
    if ('gpaScale' in state) check(['five', 'four_std', 'four_pku', 'four_three', 'four_linear'].includes(state.gpaScale), '绩点制设置无效');
    if ('graduationCreditTargets' in state) {
      check(object(state.graduationCreditTargets), '毕业学分目标设置无效');
      const cleanedTargets: Record<string, number> = {};
      for (const [typeId, target] of Object.entries(state.graduationCreditTargets)) {
        check(
          typeof typeId === 'string' &&
            typeId.trim().length > 0 &&
            typeId.length <= 128 &&
            typeof target === 'number' &&
            Number.isFinite(target) &&
            target >= 0 &&
            target <= 1000,
          '毕业学分目标数值无效',
        );
        cleanedTargets[typeId.trim()] = Math.round(target * 100) / 100;
      }
      state.graduationCreditTargets = cleanedTargets;
    }
    if ('aiProvider' in state) check(isAiProviderId(state.aiProvider), 'AI 服务商设置无效');
    if ('aiBaseUrl' in state) {
      check(typeof state.aiBaseUrl === 'string' && state.aiBaseUrl.trim().length <= 512, 'AI 接口地址设置无效');
      const trimmedUrl = state.aiBaseUrl.trim();
      const normalizedUrl = trimmedUrl ? normalizeBaseUrl(trimmedUrl) : '';
      check(!trimmedUrl || normalizedUrl, 'AI 接口地址必须为有效的 http 或 https 地址');
      state.aiBaseUrl = normalizedUrl;
    }
    if ('aiTextModel' in state) {
      check(typeof state.aiTextModel === 'string' && !/[\r\n\t\u0000-\u001f\u007f]/.test(state.aiTextModel) && state.aiTextModel.trim().length <= 160, 'AI 文本模型设置无效');
      state.aiTextModel = state.aiTextModel.trim();
    }
    if ('aiVisionModel' in state) {
      check(typeof state.aiVisionModel === 'string' && !/[\r\n\t\u0000-\u001f\u007f]/.test(state.aiVisionModel) && state.aiVisionModel.trim().length <= 160, 'AI 视觉模型设置无效');
      state.aiVisionModel = state.aiVisionModel.trim();
    }
    if ('updateMirrorPrefix' in state) {
      check(typeof state.updateMirrorPrefix === 'string' && state.updateMirrorPrefix.trim().length <= 256, '更新镜像地址设置无效');
      const trimmedMirror = state.updateMirrorPrefix.trim();
      const normalizedMirror = trimmedMirror ? normalizeBaseUrl(trimmedMirror) : '';
      check(!trimmedMirror || (normalizedMirror && normalizedMirror.length < 256), '更新镜像地址必须为有效的 http 或 https 地址');
      state.updateMirrorPrefix = normalizedMirror ? `${normalizedMirror}/` : '';
    }
  }
  if (key === 'dark-study-widget-settings') {
    if ('shape' in state) check(['square', 'rectangle', 'large'].includes(state.shape), '小组件形状无效');
    if ('theme' in state) check(['system', 'dark', 'light'].includes(state.theme), '小组件主题无效');
    if ('style' in state) {
      check(['prism', 'glass', 'frosted', 'flat', 'porcelain', 'tinted'].includes(state.style), '小组件质感无效');
      state.style = resolveWidgetSurfaceStyle(state.style);
    }
    if ('mode' in state) check(['upcoming', 'today', 'week'].includes(state.mode), '小组件模式无效');
    if ('count' in state) check(Number.isFinite(state.count) && state.count >= 1 && state.count <= 5, '小组件数量无效');
  }
  if (key === 'dark-study-study-progress') {
    if ('attendanceByCourse' in state) {
      check(object(state.attendanceByCourse), '考勤记录无效');
      const cleanedMap: Obj = {};
      for (const [courseKey, list] of Object.entries(state.attendanceByCourse)) {
        check(typeof courseKey === 'string' && courseKey.length > 0 && courseKey.length <= 200 && Array.isArray(list), '考勤记录无效');
        const cleanedList = list.map((item: unknown) => {
          const rec = normalizeAttendanceRecord(item);
          check(rec !== null, '考勤记录条目无效');
          return rec;
        });
        cleanedMap[courseKey] = cleanedList.slice(0, 120);
      }
      state.attendanceByCourse = cleanedMap;
    }
    if ('customAbsenceLimits' in state) {
      check(object(state.customAbsenceLimits), '缺勤红线设置无效');
      const cleanedLimits: Obj = {};
      for (const [courseKey, limit] of Object.entries(state.customAbsenceLimits)) {
        check(typeof courseKey === 'string' && courseKey.length > 0 && courseKey.length <= 200 && typeof limit === 'number' && Number.isFinite(limit) && limit >= 1 && limit <= 60, '缺勤红线设置无效');
        cleanedLimits[courseKey] = Math.floor(limit);
      }
      state.customAbsenceLimits = cleanedLimits;
    }
    if ('focusLogs' in state) {
      check(Array.isArray(state.focusLogs), '专注记录无效');
      state.focusLogs = state.focusLogs.map((item: unknown) => {
        const log = normalizeCourseFocusLog(item);
        check(log !== null, '专注记录条目无效');
        return log;
      }).slice(0, 500);
    }
    if ('pendingFarmRewards' in state) {
      check(Array.isArray(state.pendingFarmRewards), '待结算奖励无效');
      state.pendingFarmRewards = state.pendingFarmRewards.map((item: unknown) => {
        const reward = normalizePendingFarmReward(item);
        check(reward !== null, '待结算奖励条目无效');
        return reward;
      }).slice(0, 100);
    }
  }
  if (key === 'dark-study-peer-schedules') {
    if ('peers' in state) {
      check(Array.isArray(state.peers), '好友课表数据无效');
      for (const peer of state.peers) {
        check(
          object(peer) &&
            typeof peer.id === 'string' &&
            peer.id.length > 0 &&
            typeof peer.nickname === 'string' &&
            typeof peer.scheduleName === 'string' &&
            Number.isFinite(peer.totalWeeks) &&
            peer.totalWeeks >= 1 &&
            Array.isArray(peer.courses),
          '好友课表数据无效',
        );
        if (peer.active !== undefined) check(typeof peer.active === 'boolean', '好友课表状态无效');
        if (peer.startDate !== undefined) check(typeof peer.startDate === 'string', '好友课表日期无效');
        if (peer.color !== undefined) check(['sky', 'violet', 'emerald', 'amber', 'rose', 'cyan'].includes(peer.color), '好友课表颜色无效');
        if (peer.importedAt !== undefined) check(typeof peer.importedAt === 'number' && Number.isFinite(peer.importedAt), '好友课表导入时间无效');
        for (const c of peer.courses) {
          check(
            object(c) &&
              typeof c.n === 'string' &&
              Number.isInteger(c.d) &&
              c.d >= 1 &&
              c.d <= 7 &&
              Number.isInteger(c.s) &&
              c.s >= 1 &&
              Number.isInteger(c.e) &&
              c.e >= c.s &&
              Array.isArray(c.w) &&
              c.w.every((w: unknown) => Number.isInteger(w) && Number(w) > 0),
            '好友课表课程数据无效',
          );
        }
      }
      state.peers = state.peers.slice(0, 50);
    }
  }
  return { state, version: value.version ?? 0 };
}
function cleanBackup(value: unknown): Backup {
  safeTree(value);
  check(object(value) && value.format === 'dark-study-backup' && value.version === 1 && object(value.data), '备份格式或版本不兼容');
  check(typeof value.createdAt === 'string' && Number.isFinite(Date.parse(value.createdAt)), '备份日期无效');
  const data: Backup['data'] = {};
  for (const key of Object.keys(value.data)) {
    check(BACKUP_KEYS.includes(key as BackupKey), '备份包含不支持的数据模块');
    data[key as BackupKey] = cleanModule(key as BackupKey, value.data[key]);
  }
  check(Object.keys(data).length, '备份中没有可恢复的数据');
  return { format: 'dark-study-backup', version: 1, createdAt: value.createdAt, data };
}
export function parseBackup(text: string): Backup {
  check(utf8ByteLength(text, MAX_BACKUP_JSON_BYTES) <= MAX_BACKUP_JSON_BYTES, '备份文件超过 20 MB');
  let value: unknown;
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('文件不是有效的 JSON 备份'); }
  return cleanBackup(value);
}

/** Keep the JSON size limit without creating a full backup string and parsing it again. */
export function validateBackup(backup: Backup): Backup {
  const cleaned = cleanBackup(backup);
  let length = utf8ByteLength(JSON.stringify({ ...cleaned, data: {} }));
  let separator = 0;
  for (const key of Object.keys(cleaned.data) as BackupKey[]) {
    length += separator + JSON.stringify(key).length + 1;
    length += utf8ByteLength(JSON.stringify(cleaned.data[key]), MAX_BACKUP_JSON_BYTES - length);
    check(length <= MAX_BACKUP_JSON_BYTES, '备份文件超过 20 MB');
    separator = 1;
  }
  return cleaned;
}
const RAW_STRING_KEYS = new Set<BackupKey>([
  'dark-study-whale-voice',
  'dark-study-sound-effects',
  'dark-study-night-visits',
]);
export function createBackup(records: readonly (readonly [string, string | null])[], at = new Date()): Backup {
  const data: Backup['data'] = {};
  for (const [key, raw] of records) if (raw !== null && BACKUP_KEYS.includes(key as BackupKey)) data[key as BackupKey] = RAW_STRING_KEYS.has(key as BackupKey) ? raw : JSON.parse(raw);
  return validateBackup({ format: 'dark-study-backup', version: 1, createdAt: at.toISOString(), data });
}
const backupModuleGroups: [string, readonly BackupKey[]][] = [
  ['课表与成绩', ['dark-study-storage']],
  ['应用偏好', ['dark-study-settings']],
  ['聊天与记忆', ['dark-study-whale-memory']],
  ['鲸鱼人设', ['dark-study-whale-persona']],
  ['鲸鱼宠物', ['dark-study-whale-pet']],
  ['悬浮桌宠', ['dark-study-desktop-pet']],
  ['桌面小组件', ['dark-study-widget-settings']],
  ['语音与音效', ['dark-study-whale-voice', 'dark-study-whale-voice-config', 'dark-study-sound-effects']],
  ['农场', ['dark-study-farm', 'dark-study-farm-life-settings', 'dark-study-farm-life-log']],
  ['学习记录', ['dark-study-study-progress']],
  ['好友课表', ['dark-study-peer-schedules']],
  ['星空记录', NIGHT_SKY_BACKUP_KEYS],
];

export function backupModuleNames(backup: Backup): string[] {
  return backupModuleGroups
    .filter(([, keys]) => keys.some(key => Object.hasOwn(backup.data, key)))
    .map(([name]) => name);
}

export function backupSummary(backup: Backup) {
  const main = backup.data['dark-study-storage'] as Obj | undefined;
  const whale = backup.data['dark-study-whale-memory'] as Obj | undefined;
  const farm = backup.data['dark-study-farm'] as Obj | undefined;
  const messages = new Set<string>();
  for (const field of ['messages', 'memory', 'petMessages']) {
    for (const message of whale?.state[field] ?? []) messages.add(message.id);
  }
  return { modules: Object.keys(backup.data).length, schedules: main?.state.schedules.length ?? 0,
    courses: main?.state.schedules.reduce((count: number, s: Obj) => count + s.courses.length, 0) ?? 0,
    grades: main?.state.grades.length ?? 0,
    messages: messages.size,
    farm: !!farm, coins: farm?.coins ?? 0 };
}
function union(current: Obj[], incoming: Obj[], cap = 30000) {
  const merged = current.slice(0, cap);
  if (merged.length === cap) return merged;
  const seen = new Set(merged.map(row => row.id));
  for (const row of incoming) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    merged.push(row);
    if (merged.length === cap) break;
  }
  return merged;
}
export function buildRestorePlan(
  backup: Backup,
  current: readonly (readonly [string, string | null])[],
  mode: 'replace' | 'merge',
  { conflicts = new Set<string>() }: { conflicts?: Set<string> } = {},
): [string, string][] {
  const disk = new Map(current);
  const plan: [string, string][] = Object.entries(backup.data).map(([name, raw]) => {
    const key = name as BackupKey;
    let incoming = cleanModule(key, raw) as Obj;
    const existingRaw = disk.get(key);
    let existing: any;
    const preserveCourseTasks = key === 'dark-study-storage' && !('courseTasks' in incoming.state);
    if (existingRaw != null && (mode === 'merge' || key === 'dark-study-settings' || preserveCourseTasks)) {
      if (RAW_STRING_KEYS.has(key)) {
        existing = existingRaw;
      } else {
        try { existing = JSON.parse(existingRaw); } catch { existing = undefined; }
      }
    }
    if (key === 'dark-study-settings') incoming = { ...incoming, state: { ...incoming.state, apiKey: existing?.state?.apiKey ?? '', backgroundImage: existing?.state?.backgroundImage ?? null } };
    if (preserveCourseTasks && Array.isArray(existing?.state?.courseTasks)) {
      incoming.state.courseTasks = normalizeCourseTasks(existing.state.courseTasks);
    }
    if (mode === 'merge' && existing !== undefined) {
      if (key === 'dark-study-storage') {
        const remote = incoming.state;
        const local = object(existing.state) ? existing.state : {};
        incoming = { ...incoming, state: { ...remote, ...local } };
        for (const [field, label, active] of [
          ['schedules', '课表', 'activeScheduleId'],
          ['grades', '成绩', null],
          ['gradeYears', '学年', 'activeGradeYearId'],
          ['gradeTypes', '成绩类别', null],
          ['gradeRules', '绩点规则', 'activeGradeRuleId'],
          ['periodPresets', '作息方案', 'defaultPeriodPresetId'],
          ['courseTasks', '课程待办', null],
        ] as const) {
          if (!Array.isArray(remote[field])) continue;
          const localRows = Array.isArray(local[field]) ? local[field] : [];
          const rows = mergeBackupRows(localRows, remote[field], label, conflicts,
            field === 'courseTasks' ? 3000 : undefined);
          if (active && !rows.length && (localRows.length || remote[field].length)) {
            conflicts.add(label + '至少保留一项');
            rows.push(localRows[0] ?? remote[field][0]);
          }
          incoming.state[field] = rows;
          if (active && rows.length && !rows.some(row => row.id === incoming.state[active])) {
            incoming.state[active] = rows[0].id;
          }
        }
        incoming.state.courseTasks = normalizeCourseTasks(incoming.state.courseTasks);
        if (Array.isArray(local.taskFarmRewards) || Array.isArray(remote.taskFarmRewards)) {
          incoming.state.taskFarmRewards = union(local.taskFarmRewards ?? [], remote.taskFarmRewards ?? []);
        }
      } else if (key === 'dark-study-whale-memory') {
        const remote = incoming.state;
        const local = object(existing.state) ? existing.state : {};
        incoming = { ...incoming, state: { ...remote, ...local } };
        for (const field of ['messages', 'memory', 'petMessages']) {
          incoming.state[field] = union(Array.isArray(local[field]) ? local[field] : [], remote[field])
            .sort((a: Obj, b: Obj) => a.timestamp - b.timestamp || a.id.localeCompare(b.id))
            .slice(-200);
        }
        for (const [field, limit] of [
          ['facts', 100], ['episodes', 50], ['openLoops', 20], ['reflections', 24],
        ] as const) {
          if (Array.isArray(local[field]) || Array.isArray(remote[field])) {
            incoming.state[field] = union(local[field] ?? [], remote[field] ?? [], limit);
          }
        }
      } else if (key === 'dark-study-study-progress') {
        const existingState = existing.state ?? {};
        const incomingState = incoming.state ?? {};
        const mergedAttendance: Obj = {};
        const allKeys = new Set([
          ...Object.keys(existingState.attendanceByCourse ?? {}),
          ...Object.keys(incomingState.attendanceByCourse ?? {}),
        ]);
        for (const courseKey of allKeys) {
          const mergedList = union(
            existingState.attendanceByCourse?.[courseKey] ?? [],
            incomingState.attendanceByCourse?.[courseKey] ?? [],
            120,
          );
          mergedList.sort((a: Obj, b: Obj) => b.at - a.at);
          mergedAttendance[courseKey] = mergedList;
        }
        const mergedFocus = union(
          existingState.focusLogs ?? [],
          incomingState.focusLogs ?? [],
          500,
        ).sort((a: Obj, b: Obj) => b.at - a.at);
        const mergedRewards = union(
          existingState.pendingFarmRewards ?? [],
          incomingState.pendingFarmRewards ?? [],
          100,
        );
        incoming = {
          ...incoming,
          state: {
            ...incomingState,
            ...existingState,
            attendanceByCourse: mergedAttendance,
            customAbsenceLimits: {
              ...(incomingState.customAbsenceLimits ?? {}),
              ...(existingState.customAbsenceLimits ?? {}),
            },
            focusLogs: mergedFocus,
            pendingFarmRewards: mergedRewards,
          },
        };
      } else if (key === 'dark-study-peer-schedules') {
        incoming = {
          ...incoming,
          state: {
            ...incoming.state,
            ...(existing.state ?? {}),
            peers: union(existing.state?.peers ?? [], incoming.state?.peers ?? [], 50),
          },
        };
      } else if (key === 'dark-study-night-visits') {
        const existingNum = Number(existing);
        const incomingNum = Number(incoming);
        const mergedVisits = Math.max(
          Number.isFinite(existingNum) && existingNum > 0 ? Math.floor(existingNum) : 0,
          Number.isFinite(incomingNum) && incomingNum > 0 ? Math.floor(incomingNum) : 0,
        );
        return [key, String(mergedVisits)];
      } else if (key === 'dark-study-night-chronicle' && object(existing)) {
        const unionStr = (a: unknown, b: unknown, cap = 32): string[] => {
          const seen = new Set<string>();
          const merged: string[] = [];
          for (const list of [a, b]) {
            if (!Array.isArray(list)) continue;
            for (const item of list) {
              if (typeof item === 'string' && item.trim() && !seen.has(item.trim())) {
                seen.add(item.trim());
                merged.push(item.trim());
              }
              if (merged.length >= cap) break;
            }
          }
          return merged;
        };
        const maxInt = (a: unknown, b: unknown) => Math.max(
          typeof a === 'number' && Number.isFinite(a) && a > 0 ? Math.floor(a) : 0,
          typeof b === 'number' && Number.isFinite(b) && b > 0 ? Math.floor(b) : 0,
        );
        const lastConstellationId =
          typeof existing.lastConstellationId === 'string' && existing.lastConstellationId.trim()
            ? existing.lastConstellationId.trim()
            : incoming.lastConstellationId;
        incoming = {
          visits: maxInt(existing.visits, incoming.visits),
          totalStarsCollected: maxInt(existing.totalStarsCollected, incoming.totalStarsCollected),
          unlockedConstellations: unionStr(existing.unlockedConstellations, incoming.unlockedConstellations),
          owlPathUnlocked: Boolean(existing.owlPathUnlocked || incoming.owlPathUnlocked),
          ...(lastConstellationId ? { lastConstellationId } : {}),
          secretBadges: unionStr(existing.secretBadges, incoming.secretBadges),
          wishesSent: maxInt(existing.wishesSent, incoming.wishesSent),
          meteorsTapped: maxInt(existing.meteorsTapped, incoming.meteorsTapped),
        };
      } else if (key === 'dark-study-night-favorites' && Array.isArray(existing)) {
        incoming = union(existing, Array.isArray(incoming) ? incoming : [], 40);
      } else if (key === 'dark-study-night-wishes' && Array.isArray(existing)) {
        incoming = union(existing, Array.isArray(incoming) ? incoming : [], 30)
          .sort((a: Obj, b: Obj) => b.createdAt - a.createdAt);
      } else return [key, existingRaw!] as [string, string];
    }
    return [key, RAW_STRING_KEYS.has(key) ? String(incoming) : JSON.stringify(incoming)];
  });

  // In replace mode, keep legacy night visits synchronized when chronicle is restored alone.
  if (
    mode === 'replace' &&
    Object.hasOwn(backup.data, 'dark-study-night-chronicle') &&
    !Object.hasOwn(backup.data, 'dark-study-night-visits')
  ) {
    const chronicle = cleanModule('dark-study-night-chronicle', backup.data['dark-study-night-chronicle']) as Obj;
    plan.push(['dark-study-night-visits', String(chronicle.visits ?? 0)]);
  }

  return plan;
}
