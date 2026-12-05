import type { TabAnimationMode } from "@/theme/prismTokens";

export const PAGE_TRANSITION_CURVE = [0.2, 0.65, 0.35, 1] as const;

export function pageTransitionDuration(mode: TabAnimationMode) {
  return mode === "slide" ? 190 : 165;
}

export function pageSlideDistance(width: number) {
  "worklet";
  return Math.min(width * 0.08, 36);
}

export function getPageTransitionStyle(
  progress: number,
  mode: TabAnimationMode,
  direction: number,
  width: number,
) {
  "worklet";
  return {
    opacity: progress,
    transform: [{ translateX: mode === "slide" && progress < 1 ? direction * pageSlideDistance(width) * (1 - progress) : 0 }],
  };
}

let overlayHandoffPending = false;
let overlayHandoffResetTimer: ReturnType<typeof setTimeout> | null = null;

function clearOverlayHandoffTimer() {
  if (overlayHandoffResetTimer !== null) {
    clearTimeout(overlayHandoffResetTimer);
    overlayHandoffResetTimer = null;
  }
}

/**
 * Signals closing sheets/dialogs/popovers in the current interaction turn to release
 * their scrim/Modal immediately so the incoming 190ms/165ms route transition plays unobstructed.
 */
export function beginOverlayRouteHandoff() {
  overlayHandoffPending = true;
  clearOverlayHandoffTimer();
  overlayHandoffResetTimer = setTimeout(() => {
    overlayHandoffResetTimer = null;
    overlayHandoffPending = false;
  }, 0);
}

export function isOverlayRouteHandoffActive() {
  return overlayHandoffPending;
}

export function handoffOverlayToRoute(closeOverlay: () => void, navigate: () => void) {
  beginOverlayRouteHandoff();
  try {
    closeOverlay();
    navigate();
  } catch (error) {
    overlayHandoffPending = false;
    clearOverlayHandoffTimer();
    throw error;
  }
}
