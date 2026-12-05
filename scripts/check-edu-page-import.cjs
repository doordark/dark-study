const assert = require("node:assert/strict");
const { test } = require("node:test");
const vm = require("node:vm");
const { parse } = require("acorn");

const origin = "https://jw.example.edu.cn";
const url = `${origin}/schedule`;
const gridHeader = ["时间段", "节次", "星\n期\n一", "星\n期\n二", "星\n期\n三", "星\n期\n四"];
const gridHtml = `<table id="table1">
  <tr><th>时间段</th><th>节次</th><th>星<br>期<br>一</th><th>星<br>期<br>二</th><th>星<br>期<br>三</th><th>星<br>期<br>四</th></tr>
  <tr><th>上午</th><th>3</th><td></td><td></td><td></td><td>
    <div class="timetable_con">
      <p class="title">数据结构</p>
      <p><span data-original-title="节/周"></span><span>1-15周(单)</span></p>
      <p><span data-original-title="教师"></span><span>示例教师甲、乙</span></p>
      <p><span title="上课地点"><i></i></span><span>示例校区第二教学楼专用教室</span></p>
    </div>
    <div class="timetable_con">
      <p class="title">离散数学</p>
      <p><span data-original-title="节 / 周">(3-4节)2-16周(双)</span></p>
      <p><span title="教师">示例教师丙</span></p>
    </div>
  </td></tr>
</table>`;

const visible = {
  getClientRects: () => [{}],
  ownerDocument: { defaultView: { getComputedStyle: () => ({}) } },
};
const table = {
  ...visible,
  rows: [
    { ...visible, cells: gridHeader.map(innerText => ({ innerText })) },
    { ...visible, cells: [] },
  ],
  matches: () => false,
  cloneNode: () => ({
    rows: [],
    attributes: [],
    querySelectorAll: () => [],
    outerHTML: gridHtml,
  }),
};

function pageDocument({ tables = [], frames = [], passwords = [] } = {}) {
  return {
    querySelectorAll(selector) {
      if (selector === "table") return tables;
      if (selector === "iframe, frame") return frames;
      return passwords;
    },
  };
}

function runCapture(script, document, postMessage) {
  vm.runInNewContext(script, { document, window: { ReactNativeWebView: { postMessage } } });
}

function setupBrowser() {
  const slots = [];
  let cursor = 0;
  let backCount = 0;
  let tree;
  let blur;
  const scripts = [];
  const slot = create => {
    const index = cursor++;
    return slots[index] ?? (slots[index] = create());
  };
  const react = {
    useRef: current => slot(() => ({ current })),
    useState(initial) {
      const state = slot(() => ({ value: initial }));
      return [state.value, next => { state.value = typeof next === "function" ? next(state.value) : next; }];
    },
    useMemo: create => create(),
    useCallback: callback => callback,
    useEffect: () => {},
  };
  const jsx = (type, props) => ({ type, props });
  const load = require("./load-project-ts.cjs")({
    react,
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    "expo-router": {
      router: { canGoBack: () => true, back: () => { backCount++; } },
      useFocusEffect: effect => { blur = effect(); },
      useLocalSearchParams: () => ({ url }),
    },
    "react-native": { Platform: { OS: "android" }, StyleSheet: { create: styles => styles }, Text: "Text", View: "View" },
    "react-native-safe-area-context": { useSafeAreaInsets: () => ({ bottom: 0 }) },
    "react-native-webview": { WebView: "WebView" },
    "@/components/Backdrop": { Backdrop: "Backdrop" },
    "@/components/PageHeader": { PageHeader: "PageHeader" },
    "@/components/prism": { PrismButton: "PrismButton", PrismDialog: "PrismDialog" },
    "@/theme/PrismThemeProvider": {
      usePrismTheme: () => ({ colorScheme: {} }),
      useScaledFont: size => size,
    },
    "expo/fetch": {},
    "expo-linking": {},
    "expo-network": {},
    "rn-mlkit-ocr": {},
    "@/components/prism/PrismAlertHost": {},
    "@/services/aiImport": {},
    "@/services/fileImport": {},
    "@/services/imageImportTask": {},
    "@/store/useSettings": {},
    "@/store/useStore": { useStore: { getState: () => ({ schedules: [{ totalWeeks: 16 }] }) } },
  });
  const Route = load("src/app/edu-import.tsx").default;
  const task = load("src/store/useImportTask.ts").useImportTask.getState;
  function find(node, predicate) {
    if (!node || typeof node !== "object") return undefined;
    if (predicate(node)) return node;
    const children = node.props?.children;
    return (Array.isArray(children) ? children : [children])
      .map(child => find(child, predicate)).find(Boolean);
  }
  function render() {
    cursor = 0;
    const route = Route();
    tree = route.type(route.props);
    return find(tree, node => node.type === "WebView").props;
  }
  const initial = render();
  initial.ref.current = { injectJavaScript: script => scripts.push(script), reload: () => {} };
  const onLoad = () => render().onLoad({ nativeEvent: { url } });
  const clickRead = () => {
    render();
    find(tree, node => node.props?.label === "读取当前课表").props.onPress();
  };
  const receive = (data, sender = origin) => render().onMessage({ nativeEvent: { url: sender, data } });
  const hint = () => {
    render();
    return find(tree, node => node.type === "Text").props.children;
  };
  const refresh = () => {
    render();
    const header = find(tree, node => node.type === "PageHeader");
    find(header.props.trailing, node => node.props?.accessibilityLabel === "刷新网页").props.onPress();
  };
  onLoad();
  return { scripts, clickRead, onLoad, receive, hint, refresh, task, blur: () => blur(), backCount: () => backCount };
}

test("read a Zhengfang grid and open the real import preview", () => {
  const app = setupBrowser();
  app.clickRead();
  const [script] = app.scripts;
  assert.doesNotThrow(() => parse(script, { ecmaVersion: 2020 }));
  const brokenTable = { getClientRects: () => { throw new Error("detached table"); } };
  const frame = { ...visible, contentDocument: pageDocument({ tables: [table] }) };
  runCapture(script, pageDocument({ tables: [brokenTable], frames: [frame] }), app.receive);
  assert.equal(app.backCount(), 1);
  assert.equal(app.task().status, "done");
  const courses = app.task().result.schedule.courses;
  assert.deepEqual(courses.map(course => [course.name, course.weekday, course.startPeriod, course.endPeriod, course.weeks]), [
    ["数据结构", 4, 3, 3, [1, 3, 5, 7, 9, 11, 13, 15]],
    ["离散数学", 4, 3, 4, [2, 4, 6, 8, 10, 12, 14, 16]],
  ]);
  assert.equal(courses[0].teacher, "示例教师甲、乙");
  assert.equal(courses[0].classroom, "示例校区第二教学楼专用教室");
});

test("retry a missing acknowledgment once, then expire it", ({ mock }) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const app = setupBrowser();
  app.clickRead();
  mock.timers.tick(4000);
  assert.equal(app.scripts.length, 2);
  mock.timers.tick(4000);
  assert.match(app.hint(), /未收到网页的读取回传/);
  runCapture(app.scripts[0], pageDocument({ tables: [table] }), app.receive);
  assert.equal(app.task().status, "idle");
});

test("acknowledgment stops retries and refresh rejects the previous result", ({ mock }) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const app = setupBrowser();
  app.clickRead();
  const messages = [];
  runCapture(app.scripts[0], pageDocument({ tables: [table] }), data => messages.push(data));
  app.receive(messages[0]);
  mock.timers.tick(8000);
  assert.equal(app.scripts.length, 1);
  assert.match(app.hint(), /课表读取超时/);
  app.clickRead();
  runCapture(app.scripts[1], pageDocument({ tables: [table] }), data => messages.push(data));
  app.refresh();
  app.onLoad();
  app.clickRead();
  app.receive(messages[3]);
  runCapture(app.scripts[2], pageDocument({ tables: [table] }), data => app.receive(data, "https://other.example.edu.cn"));
  assert.equal(app.task().status, "idle");
  runCapture(app.scripts[2], pageDocument({ tables: [table] }), app.receive);
  assert.equal(app.task().status, "done");
});

test("report DOM errors, login, empty pages, and empty course results in place", () => {
  const app = setupBrowser();
  const unusable = { querySelectorAll: () => { throw new Error("unavailable DOM"); } };
  const cases = [
    [unusable, /读取课表页面时出错/],
    [pageDocument({ passwords: [visible] }), /完成登录/],
    [pageDocument(), /没有识别到课表/],
    [pageDocument({ tables: [{ ...table, cloneNode: () => ({ ...table.cloneNode(), outerHTML: "<table></table>" }) }] }), /没有识别到课程/],
  ];
  for (const [document, expected] of cases) {
    app.clickRead();
    runCapture(app.scripts.at(-1), document, app.receive);
    assert.match(app.hint(), expected);
  }
  assert.equal(app.backCount(), 0);
});

test("leaving the browser cancels an active read", ({ mock }) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const app = setupBrowser();
  app.clickRead();
  app.blur();
  mock.timers.tick(8000);
  runCapture(app.scripts[0], pageDocument({ tables: [table] }), app.receive);
  assert.equal(app.scripts.length, 1);
  assert.equal(app.task().status, "idle");
});
