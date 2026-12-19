import {
  type Hud,
  type HudListItem,
  patchHudWidget,
} from '@chris.araneo/cassette-canvas';
import {
  BUILDINGS,
  canPickCard,
  CARDS,
  computeBuildingCost,
  type GameState,
  getBuildingLevel,
  getFirstOwnedPlanet,
  getMaxLevel,
  INFLUENCE_CARDS,
  isBuildingType,
  isInfluenceType,
  type Planet,
  type PoolType,
} from '@seven-planets/game';
import { match } from 'ts-pattern';

import {
  BUILDING_LABEL,
  CARD_LABEL,
  toAscii,
  toCostLabelAscii,
  toFittedText,
} from '../labels';
import { WINDOW_COLOR } from '../theme';
import type { WindowBuilder, WindowSync } from '../types';

export const POOL_WINDOW = 'pool';

const CARDS_LIST = 'cards';
const POOL_TEXT_WIDTH = 164;
const POOL_ITEM_HEIGHT = 12;
const NO_LEVEL = 0;
const FIRST_LEVEL = 1;

const toIsPicking = (state: GameState): boolean =>
  state.isAwaitingPick && state.activeId === 0 && !state.over;

const toDraftPlanet = (state: GameState): Planet =>
  state.planets[state.draftPlanetId] ??
  getFirstOwnedPlanet(state, state.players[0]);

const toIsPhaseDraft = (state: GameState): boolean =>
  state.phase === 'DRAFT' && !state.over;

/** Which pool cards the human may pick right now, by pool index. */
export const toPoolPickable = (state: GameState): boolean[] =>
  state.pool.map(
    (type) =>
      toIsPicking(state) &&
      canPickCard(state, state.players[0], type, toDraftPlanet(state)),
  );

const toBuildingText = (
  type: Parameters<typeof getBuildingLevel>[1],
  planet: Planet,
  isPicking: boolean,
): string => {
  const current = match(isPicking)
    .with(true, () => getBuildingLevel(planet, type))
    .otherwise(() => NO_LEVEL);
  const next = Math.min(current + FIRST_LEVEL, getMaxLevel(type));
  const cost = toCostLabelAscii(computeBuildingCost(type, next));

  return `${BUILDING_LABEL[type]} L${next} ${cost} ${toAscii(BUILDINGS[type].short)}`;
};

const toPoolText = (state: GameState, type: PoolType, planet: Planet): string =>
  match(type)
    .when(isBuildingType, (building) =>
      toBuildingText(building, planet, toIsPicking(state)),
    )
    .when(
      isInfluenceType,
      (influence) =>
        `${CARD_LABEL[influence]} ${INFLUENCE_CARDS[influence].cost}INF ${toAscii(INFLUENCE_CARDS[influence].desc)}`,
    )
    .otherwise(() => toAscii(CARDS[type].name));

/** The uncut text of one pool row, shown in full when the row is selected. */
export const toPoolDescription = (state: GameState, index: number): string =>
  toPoolText(state, state.pool[index], toDraftPlanet(state));

const toPoolItems = (state: GameState): HudListItem[] =>
  match(toIsPhaseDraft(state))
    .with(false, (): HudListItem[] => [])
    .otherwise(() =>
      state.pool.map(
        (type, index): HudListItem => ({
          id: String(index),
          lines: [
            toFittedText(
              toPoolText(state, type, toDraftPlanet(state)),
              POOL_TEXT_WIDTH,
            ),
          ],
          height: POOL_ITEM_HEIGHT,
          widgets: [
            {
              kind: 'BUTTON',
              id: `pick-${index}`,
              page: '',
              row: 0,
              column: 170,
              width: 34,
              text: match(toPoolPickable(state)[index])
                .with(true, () => 'PICK')
                .otherwise(() => 'LOCK'),
            },
          ],
          selectable: true,
        }),
      ),
    );

export const buildPoolWindow: WindowBuilder = ({ state }) => ({
  id: POOL_WINDOW,
  title: 'DRAFT POOL',
  row: 36,
  column: 40,
  width: 232,
  height: 130,
  color: WINDOW_COLOR[POOL_WINDOW],
  closable: false,
  widgets: [
    {
      kind: 'LIST',
      id: CARDS_LIST,
      page: '',
      row: 0,
      column: 0,
      width: 224,
      height: 112,
      items: toPoolItems(state),
      scroll: 0,
      selected: '',
    },
  ],
});

export const syncPoolWindow: WindowSync = (hud, { state }): Hud =>
  patchHudWidget(hud, POOL_WINDOW, CARDS_LIST, { items: toPoolItems(state) });
