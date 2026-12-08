/**
 * Runs `render` while counting reads of the current time (`new Date()` without arguments and
 * `Date.now()`). Components that are prerendered as static HTML must not read the clock while
 * rendering: Next.js (Cache Components) aborts the prerender and the affected Suspense boundaries
 * fall back to client rendering. `new Date(value)` does not read the clock and is not counted.
 */
export function countClockReadsDuring<T>(render: () => T): { result: T; clockReads: number } {
  const OriginalDate = globalThis.Date;
  let clockReads = 0;

  class CountingDate extends OriginalDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) {
        clockReads += 1;
      }
      super(...(args as [string]));
    }

    static override now(): number {
      clockReads += 1;
      return OriginalDate.now();
    }
  }

  globalThis.Date = CountingDate as DateConstructor;
  try {
    const result = render();
    return { result, clockReads };
  } finally {
    globalThis.Date = OriginalDate;
  }
}
