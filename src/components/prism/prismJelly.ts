export const PRISM_JELLY_METRICS = {
  jellySpeed: 3,
  jellyStretch: 0.2,
  jellyBrake: 25,
  jellySquash: 0.15,
  jellyAspect: 1.4,
} as const;

export const PRISM_JELLY_SPRING = { damping: 8, stiffness: 100, mass: 1 } as const;

export function prismMotionTime() {
  "worklet";
  return Date.now();
}

export function prismSaturate(value: number) {
  "worklet";
  return 1 - 2 / (Math.exp(2 * value) + 1);
}

/** Stretch with speed and squash on braking, using velocity in items per second. */
export function prismJellyStretch(velocity: number, previous: number, elapsed: number) {
  "worklet";
  const { jellySpeed, jellyStretch, jellyBrake, jellySquash } = PRISM_JELLY_METRICS;
  const acceleration = (velocity - previous) / Math.max(0.008, elapsed);
  const braking = Math.max(0, -acceleration * Math.sign(velocity || previous));
  return jellyStretch * prismSaturate(Math.abs(velocity) / jellySpeed)
    - jellySquash * prismSaturate(braking / jellyBrake);
}
