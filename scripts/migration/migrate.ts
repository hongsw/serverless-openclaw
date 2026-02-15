#!/usr/bin/env node
/**
 * DynamoDB to PostgreSQL Migration Script
 *
 * Exports data from AWS DynamoDB and imports into PostgreSQL
 * Transforms single-table design to normalized relational schema
 *
 * Usage:
 *   npm run migrate -- --dry-run    # Preview without making changes
 *   npm run migrate                 # Execute migration
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { Pool } from "pg";

// ============================================================================
// Configuration
// ============================================================================

const AWS_REGION = process.env.AWS_REGION || "us-east-1";
const DATABASE_URL = process.env.DATABASE_URL || "postgresql://openclaw:openclaw_dev_password@localhost:5432/openclaw";
const DRY_RUN = process.argv.includes("--dry-run");

const TABLE_NAMES = {
  CONVERSATIONS: process.env.CONVERSATIONS_TABLE || "ServerlessOpenClaw-Conversations",
  SETTINGS: process.env.SETTINGS_TABLE || "ServerlessOpenClaw-Settings",
  TASK_STATE: process.env.TASK_STATE_TABLE || "ServerlessOpenClaw-TaskState",
  CONNECTIONS: process.env.CONNECTIONS_TABLE || "ServerlessOpenClaw-Connections",
  PENDING_MESSAGES: process.env.PENDING_MESSAGES_TABLE || "ServerlessOpenClaw-PendingMessages",
};

// ============================================================================
// Clients
// ============================================================================

const dynamoClient = new DynamoDBClient({ region: AWS_REGION });
const ddb = DynamoDBDocumentClient.from(dynamoClient);
const pool = new Pool({ connectionString: DATABASE_URL });

// ============================================================================
// Transformation Functions
// ============================================================================

export function transformConversationItem(item: any) {
  // Extract from PK: USER#{userId}, SK: CONV#{conversationId}#MSG#{timestamp}
  const userId = item.PK.replace("USER#", "");
  const skParts = item.SK.split("#");
  const conversationId = skParts[1];
  const timestamp = parseInt(skParts[3], 10);

  return {
    user_id: userId,
    conversation_id: conversationId,
    timestamp: timestamp,
    role: item.role,
    content: item.content,
    channel: item.channel,
    metadata: item.metadata || null,
    expires_at: item.ttl ? new Date(item.ttl * 1000) : null,
  };
}

export function transformSettingsItem(item: any) {
  // Extract from PK: USER#{userId}, SK: SETTING#{key}
  const userId = item.PK.replace("USER#", "");
  const key = item.SK.replace("SETTING#", "");

  return {
    user_id: userId,
    key: key,
    value: item.value,
    updated_at: new Date(item.updatedAt),
  };
}

export function transformTaskStateItem(item: any) {
  // Extract from PK: USER#{userId}
  const userId = item.PK.replace("USER#", "");

  // Convert AWS publicIp to Railway URL (if exists)
  const railwayUrl = item.publicIp ? `http://${item.publicIp}:8080` : null;

  return {
    user_id: userId,
    task_arn: item.taskArn || null,
    status: item.status,
    railway_url: railwayUrl,
    started_at: new Date(item.startedAt),
    last_activity: new Date(item.lastActivity),
    expires_at: item.ttl ? new Date(item.ttl * 1000) : null,
  };
}

export function transformConnectionItem(item: any) {
  // Extract from PK: CONN#{connectionId}
  const connectionId = item.PK.replace("CONN#", "");

  return {
    connection_id: connectionId,
    user_id: item.userId,
    connected_at: new Date(item.connectedAt),
    expires_at: item.ttl ? new Date(item.ttl * 1000) : null,
  };
}

export function transformPendingMessageItem(item: any) {
  // Extract from PK: USER#{userId}, SK: MSG#{timestamp}#{uuid}
  const userId = item.PK.replace("USER#", "");
  const skParts = item.SK.split("#");
  const timestamp = parseInt(skParts[1], 10);
  const uuid = skParts[2];

  return {
    user_id: userId,
    timestamp: timestamp,
    uuid: uuid,
    message: item.message,
    channel: item.channel,
    connection_id: item.connectionId,
    created_at: new Date(item.createdAt),
    expires_at: new Date(item.ttl * 1000),
  };
}

// ============================================================================
// Migration Functions
// ============================================================================

async function scanDynamoDBTable(tableName: string): Promise<any[]> {
  console.log(`📥 Scanning DynamoDB table: ${tableName}`);

  const items: any[] = [];
  let lastEvaluatedKey: Record<string, any> | undefined = undefined;

  do {
    const result = await ddb.send(
      new ScanCommand({
        TableName: tableName,
        ExclusiveStartKey: lastEvaluatedKey,
      })
    );

    if (result.Items) {
      items.push(...result.Items);
    }

    lastEvaluatedKey = result.LastEvaluatedKey;
    console.log(`   Found ${items.length} items so far...`);
  } while (lastEvaluatedKey);

  console.log(`✅ Scanned ${items.length} items from ${tableName}`);
  return items;
}

async function migrateConversations() {
  console.log("\n📦 Migrating Conversations table...");

  const items = await scanDynamoDBTable(TABLE_NAMES.CONVERSATIONS);
  const transformed = items.map(transformConversationItem);

  if (DRY_RUN) {
    console.log(`   [DRY RUN] Would insert ${transformed.length} conversations`);
    console.log("   Sample:", transformed[0]);
    return { table: "conversations", count: transformed.length };
  }

  let inserted = 0;
  for (const row of transformed) {
    await pool.query(
      `INSERT INTO conversations (user_id, conversation_id, timestamp, role, content, channel, metadata, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [row.user_id, row.conversation_id, row.timestamp, row.role, row.content, row.channel, row.metadata, row.expires_at]
    );
    inserted++;
  }

  console.log(`✅ Inserted ${inserted} conversations`);
  return { table: "conversations", count: inserted };
}

async function migrateSettings() {
  console.log("\n📦 Migrating Settings table...");

  const items = await scanDynamoDBTable(TABLE_NAMES.SETTINGS);
  const transformed = items.map(transformSettingsItem);

  if (DRY_RUN) {
    console.log(`   [DRY RUN] Would insert ${transformed.length} settings`);
    console.log("   Sample:", transformed[0]);
    return { table: "settings", count: transformed.length };
  }

  let inserted = 0;
  for (const row of transformed) {
    await pool.query(
      `INSERT INTO settings (user_id, key, value, updated_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, key) DO UPDATE
       SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
      [row.user_id, row.key, row.value, row.updated_at]
    );
    inserted++;
  }

  console.log(`✅ Inserted ${inserted} settings`);
  return { table: "settings", count: inserted };
}

async function migrateTaskState() {
  console.log("\n📦 Migrating TaskState table...");

  const items = await scanDynamoDBTable(TABLE_NAMES.TASK_STATE);
  const transformed = items.map(transformTaskStateItem);

  if (DRY_RUN) {
    console.log(`   [DRY RUN] Would insert ${transformed.length} task states`);
    console.log("   Sample:", transformed[0]);
    return { table: "task_state", count: transformed.length };
  }

  let inserted = 0;
  for (const row of transformed) {
    await pool.query(
      `INSERT INTO task_state (user_id, task_arn, status, railway_url, started_at, last_activity, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id) DO UPDATE
       SET task_arn = EXCLUDED.task_arn, status = EXCLUDED.status, railway_url = EXCLUDED.railway_url,
           started_at = EXCLUDED.started_at, last_activity = EXCLUDED.last_activity, expires_at = EXCLUDED.expires_at`,
      [row.user_id, row.task_arn, row.status, row.railway_url, row.started_at, row.last_activity, row.expires_at]
    );
    inserted++;
  }

  console.log(`✅ Inserted ${inserted} task states`);
  return { table: "task_state", count: inserted };
}

async function migrateConnections() {
  console.log("\n📦 Migrating Connections table...");

  const items = await scanDynamoDBTable(TABLE_NAMES.CONNECTIONS);
  const transformed = items.map(transformConnectionItem);

  if (DRY_RUN) {
    console.log(`   [DRY RUN] Would insert ${transformed.length} connections`);
    console.log("   Sample:", transformed[0]);
    return { table: "connections", count: transformed.length };
  }

  let inserted = 0;
  for (const row of transformed) {
    await pool.query(
      `INSERT INTO connections (connection_id, user_id, connected_at, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [row.connection_id, row.user_id, row.connected_at, row.expires_at]
    );
    inserted++;
  }

  console.log(`✅ Inserted ${inserted} connections`);
  return { table: "connections", count: inserted };
}

async function migratePendingMessages() {
  console.log("\n📦 Migrating PendingMessages table...");

  const items = await scanDynamoDBTable(TABLE_NAMES.PENDING_MESSAGES);
  const transformed = items.map(transformPendingMessageItem);

  if (DRY_RUN) {
    console.log(`   [DRY RUN] Would insert ${transformed.length} pending messages`);
    console.log("   Sample:", transformed[0]);
    return { table: "pending_messages", count: transformed.length };
  }

  let inserted = 0;
  for (const row of transformed) {
    await pool.query(
      `INSERT INTO pending_messages (user_id, timestamp, uuid, message, channel, connection_id, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [row.user_id, row.timestamp, row.uuid, row.message, row.channel, row.connection_id, row.created_at, row.expires_at]
    );
    inserted++;
  }

  console.log(`✅ Inserted ${inserted} pending messages`);
  return { table: "pending_messages", count: inserted };
}

async function verifyMigration(results: Array<{ table: string; count: number }>) {
  console.log("\n🔍 Verifying migration...");

  for (const { table, count } of results) {
    const result = await pool.query(`SELECT COUNT(*) FROM ${table}`);
    const pgCount = parseInt(result.rows[0].count, 10);

    if (pgCount === count) {
      console.log(`✅ ${table}: ${pgCount} rows (matches DynamoDB)`);
    } else {
      console.error(`❌ ${table}: ${pgCount} rows in PostgreSQL, but ${count} in DynamoDB`);
      throw new Error(`Row count mismatch for ${table}`);
    }
  }

  console.log("✅ All row counts match!");
}

// ============================================================================
// Main Migration
// ============================================================================

async function main() {
  console.log("🚀 Starting DynamoDB to PostgreSQL migration");
  console.log(`   Mode: ${DRY_RUN ? "DRY RUN" : "LIVE"}`);
  console.log(`   AWS Region: ${AWS_REGION}`);
  console.log(`   PostgreSQL: ${DATABASE_URL.replace(/:[^:]*@/, ':***@')}`);

  try {
    // Test connections
    console.log("\n🔌 Testing connections...");
    await pool.query("SELECT version()");
    console.log("✅ PostgreSQL connection OK");

    const results = [];

    // Migrate each table
    results.push(await migrateConversations());
    results.push(await migrateSettings());
    results.push(await migrateTaskState());
    results.push(await migrateConnections());
    results.push(await migratePendingMessages());

    // Verify migration
    if (!DRY_RUN) {
      await verifyMigration(results);
    }

    console.log("\n✅ Migration completed successfully!");
    console.log("\n📊 Summary:");
    for (const { table, count } of results) {
      console.log(`   ${table}: ${count} rows`);
    }

  } catch (error) {
    console.error("\n❌ Migration failed:", error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

// Run if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
