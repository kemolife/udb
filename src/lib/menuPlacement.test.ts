import { describe, expect, it } from 'vitest';
import { placeMenu, pointAnchor } from './menuPlacement';

const view = { width: 1000, height: 600 };
const size = { width: 200, height: 120 };
/** a 28px ⋯ button whose right edge is at x 900 */
const button = (top: number) => ({ top, bottom: top + 28, left: 872, right: 900 });

describe('placeMenu', () => {
  it('opens below a button, right edges lined up', () => {
    expect(placeMenu(button(100), size, view, 'right')).toEqual({ left: 700, top: 132 });
  });

  it('opens above when it would run past the bottom of the window', () => {
    expect(placeMenu(button(500), size, view, 'right')).toEqual({ left: 700, top: 376 });
  });

  it('stays below when there is no room above either', () => {
    expect(placeMenu(button(60), size, { width: 1000, height: 200 }, 'right').top).toBe(92);
  });

  it('opens at a right-click point and stays inside the window', () => {
    expect(placeMenu(pointAnchor(300, 200), size, view, 'left')).toEqual({ left: 300, top: 204 });
    expect(placeMenu(pointAnchor(950, 200), size, view, 'left').left).toBe(792);
  });
});
