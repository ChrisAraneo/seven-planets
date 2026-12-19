import {
  type Hud,
  type HudListItem,
  patchHudWidget,
} from '@chris.araneo/cassette-canvas';
import {
  computeTotalTroops,
  type GameState,
  getBuildingCount,
  getOwnedPlanets,
  getTechLevel,
  type Player,
} from '@seven-planets/game';
import { match } from 'ts-pattern';

import { STAT_LABEL, toFittedText } from '../labels';
import { WINDOW_COLOR } from '../theme';
import type { WindowBuilder, WindowSync } from '../types';

export const COMMANDERS_WINDOW = 'commanders';

const PLAYERS_LIST = 'players';
const LINE_WIDTH = 136;
const NO_SKIPS = 0;

const toNameText = (player: Player): string =>
  match(player.isAlive)
    .with(true, () => player.name)
    .otherwise(() => `-${player.name}-`);

const toHumanMark = (player: Player): string =>
  match(player.isHuman)
    .with(true, () => STAT_LABEL.human)
    .otherwise(() => '');

const toSkipMark = (player: Player): string =>
  match(player.skipTurns > NO_SKIPS || player.isSkippedNow)
    .with(true, () => ` ${STAT_LABEL.skipped}`)
    .otherwise(() => '');

const toStatsText = (state: GameState, player: Player): string =>
  [
    `${STAT_LABEL.planets}${getOwnedPlanets(state, player).length}`,
    `T${getTechLevel(state, player)}`,
    `${STAT_LABEL.troops}${computeTotalTroops(state, player)}`,
    `${STAT_LABEL.buildings}${getBuildingCount(state, player)}`,
    `${STAT_LABEL.influence}${player.influence}`,
  ].join(' ');

const toPlayerItem = (state: GameState, player: Player): HudListItem => ({
  id: String(player.id),
  lines: [
    toFittedText(
      `${toHumanMark(player)}${toNameText(player)}${toSkipMark(player)}`,
      LINE_WIDTH,
    ),
    toFittedText(toStatsText(state, player), LINE_WIDTH),
  ],
  height: 0,
  widgets: [],
  selectable: true,
});

const toPlayerItems = (state: GameState): HudListItem[] =>
  state.players.map((player) => toPlayerItem(state, player));

export const buildCommandersWindow: WindowBuilder = ({ state }) => ({
  id: COMMANDERS_WINDOW,
  title: 'COMMANDERS',
  row: 34,
  column: 318,
  width: 162,
  height: 130,
  color: WINDOW_COLOR[COMMANDERS_WINDOW],
  closable: false,
  widgets: [
    {
      kind: 'LIST',
      id: PLAYERS_LIST,
      page: '',
      row: 0,
      column: 0,
      width: 154,
      height: 112,
      items: toPlayerItems(state),
      scroll: 0,
      selected: '',
    },
  ],
});

export const syncCommandersWindow: WindowSync = (hud, { state }): Hud =>
  patchHudWidget(hud, COMMANDERS_WINDOW, PLAYERS_LIST, {
    items: toPlayerItems(state),
  });
