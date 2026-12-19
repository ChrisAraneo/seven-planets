import type { HudWindowSettings } from '@chris.araneo/cassette-canvas';

import { WINDOW_COLOR } from '@/render/theme';
import type { WindowBuilder, WindowSync } from '@/render/types';

export const CONFIRM_WINDOW = 'confirm';

const QUESTION = 'ABANDON THIS GAME AND START OVER?';

export const buildConfirmWindow: WindowBuilder = (): HudWindowSettings => ({
  id: CONFIRM_WINDOW,
  title: 'NEW GAME?',
  row: 100,
  column: 140,
  width: 200,
  height: 80,
  color: WINDOW_COLOR.confirm,
  closable: true,
  widgets: [
    {
      kind: 'LABEL',
      id: 'question',
      page: '',
      row: 2,
      column: 0,
      text: QUESTION,
    },
    {
      kind: 'BUTTON',
      id: 'yes',
      page: '',
      row: 18,
      column: 0,
      width: 60,
      text: 'YES',
    },
    {
      kind: 'BUTTON',
      id: 'no',
      page: '',
      row: 18,
      column: 68,
      width: 60,
      text: 'NO',
    },
  ],
});

export const syncConfirmWindow: WindowSync = (hud) => hud;
