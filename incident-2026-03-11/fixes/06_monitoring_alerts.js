// Enhanced monitoring and alerting configuration
// File: src/monitoring/alerts.js

const { StatsD } = require('node-statsd');
const winston = require('winston');

// Initialize StatsD client
const metrics = new StatsD({
  host: process.env.STATSD_HOST || 'localhost',
  port: 8125,
  prefix: 'app.',
});

// Configure structured logging
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: process.env.SERVICE_NAME || 'unknown' },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      ),
    }),
    new winston.transports.File({ filename: 'error.log', level: 'error' }),
    new winston.transports.File({ filename: 'combined.log' }),
  ],
});

// Alert thresholds configuration
const alertThresholds = {
  database: {
    connectionPoolUsage: 0.8,      // Alert at 80% pool usage
    queryDuration: 1000,           // Alert on queries > 1s
    errorRate: 0.05,              // Alert at 5% error rate
  },
  api: {
    responseTime: 2000,           // Alert on responses > 2s
    errorRate: 0.1,              // Alert at 10% error rate
    requestsPerSecond: 1000,      // Alert at high load
  },
  system: {
    memoryUsage: 0.85,           // Alert at 85% memory
    cpuUsage: 0.8,               // Alert at 80% CPU
  },
};

// Monitor database connections
function monitorDatabasePool(pool) {
  setInterval(() => {
    const stats = {
      total: pool.totalCount,
      idle: pool.idleCount,
      waiting: pool.waitingCount,
    };
    
    const usage = stats.total / pool.options.max;
    
    // Send metrics
    metrics.gauge('database.pool.total', stats.total);
    metrics.gauge('database.pool.idle', stats.idle);
    metrics.gauge('database.pool.waiting', stats.waiting);
    metrics.gauge('database.pool.usage', usage);
    
    // Check threshold
    if (usage > alertThresholds.database.connectionPoolUsage) {
      logger.error('Database connection pool critical', {
        usage: `${Math.round(usage * 100)}%`,
        waiting: stats.waiting,
        alert: 'connection_pool_exhaustion',
      });
      
      sendAlert({
        severity: 'critical',
        title: 'Database Connection Pool Exhaustion',
        message: `Pool usage at ${Math.round(usage * 100)}% with ${stats.waiting} requests waiting`,
        runbook: 'https://wiki.internal/runbooks/database-pool-exhaustion',
      });
    }
  }, 10000); // Check every 10 seconds
}

// Monitor query performance
function monitorQueryPerformance(query, duration, success) {
  // Extract query type (SELECT, INSERT, UPDATE, DELETE)
  const queryType = query.trim().split(' ')[0].toUpperCase();
  
  // Send metrics
  metrics.timing(`database.query.duration.${queryType.toLowerCase()}`, duration);
  
  if (!success) {
    metrics.increment(`database.query.error.${queryType.toLowerCase()}`);
  }
  
  // Check threshold
  if (duration > alertThresholds.database.queryDuration) {
    logger.warn('Slow database query detected', {
      query: query.substring(0, 100),
      duration: `${duration}ms`,
      threshold: `${alertThresholds.database.queryDuration}ms`,
    });
    
    // Track slow query patterns
    metrics.increment('database.slow_queries', {
      query_type: queryType,
    });
  }
}

// Monitor API endpoints
function monitorAPIEndpoint(req, res, duration) {
  const route = req.route ? req.route.path : 'unknown';
  const method = req.method;
  const status = res.statusCode;
  
  // Send metrics
  metrics.timing(`api.response_time.${method.toLowerCase()}.${route}`, duration);
  metrics.increment(`api.requests.${method.toLowerCase()}.${route}.${status}`);
  
  // Check for errors
  if (status >= 500) {
    metrics.increment('api.errors.5xx');
    logger.error('API 5xx error', {
      method,
      route,
      status,
      duration,
      error: res.locals.error,
    });
  } else if (status >= 400) {
    metrics.increment('api.errors.4xx');
  }
  
  // Check response time threshold
  if (duration > alertThresholds.api.responseTime) {
    logger.warn('Slow API response', {
      method,
      route,
      duration: `${duration}ms`,
      threshold: `${alertThresholds.api.responseTime}ms`,
    });
  }
}

// System resource monitoring
function monitorSystemResources() {
  setInterval(() => {
    const usage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();
    
    // Memory metrics
    const heapUsed = usage.heapUsed / 1024 / 1024; // MB
    const heapTotal = usage.heapTotal / 1024 / 1024; // MB
    const memoryUsage = heapUsed / heapTotal;
    
    metrics.gauge('system.memory.heap_used', heapUsed);
    metrics.gauge('system.memory.heap_total', heapTotal);
    metrics.gauge('system.memory.usage', memoryUsage);
    
    // CPU metrics
    metrics.gauge('system.cpu.user', cpuUsage.user);
    metrics.gauge('system.cpu.system', cpuUsage.system);
    
    // Check thresholds
    if (memoryUsage > alertThresholds.system.memoryUsage) {
      logger.error('High memory usage detected', {
        usage: `${Math.round(memoryUsage * 100)}%`,
        heapUsed: `${Math.round(heapUsed)}MB`,
        alert: 'high_memory_usage',
      });
      
      sendAlert({
        severity: 'warning',
        title: 'High Memory Usage',
        message: `Memory usage at ${Math.round(memoryUsage * 100)}%`,
        runbook: 'https://wiki.internal/runbooks/high-memory-usage',
      });
    }
  }, 30000); // Check every 30 seconds
}

// Send alerts to monitoring system
async function sendAlert(alert) {
  // Integration with PagerDuty, Slack, etc.
  try {
    // Example: Send to Slack
    await fetch(process.env.SLACK_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `🚨 *${alert.title}*`,
        attachments: [{
          color: alert.severity === 'critical' ? 'danger' : 'warning',
          fields: [
            { title: 'Message', value: alert.message },
            { title: 'Runbook', value: alert.runbook },
            { title: 'Service', value: process.env.SERVICE_NAME || 'unknown' },
            { title: 'Time', value: new Date().toISOString() },
          ],
        }],
      }),
    });
  } catch (error) {
    logger.error('Failed to send alert', { error: error.message });
  }
}

// Express middleware for request monitoring
function requestMonitoringMiddleware() {
  return (req, res, next) => {
    const start = Date.now();
    
    // Override res.end to capture response
    const originalEnd = res.end;
    res.end = function(...args) {
      const duration = Date.now() - start;
      monitorAPIEndpoint(req, res, duration);
      originalEnd.apply(res, args);
    };
    
    next();
  };
}

module.exports = {
  metrics,
  logger,
  monitorDatabasePool,
  monitorQueryPerformance,
  monitorSystemResources,
  requestMonitoringMiddleware,
  sendAlert,
};