import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState, DeviceEventEmitter } from "react-native";

let systemTimeEpoch = 0;
let systemTimeSubscribed = false;
const activeClockWakers = new Set<() => void>();
const dateMeta = new WeakMap<Date, { epoch: number; tz: number }>();

function ensureSystemTimeSubscription() {
  if (systemTimeSubscribed) return;
  if (typeof DeviceEventEmitter?.addListener !== "function") return;
  systemTimeSubscribed = true;
  DeviceEventEmitter.addListener("CourseSystemTimeChanged", () => {
    systemTimeEpoch += 1;
    for (const wake of activeClockWakers) {
      wake();
    }
  });
}

function createStampedDate(ms = Date.now()): Date {
  const next = new Date(ms);
  dateMeta.set(next, { epoch: systemTimeEpoch, tz: next.getTimezoneOffset() });
  return next;
}

/** Refresh immediately on return when crossing a time bucket and stay aligned to wall-clock boundaries; hidden screens do no polling. */
export function useForegroundClock(intervalMs = 30_000, enabled = true) {
  ensureSystemTimeSubscription();
  const [now, setNow] = useState(() => createStampedDate());
  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    ensureSystemTimeSubscription();
    const safeInterval =
      Number.isFinite(intervalMs) && intervalMs > 0 ? intervalMs : 30_000;
    const step = Math.max(1000, Math.min(safeInterval, 60_000));
    const bucketMs = Math.max(1, safeInterval);
    let active = true;
    let pendingForce = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let boundaryTimer: ReturnType<typeof setTimeout> | undefined;
    const syncNow = (force = false) => {
      const nextDate = new Date(Date.now());
      const nextMs = nextDate.getTime();
      const nextTz = nextDate.getTimezoneOffset();
      setNow((prev) => {
        const meta = prev ? dateMeta.get(prev) : undefined;
        if (
          !force &&
          meta?.epoch === systemTimeEpoch &&
          meta.tz === nextTz &&
          typeof prev?.getTime === "function" &&
          Math.floor(prev.getTime() / bucketMs) === Math.floor(nextMs / bucketMs)
        ) {
          return prev;
        }
        dateMeta.set(nextDate, { epoch: systemTimeEpoch, tz: nextTz });
        return nextDate;
      });
    };
    const stop = () => {
      active = false;
      clearInterval(timer);
      timer = undefined;
      if (boundaryTimer !== undefined) {
        clearTimeout(boundaryTimer);
        boundaryTimer = undefined;
      }
    };
    const armBoundary = () => {
      if (boundaryTimer !== undefined) {
        clearTimeout(boundaryTimer);
        boundaryTimer = undefined;
      }
      const delay = Math.max(40, step - (Date.now() % step) + 40);
      boundaryTimer = setTimeout(() => {
        if (!active) return;
        syncNow(false);
        armBoundary();
      }, delay);
    };
    const resume = (force = false) => {
      stop();
      if (AppState.currentState && AppState.currentState !== "active") {
        if (force) pendingForce = true;
        return;
      }
      active = true;
      const shouldForce = force || pendingForce;
      pendingForce = false;
      syncNow(shouldForce);
      timer = setInterval(() => syncNow(false), safeInterval);
      armBoundary();
    };
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") resume(false); else stop();
    });
    const onSystemTimeChanged = () => {
      if (!AppState.currentState || AppState.currentState === "active") {
        resume(true);
      } else {
        pendingForce = true;
      }
    };
    activeClockWakers.add(onSystemTimeChanged);
    resume(false);
    return () => {
      stop();
      sub.remove();
      activeClockWakers.delete(onSystemTimeChanged);
    };
  }, [intervalMs, enabled]));
  return now;
}
