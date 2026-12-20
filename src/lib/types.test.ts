import { expect, it } from 'vitest';
import { isPreview } from './types';

it('isPreview takes only the whole binary preview shape', () => {
  expect(isPreview({ $preview: '0xCAFE', complete: true })).toBe(true);
  expect(isPreview({ $preview: '0xCAFE…', complete: false })).toBe(true);
  expect(isPreview({ $preview: '0xCAFE' })).toBe(false);
  expect(isPreview({ $preview: 'CAFE', complete: true })).toBe(false);
  expect(isPreview({ $preview: 7, complete: true })).toBe(false);
  expect(isPreview('0xCAFE')).toBe(false);
  expect(isPreview(null)).toBe(false);
});
