const assert = require("node:assert/strict");

let response;
const imageResponses = new Map();
const offlinePages = [];
const asImage = uri => ({ type: "image_url", image_url: { url: uri } });
const mocks = {
  "react-native": { Platform: { OS: "android" } },
  "@react-native-async-storage/async-storage": {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
  "expo-secure-store": {
    getItemAsync: async () => null,
    setItemAsync: async () => {},
    deleteItemAsync: async () => {},
  },
  "@/services/deepseek": {
    imagePart: asImage,
    chatJson: async messages => {
      const image = messages.flatMap(message => message.content).find(part => part?.type === "image_url");
      if (!image) return response;
      const result = imageResponses.get(image.image_url.url);
      if (result instanceof Error) throw result;
      return result;
    },
  },
  "@/services/offlineImport": {
    recognizeScheduleOffline: async (uri, context) => {
      offlinePages.push(uri);
      return { ...context, courses: [{ id: "offline", name: "离线课", weekday: 2, startPeriod: 1, endPeriod: 2, weeks: [1] }] };
    },
    recognizePeriodsOffline: async () => [{ index: 1, label: "第1节", startTime: "08:00", endTime: "08:45" }],
    recognizeGradesOffline: async () => [{ name: "数学", score: "90", semester: "fall" }],
  },
  "@/services/whaleAgent": { runWhaleAgent: async () => null },
  "@/services/whaleContext": { formatTimeContext: () => "" },
  "@/services/whaleReflection": { maybeScheduleWhaleReflection: () => {} },
  "@/utils/whaleMemory": {},
  "@/utils/whalePersona": {
    DEFAULT_WHALE_AGENT_CONFIG: { skills: { schedule: true, grades: true, tasks: true, focus: true, theme: false } },
    getWhaleAgentConfig: () => ({ skills: { schedule: true, grades: true, tasks: true, focus: true, theme: false } }),
    normalizeWhalePersona: p => p,
  },
  "@/utils/whaleThemeControl": { describeCurrentAppearanceSettings: () => "", sanitizeWhaleThemePatch: p => p },
  "@/store/useWhalePersona": {},
};
const load = require("./load-project-ts.cjs")(mocks);

async function run() {
  const ai = load("src/services/ai.ts");
  const ctx = { startDate: "2026-09-07", totalWeeks: 16 };
  const course = { name: "数学", weekday: 1, startPeriod: 1, endPeriod: 2 };
  const importCourse = async patch => {
    response = { courses: [{ ...course, ...patch }] };
    return (await ai.recognizeScheduleFromText("课表", "mock", ctx)).courses;
  };
  assert.deepEqual(await importCourse({ dates: ["2027-09-07"], weeks: [1, 2] }), []);
  assert.deepEqual(await importCourse({ dates: ["2026-02-30"] }), []);
  assert.deepEqual(await importCourse({ weeks: [99] }), []);
  assert.deepEqual(await importCourse({ weeks: [1.5] }), []);
  assert.deepEqual(await importCourse({ weekday: 1.5 }), []);
  assert.deepEqual((await importCourse({ dates: ["2026-09-14", "2027-09-07"], weeks: [1] }))[0].weeks, [2]);
  assert.deepEqual((await importCourse({ weeks: "第4周到第2周、8" }))[0].weeks, [2, 3, 4, 8]);
  assert.deepEqual((await importCourse({ weeks: "1-999999999999999999999" }))[0].weeks, Array.from({ length: 16 }, (_, i) => i + 1));
  assert.equal((await importCourse({ weeks: [] }))[0].weeks.length, 16);
  for (const credits of [null, "", "  ", undefined]) {
    assert.equal((await importCourse({ credits }))[0].credits, undefined);
  }
  assert.equal((await importCourse({ credits: 0 }))[0].credits, 0);
  assert.equal((await importCourse({ credits: "2.5" }))[0].credits, 2.5);
  response = { periods: [
    { startTime: "8:00", endTime: "08:45" },
    { startTime: "25:00", endTime: "26:00" },
    { startTime: "09:60", endTime: "10:45" },
    { startTime: "11:00", endTime: "10:00" },
  ] };
  assert.deepEqual(await ai.recognizePeriods({ text: "作息表" }, "mock"), [
    { index: 1, label: "第1节", startTime: "08:00", endTime: "08:45" },
  ]);

  const images = ["cloud-page", "offline-page", "wrong-page"].map(imageBase64 => ({
    imageBase64, uri: imageBase64, mimeType: "image/jpeg",
  }));
  imageResponses.set("cloud-page", { courses: [{ ...course, name: "在线课", weeks: [2] }] });
  imageResponses.set("offline-page", new Error("synthetic transport failure"));
  imageResponses.set("wrong-page", { error: "NOT_TARGET" });
  const completed = new Map();
  const failures = [];
  const batch = await ai.recognizeSchedulesBatch(images, "mock", ctx, {
    useAI: true,
    onPageRows: (index, rows) => completed.set(index, rows[0].name),
    onPageFailure: index => failures.push(index),
  });
  assert.deepEqual(batch.schedule.courses.map(row => row.name), ["在线课", "离线课"]);
  assert.equal(batch.usedOfflineFallback, true);
  assert.equal(batch.skipped, 1);
  assert.deepEqual(offlinePages, ["offline-page"]);
  assert.deepEqual([...completed.keys()].sort(), [0, 1]);
  assert.deepEqual(failures, [2]);
  assert.equal((await ai.recognizePeriodsBatch(images.slice(0, 1), "", { useAI: false })).periods.length, 1);
  assert.equal((await ai.recognizeGradesBatch(images.slice(0, 1), "", "fall", { useAI: false })).grades[0].score, "90");

  // Compare the optimized conflict detector to a simple reference on varied inputs.
  const time = load("src/utils/time.ts");
  const periods = Array.from({ length: 8 }, (_, i) => ({ index: i + 1, startTime: `${String(8 + i).padStart(2, "0")}:00`, endTime: `${String(8 + i).padStart(2, "0")}:45` }));
  const courses = Array.from({ length: 60 }, (_, i) => ({
    ...course, id: String(i), name: `课程${i}`, weekday: i % 7 + 1,
    startPeriod: i % 6 + 1, endPeriod: i % 6 + 2, weeks: [i % 3 + 1, i % 5 + 1],
    ...(i % 4 === 0 ? { startTime: "09:15", endTime: "10:15" } : {}),
  }));
  for (const week of [undefined, 1, 2, 5, 9]) {
    for (const bells of [undefined, periods]) {
      const expected = new Map();
      const list = courses.filter(c => week == null || c.weeks.includes(week));
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.weekday !== b.weekday || !a.weeks.some(w => b.weeks.includes(w))) continue;
        if (bells) {
          const at = time.getCourseTime(bells, a.startPeriod, a.endPeriod, a);
          const bt = time.getCourseTime(bells, b.startPeriod, b.endPeriod, b);
          if (at.startMinutes >= bt.endMinutes || at.endMinutes <= bt.startMinutes) continue;
        } else if (a.startPeriod > b.endPeriod || a.endPeriod < b.startPeriod) continue;
        expected.set(a.id, [...(expected.get(a.id) ?? []), b.name]);
        expected.set(b.id, [...(expected.get(b.id) ?? []), a.name]);
      }
      assert.deepEqual(time.findConflicts(courses, week, bells), expected);
    }
  }
  console.log("PASS: schedule import boundaries, credits, bell times and conflict equivalence");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
