// rateLimit.js
const buckets = new Map();

function allow(charId, cost = 1, capacity = 20, refillPerSec = 10) {
  if (!charId) return false;
  const now = Date.now();
  let b = buckets.get(charId);
  if (!b) { b = { tokens: capacity, lastRefill: now }; buckets.set(charId, b); }
  const dt = (now - b.lastRefill) / 1000;
  b.tokens = Math.min(capacity, b.tokens + dt * refillPerSec);
  b.lastRefill = now;
  if (b.tokens < cost) return false;
  b.tokens -= cost;
  return true;
}

module.exports = { allow };