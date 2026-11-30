import React, {
  type ComponentRef,
  type PropsWithChildren,
  type RefObject,
  createContext,
  useContext,
  useMemo,
} from "react";
import type { View as RNView } from "react-native";

export type GlassTargetRef = RefObject<ComponentRef<typeof RNView> | null>;

interface GlassTargetValue {
  target: GlassTargetRef | null;
  targetId?: number;
}

const GlassTargetContext = createContext<GlassTargetValue>({ target: null });

/**
 * Provides the native BlurTarget / LiquidGlassTargetView reference to
 * floating glass siblings positioned outside the target subtree.
 */
export function GlassTargetProvider({
  target,
  targetId,
  children,
}: PropsWithChildren<{ target?: GlassTargetRef; targetId?: number }>) {
  const value = useMemo<GlassTargetValue>(
    () => ({ target: target ?? null, targetId }),
    [target, targetId],
  );
  return (
    <GlassTargetContext.Provider value={value}>
      {children}
    </GlassTargetContext.Provider>
  );
}

export function useGlassTarget(): GlassTargetRef | undefined {
  return useContext(GlassTargetContext).target ?? undefined;
}

export function useGlassTargetId(): number | undefined {
  return useContext(GlassTargetContext).targetId;
}
