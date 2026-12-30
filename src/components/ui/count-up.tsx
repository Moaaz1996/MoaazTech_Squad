'use client';

import { useEffect, useRef } from 'react';

import { motionAllowed } from '../theme';

const MS = 900;

/**
 * CR-034 (FR-188): a number that counts up when it first appears and moves to its new value after that. The page always holds the
 * real number; only the picture of it moves, so screen readers and people who want less movement never meet a number in between.
 */
export function CountUp({ value, format }: { value: number; format: (value: number) => string }) {
  const picture = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const latest = useRef(format);
  useEffect(() => {
    latest.current = format;
  });
  useEffect(() => {
    const element = picture.current;
    if (!element) return;
    const from = shown.current;
    const write = (now: number) => {
      shown.current = now;
      element.textContent = latest.current(now);
    };
    if (from === value || !motionAllowed()) return write(value);
    let frame = 0;
    let start = 0;
    const next = (time: number) => {
      start ||= time;
      const done = Math.min(1, (time - start) / MS);
      write(Math.round(from + (value - from) * (1 - (1 - done) ** 3)));
      if (done < 1) frame = requestAnimationFrame(next);
    };
    frame = requestAnimationFrame(next);
    return () => {
      cancelAnimationFrame(frame);
      write(value);
    };
  }, [value]);
  return (
    <>
      <span className="sr-only">{format(value)}</span>
      <span ref={picture} aria-hidden="true" />
    </>
  );
}
