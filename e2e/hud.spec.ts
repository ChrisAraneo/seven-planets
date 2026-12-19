import { expect, test } from '@playwright/test';
import { chain } from 'lodash-es';

const SETTLE_MS = 3000;

test('choosing a difficulty on the canvas starts the game', ({ page }) =>
  chain([] as string[])
    .tap((messages) =>
      page.on('console', (message) => messages.push(message.text())),
    )
    .thru((messages) =>
      page
        .goto('/')
        .then(() =>
          expect(page.locator('#board')).toHaveAttribute(
            'data-window-ids',
            /difficulty/u,
          ),
        )
        .then(() => page.locator('#board').getAttribute('data-start-button'))
        .then((point) => {
          const [x, y] = (point ?? '0,0').split(',').map(Number);

          return page.locator('#board').click({ position: { x, y } });
        })
        .then(() =>
          expect(page.locator('#board')).not.toHaveAttribute(
            'data-window-ids',
            /difficulty/u,
          ),
        )
        .then(() =>
          expect
            .poll(() =>
              page
                .locator('#board')
                .getAttribute('data-turn')
                .then((value) => Number(value ?? 0)),
            )
            .toBeGreaterThanOrEqual(1),
        )
        .then(() => page.waitForTimeout(SETTLE_MS))
        .then(() =>
          expect(
            messages.filter((text) => text.includes('WebGL unavailable')),
          ).toEqual([]),
        )
        .then(() =>
          expect(
            messages.filter((text) => text.includes('CONTEXT_LOST_WEBGL')),
          ).toEqual([]),
        ),
    )
    .value());
