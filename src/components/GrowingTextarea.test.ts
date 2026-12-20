import { expect, it } from 'vitest';
import { fitHeight, linesHeight } from './GrowingTextarea';

it('fits the text between the smallest and largest height', () => {
  // 18px lines + 10px padding and border
  expect(linesHeight(2)).toBe(46);
  expect(fitHeight(20, linesHeight(2), linesHeight(12))).toBe(46); // short text: still 2 lines
  expect(fitHeight(100, linesHeight(2), linesHeight(12))).toBe(100); // 5 wrapped lines: as tall as the text
  expect(fitHeight(5000, linesHeight(2), linesHeight(12))).toBe(226); // very long: 12 lines, then it scrolls
  expect(fitHeight(5000, linesHeight(2), 600)).toBe(600); // up to a height in px, e.g. the panel's
  expect(fitHeight(5000, linesHeight(2), 20)).toBe(46); // never below the smallest
});
