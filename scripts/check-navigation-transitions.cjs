const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const load = require("./load-project-ts.cjs")();

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const {
  PAGE_TRANSITION_CURVE,
  pageTransitionDuration,
  pageSlideDistance,
  getPageTransitionStyle,
  beginOverlayRouteHandoff,
  isOverlayRouteHandoffActive,
  handoffOverlayToRoute,
} = load("src/theme/navigationMotion.ts");

async function main() {
  // 1. Existing curve/duration/distance invariants must remain exact
  assert.deepEqual(PAGE_TRANSITION_CURVE, [0.2, 0.65, 0.35, 1]);
  assert.equal(pageTransitionDuration("slide"), 190);
  assert.equal(pageTransitionDuration("fade"), 165);
  assert.equal(pageSlideDistance(300), 24);
  assert.equal(pageSlideDistance(600), 36);
  assert.equal(pageSlideDistance(0), 0);
  assert.deepEqual(getPageTransitionStyle(0, "slide", 1, 500), {
    opacity: 0,
    transform: [{ translateX: 36 }],
  });
  assert.deepEqual(getPageTransitionStyle(0, "fade", 1, 500), {
    opacity: 0,
    transform: [{ translateX: 0 }],
  });

  // 2. Overlay-to-route handoff lifecycle & edge cases
  assert.equal(isOverlayRouteHandoffActive(), false, "idle handoff must default to false");

  const events = [];
  handoffOverlayToRoute(
    () => {
      events.push(["close", isOverlayRouteHandoffActive()]);
    },
    () => {
      events.push(["navigate", isOverlayRouteHandoffActive()]);
    },
  );
  assert.deepEqual(events, [
    ["close", true],
    ["navigate", true],
  ]);
  // Microtask (React concurrent/useLayoutEffect commit window) still sees handoff active
  await Promise.resolve();
  assert.equal(
    isOverlayRouteHandoffActive(),
    true,
    "microtask commit window must still see active handoff",
  );
  // Next macrotask resets handoff so normal scrim/button/drag sheet closes animate normally
  await wait(5);
  assert.equal(
    isOverlayRouteHandoffActive(),
    false,
    "macrotask boundary must clear handoff flag",
  );

  // Error path: throwing inside closeOverlay or navigate must immediately clean up handoff flag
  assert.throws(() => {
    handoffOverlayToRoute(
      () => {
        throw new Error("boom");
      },
      () => {
        events.push(["unreachable", true]);
      },
    );
  }, /boom/);
  assert.equal(
    isOverlayRouteHandoffActive(),
    false,
    "throwing handoff must clean up pending flag immediately",
  );

  // Repeated rapid beginOverlayRouteHandoff calls coalesce cleanly
  beginOverlayRouteHandoff();
  beginOverlayRouteHandoff();
  assert.equal(isOverlayRouteHandoffActive(), true);
  await wait(5);
  assert.equal(isOverlayRouteHandoffActive(), false);

  // 2b. Behavioral test: useTabTransition unready cold-start wait + immediate mid-transition retarget/reversal
  {
    const slots = [];
    let cursor = 0;
    let layoutCleanups = [];
    let pendingLayoutEffects = [];
    const mockReact = {
      useState(initial) {
        const idx = cursor++;
        if (!(idx in slots)) {
          slots[idx] = typeof initial === "function" ? initial() : initial;
        }
        return [
          slots[idx],
          (next) => {
            slots[idx] = typeof next === "function" ? next(slots[idx]) : next;
          },
        ];
      },
      useLayoutEffect(effect, deps) {
        const idx = cursor++;
        const prev = slots[idx];
        const changed =
          !prev || !deps || deps.some((d, i) => !Object.is(d, prev.deps[i]));
        if (changed) {
          pendingLayoutEffects.push({ idx, effect, deps });
        }
      },
    };
    const tabLoad = require("./load-project-ts.cjs")({
      react: mockReact,
      "react-native-reanimated": {
        useReducedMotion: () => false,
        useSharedValue: (init) => {
          let val = init;
          return {
            get: () => val,
            set: (next) => {
              val = next;
            },
          };
        },
        withTiming: (_to) => 0.35, // mid-flight: does NOT invoke finish synchronously
        cancelAnimation: () => {},
        Easing: { bezier: () => (t) => t },
      },
      "react-native-worklets": {
        scheduleOnUI: (fn) => fn(),
        scheduleOnRN: (fn) => fn(),
      },
    });
    const { useTabTransition } = tabLoad("src/hooks/useTabEnterMotion.ts");
    const renderHook = (selected, mode, ready) => {
      for (let guard = 0; guard < 5; guard++) {
        cursor = 0;
        pendingLayoutEffects = [];
        const prevSnapshot = slots.slice();
        const out = useTabTransition(selected, mode, ready);
        const stateMutatedDuringRender = slots.some(
          (v, i) => !Object.is(v, prevSnapshot[i]),
        );
        if (!stateMutatedDuringRender || guard === 4) {
          for (const item of pendingLayoutEffects) {
            if (layoutCleanups[item.idx]) layoutCleanups[item.idx]();
            layoutCleanups[item.idx] = item.effect() || null;
            slots[item.idx] = { deps: item.deps };
          }
          return out;
        }
      }
    };

    // Initial tab 0 settled
    let state = renderHook(0, "slide", true);
    assert.equal(state.from, null);
    assert.equal(state.to, 0);

    // Cold-launch tap to unready tab 4 (<400ms before prewarm): waits until layout ready
    state = renderHook(4, "slide", false);
    assert.equal(state.from, null);
    assert.equal(state.to, 0);

    // Tab 4 layout completes -> starts 0 -> 4 transition immediately
    state = renderHook(4, "slide", true);
    assert.equal(state.from, 0);
    assert.equal(state.to, 4);

    // Mid-transition retarget (user taps tab 1 before 0 -> 4 finishes): must retarget 4 -> 1 immediately
    state = renderHook(1, "slide", true);
    assert.equal(state.from, 4);
    assert.equal(state.to, 1);

    // Mid-transition reversal (user taps back to tab 4 while 4 -> 1 is in flight): must reverse 1 -> 4 immediately
    state = renderHook(4, "slide", true);
    assert.equal(state.from, 1);
    assert.equal(state.to, 4);
  }

  // 2c. Behavioral test: PrismDialog unmounts synchronously on Render 1 under handoffOverlayToRoute
  // (even BEFORE passive useEffect or setTimeout(0) macrotask fires) while keeping animated exit on normal close
  {
    const slots = [];
    let cursor = 0;
    let pendingLayoutEffects = [];
    const jsx = (type, props) => ({ type, props });
    const mockReact = {
      createContext: (def) => ({ _currentValue: def, Provider: "Provider" }),
      useContext: (ctx) => ctx._currentValue,
      useId: () => "id",
      useMemo: (fn) => fn(),
      useCallback: (fn) => fn,
      useRef: (init) => {
        const idx = cursor++;
        if (!(idx in slots)) slots[idx] = { current: init };
        return slots[idx];
      },
      useState(initial) {
        const idx = cursor++;
        if (!(idx in slots)) {
          slots[idx] = typeof initial === "function" ? initial() : initial;
        }
        return [
          slots[idx],
          (next) => {
            slots[idx] = typeof next === "function" ? next(slots[idx]) : next;
          },
        ];
      },
      useEffect: () => {
        cursor++; // Intentionally passive (not run synchronously) to catch passive-effect timing bugs!
      },
      useLayoutEffect(effect, deps) {
        const idx = cursor++;
        const prev = slots[idx];
        const changed =
          !prev || !deps || deps.some((d, i) => !Object.is(d, prev.deps[i]));
        if (changed) pendingLayoutEffects.push({ idx, effect, deps });
      },
    };
    const dialogLoad = require("./load-project-ts.cjs")({
      react: mockReact,
      "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
      "react-native": {
        BackHandler: { addEventListener: () => ({ remove: () => {} }) },
        Modal: "Modal",
        Platform: { OS: "android", Version: 34 },
        Pressable: "Pressable",
        StyleSheet: {
          create: (s) => s,
          absoluteFill: {},
          hairlineWidth: 1,
        },
        Text: "Text",
        View: "View",
      },
      "react-native-reanimated": {
        default: { View: "AnimatedView" },
        View: "AnimatedView",
        useReducedMotion: () => false,
        useSharedValue: (init) => {
          let val = init;
          return {
            get: () => val,
            set: (next) => {
              val = next;
            },
          };
        },
        useAnimatedStyle: (fn) => fn(),
        withSpring: (v) => v,
        withTiming: () => 0.5, // mid-exit: does not finish synchronously
        cancelAnimation: () => {},
        Easing: { out: (f) => f, cubic: (t) => t },
      },
      "react-native-worklets": { scheduleOnRN: (fn) => fn() },
      "@/components/prism/PrismLiquidGlass": { PrismLiquidGlass: "PrismLiquidGlass" },
      "@/components/prism/GlassTargetContext": { GlassTargetProvider: "GlassTargetProvider" },
      "@/components/prism/PrismButton": { PrismButton: "PrismButton" },
      "@/theme/PrismThemeProvider": {
        ElevatedSurfaceTheme: ({ children }) => children,
        SheetScope: ({ children }) => children,
        usePrismTheme: () => ({
          isDark: true,
          colorScheme: {
            scrim: "#000000",
            onSurface: "#FFFFFF",
            onSurfaceVariant: "#CCCCCC",
            outlineVariant: "#444444",
          },
        }),
        useScaledFont: (s) => s,
      },
    });
    const { PrismDialog } = dialogLoad("src/components/prism/PrismDialog.tsx");
    const navMotion = dialogLoad("src/theme/navigationMotion.ts");
    const evalNode = (node) => {
      if (node == null || typeof node !== "object") return node;
      if (Array.isArray(node)) return node.map(evalNode);
      if (typeof node.type === "function") return evalNode(node.type(node.props));
      if (node.props && "children" in node.props) {
        return {
          ...node,
          props: { ...node.props, children: evalNode(node.props.children) },
        };
      }
      return node;
    };
    const hasModal = (node) => {
      if (!node || typeof node !== "object") return false;
      if (Array.isArray(node)) return node.some(hasModal);
      if (node.type === "Modal") return true;
      return hasModal(node.props?.children);
    };
    const renderDialog = (props) => {
      for (let guard = 0; guard < 6; guard++) {
        cursor = 0;
        pendingLayoutEffects = [];
        const before = slots.slice();
        const tree = evalNode(PrismDialog(props));
        const mutatedRender = slots.some((v, i) => !Object.is(v, before[i]));
        if (mutatedRender && guard < 5) continue;
        const beforeEffects = slots.slice();
        for (const item of pendingLayoutEffects) {
          if (slots[item.idx]?.cleanup) slots[item.idx].cleanup();
          const cleanup = item.effect() || null;
          slots[item.idx] = { deps: item.deps, cleanup };
        }
        const mutatedEffects = slots.some((v, i) => {
          const prev = beforeEffects[i];
          if (v && typeof v === "object" && "deps" in v) return false;
          return !Object.is(v, prev);
        });
        if (!mutatedEffects || guard === 5) return tree;
      }
    };

    let exitedCount = 0;
    const baseProps = {
      title: "HTTP 提示",
      actions: [{ label: "取消" }],
      onClose: () => {},
      onExited: () => {
        exitedCount++;
      },
    };
    assert.equal(hasModal(renderDialog({ ...baseProps, visible: true })), true, "open dialog mounts Modal");
    // Normal close keeps Modal mounted during 180ms exit animation
    assert.equal(
      hasModal(renderDialog({ ...baseProps, visible: false })),
      true,
      "normal close must retain Modal for 180ms exit fade",
    );
    // Re-open, then close via handoffOverlayToRoute -> must unmount synchronously on Render 1!
    assert.equal(hasModal(renderDialog({ ...baseProps, visible: true })), true);
    let modalPresentAfterHandoff = true;
    navMotion.handoffOverlayToRoute(
      () => {
        modalPresentAfterHandoff = hasModal(renderDialog({ ...baseProps, visible: false }));
      },
      () => {},
    );
    assert.equal(
      modalPresentAfterHandoff,
      false,
      "handoffOverlayToRoute must unmount PrismDialog Modal synchronously without waiting for passive useEffect",
    );
    assert.equal(exitedCount, 1, "handoffOverlayToRoute must still fire onExited synchronously");
    await wait(5);
  }

  // 2d. Behavioral test: useForegroundClock skips same-bucket focus/AppState re-renders,
  // refreshes across buckets, and force-updates on CourseSystemTimeChanged
  {
    let clockMs = 10_000;
    let tzOffsetMinutes = -480;
    const RealDate = Date;
    function FakeDate(...args) {
      if (!(this instanceof FakeDate)) return new RealDate(clockMs).toString();
      const inst = args.length === 0 ? new RealDate(clockMs) : new RealDate(...args);
      inst.getTimezoneOffset = () => tzOffsetMinutes;
      return inst;
    }
    FakeDate.now = () => clockMs;
    Object.setPrototypeOf(FakeDate, RealDate);
    FakeDate.prototype = RealDate.prototype;

    let focusCallback = null;
    let appListener = null;
    let timeChangedListener = null;
    const intervals = new Map();
    const timeouts = new Map();
    let timerSeq = 1;
    let stateVal;
    let renderUpdates = 0;

    const appState = {
      currentState: "active",
      addEventListener: (_type, fn) => {
        appListener = fn;
        return { remove: () => { appListener = null; } };
      },
    };
    const deviceEmitter = {
      addListener: (event, fn) => {
        if (event === "CourseSystemTimeChanged") timeChangedListener = fn;
        return { remove: () => { if (event === "CourseSystemTimeChanged") timeChangedListener = null; } };
      },
    };
    const clockLoad = require("./load-project-ts.cjs")({
      "expo-router": {
        useFocusEffect: (cb) => {
          focusCallback = cb;
        },
      },
      react: {
        useCallback: (fn) => fn,
        useState: (init) => {
          if (stateVal === undefined) {
            stateVal = typeof init === "function" ? init() : init;
          }
          return [
            stateVal,
            (updater) => {
              const next = typeof updater === "function" ? updater(stateVal) : updater;
              if (!Object.is(next, stateVal)) {
                stateVal = next;
                renderUpdates++;
              }
            },
          ];
        },
      },
      "react-native": {
        AppState: appState,
        DeviceEventEmitter: deviceEmitter,
      },
    });
    const origTimers = {
      Date: globalThis.Date,
      setInterval: globalThis.setInterval,
      clearInterval: globalThis.clearInterval,
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
    };
    globalThis.Date = FakeDate;
    globalThis.setInterval = (fn, ms) => {
      const id = timerSeq++;
      intervals.set(id, { fn, ms });
      return id;
    };
    globalThis.clearInterval = (id) => intervals.delete(id);
    globalThis.setTimeout = (fn, ms) => {
      const id = timerSeq++;
      timeouts.set(id, { fn, ms });
      return id;
    };
    globalThis.clearTimeout = (id) => timeouts.delete(id);
    try {
      const { useForegroundClock } = clockLoad("src/hooks/useForegroundClock.ts");

      const initialDate = useForegroundClock(30_000, true);
      assert.equal(initialDate.getTime(), 10_000);
      clockMs = 10_005;
      let cleanup = focusCallback();
      assert.equal(renderUpdates, 0, "initial focus in same 30s bucket must not trigger extra setNow re-render");
      assert.equal(Object.is(stateVal, initialDate), true);

      // Push secondary screen -> blur, then pop back 12s later within the same [0, 30_000) bucket
      cleanup();
      assert.equal(intervals.size, 0);
      assert.equal(timeouts.size, 0);
      clockMs = 22_000;
      cleanup = focusCallback();
      assert.equal(
        renderUpdates,
        0,
        "returning from secondary screen within the same 30s bucket must NOT re-render Frame 0",
      );
      assert.equal(Object.is(stateVal, initialDate), true);

      // Boundary timer fires at 30_040ms -> crosses into bucket 1 -> must update once
      clockMs = 30_040;
      const firstBoundary = [...timeouts.values()][0];
      assert.ok(firstBoundary && Number.isFinite(firstBoundary.ms) && firstBoundary.ms >= 40);
      firstBoundary.fn();
      assert.equal(renderUpdates, 1, "crossing wall-clock bucket boundary must update clock");
      assert.equal(stateVal.getTime(), 30_040);

      // AppState background -> active within same bucket [30_000, 60_000) -> 0 extra re-render
      const bucket1Date = stateVal;
      appState.currentState = "background";
      appListener("background");
      clockMs = 44_000;
      appState.currentState = "active";
      appListener("active");
      assert.equal(renderUpdates, 1, "same-bucket AppState resume must not force re-render");
      assert.equal(Object.is(stateVal, bucket1Date), true);

      // CourseSystemTimeChanged within the SAME bucket [30_000, 60_000) MUST force-update!
      clockMs = 45_000;
      assert.ok(typeof timeChangedListener === "function");
      timeChangedListener();
      assert.equal(renderUpdates, 2, "CourseSystemTimeChanged must force-update even inside same time bucket");
      assert.equal(Object.is(stateVal, bucket1Date), false);
      assert.equal(stateVal.getTime(), 45_000);

      // Cross-bucket focus return [30_000, 60_000) -> [60_000, 90_000) -> updates immediately
      cleanup();
      clockMs = 62_500;
      cleanup = focusCallback();
      assert.equal(renderUpdates, 3, "returning after crossing into new bucket must update immediately");
      assert.equal(stateVal.getTime(), 62_500);

      // Background CourseSystemTimeChanged (e.g. timezone change in OS settings) must force-update on foreground return
      const bucket2Date = stateVal;
      appState.currentState = "background";
      appListener("background");
      timeChangedListener();
      assert.equal(renderUpdates, 3, "background CourseSystemTimeChanged must not render while backgrounded");
      clockMs = 64_000; // still inside [60_000, 90_000) bucket!
      appState.currentState = "active";
      appListener("active");
      assert.equal(
        renderUpdates,
        4,
        "returning to active after background CourseSystemTimeChanged must force-update even in same bucket",
      );
      assert.equal(Object.is(stateVal, bucket2Date), false);
      cleanup();

      // Unfocused screen (e.g. (tabs) blurred while /settings/schedule is on top) MUST still refresh on
      // focus return if CourseSystemTimeChanged fired while unfocused inside the SAME 30s UTC bucket!
      const beforeUnfocusedTimeChange = stateVal;
      timeChangedListener();
      assert.equal(renderUpdates, 4, "unfocused screen must not render while blurred");
      clockMs = 66_000; // still inside [60_000, 90_000) UTC bucket!
      cleanup = focusCallback();
      assert.equal(
        renderUpdates,
        5,
        "returning to an unfocused screen after CourseSystemTimeChanged in same UTC bucket must force-update",
      );
      assert.equal(Object.is(stateVal, beforeUnfocusedTimeChange), false);

      // Local timezone offset shift (getTimezoneOffset change) within the SAME 30s UTC bucket must also update
      cleanup();
      const beforeTzShift = stateVal;
      tzOffsetMinutes = -540; // UTC+8 -> UTC+9 without changing UTC epoch bucket
      clockMs = 68_000; // still inside [60_000, 90_000) UTC bucket!
      cleanup = focusCallback();
      assert.equal(
        renderUpdates,
        6,
        "timezone offset shift inside same UTC epoch bucket must force-update on focus return",
      );
      assert.equal(Object.is(stateVal, beforeTzShift), false);
      cleanup();

      // Larger custom intervalMs (120_000ms) must respect full 120s bucket rather than clamping to 60s
      stateVal = undefined;
      renderUpdates = 0;
      clockMs = 10_000;
      useForegroundClock(120_000, true);
      let longCleanup = focusCallback();
      assert.equal(renderUpdates, 0);
      clockMs = 60_040; // crosses 60s boundary check, still inside [0, 120_000) bucket
      [...timeouts.values()][0].fn();
      assert.equal(renderUpdates, 0, "120s clock must not fire early at 60s boundary");
      clockMs = 120_040;
      [...timeouts.values()][0].fn();
      assert.equal(renderUpdates, 1, "120s clock updates on crossing 120s bucket");
      longCleanup();

      // Edge cases: enabled = false arms 0 timers; NaN intervalMs falls back safely
      useForegroundClock(30_000, false);
      assert.equal(focusCallback(), undefined);
      assert.equal(intervals.size, 0);
      useForegroundClock(Number.NaN, true);
      const nanCleanup = focusCallback();
      assert.equal([...intervals.values()][0].ms, 30_000, "NaN intervalMs must fall back safely to 30_000ms");
      assert.ok(Number.isFinite([...timeouts.values()][0].ms));
      nanCleanup();
    } finally {
      Object.assign(globalThis, origTimers);
    }
  }

  // 2e. Behavioral test: GlassTargetContext decouples target ref from targetId
  {
    const providerCommits = new Map();
    const createCtx = (defaultVal) => {
      function Provider({ value, children }) {
        const history = providerCommits.get(ctx) || [];
        const changed = history.length === 0 || !Object.is(history[history.length - 1], value);
        history.push(value);
        providerCommits.set(ctx, history);
        ctx._currentValue = value;
        ctx._changedOnLastRender = changed;
        return children;
      }
      const ctx = {
        _currentValue: defaultVal,
        Provider,
      };
      Provider._ctx = ctx;
      return ctx;
    };
    const jsx = (type, props) => ({ type, props });
    const evalTree = (node) => {
      if (node == null || typeof node !== "object") return node;
      if (Array.isArray(node)) return node.map(evalTree);
      if (typeof node.type === "function") {
        if (node.type._ctx) {
          const ctx = node.type._ctx;
          const prevVal = ctx._currentValue;
          const out = node.type(node.props);
          const evaluated = evalTree(out);
          ctx._currentValue = prevVal;
          return evaluated;
        }
        return evalTree(node.type(node.props));
      }
      if (node.props && "children" in node.props) {
        return { ...node, props: { ...node.props, children: evalTree(node.props.children) } };
      }
      return node;
    };
    const ctxLoad = require("./load-project-ts.cjs")({
      react: {
        createContext: createCtx,
        useContext: (ctx) => ctx._currentValue,
      },
      "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    });
    const { GlassTargetProvider, useGlassTarget, useGlassTargetId } = ctxLoad(
      "src/components/prism/GlassTargetContext.tsx",
    );

    const stableRef = { current: { nativeTag: 99 } };
    const targetReads = [];
    const idReads = [];
    function ConsumerProbe() {
      targetReads.push(useGlassTarget());
      idReads.push(useGlassTargetId());
      return null;
    }

    // Render 1: initial mount before ref callback resolves targetId
    evalTree(
      jsx(GlassTargetProvider, {
        target: stableRef,
        targetId: undefined,
        children: jsx(ConsumerProbe, {}),
      }),
    );
    const [refCtx, idCtx] = [...providerCommits.keys()];
    assert.equal(targetReads[0], stableRef);
    assert.equal(idReads[0], undefined);

    // Render 2: startTransition sets targetId = 1423 while target ref stays identical
    evalTree(
      jsx(GlassTargetProvider, {
        target: stableRef,
        targetId: 1423,
        children: jsx(ConsumerProbe, {}),
      }),
    );
    assert.equal(
      refCtx._changedOnLastRender,
      false,
      "updating targetId must NOT invalidate GlassTargetRefContext / useGlassTarget() consumers",
    );
    assert.equal(idCtx._changedOnLastRender, true);
    assert.equal(targetReads[1], stableRef);
    assert.equal(idReads[1], 1423);

    // Render 3: empty GlassTargetProvider defaults cleanly to undefined
    evalTree(jsx(GlassTargetProvider, { children: jsx(ConsumerProbe, {}) }));
    assert.equal(targetReads[2], undefined);
    assert.equal(idReads[2], undefined);

    // 2e-ii. Behavioral test: GlassSamplingScope defers non-hidden route-blur pause past 190ms transition,
    // cancels cleanly on rapid back/unmount, pauses immediately when hidden, and wakes synchronously
    {
      const scopeSlots = [];
      let scopeCursor = 0;
      let scopeEffects = [];
      const scopeTimers = new Map();
      let scopeTimerSeq = 1;
      const origSetTimeout = globalThis.setTimeout;
      const origClearTimeout = globalThis.clearTimeout;
      globalThis.setTimeout = (fn, ms) => {
        const id = scopeTimerSeq++;
        scopeTimers.set(id, { fn, ms });
        return id;
      };
      globalThis.clearTimeout = (id) => scopeTimers.delete(id);
      try {
        const scopeLoad = require("./load-project-ts.cjs")({
          react: {
            createContext: createCtx,
            useContext: (ctx) => ctx._currentValue,
            startTransition: (fn) => fn(),
            useState(init) {
              const idx = scopeCursor++;
              if (!(idx in scopeSlots)) {
                scopeSlots[idx] = typeof init === "function" ? init() : init;
              }
              return [
                scopeSlots[idx],
                (next) => {
                  scopeSlots[idx] = typeof next === "function" ? next(scopeSlots[idx]) : next;
                },
              ];
            },
            useEffect(effect, deps) {
              const idx = scopeCursor++;
              const prev = scopeSlots[idx];
              const changed =
                !prev || !deps || deps.some((d, i) => !Object.is(d, prev.deps[i]));
              if (changed) scopeEffects.push({ idx, effect, deps });
            },
          },
          "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
        });
        const {
          GlassSamplingScope,
          useGlassSamplingPaused,
          useGlassSamplingHidden,
        } = scopeLoad("src/components/prism/GlassTargetContext.tsx");
        let observedPaused = null;
        let observedHidden = null;
        function SamplingProbe() {
          observedPaused = useGlassSamplingPaused();
          observedHidden = useGlassSamplingHidden();
          return null;
        }
        const renderScope = (paused, hidden = false) => {
          for (let guard = 0; guard < 4; guard++) {
            scopeCursor = 0;
            scopeEffects = [];
            const before = scopeSlots.slice();
            evalTree(
              jsx(GlassSamplingScope, {
                paused,
                hidden,
                children: jsx(SamplingProbe, {}),
              }),
            );
            if (scopeSlots.some((v, i) => !Object.is(v, before[i])) && guard < 3) {
              continue;
            }
            for (const item of scopeEffects) {
              if (scopeSlots[item.idx]?.cleanup) scopeSlots[item.idx].cleanup();
              const cleanup = item.effect() || null;
              scopeSlots[item.idx] = { deps: item.deps, cleanup };
            }
            break;
          }
        };

        renderScope(false, false);
        assert.equal(observedPaused, false);
        assert.equal(observedHidden, false);

        // Route blurs (paused=true, hidden=false): Frame 0 MUST keep observedPaused=false during 190ms transition!
        renderScope(true, false);
        assert.equal(
          observedPaused,
          false,
          "non-hidden route blur must defer GlassSamplingPausedContext flip past Frame 0",
        );
        assert.equal(scopeTimers.size, 1);

        // Rapid hardware back (<190ms) cancels settle timer with 0 pause/unpause churn
        renderScope(false, false);
        assert.equal(observedPaused, false);
        assert.equal(scopeTimers.size, 0, "rapid focus return must cancel pending settle-pause timer");

        // Sustained blur (>220ms) commits paused=true after transition settles
        renderScope(true, false);
        assert.equal(scopeTimers.size, 1);
        const settleEntry = [...scopeTimers.values()][0];
        assert.ok(settleEntry.ms >= 200);
        settleEntry.fn();
        renderScope(true, false);
        assert.equal(observedPaused, true, "sustained route blur freezes background blur sampling after transition");

        // Focus return wakes synchronously on Render 1
        renderScope(false, false);
        assert.equal(observedPaused, false, "focus return must unpause sampling synchronously");

        // Hidden scope (display:none tab / hidden orb) pauses immediately on Render 1 without delay
        renderScope(true, true);
        assert.equal(observedPaused, true, "hidden scope must pause immediately without settle delay");
        assert.equal(observedHidden, true);
        assert.equal(scopeTimers.size, 0);
      } finally {
        globalThis.setTimeout = origSetTimeout;
        globalThis.clearTimeout = origClearTimeout;
      }
    }
  }

  // 2f. Behavioral test: SemesterWeekTrack snaps without animation on initial layout & resize,
  // and only animates subsequent user week selection changes when reducedMotion is false
  {
    const slots = [];
    let cursor = 0;
    let pendingEffects = [];
    let rafQueue = [];
    let reduced = false;
    const scrollCalls = [];
    let lastScrollProps = null;

    const jsx = (type, props) => ({ type, props });
    const evalTree = (node) => {
      if (node == null || typeof node !== "object") return node;
      if (Array.isArray(node)) return node.map(evalTree);
      if (node.type === "ScrollView") {
        lastScrollProps = node.props;
        if (node.props.ref && typeof node.props.ref === "object") {
          node.props.ref.current = {
            scrollTo: (opts) => scrollCalls.push(opts),
          };
        }
      }
      if (typeof node.type === "function") return evalTree(node.type(node.props));
      if (node.props && "children" in node.props) {
        return { ...node, props: { ...node.props, children: evalTree(node.props.children) } };
      }
      return node;
    };
    const mockReact = {
      useRef: (init) => {
        const idx = cursor++;
        if (!(idx in slots)) slots[idx] = { current: init };
        return slots[idx];
      },
      useState(initial) {
        const idx = cursor++;
        if (!(idx in slots)) {
          slots[idx] = typeof initial === "function" ? initial() : initial;
        }
        return [
          slots[idx],
          (next) => {
            slots[idx] = typeof next === "function" ? next(slots[idx]) : next;
          },
        ];
      },
      useMemo: (fn) => fn(),
      useEffect(effect, deps) {
        const idx = cursor++;
        const prev = slots[idx];
        const changed =
          !prev || !deps || deps.some((d, i) => !Object.is(d, prev.deps[i]));
        if (changed) pendingEffects.push({ idx, effect, deps });
      },
    };
    const weekLoad = require("./load-project-ts.cjs")({
      "@expo/vector-icons/Ionicons": "Ionicons",
      react: mockReact,
      "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
      "react-native": {
        Pressable: "Pressable",
        ScrollView: "ScrollView",
        StyleSheet: { create: (s) => s },
        Text: "Text",
        View: "View",
      },
      "react-native-reanimated": {
        default: { View: "AnimatedView" },
        useReducedMotion: () => reduced,
      },
      "react-native-gesture-handler": {
        Gesture: { Native: () => ({}) },
        GestureDetector: ({ children }) => children,
      },
      "@/components/PeriodSettings": { PeriodSettings: "PeriodSettings" },
      "@/components/prism": {
        prismAlert: () => {},
        PrismButton: "PrismButton",
        PrismChip: "PrismChip",
        PrismDatePickerSheet: "PrismDatePickerSheet",
        PrismListGroup: "PrismListGroup",
        PrismRow: "PrismRow",
        PrismSheet: "PrismSheet",
        PrismTextField: "PrismTextField",
        SelectionCheck: "SelectionCheck",
      },
      "@/components/prism/PrismPill": { PrismPill: ({ children }) => children },
      "@/components/prism/PrismSelectionTrack": { PrismSelectionTrack: "PrismSelectionTrack" },
      "@/components/prism/PrismSegmentedControl": { PrismSegmentedControl: "PrismSegmentedControl" },
      "@/components/prism/PrismLiquidGlass": { usePrismNestedFill: () => "#222" },
      "@/hooks/useForegroundClock": { useForegroundClock: () => new Date(0) },
      "@/store/useSettings": { useSettings: () => null },
      "@/store/useStore": { useStore: () => null },
      "@/theme/PrismThemeProvider": {
        usePrismTheme: () => ({
          colorScheme: { primary: "#4F8CFF", onSurfaceVariant: "#999999" },
        }),
        useScaledFont: (n) => n,
      },
      "@/utils/haptics": { selectHaptic: () => {}, tapHaptic: () => {} },
      "./SettingsShared": {
        DateRow: "DateRow",
        ToggleRow: "ToggleRow",
        useCardEnter: () => undefined,
      },
      "./ScheduleOrderList": { ScheduleOrderList: "ScheduleOrderList" },
    });
    const origRaf = {
      requestAnimationFrame: globalThis.requestAnimationFrame,
      cancelAnimationFrame: globalThis.cancelAnimationFrame,
    };
    globalThis.requestAnimationFrame = (fn) => {
      rafQueue.push(fn);
      return rafQueue.length;
    };
    globalThis.cancelAnimationFrame = () => {};
    try {
      const { SemesterWeekTrack } = weekLoad(
        "src/screens/settings/ScheduleSemesterSettings.tsx",
      );
      const renderTrack = (totalWeeks) => {
        cursor = 0;
        pendingEffects = [];
        evalTree(jsx(SemesterWeekTrack, { totalWeeks, onSelect: () => {} }));
        for (const item of pendingEffects) {
          if (slots[item.idx]?.cleanup) slots[item.idx].cleanup();
          const cleanup = item.effect() || null;
          slots[item.idx] = { deps: item.deps, cleanup };
        }
        while (rafQueue.length > 0) rafQueue.shift()();
      };

      // Initial mount before layout (width = 0): 0 scroll calls
      renderTrack(20);
      assert.equal(scrollCalls.length, 0);

      // First onLayout (width = 340): must snap with animated: false (NEVER animated: true mid-transition!)
      lastScrollProps.onLayout({ nativeEvent: { layout: { width: 340 } } });
      renderTrack(20);
      assert.ok(scrollCalls.length >= 1);
      assert.ok(
        scrollCalls.every((c) => c.animated === false),
        "initial layout of SemesterWeekTrack must snap with animated: false",
      );

      // Container width resize (width = 680, totalWeeks unchanged = 20): must ALSO snap animated: false
      scrollCalls.length = 0;
      lastScrollProps.onLayout({ nativeEvent: { layout: { width: 680 } } });
      renderTrack(20);
      assert.ok(scrollCalls.length >= 1);
      assert.ok(
        scrollCalls.every((c) => c.animated === false),
        "viewport resize without week change must snap with animated: false",
      );

      // User selects week 12 after initial layout -> must animate smoothly (animated: true)
      scrollCalls.length = 0;
      renderTrack(12);
      assert.equal(scrollCalls.length, 1);
      assert.equal(scrollCalls[0].animated, true, "subsequent week change must animate");

      // Reduced motion enabled -> subsequent week change must snap (animated: false)
      scrollCalls.length = 0;
      reduced = true;
      renderTrack(1);
      assert.ok(scrollCalls.length >= 1);
      assert.ok(
        scrollCalls.every((c) => c.animated === false),
        "reducedMotion must disable week scroll animation",
      );
      assert.equal(scrollCalls[0].x, 0, "week 1 must clamp cleanly to x = 0");

      // Reduced motion toggling WITHOUT width or totalWeeks changing must NOT yank manual scroll
      scrollCalls.length = 0;
      reduced = false;
      renderTrack(1);
      assert.equal(
        scrollCalls.length,
        0,
        "reducedMotion change without width/week change must not yank scroll position",
      );

      // Delayed Android Fabric onContentSizeChange arriving after initial onLayout must also snap animated: false
      slots.length = 0;
      scrollCalls.length = 0;
      renderTrack(24);
      lastScrollProps.onLayout({ nativeEvent: { layout: { width: 340 } } });
      renderTrack(24);
      scrollCalls.length = 0;
      lastScrollProps.onContentSizeChange(1560, 40);
      assert.equal(scrollCalls.length, 1, "first onContentSizeChange after onLayout must snap cleanly");
      assert.equal(scrollCalls[0].animated, false);
      assert.ok(scrollCalls[0].x > 0);

      // Boundary / NaN totalWeeks must never produce NaN scroll offset
      scrollCalls.length = 0;
      reduced = true;
      renderTrack(Number.NaN);
      assert.ok(scrollCalls.every((c) => Number.isFinite(c.x) && c.animated === false));
    } finally {
      Object.assign(globalThis, origRaf);
    }
  }

  // 2g. Behavioral test: WhaleSettingsScreen lazily mounts skills/memory tabs on first visit
  // while keeping visited tabs mounted (display:none + paused sampling) to preserve drafts
  {
    const slots = [];
    let cursor = 0;
    let segmentedOnChange = null;
    let skillReads = 0;
    let memoryReads = 0;
    let companionMounts = 0;
    let keyboardDismissCount = 0;

    const jsx = (type, props) => ({ type, props });
    const evalTree = (node) => {
      if (node == null || typeof node !== "object") return node;
      if (Array.isArray(node)) return node.map(evalTree);
      if (node.type === "PrismSegmentedControl" && node.props?.role === "tab") {
        segmentedOnChange = node.props.onChange;
      }
      if (node.type === "WhaleVoiceSettings") {
        companionMounts++;
      }
      if (typeof node.type === "function") return evalTree(node.type(node.props));
      if (node.props && "children" in node.props) {
        return { ...node, props: { ...node.props, children: evalTree(node.props.children) } };
      }
      return node;
    };
    const { DEFAULT_WHALE_PERSONA } = load("src/utils/whalePersona.ts");
    const personaStore = Object.assign(
      (sel) =>
        sel({
          persona: DEFAULT_WHALE_PERSONA,
          hydrated: true,
          save: () => {},
          updateAgent: () => {},
        }),
      { getState: () => ({ persona: DEFAULT_WHALE_PERSONA }) },
    );
    const whaleSettingsLoad = require("./load-project-ts.cjs")({
      "expo-router": { router: { canGoBack: () => true, back: () => {}, replace: () => {} } },
      "@expo/vector-icons/Ionicons": "Ionicons",
      react: {
        useState(init) {
          const idx = cursor++;
          if (!(idx in slots)) slots[idx] = typeof init === "function" ? init() : init;
          return [
            slots[idx],
            (next) => {
              slots[idx] = typeof next === "function" ? next(slots[idx]) : next;
            },
          ];
        },
        useMemo: (fn) => fn(),
        useCallback: (fn) => fn,
      },
      "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
      "react-native": {
        Keyboard: {
          dismiss: () => {
            keyboardDismissCount++;
          },
        },
        KeyboardAvoidingView: "KeyboardAvoidingView",
        Platform: { OS: "android" },
        Pressable: "Pressable",
        ScrollView: "ScrollView",
        Text: "Text",
        View: "View",
        useWindowDimensions: () => ({ width: 390, height: 844 }),
      },
      "react-native-safe-area-context": {
        useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
      },
      "@/components/PageHeader": { PageHeader: "PageHeader" },
      "@/components/prism/PrismSegmentedControl": { PrismSegmentedControl: "PrismSegmentedControl" },
      "@/components/prism/GlassTargetContext": {
        GlassSamplingScope: ({ paused, hidden, children }) => ({
          type: "GlassSamplingScope",
          props: { paused, hidden, children },
        }),
      },
      "@/components/prism/PrismLiquidGlass": { usePrismNestedFill: () => "#222222" },
      "@/components/Backdrop": { Backdrop: ({ children }) => children },
      "@/components/Collapse": { Collapse: ({ children }) => children },
      "@/components/PersonaSlider": { PersonaSlider: "PersonaSlider" },
      "@/components/DesktopPetSettings": { DesktopPetSettings: "DesktopPetSettings" },
      "@/components/WhaleVoiceSettings": { WhaleVoiceSettings: "WhaleVoiceSettings" },
      "@/utils/haptics": { successHaptic: () => {} },
      "@/components/prism": {
        PrismButton: "PrismButton",
        PrismCard: "PrismCard",
        PrismSwitch: "PrismSwitch",
        PrismTextField: "PrismTextField",
        PrismDialog: "PrismDialog",
      },
      "@/services/whaleAgent": { buildWhaleAgentPromptPreview: () => "" },
      "@/services/whaleReflection": { consolidateWhaleMemory: async () => ({ added: 0, pruned: 0, resolved: 0 }) },
      "@/store/useSettings": {
        useSettings: (sel) => {
          const fake = {
            apiKey: "",
            get whaleShareGrades() {
              skillReads++;
              return false;
            },
            setWhaleShareGrades: () => {},
          };
          return sel(fake);
        },
      },
      "@/store/useWhalePersona": { useWhalePersona: personaStore },
      "@/store/useWhaleMemory": {
        useWhaleMemory: (sel) =>
          sel({
            hydrated: true,
            get facts() {
              memoryReads++;
              return [];
            },
            episodes: [],
            openLoops: [],
            reflections: [],
            emotion: { mood: "calm", energy: 0.6, warmth: 0.7, updatedAt: 0 },
            bond: 10,
            autoMemory: true,
            autoReflect: true,
            setAutoMemory: () => {},
            setAutoReflect: () => {},
            saveFact: () => {},
            removeFact: () => {},
            removeEpisode: () => {},
            removeOpenLoop: () => {},
            resolveOpenLoop: () => {},
            removeReflection: () => {},
            clearMemory: () => {},
          }),
      },
      "@/store/useWhalePet": { useWhalePet: (sel) => sel({ care: { bond: 10 } }) },
      "@/theme/PrismThemeProvider": {
        SurfaceScope: ({ children }) => children,
        usePrismTheme: () => ({
          isDark: true,
          colorScheme: {
            primary: "#4F8CFF",
            onPrimary: "#FFFFFF",
            tertiary: "#7AD7F0",
            error: "#FF6B6B",
            onSurface: "#FFFFFF",
            onSurfaceVariant: "#AAAAAA",
            outlineVariant: "#444444",
          },
        }),
        useScaledFont: (n) => n,
      },
    });
    const { WhaleSettingsScreen } = whaleSettingsLoad("src/screens/WhaleSettingsScreen.tsx");
    const renderWhaleSettings = () => {
      cursor = 0;
      return evalTree(jsx(WhaleSettingsScreen, {}));
    };

    // Frame 0 ("soul"): AgentSkillsEditor & MemoryEditor must NOT mount yet!
    renderWhaleSettings();
    assert.equal(skillReads, 0, "Frame 0 of WhaleSettingsScreen must not mount AgentSkillsEditor");
    assert.equal(memoryReads, 0, "Frame 0 of WhaleSettingsScreen must not mount MemoryEditor");
    assert.equal(companionMounts, 0);

    // Visit "skills" -> mounts AgentSkillsEditor while MemoryEditor stays unmounted
    segmentedOnChange("skills");
    renderWhaleSettings();
    assert.equal(skillReads, 1, "visiting skills tab mounts AgentSkillsEditor");
    assert.equal(memoryReads, 0, "MemoryEditor remains unmounted until visited");

    // Visit "memory" -> mounts MemoryEditor AND keeps AgentSkillsEditor mounted to preserve drafts
    segmentedOnChange("memory");
    renderWhaleSettings();
    assert.equal(skillReads, 2, "AgentSkillsEditor stays mounted behind display:none after visit");
    assert.equal(memoryReads, 1, "visiting memory tab mounts MemoryEditor");

    // Visit "companion", then return to "soul": CompanionSettingsPanel mounts only while active
    segmentedOnChange("companion");
    renderWhaleSettings();
    assert.equal(companionMounts, 1, "visiting companion mounts CompanionSettingsPanel");
    segmentedOnChange("soul");
    renderWhaleSettings();
    assert.equal(companionMounts, 1, "leaving companion unmounts CompanionSettingsPanel preview");
    assert.equal(skillReads, 4, "visited skills tab remains mounted across tab switches");
    assert.equal(memoryReads, 3, "visited memory tab remains mounted across tab switches");
    assert.equal(keyboardDismissCount, 4, "switching WhaleSettings tabs must dismiss focused soft keyboard");

    // Non-default initialTab ("skills") mounts only skills on Frame 0
    slots.length = 0;
    skillReads = 0;
    memoryReads = 0;
    cursor = 0;
    evalTree(jsx(WhaleSettingsScreen, { initialTab: "skills" }));
    assert.equal(skillReads, 1, "initialTab=skills mounts AgentSkillsEditor immediately");
    assert.equal(memoryReads, 0, "initialTab=skills keeps MemoryEditor unmounted");
  }

  // 3. Root Stack must keep underlying screens attached, use stable interpolators & avoid usePathname churn
  const rootLayout = read("src/app/_layout.tsx");
  assert.match(rootLayout, /detachInactiveScreens=\{false\}/);
  assert.match(rootLayout, /detachPreviousScreen:\s*false/);
  assert.match(rootLayout, /gestureEnabled:\s*!isFarm && Platform\.OS === "ios"/);
  assert.match(rootLayout, /if \(!isFarm && next && index === 0\) return \{\};/);
  assert.match(rootLayout, /const standardCardInterpolator = buildInterpolator\(false\)/);
  assert.match(rootLayout, /const farmCardInterpolator = buildInterpolator\(true\)/);
  assert.match(
    rootLayout,
    /cardStyleInterpolator:\s*isFarm \? farmCardInterpolator : standardCardInterpolator/,
  );
  assert.doesNotMatch(
    rootLayout,
    /usePathname/,
    "RootLayout / WhaleWaveCoordinator must not subscribe to usePathname on every route push/pop",
  );
  assert.match(rootLayout, /useNavigationContainerRef/);
  assert.match(rootLayout, /\}, \[fireWave, navigationRef\]\)/);
  assert.match(rootLayout, /<Stack\.Screen name="settings\/\[category\]"\s*\/>/);
  assert.match(rootLayout, /<Stack\.Screen name="edu-import"\s*\/>/);

  // 4. Main Tabs: staggered idle pre-mount, 1-tick delayed TabFreeze, offscreen alpha compositing, and pathname-free persistent dock/orb
  const tabsLayout = read("src/app/(tabs)/_layout.tsx");
  assert.match(tabsLayout, /prewarmedTabs/);
  assert.match(tabsLayout, /startTransition/);
  assert.match(tabsLayout, /function TabFreeze/);
  assert.match(tabsLayout, /needsOffscreenAlphaCompositing=\{transitioning && active\}/);
  assert.match(tabsLayout, /transitioning=\{from !== null\}/);
  assert.match(tabsLayout, /GlassSamplingScope paused=\{samplingPaused\} hidden=\{!active\}/);
  assert.match(tabsLayout, /focused=\{tabsFocused && isFocused && dockIndex === to\}/);
  assert.match(tabsLayout, /onHomeTab=\{selectedIndex === 0\}/);
  assert.doesNotMatch(
    tabsLayout,
    /showChrome && !editSheetOpen \?[\s\S]*?<PrismNavigationDock/,
    "PrismNavigationDock must stay mounted across secondary route transitions",
  );
  const floatingOrb = read("src/components/assistant/AssistantFloatingOrb.tsx");
  assert.match(floatingOrb, /GlassSamplingScope paused=\{!interactive\} hidden=\{orbHidden\}/);
  assert.doesNotMatch(floatingOrb, /if \(!showChrome/);
  assert.doesNotMatch(
    floatingOrb,
    /usePathname/,
    "AssistantFloatingOrb must not subscribe to usePathname inside persistent tabs chrome",
  );
  const whaleAvatar = read("src/components/WhaleAvatar.tsx");
  assert.doesNotMatch(
    whaleAvatar,
    /usePathname/,
    "DockWhaleAvatar must use local screen focus instead of global usePathname",
  );
  assert.match(whaleAvatar, /function useOptionalRouteFocused\(\)/);
  const whaleSettings = read("src/screens/WhaleSettingsScreen.tsx");
  assert.match(whaleSettings, /visitedTabs/);
  assert.match(whaleSettings, /mountSkills \?/);
  assert.match(whaleSettings, /mountMemory \?/);

  // 5. Settings secondary screen module pre-warming (including nested CourseWidgetSettings), error recovery & double-push lock
  const settingsScreen = read("src/screens/SettingsScreen.tsx");
  assert.match(settingsScreen, /createCategoryLoader/);
  assert.match(settingsScreen, /inflight = null/);
  assert.match(settingsScreen, /preloadDeps/);
  assert.match(settingsScreen, /onPressIn=\{\(\) => \{\s*void group\.preload\(\)\.catch\(\(\) => \{\}\);/);
  assert.match(settingsScreen, /navLockUntilRef/);
  assert.match(
    read("src/screens/settings/ReminderWidgetSettings.tsx"),
    /export function preloadDeps\(\)/,
  );

  // 6. Sheet/Dialog/Popover -> route/sheet immediate yield & Assistant spring cleanup
  assert.match(read("src/components/prism/PrismSheet.tsx"), /!isOverlayRouteHandoffActive\(\)/);
  assert.match(read("src/components/prism/PrismDialog.tsx"), /!isOverlayRouteHandoffActive\(\)/);
  assert.match(read("src/components/farm/FarmNPCSheet.tsx"), /!isOverlayRouteHandoffActive\(\)/);
  for (const rel of [
    "src/components/schedule/ScheduleEditSheet.tsx",
    "src/components/schedule/ScheduleSwitcherModal.tsx",
    "src/screens/MoreToolsScreen.tsx",
    "src/screens/CourseScheduleScreen.tsx",
    "src/screens/AssistantScreen.tsx",
    "src/components/assistant/AssistantOverlays.tsx",
    "src/components/whale/WhalePetStage.tsx",
    "src/app/edu-import.tsx",
  ]) {
    assert.match(read(rel), /handoffOverlayToRoute/, `${rel} must use handoffOverlayToRoute`);
  }
  for (const rel of [
    "src/components/schedule/ScheduleQuickCourseModal.tsx",
    "src/screens/GradesScreen.tsx",
    "src/screens/settings/AiPetSettings.tsx",
    "src/screens/FarmScreen.tsx",
    "src/components/farm/FarmLifeLayer.tsx",
  ]) {
    assert.match(
      read(rel),
      /beginOverlayRouteHandoff/,
      `${rel} must use beginOverlayRouteHandoff to prevent dual-Modal collisions`,
    );
  }
  assert.doesNotMatch(
    read("src/components/AssistantEmptyState.tsx"),
    /springify\(|FadeInDown/,
    "AssistantEmptyState must not stack bouncing FadeInDown springs on page transition",
  );
  const whaleEmptySlice = read("src/components/assistant/AssistantChatWidgets.tsx").slice(
    read("src/components/assistant/AssistantChatWidgets.tsx").indexOf("export function WhaleEmptyCard"),
  );
  assert.doesNotMatch(
    whaleEmptySlice,
    /springify\(|FadeInDown/,
    "WhaleEmptyCard must not stack bouncing FadeInDown springs on page transition",
  );

  // 7. Native LiquidGlassModule.kt + JS hot-update fallback & ref-callback startTransition contracts
  const kt = read(
    "modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/LiquidGlassModule.kt",
  );
  for (const pickerSheet of [
    "src/components/prism/PrismDatePickerSheet.tsx",
    "src/components/prism/PrismTimePickerSheet.tsx",
    "src/components/ColorPickerSheet.tsx",
  ]) {
    assert.match(
      read(pickerSheet),
      /useSheetPresence/,
      `${pickerSheet} must short-circuit closed Frame-0 renders via useSheetPresence`,
    );
  }
  assert.match(kt, /internal var drawGeneration: Int = 0/);
  assert.match(kt, /val shouldInvalidate = needsWakeRefresh \|\| targetRedrew \|\| effectNeedsUpdate/);
  assert.match(kt, /Function\("supportsSamplingPause"\)/);
  assert.match(kt, /Prop\("paused"\)/);
  assert.match(kt, /fun setSamplingPaused\(paused: Boolean\)/);
  assert.match(kt, /requestTargetInvalidate/);
  assert.match(kt, /Choreographer\.getInstance\(\)\.postFrameCallback/);
  assert.match(kt, /if \(resolved === existing\)/);
  assert.match(
    kt,
    /if \(samplingPaused && \(configuredTarget != null \|\| configuredSharpTarget != null\)\)/,
  );
  assert.doesNotMatch(
    kt,
    /OnViewDidUpdateProps\s*\{[^}]*markRenderEffectDirty/,
    "OnViewDidUpdateProps must not unconditionally mark renderEffectDirty when only paused updates",
  );
  assert.doesNotMatch(
    kt,
    /postDelayed\(postBindRefreshRunnable,\s*120L\)/,
    "LiquidGlassModule.kt must remove redundant +120ms mid-transition forced target refresh",
  );
  assert.match(read("src/components/LiquidGlassNative.ts"), /supportsNativeLiquidGlassPause/);
  assert.match(
    read("src/components/prism/PrismLiquidGlass.tsx"),
    /supportsNativeLiquidGlassPause \? \{ paused: samplingPaused \} : null/,
  );
  assert.match(
    read("src/components/prism/PrismLiquidGlass.tsx"),
    /!supportsNativeLiquidGlassPause && samplingHidden/,
  );
  assert.match(
    read("src/components/GlassContainer.tsx"),
    /supportsNativeLiquidGlassPause \? \{ paused: samplingPaused \} : null/,
  );
  assert.match(
    read("src/components/GlassContainer.tsx"),
    /!supportsNativeLiquidGlassPause && samplingHidden/,
  );
  assert.match(read("src/components/Backdrop.tsx"), /startTransition\(\(\) => \{\s*setGlassTargetId/);
  assert.match(read("src/components/prism/PrismGlassHost.tsx"), /startTransition\(\(\) => \{\s*setTargetId/);

  console.log(
    "PASS: stack screen retention, idle tab pre-mount & mid-flight retarget, settings nested preload, synchronous sheet/dialog handoffs, assistant spring cleanup, and LiquidGlass dirty/pause/hot-update invariants verified",
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
