import {
  addHud,
  type Display,
  drawScreen,
  handleHud,
  type Hud,
  type HudEvent,
  type Screen,
  tryCreateDisplay,
} from '@chris.araneo/cassette-canvas';
import {
  getGameState,
  getGameStateLastValue,
  setPlanetLayout,
} from '@seven-planets/game';
import { assign, forEach, noop, remove } from 'lodash-es';
import type { Subscription } from 'rxjs';
import { match } from 'ts-pattern';
import { watch } from 'vue';

import {
  useEffectsStore,
  useIntentStore,
  useUiStore,
  useUnlocksStore,
} from '@/stores';
import { chain } from '@/utils/chain';
import { nonNullable, nullish } from '@/utils/p';

import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PIXEL_SIZE,
  SPRITE_SIZE,
  TARGET_FPS,
} from './constants';
import {
  DIFFICULTY_WINDOW,
  toFirstUnlockedDifficultyRow,
} from './hud/modals/difficulty';
import { routeEscape, routeHudActions } from './hud/route';
import { syncHud, toOpenWindowIds } from './hud/sync';
import { attachInput } from './input';
import { PALETTE_COLORS } from './palette';
import {
  animateScene,
  computePlanetLayout,
  createScene,
  syncSceneAnims,
  syncScenePlanets,
} from './scene';
import { createGameHud } from './theme';
import type { HudContext } from './types';

const WEBGL_MISSING =
  '[seven-planets] WebGL unavailable — the game cannot be rendered. A privacy extension or browser setting may be blocking WebGL.';

interface RenderState {
  canvas: HTMLCanvasElement | null;
  display: Display | null;
  screen: Screen;
  hud: Hud;
  subscription: Subscription | null;
  frame: number;
  detachInput: (() => void) | null;
  stoppers: (() => void)[];
}

const RENDER_STATE: RenderState = {
  canvas: null,
  display: null,
  screen: createScene(),
  hud: createGameHud({ width: LOGICAL_WIDTH, height: LOGICAL_HEIGHT }),
  subscription: null,
  frame: 0,
  detachInput: null,
  stoppers: [],
};

const buildContext = (): HudContext =>
  chain({
    ui: useUiStore(),
    intent: useIntentStore(),
    unlocks: useUnlocksStore(),
    effects: useEffectsStore(),
  })
    .thru(({ ui, intent, unlocks, effects }) => ({
      state: getGameStateLastValue(),
      modal: ui.modal,
      isConfirmingNewGame: intent.isConfirmingNewGame,
      difficulty: ui.difficulty,
      unlocked: unlocks.unlocked,
      isFastMode: effects.isFastMode,
      intent: intent.snapshot(),
    }))
    .value();

const toCssPoint = (
  canvas: HTMLCanvasElement,
  row: number,
  column: number,
): { x: number; y: number } =>
  chain(canvas.getBoundingClientRect())
    .thru((rect) =>
      match(rect.width > 0)
        .with(true, () => ({
          x: Math.round((column * rect.width) / LOGICAL_WIDTH),
          y: Math.round((row * rect.height) / LOGICAL_HEIGHT),
        }))
        .otherwise(() => ({
          x: column * PIXEL_SIZE,
          y: row * PIXEL_SIZE,
        })),
    )
    .value();

const publishStartButton = (
  canvas: HTMLCanvasElement,
  context: HudContext,
  ids: string[],
): void =>
  match(ids.includes(DIFFICULTY_WINDOW))
    .with(true, () =>
      chain(toFirstUnlockedDifficultyRow(context))
        .thru(({ row, column }) => toCssPoint(canvas, row, column))
        .tap(({ x, y }) => assign(canvas.dataset, { startButton: `${x},${y}` }))
        .thru(noop)
        .value(),
    )
    .otherwise(() =>
      noop(Reflect.deleteProperty(canvas.dataset, 'startButton')),
    );

const publishAttributes = (
  canvas: HTMLCanvasElement,
  context: HudContext,
  hud: Hud,
): void =>
  chain(toOpenWindowIds(hud))
    .tap((ids) => assign(canvas.dataset, { windowIds: ids.join(',') }))
    .tap(() => assign(canvas.dataset, { turn: String(context.state.turn) }))
    .tap(() =>
      assign(canvas.dataset, {
        phase: match(context.state.over)
          .with(nullish, () => context.state.phase)
          .otherwise(() => 'OVER'),
      }),
    )
    .tap(() =>
      canvas.setAttribute(
        'aria-label',
        `Seven Planets, turn ${context.state.turn}, ${context.state.phase.toLowerCase()} phase`,
      ),
    )
    .tap((ids) => publishStartButton(canvas, context, ids))
    .thru(noop)
    .value();

const refresh = (): void =>
  match(RENDER_STATE.canvas)
    .with(nullish, noop)
    .otherwise((canvas) =>
      chain(buildContext())
        .tap((context) =>
          assign(RENDER_STATE, {
            hud: syncHud(RENDER_STATE.hud, context),
            screen: syncScenePlanets(RENDER_STATE.screen, context.state),
          }),
        )
        .tap((context) => publishAttributes(canvas, context, RENDER_STATE.hud))
        .thru(noop)
        .value(),
    );

const onGameState = (): void =>
  chain(useIntentStore().setNote(''))
    .tap(() => refresh())
    .thru(noop)
    .value();

const onInput = (event: HudEvent): void =>
  match(event)
    .with({ kind: 'KEY', key: 'Escape' }, () => routeEscape())
    .otherwise(() =>
      chain(handleHud(RENDER_STATE.hud, event))
        .tap((change) => assign(RENDER_STATE, { hud: change.hud }))
        .tap((change) =>
          match(change.actions.length > 0)
            .with(true, () =>
              chain(routeHudActions(change.actions, buildContext()))
                .tap(() => refresh())
                .thru(noop)
                .value(),
            )
            .otherwise(noop),
        )
        .thru(noop)
        .value(),
    );

const renderFrame = (now: number): void =>
  chain(useEffectsStore().anims)
    .tap((anims) => remove(anims, (anim) => (now - anim.t0) / anim.dur >= 1))
    .thru((anims) =>
      syncSceneAnims(animateScene(RENDER_STATE.screen, now), anims, now),
    )
    .tap((screen) =>
      assign(RENDER_STATE, {
        screen,
        display: match(RENDER_STATE.display)
          .with(nullish, () => null)
          .otherwise((display) =>
            drawScreen(display, addHud(screen, RENDER_STATE.hud), now),
          ),
      }),
    )
    .thru(noop)
    .value();

const frame = (now: number): void =>
  chain(renderFrame(now))
    .tap(() => assign(RENDER_STATE, { frame: requestAnimationFrame(frame) }))
    .thru(noop)
    .value();

const startLoops = (canvas: HTMLCanvasElement): void =>
  chain(assign(RENDER_STATE, { canvas }))
    .tap(() =>
      assign(RENDER_STATE, {
        subscription: getGameState().subscribe(() => onGameState()),
        stoppers: [
          useUiStore().$subscribe(() => refresh(), { flush: 'sync' }),
          useIntentStore().$subscribe(() => refresh(), { flush: 'sync' }),
          useUnlocksStore().$subscribe(() => refresh(), { flush: 'sync' }),
          watch(
            () => useEffectsStore().isFastMode,
            () => refresh(),
            { flush: 'sync' },
          ),
        ],
        detachInput: attachInput(canvas, onInput),
      }),
    )
    .thru(noop)
    .value();

/** Creates the display, wires state, stores and input, and starts drawing. */
export const mountRenderer = (canvas: HTMLCanvasElement): void =>
  chain(assign(canvas, { width: CANVAS_WIDTH, height: CANVAS_HEIGHT }))
    .thru(() =>
      tryCreateDisplay(canvas, {
        colors: PALETTE_COLORS,
        pixelSize: PIXEL_SIZE,
        spriteSize: SPRITE_SIZE,
        fps: TARGET_FPS,
      }),
    )
    .tap((display) =>
      match(display)
        .with(nullish, () =>
          // eslint-disable-next-line no-console
          console.error(WEBGL_MISSING),
        )
        .otherwise(noop),
    )
    .tap(() => setPlanetLayout(computePlanetLayout()))
    .tap((display) =>
      assign(RENDER_STATE, {
        display: match(display)
          .with(nonNullable, (ready) => ready)
          .otherwise(() => null),
        screen: createScene(),
        hud: createGameHud({ width: LOGICAL_WIDTH, height: LOGICAL_HEIGHT }),
      }),
    )
    .tap(() => startLoops(canvas))
    .tap(() => refresh())
    .tap((display) =>
      match(display)
        .with(nonNullable, () =>
          assign(RENDER_STATE, { frame: requestAnimationFrame(frame) }),
        )
        .otherwise(noop),
    )
    .thru(noop)
    .value();

/** Stops the frame loop, the state subscription and the input handlers. */
export const unmountRenderer = (): void =>
  chain(cancelAnimationFrame(RENDER_STATE.frame))
    .tap(() => RENDER_STATE.subscription?.unsubscribe())
    .tap(() => forEach(RENDER_STATE.stoppers, (stop) => stop()))
    .tap(() => RENDER_STATE.detachInput?.())
    .tap(() =>
      assign(RENDER_STATE, {
        canvas: null,
        display: null,
        subscription: null,
        detachInput: null,
        stoppers: [],
      }),
    )
    .thru(noop)
    .value();
