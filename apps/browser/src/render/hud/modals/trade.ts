import {
  type Hud,
  type HudWidget,
  type HudWindowSettings,
  patchHudWidget,
} from '@chris.araneo/cassette-canvas';
import { RESOURCE_TYPES, type ResourceType } from '@seven-planets/game';
import { find, flatMap, reduce } from 'lodash-es';
import { match } from 'ts-pattern';

import { CARD_LABEL, toFittedText } from '@/render/labels';
import { WINDOW_COLOR } from '@/render/theme';
import type { HudContext, WindowBuilder, WindowSync } from '@/render/types';
import { nullish } from '@/utils/p';

export const TRADE_WINDOW = 'trade';

const RESOURCE_ROW_TOP = 20;
const RESOURCE_ROW_PITCH = 14;
const LABEL_ROW_OFFSET = 2;
const PARTNER_WIDTH = 272;
const NOTE_WIDTH = 322;
const GIVE_WIDTH = 120;
const GET_WIDTH = 112;
const STEPPER_WIDTH = 18;
const NO_PARTNER = 'NO PARTNER SELECTED';

const toPartnerText = (context: HudContext): string =>
  match(
    find(
      context.state.players,
      (player) => player.id === context.intent.tradePartnerId,
    ),
  )
    .with(nullish, () => NO_PARTNER)
    .otherwise((partner) => `PARTNER ${partner.name.toUpperCase()}`);

const toResourceText = (
  side: 'GET' | 'GIVE',
  type: ResourceType,
  amount: number,
  maxWidth: number,
): string => toFittedText(`${side} ${CARD_LABEL[type]} ${amount}`, maxWidth);

const toResourceTexts = (context: HudContext): [string, string][] =>
  flatMap(RESOURCE_TYPES, (type) => [
    [
      `give-${type}`,
      toResourceText('GIVE', type, context.intent.tradeGive[type], GIVE_WIDTH),
    ],
    [
      `get-${type}`,
      toResourceText('GET', type, context.intent.tradeGet[type], GET_WIDTH),
    ],
  ]);

const toStepper = (
  id: string,
  row: number,
  column: number,
  text: string,
  width = STEPPER_WIDTH,
): HudWidget => ({
  kind: 'BUTTON',
  id,
  page: '',
  row,
  column,
  width,
  text,
});

const toResourceWidgets = (
  context: HudContext,
  type: ResourceType,
  index: number,
): HudWidget[] => {
  const row = RESOURCE_ROW_TOP + index * RESOURCE_ROW_PITCH;
  const labelRow = row + LABEL_ROW_OFFSET;

  return [
    toStepper(`give-${type}-less`, row, 0, '-'),
    toStepper(`give-${type}-more`, row, 22, '+'),
    {
      kind: 'LABEL',
      id: `give-${type}`,
      page: '',
      row: labelRow,
      column: 44,
      text: toResourceText(
        'GIVE',
        type,
        context.intent.tradeGive[type],
        GIVE_WIDTH,
      ),
    },
    toStepper(`get-${type}-less`, row, 166, '-'),
    toStepper(`get-${type}-more`, row, 188, '+'),
    {
      kind: 'LABEL',
      id: `get-${type}`,
      page: '',
      row: labelRow,
      column: 210,
      text: toResourceText(
        'GET',
        type,
        context.intent.tradeGet[type],
        GET_WIDTH,
      ),
    },
  ];
};

export const buildTradeWindow: WindowBuilder = (
  context,
): HudWindowSettings => ({
  id: TRADE_WINDOW,
  title: 'TRADE',
  row: 40,
  column: 74,
  width: 332,
  height: 190,
  color: WINDOW_COLOR.trade,
  closable: true,
  widgets: [
    toStepper('partner-prev', 0, 0, '<', 20),
    toStepper('partner-next', 0, 24, '>', 20),
    {
      kind: 'LABEL',
      id: 'partner',
      page: '',
      row: 2,
      column: 50,
      text: toFittedText(toPartnerText(context), PARTNER_WIDTH),
    },
    { kind: 'DIVIDER', id: 'split', page: '', row: 14, column: 0, width: 324 },
    ...flatMap(RESOURCE_TYPES, (type, index) =>
      toResourceWidgets(context, type, index),
    ),
    {
      kind: 'LABEL',
      id: 'note',
      page: '',
      row: 92,
      column: 0,
      text: toFittedText(context.intent.note.toUpperCase(), NOTE_WIDTH),
    },
    {
      kind: 'BUTTON',
      id: 'send',
      page: '',
      row: 104,
      column: 0,
      width: 70,
      text: 'SEND',
    },
    {
      kind: 'BUTTON',
      id: 'clear',
      page: '',
      row: 104,
      column: 78,
      width: 70,
      text: 'CLEAR',
    },
  ],
});

export const syncTradeWindow: WindowSync = (hud, context): Hud =>
  reduce(
    [
      ['partner', toFittedText(toPartnerText(context), PARTNER_WIDTH)],
      ['note', toFittedText(context.intent.note.toUpperCase(), NOTE_WIDTH)],
      ...toResourceTexts(context),
    ],
    (current, [widget, text]) =>
      patchHudWidget(current, TRADE_WINDOW, widget, { text }),
    hud,
  );
