import type { Clock } from '@/lib/time/clock';

/** A test clock that only moves when told to. */
export class MutableClock implements Clock {
  private current: number;
  constructor(start: string | Date) {
    this.current = new Date(start).getTime();
  }
  now(): Date {
    return new Date(this.current);
  }
  advance(ms: number): void {
    this.current += ms;
  }
  minutes(n: number): void {
    this.advance(n * 60_000);
  }
  seconds(n: number): void {
    this.advance(n * 1000);
  }
}
