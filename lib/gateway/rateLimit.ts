// I8: limits how many purchase requests one user can make in a rolling window,
// so a looping or hijacked agent can't flood purchases.
//
// Per-process only: the counts live in this server process's memory. On Vercel several
// instances can run at once and each counts on its own, so a user may get a few more
// requests through than the limit. Accepted for the demo; the production fix is a shared
// store (a database table or Redis) behind the same RateLimiter interface.

export interface RateLimiter {
  /** True when this user may make one more request now; that request is then counted. */
  allow(userId: string): boolean;
}

export interface SlidingWindowOptions {
  limit: number;
  windowMs: number;
  /** Current time in milliseconds. Tests pass their own clock. */
  now?: () => number;
}

export function createSlidingWindowLimiter({ limit, windowMs, now = Date.now }: SlidingWindowOptions): RateLimiter {
  // userId -> times (ms) of that user's counted requests inside the current window, oldest first.
  const requestTimesByUser = new Map<string, number[]>();

  return {
    allow(userId) {
      const currentMs = now();
      const recentTimes = (requestTimesByUser.get(userId) ?? []).filter((time) => currentMs - time < windowMs);

      if (recentTimes.length >= limit) {
        // A refused request is not counted, so the user is let back in as soon as
        // their oldest counted request leaves the window.
        requestTimesByUser.set(userId, recentTimes);
        return false;
      }

      requestTimesByUser.set(userId, [...recentTimes, currentMs]);
      forgetIdleUsers(currentMs);
      return true;
    },
  };

  /** Keeps memory bounded: users with nothing left inside the window are dropped. */
  function forgetIdleUsers(currentMs: number) {
    for (const [userId, times] of requestTimesByUser) {
      const newestTime = times[times.length - 1];
      if (newestTime === undefined || currentMs - newestTime >= windowMs) requestTimesByUser.delete(userId);
    }
  }
}
