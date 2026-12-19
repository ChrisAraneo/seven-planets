import type { Hud, HudWindowSettings } from '@chris.araneo/cassette-canvas';
import type {
  Difficulty,
  GameState,
  InfluenceType,
  ResourceType,
} from '@seven-planets/game';

import type { ModalName } from '@/stores';

export interface IntentSnapshot {
  readonly attackSourceId: number;
  readonly attackTargetId: number;
  readonly attackTroops: number;
  readonly moveFromId: number;
  readonly moveToId: number;
  readonly moveTroops: number;
  readonly tradePartnerId: number;
  readonly tradeGive: Readonly<Record<ResourceType, number>>;
  readonly tradeGet: Readonly<Record<ResourceType, number>>;
  readonly influenceView: 'main' | 'coup' | 'steal';
  readonly influenceCard: InfluenceType | null;
  readonly note: string;
}

export interface HudContext {
  readonly state: GameState;
  readonly modal: ModalName;
  readonly isConfirmingNewGame: boolean;
  readonly difficulty: Difficulty | null;
  readonly unlocked: ReadonlySet<Difficulty>;
  readonly isFastMode: boolean;
  readonly intent: IntentSnapshot;
}

/** Every window module exports exactly this pair. */
export type WindowBuilder = (context: HudContext) => HudWindowSettings;
export type WindowSync = (hud: Hud, context: HudContext) => Hud;
