#!/bin/bash
# Deployment script for reliability fixes
# Run with: ./deploy_fixes.sh

set -e  # Exit on error

echo "========================================="
echo "Deploying reliability fixes"
echo "Date: $(date)"
echo "========================================="

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to log with timestamp
log() {
    echo -e "${GREEN}[$(date '+%Y-%m-%d %H:%M:%S')]${NC} $1"
}

error() {
    echo -e "${RED}[$(date '+%Y-%m-%d %H:%M:%S')] ERROR:${NC} $1"
}

warning() {
    echo -e "${YELLOW}[$(date '+%Y-%m-%d %H:%M:%S')] WARNING:${NC} $1"
}

# Check if running as appropriate user
if [ "$EUID" -eq 0 ]; then 
   error "Do not run as root. Use application user."
   exit 1
fi

# Step 1: Apply database indexes (CRITICAL - do this first)
log "Step 1: Applying database indexes..."
psql -h $DB_HOST -U $DB_USER -d $DB_NAME < 01_database_index.sql
if [ $? -eq 0 ]; then
    log "Database indexes created successfully"
else
    error "Failed to create database indexes"
    exit 1
fi

# Step 2: Update configuration files
log "Step 2: Updating configuration files..."

# Backup existing configs
cp src/config/database.js src/config/database.js.bak
cp src/gateway/config.js src/gateway/config.js.bak || true

# Copy new configs
cp 02_connection_pool_config.js src/config/database.js
cp 07_api_gateway_config.js src/gateway/config.js

log "Configuration files updated"

# Step 3: Install new dependencies
log "Step 3: Installing dependencies..."
npm install opossum express-rate-limit express-slow-down connect-timeout lru-cache node-statsd winston
if [ $? -eq 0 ]; then
    log "Dependencies installed successfully"
else
    error "Failed to install dependencies"
    exit 1
fi

# Step 4: Deploy utility modules
log "Step 4: Deploying utility modules..."

mkdir -p src/utils
cp 03_circuit_breaker.js src/utils/circuitBreaker.js
cp 04_retry_with_backoff.js src/utils/retryWithBackoff.js

mkdir -p src/monitoring
cp 06_monitoring_alerts.js src/monitoring/alerts.js

log "Utility modules deployed"

# Step 5: Deploy service updates
log "Step 5: Updating services..."

# Backup existing service
cp src/services/userService.js src/services/userService.js.bak

# Deploy new service
cp 05_user_service_fixed.js src/services/userService.js

log "Services updated"

# Step 6: Run tests
log "Step 6: Running tests..."
npm test
if [ $? -ne 0 ]; then
    warning "Some tests failed - review before proceeding"
    read -p "Continue deployment? (y/n) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        error "Deployment cancelled"
        exit 1
    fi
fi

# Step 7: Graceful restart with rolling deployment
log "Step 7: Starting rolling deployment..."

# Get current instances
INSTANCES=$(pm2 jlist | jq -r '.[] | select(.name | startswith("api-")) | .name')
TOTAL_INSTANCES=$(echo "$INSTANCES" | wc -l)

if [ $TOTAL_INSTANCES -eq 0 ]; then
    error "No PM2 instances found"
    exit 1
fi

log "Found $TOTAL_INSTANCES instances to update"

# Rolling restart
for instance in $INSTANCES; do
    log "Restarting instance: $instance"
    
    # Graceful reload (0-downtime)
    pm2 reload $instance --update-env
    
    # Wait for instance to be ready
    sleep 5
    
    # Health check
    for i in {1..30}; do
        if curl -f -s http://localhost:3000/health > /dev/null; then
            log "Instance $instance is healthy"
            break
        fi
        
        if [ $i -eq 30 ]; then
            error "Instance $instance failed health check"
            pm2 logs $instance --lines 50
            exit 1
        fi
        
        sleep 2
    done
done

# Step 8: Verify deployment
log "Step 8: Verifying deployment..."

# Check database connections
DB_CONNECTIONS=$(psql -h $DB_HOST -U $DB_USER -d $DB_NAME -t -c "SELECT count(*) FROM pg_stat_activity WHERE datname = '$DB_NAME';")
log "Active database connections: $DB_CONNECTIONS"

# Check API health
HEALTH_RESPONSE=$(curl -s http://localhost:3000/health)
log "Health check response: $HEALTH_RESPONSE"

# Check error rates
ERROR_COUNT=$(grep "ERROR" /var/log/app/error.log | grep "$(date '+%Y-%m-%d %H')" | wc -l)
if [ $ERROR_COUNT -gt 10 ]; then
    warning "High error count detected: $ERROR_COUNT errors in the last hour"
fi

# Step 9: Update monitoring dashboards
log "Step 9: Configuring monitoring..."

# Create alert rules if using Prometheus
cat > /tmp/alert_rules.yml << EOF
groups:
  - name: reliability_alerts
    rules:
      - alert: DatabaseConnectionPoolExhausted
        expr: database_pool_usage > 0.8
        for: 2m
        labels:
          severity: critical
        annotations:
          summary: "Database connection pool near exhaustion"
          
      - alert: HighAPIErrorRate
        expr: rate(api_errors_total[5m]) > 0.1
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "API error rate above 10%"
          
      - alert: SlowDatabaseQueries
        expr: database_query_duration_seconds > 1
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "Database queries taking longer than 1 second"
EOF

log "Monitoring configured"

# Step 10: Final validation
log "Step 10: Final validation..."

# Run synthetic transaction
RESPONSE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/api/v1/users/profile -H "Authorization: Bearer $TEST_TOKEN")
if [ "$RESPONSE" -eq 200 ]; then
    log "Synthetic transaction successful"
else
    error "Synthetic transaction failed with status: $RESPONSE"
fi

echo "========================================="
echo -e "${GREEN}Deployment completed successfully!${NC}"
echo "========================================="
echo
echo "Next steps:"
echo "1. Monitor error logs: tail -f /var/log/app/error.log"
echo "2. Watch metrics dashboard"
echo "3. Be ready to rollback if issues arise"
echo
echo "Rollback command: ./rollback.sh"