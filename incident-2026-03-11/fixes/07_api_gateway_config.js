// API Gateway configuration with timeouts and rate limiting
// File: src/gateway/config.js

const rateLimit = require('express-rate-limit');
const slowDown = require('express-slow-down');
const timeout = require('connect-timeout');

// Timeout configuration per endpoint
const timeoutConfig = {
  default: 10000,        // 10 seconds default
  endpoints: {
    '/api/v1/users/profile': 5000,      // 5 seconds for user profile
    '/api/v1/orders/list': 8000,        // 8 seconds for order list
    '/api/v1/payments/process': 15000,  // 15 seconds for payment processing
    '/api/v1/reports/*': 30000,         // 30 seconds for reports
  },
};

// Rate limiting configuration
const rateLimitConfig = {
  // Global rate limit
  global: rateLimit({
    windowMs: 60 * 1000,       // 1 minute window
    max: 100,                  // 100 requests per minute
    message: 'Too many requests, please try again later.',
    standardHeaders: true,     // Return rate limit info in headers
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        error: 'Too Many Requests',
        message: 'Rate limit exceeded',
        retryAfter: req.rateLimit.resetTime,
      });
    },
  }),
  
  // Strict limit for auth endpoints
  auth: rateLimit({
    windowMs: 15 * 60 * 1000,  // 15 minutes
    max: 5,                    // 5 requests per 15 minutes
    skipSuccessfulRequests: true,
  }),
  
  // Adaptive rate limiting based on response time
  adaptive: slowDown({
    windowMs: 60 * 1000,       // 1 minute
    delayAfter: 50,            // Allow 50 requests per minute at full speed
    delayMs: 100,              // Add 100ms delay per request after limit
    maxDelayMs: 2000,          // Maximum delay of 2 seconds
  }),
};

// Request queuing configuration
const queueConfig = {
  maxQueueSize: 1000,          // Maximum requests in queue
  maxConcurrent: 200,          // Maximum concurrent requests
  queueTimeout: 30000,         // 30 second queue timeout
};

// Middleware to apply timeouts
function applyTimeout() {
  return (req, res, next) => {
    // Find matching timeout configuration
    let timeoutMs = timeoutConfig.default;
    
    for (const [path, ms] of Object.entries(timeoutConfig.endpoints)) {
      if (path.endsWith('*')) {
        const prefix = path.slice(0, -1);
        if (req.path.startsWith(prefix)) {
          timeoutMs = ms;
          break;
        }
      } else if (req.path === path) {
        timeoutMs = ms;
        break;
      }
    }
    
    // Apply timeout
    req.setTimeout(timeoutMs);
    timeout(timeoutMs)(req, res, next);
  };
}

// Handle timeout errors
function handleTimeout(req, res, next) {
  if (!req.timedout) {
    next();
    return;
  }
  
  res.status(503).json({
    error: 'Service Unavailable',
    message: 'Request timeout',
    timeout: req.timeout,
  });
}

// Request queue implementation
class RequestQueue {
  constructor(config) {
    this.config = config;
    this.queue = [];
    this.active = 0;
  }
  
  async add(handler) {
    // Check queue size
    if (this.queue.length >= this.config.maxQueueSize) {
      throw new Error('Request queue full');
    }
    
    // Add to queue
    return new Promise((resolve, reject) => {
      const request = {
        handler,
        resolve,
        reject,
        timestamp: Date.now(),
      };
      
      this.queue.push(request);
      this.process();
    });
  }
  
  async process() {
    // Check if we can process more requests
    if (this.active >= this.config.maxConcurrent || this.queue.length === 0) {
      return;
    }
    
    const request = this.queue.shift();
    
    // Check if request has timed out in queue
    if (Date.now() - request.timestamp > this.config.queueTimeout) {
      request.reject(new Error('Request timed out in queue'));
      this.process(); // Process next request
      return;
    }
    
    this.active++;
    
    try {
      const result = await request.handler();
      request.resolve(result);
    } catch (error) {
      request.reject(error);
    } finally {
      this.active--;
      this.process(); // Process next request
    }
  }
  
  getStats() {
    return {
      queued: this.queue.length,
      active: this.active,
      total: this.queue.length + this.active,
    };
  }
}

// Circuit breaker for upstream services
const CircuitBreaker = require('opossum');

function createUpstreamBreaker(name, service) {
  const options = {
    timeout: 5000,                    // 5 second timeout
    errorThresholdPercentage: 50,     // Open at 50% error rate
    resetTimeout: 30000,              // Try again after 30 seconds
    rollingCountTimeout: 10000,       // 10 second rolling window
    volumeThreshold: 10,              // Need 10 requests to evaluate
  };
  
  const breaker = new CircuitBreaker(service, options);
  
  // Add fallback
  breaker.fallback((error) => {
    return {
      error: 'Service temporarily unavailable',
      service: name,
      fallback: true,
    };
  });
  
  return breaker;
}

// Health check endpoint
function createHealthCheck(dependencies) {
  return async (req, res) => {
    const checks = {};
    const checkPromises = [];
    
    // Check each dependency
    for (const [name, check] of Object.entries(dependencies)) {
      checkPromises.push(
        check()
          .then(() => {
            checks[name] = { status: 'healthy' };
          })
          .catch((error) => {
            checks[name] = { 
              status: 'unhealthy', 
              error: error.message,
            };
          })
      );
    }
    
    // Wait for all checks with timeout
    await Promise.race([
      Promise.all(checkPromises),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
    
    // Determine overall health
    const healthy = Object.values(checks).every(c => c.status === 'healthy');
    const status = healthy ? 200 : 503;
    
    res.status(status).json({
      status: healthy ? 'healthy' : 'unhealthy',
      timestamp: new Date().toISOString(),
      checks,
    });
  };
}

module.exports = {
  timeoutConfig,
  rateLimitConfig,
  queueConfig,
  applyTimeout,
  handleTimeout,
  RequestQueue,
  createUpstreamBreaker,
  createHealthCheck,
};