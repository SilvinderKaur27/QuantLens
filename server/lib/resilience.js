// Timeouts, bounded exponential-backoff retries. Nothing here swallows errors:
// callers get the final error, with the attempt count attached.

class TimeoutError extends Error {
  constructor(ms, label) {
    super(`${label || "operation"} timed out after ${ms} ms`);
    this.name = "TimeoutError";
    this.timeoutMs = ms;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function withTimeout(promiseOrFn, ms, label) {
  let timer;
  const p = typeof promiseOrFn === "function" ? promiseOrFn() : promiseOrFn;
  const timeout = new Promise((_, rej) => {
    timer = setTimeout(() => rej(new TimeoutError(ms, label)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/**
 * retry(fn, {retries, baseMs, factor, maxMs, shouldRetry, sleepFn, onRetry})
 * fn(attempt) is called up to retries+1 times. Delay = min(maxMs, baseMs*factor^n).
 */
async function retry(fn, opts = {}) {
  const { retries = 2, baseMs = 400, factor = 2, maxMs = 4000,
    shouldRetry = () => true, sleepFn = sleep, onRetry, delayFn } = opts;
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;
      if (attempt === retries || !shouldRetry(error, attempt)) break;
      let delay = Math.min(maxMs, baseMs * factor ** attempt);
      if (delayFn) delay = delayFn(error, attempt, delay);
      if (onRetry) onRetry(error, attempt + 1, delay);
      await sleepFn(delay);
    }
  }
  if (lastError && typeof lastError === "object") lastError.attempts = (lastError.attempts || 0) + 1;
  throw lastError;
}

/** Retry only transient failures: network errors, timeouts, 5xx/429. Never 4xx. */
function isTransient(error) {
  if (!error) return false;
  if (error.name === "TimeoutError" || error.name === "AbortError") return true;
  if (typeof error.status === "number") return error.status >= 500 || error.status === 429;
  if (/RESOURCE_EXHAUSTED|\b429\b|rate.?limit|UNAVAILABLE|overloaded/i.test(String(error.message))) return true; // SDK errors
  if (error.name === "TypeError" || error.code === "ECONNREFUSED" || error.cause) return true; // fetch failure
  return false;
}

module.exports = { TimeoutError, sleep, withTimeout, retry, isTransient };
