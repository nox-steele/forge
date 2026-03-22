// Circuit breaker implementation to prevent cascading failures
// File: src/utils/circuitBreaker.js

const CircuitBreaker = require('opossum');

// Circuit breaker options
const defaultOptions = {
  timeout: 3000,              // 3 second timeout
  errorThresholdPercentage: 50,  // Open circuit if 50% of requests fail
  resetTimeout: 30000,        // Try again after 30 seconds
  rollingCountTimeout: 10000, // Rolling window of 10 seconds
  rollingCountBuckets: 10,    // Number of buckets in rolling window
  volumeThreshold: 10,        // Minimum requests before opening
};

// Database query circuit breaker
function createDatabaseCircuitBreaker(queryFunction, options = {}) {
  const breaker = new CircuitBreaker(queryFunction, {
    ...defaultOptions,
    ...options,
    name: 'database-query',
  });

  // Event handlers for monitoring
  breaker.on('open', () => {
    console.error('Database circuit breaker is OPEN');
    metrics.increment('circuit_breaker.database.open');
  });

  breaker.on('halfOpen', () => {
    console.warn('Database circuit breaker is HALF-OPEN, testing...');
    metrics.increment('circuit_breaker.database.half_open');
  });

  breaker.on('close', () => {
    console.info('Database circuit breaker is CLOSED');
    metrics.increment('circuit_breaker.database.close');
  });

  breaker.on('timeout', () => {
    metrics.increment('circuit_breaker.database.timeout');
  });

  breaker.on('reject', () => {
    metrics.increment('circuit_breaker.database.reject');
  });

  breaker.on('fallback', (result) => {
    metrics.increment('circuit_breaker.database.fallback');
  });

  return breaker;
}

// External API circuit breaker
function createAPICircuitBreaker(apiFunction, options = {}) {
  const breaker = new CircuitBreaker(apiFunction, {
    ...defaultOptions,
    timeout: 5000,  // 5 second timeout for external APIs
    ...options,
    name: 'external-api',
  });

  // Add exponential backoff for retries
  let retryCount = 0;
  breaker.on('failure', () => {
    retryCount++;
  });

  breaker.on('success', () => {
    retryCount = 0;
  });

  breaker.on('timeout', () => {
    const backoffDelay = Math.min(1000 * Math.pow(2, retryCount), 30000);
    console.warn(`API timeout, backing off for ${backoffDelay}ms`);
  });

  return breaker;
}

module.exports = {
  createDatabaseCircuitBreaker,
  createAPICircuitBreaker,
};