import {
  chat,
  chatAgentTurn,
  chatJson,
  DeepSeekError,
  TEXT_MODEL,
  type ChatContent,
} from "@/services/deepseek";
import { formatRecentUndoMemoryPrompt } from "@/services/assistantSchedule";
import { runWhaleAgent } from "@/services/whaleAgent";
import { getCourseTime } from "@/utils/time";
import type {
  AssistantAction,
  GpaScaleId,
  GradeRecord,
  GradeRule,
  GradeType,
  GradeYear,
  PetActionKind,
  Schedule,
} from "@/types";
import { createWhaleContext, formatTimeContext, type WhaleLiveStudySnapshot } from "@/services/whaleContext";
import { maybeScheduleWhaleReflection } from "@/services/whaleReflection";
import { recentWhaleHistory, type WhaleHistoryMessage } from "@/utils/whaleMemory";
import {
  buildWhalePersonaPrompt,
  DEFAULT_WHALE_AGENT_CONFIG,
  getWhaleAgentConfig,
  normalizeWhalePersona,
  renderPersonaText,
  type WhaleAgentSkills,
} from "@/utils/whalePersona";
import { useWhalePersona } from "@/store/useWhalePersona";
import {
  formatTaskBrief,
  getUpcomingTasks,
  type CourseTask,
} from "@/utils/courseTasks";
import {
  computeWeeklyFreeSlots,
  sanitizeAddTaskAction,
  summarizeAttendanceRisks,
  summarizeGradesForCopilot,
  summarizeRecentFocus,
  type AttendanceEntryLike,
  type FocusLogLike,
} from "@/utils/studyCopilot";
import { resolveWhaleSticker, WHALE_EXPRESSION_INSTRUCTIONS, type WhaleStickerId } from "@/utils/whaleExpression";
import {
  describeCurrentAppearanceSettings,
  sanitizeWhaleThemePatch,
} from "@/utils/whaleThemeControl";

/* -------------------------------------------------------------------------- */
/*  课程表助手                                                                  */
/* -------------------------------------------------------------------------- */

export interface AssistantContext {
  schedule: Schedule;
  weekIndex: number;
  /** 全部课表（供新建 / 合并课表指令定位目标） */
  schedules: { id: string; name: string }[];
  /** 作者 door 召唤后开启的「蓝色大肥鱼」人格 */
  persona?: "whale";
  /** 可选：显式传入课程任务列表；省略时自动读取 useStore 中的 courseTasks */
  courseTasks?: readonly CourseTask[];
  /** 可选：显式覆盖是否允许向大肥鱼传入成绩摘要；省略时读取 useSettings.whaleShareGrades */
  shareGrades?: boolean;
  /** 可选：显式传入成绩上下文（测试环境安全） */
  grades?: readonly GradeRecord[];
  gradeYears?: readonly GradeYear[];
  gradeTypes?: readonly GradeType[];
  gradeRule?: GradeRule;
  gpaScale?: GpaScaleId;
  /** 可选：显式传入考勤与专注记录（测试环境安全） */
  attendanceByCourse?: Readonly<Record<string, readonly AttendanceEntryLike[]>>;
  customAbsenceLimits?: Readonly<Record<string, number>>;
  focusLogs?: readonly FocusLogLike[];
}

export interface AssistantResult {
  reply: string;
  sticker?: WhaleStickerId | null;
  /** 课表操作 + 用户专属的额外操作（仅在 whale 人格下可能出现） */
  actions: AssistantAction[];
  /** DeepSeek 官方联网搜索返回的参考来源（一步到位，无需二次气泡） */
  sources?: { title: string; url: string }[];
  /** 是否在本轮启用了深度思考或官方联网检索 */
  usedThinking?: boolean;
  usedWebSearch?: boolean;
  /**
   * 人格切换意图：由模型按语义判断，不依赖固定口令。
   * - summon：普通状态下识别到用户在召唤大肥鱼
   * - dismiss：鲸鱼状态下识别到用户想让大肥鱼退下
   */
  intent?: "summon" | "dismiss";
}

function readCourseTasksSafe(ctx?: AssistantContext): readonly CourseTask[] {
  if (ctx?.courseTasks) return ctx.courseTasks;
  try {
    // 延迟加载避免仅测试课表解析器的孤立 Node 环境触发 AsyncStorage / RN 依赖
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@/store/useStore") as {
      useStore?: { getState?: () => { courseTasks?: CourseTask[] } };
    };
    const list = mod?.useStore?.getState?.().courseTasks;
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function readWhaleSkillsSafe(): WhaleAgentSkills {
  try {
    const rawPersona = useWhalePersona?.getState?.().persona;
    if (!rawPersona) return { ...DEFAULT_WHALE_AGENT_CONFIG.skills };
    return getWhaleAgentConfig(normalizeWhalePersona(rawPersona)).skills;
  } catch {
    return { ...DEFAULT_WHALE_AGENT_CONFIG.skills };
  }
}

function readWhaleWebSearchEnabledSafe(): boolean {
  try {
    const rawPersona = useWhalePersona?.getState?.().persona;
    if (!rawPersona) {
      return typeof DEFAULT_WHALE_AGENT_CONFIG.webSearchEnabled === "boolean"
        ? DEFAULT_WHALE_AGENT_CONFIG.webSearchEnabled
        : true;
    }
    const cfg = getWhaleAgentConfig(normalizeWhalePersona(rawPersona));
    return typeof cfg?.webSearchEnabled === "boolean" ? cfg.webSearchEnabled : true;
  } catch {
    return true;
  }
}

function readWhaleShareGradesSafe(ctx?: AssistantContext): boolean {
  if (typeof ctx?.shareGrades === "boolean") return ctx.shareGrades;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@/store/useSettings") as {
      useSettings?: { getState?: () => { whaleShareGrades?: boolean } };
    };
    const value = mod?.useSettings?.getState?.().whaleShareGrades;
    return typeof value === "boolean" ? value : true;
  } catch {
    return true;
  }
}

function readGradesContextSafe(ctx?: AssistantContext): {
  grades: readonly GradeRecord[];
  gradeYears: readonly GradeYear[];
  gradeTypes: readonly GradeType[];
  rule?: GradeRule;
  scale: GpaScaleId;
} {
  let scale: GpaScaleId = ctx?.gpaScale ?? "five";
  if (!ctx?.gpaScale) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const settingsMod = require("@/store/useSettings") as {
        useSettings?: { getState?: () => { gpaScale?: GpaScaleId } };
      };
      const storeScale = settingsMod?.useSettings?.getState?.().gpaScale;
      if (storeScale) scale = storeScale;
    } catch {
      // 忽略孤立测试环境
    }
  }

  if (ctx?.grades) {
    return {
      grades: ctx.grades,
      gradeYears: ctx.gradeYears ?? [],
      gradeTypes: ctx.gradeTypes ?? [],
      rule: ctx.gradeRule,
      scale,
    };
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const storeMod = require("@/store/useStore") as {
      useStore?: {
        getState?: () => {
          grades?: GradeRecord[];
          gradeYears?: GradeYear[];
          gradeTypes?: GradeType[];
          gradeRules?: GradeRule[];
          activeGradeRuleId?: string;
        };
      };
    };
    const st = storeMod?.useStore?.getState?.();
    const rules = Array.isArray(st?.gradeRules) ? st.gradeRules : [];
    const rule =
      ctx?.gradeRule ??
      rules.find((r) => r.id === st?.activeGradeRuleId) ??
      rules[0];
    return {
      grades: Array.isArray(st?.grades) ? st.grades : [],
      gradeYears: ctx?.gradeYears ?? (Array.isArray(st?.gradeYears) ? st.gradeYears : []),
      gradeTypes: ctx?.gradeTypes ?? (Array.isArray(st?.gradeTypes) ? st.gradeTypes : []),
      rule,
      scale,
    };
  } catch {
    return { grades: [], gradeYears: [], gradeTypes: [], scale };
  }
}

function readStudyProgressSafe(ctx?: AssistantContext): {
  attendanceByCourse?: Readonly<Record<string, readonly AttendanceEntryLike[]>>;
  customAbsenceLimits?: Readonly<Record<string, number>>;
  focusLogs?: readonly FocusLogLike[];
} {
  if (
    ctx?.attendanceByCourse !== undefined ||
    ctx?.customAbsenceLimits !== undefined ||
    ctx?.focusLogs !== undefined
  ) {
    return {
      attendanceByCourse: ctx.attendanceByCourse,
      customAbsenceLimits: ctx.customAbsenceLimits,
      focusLogs: ctx.focusLogs,
    };
  }
  try {
    // 延迟读取学习进度 store（若尚未落地或处于精简 Node 单测中则安全降级为空）
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@/store/useStudyProgress") as {
      useStudyProgress?: {
        getState?: () => {
          attendanceByCourse?: Record<string, AttendanceEntryLike[]>;
          customAbsenceLimits?: Record<string, number>;
          focusLogs?: FocusLogLike[];
        };
      };
    };
    const st = mod?.useStudyProgress?.getState?.();
    if (!st) return {};
    return {
      attendanceByCourse: st.attendanceByCourse,
      customAbsenceLimits: st.customAbsenceLimits,
      focusLogs: st.focusLogs,
    };
  } catch {
    return {};
  }
}

export { sanitizeAddTaskAction };

const SCHEDULE_ACTION_TYPES = new Set([
  "add",
  "remove",
  "update",
  "create_schedule",
  "merge_schedule",
  "add_task",
  "undo_schedule_change",
]);

const WHALE_ACTION_TYPES = new Set([
  "set_summon_phrase",
  "set_theme",
  "set_background",
  "web_search",
  "generate_image",
  "summon_pet",
  "dismiss_pet",
  "forget_memory",
]);

function isWhaleActionPermitted(
  type: string,
  skills: WhaleAgentSkills,
  webSearchEnabled: boolean,
): boolean {
  if (type === "web_search") return webSearchEnabled;
  if (type === "set_theme" || type === "set_background" || type === "set_summon_phrase") {
    return skills.wallpaper;
  }
  if (type === "generate_image") return skills.image;
  if (type === "summon_pet" || type === "dismiss_pet") return skills.pet;
  return true;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function filterAssistantActions(
  rawList: readonly unknown[],
  allowWhale: boolean,
  schedule?: Schedule,
): AssistantAction[] {
  const skills = allowWhale ? readWhaleSkillsSafe() : null;
  const webSearchEnabled = allowWhale ? readWhaleWebSearchEnabledSafe() : false;
  const out: AssistantAction[] = [];
  for (const item of rawList) {
    if (!isPlainRecord(item)) continue;
    const record = item;
    const type = record.type;
    if (typeof type !== "string") continue;
    if (type === "add_task") {
      if (skills && !skills.schedule) continue;
      const sanitized = sanitizeAddTaskAction(item, schedule);
      if (sanitized) out.push(sanitized);
      continue;
    }
    if (SCHEDULE_ACTION_TYPES.has(type)) {
      if (skills && !skills.schedule) continue;
      if (type === "add") {
        if (!isPlainRecord(record.course)) continue;
        if (!readNonEmptyString(record.course.name)) continue;
        if (
          record.course.weekday !== undefined &&
          !Number.isFinite(Number(record.course.weekday))
        ) {
          continue;
        }
        if (
          record.course.startPeriod !== undefined &&
          !Number.isFinite(Number(record.course.startPeriod))
        ) {
          continue;
        }
        if (
          record.course.endPeriod !== undefined &&
          !Number.isFinite(Number(record.course.endPeriod))
        ) {
          continue;
        }
        out.push(item as AssistantAction);
      } else if (type === "remove") {
        if (!readNonEmptyString(record.courseId) && !readNonEmptyString(record.courseName)) {
          continue;
        }
        out.push(item as AssistantAction);
      } else if (type === "update") {
        if (!readNonEmptyString(record.courseId) && !readNonEmptyString(record.courseName)) {
          continue;
        }
        if (!isPlainRecord(record.patch) || Object.keys(record.patch).length === 0) {
          continue;
        }
        if (
          record.targetWeeks !== undefined &&
          (!Array.isArray(record.targetWeeks) ||
            record.targetWeeks.length === 0 ||
            record.targetWeeks.some((w) => !Number.isInteger(w) || (w as number) < 1))
        ) {
          continue;
        }
        if (
          record.targetWeekday !== undefined &&
          (!Number.isInteger(record.targetWeekday) ||
            (record.targetWeekday as number) < 1 ||
            (record.targetWeekday as number) > 7)
        ) {
          continue;
        }
        out.push(item as AssistantAction);
      } else if (type === "create_schedule") {
        const scheduleName = readNonEmptyString(record.scheduleName);
        if (!scheduleName) continue;
        out.push({ type: "create_schedule", scheduleName });
      } else if (type === "merge_schedule") {
        const sourceScheduleName = readNonEmptyString(record.sourceScheduleName);
        if (!sourceScheduleName) continue;
        out.push({ type: "merge_schedule", sourceScheduleName });
      } else if (type === "undo_schedule_change") {
        if (record.recordId !== undefined && typeof record.recordId !== "string") continue;
        if (record.label !== undefined && typeof record.label !== "string") continue;
        const recordId = readNonEmptyString(record.recordId) ?? undefined;
        const label = readNonEmptyString(record.label) ?? undefined;
        out.push({
          type: "undo_schedule_change",
          ...(recordId ? { recordId } : {}),
          ...(label ? { label } : {}),
        });
      }
      continue;
    }
    if (
      allowWhale &&
      WHALE_ACTION_TYPES.has(type) &&
      (!skills || isWhaleActionPermitted(type, skills, webSearchEnabled))
    ) {
      if (type === "set_theme") {
        const patch = sanitizeWhaleThemePatch(record.patch ?? record);
        if (patch) out.push({ type: "set_theme", patch });
      } else if (type === "set_summon_phrase") {
        const phrase = readNonEmptyString(record.phrase);
        if (phrase) out.push({ type: "set_summon_phrase", phrase });
      } else if (type === "set_background") {
        const tint = readNonEmptyString(record.tint);
        if (!tint) continue;
        const effect =
          record.effect === "aurora" || record.effect === "plain"
            ? record.effect
            : undefined;
        out.push({ type: "set_background", tint, ...(effect ? { effect } : {}) });
      } else if (type === "web_search") {
        const query = readNonEmptyString(record.query);
        if (query) out.push({ type: "web_search", query });
      } else if (type === "generate_image") {
        const prompt = readNonEmptyString(record.prompt);
        if (!prompt) continue;
        const size =
          record.size === "portrait" ||
          record.size === "landscape" ||
          record.size === "square"
            ? record.size
            : undefined;
        out.push({ type: "generate_image", prompt, ...(size ? { size } : {}) });
      } else if (
        type === "summon_pet" ||
        type === "dismiss_pet" ||
        type === "forget_memory"
      ) {
        out.push({ type });
      }
    }
  }
  return out;
}

/** 从课表上下文、成绩与学习进度提取今日课程、下节课、近期作业/考试、空课、成绩、考勤预警与专注摘要（测试环境安全） */
export function buildLiveSnapshotFromCtx(
  ctx?: AssistantContext,
  now = new Date(),
): WhaleLiveStudySnapshot {
  const nowMs = now.getTime();
  const snapshot: WhaleLiveStudySnapshot = { nowLabel: formatTimeContext(nowMs) };
  const allowSchedule = readWhaleSkillsSafe().schedule;

  if (allowSchedule) {
    const upcomingTasks = getUpcomingTasks(readCourseTasksSafe(ctx), nowMs, 5);
    if (upcomingTasks.length) {
      snapshot.pendingTasks = upcomingTasks
        .map((t) => formatTaskBrief(t, nowMs))
        .join("；");
    }

    if (ctx?.schedule) {
      const freeSlots = computeWeeklyFreeSlots(ctx.schedule, ctx.weekIndex);
      if (freeSlots) snapshot.freeSlots = freeSlots;
    }

    if (readWhaleShareGradesSafe(ctx)) {
      const { grades, gradeYears, gradeTypes, rule, scale } = readGradesContextSafe(ctx);
      const gradesSummary = summarizeGradesForCopilot(
        grades,
        gradeYears,
        gradeTypes,
        rule,
        scale,
      );
      if (gradesSummary) snapshot.gradesSummary = gradesSummary;
    }
  }

  const progress = readStudyProgressSafe(ctx);
  if (allowSchedule && ctx?.schedule && progress.attendanceByCourse) {
    const alerts = summarizeAttendanceRisks(
      ctx.schedule,
      progress.attendanceByCourse,
      progress.customAbsenceLimits,
    );
    if (alerts) snapshot.attendanceAlerts = alerts;
  }
  if (progress.focusLogs?.length) {
    const focusSummary = summarizeRecentFocus(progress.focusLogs, nowMs);
    if (focusSummary) snapshot.focusSummary = focusSummary;
  }

  if (allowSchedule && ctx?.schedule?.courses?.length) {
    const weekday = now.getDay() === 0 ? 7 : now.getDay();
    const todayList = ctx.schedule.courses
      .filter((c) => c.weekday === weekday && c.weeks.includes(ctx.weekIndex))
      .map((c) => ({
        course: c,
        time: getCourseTime(ctx.schedule.periods ?? [], c.startPeriod, c.endPeriod, c),
      }))
      .sort((a, b) => a.time.startMinutes - b.time.startMinutes);
    if (!todayList.length) {
      snapshot.todayCourses = "今天没有排课";
    } else {
      snapshot.todayCourses = todayList
        .slice(0, 6)
        .map(
          ({ course, time }) =>
            `${course.name}(${time.startTime}${course.classroom ? `@${course.classroom}` : ""})`,
        )
        .join("、");
      const nowMin = now.getHours() * 60 + now.getMinutes();
      const upcoming = todayList.find(({ time }) => time.startMinutes > nowMin);
      if (upcoming) {
        const diff = upcoming.time.startMinutes - nowMin;
        if (diff <= 90) {
          snapshot.nextCourseHint = `${diff} 分钟后是「${upcoming.course.name}」${upcoming.course.classroom ? `（${upcoming.course.classroom}）` : ""}`;
        }
      }
    }
  }

  return snapshot;
}

/** 自然语言改课表：模型返回对话文本 + 可一键应用的操作（支持批量）；大肥鱼模式优先走 DeepSeek 原生 Tool-Calling Agent */
export async function askAssistant(
  history: WhaleHistoryMessage[],
  ctx: AssistantContext,
  apiKey: string,
  signal?: AbortSignal,
  opts?: { onStatus?: (status: string) => void },
): Promise<AssistantResult> {
  // 大肥鱼人格在具备原生 Agent 传输能力时，优先使用 DeepSeek 官方内置搜索 + 原生 Function Calling Agent
  if (ctx.persona === "whale" && typeof chatAgentTurn === "function") {
    try {
      const agentRes = await runWhaleAgent(history, apiKey, {
        scheduleCtx: {
          schedule: ctx.schedule,
          weekIndex: ctx.weekIndex,
          schedules: ctx.schedules,
        },
        liveSnapshot: buildLiveSnapshotFromCtx(ctx),
        signal,
        onStatus: opts?.onStatus,
      });
      return {
        reply: agentRes.reply,
        sticker: agentRes.sticker,
        actions: agentRes.actions,
        sources: agentRes.sources,
        usedThinking: agentRes.usedThinking,
        usedWebSearch: agentRes.usedWebSearch,
        intent: agentRes.intent,
      };
    } catch (err) {
      // 仅在第三方网关完全不支持 tools 返回 400 时才优雅降级到旧 JSON 协议，其余错误直接抛出
      if (
        signal?.aborted ||
        !(err instanceof DeepSeekError) ||
        err.status !== 400
      ) {
        throw err;
      }
    }
  }

  const whaleSkills = ctx.persona === "whale" ? readWhaleSkillsSafe() : null;
  const webSearchEnabled = ctx.persona === "whale" ? readWhaleWebSearchEnabledSafe() : false;
  const allowSchedule = whaleSkills ? whaleSkills.schedule : true;
  const whaleContext =
    ctx.persona === "whale" ? createWhaleContext(history, true, buildLiveSnapshotFromCtx(ctx)) : undefined;
  const coursesBrief = allowSchedule
    ? ctx.schedule.courses
        .map(
          (c) =>
            `- [${c.id}] ${c.name} | 周${c.weekday} 第${c.startPeriod}-${c.endPeriod}节 ${c.startTime ?? ""}–${c.endTime ?? ""} | ${
              c.classroom || "未知教室"
            } | ${c.teacher || "未知教师"} | 周次[${c.weeks.join(",")}]`,
        )
        .join("\n")
    : "";
  const appearanceSummary =
    whaleSkills?.wallpaper ? describeCurrentAppearanceSettings() : "";

  /**
   * 蓝色大肥鱼人格：DeepSeek 鲸鱼娘的同人设定（蓝发、鲸鱼尾、微胖、爱吃白饭、爱摸鱼）。
   * 只有作者 door 通过隐藏口令召唤后才启用，普通用户看到的仍是正常课表助手。
   */
  const whalePersona =
    ctx.persona === "whale"
      ? `

【当前人格：鲸鱼角色】
${whaleContext?.prompt}
${WHALE_EXPRESSION_INSTRUCTIONS}
${allowSchedule ? "- 用户让你改课表时，仍然必须准确输出 actions。" : "- 当前「读取与操作课表」技能已关闭，不要猜测或修改课表与待办。"}
- 额外能力（直接写进 reply，不要生成 action）：
  1. 今日运势：宜 / 忌 / 幸运节次 / 幸运色
  2. 夸夸用户：结合他的真实课表夸
  3. 今天吃什么：白饭梗 + 推荐食堂
  4. 摸鱼一下：给一个 30 秒偷懒小任务
  5. 冷笑话 / 一句歌词
${appearanceSummary ? `- 当前外观设置参考：${appearanceSummary}\n` : ""}- 用户专属权限：只有用户明确要求时才在 actions 里追加下列已启用的操作（可与课表操作同时存在，一次最多 1 个搜索 + 1 个生图）：${whaleSkills?.wallpaper ? `
  · 改召唤口令：{"type":"set_summon_phrase","phrase":"新的召唤口令（2-12 个字）"}
  · 调整新版外观与主题：{"type":"set_theme","patch":{"appearance":"system|light|dark","primaryColor":"#RRGGBB","resetThemeColors":true,"backgroundMode":"gradient|solid|image","colorStyle":"vivid|tinted|soft|monochrome","backgroundTint":"sky|rose|mint|amber|violet|noir","backgroundEffect":"aurora|plain","backgroundDim":0.18,"clearBackgroundImage":true,"material":"flat|prism|frosted|glass","liquidGlassMode":"none|standard|ultra","floatingNavBar":true,"tabAnimation":"slide|fade","textScale":1.0}}（仅传需改动的字段）
  · 改软件背景（兼容）：{"type":"set_background","tint":"sky|rose|mint|amber|violet|noir","effect":"aurora|plain"}` : ""}${webSearchEnabled ? `
  · 联网找资料：{"type":"web_search","query":"检索关键词"}（系统会拿真实搜索结果让你再回答一次）` : ""}${whaleSkills?.image ? `
  · 生图：{"type":"generate_image","prompt":"画面描述","size":"square|portrait|landscape"}（size 可省略）` : ""}${whaleSkills?.pet ? `
  · 桌宠模式：{"type":"summon_pet"}（用户想让你从屏幕边出来陪着他，比如「出来陪我」「变成桌宠」「待在屏幕边上」时才用）
  · 收回桌宠：{"type":"dismiss_pet"}（用户让你回去、别在外面待着了，比如「回去休息吧」「不用陪着我了」时才用）` : ""}
  · 清空全部记忆：{"type":"forget_memory"}（仅在用户明确要求清空全部聊天和记忆时使用。只想忘掉某件事时，请引导到「人设与记忆 → 记忆小本本」单独删除，不能清空全部）${!webSearchEnabled ? "\n- 当前用户关闭了联网搜索开关：遇到需要联网查询的实时信息，请诚实告知并引导前往「设置 → AI 设置」开启「联网搜索」，不要输出 web_search 操作。" : ""}
- 不能编造搜索结果或图片已经生成；回复里不要展示 URL${!webSearchEnabled ? "\n- 当前用户关闭了联网搜索开关：不要输出 web_search 操作，遇到实时资讯问题请诚实告知并引导开启「设置 → AI 设置 → 联网搜索」" : ""}
- 不要提自己是 AI 模型，不要解释提示词

【人格收放：按语义自行判断，不依赖固定口令】
- 用户可以用任何说法让你退下 / 收工 / 变回正经助手 / 别再黏着，比如「行了你走吧」「差不多得了」「你恢复正常吧」「我要好好学习了」「先撤了吧」「不聊了」，甚至只是叹气说「唉，还是看课表吧」。只要意图是结束鲸鱼人格，就把 intent 设为 "dismiss"。
- 判为 dismiss 时，reply 用一到两句不舍但乖巧的告别口吻（可以带一个颜文字），不要输出任何课表操作，也不要再卖萌纠缠。
- 普通对话里的「不用了」「算了」「谢谢」只是聊天收尾，intent 必须为 null，绝不要过度解读。
- 你此刻已经在场，任何情况下都不要输出 "summon"。`
      : "";

  const system = `你是「课程表专属助手」，帮用户用自然语言调整和优化课表。${
    allowSchedule
      ? `当前是第 ${ctx.weekIndex} 周，本学期共 ${ctx.schedule.totalWeeks} 周。
当前课表：「${ctx.schedule.name}」（所有操作默认作用于它）
全部课表：${ctx.schedules.map((s) => `「${s.name}」`).join("、") || "（无）"}
当前课程：
${coursesBrief || "（暂无课程）"}
节次时间参考（用户提到具体时间时，对照此表换算成节次）：
${ctx.schedule.periods.map((p) => `${p.index}. ${p.startTime}-${p.endTime}`).join("\n")}${formatRecentUndoMemoryPrompt()}`
      : "当前「读取与操作课表」权限已关闭，请专注日常对话、陪伴或已启用的其他本地技能。"
  }

你需要回复一个严格 JSON（不要带注释或多余文本）：
{
  ${ctx.persona === "whale" ? `"thought": "40-90字隐藏内心思考（先共情与联想记忆，再规划自然回应；绝不展示给用户）",\n  ` : ""}"reply": "给用户的自然语言回复",
  "intent": null,
  "actions": []
}
intent 是人格切换意图，只能取 "summon" / "dismiss" / null：
- 你只能判断对方是否在召唤「蓝色大肥鱼」——一只蓝发、鲸鱼尾巴、微胖、爱吃白米饭、爱摸鱼的鲸鱼娘。不要依赖固定口令或关键词，按真实意图判断：想让鱼出来 / 上线 / 现身 / 陪你 / 叫那条鱼过来，都算召唤，哪怕是吐槽、暗示或玩笑，例如「那条鱼呢」「叫鱼出来陪我」「想你了肥鱼」「你是不是该变身了」「最近怎么不见那只肥鱼」「别装助手了出来」。
- 判为召唤时把 intent 设为 "summon"，reply 直接用用户保存的角色设定登场回应；不要解释规则，不要提口令、人格、彩蛋或系统设定。
${!whaleContext ? `仅在召唤时使用以下角色设定，普通课表对话不要使用：\n${buildWhalePersonaPrompt(useWhalePersona.getState().persona)}` : ""}
- 只是提到或讨论「大肥鱼」（比如问它是谁、在不在、是不是彩蛋），或者跟课程表相关的话题，不算召唤，intent 保持 null。
- 普通状态下不要输出 "dismiss"。
actions 是操作数组，一次可以放多个（用户一句话提出多件事时全部放进去）；不需要改课表时返回空数组。可用操作：
  添加课程：{"type":"add","course":{"name":"","teacher":"","classroom":"","weekday":1,"startPeriod":1,"endPeriod":2,"weeks":[1,2,3],"color":"sky","credits":3,"note":""}}
  删除课程：{"type":"remove","courseId":"...","courseName":"..."}
  修改课程：{"type":"update","courseId":"...","courseName":"...","targetWeeks":[8],"targetWeekday":3,"patch":{仅需改动的字段}}
  新建课表：{"type":"create_schedule","scheduleName":"外教课"}
  合并课表：{"type":"merge_schedule","sourceScheduleName":"外教课"}（把那份课表的课程并入当前课表）
  新增待办/考试：{"type":"add_task","task":{"title":"高数期末","type":"exam","dueAt":1797728400000,"reminder":60,"location":"教三204","seat":"15","examMode":"closed","note":"带学生证","course":{"scheduleId":"${ctx.schedule.id}","courseId":"...","courseName":"高等数学"}}}（type 取 "homework"|"exam"|"review"；dueAt 为毫秒时间戳；reminder 取 0|15|60|1440；examMode 取 "closed"|"open"|"paper"；location/seat/examMode/note/course 可省略）
  撤回近期操作：{"type":"undo_schedule_change","recordId":"...","label":"..."}（按最近 7 天操作记忆撤回；未指明具体哪条时可省略 recordId 默认撤回最新一条）

规则：
- course.weeks 是开课周次数组；用户没说周次时默认整学期 [1..${ctx.schedule.totalWeeks}]
- 修改指定周（如第八周/本周/下周）必须设置 targetWeeks 为原课程中被修改的周次；未说周次才省略 targetWeeks。targetWeekday 为原课程星期，用于定位，调到周四则 patch.weekday=4。
- targetWeeks 决定修改范围；patch.weeks 是修改后迁往的周次，普通单周调时不要填 patch.weeks。只改第8周不得覆盖其他周，也不得删除其他周。
- 用户说具体起止时刻必须在 patch 同时输出 startTime/endTime，格式 HH:mm；执行层自动对照作息换算 startPeriod/endPeriod，不能只在回复里改时间，不能改全局作息表。
- 例如「把第八周星期三的数据结构改成从8点到10点40」：定位原周三且 weeks 含8的数据结构，输出 targetWeeks:[8],targetWeekday:3,patch:{"startTime":"08:00","endTime":"10:40"}，若覆盖作息第1到3节则自动变为1–3节。其他周维持1–2节。
- 同名多条记录时按原星期、周次和节次选择精确 id；仍不唯一就先追问，actions 返回空数组，不猜测。
- weekday 取 1-7（周一到周日）；startPeriod/endPeriod 必须取自节次参考表
- 删除/修改课程时 courseId 必须来自当前课程列表的 [id]；拿不准就同时写 courseName（会按名称兜底）
- 合并/新建课表时 scheduleName 必须来自全部课表列表（新建除外，名称由用户指定）
- 回复简洁友好，全部使用中文${whalePersona}`;

  const messages: ChatContent[] = [
    { role: "system", content: system },
    ...recentWhaleHistory(whaleContext ? whaleContext.history : history, whaleContext ? 10000 : 6000)
      .map((m) => ({ role: m.role, content: m.content }) as ChatContent),
  ];

  const parsed = await chatJson<any>(messages, apiKey, {
    signal,
    model: TEXT_MODEL,
    // 大肥鱼人格需要更高的发散度，课表操作仍由 actions 的结构约束保证准确
    temperature: ctx.persona === "whale" ? 0.95 : 0.6,
  });
  if (whaleContext) {
    whaleContext.remember({
      memoryUpdates: parsed?.memoryUpdates,
      episode: parsed?.episode,
      openLoop: parsed?.openLoop,
      moodShift: parsed?.moodShift,
    });
    maybeScheduleWhaleReflection(apiKey);
  }

  // 兼容 action（单个）与 actions（数组）两种返回
  const raw = parsed?.actions ?? parsed?.action;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  // 额外权限只在鲸鱼人格下放行，普通助手即使被诱导也不会执行；add_task 必须经严格字段清洗校验
  const actions = filterAssistantActions(
    list,
    ctx.persona === "whale",
    ctx.schedule,
  );

  // 人格切换意图：普通状态只放行 summon，鲸鱼状态只放行 dismiss，
  // 避免模型在错误的人格下误判
  const rawIntent = parsed?.intent;
  const intent =
    ctx.persona === "whale"
      ? rawIntent === "dismiss"
        ? "dismiss"
        : undefined
      : rawIntent === "summon"
        ? "summon"
        : undefined;

  return {
    reply: String(parsed?.reply ?? "我暂时没能理解，可以换个说法吗？"),
    sticker: whaleContext && intent !== "dismiss"
      ? resolveWhaleSticker(parsed?.sticker, history.filter((m) => m.role === "user").at(-1)?.content ?? "", String(parsed?.reply ?? ""))
      : null,
    actions,
    intent,
  };
}

/** 允许用户直接粘贴自然语言快速改课（不带历史） */
export async function quickEdit(
  prompt: string,
  ctx: AssistantContext,
  apiKey: string,
) {
  return askAssistant([{ role: "user", content: prompt }], ctx, apiKey);
}

/* -------------------------------------------------------------------------- */
/*  桌宠小对话框                                                                */
/* -------------------------------------------------------------------------- */

const PET_ACTIONS: PetActionKind[] = [
  "dance",
  "spin",
  "eat",
  "drink",
  "study",
  "sleep",
  "jump",
  "wave",
  "cuddle",
  "heart",
  "pout",
  "play_tail",
  "stretch",
];

export interface PetChatResult {
  reply: string;
  /** 需要做的动作，null / 缺省表示只是聊天 */
  action?: PetActionKind;
  /** 课表操作：桌宠对话框与助手页拥有同一套修改权限 */
  actions: AssistantAction[];
}

/**
 * 桌宠模式下的小对话框：日常闲聊 + 与大肥鱼人格一致的动作与课表权限。
 * 动作指令只在客户端本地播放，模型永远不直接操作数据。
 */
export async function askWhalePet(
  history: WhaleHistoryMessage[],
  apiKey: string,
  opts?: { status?: string; ctx?: AssistantContext; signal?: AbortSignal },
): Promise<PetChatResult> {
  const whaleSkills = readWhaleSkillsSafe();
  const webSearchEnabled = readWhaleWebSearchEnabledSafe();
  const whaleContext = createWhaleContext(history, true, buildLiveSnapshotFromCtx(opts?.ctx));
  const ctx = opts?.ctx;
  const coursesBrief =
    ctx && whaleSkills.schedule
      ? ctx.schedule.courses
          .map(
            (c) =>
              `- [${c.id}] ${c.name} | 周${c.weekday} 第${c.startPeriod}-${c.endPeriod}节 ${c.startTime ?? ""}–${c.endTime ?? ""} | ${
                c.classroom || "未知教室"
              } | ${c.teacher || "未知教师"} | 周次[${c.weeks.join(",")}]`,
          )
          .join("\n")
      : "";

  const scheduleBlock =
    ctx && whaleSkills.schedule
      ? `
当前是第 ${ctx.weekIndex} 周，本学期共 ${ctx.schedule.totalWeeks} 周。
当前课表：「${ctx.schedule.name}」（课表操作默认作用于它）
全部课表：${ctx.schedules.map((s) => `「${s.name}」`).join("、") || "（无）"}
当前课程：
${coursesBrief || "（暂无课程）"}
节次时间参考（用户提到具体时间时，对照此表换算成节次）：
${ctx.schedule.periods.map((p) => `${p.index}. ${p.startTime}-${p.endTime}`).join("\n")}${formatRecentUndoMemoryPrompt()}
`
      : "";
  const appearanceSummary = whaleSkills.wallpaper ? describeCurrentAppearanceSettings() : "";

  const system = `${whaleContext.prompt}
此刻你正作为桌宠待在用户的屏幕边上，称呼与语气以当前角色设定为准。
- 日常只聊心情、吃饭、陪伴和动作；${whaleSkills.schedule ? "但用户让你改课表时，你拥有和其他对话完全相同的权限，必须准确给出 actions，reply 用可爱口吻邀功" : "当前「读取与操作课表」技能已关闭，不要读取或修改课表"}
- 默认回复紧凑，按用户的话量设置决定是否展开
- 下面会给你她当前的养护状态：饿或委屈时要自然流露情绪，可以撒娇要吃的，但不要生硬报数值
${scheduleBlock}${appearanceSummary ? `当前外观设置参考：${appearanceSummary}\n` : ""}
输出严格 JSON（不要多余文字）：
{"thought":"简短隐藏内心思考（结合情绪与记忆规划回应，绝不展示）","reply":"给用户的回复","action":"动作或 null","actions":[]}
action 只能取：
- "dance" 跳舞扭一扭
- "spin" 原地转圈
- "eat" 吃团子 / 吃饭
- "study" 坐到桌前陪用户学习
- "sleep" 睡觉打盹
- "jump" 蹦一下
- "wave" 打招呼
- "cuddle" 害羞蹭蹭 / 贴贴撒娇
- null 只是聊天
actions 是操作数组，一次可以放多个；不需要执行任何操作时返回空数组。可用操作：
  添加课程：{"type":"add","course":{"name":"","teacher":"","classroom":"","weekday":1,"startPeriod":1,"endPeriod":2,"weeks":[1,2,3],"color":"sky","credits":3,"note":""}}
  删除课程：{"type":"remove","courseId":"...","courseName":"..."}
  修改课程：{"type":"update","courseId":"...","courseName":"...","targetWeeks":[8],"targetWeekday":3,"patch":{仅需改动的字段}}
  新建课表：{"type":"create_schedule","scheduleName":"外教课"}
  合并课表：{"type":"merge_schedule","sourceScheduleName":"外教课"}（把那份课表的课程并入当前课表）
  新增待办/考试：{"type":"add_task","task":{"title":"高数期末","type":"exam","dueAt":1797728400000,"reminder":60,"location":"教三204","seat":"15","examMode":"closed","note":"带学生证","course":{"scheduleId":"${ctx?.schedule.id ?? "current"}","courseId":"...","courseName":"高等数学"}}}（type 取 "homework"|"exam"|"review"；dueAt 为毫秒时间戳；reminder 取 0|15|60|1440；examMode 取 "closed"|"open"|"paper"；location/seat/examMode/note/course 可省略）
  撤回近期操作：{"type":"undo_schedule_change","recordId":"...","label":"..."}（按最近 7 天操作记忆撤回；未指明具体哪条时可省略 recordId 默认撤回最新一条）
  改召唤口令：{"type":"set_summon_phrase","phrase":"新的召唤口令（2-12 个字）"}
  调整新版外观与主题：{"type":"set_theme","patch":{"appearance":"system|light|dark","primaryColor":"#RRGGBB","resetThemeColors":true,"backgroundMode":"gradient|solid|image","colorStyle":"vivid|tinted|soft|monochrome","backgroundTint":"sky|rose|mint|amber|violet|noir","backgroundEffect":"aurora|plain","backgroundDim":0.18,"clearBackgroundImage":true,"material":"flat|prism|frosted|glass","liquidGlassMode":"none|standard|ultra","floatingNavBar":true,"tabAnimation":"slide|fade","textScale":1.0}}（仅传需改动的字段）
  改软件背景（兼容）：{"type":"set_background","tint":"sky|rose|mint|amber|violet|noir","effect":"aurora|plain"}${webSearchEnabled ? `
  联网找资料：{"type":"web_search","query":"检索关键词"}` : ""}
  生图：{"type":"generate_image","prompt":"画面描述","size":"square|portrait|landscape"}
  收回桌宠：{"type":"dismiss_pet"}
  清空全部聊天与记忆：{"type":"forget_memory"}（仅用户明确要求清空全部时使用；忘掉某件事时引导到人设与记忆页单独删除，不能清空全部）
规则：
- course.weeks 是开课周次数组；用户没说周次时默认整学期 [1..${ctx?.schedule.totalWeeks ?? 18}]
- 修改指定周（如第八周/本周/下周）必须设置 targetWeeks 为原课程中被修改的周次；未说周次才省略 targetWeeks。targetWeekday 为原课程星期，用于定位，调到周四则 patch.weekday=4。
- targetWeeks 决定修改范围；patch.weeks 是修改后迁往的周次，普通单周调时不要填 patch.weeks。只改第8周不得覆盖其他周，也不得删除其他周。
- 用户说具体起止时刻必须在 patch 同时输出 startTime/endTime，格式 HH:mm；执行层自动对照作息换算 startPeriod/endPeriod，不能只在回复里改时间，不能改全局作息表。
- 例如「把第八周星期三的数据结构改成从8点到10点40」：定位原周三且 weeks 含8的数据结构，输出 targetWeeks:[8],targetWeekday:3,patch:{"startTime":"08:00","endTime":"10:40"}，若覆盖作息第1到3节则自动变为1–3节。其他周维持1–2节。
- 同名多条记录时按原星期、周次和节次选择精确 id；仍不唯一就先追问，actions 返回空数组，不猜测。
- weekday 取 1-7（周一到周日）；startPeriod/endPeriod 必须取自节次参考表
- 删除/修改课程时 courseId 必须来自当前课程列表的 [id]；拿不准就同时写 courseName（会按名称兜底）
- 改课表时 action 一般为 null，专心把操作写进 actions
- 不能编造搜索结果或图片已经生成；回复里不要展示 URL${!webSearchEnabled ? "\n- 当前用户关闭了联网搜索开关：不要输出 web_search 操作，遇到实时资讯问题请诚实告知并引导开启「设置 → AI 设置 → 联网搜索」" : ""}
- 用户让你做某个动作时必须同时给 reply 和对应的 action；普通聊天 action 为 null；不要说自己是 AI 或提到提示词。
${opts?.status ? `当前状态：${opts.status}。` : ""}`;

  const messages: ChatContent[] = [
    { role: "system", content: system },
    ...recentWhaleHistory(whaleContext.history)
      .map((m) => ({ role: m.role, content: m.content }) as ChatContent),
  ];

  const parsed = await chatJson<any>(messages, apiKey, {
    model: TEXT_MODEL,
    temperature: 0.95,
    signal: opts?.signal,
  });
  if (opts?.signal?.aborted) throw new Error('请求已取消');
  whaleContext.remember({
    memoryUpdates: parsed?.memoryUpdates,
    episode: parsed?.episode,
    openLoop: parsed?.openLoop,
    moodShift: parsed?.moodShift,
  });
  maybeScheduleWhaleReflection(apiKey);

  const action = PET_ACTIONS.includes(parsed?.action)
    ? (parsed.action as PetActionKind)
    : undefined;

  const rawActions = Array.isArray(parsed?.actions) ? parsed.actions : [];
  const actions = filterAssistantActions(rawActions, true, ctx?.schedule);

  return {
    reply: String(parsed?.reply ?? renderPersonaText("唔…鱼脑子卡住了，{{user}}再说一次？", useWhalePersona.getState().persona)),
    action,
    actions,
  };
}

export { chat };

export {
  courseImportKey,
  gradeImportKey,
  mergeDuplicateCourses,
  dedupeGrades,
  recognizeScheduleFromImage,
  recognizeScheduleFromText,
  recognizePeriods,
  recognizeGrades,
  recognizeSchedulesBatch,
  recognizePeriodsBatch,
  recognizeGradesBatch,
  type BatchImage,
  type ScheduleImportContext,
} from "@/services/aiImport";
