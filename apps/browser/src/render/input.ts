import type { HudEvent } from '@chris.araneo/cassette-canvas';
import { noop } from 'lodash-es';

import { chain } from '@/utils/chain';

import { PIXEL_SIZE } from './constants';

interface LogicalPoint {
  readonly row: number;
  readonly column: number;
}

/** Converts a pointer position to a logical pixel, whatever the CSS scale. */
export const toLogical = (
  canvas: HTMLCanvasElement,
  event: PointerEvent,
): LogicalPoint =>
  chain(canvas.getBoundingClientRect())
    .thru((rect) => ({
      row: Math.floor(
        ((event.clientY - rect.top) * (canvas.height / rect.height)) /
          PIXEL_SIZE,
      ),
      column: Math.floor(
        ((event.clientX - rect.left) * (canvas.width / rect.width)) /
          PIXEL_SIZE,
      ),
    }))
    .value();

const toPointerHandler =
  (
    canvas: HTMLCanvasElement,
    kind: 'MOVE' | 'PRESS' | 'RELEASE',
    onEvent: (event: HudEvent) => void,
  ) =>
  (event: PointerEvent): void =>
    chain(toLogical(canvas, event))
      .tap((point) => onEvent({ kind, ...point }))
      .thru(noop)
      .value();

const onMenu = (event: Event): void => event.preventDefault();

/** Wires pointer and keyboard input to `onEvent`. Returns a `detach`. */
export const attachInput = (
  canvas: HTMLCanvasElement,
  onEvent: (event: HudEvent) => void,
): (() => void) => {
  const press = toPointerHandler(canvas, 'PRESS', onEvent);
  const move = toPointerHandler(canvas, 'MOVE', onEvent);
  const release = toPointerHandler(canvas, 'RELEASE', onEvent);
  const onDown = (event: PointerEvent): void =>
    chain(canvas.setPointerCapture(event.pointerId))
      .tap(() => press(event))
      .thru(noop)
      .value();
  const onKey = (event: KeyboardEvent): void =>
    onEvent({ kind: 'KEY', key: event.key });

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('contextmenu', onMenu);
  window.addEventListener('keydown', onKey);

  return (): void => {
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', release);
    canvas.removeEventListener('pointercancel', release);
    canvas.removeEventListener('contextmenu', onMenu);
    window.removeEventListener('keydown', onKey);
  };
};
