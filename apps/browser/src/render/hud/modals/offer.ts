import {
  type Hud,
  type HudWindowSettings,
  patchHudWidget,
} from '@chris.araneo/cassette-canvas';
import type { Cost } from '@seven-planets/game';
import { pickBy, reduce, size } from 'lodash-es';
import { match } from 'ts-pattern';

import { toCostLabelAscii, toFittedText } from '@/render/labels';
import { WINDOW_COLOR } from '@/render/theme';
import type { HudContext, WindowBuilder, WindowSync } from '@/render/types';
import { nullish } from '@/utils/p';

export const OFFER_WINDOW = 'offer';

const TEXT_WIDTH = 284;
const NOTHING = 'NOTHING';

const toCostText = (cost: Cost): string =>
  match(pickBy(cost, (amount) => amount > 0))
    .when(
      (positive) => size(positive) === 0,
      () => NOTHING,
    )
    .otherwise((positive) => toCostLabelAscii(positive));

const toTexts = (context: HudContext): Record<string, string> =>
  match(context.state.pendingOffer)
    .with(nullish, () => ({ from: '', gives: '', gets: '' }))
    .otherwise((offer) => ({
      from: toFittedText(
        `FROM ${context.state.players[offer.fromId].name.toUpperCase()}`,
        TEXT_WIDTH,
      ),
      gives: toFittedText(`THEY GIVE: ${toCostText(offer.gives)}`, TEXT_WIDTH),
      gets: toFittedText(`THEY WANT: ${toCostText(offer.gets)}`, TEXT_WIDTH),
    }));

export const buildOfferWindow: WindowBuilder = (context): HudWindowSettings => {
  const texts = toTexts(context);

  return {
    id: OFFER_WINDOW,
    title: 'INCOMING OFFER',
    row: 70,
    column: 90,
    width: 300,
    height: 150,
    color: WINDOW_COLOR.offer,
    closable: false,
    widgets: [
      {
        kind: 'LABEL',
        id: 'from',
        page: '',
        row: 2,
        column: 0,
        text: texts.from,
      },
      {
        kind: 'LABEL',
        id: 'gives',
        page: '',
        row: 18,
        column: 0,
        text: texts.gives,
      },
      {
        kind: 'LABEL',
        id: 'gets',
        page: '',
        row: 32,
        column: 0,
        text: texts.gets,
      },
      {
        kind: 'BUTTON',
        id: 'accept',
        page: '',
        row: 56,
        column: 0,
        width: 70,
        text: 'ACCEPT',
      },
      {
        kind: 'BUTTON',
        id: 'decline',
        page: '',
        row: 56,
        column: 78,
        width: 70,
        text: 'DECLINE',
      },
    ],
  };
};

export const syncOfferWindow: WindowSync = (hud, context): Hud =>
  reduce(
    toTexts(context),
    (current, text, widget) =>
      patchHudWidget(current, OFFER_WINDOW, widget, { text }),
    hud,
  );
