import {
  type Overlay,
  type Sprite,
  toOverlay,
  toPixel,
  toSprite,
  TRANSPARENT,
} from '@chris.araneo/cassette-canvas';
import { PLANET_STYLES } from '@seven-planets/game';
import { fromPairs, map, memoize, range, round, times } from 'lodash-es';
import { match } from 'ts-pattern';

import { chain } from '@/utils/chain';

import { PLANET_RADIUS, SPRITE_SIZE } from './constants';
import {
  COLOR_GOLD,
  COLOR_GREEN,
  COLOR_ICE,
  COLOR_MOSS,
  COLOR_ORANGE,
  COLOR_RED,
  COLOR_SAND,
  COLOR_SKY,
  COLOR_SPACE,
  COLOR_VIOLET,
  toPaletteColor,
} from './palette';

type DiscMask = 'SOLID' | 'BANDED' | 'SPOTTED' | 'CRATERED' | 'RINGED';

interface Blob {
  readonly row: number;
  readonly column: number;
  readonly radius: number;
}

const CENTER = (SPRITE_SIZE - 1) / 2;
const BODY_RADIUS = SPRITE_SIZE / 2 - 0.2;
const RING_BODY_RADIUS = 5.5;
const RING_WIDTH = 7.5;
const RING_HEIGHT = 2.5;
const BAND_PERIOD = 4;
const BRIGHT_LIMIT = 0.55;
const LIGHT_LIMIT = 0.15;
const MID_LIMIT = -0.35;
const LIGHT_DIRECTION_X = 0.5;
const LIGHT_DIRECTION_Y = 0.7;

const SPOTS: readonly Blob[] = [
  { row: 5, column: 5, radius: 2.2 },
  { row: 10, column: 9, radius: 2.6 },
  { row: 6, column: 11, radius: 1.6 },
];
const CRATERS: readonly Blob[] = [
  { row: 5, column: 9, radius: 1.5 },
  { row: 10, column: 5, radius: 1.8 },
  { row: 9, column: 11, radius: 1.2 },
];

const toRows = (fill: (row: number, column: number) => string): string[] =>
  times(SPRITE_SIZE, (row) =>
    times(SPRITE_SIZE, (column) => fill(row, column)).join(''),
  );

const toDistance = (row: number, column: number): number =>
  Math.hypot(row - CENTER, column - CENTER);

const isInBlob = (blobs: readonly Blob[], row: number, column: number) =>
  blobs.some(
    (blob) => Math.hypot(row - blob.row, column - blob.column) <= blob.radius,
  );

const toShade = (row: number, column: number, radius: number): string =>
  chain(
    (-(column - CENTER) * LIGHT_DIRECTION_X -
      (row - CENTER) * LIGHT_DIRECTION_Y) /
      radius,
  )
    .thru((light) =>
      match(light)
        .when(
          (value) => value > BRIGHT_LIMIT,
          () => 'h',
        )
        .when(
          (value) => value > LIGHT_LIMIT,
          () => 'l',
        )
        .when(
          (value) => value > MID_LIMIT,
          () => 'm',
        )
        .otherwise(() => 'd'),
    )
    .value();

const toFeature = (
  mask: DiscMask,
  row: number,
  column: number,
  shade: string,
): string =>
  match(mask)
    .with('BANDED', () =>
      match(row % BAND_PERIOD === 1 && shade !== 'd')
        .with(true, () => 'f')
        .otherwise(() => shade),
    )
    .with('SPOTTED', () =>
      match(isInBlob(SPOTS, row, column) && shade !== 'd')
        .with(true, () => 'f')
        .otherwise(() => shade),
    )
    .with('CRATERED', () =>
      match(isInBlob(CRATERS, row, column))
        .with(true, () => 'd')
        .otherwise(() => shade),
    )
    .otherwise(() => shade);

const toRingEllipse = (row: number, column: number): number =>
  ((column - CENTER) / RING_WIDTH) ** 2 + ((row - CENTER) / RING_HEIGHT) ** 2;

const toRingedCell = (row: number, column: number): string =>
  match({
    isBody: toDistance(row, column) <= RING_BODY_RADIUS,
    isRing:
      toRingEllipse(row, column) <= 1 && toRingEllipse(row, column) >= 0.5,
    isFront: row >= CENTER,
  })
    .with({ isBody: true, isRing: true, isFront: true }, () => 'f')
    .with({ isBody: true }, () => toShade(row, column, RING_BODY_RADIUS))
    .with({ isRing: true }, () => 'f')
    .otherwise(() => '.');

const toDiscCell = (mask: DiscMask, row: number, column: number): string =>
  match(mask)
    .with('RINGED', () => toRingedCell(row, column))
    .otherwise(() =>
      match(toDistance(row, column) <= BODY_RADIUS)
        .with(false, () => '.')
        .otherwise(() =>
          toFeature(mask, row, column, toShade(row, column, BODY_RADIUS)),
        ),
    );

/** The five shared disc masks as 16-row text art. */
export const DISC_MASKS: Record<DiscMask, string[]> = {
  SOLID: toRows((row, column) => toDiscCell('SOLID', row, column)),
  BANDED: toRows((row, column) => toDiscCell('BANDED', row, column)),
  SPOTTED: toRows((row, column) => toDiscCell('SPOTTED', row, column)),
  CRATERED: toRows((row, column) => toDiscCell('CRATERED', row, column)),
  RINGED: toRows((row, column) => toDiscCell('RINGED', row, column)),
};

const toMask = (feature: string): DiscMask =>
  match(feature)
    .returnType<DiscMask>()
    .with('continents', 'city', 'lava', 'forest', 'toxic', () => 'SPOTTED')
    .with('desert', 'storm', 'bands', 'ocean', () => 'BANDED')
    .with('moon', 'radiation', () => 'CRATERED')
    .with('rings', () => 'RINGED')
    .otherwise(() => 'SOLID');

const toFeatureColor = (feature: string, light: number): number =>
  match(feature)
    .with('continents', 'forest', () => COLOR_MOSS)
    .with('desert', 'bands', () => COLOR_SAND)
    .with('lava', () => COLOR_RED)
    .with('ice', 'ocean', 'crystal', () => COLOR_SKY)
    .with('toxic', 'radiation', () => COLOR_GREEN)
    .with('city', () => COLOR_GOLD)
    .with('nebula', 'void', 'storm', () => COLOR_VIOLET)
    .otherwise(() => light);

const buildPlanetSprite = (styleIndex: number): Sprite =>
  chain(PLANET_STYLES[styleIndex % PLANET_STYLES.length])
    .thru((style) => ({
      style,
      light: toPaletteColor(style.light),
      dark: toPaletteColor(style.dark),
    }))
    .thru(({ style, light, dark }) =>
      toSprite(DISC_MASKS[toMask(style.feature)], {
        '.': TRANSPARENT,
        d: toPixel(dark, 3),
        m: toPixel(dark, 5),
        l: toPixel(light, 4),
        h: toPixel(light, 6),
        f: toPixel(toFeatureColor(style.feature, light), 4),
      }),
    )
    .value();

/** A 16x16 planet sprite for a `PLANET_STYLES` index. */
export const toPlanetSprite: (styleIndex: number) => Sprite =
  memoize(buildPlanetSprite);

const BLACK_HOLE_BODY = 5.5;
const BLACK_HOLE_RIM = 6.8;
const SMEAR_RADIUS = 1.8;

const toBlackHoleCell = (frame: number, row: number, column: number) =>
  chain(frame % 2)
    .thru((side) => ({
      distance: toDistance(row, column),
      shift: (side * 2 - 1) * 1.5,
      isBright: (column - CENTER) * (side * 2 - 1) > 0,
    }))
    .thru(({ distance, shift, isBright }) =>
      match({
        isBody: distance <= BLACK_HOLE_BODY,
        isRim: distance <= BLACK_HOLE_RIM,
        isSmear:
          ((column - CENTER - shift) / RING_WIDTH) ** 2 +
            ((row - CENTER) / SMEAR_RADIUS) ** 2 <=
          1,
        isBright,
      })
        .with({ isBody: true }, () => 'k')
        .with({ isRim: true }, () => 'g')
        .with({ isSmear: true, isBright: true }, () => 'O')
        .with({ isSmear: true }, () => 'o')
        .otherwise(() => '.'),
    )
    .value();

/** Two animation frames of a black hole (replaces a SINGULARITY level 3 planet). */
export const toBlackHoleSprite = (frame: number): Sprite =>
  toSprite(
    toRows((row, column) => toBlackHoleCell(frame, row, column)),
    {
      '.': TRANSPARENT,
      k: toPixel(COLOR_SPACE, 0),
      g: toPixel(COLOR_GOLD, 6),
      o: toPixel(COLOR_ORANGE, 4),
      O: toPixel(COLOR_GOLD, 6),
    },
  );

type StarPoint = readonly [row: number, column: number, shade: number];

const STAR_VARIANTS: readonly (readonly StarPoint[])[] = [
  [
    [2, 3, 7],
    [7, 12, 5],
    [12, 6, 3],
  ],
  [
    [1, 10, 5],
    [5, 2, 7],
    [9, 8, 3],
    [13, 13, 5],
  ],
  [
    [3, 7, 3],
    [4, 14, 7],
    [8, 1, 5],
    [11, 10, 7],
    [14, 4, 3],
  ],
  [
    [0, 5, 5],
    [4, 11, 3],
    [7, 3, 7],
    [10, 14, 5],
    [12, 8, 7],
    [15, 1, 3],
  ],
];

const SHADE_CHARS = ['0', '1', '2', '3', '4', '5', '6', '7'];

const toStarVariant = (variant: number): Sprite =>
  chain(STAR_VARIANTS[variant % STAR_VARIANTS.length])
    .thru((points) =>
      fromPairs(
        map(points, ([row, column, shade]) => [
          `${row},${column}`,
          SHADE_CHARS[shade],
        ]),
      ),
    )
    .thru((lookup) =>
      toSprite(
        toRows((row, column) => lookup[`${row},${column}`] ?? '.'),
        fromPairs(
          map(SHADE_CHARS, (char, shade) => [char, toPixel(COLOR_ICE, shade)]),
        ),
      ),
    )
    .value();

/** Four 16x16 star sprites with 3 to 6 pixels each. */
export const toStarSprite: (variant: number) => Sprite = memoize(toStarVariant);

const OCTANT_ANGLE = Math.PI / 4;
const HULL_TAIL = -1;
const HULL_NOSE = 4;
const FLAME_TAIL = -4;

type Cell = [key: string, char: string];

const toRocketCells = (octant: number): Cell[] =>
  chain({
    dx: Math.cos(octant * OCTANT_ANGLE),
    dy: Math.sin(octant * OCTANT_ANGLE),
  })
    .thru(({ dx, dy }) => {
      const at = (along: number, side: number, char: string): Cell => [
        `${round(CENTER + 0.5 + dy * along + dx * side)},${round(CENTER + 0.5 + dx * along - dy * side)}`,
        char,
      ];

      return [
        ...range(FLAME_TAIL, HULL_TAIL).map((along) => at(along, 0, 'f')),
        ...range(HULL_TAIL, HULL_NOSE + 1).map((along) => at(along, 0, 'x')),
        at(HULL_TAIL, 1, 'x'),
        at(HULL_TAIL, -1, 'x'),
        at(0, 1, 'x'),
        at(0, -1, 'x'),
      ];
    })
    .value();

const toRocketPixels = (octant: number): Record<string, string> =>
  fromPairs(toRocketCells(octant));

const buildRocketSprite = (octant: number): Sprite =>
  chain(toRocketPixels(octant))
    .thru((lookup) =>
      toSprite(
        toRows((row, column) => lookup[`${row},${column}`] ?? '.'),
        {
          '.': TRANSPARENT,
          x: toPixel(COLOR_ICE, 7),
          f: toPixel(COLOR_ORANGE, 6),
        },
      ),
    )
    .value();

/** An 8-direction ship pointing along `octant * 45` degrees (0 = right). */
export const toRocketSprite: (octant: number) => Sprite =
  memoize(buildRocketSprite);

interface BoomSpec {
  readonly core: number;
  readonly inner: number;
  readonly outer: number;
  readonly isChecker: boolean;
}

const BOOM_SPECS: readonly BoomSpec[] = [
  { core: 1.8, inner: 1.8, outer: 3, isChecker: false },
  { core: 2.5, inner: 2.5, outer: 5, isChecker: false },
  { core: 0, inner: 4.5, outer: 6.2, isChecker: false },
  { core: 0, inner: 6, outer: 7.5, isChecker: true },
];

const toBoomCell = (spec: BoomSpec, row: number, column: number): string =>
  chain(toDistance(row, column))
    .thru((distance) =>
      match({
        isCore: distance <= spec.core,
        isRing: distance > spec.inner && distance <= spec.outer,
        isHole: spec.isChecker && (row + column) % 2 === 0,
      })
        .with({ isCore: true }, () => 'g')
        .with({ isRing: true, isHole: true }, () => '.')
        .with({ isRing: true }, () => 'o')
        .otherwise(() => '.'),
    )
    .value();

/** Four explosion frames, from a bright core to a thin ring. */
export const BOOM_FRAMES: readonly Sprite[] = map(BOOM_SPECS, (spec) =>
  toSprite(
    toRows((row, column) => toBoomCell(spec, row, column)),
    {
      '.': TRANSPARENT,
      g: toPixel(COLOR_GOLD, 7),
      o: toPixel(COLOR_ORANGE, 5),
    },
  ),
);

/** A single orange pixel used as the trail behind rockets. */
export const SPARK_SPRITE: Sprite = toSprite(
  toRows((row, column) =>
    match(row === Math.ceil(CENTER) && column === Math.ceil(CENTER))
      .with(true, () => 'o')
      .otherwise(() => '.'),
  ),
  { '.': TRANSPARENT, o: toPixel(COLOR_ORANGE, 6) },
);

const RING_MARGIN_X = 8;
const RING_MARGIN_Y = 6;

const toRingCell = (
  width: number,
  height: number,
  row: number,
  column: number,
): string =>
  chain({ x: column + 0.5 - width / 2, y: row + 0.5 - height / 2 })
    .thru(({ x, y }) => ({
      outer: (x / (width / 2)) ** 2 + (y / (height / 2)) ** 2,
      inner: (x / (width / 2 - 1)) ** 2 + (y / (height / 2 - 1)) ** 2,
    }))
    .thru(({ outer, inner }) =>
      match(outer <= 1 && inner > 1)
        .with(true, () => 'o')
        .otherwise(() => '.'),
    )
    .value();

const buildRingOverlay = (color: number, shade: number): Overlay =>
  chain({
    width: 2 * PLANET_RADIUS + RING_MARGIN_X,
    height: 2 * PLANET_RADIUS + RING_MARGIN_Y,
  })
    .thru(({ width, height }) =>
      toOverlay(
        times(height, (row) =>
          times(width, (column) => toRingCell(width, height, row, column)).join(
            '',
          ),
        ),
        { o: toPixel(color, shade) },
      ),
    )
    .value();

/** A one-pixel ellipse ring around a planet, memoized by color and shade. */
export const toRingOverlay: (color: number, shade: number) => Overlay = memoize(
  buildRingOverlay,
  (color, shade) => `${color}-${shade}`,
);
