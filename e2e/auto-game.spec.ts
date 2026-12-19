import { expect, test } from '@playwright/test';
import { chain } from 'lodash-es';

test('an ?auto demo game plays turns by itself', ({ page }) =>
  chain([] as string[])
    .tap((errors) => page.on('pageerror', (e) => errors.push(String(e))))
    .thru((errors) =>
      page
        .goto('/?auto')
        .then(() =>
          expect(page.locator('#board')).toHaveAttribute(
            'data-turn',
            /^\d+$/u,
            {
              timeout: 30_000,
            },
          ),
        )
        .then(() =>
          expect
            .poll(
              () =>
                page
                  .locator('#board')
                  .getAttribute('data-turn')
                  .then((value) => Number(value ?? 0)),
              { timeout: 60_000 },
            )
            .toBeGreaterThan(2),
        )
        .then(() => expect(errors).toEqual([])),
    )
    .value());
