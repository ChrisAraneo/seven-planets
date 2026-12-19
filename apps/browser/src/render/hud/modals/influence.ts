import {
  type Hud,
  type HudListItem,
  type HudWindowSettings,
  patchHudWidget,
  patchHudWindow,
} from '@chris.araneo/cassette-canvas';
import {
  ACTION_TYPES,
  BUILD_ORDER,
  filterAlivePlayers,
  getCoupTargets,
  getInfluenceTarget,
  INFLUENCE_CARDS,
  INFLUENCE_TYPES,
  type InfluenceType,
  isPacifist,
  type Planet,
  type Player,
} from '@seven-planets/game';
import { filter, flatMap, map, reduce } from 'lodash-es';
import { match } from 'ts-pattern';

import {
  BUILDING_LABEL,
  CARD_LABEL,
  STAT_LABEL,
  toAscii,
  toFittedText,
  toWrappedLines,
} from '@/render/labels';
import { WINDOW_COLOR } from '@/render/theme';
import type { HudContext, WindowBuilder, WindowSync } from '@/render/types';
import { nullish } from '@/utils/p';

export const INFLUENCE_WINDOW = 'influence';

const HINT_WIDTH = 322;
const LINE_WIDTH = 232;
const BUTTON_COLUMN = 240;
const BUTTON_WIDTH = 60;
const ONE_LINE_HEIGHT = 14;
const LIST_TOP = 28;
const LIST_HEIGHT = 144;
const MAIN_HINT = 'PLAYING A CARD IS FREE - CLICK PLAY';
const STEAL_HINT = 'EXTORTION: TAKE AN ACTION CARD FROM A RIVAL';
const COUP_HINT_PACIFIST = 'COUP: ANY PLANET, EVEN A RIVALS LAST (PACIFIST)';
const COUP_HINT = 'COUP: A RIVALS LAST PLANET IS COUP-PROOF';

const toPlayButton = (type: InfluenceType): HudListItem['widgets'] => [
  {
    kind: 'BUTTON',
    id: `play-${type}`,
    page: '',
    row: 3,
    column: BUTTON_COLUMN,
    width: BUTTON_WIDTH,
    text: 'PLAY',
  },
];

const toTargetSuffix = (context: HudContext, type: InfluenceType): string =>
  match(type.startsWith('SKIP_'))
    .with(true, () =>
      match(getInfluenceTarget(context.state, context.state.players[0], type))
        .with(nullish, () => ' (NO RIVAL)')
        .otherwise((rival) => ` -> ${rival.name.toUpperCase()}`),
    )
    .otherwise(() => '');

const toCardItem = (context: HudContext, type: InfluenceType): HudListItem => {
  const card = INFLUENCE_CARDS[type];
  const count = context.state.players[0].hand[type];

  return {
    id: type,
    lines: [
      toFittedText(
        `${toAscii(card.name)} X${count} (${card.cost} ${STAT_LABEL.influence})${toTargetSuffix(context, type)}`,
        LINE_WIDTH,
      ),
      ...toWrappedLines(toAscii(card.desc), LINE_WIDTH),
    ],
    height: 0,
    widgets: toPlayButton(type),
    selectable: true,
  };
};

const toNoteItem = (id: string, text: string): HudListItem => ({
  id,
  lines: [text],
  height: 0,
  widgets: [],
  selectable: false,
});

const toCardItems = (context: HudContext): HudListItem[] =>
  match(
    filter(
      INFLUENCE_TYPES,
      (type) => (context.state.players[0].hand[type] || 0) > 0,
    ),
  )
    .when(
      (held) => held.length === 0,
      () => [toNoteItem('none', 'NO INFLUENCE CARDS IN HAND')],
    )
    .otherwise((held) => map(held, (type) => toCardItem(context, type)));

const toBuildingText = (planet: Planet): string =>
  map(
    filter(BUILD_ORDER, (building) => planet.buildings[building] > 0),
    (building) => `${BUILDING_LABEL[building]}${planet.buildings[building]}`,
  ).join(' ');

const toTargetButton = (id: string, text: string): HudListItem['widgets'] => [
  {
    kind: 'BUTTON',
    id,
    page: '',
    row: 1,
    column: BUTTON_COLUMN,
    width: BUTTON_WIDTH,
    text,
  },
];

const toCoupItem = (context: HudContext, planet: Planet): HudListItem => ({
  id: String(planet.id),
  lines: [
    toFittedText(
      `${planet.name.toUpperCase()} ${context.state.players[planet.ownerId].name.toUpperCase()} ${STAT_LABEL.troops} ${planet.troops} ${toBuildingText(planet)}`,
      LINE_WIDTH,
    ),
  ],
  height: ONE_LINE_HEIGHT,
  widgets: toTargetButton(`target-${planet.id}`, 'COUP'),
  selectable: true,
});

const toStealItems = (rival: Player): HudListItem[] =>
  map(
    filter(ACTION_TYPES, (type) => (rival.hand[type] || 0) > 0),
    (type) => ({
      id: `${rival.id}-${type}`,
      lines: [
        toFittedText(
          `${rival.name.toUpperCase()} ${CARD_LABEL[type]} X${rival.hand[type]}`,
          LINE_WIDTH,
        ),
      ],
      height: ONE_LINE_HEIGHT,
      widgets: toTargetButton(`steal-${rival.id}-${type}`, 'STEAL'),
      selectable: true,
    }),
  );

const toTargetItems = (context: HudContext): HudListItem[] =>
  match(
    match(context.intent.influenceView)
      .with('coup', () =>
        map(getCoupTargets(context.state, context.state.players[0]), (planet) =>
          toCoupItem(context, planet),
        ),
      )
      .with('steal', () =>
        flatMap(
          filter(
            filterAlivePlayers(context.state),
            (player) => !player.isHuman,
          ),
          (rival) => toStealItems(rival),
        ),
      )
      .otherwise((): HudListItem[] => []),
  )
    .when(
      (items) => items.length === 0,
      () => [toNoteItem('none', 'NO VALID TARGETS')],
    )
    .otherwise((items) => items);

const toPickHint = (context: HudContext): string =>
  match(context.intent.influenceView)
    .with('steal', () => STEAL_HINT)
    .otherwise(() =>
      match(isPacifist(context.state.players[0]))
        .with(true, () => COUP_HINT_PACIFIST)
        .otherwise(() => COUP_HINT),
    );

const toPage = (context: HudContext): string =>
  match(context.intent.influenceView)
    .with('main', () => 'main')
    .otherwise(() => 'pick');

export const buildInfluenceWindow: WindowBuilder = (
  context,
): HudWindowSettings => ({
  id: INFLUENCE_WINDOW,
  title: 'INFLUENCE',
  row: 40,
  column: 74,
  width: 332,
  height: 190,
  color: WINDOW_COLOR.influence,
  closable: true,
  page: toPage(context),
  widgets: [
    {
      kind: 'TABS',
      id: 'view',
      page: '',
      row: 0,
      column: 0,
      tabs: [
        { id: 'main', text: 'MAIN' },
        { id: 'pick', text: 'PICK' },
      ],
    },
    {
      kind: 'LABEL',
      id: 'hint',
      page: 'main',
      row: 16,
      column: 0,
      text: toFittedText(MAIN_HINT, HINT_WIDTH),
    },
    {
      kind: 'LIST',
      id: 'cards',
      page: 'main',
      row: LIST_TOP,
      column: 0,
      width: 324,
      height: LIST_HEIGHT,
      items: toCardItems(context),
      scroll: 0,
      selected: '',
    },
    {
      kind: 'LABEL',
      id: 'pick-hint',
      page: 'pick',
      row: 16,
      column: 0,
      text: toFittedText(toPickHint(context), HINT_WIDTH),
    },
    {
      kind: 'LIST',
      id: 'targets',
      page: 'pick',
      row: LIST_TOP,
      column: 0,
      width: 324,
      height: LIST_HEIGHT,
      items: toTargetItems(context),
      scroll: 0,
      selected: '',
    },
  ],
});

export const syncInfluenceWindow: WindowSync = (hud, context): Hud =>
  reduce(
    [
      (current: Hud) =>
        patchHudWindow(current, INFLUENCE_WINDOW, { page: toPage(context) }),
      (current: Hud) =>
        patchHudWidget(current, INFLUENCE_WINDOW, 'pick-hint', {
          text: toFittedText(toPickHint(context), HINT_WIDTH),
        }),
      (current: Hud) =>
        patchHudWidget(current, INFLUENCE_WINDOW, 'cards', {
          items: toCardItems(context),
        }),
      (current: Hud) =>
        patchHudWidget(current, INFLUENCE_WINDOW, 'targets', {
          items: toTargetItems(context),
        }),
    ],
    (current, patch) => patch(current),
    hud,
  );
