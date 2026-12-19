// @vitest-environment node
import '@/stores';

import {
  type EffectEvent,
  type GameState,
  getGameState,
  simulateGame,
} from '@seven-planets/game';
import { filter, flatMap, has, map, times, uniq } from 'lodash-es';
import { match } from 'ts-pattern';
import { describe, expect, it } from 'vitest';

import { GLYPH_LABEL } from '@/render/labels';

const MAX_ASCII = 126;
const RUNS = 3;
const TIMEOUT = 180_000;

const toFloatText = (event: EffectEvent): string[] =>
  match(event)
    .with({ kind: 'floatText' }, ({ text }) => [text])
    .with({ kind: 'rocket' }, () => [])
    .with({ kind: 'boom' }, () => [])
    .exhaustive();

const toStrings = (state: GameState): string[] => [
  state.status,
  ...map(state.log, 'message'),
  ...flatMap(state.effects, toFloatText),
];

const toUnknownGlyphs = (text: string): string[] =>
  filter(
    text.match(/[\s\S]/gu) ?? [],
    (char) => (char.codePointAt(0) ?? 0) > MAX_ASCII && !has(GLYPH_LABEL, char),
  );

describe('runtime glyph inventory', () => {
  it(
    'only ever emits ascii or glyphs that GLYPH_LABEL maps',
    async () => {
      const seen: string[] = [];
      const floats: string[] = [];
      const subscription = getGameState().subscribe((state) => {
        seen.push(...toStrings(state));
        floats.push(...flatMap(state.effects, toFloatText));
      });

      await times(RUNS).reduce(
        (previous: Promise<unknown>) => previous.then(() => simulateGame()),
        Promise.resolve(),
      );
      subscription.unsubscribe();

      const offenders = uniq(
        flatMap(seen, (text) =>
          map(
            toUnknownGlyphs(text),
            (glyph) =>
              `U+${(glyph.codePointAt(0) ?? 0).toString(16).toUpperCase()} in ${JSON.stringify(text)}`,
          ),
        ),
      );

      expect(seen.length).toBeGreaterThan(0);
      expect(floats.length).toBeGreaterThan(0);
      expect(offenders).toEqual([]);
    },
    TIMEOUT,
  );
});
