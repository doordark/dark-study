import React, {
  type ComponentRef,
  type PropsWithChildren,
  type RefObject,
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";
import type { View as RNView } from "react-native";

export type GlassTargetRef = RefObject<ComponentRef<typeof RNView> | null>;

const PAUSE_SETTLE_DELAY_MS = 220;

const GlassTargetRefContext = createContext<GlassTargetRef | null>(null);
const GlassTargetIdContext = createContext<number | undefined>(undefined);
const GlassSamplingPausedContext = createContext<boolean>(false);
const GlassSamplingHiddenContext = createContext<boolean>(false);

/**
 * Freezes underlying native blur auto-sampling on unfocused pages/tabs while keeping
 * already-captured glass surfaces visually intact; non-hidden route blur defers flipping
 * `paused` until after the 190ms page transition settles so Frame 0 of push/pop never
 * cascades glass re-renders across underlying or closing screens.
 */
export function GlassSamplingScope({
  paused,
  hidden = false,
  children,
}: PropsWithChildren<{ paused: boolean; hidden?: boolean }>) {
  const parentPaused = useContext(GlassSamplingPausedContext);
  const parentHidden = useContext(GlassSamplingHiddenContext);
  const effectiveHidden = parentHidden || hidden;
  const [deferredLocalPaused, setDeferredLocalPaused] = useState(() => paused);
  if (!paused && deferredLocalPaused) {
    setDeferredLocalPaused(false);
  } else if (paused && effectiveHidden && !deferredLocalPaused) {
    setDeferredLocalPaused(true);
  }
  const shouldSettlePause = paused && !effectiveHidden && !deferredLocalPaused;
  useEffect(() => {
    if (!shouldSettlePause) return;
    const timer = setTimeout(() => {
      if (typeof React.startTransition === "function") {
        React.startTransition(() => {
          setDeferredLocalPaused(true);
        });
      } else {
        setDeferredLocalPaused(true);
      }
    }, PAUSE_SETTLE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [shouldSettlePause]);

  const effectivePaused =
    parentPaused || (paused ? effectiveHidden || deferredLocalPaused : false);
  return (
    <GlassSamplingPausedContext.Provider value={effectivePaused}>
      <GlassSamplingHiddenContext.Provider value={effectiveHidden}>
        {children}
      </GlassSamplingHiddenContext.Provider>
    </GlassSamplingPausedContext.Provider>
  );
}

export function useGlassSamplingPaused(): boolean {
  return useContext(GlassSamplingPausedContext);
}

export function useGlassSamplingHidden(): boolean {
  return useContext(GlassSamplingHiddenContext);
}

/**
 * Provides the native BlurTarget / LiquidGlassTargetView reference to
 * floating glass siblings positioned outside the target subtree.
 */
export function GlassTargetProvider({
  target,
  targetId,
  children,
}: PropsWithChildren<{ target?: GlassTargetRef; targetId?: number }>) {
  const resolvedTarget = target ?? null;
  return (
    <GlassTargetRefContext.Provider value={resolvedTarget}>
      <GlassTargetIdContext.Provider value={targetId}>
        {children}
      </GlassTargetIdContext.Provider>
    </GlassTargetRefContext.Provider>
  );
}

export function useGlassTarget(): GlassTargetRef | undefined {
  return useContext(GlassTargetRefContext) ?? undefined;
}

export function useGlassTargetId(): number | undefined {
  return useContext(GlassTargetIdContext);
}
