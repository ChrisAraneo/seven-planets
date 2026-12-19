import '@/stores';

import {
  computeTextAdvance,
  type Hud,
  type HudWidget,
  type HudWindow,
  type HudWindowSettings,
  isPixel,
  TRANSPARENT,
} from '@chris.araneo/cassette-canvas';
import {
  createInitialGameState,
  createPool,
  type GameState,
  getGameStateLastValue,
  setGameState,
  startGame,
} from '@seven-planets/game';
import { filter, flatMap, forEach, keys, map, uniq } from 'lodash-es';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PLANET_RADIUS,
  SPRITE_SIZE,
} from '@/render/constants';
import {
  ACTION_REASON,
  LOG_COLOR,
  toAscii,
  toAsciiProse,
  toFittedText,
  toWrappedLines,
} from '@/render/labels';
import {
  COLOR_CYAN,
  COLOR_ICE,
  PALETTE_COLORS,
  toPaletteColor,
} from '@/render/palette';
import { computePlanetLayout, toAnimText } from '@/render/scene';
import { toPlanetSprite } from '@/render/sprites';
import { createGameHud } from '@/render/theme';
import type { HudContext } from '@/render/types';
import { useIntentStore, useUiStore, useUnlocksStore } from '@/stores';

import { buildActionsWindow } from '../render/hud/actions';
import { buildCommandersWindow } from '../render/hud/commanders';
import { buildCommsWindow } from '../render/hud/comms';
import { buildHandWindow } from '../render/hud/hand';
import { buildHeaderWindow } from '../render/hud/header';
import { buildAttackWindow } from '../render/hud/modals/attack';
import { buildConfirmWindow } from '../render/hud/modals/confirm';
import { buildDifficultyWindow } from '../render/hud/modals/difficulty';
import { buildGameOverWindow } from '../render/hud/modals/game-over';
import { buildHelpWindow } from '../render/hud/modals/help';
import { buildInfluenceWindow } from '../render/hud/modals/influence';
import { buildMoveWindow } from '../render/hud/modals/move';
import { buildOfferWindow } from '../render/hud/modals/offer';
import { buildRecruitWindow } from '../render/hud/modals/recruit';
import { buildTradeWindow } from '../render/hud/modals/trade';
import { buildPoolWindow } from '../render/hud/pool';
import { routeHudActions } from '../render/hud/route';
import { syncHud, toOpenWindowIds } from '../render/hud/sync';

const CONTENT_INSET = 8;
const BUTTON_SLACK = 7;
const MAX_POOL_LINE = 164;
const HUMAN_END = 'end';

const toContext = (overrides: Partial<HudContext> = {}): HudContext => ({
  state: getGameStateLastValue(),
  modal: useUiStore().modal,
  isConfirmingNewGame: false,
  difficulty: useUiStore().difficulty,
  unlocked: useUnlocksStore().unlocked,
  isFastMode: false,
  intent: useIntentStore().snapshot(),
  ...overrides,
});

const toHud = (): Hud =>
  createGameHud({ width: LOGICAL_WIDTH, height: LOGICAL_HEIGHT });

const toDraftState = (turn: number): GameState => {
  const base = {
    ...createInitialGameState(),
    turn,
    phase: 'DRAFT' as const,
    over: null,
  };

  return {
    ...base,
    pool: createPool(base),
    activeId: 0,
    draftPlanetId: 0,
    isAwaitingPick: true,
  };
};

const freshState = (): void => {
  setGameState(createInitialGameState());
};

interface Expected {
  readonly build: (context: HudContext) => HudWindowSettings;
  readonly id: string;
  readonly title: string;
  readonly row: number;
  readonly column: number;
  readonly width: number;
  readonly height: number;
}

const MODAL = { row: 40, column: 74, width: 332, height: 190 };

const INVENTORY: readonly Expected[] = [
  {
    build: buildHeaderWindow,
    id: 'header',
    title: 'SEVEN PLANETS',
    row: 0,
    column: 0,
    width: 480,
    height: 32,
  },
  {
    build: buildCommandersWindow,
    id: 'commanders',
    title: 'COMMANDERS',
    row: 34,
    column: 318,
    width: 162,
    height: 130,
  },
  {
    build: buildHandWindow,
    id: 'hand',
    title: 'YOUR HAND',
    row: 198,
    column: 0,
    width: 196,
    height: 72,
  },
  {
    build: buildActionsWindow,
    id: 'actions',
    title: 'ACTIONS',
    row: 198,
    column: 198,
    width: 118,
    height: 72,
  },
  {
    build: buildPoolWindow,
    id: 'pool',
    title: 'DRAFT POOL',
    row: 36,
    column: 40,
    width: 232,
    height: 130,
  },
  {
    build: buildDifficultyWindow,
    id: 'difficulty',
    title: 'CHOOSE DIFFICULTY',
    ...MODAL,
  },
  { build: buildGameOverWindow, id: 'gameover', title: 'GAME OVER', ...MODAL },
  { build: buildHelpWindow, id: 'help', title: 'RULES', ...MODAL },
  {
    build: buildConfirmWindow,
    id: 'confirm',
    title: 'NEW GAME?',
    row: 100,
    column: 140,
    width: 200,
    height: 80,
  },
  { build: buildRecruitWindow, id: 'recruit', title: 'RECRUIT', ...MODAL },
  { build: buildAttackWindow, id: 'attack', title: 'LAUNCH ATTACK', ...MODAL },
  { build: buildMoveWindow, id: 'move', title: 'REDEPLOY', ...MODAL },
  { build: buildTradeWindow, id: 'trade', title: 'TRADE', ...MODAL },
  {
    build: buildInfluenceWindow,
    id: 'influence',
    title: 'INFLUENCE',
    ...MODAL,
  },
  {
    build: buildOfferWindow,
    id: 'offer',
    title: 'INCOMING OFFER',
    row: 70,
    column: 90,
    width: 300,
    height: 150,
  },
];

const withText = (
  widget: HudWidget,
  check: (value: {
    id: string;
    text: string;
    width: number;
    column: number;
  }) => void,
): void =>
  check({
    id: widget.id,
    text: 'text' in widget ? widget.text : '',
    width: 'width' in widget ? widget.width : 0,
    column: 'column' in widget ? widget.column : 0,
  });

const toTexts = (
  widgets: readonly HudWidget[],
  kind: 'BUTTON' | 'LABEL',
): HudWidget[] => filter(widgets, (widget) => widget.kind === kind);

describe('palette', () => {
  it('maps hex colors to the nearest base color', () => {
    expect(toPaletteColor('#3df0ff')).toBe(COLOR_CYAN);
    expect(toPaletteColor('#3cf1fe')).toBe(COLOR_CYAN);
    expect(toPaletteColor('nonsense')).toBe(COLOR_ICE);
  });

  it('has 16 #rrggbb colors', () => {
    expect(PALETTE_COLORS).toHaveLength(16);
    forEach(PALETTE_COLORS, (color) =>
      expect(color).toMatch(/^#[\da-f]{6}$/iu),
    );
  });
});

describe('scene and sprites', () => {
  it('lays seven planets inside the board band', () => {
    const layout = computePlanetLayout();

    expect(layout).toHaveLength(7);
    forEach(layout, ({ x, y }) => {
      expect(x).toBeGreaterThanOrEqual(PLANET_RADIUS);
      expect(x).toBeLessThanOrEqual(LOGICAL_WIDTH - PLANET_RADIUS);
      expect(y).toBeGreaterThanOrEqual(32);
      expect(y).toBeLessThanOrEqual(196);
    });
  });

  it('builds 16 planet sprites of valid pixels', () => {
    forEach(
      Array.from({ length: 16 }, (_, index) => index),
      (style) => {
        const sprite = toPlanetSprite(style);

        expect(sprite).toHaveLength(SPRITE_SIZE ** 2);
        forEach(sprite, (pixel) =>
          expect(pixel === TRANSPARENT || isPixel(pixel)).toBe(true),
        );
      },
    );
  });
});

describe('labels', () => {
  it('fits text to a pixel width', () => {
    expect(
      computeTextAdvance(toFittedText('A'.repeat(100), 60)),
    ).toBeLessThanOrEqual(60);
  });

  it('keys LOG_COLOR by the css classes the engine emits', () => {
    freshState();
    startGame();
    const emitted = uniq(map(getGameStateLastValue().log, 'cssClass'));

    expect(keys(LOG_COLOR)).toEqual(
      expect.arrayContaining(['sys', 'build', 'war', 'trade', 'win']),
    );
    forEach(keys(LOG_COLOR), (key) => expect(key.startsWith('l-')).toBe(false));
    forEach(emitted, (cssClass) => expect(keys(LOG_COLOR)).toContain(cssClass));
  });

  it('uses token forms for the action buttons', () => {
    freshState();
    const texts = map(
      toTexts(buildActionsWindow(toContext()).widgets ?? [], 'BUTTON'),
      (widget) => ('text' in widget ? widget.text : ''),
    );

    forEach(['RCT', 'ATK', 'MOV', 'TRD'], (token) =>
      expect(texts.some((text) => text.startsWith(token))).toBe(true),
    );
    forEach(['RECRUIT', 'ATTACK'], (word) =>
      expect(texts.some((text) => text.startsWith(word))).toBe(false),
    );
  });
});

describe('window builders', () => {
  beforeEach(() => {
    freshState();
    startGame();
  });

  forEach(INVENTORY, (expected) =>
    describe(expected.id, () => {
      it('matches the inventory table', () => {
        const window = expected.build(toContext());

        expect(window.id).toBe(expected.id);
        expect(window.title).toBe(expected.title);
        expect(window.row).toBe(expected.row);
        expect(window.column).toBe(expected.column);
        expect(window.width).toBe(expected.width);
        expect(window.height).toBe(expected.height);
      });

      it('has unique widget ids', () => {
        const ids = map(expected.build(toContext()).widgets ?? [], 'id');

        expect(uniq(ids)).toHaveLength(ids.length);
      });

      it('keeps button and label text inside its box', () => {
        const window = expected.build(toContext());
        const widgets = window.widgets ?? [];

        forEach(toTexts(widgets, 'BUTTON'), (widget) =>
          withText(widget, (button) =>
            expect(
              computeTextAdvance(button.text),
              `${expected.id}.${button.id}`,
            ).toBeLessThanOrEqual(button.width - BUTTON_SLACK),
          ),
        );
        forEach(toTexts(widgets, 'LABEL'), (widget) =>
          withText(widget, (label) =>
            expect(
              computeTextAdvance(label.text) - 1,
              `${expected.id}.${label.id}`,
            ).toBeLessThanOrEqual(window.width - CONTENT_INSET - label.column),
          ),
        );
      });
    }),
  );
});

describe('syncHud', () => {
  beforeEach(() => {
    freshState();
  });

  it('shows difficulty until a level is chosen', () => {
    const open = toOpenWindowIds(
      syncHud(toHud(), toContext({ difficulty: null })),
    );
    const chosen = toOpenWindowIds(
      syncHud(toHud(), toContext({ difficulty: 'normal' })),
    );

    expect(open).toContain('difficulty');
    expect(chosen).not.toContain('difficulty');
  });

  it('shows the pool only in the DRAFT phase', () => {
    const state = getGameStateLastValue();
    const draft = toOpenWindowIds(
      syncHud(
        toHud(),
        toContext({
          difficulty: 'normal',
          state: { ...state, phase: 'DRAFT', over: null },
        }),
      ),
    );
    const action = toOpenWindowIds(
      syncHud(
        toHud(),
        toContext({
          difficulty: 'normal',
          state: { ...state, phase: 'ACTION', over: null },
        }),
      ),
    );

    expect(draft).toContain('pool');
    expect(action).not.toContain('pool');
  });

  it('keeps the pool line within 164 px', () => {
    const state = toDraftState(40);
    const hud = syncHud(
      toHud(),
      toContext({
        difficulty: 'normal',
        state: { ...state, phase: 'DRAFT', over: null },
      }),
    );
    const pool: HudWindow | undefined = hud.windows.find(
      (window) => window.id === 'pool',
    );
    const lists = filter(
      pool?.widgets ?? [],
      (widget) => widget.kind === 'LIST',
    );

    const items = flatMap(lists, (list) => ('items' in list ? list.items : []));

    expect(items.length).toBeGreaterThan(0);
    forEach(items, (item) =>
      forEach(item.lines, (line) =>
        expect(computeTextAdvance(line)).toBeLessThanOrEqual(MAX_POOL_LINE),
      ),
    );
  });
});

const toActionState = (isAwaitingAction = true): GameState => ({
  ...getGameStateLastValue(),
  phase: 'ACTION',
  cursor: {
    phase: 'ACTION',
    seatQueue: [0, 1, 2, 3, 4, 5, 6],
    seatIdx: 0,
  },
  activeId: 0,
  isAwaitingPick: false,
  isAwaitingAction,
  over: null,
});

const CLICK_ATTACK = {
  kind: 'CLICK',
  window: 'actions',
  widget: 'attack',
  value: '',
} as const;

const CLICK_END = {
  kind: 'CLICK',
  window: 'actions',
  widget: HUMAN_END,
  value: '',
} as const;

const toSeatIdx = (): number => {
  const { cursor } = getGameStateLastValue();

  return cursor.phase === 'ACTION' ? cursor.seatIdx : -1;
};

describe('routeHudActions', () => {
  beforeEach(() => {
    freshState();
    startGame();
    useIntentStore().setNote('');
    useUiStore().closeModal();
  });

  it('rejects an unavailable action with its reason', () => {
    const state = toActionState();

    setGameState(state);
    routeHudActions([CLICK_ATTACK], toContext({ state, difficulty: 'normal' }));

    expect(useUiStore().modal).toBeNull();
    expect(useIntentStore().note).toBe(ACTION_REASON.attack);
  });

  it('drops background clicks while a modal-class window is on screen', () => {
    const state = toActionState();
    const blocked: Partial<HudContext>[] = [
      { difficulty: null },
      { difficulty: 'normal', modal: 'help' },
      { difficulty: 'normal', isConfirmingNewGame: true },
      {
        difficulty: 'normal',
        state: { ...state, over: { winner: null, reason: 'ELIMINATED' } },
      },
    ];

    setGameState(state);
    forEach(blocked, (overrides) => {
      useIntentStore().setNote('');
      routeHudActions([CLICK_ATTACK], toContext({ state, ...overrides }));

      expect(useIntentStore().note).toBe('');
      expect(useUiStore().modal).toBeNull();
    });

    routeHudActions(
      [CLICK_ATTACK],
      toContext({ state, difficulty: 'normal', modal: null }),
    );

    expect(useIntentStore().note).toBe(ACTION_REASON.attack);
  });

  it('end turn advances the action seat only on the human turn', () => {
    const state = toActionState();

    setGameState(state);
    const before = toSeatIdx();
    routeHudActions([CLICK_END], toContext({ state, difficulty: 'normal' }));

    expect(before).toBe(0);
    expect(toSeatIdx()).toBe(before + 1);

    const idle = toActionState(false);

    setGameState(idle);
    routeHudActions(
      [CLICK_END],
      toContext({ state: idle, difficulty: 'normal' }),
    );

    expect(toSeatIdx()).toBe(0);
  });

  it('selecting a pool row writes a note', () => {
    const state = toDraftState(40);

    setGameState(state);
    routeHudActions(
      [{ kind: 'SELECT', window: 'pool', widget: 'cards', value: '0' }],
      toContext({ state, difficulty: 'normal' }),
    );

    expect(useIntentStore().note.length).toBeGreaterThan(0);
  });
});

describe('text helpers', () => {
  it('maps glyphs to spaced ascii and keeps case', () => {
    expect(toAsciiProse('2⛏️ 1💎 3⚡')).toBe('2 ORE 1 CRY 3 ⚡');
    expect(toAsciiProse('−1⚔️')).toBe('-1 ATK');
    expect(toAsciiProse('…')).toBe('...');
    expect(toAsciiProse("Coup d'État")).toContain('Coup');
    expect(toAscii('+1💎/lvl')).toBe('+1 CRY/LVL');
  });

  it('draws a steal as a loss, never as a gain', () => {
    expect(toAnimText({ type: 'text', t0: 0, dur: 1, txt: '−1⚔️' })).toBe(
      '-1 ATK',
    );
    expect(toAnimText({ type: 'text', t0: 0, dur: 1, txt: '+3🪖' })).toBe(
      '+3 TRP',
    );
    expect(toAnimText({ type: 'text', t0: 0, dur: 1 })).toBe('');
  });

  it('caps wrapped lines and cuts the last kept line', () => {
    const text = 'WORD '.repeat(60).trim();
    const lines = toWrappedLines(text, 100, 3);

    expect(toWrappedLines(text, 100).length).toBeGreaterThan(3);
    expect(lines).toHaveLength(3);
    expect(lines.at(-1)?.endsWith('.')).toBe(true);
    forEach(lines, (line) =>
      expect(computeTextAdvance(line)).toBeLessThanOrEqual(100),
    );
  });
});

const COMMS_LINE_LIMIT = 136;

const toLogEntry = (message: string, cssClass: string) => ({
  message,
  cssClass,
});

describe('comms lines', () => {
  it('keeps every line within what the library does not cut', () => {
    const state = {
      ...toActionState(),
      log: [
        toLogEntry(
          '\uD83C\uDFD7\uFE0F Duke Atreon builds Mine \u2014 L2',
          'build',
        ),
        toLogEntry(
          'Battle for Kaitain: attack 14 vs defense 10 \u2014 You WINS! Losses: You -1\uD83E\uDE96',
          'war',
        ),
        toLogEntry(
          'WIN by conquering every other player. Research technology to unlock higher levels',
          'sys',
        ),
      ],
    };
    const window = buildCommsWindow(toContext({ state }));
    const lists = filter(
      window.widgets ?? [],
      (widget) => widget.kind === 'LIST',
    );
    const lines = flatMap(lists, (list) =>
      flatMap('items' in list ? list.items : [], (item) => item.lines),
    );

    expect(lines.length).toBeGreaterThanOrEqual(state.log.length);
    forEach(lines, (line) =>
      expect(computeTextAdvance(line), line).toBeLessThanOrEqual(
        COMMS_LINE_LIMIT,
      ),
    );
    expect(lines.join(' ')).toContain('Mine - L2');
  });
});
