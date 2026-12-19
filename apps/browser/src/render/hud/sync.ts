import {
  addHudWindow,
  findHudWindow,
  type Hud,
  removeHudWindow,
} from '@chris.araneo/cassette-canvas';
import { map, reduce } from 'lodash-es';
import { match } from 'ts-pattern';

import { nullish } from '@/utils/p';

import type { HudContext, WindowBuilder, WindowSync } from '../types';
import {
  ACTIONS_WINDOW,
  buildActionsWindow,
  syncActionsWindow,
} from './actions';
import {
  buildCommandersWindow,
  COMMANDERS_WINDOW,
  syncCommandersWindow,
} from './commanders';
import { buildCommsWindow, COMMS_WINDOW, syncCommsWindow } from './comms';
import { buildHandWindow, HAND_WINDOW, syncHandWindow } from './hand';
import { buildHeaderWindow, HEADER_WINDOW, syncHeaderWindow } from './header';
import {
  ATTACK_WINDOW,
  buildAttackWindow,
  syncAttackWindow,
} from './modals/attack';
import {
  buildConfirmWindow,
  CONFIRM_WINDOW,
  syncConfirmWindow,
} from './modals/confirm';
import {
  buildDifficultyWindow,
  DIFFICULTY_WINDOW,
  syncDifficultyWindow,
} from './modals/difficulty';
import {
  buildGameOverWindow,
  GAME_OVER_WINDOW,
  syncGameOverWindow,
} from './modals/game-over';
import { buildHelpWindow, HELP_WINDOW, syncHelpWindow } from './modals/help';
import {
  buildInfluenceWindow,
  INFLUENCE_WINDOW,
  syncInfluenceWindow,
} from './modals/influence';
import { buildMoveWindow, MOVE_WINDOW, syncMoveWindow } from './modals/move';
import {
  buildOfferWindow,
  OFFER_WINDOW,
  syncOfferWindow,
} from './modals/offer';
import {
  buildRecruitWindow,
  RECRUIT_WINDOW,
  syncRecruitWindow,
} from './modals/recruit';
import {
  buildTradeWindow,
  syncTradeWindow,
  TRADE_WINDOW,
} from './modals/trade';
import { buildPoolWindow, POOL_WINDOW, syncPoolWindow } from './pool';

interface WindowEntry {
  readonly id: string;
  readonly shouldShow: (context: HudContext) => boolean;
  readonly build: WindowBuilder;
  readonly sync: WindowSync;
}

const isPlaying = ({ difficulty, state }: HudContext): boolean =>
  difficulty !== null && state.over === null;

const toModalEntry = (
  id: string,
  name: HudContext['modal'],
  build: WindowBuilder,
  sync: WindowSync,
): WindowEntry => ({
  id,
  shouldShow: (context) => isPlaying(context) && context.modal === name,
  build,
  sync,
});

const WINDOW_TABLE: readonly WindowEntry[] = [
  {
    id: HEADER_WINDOW,
    shouldShow: () => true,
    build: buildHeaderWindow,
    sync: syncHeaderWindow,
  },
  {
    id: COMMANDERS_WINDOW,
    shouldShow: () => true,
    build: buildCommandersWindow,
    sync: syncCommandersWindow,
  },
  {
    id: COMMS_WINDOW,
    shouldShow: () => true,
    build: buildCommsWindow,
    sync: syncCommsWindow,
  },
  {
    id: HAND_WINDOW,
    shouldShow: () => true,
    build: buildHandWindow,
    sync: syncHandWindow,
  },
  {
    id: ACTIONS_WINDOW,
    shouldShow: () => true,
    build: buildActionsWindow,
    sync: syncActionsWindow,
  },
  {
    id: POOL_WINDOW,
    shouldShow: ({ state }) => state.phase === 'DRAFT' && state.over === null,
    build: buildPoolWindow,
    sync: syncPoolWindow,
  },
  {
    id: DIFFICULTY_WINDOW,
    shouldShow: ({ difficulty }) => difficulty === null,
    build: buildDifficultyWindow,
    sync: syncDifficultyWindow,
  },
  {
    id: GAME_OVER_WINDOW,
    shouldShow: ({ state }) => state.over !== null,
    build: buildGameOverWindow,
    sync: syncGameOverWindow,
  },
  toModalEntry(HELP_WINDOW, 'help', buildHelpWindow, syncHelpWindow),
  {
    id: CONFIRM_WINDOW,
    shouldShow: ({ isConfirmingNewGame }) => isConfirmingNewGame,
    build: buildConfirmWindow,
    sync: syncConfirmWindow,
  },
  toModalEntry(
    RECRUIT_WINDOW,
    'recruit',
    buildRecruitWindow,
    syncRecruitWindow,
  ),
  toModalEntry(ATTACK_WINDOW, 'attack', buildAttackWindow, syncAttackWindow),
  toModalEntry(MOVE_WINDOW, 'move', buildMoveWindow, syncMoveWindow),
  toModalEntry(TRADE_WINDOW, 'trade', buildTradeWindow, syncTradeWindow),
  toModalEntry(
    INFLUENCE_WINDOW,
    'influence',
    buildInfluenceWindow,
    syncInfluenceWindow,
  ),
  {
    id: OFFER_WINDOW,
    shouldShow: (context) =>
      isPlaying(context) && context.state.pendingOffer?.toId === 0,
    build: buildOfferWindow,
    sync: syncOfferWindow,
  },
];

const syncEntry = (hud: Hud, entry: WindowEntry, context: HudContext): Hud =>
  match({
    shouldShow: entry.shouldShow(context),
    exists: findHudWindow(hud, entry.id),
  })
    .with({ shouldShow: true, exists: nullish }, () =>
      addHudWindow(hud, entry.build(context)),
    )
    .with({ shouldShow: true }, () => entry.sync(hud, context))
    .with({ exists: nullish }, () => hud)
    .otherwise(() => removeHudWindow(hud, entry.id));

/** Adds, syncs or removes every window so the HUD matches the context. */
export const syncHud = (hud: Hud, context: HudContext): Hud =>
  reduce(
    WINDOW_TABLE,
    (current, entry) => syncEntry(current, entry, context),
    hud,
  );

/** Ids of the windows that are currently open. */
export const toOpenWindowIds = (hud: Hud): string[] =>
  map(hud.windows, (window) => window.id);
