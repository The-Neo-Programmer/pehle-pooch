'use strict';
// Small in-memory limiter: at most `max` hits per key in each `windowMs`.
function createLimiter({ max, windowMs = 60000, now = Date.now }) {
  const hits = new Map();
  return function allow(key) {
    const t = now();
    const arr = (hits.get(key) || []).filter((x) => t - x < windowMs);
    if (arr.length >= max) { hits.set(key, arr); return false; }
    arr.push(t);
    hits.set(key, arr);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || t - v[v.length - 1] > windowMs) hits.delete(k);
    return true;
  };
}
module.exports = { createLimiter };
