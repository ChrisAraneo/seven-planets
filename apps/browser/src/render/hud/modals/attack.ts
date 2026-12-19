import {
  type Hud,
  type HudListItem,
  type HudWindowSettings,
  patchHudWidget,
} from '@chris.araneo/cassette-canvas';
import { computeBattleWinProbability } from '@seven-planets/ai';
import {
  computePacifistDefenseBonus,
  computeShieldDefense,
  computeSiloBonus,
  computeSingularityDefenseBonus,
  type GameState,
  getOwnedPlanets,
  getRocketCapacity,
  HOME_FIELD,
  isPacifist,
  isUnderTruce,
  type Planet,
} from '@seven-planets/game';
import { filter, find, map, reduce } from 'lodash-es';
import { match } from 'ts-pattern';

import { toFittedText } from '@/render/labels';
import { WINDOW_COLOR } from '@/render/theme';
import type { HudContext, WindowBuilder, WindowSync } from '@/render/types';
import { nullish } from '@/utils/p';

export const ATTACK_WINDOW = 'attack';

const TROOP_POWER = 2;
const PERCENT = 100;
const HINT_WIDTH = 322;
const PACIFIST_HINT = 'PACIFIST: ATTACKING BREAKS YOUR VOW FOREVER';
const PICK_HINT = 'PICK A SILO PLANET, THEN A TARGET';
const NO_ODDS = 'SELECT A SOURCE AND A TARGET';

const findPlanet = (state: GameState, id: number): Planet | undefined =>
  find(state.planets, (planet) => planet.id === id);

const toSelected = (id: number): string =>
  match(id >= 0)
    .with(true, () => String(id))
    .otherwise(() => '');

const toHint = (context: HudContext): string =>
  toFittedText(
    match(isPacifist(context.state.players[0]))
      .with(true, () => PACIFIST_HINT)
      .otherwise(() => PICK_HINT),
    HINT_WIDTH,
  );

const toSourceItems = (context: HudContext): HudListItem[] =>
  map(
    filter(
      getOwnedPlanets(context.state, context.state.players[0]),
      (planet) => planet.buildings.SILO > 0,
    ),
    (planet) => ({
      id: String(planet.id),
      lines: [`${planet.name.toUpperCase()} ${planet.troops}`],
      height: 0,
      widgets: [],
      selectable: true,
    }),
  );

const toTargetItems = (context: HudContext): HudListItem[] =>
  map(
    filter(context.state.planets, (planet) => planet.ownerId !== 0),
    (planet) => ({
      id: String(planet.id),
      lines: [
        `${planet.name.toUpperCase()} ${planet.troops}${match(
          isUnderTruce(planet),
        )
          .with(true, () => ' TRUCE')
          .otherwise(() => '')}`,
      ],
      height: 0,
      widgets: [],
      selectable: !isUnderTruce(planet),
    }),
  );

const toOdds = (context: HudContext): string => {
  const { state, intent } = context;
  const source = findPlanet(state, intent.attackSourceId);
  const target = findPlanet(state, intent.attackTargetId);

  return match(source)
    .with(nullish, () => NO_ODDS)
    .otherwise((from) =>
      match(target)
        .with(nullish, () => NO_ODDS)
        .otherwise((to) => {
          const attackPower =
            TROOP_POWER * intent.attackTroops + computeSiloBonus(from);
          const defensePower =
            TROOP_POWER * to.troops +
            computeShieldDefense(to) +
            computePacifistDefenseBonus(state, to) +
            computeSingularityDefenseBonus(to) +
            HOME_FIELD;
          const percent = Math.round(
            computeBattleWinProbability(attackPower, defensePower) * PERCENT,
          );

          return `ATK ${attackPower} VS DEF ${defensePower}  WIN ${percent}%`;
        }),
    );
};

const toTroopsText = (context: HudContext): string =>
  match(findPlanet(context.state, context.intent.attackSourceId))
    .with(nullish, () => `TROOPS ${context.intent.attackTroops}`)
    .otherwise(
      (source) =>
        `TROOPS ${context.intent.attackTroops}  MAX ${Math.min(getRocketCapacity(source), source.troops)}`,
    );

export const buildAttackWindow: WindowBuilder = (
  context,
): HudWindowSettings => ({
  id: ATTACK_WINDOW,
  title: 'LAUNCH ATTACK',
  row: 40,
  column: 74,
  width: 332,
  height: 190,
  color: WINDOW_COLOR.attack,
  closable: true,
  widgets: [
    {
      kind: 'LABEL',
      id: 'hint',
      page: '',
      row: 2,
      column: 0,
      text: toHint(context),
    },
    {
      kind: 'LABEL',
      id: 'odds',
      page: '',
      row: 15,
      column: 0,
      text: toOdds(context),
    },
    {
      kind: 'LIST',
      id: 'sources',
      page: '',
      row: 28,
      column: 0,
      width: 158,
      height: 72,
      items: toSourceItems(context),
      scroll: 0,
      selected: toSelected(context.intent.attackSourceId),
    },
    {
      kind: 'LIST',
      id: 'targets',
      page: '',
      row: 28,
      column: 162,
      width: 162,
      height: 72,
      items: toTargetItems(context),
      scroll: 0,
      selected: toSelected(context.intent.attackTargetId),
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
      id: 'launch',
      page: '',
      row: 118,
      column: 52,
      width: 60,
      text: 'LAUNCH',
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

export const syncAttackWindow: WindowSync = (hud, context): Hud =>
  reduce(
    [
      (current: Hud) =>
        patchHudWidget(current, ATTACK_WINDOW, 'hint', {
          text: toHint(context),
        }),
      (current: Hud) =>
        patchHudWidget(current, ATTACK_WINDOW, 'odds', {
          text: toOdds(context),
        }),
      (current: Hud) =>
        patchHudWidget(current, ATTACK_WINDOW, 'troops', {
          text: toTroopsText(context),
        }),
      (current: Hud) =>
        patchHudWidget(current, ATTACK_WINDOW, 'sources', {
          items: toSourceItems(context),
          selected: toSelected(context.intent.attackSourceId),
        }),
      (current: Hud) =>
        patchHudWidget(current, ATTACK_WINDOW, 'targets', {
          items: toTargetItems(context),
          selected: toSelected(context.intent.attackTargetId),
        }),
    ],
    (current, patch) => patch(current),
    hud,
  );
