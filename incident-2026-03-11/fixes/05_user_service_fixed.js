// Fixed user service with reliability improvements
// File: src/services/userService.js

const pool = require('../config/database');
const { createDatabaseCircuitBreaker } = require('../utils/circuitBreaker');
const { queryWithRetry } = require('../utils/retryWithBackoff');
const { LRUCache } = require('lru-cache');

// Create cache for frequently accessed data
const userCache = new LRUCache({
  max: 1000,              // Maximum number of items
  ttl: 1000 * 60 * 5,     // 5 minute TTL
  updateAgeOnGet: true,   // Refresh TTL on access
});

// Wrap database queries in circuit breaker
const dbCircuitBreaker = createDatabaseCircuitBreaker(async (query, params) => {
  return queryWithRetry(pool, query, params);
});

class UserService {
  /**
   * Get user by ID with caching and circuit breaker
   */
  static async getUserById(userId) {
    // Check cache first
    const cached = userCache.get(userId);
    if (cached) {
      metrics.increment('cache.hit', { service: 'user' });
      return cached;
    }
    
    metrics.increment('cache.miss', { service: 'user' });
    
    try {
      // Use circuit breaker for database query
      const result = await dbCircuitBreaker.fire(
        'SELECT id, email, name, created_at, updated_at FROM users WHERE id = $1',
        [userId]
      );
      
      if (result.rows.length === 0) {
        return null;
      }
      
      const user = result.rows[0];
      
      // Cache the result
      userCache.set(userId, user);
      
      return user;
      
    } catch (error) {
      // Handle circuit breaker open state
      if (error.name === 'CircuitBreakerOpenError') {
        console.error('Circuit breaker is open, using fallback');
        
        // Try to return stale cache if available
        const stale = userCache.get(userId, { allowStale: true });
        if (stale) {
          metrics.increment('cache.stale_hit', { service: 'user' });
          return stale;
        }
        
        throw new Error('User service temporarily unavailable');
      }
      
      throw error;
    }
  }
  
  /**
   * Get user profile with optimized query
   */
  static async getUserProfile(userId) {
    try {
      // Parallel queries with proper error handling
      const [userResult, preferencesResult, statsResult] = await Promise.allSettled([
        dbCircuitBreaker.fire(
          'SELECT id, email, name, avatar_url, bio FROM users WHERE id = $1',
          [userId]
        ),
        dbCircuitBreaker.fire(
          'SELECT * FROM user_preferences WHERE user_id = $1',
          [userId]
        ),
        dbCircuitBreaker.fire(
          'SELECT COUNT(*) as order_count FROM orders WHERE user_id = $1',
          [userId]
        ),
      ]);
      
      // Handle partial failures gracefully
      const profile = {
        user: userResult.status === 'fulfilled' ? userResult.value.rows[0] : null,
        preferences: preferencesResult.status === 'fulfilled' 
          ? preferencesResult.value.rows[0] 
          : { theme: 'light', notifications: true }, // Default values
        stats: statsResult.status === 'fulfilled'
          ? { orders: parseInt(statsResult.value.rows[0].order_count) }
          : { orders: 0 },
      };
      
      if (!profile.user) {
        throw new Error('User not found');
      }
      
      return profile;
      
    } catch (error) {
      console.error('Error fetching user profile:', error);
      throw error;
    }
  }
  
  /**
   * Update user with proper error handling
   */
  static async updateUser(userId, updates) {
    const client = await pool.connect();
    
    try {
      await client.query('BEGIN');
      
      // Build dynamic update query
      const fields = Object.keys(updates);
      const values = Object.values(updates);
      const setClause = fields.map((field, i) => `${field} = $${i + 2}`).join(', ');
      
      const query = `
        UPDATE users 
        SET ${setClause}, updated_at = NOW() 
        WHERE id = $1 
        RETURNING *
      `;
      
      const result = await client.query(query, [userId, ...values]);
      
      if (result.rows.length === 0) {
        throw new Error('User not found');
      }
      
      await client.query('COMMIT');
      
      // Invalidate cache
      userCache.delete(userId);
      
      return result.rows[0];
      
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  
  /**
   * Health check for the service
   */
  static async healthCheck() {
    const checks = {
      database: false,
      cache: false,
      circuitBreaker: false,
    };
    
    try {
      // Test database connection
      const result = await pool.query('SELECT 1');
      checks.database = result.rows.length > 0;
    } catch (error) {
      console.error('Database health check failed:', error);
    }
    
    // Test cache
    try {
      userCache.set('health', 'ok');
      checks.cache = userCache.get('health') === 'ok';
      userCache.delete('health');
    } catch (error) {
      console.error('Cache health check failed:', error);
    }
    
    // Check circuit breaker state
    checks.circuitBreaker = !dbCircuitBreaker.opened;
    
    const healthy = Object.values(checks).every(v => v === true);
    
    return {
      healthy,
      checks,
      timestamp: new Date().toISOString(),
    };
  }
}

module.exports = UserService;