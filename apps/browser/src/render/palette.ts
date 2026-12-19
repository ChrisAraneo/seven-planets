import type { PaletteColors } from '@chris.araneo/cassette-canvas';
import { map, minBy, range } from 'lodash-es';
import { match } from 'ts-pattern';

import { chain } from '@/utils/chain';

export const PALETTE_COLORS = [
  '#05070f',
  '#3df0ff',
  '#ff9e3d',
  '#ffd23d',
  '#7dff8a',
  '#ff5470',
  '#c77dff',
  '#8fb4e8',
  '#cfe3ff',
  '#5a7bad',
  '#c98f5a',
  '#7fd9ff',
  '#2e8f4f',
  '#8a4416',
  '#6da2ff',
  '#6c7a96',
] as const satisfies PaletteColors;

export const COLOR_SPACE = 0;
export const COLOR_CYAN = 1;
export const COLOR_ORANGE = 2;
export const COLOR_GOLD = 3;
export const COLOR_GREEN = 4;
export const COLOR_RED = 5;
export const COLOR_VIOLET = 6;
export const COLOR_STEEL = 7;
export const COLOR_ICE = 8;
export const COLOR_DIM = 9;
export const COLOR_ORE = 10;
export const COLOR_SKY = 11;
export const COLOR_MOSS = 12;
export const COLOR_SAND = 13;
export const COLOR_AZURE = 14;
export const COLOR_SLATE = 15;

type Rgb = readonly [number, number, number];

const HEX_RADIX = 16;
const HEX_PATTERN =
  /^#?(?<red>[0-9a-f]{2})(?<green>[0-9a-f]{2})(?<blue>[0-9a-f]{2})$/iu;

const toRgb = (hex: string): Rgb | null =>
  match(HEX_PATTERN.exec(hex.trim()))
    .with(null, () => null)
    .otherwise(
      ({ groups }): Rgb => [
        Number.parseInt(groups?.red ?? '0', HEX_RADIX),
        Number.parseInt(groups?.green ?? '0', HEX_RADIX),
        Number.parseInt(groups?.blue ?? '0', HEX_RADIX),
      ],
    );

const PALETTE_RGB: readonly Rgb[] = map(
  PALETTE_COLORS,
  (color): Rgb => toRgb(color) ?? [0, 0, 0],
);

const toDistance = (first: Rgb, second: Rgb): number =>
  chain(range(first.length))
    .map((channel) => ((first[channel] ?? 0) - (second[channel] ?? 0)) ** 2)
    .sum()
    .value();

const toNearestIndex = (rgb: Rgb): number =>
  minBy(range(PALETTE_RGB.length), (index) =>
    toDistance(rgb, PALETTE_RGB[index] ?? [0, 0, 0]),
  ) ?? COLOR_ICE;

/** Nearest base color to any `#rrggbb` from the game's data. */
export const toPaletteColor = (hex: string): number =>
  match(toRgb(hex))
    .with(null, () => COLOR_ICE)
    .otherwise(toNearestIndex);
