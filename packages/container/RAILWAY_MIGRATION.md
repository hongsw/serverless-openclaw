# Container Migration for Railway

This document outlines the changes needed to migrate the OpenClaw container from AWS Fargate to Railway.

## Changes Required

### 1. Remove S3 Sync (DONE in planning)
- ❌ Delete `src/s3-sync.ts`
- ❌ Remove `restoreFromS3` and `syncToS3` calls from `index.ts`
- ✅ Railway persistent volumes mount at `/data/workspace` - no sync needed

### 2. Update Environment Variables
Replace AWS-specific env vars:
```diff
- DATA_BUCKET
- TASK_ARN
- CLUSTER_ARN
- ECS_CONTAINER_METADATA_URI_V4
+ RAILWAY_SERVICE_ID (for logging/metrics)
+ DATABASE_URL (PostgreSQL connection string)
```

Keep existing vars:
- `BRIDGE_AUTH_TOKEN`
- `OPENCLAW_GATEWAY_TOKEN`
- `USER_ID`
- `CALLBACK_URL`
- `ANTHROPIC_API_KEY`

### 3. Remove AWS SDK Dependencies
Files to update:
- `src/index.ts`: Remove DynamoDB, ECS, EC2 clients
- `src/lifecycle.ts`: Replace DynamoDB with PostgreSQL
- `src/conversation-store.ts`: Replace DynamoDB with PostgreSQL
- `src/discover-public-ip.ts`: Remove ECS/EC2 discovery (Railway provides `RAILWAY_PUBLIC_DOMAIN`)
- `src/metrics.ts`: Remove CloudWatch metrics (optional for Railway)

### 4. Database Migration (DynamoDB → PostgreSQL)
Files using DynamoDB:
- `src/lifecycle.ts` - Task state management
- `src/conversation-store.ts` - Message history
- `src/pending-messages.ts` - Cold start queue

Replace with:
```typescript
import { Pool } from 'pg';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Example query
await pool.query(
  'INSERT INTO conversations (user_id, conversation_id, timestamp, role, content, channel) VALUES ($1, $2, $3, $4, $5, $6)',
  [userId, conversationId, timestamp, role, content, channel]
);
```

### 5. Railway-Specific Features
- Health endpoint already exists in Bridge
- No changes needed for OpenClaw Gateway connection
- Auto-sleep handled by Railway platform (no code changes)

## Migration Checklist

- [ ] Remove S3 sync code
- [ ] Update environment variable validation in `index.ts`
- [ ] Replace DynamoDB clients with PostgreSQL pool
- [ ] Update lifecycle manager for PostgreSQL
- [ ] Update conversation store for PostgreSQL
- [ ] Update pending messages for PostgreSQL
- [ ] Remove ECS/EC2 discovery logic
- [ ] Update Dockerfile to use Railway base image (if needed)
- [ ] Test container locally with PostgreSQL
- [ ] Deploy to Railway and verify

## Testing
1. Start local PostgreSQL: `docker compose up -d`
2. Build container: `docker build -t openclaw-railway .`
3. Run container:
   ```bash
   docker run -e DATABASE_URL=postgresql://openclaw:openclaw_dev_password@host.docker.internal:5432/openclaw \
     -e BRIDGE_AUTH_TOKEN=test \
     -e OPENCLAW_GATEWAY_TOKEN=test \
     -e USER_ID=test-user \
     -e CALLBACK_URL=http://localhost:3001 \
     -e ANTHROPIC_API_KEY=$ANTHROPIC_API_KEY \
     openclaw-railway
   ```
