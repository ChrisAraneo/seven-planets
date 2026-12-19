import '@/stores';

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import {
  addHud,
  computeFrame,
  type Hud,
  type HudWidget,
  TEXT_BOLT,
  TEXT_HEART,
} from '@chris.araneo/cassette-canvas';
import {
  AI_PLANET_NAMES,
  BUILD_ORDER,
  createPool,
  type GameState,
  getGameStateLastValue,
  type Planet,
  type Player,
  setPlanetLayout,
} from '@seven-planets/game';
import {
  filter,
  flatMap,
  forEach,
  has,
  map,
  range,
  sortBy,
  uniq,
} from 'lodash-es';
import { match } from 'ts-pattern';
import { beforeAll, describe, expect, it } from 'vitest';

import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PLANET_RADIUS,
  SPRITE_SIZE,
} from '@/render/constants';
import { syncHud } from '@/render/hud/sync';
import { GLYPH_LABEL } from '@/render/labels';
import {
  computePlanetLayout,
  createScene,
  type LabelPlacement,
  syncScenePlanets,
  toPlanetLabelPlacements,
} from '@/render/scene';
import { createGameHud } from '@/render/theme';
import type { HudContext, IntentSnapshot } from '@/render/types';
import { useIntentStore, useUiStore, useUnlocksStore } from '@/stores';

const MAX_ASCII = 126;
const FIRST_DRAWABLE = 0x20;
const LAST_DRAWABLE = 0x7e;
const BOARD = { top: 32, left: 0, bottom: 196, right: 316 } as const;
const HUMAN = 0;
const RIVAL = 1;
const MIN_LIST_ITEMS = 2;
const LIB_DIRS = ['libs/game/src', 'libs/effects/src'];
const TROOP_COUNTS = [1, 99, 1234];
const TROOP_TAIL = new RegExp(
  String.raw`(^| )TRP \d+( TRUCE)?( ${TEXT_HEART})?$`,
  'u',
);
const PREFIX_LENGTH = 4;

/** A suffix must be whole or absent, never cut. */
const isTruncatedTail = (line: string): boolean =>
  line.includes('TRUC.') || line.endsWith('TR.');

const toPrefixes = (names: readonly string[], length: number): string[] =>
  uniq(map(names, (name) => name.slice(0, length).toLowerCase()));

const toChars = (text: string): string[] => text.match(/[\s\S]/gu) ?? [];

/** Every character the library's font can actually draw. */
export const isDrawableText = (text: string): boolean =>
  toChars(text).every((char) => {
    const code = char.codePointAt(0) ?? 0;

    return (
      (code >= FIRST_DRAWABLE && code <= LAST_DRAWABLE) ||
      char === TEXT_BOLT ||
      char === TEXT_HEART
    );
  });

const toContext = (overrides: Partial<HudContext> = {}): HudContext => ({
  state: getGameStateLastValue(),
  modal: null,
  isConfirmingNewGame: false,
  difficulty: 'normal',
  unlocked: useUnlocksStore().unlocked,
  isFastMode: false,
  intent: useIntentStore().snapshot(),
  ...overrides,
});

const LOUD_LOG = [
  {
    message:
      '\u2699\uFE0F Archon Tessala produces 2\u26CF\uFE0F 1\uD83D\uDC8E 3\u26A1',
    cssClass: 'sys',
  },
  {
    message:
      '\uD83D\uDCA5 Battle for Kaitain: attack 14 vs defense 10 \u2014 You WINS! Losses: You -1\uD83E\uDE96',
    cssClass: 'war',
  },
  {
    message: '\uD83C\uDFF4 You conquered Kaitain \u2014 3\uD83E\uDE96 hold it',
    cssClass: 'war',
  },
  {
    message: '\uD83C\uDFD7\uFE0F Duke Atreon builds Mine \u2014 L2',
    cssClass: 'build',
  },
  {
    message: '\uD83D\uDD01 Trade accepted \u2014 \u2B50 +1',
    cssClass: 'trade',
  },
];

const LOUD_STATUS = 'YOUR PICK \u2014 Terra Prime drafts card 1 of 2\u2026';

const toRichPlayers = (players: Player[]): Player[] =>
  map(players, (player) =>
    match(player.id)
      .with(HUMAN, () => ({
        ...player,
        hand: {
          ...player.hand,
          ORE: 5,
          CRYSTAL: 2,
          ENERGY: 1,
          SPICE: 1,
          RELIC: 1,
          RECRUIT: 1,
          ATTACK: 1,
          MOVE: 1,
          TRADE: 1,
          COUP: 1,
          STEAL_ACTION: 1,
          SKIP_ARMY: 1,
        },
      }))
      .with(RIVAL, () => ({
        ...player,
        hand: { ...player.hand, ATTACK: 1, RECRUIT: 1, MOVE: 1 },
      }))
      .otherwise(() => player),
  );

const toRichPlanets = (planets: Planet[]): Planet[] =>
  map(planets, (planet) =>
    match(planet.id)
      .with(HUMAN, () => ({
        ...planet,
        troops: 8,
        buildings: {
          ...planet.buildings,
          SILO: 1,
          BARRACKS: 1,
          SPACEPORT: 1,
          EMBASSY: 1,
        },
      }))
      .with(2, () => ({ ...planet, ownerId: RIVAL }))
      .with(3, () => ({ ...planet, ownerId: HUMAN }))
      .otherwise(() => planet),
  );

let base: GameState = getGameStateLastValue();

const toRichState = (overrides: Partial<GameState> = {}): GameState => ({
  ...base,
  status: LOUD_STATUS,
  log: LOUD_LOG,
  players: toRichPlayers(base.players),
  planets: toRichPlanets(base.planets),
  over: null,
  ...overrides,
});

const toIntent = (overrides: Partial<IntentSnapshot>): IntentSnapshot => ({
  ...useIntentStore().snapshot(),
  ...overrides,
});

const toDraftState = (): GameState => {
  const draft = toRichState({ turn: 40, phase: 'DRAFT' });

  return {
    ...draft,
    pool: createPool(draft),
    activeId: HUMAN,
    draftPlanetId: HUMAN,
    isAwaitingPick: true,
  };
};

interface Scenario {
  readonly name: string;
  readonly context: () => HudContext;
  readonly expectWindow: string;
}

const SCENARIOS: readonly Scenario[] = [
  {
    name: 'pre-game difficulty',
    expectWindow: 'difficulty',
    context: () => toContext({ state: toRichState(), difficulty: null }),
  },
  {
    name: 'draft',
    expectWindow: 'pool',
    context: () => toContext({ state: toDraftState() }),
  },
  {
    name: 'action',
    expectWindow: 'actions',
    context: () =>
      toContext({
        state: toRichState({ phase: 'ACTION', isAwaitingAction: true }),
      }),
  },
  {
    name: 'help',
    expectWindow: 'help',
    context: () => toContext({ state: toRichState(), modal: 'help' }),
  },
  {
    name: 'recruit',
    expectWindow: 'recruit',
    context: () => toContext({ state: toRichState(), modal: 'recruit' }),
  },
  {
    name: 'attack',
    expectWindow: 'attack',
    context: () =>
      toContext({
        state: toRichState(),
        modal: 'attack',
        intent: toIntent({
          attackSourceId: HUMAN,
          attackTargetId: RIVAL,
          attackTroops: 2,
        }),
      }),
  },
  {
    name: 'move',
    expectWindow: 'move',
    context: () =>
      toContext({
        state: toRichState(),
        modal: 'move',
        intent: toIntent({ moveFromId: HUMAN, moveToId: 3, moveTroops: 2 }),
      }),
  },
  {
    name: 'trade',
    expectWindow: 'trade',
    context: () =>
      toContext({
        state: toRichState(),
        modal: 'trade',
        intent: toIntent({
          tradePartnerId: RIVAL,
          tradeGive: { ORE: 2, CRYSTAL: 0, ENERGY: 0, SPICE: 0, RELIC: 0 },
          tradeGet: { ORE: 0, CRYSTAL: 1, ENERGY: 0, SPICE: 0, RELIC: 0 },
          note: 'ADJUST THE OFFER, THEN SEND IT',
        }),
      }),
  },
  {
    name: 'influence main',
    expectWindow: 'influence',
    context: () =>
      toContext({
        state: toRichState(),
        modal: 'influence',
        intent: toIntent({ influenceView: 'main', influenceCard: null }),
      }),
  },
  {
    name: 'influence coup',
    expectWindow: 'influence',
    context: () =>
      toContext({
        state: toRichState(),
        modal: 'influence',
        intent: toIntent({ influenceView: 'coup', influenceCard: 'COUP' }),
      }),
  },
  {
    name: 'influence steal',
    expectWindow: 'influence',
    context: () =>
      toContext({
        state: toRichState(),
        modal: 'influence',
        intent: toIntent({
          influenceView: 'steal',
          influenceCard: 'STEAL_ACTION',
        }),
      }),
  },
  {
    name: 'pending offer',
    expectWindow: 'offer',
    context: () =>
      toContext({
        state: toRichState({
          pendingOffer: {
            fromId: RIVAL,
            toId: HUMAN,
            gives: { ORE: 1, CRYSTAL: 1 },
            gets: { ENERGY: 1 },
          },
        }),
      }),
  },
  {
    name: 'game over',
    expectWindow: 'gameover',
    context: () => {
      const state = toRichState();

      return toContext({
        state: {
          ...state,
          over: { winner: state.players[RIVAL], reason: 'CONQUEST' },
        },
      });
    },
  },
];

interface Drawn {
  readonly where: string;
  readonly text: string;
}

const toWidgetTexts = (window: string, widget: HudWidget): Drawn[] =>
  match(widget)
    .with({ kind: 'LABEL' }, { kind: 'BUTTON' }, { kind: 'INPUT' }, (item) => [
      { where: `${window}.${item.id}`, text: item.text },
    ])
    .with({ kind: 'TABS' }, (tabs) =>
      map(tabs.tabs, (tab) => ({
        where: `${window}.${tabs.id}.${tab.id}`,
        text: tab.text,
      })),
    )
    .with({ kind: 'LIST' }, (list) =>
      flatMap(list.items, (item) => [
        ...map(item.lines, (line) => ({
          where: `${window}.${list.id}.${item.id}`,
          text: line,
        })),
        ...flatMap(item.widgets, (inner) =>
          match(inner)
            .with({ kind: 'LABEL' }, { kind: 'BUTTON' }, (drawn) => [
              {
                where: `${window}.${list.id}.${item.id}.${drawn.id}`,
                text: drawn.text,
              },
            ])
            .otherwise(() => []),
        ),
      ]),
    )
    .otherwise(() => []);

const toDrawnTexts = (hud: Hud): Drawn[] =>
  flatMap(hud.windows, (window) => [
    { where: `${window.id}.title`, text: window.title },
    ...flatMap(window.widgets, (widget) => toWidgetTexts(window.id, widget)),
  ]);

const compose = (context: HudContext): { hud: Hud; frame: number[] } => {
  const hud = syncHud(
    createGameHud({ width: LOGICAL_WIDTH, height: LOGICAL_HEIGHT }),
    context,
  );
  const frame = computeFrame(
    addHud(syncScenePlanets(createScene(), context.state), hud),
    SPRITE_SIZE,
    LOGICAL_WIDTH,
    LOGICAL_HEIGHT,
  );

  return { hud, frame: [...frame] };
};

const toBoardPixels = (frame: readonly number[]): number[] =>
  flatMap(range(BOARD.top, BOARD.bottom), (row) =>
    map(
      range(BOARD.left, BOARD.right),
      (column) => frame[row * LOGICAL_WIDTH + column],
    ),
  );

beforeAll(() => {
  setPlanetLayout(computePlanetLayout());
  useUiStore().chooseDifficulty('normal');
  base = getGameStateLastValue();
});

const lengthOf = (name: string, list: string): number => {
  const scenario = SCENARIOS.find((candidate) => candidate.name === name);
  const { hud } = compose((scenario ?? SCENARIOS[0]).context());
  const widget = hud.windows
    .find((window) => window.id === 'influence')
    ?.widgets.find((candidate) => candidate.id === list);

  return match(widget)
    .with({ kind: 'LIST' }, (found) => found.items.length)
    .otherwise(() => 0);
};

describe('drawable-text audit', () => {
  forEach(SCENARIOS, (scenario) =>
    describe(scenario.name, () => {
      it('draws only characters the font has, in every window', () => {
        const { hud } = compose(scenario.context());
        const drawn = toDrawnTexts(hud);
        const offenders = map(
          filter(drawn, ({ text }) => !isDrawableText(text)),
          ({ where, text }) => `${where}: ${JSON.stringify(text)}`,
        );

        expect(hud.windows.map((window) => window.id)).toContain(
          scenario.expectWindow,
        );
        expect(drawn.length).toBeGreaterThan(MIN_LIST_ITEMS);
        expect(offenders).toEqual([]);
      });

      it('composes a full frame with a drawn board', () => {
        const { frame } = compose(scenario.context());

        expect(frame).toHaveLength(LOGICAL_WIDTH * LOGICAL_HEIGHT);
        expect(uniq(toBoardPixels(frame)).length).toBeGreaterThan(1);
      });
    }),
  );

  it('keeps the influence lists from collapsing to the fallback row', () => {
    expect(lengthOf('influence main', 'cards')).toBeGreaterThanOrEqual(
      MIN_LIST_ITEMS,
    );
    expect(lengthOf('influence coup', 'targets')).toBeGreaterThanOrEqual(1);
    expect(lengthOf('influence steal', 'targets')).toBeGreaterThanOrEqual(1);
  });

  it('proves the audit can fail', () => {
    expect(isDrawableText('ABC 123 -+')).toBe(true);
    expect(isDrawableText(`2 ${TEXT_BOLT} ${TEXT_HEART}`)).toBe(true);
    expect(isDrawableText('Coup d\u2019\u00C9tat')).toBe(false);
    expect(isDrawableText('a \u2014 b')).toBe(false);
  });
});

const toLibFiles = (dir: string): string[] =>
  map(
    filter(
      readdirSync(resolve(process.cwd(), dir), { recursive: true }).map(String),
      (file) =>
        file.endsWith('.ts') &&
        !file.includes('__tests__') &&
        !file.endsWith('.spec.ts'),
    ),
    (file) => join(dir, file),
  );

const stripComments = (source: string): string =>
  source
    .replaceAll(/\/\*[\s\S]*?\*\//gu, '')
    .replaceAll(/(?<head>^|[^:])\/\/.*$/gmu, '$<head>');

describe('glyph inventory (static)', () => {
  it('maps every non-ascii code point in the engine sources', () => {
    const files = flatMap(LIB_DIRS, toLibFiles);
    const offenders = flatMap(files, (file) =>
      map(
        filter(
          uniq(
            toChars(
              stripComments(readFileSync(resolve(process.cwd(), file), 'utf8')),
            ),
          ),
          (char) =>
            (char.codePointAt(0) ?? 0) > MAX_ASCII && !has(GLYPH_LABEL, char),
        ),
        (char) =>
          `U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase()} in ${relative(process.cwd(), resolve(process.cwd(), file))}`,
      ),
    );

    expect(files.length).toBeGreaterThan(MIN_LIST_ITEMS);
    expect(offenders).toEqual([]);
  });

  it('strips line comments without eating urls in strings', () => {
    expect(stripComments("const a = 'https://x.y'; // note \u00E9")).toBe(
      "const a = 'https://x.y'; ",
    );
  });
});

interface Box {
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
}

const toBox = (
  row: number,
  column: number,
  width: number,
  height: number,
): Box => ({
  top: row,
  left: column,
  bottom: row + height,
  right: column + width,
});

const isOverlapping = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const toPlacementBox = (placement: LabelPlacement): Box =>
  toBox(placement.row, placement.column, placement.width, placement.height);

const toSpriteBox = (planet: Planet): Box =>
  toBox(
    planet.y - PLANET_RADIUS,
    planet.x - PLANET_RADIUS,
    PLANET_RADIUS * 2,
    PLANET_RADIUS * 2,
  );

const toLabelProblems = (state: GameState): string[] => {
  const placements = toPlanetLabelPlacements(state);
  const boxes = map(placements, toPlacementBox);
  const sprites = map(state.planets, toSpriteBox);
  const pairs = flatMap(range(boxes.length), (a) =>
    map(range(a + 1, boxes.length), (b) => [a, b] as const),
  );

  return [
    ...(placements.length === state.planets.length
      ? []
      : [`expected ${state.planets.length} placements`]),
    ...map(
      filter(pairs, ([a, b]) => isOverlapping(boxes[a], boxes[b])),
      ([a, b]) => `labels ${a} and ${b} overlap`,
    ),
    ...flatMap(boxes, (box, index) =>
      map(
        filter(sprites, (sprite) => isOverlapping(box, sprite)),
        () => `label ${index} covers a planet`,
      ),
    ),
    ...flatMap(boxes, (box, index) =>
      match(
        box.top >= BOARD.top &&
          box.left >= BOARD.left &&
          box.bottom <= BOARD.bottom &&
          box.right <= BOARD.right,
      )
        .with(true, () => [])
        .otherwise(() => [`label ${index} leaves the board`]),
    ),
    ...flatMap(placements, (placement) =>
      match(isTruncatedTail(placement.lines[0].text))
        .with(false, () => [])
        .otherwise(() => [
          `planet ${placement.planetId} line 1 draws a cut suffix: ${placement.lines[0].text}`,
        ]),
    ),
    ...flatMap(placements, (placement) =>
      match(TROOP_TAIL.test(placement.lines[0].text))
        .with(true, () => [])
        .otherwise(() => [
          `planet ${placement.planetId} line 1 lost its troop readout: ${placement.lines[0].text}`,
        ]),
    ),
  ];
};

const toStyledState = (
  names: readonly string[],
  troops: number,
  options: { isBuilt?: boolean; isTruce?: boolean; isPacifist?: boolean } = {},
): GameState => ({
  ...base,
  over: null,
  players: map(base.players, (player) => ({
    ...player,
    hasPacifistStatus: options.isPacifist === true,
  })),
  planets: map(base.planets, (planet, index) => ({
    ...planet,
    name: names[index % names.length],
    troops,
    protectedUntil: options.isTruce === true ? base.turn + 3 : 0,
    buildings:
      options.isBuilt === true
        ? Object.fromEntries(map(BUILD_ORDER, (building) => [building, 3]))
        : planet.buildings,
  })),
});

const LONGEST_NAMES = sortBy(
  [...AI_PLANET_NAMES, 'Terra Prime'],
  (name) => -name.length,
);

describe('label collisions', () => {
  it('pins the 4-character name floor: unique prefixes, no shorter', () => {
    const names = [...AI_PLANET_NAMES, 'Terra Prime'];

    expect(toPrefixes(names, PREFIX_LENGTH)).toHaveLength(names.length);
    expect(toPrefixes(names, PREFIX_LENGTH - 1).length).toBeLessThan(
      names.length,
    );
  });

  it('detects a cut suffix', () => {
    expect(isTruncatedTail('Giedi. TRP 99 TRUC.')).toBe(true);
    expect(isTruncatedTail('Giedi. TRP 1234 TR.')).toBe(true);
    expect(isTruncatedTail('Giedi. TRP 99 TRUCE')).toBe(false);
    expect(isTruncatedTail('TRP 1234')).toBe(false);
  });

  it('keeps seven labels disjoint on a fresh game', () => {
    expect(toLabelProblems(base)).toEqual([]);
  });

  it('keeps them disjoint late in the game with the longest names', () => {
    expect(
      toLabelProblems(
        toStyledState(LONGEST_NAMES, 99, { isBuilt: true, isTruce: true }),
      ),
    ).toEqual([]);
  });

  it('keeps them disjoint with single-character names', () => {
    expect(
      toLabelProblems(toStyledState(['A', 'B', 'C', 'D', 'E', 'F', 'G'], 1)),
    ).toEqual([]);
  });

  it('keeps them disjoint with four-digit troop counts', () => {
    expect(
      toLabelProblems(toStyledState(LONGEST_NAMES, 1234, { isBuilt: true })),
    ).toEqual([]);
  });

  it('keeps the troop readout whole in the worst combined case', () => {
    const state = toStyledState(LONGEST_NAMES, 1234, {
      isBuilt: true,
      isTruce: true,
      isPacifist: true,
    });
    const lines = map(
      toPlanetLabelPlacements(state),
      (placement) => placement.lines[0].text,
    );

    expect(lines).toHaveLength(state.planets.length);
    forEach(lines, (line) => {
      expect(line).toMatch(TROOP_TAIL);
      expect(isTruncatedTail(line)).toBe(false);
    });
    expect(toLabelProblems(state)).toEqual([]);
  });

  it('sweeps every name rotation at three troop counts', () => {
    const problems = flatMap(range(AI_PLANET_NAMES.length), (rotation) =>
      flatMap(TROOP_COUNTS, (troops) =>
        map(
          toLabelProblems(
            toStyledState(
              [
                ...AI_PLANET_NAMES.slice(rotation),
                ...AI_PLANET_NAMES.slice(0, rotation),
              ],
              troops,
            ),
          ),
          (problem) => `rotation ${rotation}, ${troops} troops: ${problem}`,
        ),
      ),
    );

    expect(problems).toEqual([]);
  });
});
