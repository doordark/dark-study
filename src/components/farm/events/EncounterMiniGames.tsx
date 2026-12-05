import type { FarmRandomEventDef, RandomEventMechanicKind, RandomEventStars } from '@/utils/farmRandomEvents';
import { CameraSnapGame } from './miniGames/CameraSnapGame';
import { CatchTapGame } from './miniGames/CatchTapGame';
import { CozyStirGame } from './miniGames/CozyStirGame';
import { CraftPuzzleGame } from './miniGames/CraftPuzzleGame';
import { ForageSearchGame } from './miniGames/ForageSearchGame';
import { HeartChoiceGame } from './miniGames/HeartChoiceGame';
import { RhythmBeatGame } from './miniGames/RhythmBeatGame';
import type { MiniGameResult } from './miniGames/shared';

export type EncounterMiniGameResult = MiniGameResult;

export interface EncounterMiniGameProps {
  event: FarmRandomEventDef;
  onComplete: (result: {
    stars: RandomEventStars;
    score: number;
    skipped?: boolean;
    summary: string;
  }) => void;
}

export function EncounterMiniGames({ event, onComplete }: EncounterMiniGameProps) {
  const kind: RandomEventMechanicKind = event.mechanic?.kind ?? 'catch_tap';

  switch (kind) {
    case 'catch_tap':
      return <CatchTapGame key={event.id} event={event} onComplete={onComplete} />;
    case 'rhythm_beat':
      return <RhythmBeatGame key={event.id} event={event} onComplete={onComplete} />;
    case 'forage_search':
      return <ForageSearchGame key={event.id} event={event} onComplete={onComplete} />;
    case 'craft_puzzle':
      return <CraftPuzzleGame key={event.id} event={event} onComplete={onComplete} />;
    case 'cozy_stir':
      return <CozyStirGame key={event.id} event={event} onComplete={onComplete} />;
    case 'camera_snap':
      return <CameraSnapGame key={event.id} event={event} onComplete={onComplete} />;
    case 'heart_choice':
      return <HeartChoiceGame key={event.id} event={event} onComplete={onComplete} />;
    default:
      return <CatchTapGame key={event.id} event={event} onComplete={onComplete} />;
  }
}
