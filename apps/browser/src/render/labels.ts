import {
  computeTextAdvance,
  TEXT_BOLT,
  TEXT_HEART,
} from '@chris.araneo/cassette-canvas';
import type {
  BuildingType,
  CardType,
  Cost,
  InfluenceType,
} from '@seven-planets/game';
import { findLast, get, map, range, reduce, toPairs } from 'lodash-es';
import { match } from 'ts-pattern';

import { chain } from '@/utils/chain';

import {
  COLOR_GOLD,
  COLOR_GREEN,
  COLOR_ORANGE,
  COLOR_RED,
  COLOR_SKY,
} from './palette';

const TOKEN_LENGTH = 3;
const ELLIPSIS = '.';

export const CARD_LABEL: Record<CardType | InfluenceType, string> = {
  ORE: 'ORE',
  CRYSTAL: 'CRY',
  ENERGY: TEXT_BOLT,
  SPICE: 'SPC',
  RELIC: 'RLC',
  RECRUIT: 'RCT',
  ATTACK: 'ATK',
  MOVE: 'MOV',
  TRADE: 'TRD',
  SKIP_ARMY: 'SKIP TRP',
  SKIP_PLANETS: 'SKIP PLN',
  SKIP_INFLUENCE: 'SKIP INF',
  SKIP_TECH: 'SKIP TEC',
  STEAL_ACTION: 'STEAL',
  COUP: 'COUP',
  PEACE: 'TRUCE',
};

export const BUILDING_LABEL: Record<BuildingType, string> = {
  MINE: 'MIN',
  EXTRACTOR: 'EXT',
  SOLAR: 'SOL',
  HARVESTER: 'HRV',
  BARRACKS: 'BAR',
  SHIELD: 'SHD',
  SILO: 'SIL',
  SPACEPORT: 'SPT',
  EMBASSY: 'EMB',
  LAB: 'LAB',
  SINGULARITY: 'SNG',
};

export const STAT_LABEL = {
  troops: 'TRP',
  planets: 'PLN',
  tech: 'TEC',
  buildings: 'BLD',
  influence: 'INF',
  truce: 'TRUCE',
  pacifist: TEXT_HEART,
  skipped: 'SKIP',
  human: '*',
  locked: 'LOCKED',
} as const;

/** Log line tint, keyed by the `cssClass` the engine emits. */
export const LOG_COLOR: Record<string, number> = {
  sys: COLOR_SKY,
  build: COLOR_GREEN,
  war: COLOR_RED,
  trade: COLOR_GOLD,
  win: COLOR_ORANGE,
  DRAFT: COLOR_SKY,
};

export type ActionKey =
  | 'recruit'
  | 'attack'
  | 'move'
  | 'trade'
  | 'influence'
  | 'end';

/** Why an action button is unavailable — the old tooltip, shortened. */
export const ACTION_REASON: Record<ActionKey, string> = {
  recruit: 'NEEDS A BARRACKS',
  attack: 'NEEDS A SILO WITH TROOPS',
  move: 'NEEDS A SPACEPORT',
  trade: 'NEEDS AN EMBASSY',
  influence: 'NO INFLUENCE CARDS IN HAND',
  end: 'NOT YOUR TURN',
};

const toFitLength = (text: string, maxWidth: number): number =>
  findLast(
    range(text.length + 1),
    (length) =>
      computeTextAdvance(`${text.slice(0, length)}${ELLIPSIS}`) <= maxWidth,
  ) ?? 0;

/** Cuts text to fit a pixel width, with a trailing '.' when cut. */
export const toFittedText = (text: string, maxWidth: number): string =>
  match(computeTextAdvance(text) <= maxWidth)
    .with(true, () => text)
    .otherwise(
      () =>
        `${text.slice(0, toFitLength(text, maxWidth)).trimEnd()}${ELLIPSIS}`,
    );

const toCostToken = (type: string): string =>
  get(CARD_LABEL, type, type.slice(0, TOKEN_LENGTH));

/** '2 ORE 1 CRY' */
export const toCostLabelAscii = (cost: Cost): string =>
  map(toPairs(cost), ([type, amount]) => `${amount} ${toCostToken(type)}`).join(
    ' ',
  );

const toSpacedToken = (token: string): string => ` ${token}`;

/**
 * Every non-ASCII code point the engine's strings contain. A glyph that stands
 * for a unit or an amount becomes a spaced word token; a purely decorative
 * line-leading glyph is dropped. The troop glyph is both the Recruit card icon
 * and the troop unit; troops wins on a six-to-two count of engine uses. The two
 * sites where it prefixes a line meaning the Recruit card rather than a troop
 * count, and so reads as TRP, are get-milestone-logs.ts:24 and
 * execute-recruit.ts:45. One table cannot tell them apart, because the key is
 * the character and not its position. Tokens take a leading space only.
 */
export const GLYPH_LABEL: Record<string, string> = {
  '\u26CF': toSpacedToken(CARD_LABEL.ORE),
  '\u{1F48E}': toSpacedToken(CARD_LABEL.CRYSTAL),
  '\u26A1': toSpacedToken(CARD_LABEL.ENERGY),
  '\u2728': toSpacedToken(CARD_LABEL.SPICE),
  '\u{1F52E}': toSpacedToken(CARD_LABEL.RELIC),
  '\u{1FA96}': toSpacedToken(STAT_LABEL.troops),
  '\u2694': toSpacedToken(CARD_LABEL.ATTACK),
  '\u{1F6F8}': toSpacedToken(CARD_LABEL.MOVE),
  '\u{1F501}': toSpacedToken(CARD_LABEL.TRADE),
  '\u2B50': toSpacedToken(STAT_LABEL.influence),
  '\u2692': toSpacedToken(BUILDING_LABEL.MINE),
  '\u{1F4A0}': toSpacedToken(BUILDING_LABEL.EXTRACTOR),
  '\u{1F506}': toSpacedToken(BUILDING_LABEL.SOLAR),
  '\u{1F3DC}': toSpacedToken(BUILDING_LABEL.HARVESTER),
  '\u{1F396}': toSpacedToken(BUILDING_LABEL.BARRACKS),
  '\u{1F6E1}': toSpacedToken(BUILDING_LABEL.SHIELD),
  '\u{1F680}': toSpacedToken(BUILDING_LABEL.SILO),
  '\u{1F6F0}': toSpacedToken(BUILDING_LABEL.SPACEPORT),
  '\u{1F91D}': toSpacedToken(BUILDING_LABEL.EMBASSY),
  '\u{1F52C}': toSpacedToken(BUILDING_LABEL.LAB),
  '\u{1F300}': toSpacedToken(BUILDING_LABEL.SINGULARITY),
  '\u{1F54A}': toSpacedToken(STAT_LABEL.truce),
  '\u262E': toSpacedToken(STAT_LABEL.pacifist),
  '\u2014': '-',
  '\u2013': '-',
  '\u00B7': '-',
  '\u00D7': 'X',
  '\u2192': '->',
  '\u2265': '>=',
  '\u221E': 'ALL',
  '\u2191': '+',
  '\u00C9': 'E',
  '\u2026': '...',
  '\u2212': '-',
  '\u{1F525}': '',
  '\u{1F9F8}': '',
  '\u{1F331}': '',
  '\u{1F5A4}': '',
  '\u{1F451}': '',
  '\u{1F3AD}': '',
  '\u{1F4F0}': '',
  '\u{1F9EA}': '',
  '\u{1F575}': '',
  '\u2753': '',
  '\u2699': '',
  '\u{1F3D7}': '',
  '\u{1F3F4}': '',
  '\u2620': '',
  '\u23ED': '',
  '\u{1F4A5}': '',
  '\u{1F4B0}': '',
  '\u{1F4E1}': '',
  '\u{1F0CF}': '',
  '\uFE0F': '',
};

const UNRENDERABLE = new RegExp(
  String.raw`[^\u0020-\u007E${TEXT_BOLT}${TEXT_HEART}]`,
  'gu',
);
const SPACE_RUN = /\s+/gu;

const toDrawable = (text: string): string =>
  reduce(
    toPairs(GLYPH_LABEL),
    (result, [glyph, label]) => result.replaceAll(glyph, label),
    text,
  )
    .replaceAll(UNRENDERABLE, '')
    .replaceAll(SPACE_RUN, ' ')
    .trim();

/** Table first, then a strip as a backstop; the case is left alone. */
export const toAsciiProse = (text: string): string => toDrawable(text);

/** Same as `toAsciiProse`, upper-cased for label surfaces. */
export const toAscii = (text: string): string => toDrawable(text).toUpperCase();

const appendWord = (
  lines: readonly string[],
  word: string,
  maxWidth: number,
): string[] => {
  const tail = lines.at(-1) ?? '';
  const candidate = match(tail)
    .with('', () => word)
    .otherwise(() => `${tail} ${word}`);

  return match(computeTextAdvance(candidate) <= maxWidth)
    .with(true, () => [...lines.slice(0, -1), candidate])
    .otherwise(() => [...lines, word]);
};

const toAllLines = (text: string, maxWidth: number): string[] =>
  text
    .split(' ')
    .reduce((lines: string[], word) => appendWord(lines, word, maxWidth), ['']);

/**
 * Greedy word wrap by measured pixel width. With `maxLines`, the result is
 * capped and the last kept line is cut with a trailing '.'.
 */
export const toWrappedLines = (
  text: string,
  maxWidth: number,
  maxLines = Number.POSITIVE_INFINITY,
): string[] =>
  chain(toAllLines(text, maxWidth))
    .thru((lines) =>
      match(lines.length > maxLines)
        .with(false, () => lines)
        .otherwise(() => [
          ...lines.slice(0, maxLines - 1),
          toFittedText(lines.slice(maxLines - 1).join(' '), maxWidth),
        ]),
    )
    .value();
