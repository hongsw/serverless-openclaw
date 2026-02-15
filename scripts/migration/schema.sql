-- PostgreSQL schema for Serverless OpenClaw
-- Migrated from AWS DynamoDB single-table design
-- Created: 2026-02-16

-- Note: pg_cron is optional for TTL cleanup
-- Alternative: Application-level cleanup in Gateway service
-- DO $$
-- BEGIN
--   CREATE EXTENSION IF NOT EXISTS pg_cron;
-- EXCEPTION WHEN OTHERS THEN
--   RAISE NOTICE 'pg_cron extension not available, using application-level cleanup';
-- END $$;

-- ============================================================================
-- TABLE: conversations
-- Maps from: DynamoDB Conversations table
-- PK: USER#{userId}, SK: CONV#{id}#MSG#{ts}
-- ============================================================================
CREATE TABLE IF NOT EXISTS conversations (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(255) NOT NULL,
  conversation_id VARCHAR(255) NOT NULL,
  timestamp BIGINT NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  channel VARCHAR(20) NOT NULL CHECK (channel IN ('web', 'telegram')),
  metadata JSONB,
  expires_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Indexes for conversations
CREATE INDEX IF NOT EXISTS idx_conversations_user_conv
  ON conversations(user_id, conversation_id, timestamp);

CREATE INDEX IF NOT EXISTS idx_conversations_expires
  ON conversations(expires_at)
  WHERE expires_at IS NOT NULL;

-- ============================================================================
-- TABLE: settings
-- Maps from: DynamoDB Settings table
-- PK: USER#{userId}, SK: SETTING#{key}
-- Stores OTP linking and user preferences
-- ============================================================================
CREATE TABLE IF NOT EXISTS settings (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(255) NOT NULL,
  key VARCHAR(255) NOT NULL,
  value JSONB NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (user_id, key)
);

-- Index for settings lookups
CREATE INDEX IF NOT EXISTS idx_settings_user
  ON settings(user_id);

-- ============================================================================
-- TABLE: task_state
-- Maps from: DynamoDB TaskState table
-- PK: USER#{userId}
-- Tracks container lifecycle (Idle, Starting, Running, Stopping)
-- ============================================================================
CREATE TABLE IF NOT EXISTS task_state (
  user_id VARCHAR(255) PRIMARY KEY,
  task_arn VARCHAR(255),
  status VARCHAR(20) NOT NULL CHECK (status IN ('Idle', 'Starting', 'Running', 'Stopping')),
  railway_url VARCHAR(255),
  started_at TIMESTAMP NOT NULL,
  last_activity TIMESTAMP NOT NULL,
  expires_at TIMESTAMP
);

-- Indexes for task_state
CREATE INDEX IF NOT EXISTS idx_task_state_status
  ON task_state(status);

CREATE INDEX IF NOT EXISTS idx_task_state_expires
  ON task_state(expires_at)
  WHERE expires_at IS NOT NULL;

-- ============================================================================
-- TABLE: connections
-- Maps from: DynamoDB Connections table
-- PK: CONN#{connId}
-- GSI: userId-index
-- Tracks active WebSocket connections
-- ============================================================================
CREATE TABLE IF NOT EXISTS connections (
  connection_id VARCHAR(255) PRIMARY KEY,
  user_id VARCHAR(255) NOT NULL,
  connected_at TIMESTAMP DEFAULT NOW(),
  expires_at TIMESTAMP
);

-- Indexes for connections
CREATE INDEX IF NOT EXISTS idx_connections_user
  ON connections(user_id);

CREATE INDEX IF NOT EXISTS idx_connections_expires
  ON connections(expires_at)
  WHERE expires_at IS NOT NULL;

-- ============================================================================
-- TABLE: pending_messages
-- Maps from: DynamoDB PendingMessages table
-- PK: USER#{userId}, SK: MSG#{ts}#{uuid}
-- Queue for messages during container cold start (5-minute TTL)
-- ============================================================================
CREATE TABLE IF NOT EXISTS pending_messages (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(255) NOT NULL,
  timestamp BIGINT NOT NULL,
  uuid VARCHAR(50) NOT NULL,
  message TEXT NOT NULL,
  channel VARCHAR(20) NOT NULL CHECK (channel IN ('web', 'telegram')),
  connection_id VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  expires_at TIMESTAMP NOT NULL,
  UNIQUE (user_id, timestamp, uuid)
);

-- Indexes for pending_messages
CREATE INDEX IF NOT EXISTS idx_pending_messages_user
  ON pending_messages(user_id);

CREATE INDEX IF NOT EXISTS idx_pending_messages_expires
  ON pending_messages(expires_at);

-- ============================================================================
-- TTL CLEANUP (replaces DynamoDB TTL)
-- Option 1: pg_cron (if available)
-- Option 2: Application-level cleanup in Gateway service
-- ============================================================================

-- Uncomment if pg_cron is available:
-- SELECT cron.schedule(
--   'cleanup-expired-records',
--   '*/5 * * * *',
--   $$
--   DELETE FROM conversations WHERE expires_at < NOW();
--   DELETE FROM connections WHERE expires_at < NOW();
--   DELETE FROM pending_messages WHERE expires_at < NOW();
--   DELETE FROM task_state WHERE expires_at < NOW();
--   $$
-- );

-- Manual cleanup function (can be called from application)
CREATE OR REPLACE FUNCTION cleanup_expired_records()
RETURNS TABLE(table_name TEXT, deleted_count BIGINT) AS $$
BEGIN
  RETURN QUERY
  WITH conversations_deleted AS (
    DELETE FROM conversations WHERE expires_at < NOW()
    RETURNING 1
  ),
  connections_deleted AS (
    DELETE FROM connections WHERE expires_at < NOW()
    RETURNING 1
  ),
  pending_messages_deleted AS (
    DELETE FROM pending_messages WHERE expires_at < NOW()
    RETURNING 1
  ),
  task_state_deleted AS (
    DELETE FROM task_state WHERE expires_at < NOW()
    RETURNING 1
  )
  SELECT 'conversations'::TEXT, COUNT(*)::BIGINT FROM conversations_deleted
  UNION ALL
  SELECT 'connections'::TEXT, COUNT(*)::BIGINT FROM connections_deleted
  UNION ALL
  SELECT 'pending_messages'::TEXT, COUNT(*)::BIGINT FROM pending_messages_deleted
  UNION ALL
  SELECT 'task_state'::TEXT, COUNT(*)::BIGINT FROM task_state_deleted;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- VERIFICATION QUERIES
-- ============================================================================
-- Verify tables created
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
AND table_type = 'BASE TABLE'
ORDER BY table_name;

-- Verify indexes created
SELECT
  schemaname,
  tablename,
  indexname
FROM pg_indexes
WHERE schemaname = 'public'
ORDER BY tablename, indexname;

-- Verify cleanup function created
SELECT routine_name
FROM information_schema.routines
WHERE routine_schema = 'public'
AND routine_name = 'cleanup_expired_records';
