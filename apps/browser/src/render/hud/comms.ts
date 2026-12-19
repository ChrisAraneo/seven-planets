import {
  type Hud,
  type HudListItem,
  type HudWindowSettings,
  patchHudWidget,
  patchHudWindow,
} from '@chris.araneo/cassette-canvas';
import type { GameState } from '@seven-planets/game';

import { chain } from '@/utils/chain';

import { LOG_COLOR, toAsciiProse, toWrappedLines } from '../labels';
import { WINDOW_COLOR } from '../theme';
import type { WindowBuilder, WindowSync } from '../types';

export const COMMS_WINDOW = 'comms';

const LINES_LIST = 'lines';
const MAX_ENTRIES = 40;
const MIN_VISIBLE_LINES = 4;
const MAX_LOG_LINES = 2;
const LINE_WIDTH = 136;
const FIRST_SCROLL = 0;
const LAST_ENTRY = -1;

const toLogItems = (state: GameState): HudListItem[] =>
  state.log.slice(-MAX_ENTRIES).map((entry, index) => ({
    id: String(index),
    lines: toWrappedLines(
      toAsciiProse(entry.message),
      LINE_WIDTH,
      MAX_LOG_LINES,
    ),
    height: 0,
    widgets: [],
    selectable: false,
  }));

const toLastScroll = (items: readonly HudListItem[]): number =>
  Math.max(FIRST_SCROLL, items.length - MIN_VISIBLE_LINES);

const toLogColor = ({ log }: GameState): number =>
  LOG_COLOR[log.at(LAST_ENTRY)?.cssClass ?? ''] ?? WINDOW_COLOR[COMMS_WINDOW];

export const buildCommsWindow: WindowBuilder = ({ state }) =>
  chain(toLogItems(state))
    .thru(
      (items): HudWindowSettings => ({
        id: COMMS_WINDOW,
        title: 'COMMS',
        row: 166,
        column: 318,
        width: 162,
        height: 104,
        color: toLogColor(state),
        closable: false,
        widgets: [
          {
            kind: 'LIST',
            id: LINES_LIST,
            page: '',
            row: 0,
            column: 0,
            width: 154,
            height: 86,
            items,
            scroll: toLastScroll(items),
            selected: '',
          },
        ],
      }),
    )
    .value();

export const syncCommsWindow: WindowSync = (hud, { state }): Hud =>
  chain(toLogItems(state))
    .thru((items) =>
      patchHudWidget(hud, COMMS_WINDOW, LINES_LIST, {
        items,
        scroll: toLastScroll(items),
      }),
    )
    .thru((patched) =>
      patchHudWindow(patched, COMMS_WINDOW, { color: toLogColor(state) }),
    )
    .value();
