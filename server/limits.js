const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/**
 * Counts uses in the last hour (per person) and the last day (everyone).
 * Counts live in memory, so a restart clears them.
 */
export function createLimits({ perDay, perPersonPerHour, now = Date.now }) {
  let uses = [];

  return {
    /** Returns { ok: true, release } or { ok: false }. */
    take(person) {
      const time = now();
      uses = uses.filter((use) => time - use.time < DAY);
      const recent = uses.filter((use) => use.person === person && time - use.time < HOUR);
      if (uses.length >= perDay || recent.length >= perPersonPerHour) return { ok: false };

      const use = { person, time };
      uses.push(use);
      return {
        ok: true,
        /** Give the use back when nothing came of it. */
        release() {
          uses = uses.filter((other) => other !== use);
        },
      };
    },
  };
}
