import {
  type Hud,
  type HudListItem,
  type HudWindowSettings,
  patchHudWidget,
} from '@chris.araneo/cassette-canvas';
import {
  type GameState,
  getOwnedPlanets,
  getRocketCapacity,
  type Planet,
} from '@seven-planets/game';
import { filter, find, map, reduce } from 'lodash-es';
import { match } from 'ts-pattern';

import { toFittedText } from '@/render/labels';
import { WINDOW_COLOR } from '@/render/theme';
import type { HudContext, WindowBuilder, WindowSync } from '@/render/types';
import { nullish } from '@/utils/p';

export const MOVE_WINDOW = 'move';

const HINT = 'MOVE AN ARMY BETWEEN YOUR PLANETS, FROM A SPT PLANET';
const HINT_WIDTH = 322;

const findPlanet = (state: GameState, id: number): Planet | undefined =>
  find(state.planets, (planet) => planet.id === id);

const toSelected = (id: number): string =>
  match(id >= 0)
    .with(true, () => String(id))
    .otherwise(() => '');

const toItem = (planet: Planet): HudListItem => ({
  id: String(planet.id),
  lines: [`${planet.name.toUpperCase()} ${planet.troops}`],
  height: 0,
  widgets: [],
  selectable: true,
});

const toSourceItems = (context: HudContext): HudListItem[] => {
  const owned = getOwnedPlanets(context.state, context.state.players[0]);
  const ports = filter(owned, (planet) => planet.buildings.SPACEPORT > 0);

  return map(
    match(ports.length)
      .with(0, () => owned)
      .otherwise(() => ports),
    (planet) => toItem(planet),
  );
};

const toDestItems = (context: HudContext): HudListItem[] =>
  map(
    filter(
      getOwnedPlanets(context.state, context.state.players[0]),
      (planet) => planet.id !== context.intent.moveFromId,
    ),
    (planet) => toItem(planet),
  );

const toTroopsText = (context: HudContext): string =>
  match(findPlanet(context.state, context.intent.moveFromId))
    .with(nullish, () => `TROOPS ${context.intent.moveTroops}`)
    .otherwise(
      (from) =>
        `TROOPS ${context.intent.moveTroops}  MAX ${Math.min(getRocketCapacity(from), from.troops)}`,
    );

export const buildMoveWindow: WindowBuilder = (context): HudWindowSettings => ({
  id: MOVE_WINDOW,
  title: 'REDEPLOY',
  row: 40,
  column: 74,
  width: 332,
  height: 190,
  color: WINDOW_COLOR.move,
  closable: true,
  widgets: [
    {
      kind: 'LABEL',
      id: 'hint',
      page: '',
      row: 2,
      column: 0,
      text: toFittedText(HINT, HINT_WIDTH),
    },
    {
      kind: 'LIST',
      id: 'sources',
      page: '',
      row: 15,
      column: 0,
      width: 158,
      height: 86,
      items: toSourceItems(context),
      scroll: 0,
      selected: toSelected(context.intent.moveFromId),
    },
    {
      kind: 'LIST',
      id: 'dests',
      page: '',
      row: 15,
      column: 162,
      width: 162,
      height: 86,
      items: toDestItems(context),
      scroll: 0,
      selected: toSelected(context.intent.moveToId),
    },
    {
      kind: 'LABEL',
      id: 'troops',
      page: '',
      row: 106,
      column: 0,
      text: toTroopsText(context),
    },
    {
      kind: 'BUTTON',
      id: 'less',
      page: '',
      row: 118,
      column: 0,
      width: 20,
      text: '-',
    },
    {
      kind: 'BUTTON',
      id: 'more',
      page: '',
      row: 118,
      column: 24,
      width: 20,
      text: '+',
    },
    {
      kind: 'BUTTON',
      id: 'go',
      page: '',
      row: 118,
      column: 52,
      width: 60,
      text: 'MOVE',
    },
    {
      kind: 'BUTTON',
      id: 'all',
      page: '',
      row: 118,
      column: 118,
      width: 40,
      text: 'ALL',
    },
  ],
});

export const syncMoveWindow: WindowSync = (hud, context): Hud =>
  reduce(
    [
      (current: Hud) =>
        patchHudWidget(current, MOVE_WINDOW, 'troops', {
          text: toTroopsText(context),
        }),
      (current: Hud) =>
        patchHudWidget(current, MOVE_WINDOW, 'sources', {
          items: toSourceItems(context),
          selected: toSelected(context.intent.moveFromId),
        }),
      (current: Hud) =>
        patchHudWidget(current, MOVE_WINDOW, 'dests', {
          items: toDestItems(context),
          selected: toSelected(context.intent.moveToId),
        }),
    ],
    (current, patch) => patch(current),
    hud,
  );
