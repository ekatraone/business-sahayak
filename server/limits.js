const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/**
 * Counts the calls handed out in the last hour (per visitor) and the last day
 * (everyone). Counts live in memory, so a restart clears them.
 */
export function createCallLimits({ perDay, perVisitorPerHour, now = Date.now }) {
  let calls = [];

  return {
    /** Returns { ok: true, release } or { ok: false }. */
    take(visitor) {
      const time = now();
      calls = calls.filter((call) => time - call.time < DAY);
      const recent = calls.filter((call) => call.visitor === visitor && time - call.time < HOUR);
      if (calls.length >= perDay || recent.length >= perVisitorPerHour) return { ok: false };

      const call = { visitor, time };
      calls.push(call);
      return {
        ok: true,
        /** Give the call back when it never started. */
        release() {
          calls = calls.filter((other) => other !== call);
        },
      };
    },
  };
}
