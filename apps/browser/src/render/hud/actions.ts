import {
  type Hud,
  type HudButton,
  patchHudWidget,
} from '@chris.araneo/cassette-canvas';
import {
  computeRecruitableTroops,
  filterAlivePlayers,
  type GameState,
  getOwnedPlanets,
  hasActionCard,
  hasBuilding,
  INFLUENCE_TYPES,
  type Player,
} from '@seven-planets/game';
import { match } from 'ts-pattern';

import { type ActionKey, CARD_LABEL } from '../labels';
import { WINDOW_COLOR } from '../theme';
import type { WindowBuilder, WindowSync } from '../types';

export const ACTIONS_WINDOW = 'actions';

const NO_CARDS = 0;
const MIN_TROOPS = 1;
const MIN_PLAYERS = 2;
const MIN_PLANETS = 2;

interface ActionButton {
  readonly id: ActionKey;
  readonly label: string;
  readonly row: number;
  readonly column: number;
  readonly width: number;
}

const ACTION_BUTTONS: readonly ActionButton[] = [
  { id: 'recruit', label: CARD_LABEL.RECRUIT, row: 0, column: 0, width: 52 },
  { id: 'attack', label: CARD_LABEL.ATTACK, row: 0, column: 56, width: 52 },
  { id: 'move', label: CARD_LABEL.MOVE, row: 14, column: 0, width: 52 },
  { id: 'trade', label: CARD_LABEL.TRADE, row: 14, column: 56, width: 52 },
  { id: 'influence', label: 'INFLUENCE', row: 28, column: 0, width: 108 },
  { id: 'end', label: 'END TURN', row: 42, column: 0, width: 108 },
];

const toHeldInfluence = (human: Player): number =>
  INFLUENCE_TYPES.reduce((sum, type) => sum + human.hand[type], NO_CARDS);

/** Same predicates as the old action buttons' `disabled` bindings. */
export const toActionAvailability = (
  state: GameState,
): Record<ActionKey, boolean> => {
  const human = state.players[0];
  const isMyTurn = state.isAwaitingAction && !state.over;
  const owned = getOwnedPlanets(state, human);

  return {
    recruit:
      isMyTurn &&
      hasActionCard(human, 'RECRUIT') &&
      owned.some(
        (planet) =>
          planet.buildings.BARRACKS &&
          computeRecruitableTroops(planet, human.hand) >= MIN_TROOPS,
      ),
    attack:
      isMyTurn &&
      hasActionCard(human, 'ATTACK') &&
      owned.some((planet) => planet.buildings.SILO && planet.troops >= 1),
    move:
      isMyTurn &&
      hasActionCard(human, 'MOVE') &&
      owned.length >= MIN_PLANETS &&
      owned.some(
        (planet) => planet.buildings.SPACEPORT && planet.troops >= MIN_TROOPS,
      ),
    trade:
      isMyTurn &&
      hasActionCard(human, 'TRADE') &&
      hasBuilding(state, human, 'EMBASSY') &&
      filterAlivePlayers(state).length >= MIN_PLAYERS,
    influence: isMyTurn && toHeldInfluence(human) >= MIN_TROOPS,
    end: isMyTurn,
  };
};

const toCount = (state: GameState, id: ActionKey): number =>
  match(id)
    .with('recruit', () => state.players[0].hand.RECRUIT)
    .with('attack', () => state.players[0].hand.ATTACK)
    .with('move', () => state.players[0].hand.MOVE)
    .with('trade', () => state.players[0].hand.TRADE)
    .with('influence', () => toHeldInfluence(state.players[0]))
    .with('end', () => NO_CARDS)
    .exhaustive();

const toUsableText = (state: GameState, button: ActionButton): string =>
  match(button.id)
    .with('end', () => button.label)
    .otherwise((id) => `${button.label} ${toCount(state, id)}`);

const toButtonText = (
  state: GameState,
  button: ActionButton,
  isUsable: boolean,
): string =>
  match(isUsable)
    .with(true, () => toUsableText(state, button))
    .otherwise(() => `${button.label} --`);

const toButtonTexts = (state: GameState): [ActionButton, string][] =>
  ACTION_BUTTONS.map((button): [ActionButton, string] => [
    button,
    toButtonText(state, button, toActionAvailability(state)[button.id]),
  ]);

const toButton = ([button, text]: [ActionButton, string]): HudButton => ({
  kind: 'BUTTON',
  id: button.id,
  page: '',
  row: button.row,
  column: button.column,
  width: button.width,
  text,
});

export const buildActionsWindow: WindowBuilder = ({ state }) => ({
  id: ACTIONS_WINDOW,
  title: 'ACTIONS',
  row: 198,
  column: 198,
  width: 118,
  height: 72,
  color: WINDOW_COLOR[ACTIONS_WINDOW],
  closable: false,
  widgets: toButtonTexts(state).map((entry) => toButton(entry)),
});

export const syncActionsWindow: WindowSync = (hud, { state }): Hud =>
  toButtonTexts(state).reduce(
    (current, [button, text]) =>
      patchHudWidget(current, ACTIONS_WINDOW, button.id, { text }),
    hud,
  );
