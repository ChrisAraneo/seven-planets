import {
  HUD_CONTENT_LEFT,
  HUD_CONTENT_TOP,
  type HudWidget,
  type HudWindowSettings,
} from '@chris.araneo/cassette-canvas';
import { DIFFICULTIES } from '@seven-planets/game';
import { find, findIndex, map } from 'lodash-es';
import { match } from 'ts-pattern';

import { STAT_LABEL, toFittedText } from '@/render/labels';
import { WINDOW_COLOR } from '@/render/theme';
import type { HudContext, WindowBuilder, WindowSync } from '@/render/types';
import { nullish } from '@/utils/p';

export const DIFFICULTY_WINDOW = 'difficulty';

const WINDOW_ROW = 40;
const WINDOW_COLUMN = 74;
const BLURB_WIDTH = 322;
const BUTTON_TOP = 18;
const BUTTON_PITCH = 14;
const BUTTON_WIDTH = 170;
const BUTTON_CENTER_ROW = 6;
const BUTTON_CENTER_COLUMN = 85;

const toFirstUnlockedIndex = (context: HudContext): number =>
  Math.max(
    0,
    findIndex(DIFFICULTIES, (difficulty) =>
      context.unlocked.has(difficulty.id),
    ),
  );

const toBlurb = (context: HudContext): string =>
  match(find(DIFFICULTIES, (difficulty) => context.unlocked.has(difficulty.id)))
    .with(nullish, () => '')
    .otherwise((difficulty) =>
      toFittedText(difficulty.blurb.toUpperCase(), BLURB_WIDTH),
    );

/** Window-absolute logical centre of the first unlocked button. */
export const toFirstUnlockedDifficultyRow = (
  context: HudContext,
): { row: number; column: number } => ({
  row:
    WINDOW_ROW +
    HUD_CONTENT_TOP +
    BUTTON_TOP +
    toFirstUnlockedIndex(context) * BUTTON_PITCH +
    BUTTON_CENTER_ROW,
  column: WINDOW_COLUMN + HUD_CONTENT_LEFT + BUTTON_CENTER_COLUMN,
});

export const buildDifficultyWindow: WindowBuilder = (
  context,
): HudWindowSettings => ({
  id: DIFFICULTY_WINDOW,
  title: 'CHOOSE DIFFICULTY',
  row: WINDOW_ROW,
  column: WINDOW_COLUMN,
  width: 332,
  height: 190,
  color: WINDOW_COLOR.difficulty,
  closable: false,
  widgets: [
    {
      kind: 'LABEL',
      id: 'blurb',
      page: '',
      row: 2,
      column: 0,
      text: toBlurb(context),
    },
    ...map(
      DIFFICULTIES,
      (difficulty, index): HudWidget => ({
        kind: 'BUTTON',
        id: `diff-${difficulty.id}`,
        page: '',
        row: BUTTON_TOP + index * BUTTON_PITCH,
        column: 0,
        width: BUTTON_WIDTH,
        text: match(context.unlocked.has(difficulty.id))
          .with(true, () => difficulty.name.toUpperCase())
          .otherwise(
            () => `${STAT_LABEL.locked} ${difficulty.name.toUpperCase()}`,
          ),
      }),
    ),
  ],
});

export const syncDifficultyWindow: WindowSync = (hud) => hud;
