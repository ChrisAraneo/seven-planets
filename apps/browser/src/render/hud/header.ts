import { type Hud, patchHudWidget } from '@chris.araneo/cassette-canvas';
import { match } from 'ts-pattern';

import { toAsciiProse, toFittedText } from '../labels';
import { WINDOW_COLOR } from '../theme';
import type { HudContext, WindowBuilder, WindowSync } from '../types';

export const HEADER_WINDOW = 'header';

const HEADER_TITLE = 'SEVEN PLANETS';
const TURN_WIDTH = 70;
const STATUS_WIDTH = 252;
const NO_NOTE = 0;
const NO_TURN = 0;

const toTurnText = ({ state }: HudContext): string =>
  match(state)
    .with({ turn: NO_TURN }, () => '-')
    .when(
      ({ over }) => Boolean(over),
      ({ turn }) => `T${turn} OVER`,
    )
    .otherwise(({ turn, phase }) => `T${turn} ${phase}`);

const toStatusText = ({ intent, state }: HudContext): string =>
  toAsciiProse(
    match(intent.note.length > NO_NOTE)
      .with(true, () => intent.note)
      .otherwise(() => state.status),
  );

const toFastText = ({ isFastMode }: HudContext): string =>
  match(isFastMode)
    .with(true, () => 'FAST ON')
    .otherwise(() => 'FAST OFF');

export const buildHeaderWindow: WindowBuilder = (context) => ({
  id: HEADER_WINDOW,
  title: HEADER_TITLE,
  row: 0,
  column: 0,
  width: 480,
  height: 32,
  color: WINDOW_COLOR[HEADER_WINDOW],
  closable: false,
  widgets: [
    {
      kind: 'LABEL',
      id: 'turn',
      page: '',
      row: 2,
      column: 0,
      text: toFittedText(toTurnText(context), TURN_WIDTH),
    },
    {
      kind: 'LABEL',
      id: 'status',
      page: '',
      row: 2,
      column: 72,
      text: toFittedText(toStatusText(context), STATUS_WIDTH),
    },
    {
      kind: 'BUTTON',
      id: 'rules',
      page: '',
      row: 0,
      column: 326,
      width: 40,
      text: 'RULES',
    },
    {
      kind: 'BUTTON',
      id: 'fast',
      page: '',
      row: 0,
      column: 368,
      width: 56,
      text: toFastText(context),
    },
    {
      kind: 'BUTTON',
      id: 'new',
      page: '',
      row: 0,
      column: 426,
      width: 36,
      text: 'NEW',
    },
  ],
});

export const syncHeaderWindow: WindowSync = (hud, context): Hud =>
  [
    ['turn', toFittedText(toTurnText(context), TURN_WIDTH)],
    ['status', toFittedText(toStatusText(context), STATUS_WIDTH)],
    ['fast', toFastText(context)],
  ].reduce(
    (current, [widget, text]) =>
      patchHudWidget(current, HEADER_WINDOW, widget, { text }),
    hud,
  );
