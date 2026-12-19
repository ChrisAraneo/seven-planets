import {
  createHud,
  createHudTheme,
  type Hud,
  type HudSize,
  type HudTheme,
} from '@chris.araneo/cassette-canvas';

import {
  COLOR_AZURE,
  COLOR_CYAN,
  COLOR_GOLD,
  COLOR_GREEN,
  COLOR_ORANGE,
  COLOR_RED,
  COLOR_SLATE,
  COLOR_STEEL,
  COLOR_VIOLET,
} from './palette';

/** Dark panels with bright text, instead of the library's light default. */
export const toDarkHudTheme = (color: number): HudTheme => ({
  ...createHudTheme(color),
  edge: 0,
  shadow: 0,
  title: 3,
  body: 1,
  face: 2,
  highlight: 4,
  text: 7,
});

export const createGameHud = (size: HudSize): Hud => ({
  ...createHud(COLOR_SLATE, size),
  theme: toDarkHudTheme(COLOR_SLATE),
});

/** Per-window hue, keyed by window id. */
export const WINDOW_COLOR: Record<string, number> = {
  header: COLOR_CYAN,
  commanders: COLOR_SLATE,
  comms: COLOR_SLATE,
  hand: COLOR_SLATE,
  actions: COLOR_ORANGE,
  pool: COLOR_GOLD,
  difficulty: COLOR_CYAN,
  gameover: COLOR_GREEN,
  help: COLOR_CYAN,
  confirm: COLOR_ORANGE,
  recruit: COLOR_STEEL,
  attack: COLOR_RED,
  move: COLOR_AZURE,
  trade: COLOR_GOLD,
  influence: COLOR_VIOLET,
  offer: COLOR_GOLD,
};
