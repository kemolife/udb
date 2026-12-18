// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { opensUp } from './menuPlacement';

const rect = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;

/** a scrolling list (top..bottom) holding a 28px button at buttonTop and a 120px menu below it */
function setup(list: [number, number], buttonTop: number) {
  const scroller = document.createElement('div');
  scroller.style.overflowY = 'auto';
  const button = document.createElement('div');
  const menu = document.createElement('div');
  button.appendChild(menu);
  scroller.appendChild(button);
  document.body.appendChild(scroller);
  scroller.getBoundingClientRect = () => rect(list[0], list[1] - list[0]);
  button.getBoundingClientRect = () => rect(buttonTop, 28);
  menu.getBoundingClientRect = () => rect(buttonTop + 32, 120);
  return menu;
}

describe('opensUp', () => {
  it('stays below when it fits', () => {
    expect(opensUp(setup([0, 600], 100))).toBe(false);
  });

  it('opens above when it would run past the bottom of the list', () => {
    expect(opensUp(setup([0, 600], 500))).toBe(true);
  });

  it('stays below when there is no room above either', () => {
    expect(opensUp(setup([0, 160], 60))).toBe(false);
  });
});
