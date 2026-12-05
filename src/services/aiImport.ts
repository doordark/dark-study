import {
  chatJson,
  imagePart,
  TEXT_MODEL,
  VISION_MODEL,
  type ChatContent,
} from "@/services/deepseek";
import { DEFAULT_PERIODS } from "@/constants/sample";
import type { Course, CourseColor, GpaScaleId, GradeDraft, GradeType, Period, Schedule, SemesterKind } from "@/types";
import { normalizeParsedPeriods, validClock } from "@/utils/courseEditing";
import { cleanHtmlToText } from "@/utils/documentParser";
import { normalizeGradeInput, normalizeSemester } from "@/utils/grades";
import { readImageBase64 } from "@/utils/readImageBase64";
import { addDays, normalizeClockInput, parseIsoDate, resolveSemester, toIsoDate } from "@/utils/time";
import {
  recognizeGradesOffline,
  recognizePeriodsOffline,
  recognizeScheduleOffline,
} from "@/services/offlineImport";

const COLOR_VALUES: CourseColor[] = [
  "sky",
  "violet",
  "emerald",
  "amber",
  "rose",
  "cyan",
];

/** 导入上下文：课表开学日期 / 总周数 / 当前作息表，用于日期换算周次与时刻对齐节次 */
export interface ScheduleImportContext {
  /** 目标课表第一周的周一（yyyy-MM-dd） */
  startDate?: string;
  /** 目标课表总周数 */
  totalWeeks?: number;
  /** 今天（yyyy-MM-dd） */
  today?: string;
  /** 当前课表的作息节次参考（若提供则沿用，不被默认作息覆盖） */
  periods?: Period[];
}

const scheduleSchemaHint = (ctx?: ScheduleImportContext) => {
  const totalWeeks = ctx?.totalWeeks ?? 18;
  const semester =
    ctx?.startDate && ctx?.totalWeeks
      ? `学期信息：第 1 周的周一是 ${ctx.startDate}，本学期共 ${ctx.totalWeeks} 周${
          ctx.today ? `，今天是 ${ctx.today}` : ""
        }。`
      : `学期信息：本学期共 ${totalWeeks} 周。`;
  const periodsHint = ctx?.periods?.length
    ? `\n当前作息节次参考（若原图只标了上课时刻未标节次号，请对照此表换算 startPeriod/endPeriod；全天共 ${ctx.periods.length} 节）：\n${ctx.periods
        .map((p) => `${p.index}. ${p.startTime}-${p.endTime}`)
        .join(" / ")}`
    : "";
  return `请把识别到的课表输出为严格的 JSON（不要多余文字），结构如下：
{
  "name": "学期名称",
  "startDate": "yyyy-MM-dd",
  "courses": [
    {
      "name": "课程名",
      "teacher": "教师名",
      "classroom": "教室",
      "weekday": 1,          // 1=周一 ... 7=周日
      "startPeriod": 1,      // 开始节次
      "endPeriod": 2,        // 结束节次
      "weeks": [1,2,3],      // 实际上课的周次列表
      "dates": ["2026-10-08"], // 若图中标注了具体日期，把日期填在这里
      "credits": 3,          // 学分，未知则 null
      "color": "sky"         // 从 sky/violet/emerald/amber/rose/cyan 中选择
    }
  ]
}
${semester}${periodsHint}
要求：
- 课程名必须完整，禁止使用省略号或任何形式的截断
- 若无法确定 startDate，使用 null
- weeks 只写实际有课的周次：图片里若标了具体日期（如 10月8日）或「第3周」，必须按学期起始日换算后只写这些周次，同时把日期填进 dates；绝不能默认把整学期都填上
- 只有在完全没有任何日期与周次信息时，才把整学期 ${totalWeeks} 周全部写入 weeks
- 同一门课在不同星期 / 不同节次 / 不同教室的每次上课都要拆成独立的课程记录（例如 Lecture 与 LAB 分开），禁止合并或只保留一条
- 日期落在学期范围外的记录直接忽略，禁止编造`;
};

/** 模型判断输入不是目标内容时输出 {"error":"NOT_TARGET"}，统一转为明确失败 */
function ensureTarget(parsed: any, message: string): void {
  if (parsed && typeof parsed.error === "string") throw new Error(message);
}

/** 宽松解析周次：支持 [1,3]、"1-5"、"1~5,8"、"第3周"、"1-16(单)"、"2-16双" 等写法 */
function parseWeeksValue(input: unknown, totalWeeks: number): number[] {
  const out: number[] = [];
  const push = (n: number) => {
    if (Number.isInteger(n) && n >= 1 && n <= totalWeeks) out.push(n);
  };
  const collect = (v: unknown) => {
    if (Array.isArray(v)) {
      v.forEach(collect);
      return;
    }
    if (typeof v === "number") {
      push(v);
      return;
    }
    if (typeof v !== "string") return;
    // 去掉「第 / 周 / 空白」，再按分隔符拆成区间
    const norm = v.replace(/[第周\s]/g, "");
    for (const part of norm.split(/[,，、;；]/)) {
      const m = part.match(/^(\d+)(?:[-~至到—–](\d+))?(?:[(（]?(单|双|odd|even)[)）]?)?$/i);
      if (!m) continue;
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      const rawParity = m[3]?.toLowerCase();
      const parity =
        rawParity === "单" || rawParity === "odd"
          ? "odd"
          : rawParity === "双" || rawParity === "even"
            ? "even"
            : null;
      // Bound work by the semester, even when the model returns a huge range.
      const first = Math.max(1, Math.min(a, b));
      const last = Math.min(totalWeeks, Math.max(a, b));
      for (let w = first; w <= last; w++) {
        if (parity === "odd" && w % 2 === 0) continue;
        if (parity === "even" && w % 2 === 1) continue;
        push(w);
      }
    }
  };
  collect(input);
  return [...new Set(out)].sort((a, b) => a - b);
}

/** 具体日期 → 学期周次（按 UTC 日历日计算，避免夏令时偏移；并区分「解析出有效日期但不在本学期」与「未解析出有效 ISO 日期」） */
function weeksFromDates(
  dates: unknown,
  startDate: string | undefined,
  totalWeeks: number,
): { weeks: number[]; hasValidDates: boolean } {
  if (!startDate || !Array.isArray(dates)) {
    return { weeks: [], hasValidDates: false };
  }
  const startMatch = startDate.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!startMatch) return { weeks: [], hasValidDates: false };
  const sy = Number(startMatch[1]);
  const sm = Number(startMatch[2]);
  const sd = Number(startMatch[3]);
  const startCheck = new Date(Date.UTC(sy, sm - 1, sd));
  if (
    startCheck.getUTCFullYear() !== sy ||
    startCheck.getUTCMonth() !== sm - 1 ||
    startCheck.getUTCDate() !== sd
  ) {
    return { weeks: [], hasValidDates: false };
  }
  const startUtc = startCheck.getTime();
  const out: number[] = [];
  let hasValidDates = false;
  for (const raw of dates) {
    const m = String(raw).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!m) continue;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const utcDate = new Date(Date.UTC(y, mo - 1, d));
    if (
      utcDate.getUTCFullYear() !== y ||
      utcDate.getUTCMonth() !== mo - 1 ||
      utcDate.getUTCDate() !== d
    ) {
      continue;
    }
    hasValidDates = true;
    const dayDiff = Math.floor((utcDate.getTime() - startUtc) / 86_400_000);
    const w = Math.floor(dayDiff / 7) + 1;
    if (w >= 1 && w <= totalWeeks) out.push(w);
  }
  return {
    weeks: [...new Set(out)].sort((a, b) => a - b),
    hasValidDates,
  };
}

function normalizeCourses(
  raw: any,
  ctx?: ScheduleImportContext & { startDate?: string },
): Course[] {
  if (!Array.isArray(raw)) return [];
  const totalWeeks = ctx?.totalWeeks ?? 18;
  const maxPeriod = Math.max(24, ctx?.periods?.length ?? 0);
  const allWeeks = Array.from({ length: totalWeeks }, (_, k) => k + 1);
  return raw
    .map((c: any, i: number): Course | null => {
      const name = String(c?.name ?? "").trim();
      if (!name) return null;
      const weekday = Number(c?.weekday);
      const start = Number(c?.startPeriod);
      const end = Number(c?.endPeriod);
      if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) return null;
      if (
        (Number.isFinite(start) && start > maxPeriod) ||
        (Number.isFinite(end) && end > maxPeriod)
      ) {
        return null;
      }
      const s = Number.isInteger(start) ? Math.min(maxPeriod, Math.max(1, start)) : 1;
      const e = Number.isInteger(end) ? Math.min(maxPeriod, Math.max(s, end)) : s;
      // 优先用具体日期换算周次（最精确）；若 dates 含非法/非 ISO 字符串则回退 weeks，最后才默认整学期
      const hasDates = Array.isArray(c?.dates) && c.dates.length > 0;
      const hasWeeks = Array.isArray(c?.weeks)
        ? c.weeks.length > 0
        : c?.weeks != null && String(c.weeks).trim() !== "";
      let weeks: number[];
      if (hasDates) {
        const fromDates = weeksFromDates(c.dates, ctx?.startDate, totalWeeks);
        weeks = fromDates.hasValidDates
          ? fromDates.weeks
          : hasWeeks
            ? parseWeeksValue(c.weeks, totalWeeks)
            : [];
      } else {
        weeks = hasWeeks ? parseWeeksValue(c.weeks, totalWeeks) : allWeeks;
      }
      // Explicit dates/weeks outside this semester must never become weekly classes.
      if (!weeks.length) return null;
      const color: CourseColor = COLOR_VALUES.includes(c?.color)
        ? (c.color as CourseColor)
        : COLOR_VALUES[i % COLOR_VALUES.length];
      return {
        id: "",
        name,
        teacher: String(c?.teacher ?? "").trim(),
        classroom: String(c?.classroom ?? "").trim(),
        weekday,
        startPeriod: s,
        endPeriod: e,
        weeks,
        color,
        credits: c?.credits != null &&
          String(c.credits).trim() !== "" &&
          Number.isFinite(Number(c.credits))
          ? Number(c.credits)
          : undefined,
        note: "",
      };
    })
    .filter((c): c is Course => c !== null);
}

/** 从课表图片识别课程 */
export async function recognizeScheduleFromImage(
  base64: string,
  apiKey: string,
  mimeType = "image/jpeg",
  ctx?: ScheduleImportContext,
  signal?: AbortSignal,
): Promise<Schedule> {
  const messages: ChatContent[] = [
    {
      role: "system",
      content:
        "你是一个精准的中文课程表识别助手，擅长读取教务系统截图、手写课表和表格照片。",
    },
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `请识别这张课程表图片中的全部课程。\n先判断这张图片是否确实是课程表；若不是，输出 {"error":"NOT_TARGET"}，绝不要凭空编造课程。\n${scheduleSchemaHint(ctx)}`,
        },
        imagePart(base64, mimeType),
      ],
    },
  ];

  const parsed = await chatJson<any>(messages, apiKey, {
    model: VISION_MODEL,
    temperature: 0.1,
    timeoutMs: 45_000,
    attempts: 2,
    signal,
  });
  ensureTarget(parsed, "这张图片不是课程表，请更换正确的图片后重试");

  return buildSchedule(parsed, ctx);
}

/** 把模型解析结果组装成 Schedule（含学期类型与总周数，默认沿用当前作息） */
function buildSchedule(parsed: any, ctx?: ScheduleImportContext): Schedule {
  const parsedStart =
    typeof parsed?.startDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(parsed.startDate)
      ? parsed.startDate
      : undefined;
  // 优先沿用当前课表的开学日：模型对「第 N 周」的换算必须和本学期的周次一致，
  // 否则外教课这类按日期排的课表会整体错位
  const startDate =
    (ctx?.startDate && /^\d{4}-\d{2}-\d{2}$/.test(ctx.startDate)
      ? ctx.startDate
      : undefined) ??
    parsedStart ??
    nextMonday();
  const sem = resolveSemester(new Date(`${startDate}T00:00:00`));
  const totalWeeks = ctx?.totalWeeks ?? sem.totalWeeks;
  // 周次换算必须以最终采用的开学日期为基准，否则日期→周次会整体错位
  const courses = normalizeCourses(parsed?.courses, {
    ...ctx,
    startDate,
    totalWeeks,
  });
  return {
    // 导入预览的占位 id：真正导入时保留当前课表的 id 与用户命名
    id: "import-preview",
    name: String(parsed?.name ?? sem.name),
    kind: sem.kind,
    startDate,
    endDate: toIsoDate(addDays(parseIsoDate(startDate), totalWeeks * 7 - 1)),
    totalWeeks,
    periods: ctx?.periods?.length ? ctx.periods : DEFAULT_PERIODS,
    courses,
  };
}

/** 从文本/表格内容识别课程 */
export async function recognizeScheduleFromText(
  rawText: string,
  apiKey: string,
  ctx?: ScheduleImportContext,
  signal?: AbortSignal,
): Promise<Schedule> {
  const text = /<(?:html|table|tr|td)\b/i.test(rawText)
    ? cleanHtmlToText(rawText)
    : rawText;
  const messages: ChatContent[] = [
    { role: "system", content: "你是一个精准的中文课程表解析助手。" },
    {
      role: "user",
      content: `请把以下课表文本（可能是 CSV / JSON / 复制粘贴的表格）解析为课程。\n先判断内容是否确实是课表；若不是，输出 {"error":"NOT_TARGET"}，绝不要凭空编造课程。\n${scheduleSchemaHint(ctx)}\n\n课表内容：\n${text.slice(0, 12000)}`,
    },
  ];
  const parsed = await chatJson<any>(messages, apiKey, {
    model: TEXT_MODEL,
    temperature: 0.1,
    timeoutMs: 45_000,
    attempts: 2,
    signal,
  });
  ensureTarget(parsed, "该文档不是课程表，请更换正确的文件后重试");
  return buildSchedule(parsed, ctx);
}

/** 从作息表图片/文本识别节次时间 */
export async function recognizePeriods(
  source: { imageBase64?: string; mimeType?: string; text?: string },
  apiKey: string,
  signal?: AbortSignal,
): Promise<Period[]> {
  const parts: ChatContent["content"] = [];
  const cleanedText = source.text
    ? /<(?:html|table|tr|td)\b/i.test(source.text)
      ? cleanHtmlToText(source.text)
      : source.text
    : undefined;
  const text = `请识别作息表中的上课节次与起止时间（跳过午休、晚饭、早读、眼保健操等非上课节次）。先判断输入是否确实是作息表（上下课时间表）；若不是，输出 {"error":"NOT_TARGET"}，绝不要凭空编造时间。输出严格 JSON：{"periods":[{"index":1,"label":"第1节","startTime":"08:00","endTime":"08:45"}]}，时间用 24 小时制 HH:mm。${
    cleanedText ? `\n作息内容：\n${cleanedText.slice(0, 8000)}` : ""
  }`;
  if (source.imageBase64) {
    parts.push({ type: "text", text }, imagePart(source.imageBase64, source.mimeType));
  } else {
    parts.push({ type: "text", text });
  }

  const parsed = await chatJson<any>(
    [{ role: "user", content: parts }],
    apiKey,
    {
      model: source.imageBase64 ? VISION_MODEL : TEXT_MODEL,
      temperature: 0.1,
      timeoutMs: 45_000,
      attempts: 2,
      signal,
    },
  );
  ensureTarget(
    parsed,
    source.imageBase64
      ? "这张图片不是作息表，请更换正确的作息表（上下课时间表）后重试"
      : "该文档不是作息表，请更换正确的作息表（上下课时间表）后重试",
  );

  const rawList = Array.isArray(parsed?.periods) ? parsed.periods : [];
  const normalized = rawList
    .map((p: any, i: number) => ({
      label: String(p?.label ?? `第${Number(p?.index) || i + 1}节`).trim(),
      startTime: normalizeClockInput(String(p?.startTime ?? "")),
      endTime: normalizeClockInput(String(p?.endTime ?? "")),
    }))
    .filter(
      (p: { startTime: string; endTime: string }) =>
        validClock(p.startTime) &&
        validClock(p.endTime) &&
        p.endTime > p.startTime,
    );
  // 排序、去重、过滤时间重叠段并重新从 1 连续编号；识别不出直接返回空数组不编造
  return normalizeParsedPeriods(normalized);
}

/** 从成绩单（图片/文本）解析成绩记录：分数、绩点、课程类型与学期 */
export async function recognizeGrades(
  source: { imageBase64?: string; text?: string; mimeType?: string },
  apiKey: string,
  fallbackSemester: SemesterKind = "fall",
  opts?: {
    scale?: GpaScaleId;
    types?: readonly GradeType[];
    signal?: AbortSignal;
  },
): Promise<GradeDraft[]> {
  const cleanedText = source.text
    ? /<(?:html|table|tr|td)\b/i.test(source.text)
      ? cleanHtmlToText(source.text)
      : source.text
    : undefined;
  const typeHint = opts?.types?.length
    ? opts.types.map((t) => `${t.id}=${t.name}`).join(" / ")
    : "required=必修 / elective=选修 / general=通识选修";
  const instruction = `请识别成绩单/成绩查询截图中的全部课程成绩。只要出现「课程名 + 分数/等级」的列表（即使没有学分、没有绩点列，甚至只是手机截图），都算成绩单；只有确实与成绩无关时才输出 {"error":"NOT_TARGET"}，绝不要凭空编造成绩。输出严格 JSON：
{
  "grades": [
    {
      "name": "课程名",
      "credit": 3,            // 学分（数字）；成绩单没有学分列时填 null，不要编造
      "scoreType": "numeric", // numeric=百分制数字 / letter=字母等级 / text=文字等级
      "score": "87",          // 按成绩单原样输出：87 / A / B+ / 优秀 / 良好 / 中等 / 及格
      "gpa": 3.7,             // 成绩单上已有的绩点，没有就 null，不要猜测
      "type": "required",     // 优先从以下课程类型中选择：${typeHint}
      "semester": "fall"      // fall=上学期(秋) / spring=下学期(春) / summer=短学期，无法判断用 null
    }
  ]
}
注意：
- 只输出 JSON，不要多余文字
- 成绩单缺少学分列是非常常见的情况：此时仍要照常输出每一门课，credit 填 null
- 页眉里的「2025/2026（上）」「大一上学期」「GPA 2.884」等信息只用于推断 semester，不要作为课程输出
- 每门课一条记录；姓名、学号、总绩点、平均分、学分总计等非课程行不要输出
- score 必须保留成绩单上的原始写法（数字 / 字母 / 文字），不要擅自换算成百分制
- gpa 只填成绩单上明确标注的数值（0-5），没有则填 null${
    cleanedText ? `\n成绩单内容：\n${cleanedText.slice(0, 10000)}` : ""
  }`;

  const parts: ChatContent["content"] = [];
  if (source.imageBase64) {
    parts.push(
      { type: "text", text: instruction },
      imagePart(source.imageBase64, source.mimeType),
    );
  } else {
    parts.push({ type: "text", text: instruction });
  }

  const parsed = await chatJson<any>(
    [{ role: "user", content: parts }],
    apiKey,
    {
      model: source.imageBase64 ? VISION_MODEL : TEXT_MODEL,
      temperature: 0.1,
      // 成绩识别是用户主动等待的交互任务：单次限时，失败立即回退本地离线识别
      timeoutMs: 40_000,
      attempts: 1,
      signal: opts?.signal,
    },
  );
  ensureTarget(
    parsed,
    source.imageBase64
      ? "这张图片不是成绩单，请更换正确的图片后重试"
      : "该文档不是成绩单，请更换正确的文件后重试",
  );

  const raw: any[] = Array.isArray(parsed?.grades)
    ? parsed.grades
    : Array.isArray(parsed)
      ? parsed
      : [];

  return raw
    .map((g: any): GradeDraft | null => {
      const semester = normalizeSemester(g?.semester) ?? fallbackSemester;
      return normalizeGradeInput(
        { ...g, semester },
        { scale: opts?.scale, types: opts?.types },
      );
    })
    .filter((g): g is GradeDraft => g !== null);
}

function nextMonday(): string {
  const d = new Date();
  const day = d.getDay();
  const diff = (8 - (day === 0 ? 7 : day)) % 7 || 7;
  d.setDate(d.getDate() + diff);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

/* -------------------------------------------------------------------------- */
/*  批量识别（相册多选）                                                        */
/* -------------------------------------------------------------------------- */

export interface BatchImage {
  imageBase64?: string;
  mimeType: string;
  uri: string;
}

interface BatchOptions<Row> {
  /** 联网且有 Key 时走云端视觉模型，否则走设备端离线识别 */
  useAI: boolean;
  signal?: AbortSignal;
  scale?: GpaScaleId;
  types?: readonly GradeType[];
  /** 开始处理第 current 张（从 1 开始），total 为总张数 */
  onProgress?: (current: number, total: number) => void;
  onPageFailure?: (index: number) => void;
  onPageRows?: (index: number, rows: readonly Row[]) => void;
  onFallbackOffline?: () => void;
}

function isAbortError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === "AbortError" || err.message === "请求已取消")
  );
}

/** 受控并发遍历（默认 2 路并发，按原索引有序回传） */
async function runWithConcurrency<T>(
  count: number,
  concurrency: number,
  signal: AbortSignal | undefined,
  worker: (index: number) => Promise<T>,
): Promise<(T | undefined)[]> {
  const results = new Array<T | undefined>(count);
  let cursor = 0;
  const lanes = Math.max(1, Math.min(concurrency, count));
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      while (cursor < count) {
        if (signal?.aborted) break;
        const idx = cursor++;
        results[idx] = await worker(idx);
      }
    }),
  );
  return results;
}

/** 多张课表合并：同一门课（名称 + 星期 + 节次 + 教室相同）自动合并周次，避免重复 */
export function courseImportKey(course: Course): string {
  return JSON.stringify([course.name, course.weekday, course.startPeriod, course.endPeriod, course.classroom]);
}

export function mergeDuplicateCourses(courses: Course[]): Course[] {
  const merged = new Map<string, Course>();
  for (const course of courses) {
    const key = courseImportKey(course);
    const prev = merged.get(key);
    if (!prev) {
      merged.set(key, { ...course, weeks: [...course.weeks] });
      continue;
    }
    // 重复课程：周次取并集，其余字段只在缺失时补齐
    prev.weeks = [...new Set([...prev.weeks, ...course.weeks])].sort(
      (a, b) => a - b,
    );
    if (!prev.teacher && course.teacher) prev.teacher = course.teacher;
    if (prev.credits == null && course.credits != null) {
      prev.credits = course.credits;
    }
  }
  return [...merged.values()];
}

/** 归一化文本：忽略空白与引号差异（同一门课在不同照片里的 OCR 结果常有出入） */
function normalizeGradeText(text: string): string {
  return text.replace(/[\s"'“”‘’]/g, "").toLowerCase();
}

/**
 * 多张成绩单合并：同一学期 + 同一门课 + 同一分数视为重复，
 * 学分 / 绩点等字段取更完整的那份（照片里常有一张漏识别学分）
 */
export function gradeImportKey(grade: GradeDraft): string {
  return JSON.stringify([grade.semester, normalizeGradeText(grade.name), normalizeGradeText(grade.score)]);
}

export function dedupeGrades(grades: GradeDraft[]): GradeDraft[] {
  const merged = new Map<string, GradeDraft>();
  for (const grade of grades) {
    const key = gradeImportKey(grade);
    const prev = merged.get(key);
    if (!prev) {
      merged.set(key, { ...grade });
      continue;
    }
    if (prev.credit == null && grade.credit != null) prev.credit = grade.credit;
    if (prev.gpa == null && grade.gpa != null) prev.gpa = grade.gpa;
    if (!prev.type && grade.type) prev.type = grade.type;
  }
  return [...merged.values()];
}

interface PageRecognition<Result, Row> {
  online: (image: BatchImage, base64: string) => Promise<Result>;
  offline: (uri: string) => Promise<Result>;
  rows: (result: Result) => readonly Row[];
  wrongDocument: string;
  emptyPage: string;
}

async function recognizePages<Result, Row>(
  images: BatchImage[],
  opts: BatchOptions<Row>,
  recognition: PageRecognition<Result, Row>,
) {
  let skipped = 0;
  let firstError: unknown = null;
  let usedOfflineFallback = false;
  let started = 0;

  // 串行读取与上传单张大图，避免多张高分辨率照片同时驻留 Base64 内存峰值
  const pageResults = await runWithConcurrency(
    images.length,
    1,
    opts.signal,
    async (index) => {
      if (opts.signal?.aborted) return undefined;
      const image = images[index];
      opts.onProgress?.(++started, images.length);
      try {
        let result: Result;
        if (!opts.useAI) {
          result = await recognition.offline(image.uri);
        } else {
          try {
            const base64 = await readImageBase64(image.uri, image.imageBase64);
            result = await recognition.online(image, base64);
          } catch (error) {
            if (isAbortError(error) || opts.signal?.aborted) throw error;
            if (!firstError) firstError = error;
            if (error instanceof Error && error.message.includes(recognition.wrongDocument)) throw error;
            result = await recognition.offline(image.uri);
            usedOfflineFallback = true;
            opts.onFallbackOffline?.();
          }
        }
        const rows = recognition.rows(result);
        if (!rows.length) throw new Error(recognition.emptyPage);
        opts.onPageRows?.(index, rows);
        return result;
      } catch (error) {
        if (isAbortError(error) || opts.signal?.aborted) throw error;
        skipped += 1;
        opts.onPageFailure?.(index);
        if (!firstError) firstError = error;
        return undefined;
      }
    },
  );
  if (opts.signal?.aborted) {
    const error = new Error("请求已取消");
    error.name = "AbortError";
    throw error;
  }

  return {
    pages: pageResults.filter(page => page !== undefined),
    skipped,
    usedOfflineFallback,
    firstError,
  };
}

export async function recognizeSchedulesBatch(
  images: BatchImage[],
  apiKey: string,
  ctx: ScheduleImportContext,
  opts: BatchOptions<Course>,
): Promise<{ schedule: Schedule; skipped: number; usedOfflineFallback: boolean }> {
  const { pages, skipped, usedOfflineFallback, firstError } = await recognizePages(images, opts, {
    online: (image, base64) => recognizeScheduleFromImage(base64, apiKey, image.mimeType, ctx, opts.signal),
    offline: uri => recognizeScheduleOffline(uri, ctx),
    rows: schedule => schedule.courses,
    wrongDocument: "不是课程表",
    emptyPage: "这张图片没有识别到课程",
  });
  if (!pages.length) {
    throw firstError instanceof Error ? firstError : new Error("未识别到有效课程，请更换图片后重试");
  }
  return {
    schedule: {
      ...pages[0],
      courses: mergeDuplicateCourses(pages.flatMap(schedule => schedule.courses)),
    },
    skipped,
    usedOfflineFallback,
  };
}

export async function recognizePeriodsBatch(
  images: BatchImage[],
  apiKey: string,
  opts: BatchOptions<Period>,
): Promise<{ periods: Period[]; skipped: number; usedOfflineFallback: boolean }> {
  const { pages, skipped, usedOfflineFallback, firstError } = await recognizePages(images, opts, {
    online: (image, base64) => recognizePeriods({ imageBase64: base64, mimeType: image.mimeType }, apiKey, opts.signal),
    offline: recognizePeriodsOffline,
    rows: periods => periods,
    wrongDocument: "不是作息表",
    emptyPage: "这张图片没有识别到作息节次",
  });
  const periods = normalizeParsedPeriods(pages.flat());
  if (!periods.length) {
    throw firstError instanceof Error ? firstError : new Error("未识别到有效作息节次，请更换图片后重试");
  }
  return { periods, skipped, usedOfflineFallback };
}

export async function recognizeGradesBatch(
  images: BatchImage[],
  apiKey: string,
  semester: SemesterKind,
  opts: BatchOptions<GradeDraft>,
): Promise<{ grades: GradeDraft[]; skipped: number; usedOfflineFallback: boolean }> {
  const gradeOptions = { scale: opts.scale, types: opts.types };
  const { pages, skipped, usedOfflineFallback, firstError } = await recognizePages(images, opts, {
    online: (image, base64) => recognizeGrades(
      { imageBase64: base64, mimeType: image.mimeType }, apiKey, semester, { ...gradeOptions, signal: opts.signal },
    ),
    offline: uri => recognizeGradesOffline(uri, semester, gradeOptions),
    rows: grades => grades,
    wrongDocument: "不是成绩单",
    emptyPage: "这张图片没有识别到成绩",
  });
  const grades = dedupeGrades(pages.flat());
  if (!grades.length) {
    throw firstError instanceof Error ? firstError : new Error("未识别到有效成绩，请更换图片后重试");
  }
  return { grades, skipped, usedOfflineFallback };
}
