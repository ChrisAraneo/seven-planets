import {
  type Hud,
  type HudLabel,
  patchHudWidget,
} from '@chris.araneo/cassette-canvas';
import {
  CARD_TYPES,
  type CardType,
  type GameState,
  INFLUENCE_TYPES,
} from '@seven-planets/game';
import { match } from 'ts-pattern';

import { CARD_LABEL, STAT_LABEL, toFittedText } from '../labels';
import { WINDOW_COLOR } from '../theme';
import type { WindowBuilder, WindowSync } from '../types';

export const HAND_WINDOW = 'hand';

const INFLUENCE_ID = 'card-INFLUENCE';
const NO_CARDS = 0;
const COLUMN_PITCH = 64;
const ROW_PITCH = 13;
const FIRST_ROW = 2;
const COLUMNS = 3;
const CELL_WIDTH = 60;

interface HandCell {
  readonly id: string;
  readonly label: string;
  readonly count: number;
}

const toCountText = (label: string, count: number): string =>
  toFittedText(
    match(count)
      .with(NO_CARDS, () => `${label} -`)
      .otherwise(() => `${label} ${count}`),
    CELL_WIDTH,
  );

const toHandCells = ({ players }: GameState): HandCell[] => [
  ...CARD_TYPES.map(
    (type: CardType): HandCell => ({
      id: `card-${type}`,
      label: CARD_LABEL[type],
      count: players[0].hand[type],
    }),
  ),
  {
    id: INFLUENCE_ID,
    label: STAT_LABEL.influence,
    count: INFLUENCE_TYPES.reduce(
      (sum, type) => sum + players[0].hand[type],
      NO_CARDS,
    ),
  },
];

const toCellLabel = (cell: HandCell, index: number): HudLabel => ({
  kind: 'LABEL',
  id: cell.id,
  page: '',
  row: FIRST_ROW + Math.floor(index / COLUMNS) * ROW_PITCH,
  column: (index % COLUMNS) * COLUMN_PITCH,
  text: toCountText(cell.label, cell.count),
});

export const buildHandWindow: WindowBuilder = ({ state }) => ({
  id: HAND_WINDOW,
  title: 'YOUR HAND',
  row: 198,
  column: 0,
  width: 196,
  height: 72,
  color: WINDOW_COLOR[HAND_WINDOW],
  closable: false,
  widgets: toHandCells(state).map((cell, index) => toCellLabel(cell, index)),
});

export const syncHandWindow: WindowSync = (hud, { state }): Hud =>
  toHandCells(state).reduce(
    (current, cell) =>
      patchHudWidget(current, HAND_WINDOW, cell.id, {
        text: toCountText(cell.label, cell.count),
      }),
    hud,
  );
