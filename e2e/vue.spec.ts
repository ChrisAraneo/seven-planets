import { expect, test } from '@playwright/test';

test('visits the app root url', ({ page }) =>
  page
    .goto('/')
    .then(() =>
      expect(page.locator('canvas#board')).toHaveAttribute('width', '1440'),
    )
    .then(() =>
      expect(page.locator('canvas#board')).toHaveAttribute('data-phase', /.+/u),
    ));
