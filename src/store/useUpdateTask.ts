import { AppState } from "react-native";
import { create } from "zustand";

import { applyMirrorUrl, UPDATE_MIRRORS } from "@/config/update";
import { nativeUpdater, type NativeUpdateSnapshot } from "@/services/nativeUpdater";
import type { ReleaseInfo } from "@/services/updater";
import {
  createApkDownload,
  detectFastestUpdateRoute,
  fetchLatestRelease,
  installApk,
  isNewer,
  verifyApk,
} from "@/services/updater";

export type UpdatePhase =
  | "idle"
  | "checking"
  | "upToDate"
  | "available"
  | "downloading"
  | "verifying"
  | "downloaded"
  | "installing"
  | "error";

interface UpdateState {
  phase: UpdatePhase;
  /** 最近一次成功检查得到的版本信息 */
  info: ReleaseInfo | null;
  /** 下载进度 0..1 */
  progress: number;
  /** 错误或提示文案 */
  message: string;
  /** 已下载 APK 的本地路径 */
  fileUri: string | null;
  /** 上次检查时间戳 */
  lastCheckedAt: number | null;
  /** 下载镜像前缀（空字符串表示 GitHub 直连） */
  mirrorPrefix: string;

  setMirrorPrefix: (prefix: string) => void;
  check: () => Promise<void>;
  download: () => Promise<void>;
  cancelDownload: () => void;
  discard: () => Promise<void>;
  install: () => Promise<void>;
}

const errMsg = (e: unknown) =>
  e instanceof Error ? e.message : typeof e === "string" ? e : "未知错误";

/** 模块级下载句柄与取消标记（不放进 zustand，避免闭包陈旧） */
let activeCancel: (() => void) | null = null;
let downloadGeneration = 0;
let nativeJobId: string | null = null;
let nativeStart: Promise<NativeUpdateSnapshot> | null = null;
let nativeCancel: Promise<void> | null = null;

function parseSnapshotRelease(raw: string): ReleaseInfo | null {
  try {
    const parsed = JSON.parse(raw) as Partial<ReleaseInfo> | null;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.version !== "string" ||
      typeof parsed.apkUrl !== "string"
    ) {
      return null;
    }
    return parsed as ReleaseInfo;
  } catch {
    return null;
  }
}

function sameRelease(a: ReleaseInfo, b: ReleaseInfo): boolean {
  return (
    (a.tagName ?? a.version) === (b.tagName ?? b.version) &&
    a.apkUrl === b.apkUrl &&
    (a.sha256 ?? "") === (b.sha256 ?? "") &&
    a.apkSize === b.apkSize
  );
}

function applyNativeSnapshot(snapshot: NativeUpdateSnapshot): boolean {
  const state = useUpdateTask.getState();
  const info =
    nativeJobId === snapshot.id && state.info
      ? state.info
      : parseSnapshotRelease(snapshot.release);
  if (!info || !isNewer(info)) return false;
  nativeJobId = snapshot.id;
  const progress = snapshot.phase === "downloaded" ? 1
    : snapshot.phase === "verifying" ? 0.99
    : snapshot.size > 0 ? Math.min(99, Math.floor(100 * snapshot.bytes / snapshot.size)) / 100
    : 0;
  if (state.phase !== snapshot.phase || state.progress !== progress ||
    state.info !== info || state.message !== snapshot.message
  ) {
    useUpdateTask.setState({ phase: snapshot.phase, progress, info, message: snapshot.message, fileUri: null });
  }
  return true;
}

const isTransferring = (phase: UpdatePhase) => phase === "downloading" || phase === "verifying";

/** The service owns the transfer. Only poll while this card is visible and the app is active. */
export function watchNativeUpdate(): (() => void) | undefined {
  const updater = nativeUpdater;
  if (!updater) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active = AppState.currentState !== "background";
  let stopped = false;
  let reading = false;
  let resumeOnNextRead = true;

  function schedule(delay = 700) {
    if (!active || stopped || reading || timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      void read();
    }, delay);
  }

  async function read() {
    if (!updater || !active || stopped) return;
    const generation = downloadGeneration;
    const resume = resumeOnNextRead;
    resumeOnNextRead = false;
    reading = true;
    try {
      if (nativeStart || nativeCancel) return;
      const snapshot = await updater.getState();
      if (!active || stopped || generation !== downloadGeneration) return;
      const phase = useUpdateTask.getState().phase;
      if (snapshot && phase !== "checking" && phase !== "installing" &&
        (!useUpdateTask.getState().info || nativeJobId === snapshot.id || isTransferring(snapshot.phase))
      ) {
        const restored = applyNativeSnapshot(snapshot);
        if (restored && resume && isTransferring(snapshot.phase)) await updater.resume();
        if (!restored) await updater.cancel(snapshot.id);
      }
    } catch {
      // A later poll or reopening the update card will reconcile persisted state.
    } finally {
      reading = false;
      if (resumeOnNextRead || isTransferring(useUpdateTask.getState().phase)) schedule();
    }
  }

  const appState = AppState.addEventListener("change", (state) => {
    active = state === "active";
    if (active) {
      resumeOnNextRead = true;
      schedule(0);
    } else {
      clearTimeout(timer);
      timer = undefined;
    }
  });
  const stateChange = useUpdateTask.subscribe((state, previous) => {
    if (state.phase !== previous.phase && isTransferring(state.phase)) schedule();
  });
  schedule(0);
  return () => {
    stopped = true;
    appState.remove();
    stateChange();
    clearTimeout(timer);
  };
}


export const useUpdateTask = create<UpdateState>()((set, get) => ({
  phase: "idle",
  info: null,
  progress: 0,
  message: "",
  fileUri: null,
  lastCheckedAt: null,
  mirrorPrefix: "",

  setMirrorPrefix: (prefix: string) => {
    set({ mirrorPrefix: prefix.trim() });
  },

  check: async () => {
    const { phase, mirrorPrefix } = get();
    if (phase === "checking" || phase === "downloading" || phase === "verifying" || phase === "installing") return;
    set({ phase: "checking", message: "" });
    try {
      if (nativeUpdater) {
        const saved = await nativeUpdater.getState();
        if (saved && isTransferring(saved.phase)) {
          if (applyNativeSnapshot(saved)) {
            await nativeUpdater.resume();
            return;
          }
          await nativeUpdater.cancel(saved.id);
        }
        const info = await fetchLatestRelease({
          mirrorPrefix,
          orderedPrefixes: UPDATE_MIRRORS.map((mirror) => mirror.prefix),
        });
        if (saved && !isTransferring(saved.phase)) {
          const savedInfo = parseSnapshotRelease(saved.release);
          if (savedInfo && isNewer(info) && sameRelease(savedInfo, info)) {
            if (applyNativeSnapshot(saved)) {
              set({ info, lastCheckedAt: Date.now() });
              return;
            }
          }
          await nativeUpdater.cancel(saved.id);
        }
        nativeJobId = null;
        set({
          phase: isNewer(info) ? "available" : "upToDate",
          info,
          progress: 0,
          message: "",
          fileUri: null,
          lastCheckedAt: Date.now(),
        });
        return;
      }
      const defaultFallbacks = (Array.isArray(UPDATE_MIRRORS) ? UPDATE_MIRRORS : [])
        .map((item) => item.prefix)
        .filter((prefix) => prefix !== mirrorPrefix);
      const route =
        typeof detectFastestUpdateRoute === "function"
          ? await detectFastestUpdateRoute()
          : {
              fastestPrefix: mirrorPrefix,
              orderedPrefixes: [mirrorPrefix, ...defaultFallbacks],
              fallbackMirrors: defaultFallbacks,
            };
      const primaryPrefix = route.fastestPrefix;
      set({ mirrorPrefix: primaryPrefix });
      const info = await fetchLatestRelease({
        mirrorPrefix: primaryPrefix,
        orderedPrefixes: route.orderedPrefixes,
      });
      if (isNewer(info)) {
        set({
          phase: "available",
          info,
          progress: 0,
          message: "",
          fileUri: null,
          lastCheckedAt: Date.now(),
        });
      } else {
        set({
          phase: "upToDate",
          info,
          progress: 0,
          message: "",
          fileUri: null,
          lastCheckedAt: Date.now(),
        });
      }
    } catch (e) {
      set({ phase: "error", message: errMsg(e), lastCheckedAt: Date.now() });
    }
  },

  download: async () => {
    const { phase, info, mirrorPrefix } = get();
    if (phase !== "available" || !info) return;
    const generation = ++downloadGeneration;
    const current = () => generation === downloadGeneration;
    if (nativeUpdater) {
      const updater = nativeUpdater;
      set({ phase: "downloading", message: "" });
      const urls = Array.from(new Set([
        info.apkUrl,
        ...UPDATE_MIRRORS.filter((mirror) => mirror.prefix).map((mirror) => applyMirrorUrl(info.apkUrl, mirror.prefix)),
      ]));
      const start = updater.start(JSON.stringify(info), urls, info.apkSize, info.sha256 ?? "");
      nativeStart = start;
      try {
        const snapshot = await start;
        if (current()) applyNativeSnapshot(snapshot);
      } catch (error) {
        if (current()) set({ phase: "available", message: errMsg(error) });
      } finally {
        if (nativeStart === start) nativeStart = null;
      }
      return;
    }
    set({ phase: "downloading", progress: 0, message: "" });

    const defaultFallbacks = (Array.isArray(UPDATE_MIRRORS) ? UPDATE_MIRRORS : [])
      .map((item) => item.prefix)
      .filter((prefix) => prefix !== mirrorPrefix);

    let primaryMirror = mirrorPrefix;
    let fallbackMirrors = defaultFallbacks;
    if (typeof detectFastestUpdateRoute === "function") {
      try {
        const route = await detectFastestUpdateRoute(info.apkUrl);
        if (!current()) return;
        primaryMirror = route.fastestPrefix;
        fallbackMirrors = route.fallbackMirrors;
        set({ mirrorPrefix: primaryMirror });
      } catch {
        if (!current()) return;
      }
    }

    /** 进度按整数百分比去重上报，避免高频 setState 抖动渲染 */
    let lastPercent = -1;
    const { promise, cancel } = createApkDownload(
      info.apkUrl,
      (p) => {
        const percent = Math.min(99, Math.floor(p * 100));
        if (current() && (percent !== lastPercent || (percent === 0 && get().phase === "verifying"))) {
          lastPercent = percent;
          set({ phase: "downloading", progress: percent / 100 });
        }
      },
      {
        expectedSha256: info.sha256,
        mirrorPrefix: primaryMirror,
        fallbackMirrors,
        onVerifying: () => {
          if (current()) set({ phase: "verifying" });
        },
      },
    );
    activeCancel = cancel;
    try {
      const uri = await promise;
      if (!current()) return;
      activeCancel = null;
      set({ phase: "downloaded", fileUri: uri, progress: 1 });
    } catch (e) {
      if (!current()) return;
      activeCancel = null;
      set({ phase: "error", message: `下载失败：${errMsg(e)}` });
    }
  },

  cancelDownload: () => {
    const { phase } = get();
    if (phase !== "downloading" && phase !== "verifying") return;
    if (nativeUpdater) {
      if (nativeCancel) return;
      const updater = nativeUpdater;
      const generation = ++downloadGeneration;
      const start = nativeStart;
      const cancel = (async () => {
        const snapshot = await start?.catch(() => null);
        const id = snapshot?.id ?? nativeJobId;
        if (id) await updater.cancel(id);
      })();
      nativeCancel = cancel;
      void cancel.then(() => {
        if (generation !== downloadGeneration) return;
        nativeJobId = null;
        set({ phase: "available", progress: 0, message: "" });
      }).catch((error) => {
        if (generation === downloadGeneration) set({ message: errMsg(error) });
      }).finally(() => {
        if (nativeCancel === cancel) nativeCancel = null;
      });
      return;
    }
    downloadGeneration += 1;
    activeCancel?.();
    activeCancel = null;
    set({ phase: "available", progress: 0 });
  },

  discard: async () => {
    const { phase } = get();
    if (
      phase === "checking" ||
      phase === "downloading" ||
      phase === "verifying" ||
      phase === "installing"
    ) {
      return;
    }
    downloadGeneration += 1;
    if (nativeUpdater) {
      const id = nativeJobId ?? (await nativeUpdater.getState().catch(() => null))?.id ?? null;
      if (id) {
        await nativeUpdater.cancel(id).catch(() => {});
      }
      nativeJobId = null;
    }
    set({
      phase: "idle",
      info: null,
      progress: 0,
      message: "",
      fileUri: null,
    });
  },

  install: async () => {
    const { phase, fileUri, info } = get();
    if (phase !== "downloaded") return;
    if (nativeUpdater && nativeJobId) {
      const id = nativeJobId;
      set({ phase: "installing" });
      try {
        const uri = await nativeUpdater.prepareInstall(id);
        if (uri) {
          await installApk(uri);
          set({ phase: "downloaded" });
        } else {
          const latest = await nativeUpdater.getState().catch(() => null);
          const nativeMessage = latest?.message?.trim() ?? "";
          if (
            latest &&
            latest.id === id &&
            latest.phase !== "downloaded" &&
            applyNativeSnapshot(latest)
          ) {
            if (!nativeMessage) {
              set({ message: "安装包已失效，请重新下载" });
            }
          } else {
            if (latest?.id === id) {
              await nativeUpdater.cancel(id).catch(() => {});
            }
            nativeJobId = null;
            set({
              phase: "available",
              progress: 0,
              message: nativeMessage || "安装包已失效，请重新下载",
            });
          }
        }
      } catch (error) {
        set({ phase: "error", message: "无法启动安装：" + errMsg(error) });
      }
      return;
    }
    if (!fileUri) return;
    set({ phase: "installing" });
    try {
      // 缓存可能被系统清理或文件被篡改：先确认安装包有效
      if (!(await verifyApk(fileUri, info?.sha256))) {
        set({
          phase: "available",
          fileUri: null,
          message: "安装包已失效，请重新下载",
        });
        return;
      }
      await installApk(fileUri);
      set({ phase: "downloaded" });
    } catch (e) {
      set({ phase: "error", message: `无法启动安装：${errMsg(e)}` });
    }
  },
}));
