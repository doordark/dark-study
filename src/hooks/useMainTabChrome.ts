import { useIsFocused, usePathname } from "expo-router";
import { useLayoutEffect } from "react";
import { create } from "zustand";

const MAIN_TAB_PATHS = new Set(["/", "/grades", "/more", "/settings"]);
const useInlineScreenCount = create<number>(() => 0);

export function useInlineTabChromeVisible() {
  return useInlineScreenCount((count) => count === 0);
}

export function useMainTabChromeVisible() {
  const pathname = usePathname();
  const hasInlineScreen = useInlineScreenCount((count) => count > 0);
  return MAIN_TAB_PATHS.has(pathname) && !hasInlineScreen;
}

/** Fullscreen content rendered inside a tab keeps that tab's pathname. */
export function useHideMainTabChrome(active: boolean) {
  const focused = useIsFocused();
  useLayoutEffect(() => {
    if (!active || !focused) return;
    useInlineScreenCount.setState((count) => count + 1);
    return () => useInlineScreenCount.setState((count) => count - 1);
  }, [active, focused]);
}
