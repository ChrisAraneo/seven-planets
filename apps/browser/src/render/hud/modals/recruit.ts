import {
  type Hud,
  type HudListItem,
  type HudWindowSettings,
  patchHudWidget,
} from '@chris.araneo/cassette-canvas';
import {
  computeRecruitableTroops,
  computeRecruitYield,
  getOwnedPlanets,
  type Planet,
} from '@seven-planets/game';
import { filter, map } from 'lodash-es';
import { match } from 'ts-pattern';

import { BUILDING_LABEL, toFittedText } from '@/render/labels';
import { WINDOW_COLOR } from '@/render/theme';
import type { HudContext, WindowBuilder, WindowSync } from '@/render/types';

export const RECRUIT_WINDOW = 'recruit';

const HINT = 'EACH RECRUIT COSTS 1 ORE PER TROOP PLUS ONE RCT CARD';
const HINT_WIDTH = 322;
const LINE_WIDTH = 230;

const toRecruitablePlanets = (context: HudContext): Planet[] => {
  const human = context.state.players[0];

  return filter(
    getOwnedPlanets(context.state, human),
    (planet) =>
      planet.buildings.BARRACKS > 0 &&
      computeRecruitableTroops(planet, human.hand) >= 1,
  );
};

const toShortfall = (affordable: number, yieldTotal: number): string =>
  match(affordable < yieldTotal)
    .with(true, () => `ONLY ${affordable} OF ${yieldTotal} TROOPS AFFORDABLE`)
    .otherwise(() => '');

const toItem = (context: HudContext, planet: Planet): HudListItem => {
  const affordable = computeRecruitableTroops(
    planet,
    context.state.players[0].hand,
  );

  return {
    id: String(planet.id),
    lines: [
      toFittedText(
        `${planet.name.toUpperCase()} ${BUILDING_LABEL.BARRACKS} L${planet.buildings.BARRACKS} +${affordable} FOR ${affordable} ORE`,
        LINE_WIDTH,
      ),
      toShortfall(affordable, computeRecruitYield(planet)),
    ],
    height: 0,
    widgets: [
      {
        kind: 'BUTTON',
        id: `recruit-${planet.id}`,
        page: '',
        row: 3,
        column: 238,
        width: 66,
        text: 'RECRUIT',
      },
    ],
    selectable: true,
  };
};

const toItems = (context: HudContext): HudListItem[] =>
  map(toRecruitablePlanets(context), (planet) => toItem(context, planet));

export const buildRecruitWindow: WindowBuilder = (
  context,
): HudWindowSettings => ({
  id: RECRUIT_WINDOW,
  title: 'RECRUIT',
  row: 40,
  column: 74,
  width: 332,
  height: 190,
  color: WINDOW_COLOR.recruit,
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
      id: 'planets',
      page: '',
      row: 16,
      column: 0,
      width: 324,
      height: 140,
      items: toItems(context),
      scroll: 0,
      selected: '',
    },
  ],
});

export const syncRecruitWindow: WindowSync = (hud, context): Hud =>
  patchHudWidget(hud, RECRUIT_WINDOW, 'planets', { items: toItems(context) });
