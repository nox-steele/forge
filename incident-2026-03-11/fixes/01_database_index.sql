-- IMMEDIATE FIX: Add missing index on users table
CREATE INDEX CONCURRENTLY idx_users_id ON users(id);
CREATE INDEX CONCURRENTLY idx_users_email ON users(email);
CREATE INDEX CONCURRENTLY idx_users_created_at ON users(created_at);

-- Add index for order queries
CREATE INDEX CONCURRENTLY idx_orders_user_id_created_at ON orders(user_id, created_at DESC);

-- Analyze tables to update statistics
ANALYZE users;
ANALYZE orders;

-- Kill long-running queries (run with caution)
SELECT pg_terminate_backend(pid) 
FROM pg_stat_activity 
WHERE state = 'active' 
  AND query_start < NOW() - INTERVAL '5 minutes'
  AND query NOT LIKE '%pg_stat_activity%';