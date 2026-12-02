import type { GpaScaleId, GradeRecord, GradeRule } from "@/types";
import {
  calcGradeStats,
  deriveGpa,
  detectScoreType,
  numericScoreToGpa,
  resolveRuleGpaScale,
} from "@/utils/grades";

export interface ProjectionCourse {
  id: number;
  name?: string;
  credit: string;
  score: string;
  type: string;
}

export function projectGrades(
  grades: GradeRecord[],
  rule: GradeRule | undefined,
  courses: ProjectionCourse[],
  goal: number | undefined,
  solveFor: number | null,
  fallbackScale: GpaScaleId = "five",
) {
  const resolvedScale = resolveRuleGpaScale(rule, fallbackScale);
  const { scale, custom, maxGpa } = resolvedScale;
  const used = new Set([
    ...grades.map((row) => row.id),
    ...(rule?.excludedCourseIds ?? []),
  ]);
  const prepared = courses.map((course) => {
    let id = `projection-${course.id}`;
    while (used.has(id)) id += "-";
    used.add(id);
    const credit = Number(course.credit);
    const score = course.score.trim();
    const scoreType = detectScoreType(score);
    const gpa =
      scoreType === "numeric" && (Number(score) < 0 || Number(score) > 100)
        ? null
        : deriveGpa(scoreType, score, scale, custom);
    const validCredit = Number.isFinite(credit) && credit > 0 && credit <= 100;
    const excluded = rule?.excludedTypes.includes(course.type) ?? false;
    const row: GradeRecord = {
      id,
      name: course.name?.trim() || "试算课程",
      credit: validCredit ? credit : null,
      gpa,
      score,
      scoreType,
      type: course.type,
      yearId: grades[0]?.yearId ?? "",
      semester: grades[0]?.semester ?? "fall",
    };
    return { key: course.id, row, validCredit, excluded };
  });
  const included = prepared.filter((entry) => !entry.excluded);
  const valid = (entry: (typeof prepared)[number]) =>
    entry.validCredit && entry.row.gpa !== null;
  const actual = calcGradeStats(rule, grades, undefined, fallbackScale);
  const projection =
    included.length && included.every(valid)
      ? calcGradeStats(
          rule,
          [...grades, ...included.map((entry) => entry.row)],
          undefined,
          fallbackScale,
        )
      : undefined;
  const selected = included.find((entry) => entry.key === solveFor);
  const fixed = included.filter((entry) => entry !== selected);
  let requiredScore: number | null | undefined;
  if (
    goal !== undefined &&
    Number.isFinite(goal) &&
    goal >= 0 &&
    goal <= maxGpa &&
    selected?.validCredit &&
    fixed.every(valid)
  ) {
    const base = [...grades, ...fixed.map((entry) => entry.row)];
    const reaches = (score: number) => {
      const result = calcGradeStats(
        rule,
        [
          ...base,
          {
            ...selected.row,
            scoreType: "numeric",
            score: String(score),
            gpa: numericScoreToGpa(score, scale, custom),
          },
        ],
        undefined,
        fallbackScale,
      ).value;
      return result !== null && result + 1e-10 >= goal;
    };
    let found: number | null = null;
    for (let s = 0; s <= 100; s++) {
      if (reaches(s)) {
        found = s;
        break;
      }
    }
    requiredScore = found;
  }
  return { actual, projection, prepared, requiredScore, maxGpa, resolvedScale };
}
