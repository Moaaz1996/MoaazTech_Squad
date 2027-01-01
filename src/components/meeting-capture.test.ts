import { describe, expect, it } from 'vitest';

import { nextPictureAt, sameView } from './meeting-capture';

describe('US-178 pictures of the meeting (RULE-182)', () => {
  it('US-178 after 10 seconds, 1 minute and then every 5 minutes: 37 in 3 hours, so never more than 40', () => {
    const times: number[] = [];
    for (let at = nextPictureAt(0); at < 3 * 3_600_000; at = nextPictureAt(at)) times.push(at / 1000);
    expect(times.slice(0, 4)).toEqual([10, 60, 360, 660]);
    expect(times.length).toBeLessThanOrEqual(40);
    expect(nextPictureAt(200_000)).toBe(360_000); // the page slept
  });

  it('US-178 a screen that did not change gives no second picture', () => {
    const view = new Uint8ClampedArray([10, 20, 30, 255]);
    expect(sameView(view, new Uint8ClampedArray([12, 18, 30, 255]))).toBe(true);
    expect(sameView(view, new Uint8ClampedArray([10, 90, 30, 255]))).toBe(false);
  });
});
