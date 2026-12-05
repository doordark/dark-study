type DataRow = { id: string } & Record<string, unknown>;

export function sameBackupValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length &&
      a.every((value, index) => sameBackupValue(value, b[index]));
  }
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const right = b as Record<string, unknown>;
  const left = Object.entries(a);
  return left.length === Object.keys(right).length &&
    left.every(([key, value]) => Object.hasOwn(right, key) && sameBackupValue(value, right[key]));
}

function indexRows(value: unknown): Map<string, DataRow> {
  const rows = new Map<string, DataRow>();
  if (Array.isArray(value)) {
    for (const row of value) {
      if (row && typeof row.id === "string" && !rows.has(row.id)) rows.set(row.id, row);
    }
  }
  return rows;
}

const fieldNames: Record<string, string> = {
  name: "名称", teacher: "教师", classroom: "教室", weekday: "星期",
  startPeriod: "开始节次", endPeriod: "结束节次", weeks: "周次",
  startDate: "开学日期", endDate: "结束日期", periods: "作息",
  score: "成绩", completedAt: "完成状态", dueAt: "截止时间", note: "备注",
};

export function mergeBackupRows(
  localValue: unknown,
  remoteValue: unknown,
  label: string,
  conflicts: Set<string>,
  cap = 30_000,
): DataRow[] {
  const local = indexRows(localValue);
  const remote = indexRows(remoteValue);
  const ids = new Set([...local.keys(), ...remote.keys()]);
  const result: DataRow[] = [];
  for (const id of ids) {
    const ours = local.get(id);
    const theirs = remote.get(id);
    const name = ours?.name ?? theirs?.name ?? ours?.title ?? theirs?.title ?? id;
    const itemLabel = label + "「" + String(name).slice(0, 60) + "」";
    if (!ours || !theirs) {
      const remaining = ours ?? theirs;
      if (!remaining) continue;
      result.push(remaining);
      continue;
    }
    if (sameBackupValue(ours, theirs)) {
      result.push(ours);
      continue;
    }
    const fields = new Set([...Object.keys(ours), ...Object.keys(theirs)]);
    const entries: [string, unknown][] = [];
    for (const field of fields) {
      const value = ours[field];
      if (field === "courses" && label === "课表") {
        entries.push([field, mergeBackupRows(value, theirs[field], "课程", conflicts)]);
        continue;
      }
      if (!sameBackupValue(value, theirs[field])) {
        conflicts.add(itemLabel + " · " + (fieldNames[field] ?? field));
      }
      if (value !== undefined) entries.push([field, value]);
    }
    result.push(Object.fromEntries(entries) as DataRow);
  }
  if (result.length > cap) throw new Error(label + "合并后超过条数上限");
  return result;
}
