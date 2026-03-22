// Retry logic with exponential backoff
// File: src/utils/retryWithBackoff.js

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

class RetryError extends Error {
  constructor(message, attempts, lastError) {
    super(message);
    this.name = 'RetryError';
    this.attempts = attempts;
    this.lastError = lastError;
  }
}

/**
 * Retry a function with exponential backoff
 * @param {Function} fn - Function to retry
 * @param {Object} options - Retry options
 * @returns {Promise} - Result of the function
 */
async function retryWithBackoff(fn, options = {}) {
  const {
    maxAttempts = 3,
    initialDelay = 100,
    maxDelay = 30000,
    factor = 2,
    jitter = true,
    shouldRetry = (error) => true,
    onRetry = () => {},
  } = options;

  let lastError;
  
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      // Attempt the operation
      const result = await fn(attempt);
      
      // Success - log metrics
      if (attempt > 1) {
        metrics.increment('retry.success', {
          attempts: attempt,
          operation: options.name || 'unknown',
        });
      }
      
      return result;
      
    } catch (error) {
      lastError = error;
      
      // Check if we should retry this error
      if (!shouldRetry(error)) {
        throw error;
      }
      
      // Check if we've exhausted attempts
      if (attempt === maxAttempts) {
        throw new RetryError(
          `Failed after ${maxAttempts} attempts: ${error.message}`,
          maxAttempts,
          error
        );
      }
      
      // Calculate backoff delay
      let delay = Math.min(
        initialDelay * Math.pow(factor, attempt - 1),
        maxDelay
      );
      
      // Add jitter to prevent thundering herd
      if (jitter) {
        delay = delay * (0.5 + Math.random() * 0.5);
      }
      
      // Log retry attempt
      console.warn(
        `Retry attempt ${attempt}/${maxAttempts} after ${Math.round(delay)}ms`,
        { error: error.message }
      );
      
      // Call retry callback
      onRetry(error, attempt, delay);
      
      // Log metrics
      metrics.increment('retry.attempt', {
        attempt,
        operation: options.name || 'unknown',
      });
      
      // Wait before retrying
      await wait(delay);
    }
  }
}

// Specific retry strategies for different operations
const retryStrategies = {
  // Database operations - retry on connection errors
  database: {
    maxAttempts: 3,
    initialDelay: 100,
    shouldRetry: (error) => {
      const retryableCodes = [
        'ECONNREFUSED',
        'ETIMEDOUT',
        'ENOTFOUND',
        'ECONNRESET',
        '57P03', // cannot_connect_now
        '53300', // too_many_connections
      ];
      
      return retryableCodes.some(code => 
        error.code === code || error.message.includes(code)
      );
    },
  },
  
  // External API calls - retry on network errors and 5xx
  externalAPI: {
    maxAttempts: 4,
    initialDelay: 500,
    maxDelay: 10000,
    shouldRetry: (error) => {
      // Network errors
      if (error.code && ['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND'].includes(error.code)) {
        return true;
      }
      
      // HTTP 5xx errors
      if (error.response && error.response.status >= 500) {
        return true;
      }
      
      // Rate limiting (429)
      if (error.response && error.response.status === 429) {
        return true;
      }
      
      return false;
    },
  },
};

// Example usage with database query
async function queryWithRetry(pool, query, params) {
  return retryWithBackoff(
    async (attempt) => {
      const client = await pool.connect();
      try {
        const result = await client.query(query, params);
        return result;
      } finally {
        client.release();
      }
    },
    {
      ...retryStrategies.database,
      name: 'database_query',
      onRetry: (error, attempt) => {
        console.error(`Database query failed (attempt ${attempt}):`, error.message);
      },
    }
  );
}

module.exports = {
  retryWithBackoff,
  retryStrategies,
  queryWithRetry,
  RetryError,
};