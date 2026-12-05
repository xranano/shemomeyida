import { test } from "node:test";
import assert from "node:assert/strict";
import { createSlidingWindowLimiter } from "./rateLimit";

/** A clock the test moves by hand. */
function manualClock(startMs = 1_000_000) {
  let nowMs = startMs;
  return {
    now: () => nowMs,
    advance(ms: number) {
      nowMs += ms;
    },
  };
}

test("allows up to the limit inside one window and refuses the next request", () => {
  const clock = manualClock();
  const limiter = createSlidingWindowLimiter({ limit: 5, windowMs: 60_000, now: clock.now });

  const answers = Array.from({ length: 6 }, () => limiter.allow("user-1"));

  assert.deepEqual(answers, [true, true, true, true, true, false]);
});

test("one user hitting the limit does not affect another user", () => {
  const limiter = createSlidingWindowLimiter({ limit: 2, windowMs: 60_000, now: manualClock().now });

  limiter.allow("user-1");
  limiter.allow("user-1");

  assert.equal(limiter.allow("user-1"), false);
  assert.equal(limiter.allow("user-2"), true);
});

test("the window slides: a request is allowed again once the oldest one is a full window old", () => {
  const clock = manualClock();
  const limiter = createSlidingWindowLimiter({ limit: 2, windowMs: 60_000, now: clock.now });

  limiter.allow("user-1"); // t = 0
  clock.advance(30_000);
  limiter.allow("user-1"); // t = 30s
  clock.advance(29_999);
  assert.equal(limiter.allow("user-1"), false, "both requests are still inside the window");

  clock.advance(1); // t = 60s: the first request has left the window, the second has not
  assert.equal(limiter.allow("user-1"), true);
  assert.equal(limiter.allow("user-1"), false);
});

test("refused requests are not counted, so a user who keeps trying still gets back in", () => {
  const clock = manualClock();
  const limiter = createSlidingWindowLimiter({ limit: 1, windowMs: 60_000, now: clock.now });

  limiter.allow("user-1");
  for (let second = 0; second < 59; second += 1) {
    clock.advance(1_000);
    limiter.allow("user-1");
  }
  clock.advance(1_000);

  assert.equal(limiter.allow("user-1"), true);
});
