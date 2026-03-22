#!/bin/bash
# Rollback script for reliability fixes

set -e

echo "========================================="
echo "Rolling back reliability fixes"
echo "Date: $(date)"
echo "========================================="

# Color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log() {
    echo -e "${GREEN}[$(date '+%Y-%m-%d %H:%M:%S')]${NC} $1"
}

error() {
    echo -e "${RED}[$(date '+%Y-%m-%d %H:%M:%S')] ERROR:${NC} $1"
}

# Confirm rollback
read -p "Are you sure you want to rollback? This will restore previous configuration. (y/n) " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "Rollback cancelled"
    exit 0
fi

# Step 1: Restore configuration files
log "Restoring configuration files..."
cp src/config/database.js.bak src/config/database.js
cp src/gateway/config.js.bak src/gateway/config.js || true

# Step 2: Restore services
log "Restoring service files..."
cp src/services/userService.js.bak src/services/userService.js

# Step 3: Restart services
log "Restarting services..."
pm2 reload all

# Step 4: Verify rollback
sleep 10
HEALTH_RESPONSE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/health)
if [ "$HEALTH_RESPONSE" -eq 200 ]; then
    log "Rollback completed successfully"
else
    error "Health check failed after rollback"
fi

echo -e "${GREEN}Rollback completed${NC}"