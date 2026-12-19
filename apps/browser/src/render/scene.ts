import {
  addLight,
  addOverlay,
  addSprite,
  computeTextAdvance,
  createScreen,
  patchLight,
  patchOverlay,
  patchSprite,
  removeLight,
  removeOverlay,
  removeSprite,
  type Screen,
  TEXT_ASCENT,
  TEXT_HEART,
  TEXT_LINE_ROWS,
  type TextPixels,
  toPixel,
  toTextOverlay,
} from '@chris.araneo/cassette-canvas';
import type { Anim } from '@seven-planets/effects';
import {
  BUILD_ORDER,
  type GameState,
  getBuildingLevel,
  isUnderTruce,
  type Planet,
  type PlanetLayout,
  type Player,
} from '@seven-planets/game';
import {
  assign,
  clamp,
  difference,
  find,
  flatMap,
  map,
  noop,
  reduce,
  round,
  sortBy,
  times,
} from 'lodash-es';
import { tryCatch } from 'ramda';
import { match } from 'ts-pattern';

import { chain } from '@/utils/chain';

import {
  AMBIENT,
  BOARD_CENTER_COLUMN,
  BOARD_CENTER_ROW,
  BOARD_RADIUS_COLUMNS,
  BOARD_RADIUS_ROWS,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PLANET_RADIUS,
  SPRITE_SIZE,
} from './constants';
import {
  BUILDING_LABEL,
  STAT_LABEL,
  toAsciiProse,
  toFittedText,
} from './labels';
import { COLOR_ICE, COLOR_SPACE, toPaletteColor } from './palette';
import {
  BOOM_FRAMES,
  SPARK_SPRITE,
  toBlackHoleSprite,
  toPlanetSprite,
  toRingOverlay,
  toRocketSprite,
  toStarSprite,
} from './sprites';

const PLANET_COUNT = 7;
const STAR_COUNT = 40;
const STAR_VARIANT_COUNT = 4;
const STAR_SEED = 7919;
const LCG_MULTIPLIER = 1_664_525;
const LCG_INCREMENT = 1_013_904_223;
const LCG_MODULUS = 4_294_967_296;
const LCG_SHIFT = 65_536;
const TWINKLE_PERIOD = 250;
const PULSE_PERIOD = 300;
const BLACK_HOLE_PERIOD = 400;
const BLACK_HOLE_LEVEL = 3;
const LABEL_LINE_WIDTH = 90;
const MIN_LABEL_WIDTH = 60;
const LABEL_GAP = 2;
const MIN_NAME_WIDTH = 24;
const BOARD_BOX = { top: 34, left: 2, right: 316, bottom: 194 } as const;
const LABEL_ORDER = [0, 3, 4, 1, 6, 2, 5];
const CANDIDATE_COUNT = 8;
const RING_ROW_OFFSET = 11;
const RING_COLUMN_OFFSET = 12;
const RING_SHADE_BRIGHT = 7;
const RING_SHADE_DIM = 5;
const RING_SHADE_ALIVE = 6;
const RING_SHADE_DEAD = 3;
const TEXT_SHADE = 5;
const NAME_SHADE = 7;
const FULL_ANGLE = Math.PI * 2;
const SPARK_STEP = 0.06;
const SPARK_COUNT = 2;
const OCTANT_COUNT = 8;
const BOOM_RADIUS = 40;
const BOOM_INTENSITY = 16;
const TEXT_RISE_START = 20;
const TEXT_RISE_DISTANCE = 26;
const NEBULA_A = { radius: 220, intensity: 6 } as const;
const NEBULA_B = { radius: 200, intensity: 5 } as const;

const IS_BLACK_HOLE_FORCED = tryCatch(
  (): boolean =>
    localStorage.getItem('seven-planets:debug-black-holes') === 'true',
  (): boolean => false,
)();

interface SceneState {
  readonly activeRing: {
    planetId: number;
    color: number;
  } | null;
  readonly blackHoleIds: number[];
  readonly animSprites: string[];
  readonly animOverlays: string[];
  readonly animLights: string[];
  twinkleStep: number;
}

const SCENE_STATE: SceneState = {
  activeRing: null,
  blackHoleIds: [],
  animSprites: [],
  animOverlays: [],
  animLights: [],
  twinkleStep: 0,
};

const nextSeed = (seed: number): number =>
  (seed * LCG_MULTIPLIER + LCG_INCREMENT) % LCG_MODULUS;

const toRange = (seed: number, size: number): number =>
  Math.floor(seed / LCG_SHIFT) % size;

/**
 * Where the seven planets sit, in logical pixels. `x` is a COLUMN and `y` is a
 * ROW. Pass the result to `setPlanetLayout` so the engine and `libs/effects`
 * see the same coordinates the scene draws.
 */
export const computePlanetLayout = (): PlanetLayout[] =>
  times(PLANET_COUNT, (index) => ({
    angle: Math.PI / 2 + (index * FULL_ANGLE) / PLANET_COUNT,
  })).map(({ angle }) => ({
    x: round(BOARD_CENTER_COLUMN + Math.cos(angle) * BOARD_RADIUS_COLUMNS),
    y: round(BOARD_CENTER_ROW + Math.sin(angle) * BOARD_RADIUS_ROWS),
    r: PLANET_RADIUS,
  }));

interface StarSeed {
  readonly seed: number;
  readonly row: number;
  readonly column: number;
  readonly variant: number;
}

const toStarSeeds = (): StarSeed[] =>
  reduce(
    times(STAR_COUNT),
    (stars: StarSeed[]) =>
      chain(nextSeed(stars.at(-1)?.seed ?? STAR_SEED))
        .thru((rowSeed) => ({ rowSeed, columnSeed: nextSeed(rowSeed) }))
        .thru(({ rowSeed, columnSeed }) => ({
          rowSeed,
          columnSeed,
          variantSeed: nextSeed(columnSeed),
        }))
        .thru(({ rowSeed, columnSeed, variantSeed }) => [
          ...stars,
          {
            seed: variantSeed,
            row: toRange(rowSeed, LOGICAL_HEIGHT - SPRITE_SIZE),
            column: toRange(columnSeed, LOGICAL_WIDTH - SPRITE_SIZE),
            variant: toRange(variantSeed, STAR_VARIANT_COUNT),
          },
        ])
        .value(),
    [],
  );

const STARS: readonly StarSeed[] = toStarSeeds();

/** Background, ambient light, the starfield and two nebula lights. */
export const createScene = (): Screen =>
  chain(createScreen(toPixel(COLOR_SPACE, 4), AMBIENT))
    .thru((screen) =>
      reduce(
        STARS,
        (acc, star, index) =>
          addSprite(
            acc,
            `star-${index}`,
            toStarSprite(star.variant),
            star.row,
            star.column,
          ),
        screen,
      ),
    )
    .thru((screen) =>
      addLight(screen, 'nebula-a', {
        row: BOARD_CENTER_ROW,
        column: BOARD_CENTER_COLUMN,
        ...NEBULA_A,
      }),
    )
    .thru((screen) =>
      addLight(screen, 'nebula-b', {
        row: BOARD_CENTER_ROW,
        column: BOARD_CENTER_COLUMN,
        ...NEBULA_B,
      }),
    )
    .value();

const isBlackHole = (planet: Planet): boolean =>
  IS_BLACK_HOLE_FORCED ||
  getBuildingLevel(planet, 'SINGULARITY') >= BLACK_HOLE_LEVEL;

const TRUCE_SUFFIX = ` ${STAT_LABEL.truce}`;
const PACIFIST_SUFFIX = ` ${TEXT_HEART}`;

const toCountText = (planet: Planet): string => `TRP ${planet.troops}`;

const toTruceText = (planet: Planet): string =>
  `${toCountText(planet)}${match(isUnderTruce(planet))
    .with(true, () => TRUCE_SUFFIX)
    .otherwise(() => '')}`;

const toTroopsText = (planet: Planet, owner: Player): string =>
  `${toTruceText(planet)}${match(owner.hasPacifistStatus)
    .with(true, () => PACIFIST_SUFFIX)
    .otherwise(() => '')}`;

const toFits = (tail: string, maxWidth: number): boolean =>
  maxWidth - computeTextAdvance(` ${tail}`) >= MIN_NAME_WIDTH;

/** Count first, then a 4-character name, then truce, then the vow. */
const toFittingTail = (
  planet: Planet,
  owner: Player,
  maxWidth: number,
): string =>
  find(
    [toTroopsText(planet, owner), toTruceText(planet), toCountText(planet)],
    (candidate) => toFits(candidate, maxWidth),
  ) ?? toCountText(planet);

const toBuildingText = (planet: Planet, maxWidth: number): string =>
  chain(BUILD_ORDER)
    .filter((building) => Boolean(planet.buildings[building]))
    .map(
      (building) =>
        `${BUILDING_LABEL[building]}${match(planet.buildings[building] > 1)
          .with(true, () => planet.buildings[building])
          .otherwise(() => '')}`,
    )
    .join(' ')
    .thru((text) => toFittedText(text, maxWidth))
    .value();

export interface LabelLine {
  readonly text: string;
  readonly pixels: TextPixels;
  readonly width: number;
}

export interface LabelPlacement {
  readonly planetId: number;
  readonly row: number;
  readonly column: number;
  readonly width: number;
  readonly height: number;
  readonly lines: readonly LabelLine[];
}

interface Rect {
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
}

const toRect = (
  row: number,
  column: number,
  width: number,
  height: number,
): Rect => ({
  top: row,
  left: column,
  bottom: row + height,
  right: column + width,
});

const isOverlapping = (first: Rect, second: Rect): boolean =>
  first.left < second.right &&
  second.left < first.right &&
  first.top < second.bottom &&
  second.top < first.bottom;

const toGrown = (rect: Rect, amount: number): Rect => ({
  top: rect.top - amount,
  left: rect.left - amount,
  bottom: rect.bottom + amount,
  right: rect.right + amount,
});

const toSpriteBox = (planet: Planet): Rect =>
  toRect(
    planet.y - PLANET_RADIUS,
    planet.x - PLANET_RADIUS,
    PLANET_RADIUS * 2,
    PLANET_RADIUS * 2,
  );

const toLabelLine = (text: string, pixels: TextPixels): LabelLine => ({
  text,
  pixels,
  width: computeTextAdvance(text),
});

const toTailOnlyLine = (planet: Planet, owner: Player): LabelLine =>
  toLabelLine(
    toCountText(planet),
    toPixel(toPaletteColor(owner.color), TEXT_SHADE),
  );

const toNameAndTailLine = (
  planet: Planet,
  owner: Player,
  maxWidth: number,
): LabelLine => {
  const tail = toFittingTail(planet, owner, maxWidth);
  const name = toFittedText(
    planet.name,
    maxWidth - computeTextAdvance(` ${tail}`),
  );

  return toLabelLine(`${name} ${tail}`, [
    ...times(name.length + 1, () => toPixel(COLOR_ICE, NAME_SHADE)),
    toPixel(toPaletteColor(owner.color), TEXT_SHADE),
  ]);
};

const toNameLine = (
  planet: Planet,
  owner: Player,
  maxWidth: number,
  isNameOnly: boolean,
): LabelLine =>
  match({
    isNameOnly,
    isCramped: !toFits(toCountText(planet), maxWidth),
  })
    .with({ isNameOnly: true }, () =>
      toLabelLine(
        toFittedText(planet.name, maxWidth),
        toPixel(COLOR_ICE, NAME_SHADE),
      ),
    )
    .with({ isCramped: true }, () => toTailOnlyLine(planet, owner))
    .otherwise(() => toNameAndTailLine(planet, owner, maxWidth));

const toBuildingLines = (planet: Planet): LabelLine[] =>
  chain(toBuildingText(planet, LABEL_LINE_WIDTH))
    .thru((text) =>
      match(text)
        .with('', (): LabelLine[] => [])
        .otherwise((line) => [
          toLabelLine(line, toPixel(COLOR_ICE, TEXT_SHADE)),
        ]),
    )
    .value();

/** Label content from richest to barest; the search degrades down this list. */
const toLabelVariants = (planet: Planet, owner: Player): LabelLine[][] => [
  [
    toNameLine(planet, owner, LABEL_LINE_WIDTH, false),
    ...toBuildingLines(planet),
  ],
  [toNameLine(planet, owner, LABEL_LINE_WIDTH, false)],
  [toNameLine(planet, owner, MIN_LABEL_WIDTH, false)],
  [toNameLine(planet, owner, MIN_LABEL_WIDTH, true)],
];

const toCandidates = (
  planet: Planet,
  width: number,
  height: number,
): { row: number; column: number }[] =>
  chain({
    outward: match(planet.x < BOARD_CENTER_COLUMN)
      .with(true, () => -1)
      .otherwise(() => 1),
    below: planet.y + PLANET_RADIUS + LABEL_GAP,
    above: planet.y - PLANET_RADIUS - LABEL_GAP - height,
  })
    .thru(({ outward, below, above }) => {
      const center = planet.x - width / 2;
      const toward = planet.x + outward * (width / 2) - width / 2;
      const inward = planet.x - outward * (width / 2) - width / 2;

      return [
        { row: below, column: center },
        { row: above, column: center },
        { row: below, column: toward },
        { row: above, column: toward },
        { row: below, column: inward },
        { row: above, column: inward },
        { row: below + height + LABEL_GAP, column: center },
        { row: above - height - LABEL_GAP, column: center },
      ];
    })
    .map(({ row, column }) => ({
      row: clamp(round(row), BOARD_BOX.top, BOARD_BOX.bottom - height),
      column: clamp(round(column), BOARD_BOX.left, BOARD_BOX.right - width),
    }))
    .value();

const toBlock = (
  lines: readonly LabelLine[],
): { width: number; height: number } => ({
  width: Math.max(...map(lines, 'width')),
  height: lines.length * TEXT_LINE_ROWS,
});

const toAcceptedPlacement = (
  planet: Planet,
  lines: LabelLine[],
  state: GameState,
  accepted: readonly LabelPlacement[],
): LabelPlacement | null =>
  chain(toBlock(lines))
    .thru(
      ({ width, height }) =>
        find(
          map(
            toCandidates(planet, width, height).slice(0, CANDIDATE_COUNT),
            (spot) => ({
              planetId: planet.id,
              row: spot.row,
              column: spot.column,
              width,
              height,
              lines,
            }),
          ),
          (candidate) =>
            chain(toRect(candidate.row, candidate.column, width, height))
              .thru(
                (rect) =>
                  !accepted.some((other) =>
                    isOverlapping(
                      toGrown(rect, LABEL_GAP),
                      toRect(
                        other.row,
                        other.column,
                        other.width,
                        other.height,
                      ),
                    ),
                  ) &&
                  !state.planets.some((other) =>
                    isOverlapping(rect, toSpriteBox(other)),
                  ),
              )
              .value(),
        ) ?? null,
    )
    .value();

const placeLabel = (
  accepted: readonly LabelPlacement[],
  planet: Planet,
  state: GameState,
): LabelPlacement[] =>
  chain(toLabelVariants(planet, state.players[planet.ownerId]))
    .thru((variants) => ({
      variants,
      found: reduce(
        variants,
        (result: LabelPlacement | null, lines) =>
          result ?? toAcceptedPlacement(planet, lines, state, accepted),
        null,
      ),
    }))
    .thru(({ variants, found }) =>
      match(found)
        .with(null, () => {
          const [lines] = variants;
          const { width, height } = toBlock(lines);
          const [first] = toCandidates(planet, width, height);

          return { planetId: planet.id, ...first, width, height, lines };
        })
        .otherwise((placement) => placement),
    )
    .thru((placement) => [...accepted, placement])
    .value();

/**
 * Where every planet's label goes: a deterministic first-fit search that
 * degrades the content until the block clears every other block and sprite.
 */
export const toPlanetLabelPlacements = (state: GameState): LabelPlacement[] =>
  chain(
    reduce(
      flatMap(LABEL_ORDER, (id) =>
        state.planets.filter((planet) => planet.id === id),
      ),
      (accepted: LabelPlacement[], planet) =>
        placeLabel(accepted, planet, state),
      [],
    ),
  )
    .thru((placements) => sortBy(placements, 'planetId'))
    .value();

const toRingShade = (owner: Player, isActive: boolean): number =>
  match({ isActive, isAlive: owner.isAlive })
    .with({ isActive: true }, () => RING_SHADE_BRIGHT)
    .with({ isAlive: true }, () => RING_SHADE_ALIVE)
    .otherwise(() => RING_SHADE_DEAD);

const placePlanetBody = (screen: Screen, planet: Planet): Screen =>
  chain(`planet-${planet.id}`)
    .thru((id) =>
      chain(
        addSprite(
          screen,
          id,
          match(isBlackHole(planet))
            .with(true, () => toBlackHoleSprite(0))
            .otherwise(() => toPlanetSprite(planet.styleIdx)),
          planet.y - PLANET_RADIUS,
          planet.x - PLANET_RADIUS,
        ),
      )
        .thru((next) => patchSprite(next, id, { castsShadow: true }))
        .value(),
    )
    .value();

const placePlanet = (
  screen: Screen,
  planet: Planet,
  state: GameState,
): Screen =>
  chain(state.players[planet.ownerId])
    .thru((owner) => ({
      owner,
      color: toPaletteColor(owner.color),
      isActive: owner.id === state.activeId && state.over === null,
    }))
    .thru(({ owner, color, isActive }) =>
      chain(placePlanetBody(screen, planet))
        .thru((next) =>
          addOverlay(
            next,
            `ring-${planet.id}`,
            toRingOverlay(color, toRingShade(owner, isActive)),
            planet.y - RING_ROW_OFFSET,
            planet.x - RING_COLUMN_OFFSET,
          ),
        )
        .tap(() =>
          match(isActive)
            .with(true, () =>
              assign(SCENE_STATE, {
                activeRing: { planetId: planet.id, color },
              }),
            )
            .otherwise(noop),
        )
        .value(),
    )
    .value();

const placeLabelLines = (screen: Screen, placement: LabelPlacement): Screen =>
  chain(
    reduce(
      placement.lines,
      (acc, line, index) =>
        addOverlay(
          acc,
          `label-${placement.planetId}-${index}`,
          toTextOverlay(line.text, line.pixels),
          placement.row + index * TEXT_LINE_ROWS - TEXT_ASCENT,
          placement.column,
        ),
      screen,
    ),
  )
    .thru((next) =>
      match(placement.lines.length)
        .with(1, () => removeOverlay(next, `label-${placement.planetId}-1`))
        .otherwise(() => next),
    )
    .value();

const placeLabels = (screen: Screen, state: GameState): Screen =>
  reduce(
    toPlanetLabelPlacements(state),
    (acc, placement) => placeLabelLines(acc, placement),
    screen,
  );

/**
 * Places planets, owner rings and labels from game state. Planets are read at
 * `planet.x` (column) and `planet.y` (row), which must already be the
 * logical-pixel values written by `setPlanetLayout(computePlanetLayout())`.
 * Safe to call on every state change: ids are replaced, never duplicated.
 */
export const syncScenePlanets = (screen: Screen, state: GameState): Screen =>
  chain(assign(SCENE_STATE, { activeRing: null }))
    .tap(() =>
      assign(SCENE_STATE, {
        blackHoleIds: map(
          state.planets.filter((planet) => isBlackHole(planet)),
          'id',
        ),
      }),
    )
    .thru(() =>
      reduce(
        state.planets,
        (acc, planet) => placePlanet(acc, planet, state),
        screen,
      ),
    )
    .thru((placed) => placeLabels(placed, state))
    .value();

const NEBULA_SLOW = 9000;
const NEBULA_FAST = 11_000;
const NEBULA_ROW_SWING = 40;
const NEBULA_COLUMN_SWING = 120;
const NEBULA_PHASE = 2;

const driftLight = (
  screen: Screen,
  id: string,
  time: number,
  phase: number,
): Screen =>
  patchLight(screen, id, {
    row: round(
      BOARD_CENTER_ROW +
        NEBULA_ROW_SWING * Math.sin(time / NEBULA_SLOW + phase),
    ),
    column: round(
      BOARD_CENTER_COLUMN +
        NEBULA_COLUMN_SWING * Math.cos(time / NEBULA_FAST + phase * 2),
    ),
  });

const twinkle = (screen: Screen, time: number): Screen =>
  chain(Math.floor(time / TWINKLE_PERIOD))
    .thru((step) =>
      match(step === SCENE_STATE.twinkleStep)
        .with(true, () => screen)
        .otherwise(() =>
          chain(nextSeed(step + 1))
            .thru((first) => [first, nextSeed(first)])
            .thru((seeds) =>
              reduce(
                seeds,
                (acc, seed) =>
                  patchSprite(acc, `star-${toRange(seed, STAR_COUNT)}`, {
                    sprite: toStarSprite(toRange(seed, STAR_VARIANT_COUNT)),
                  }),
                screen,
              ),
            )
            .tap(() => assign(SCENE_STATE, { twinkleStep: step }))
            .value(),
        ),
    )
    .value();

const pulseRing = (screen: Screen, time: number): Screen =>
  match(SCENE_STATE.activeRing)
    .with(null, () => screen)
    .otherwise(({ planetId, color }) =>
      patchOverlay(screen, `ring-${planetId}`, {
        overlay: toRingOverlay(
          color,
          match(Math.floor(time / PULSE_PERIOD) % 2)
            .with(0, () => RING_SHADE_BRIGHT)
            .otherwise(() => RING_SHADE_DIM),
        ),
      }),
    );

const spinBlackHoles = (screen: Screen, time: number): Screen =>
  reduce(
    SCENE_STATE.blackHoleIds,
    (acc, id) =>
      patchSprite(acc, `planet-${id}`, {
        sprite: toBlackHoleSprite(Math.floor(time / BLACK_HOLE_PERIOD)),
      }),
    screen,
  );

/** Per-frame life: nebula drift, star twinkle, active ring pulse, black holes. */
export const animateScene = (screen: Screen, time: number): Screen =>
  chain(screen)
    .thru((next) => driftLight(next, 'nebula-a', time, 0))
    .thru((next) => driftLight(next, 'nebula-b', time, NEBULA_PHASE))
    .thru((next) => twinkle(next, time))
    .thru((next) => pulseRing(next, time))
    .thru((next) => spinBlackHoles(next, time))
    .value();

interface AnimUse {
  readonly screen: Screen;
  readonly sprites: string[];
  readonly overlays: string[];
  readonly lights: string[];
}

const toEased = (progress: number): number =>
  progress * progress * (3 - 2 * progress);

const toPoint = (
  anim: Anim,
  eased: number,
): { row: number; column: number } => ({
  row: (anim.fy ?? 0) + ((anim.ty ?? 0) - (anim.fy ?? 0)) * eased,
  column: (anim.fx ?? 0) + ((anim.tx ?? 0) - (anim.fx ?? 0)) * eased,
});

const toOctant = (anim: Anim): number =>
  chain(
    Math.atan2(
      (anim.ty ?? 0) - (anim.fy ?? 0),
      (anim.tx ?? 0) - (anim.fx ?? 0),
    ),
  )
    .thru(
      (angle) =>
        (round((angle / FULL_ANGLE) * OCTANT_COUNT) + OCTANT_COUNT) %
        OCTANT_COUNT,
    )
    .value();

const useRocket = (
  use: AnimUse,
  anim: Anim,
  index: number,
  progress: number,
): AnimUse =>
  chain(toEased(progress))
    .thru((eased) => ({
      head: toPoint(anim, eased),
      sparks: times(SPARK_COUNT, (spark) =>
        toPoint(anim, Math.max(0, eased - SPARK_STEP * (spark + 1))),
      ),
    }))
    .thru(({ head, sparks }) => ({
      screen: reduce(
        sparks,
        (acc, point, spark) =>
          addSprite(
            acc,
            `anim-${index}-${spark}`,
            SPARK_SPRITE,
            round(point.row) - PLANET_RADIUS,
            round(point.column) - PLANET_RADIUS,
          ),
        addSprite(
          use.screen,
          `anim-${index}`,
          toRocketSprite(toOctant(anim)),
          round(head.row) - PLANET_RADIUS,
          round(head.column) - PLANET_RADIUS,
        ),
      ),
      sprites: [
        ...use.sprites,
        `anim-${index}`,
        ...times(SPARK_COUNT, (spark) => `anim-${index}-${spark}`),
      ],
    }))
    .thru(({ screen, sprites }) => ({ ...use, screen, sprites }))
    .value();

const useBoom = (
  use: AnimUse,
  anim: Anim,
  index: number,
  progress: number,
): AnimUse =>
  chain({
    row: round(anim.y ?? 0),
    column: round(anim.x ?? 0),
    lightId: `boom-${index}`,
  })
    .thru(({ row, column, lightId }) => ({
      screen: chain(
        addSprite(
          use.screen,
          `anim-${index}`,
          BOOM_FRAMES[
            Math.min(
              BOOM_FRAMES.length - 1,
              Math.floor(progress * BOOM_FRAMES.length),
            )
          ],
          row - PLANET_RADIUS,
          column - PLANET_RADIUS,
        ),
      )
        .thru((next) =>
          addLight(next, lightId, {
            row,
            column,
            radius: BOOM_RADIUS,
            intensity: BOOM_INTENSITY * (1 - progress),
          }),
        )
        .value(),
      lightId,
    }))
    .thru(({ screen, lightId }) => ({
      ...use,
      screen,
      sprites: [...use.sprites, `anim-${index}`],
      lights: [...use.lights, lightId],
    }))
    .value();

export const toAnimText = (anim: Anim): string => toAsciiProse(anim.txt ?? '');

const useText = (
  use: AnimUse,
  anim: Anim,
  index: number,
  progress: number,
): AnimUse =>
  chain(
    toTextOverlay(
      toAnimText(anim),
      toPixel(toPaletteColor(anim.color ?? ''), RING_SHADE_BRIGHT),
    ),
  )
    .thru((overlay) => ({
      ...use,
      screen: addOverlay(
        use.screen,
        `anim-${index}`,
        overlay,
        round((anim.y ?? 0) - TEXT_RISE_START - progress * TEXT_RISE_DISTANCE),
        round((anim.x ?? 0) - computeTextAdvance(toAnimText(anim)) / 2),
      ),
      overlays: [...use.overlays, `anim-${index}`],
    }))
    .value();

const useAnim = (
  use: AnimUse,
  anim: Anim,
  index: number,
  time: number,
): AnimUse =>
  chain((time - anim.t0) / anim.dur)
    .thru((progress) =>
      match({ type: anim.type, isLive: progress >= 0 && progress < 1 })
        .with({ isLive: false }, () => use)
        .with({ type: 'rocket' }, () => useRocket(use, anim, index, progress))
        .with({ type: 'boom' }, () => useBoom(use, anim, index, progress))
        .otherwise(() => useText(use, anim, index, progress)),
    )
    .value();

const removeUnused = (
  screen: Screen,
  previous: readonly string[],
  used: readonly string[],
  remove: (target: Screen, id: string) => Screen,
): Screen =>
  reduce(difference(previous, used), (acc, id) => remove(acc, id), screen);

/**
 * Draws live rocket / boom / text animations. Finished animations are removed
 * from the screen on the next call. `anims` are read in reverse order, like the
 * old canvas drain loop.
 */
export const syncSceneAnims = (
  screen: Screen,
  anims: Anim[],
  time: number,
): Screen =>
  chain(
    reduce(
      flatMap(anims, (anim, index) => [{ anim, index }]).toReversed(),
      (use, { anim, index }) => useAnim(use, anim, index, time),
      { screen, sprites: [], overlays: [], lights: [] } as AnimUse,
    ),
  )
    .thru((used) => ({
      used,
      screen: chain(used.screen)
        .thru((next) =>
          removeUnused(
            next,
            SCENE_STATE.animSprites,
            used.sprites,
            removeSprite,
          ),
        )
        .thru((next) =>
          removeUnused(
            next,
            SCENE_STATE.animOverlays,
            used.overlays,
            removeOverlay,
          ),
        )
        .thru((next) =>
          removeUnused(next, SCENE_STATE.animLights, used.lights, removeLight),
        )
        .value(),
    }))
    .tap(({ used }) =>
      assign(SCENE_STATE, {
        animSprites: used.sprites,
        animOverlays: used.overlays,
        animLights: used.lights,
      }),
    )
    .thru(({ screen: next }) => next)
    .value();
