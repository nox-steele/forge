// Database connection pool configuration fixes
// File: src/config/database.js

const { Pool } = require('pg');

// OLD CONFIGURATION (causing issues)
/*
const pool = new Pool({
  max: 20,                    // Too low for current load
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 0  // No timeout!
});
*/

// NEW CONFIGURATION (with fixes)
const pool = new Pool({
  // Increase pool size based on load analysis
  max: 50,                          // Increased from 20
  min: 10,                          // Maintain minimum connections
  
  // Connection lifecycle settings
  idleTimeoutMillis: 30000,         // Close idle connections after 30s
  connectionTimeoutMillis: 10000,   // Timeout connection attempts after 10s
  
  // Query execution settings
  query_timeout: 5000,              // Kill queries after 5s
  statement_timeout: 5000,          // PostgreSQL level timeout
  
  // Connection retry logic
  retryDelay: 100,                  // Wait before retry
  retryLimit: 3,                    // Max retry attempts
  
  // Health check
  healthCheckInterval: 30000,       // Check connection health every 30s
});

// Add connection event handlers
pool.on('error', (err, client) => {
  console.error('Unexpected error on idle client', err);
  // Send to monitoring system
  metrics.increment('database.connection.error');
});

pool.on('connect', (client) => {
  // Set statement timeout per connection
  client.query('SET statement_timeout = 5000');
});

pool.on('acquire', (client) => {
  metrics.gauge('database.connections.active', pool.totalCount);
});

pool.on('release', (client) => {
  metrics.gauge('database.connections.idle', pool.idleCount);
});

module.exports = pool;