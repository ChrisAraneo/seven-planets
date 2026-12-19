import {
  type Hud,
  type HudWindowSettings,
  patchHudWidget,
  patchHudWindow,
} from '@chris.araneo/cassette-canvas';
import {
  computeTotalTroops,
  type GameOver,
  type GameState,
  getBuildingCount,
} from '@seven-planets/game';
import { filter, reduce } from 'lodash-es';
import { match } from 'ts-pattern';

import { STAT_LABEL, toFittedText } from '@/render/labels';
import { COLOR_GREEN, COLOR_RED } from '@/render/palette';
import type { HudContext, WindowBuilder, WindowSync } from '@/render/types';
import { nullish } from '@/utils/p';

export const GAME_OVER_WINDOW = 'gameover';

const TEXT_WIDTH = 322;

const isHumanWin = (over: GameOver | null): boolean =>
  match(over)
    .with(nullish, () => false)
    .otherwise((gameOver) => gameOver.winner?.isHuman === true);

const toTitle = (over: GameOver | null): string =>
  match(over)
    .with(nullish, () => '')
    .with({ reason: 'CONQUEST' }, () =>
      match(isHumanWin(over))
        .with(true, () => 'GALACTIC EMPEROR')
        .otherwise(() => 'DEFEAT'),
    )
    .otherwise(() => 'HOMEWORLD LOST');

const toSub = (over: GameOver | null): string =>
  match(over)
    .with(nullish, () => '')
    .with({ reason: 'CONQUEST' }, (gameOver) =>
      match(isHumanWin(over))
        .with(true, () => 'ALL SEVEN PLANETS KNEEL BEFORE TERRA PRIME.')
        .otherwise(
          () =>
            `${(gameOver.winner?.name ?? '').toUpperCase()} HAS CONQUERED THE GALAXY.`,
        ),
    )
    .otherwise(() => 'YOUR LAST PLANET HAS FALLEN TO ENEMY ROCKETS.');

const toTexts = (state: GameState): Record<string, string> => {
  const human = state.players[0];
  const planets = filter(
    state.planets,
    (planet) => planet.ownerId === human.id,
  );

  return {
    title: toTitle(state.over),
    sub: toFittedText(toSub(state.over), TEXT_WIDTH),
    stats1: `TURNS PLAYED ${state.turn}   ${STAT_LABEL.planets} HELD ${planets.length}`,
    stats2: `${STAT_LABEL.buildings} ${getBuildingCount(state, human)}   ${STAT_LABEL.troops} ${computeTotalTroops(state, human)}`,
  };
};

const toColor = (context: HudContext): number =>
  match(isHumanWin(context.state.over))
    .with(true, () => COLOR_GREEN)
    .otherwise(() => COLOR_RED);

export const buildGameOverWindow: WindowBuilder = (
  context,
): HudWindowSettings => {
  const texts = toTexts(context.state);

  return {
    id: GAME_OVER_WINDOW,
    title: 'GAME OVER',
    row: 40,
    column: 74,
    width: 332,
    height: 190,
    color: toColor(context),
    closable: false,
    widgets: [
      {
        kind: 'LABEL',
        id: 'title',
        page: '',
        row: 2,
        column: 0,
        text: texts.title,
      },
      {
        kind: 'LABEL',
        id: 'sub',
        page: '',
        row: 18,
        column: 0,
        text: texts.sub,
      },
      {
        kind: 'LABEL',
        id: 'stats1',
        page: '',
        row: 34,
        column: 0,
        text: texts.stats1,
      },
      {
        kind: 'LABEL',
        id: 'stats2',
        page: '',
        row: 47,
        column: 0,
        text: texts.stats2,
      },
      {
        kind: 'BUTTON',
        id: 'again',
        page: '',
        row: 64,
        column: 0,
        width: 110,
        text: 'PLAY AGAIN',
      },
    ],
  };
};

export const syncGameOverWindow: WindowSync = (hud, context): Hud =>
  reduce(
    toTexts(context.state),
    (current, text, widget) =>
      patchHudWidget(current, GAME_OVER_WINDOW, widget, { text }),
    patchHudWindow(hud, GAME_OVER_WINDOW, { color: toColor(context) }),
  );
