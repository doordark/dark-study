export const CHARACTER_IDLE_HOLDS = [420, 140, 85, 85, 85, 160, 220, 160];
export const CHARACTER_TALK_HOLDS = [125, 100, 115, 140, 110, 120, 135, 115];
export const EMOTION_HAPPY_HOLDS = [125, 105, 115, 125];
export const EMOTION_SAD_HOLDS = [240, 190, 220, 200];
export const EMOTION_ANGRY_HOLDS = [110, 95, 105, 125];
export const EMOTION_SHY_HOLDS = [220, 180, 220, 180];
export const EMOTION_SLEEPY_HOLDS = [240, 200, 240, 200];

export const HOUSE_SIT_HOLDS = [240, 190, 210, 185, 230, 195, 205, 220];
export const HOUSE_EAT_HOLDS = [150, 115, 110, 130, 155, 120, 115, 135];
export const HOUSE_SPECIALTY_HOLDS = [130, 105, 115, 140, 125, 105, 120, 145];
export const HOUSE_TIDY_HOLDS = [120, 100, 105, 125, 115, 100, 110, 135];
export const HOUSE_SLEEP_HOLDS = [240, 220, 200, 210, 240, 220, 200, 210];
export const HOUSE_CHICKEN_NAP_HOLDS = [240, 210, 190, 200, 230, 210, 190, 220];
export const HOUSE_FISHBOWL_HOLDS = [160, 140, 150, 140];

export function farmWalkFrameDuration(walkSpeed: number): number {
  return Math.max(42, Math.min(105, 1680 / walkSpeed));
}
