#!/usr/bin/env node
/**
 * Consolidated Gateway API Server
 *
 * Replaces 6 AWS Lambda handlers with a single Express + WebSocket server:
 * - ws-connect, ws-message, ws-disconnect → WebSocket server
 * - telegram-webhook → POST /telegram
 * - api-handler → REST API routes
 * - watchdog → Background cleanup task
 *
 * Architecture: Express HTTP + ws WebSocket + PostgreSQL
 */

import express from "express";
import { createServer } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { Pool } from "pg";
import cors from "cors";

// ============================================================================
// Configuration
// ============================================================================

const PORT = parseInt(process.env.PORT || "3000", 10);
const DATABASE_URL = process.env.DATABASE_URL!;
const TELEGRAM_SECRET_TOKEN = process.env.TELEGRAM_SECRET_TOKEN!;

// TODO: These will be used when implementing full route handlers
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN!;
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const BRIDGE_AUTH_TOKEN = process.env.BRIDGE_AUTH_TOKEN!;
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const OPENCLAW_CONTAINER_URL = process.env.OPENCLAW_CONTAINER_URL!;
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID!;

// ============================================================================
// Database & Clients
// ============================================================================

const pool = new Pool({ connectionString: DATABASE_URL });

// Test database connection on startup
pool.query("SELECT version()").then((result) => {
  console.log("✅ PostgreSQL connected:", result.rows[0].version);
}).catch((err) => {
  console.error("❌ PostgreSQL connection failed:", err);
  process.exit(1);
});

// ============================================================================
// Express Application
// ============================================================================

const app = express();
const server = createServer(app);

// Middleware
app.use(cors({ origin: "*", credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use((req, res, next) => {
  console.log(`${req.method} ${req.path}`);
  next();
});

// ============================================================================
// Routes
// ============================================================================

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Telegram webhook
app.post("/telegram", async (req, res) => {
  try {
    const secretToken = req.headers["x-telegram-bot-api-secret-token"];

    if (!secretToken || secretToken !== TELEGRAM_SECRET_TOKEN) {
      return res.status(403).json({ error: "Forbidden" });
    }

    // TODO: Implement Telegram message handling
    // - Parse update
    // - Handle /link and /unlink commands
    // - Route messages to OpenClaw container
    // - Send responses via Telegram Bot API

    res.json({ ok: true });
  } catch (error) {
    console.error("Telegram webhook error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// REST API routes (requires Firebase JWT authentication)
app.get("/conversations", async (req, res) => {
  try {
    // TODO: Verify Firebase JWT token
    // TODO: Query conversations from PostgreSQL
    res.json([]);
  } catch (error) {
    console.error("GET /conversations error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/status", async (req, res) => {
  try {
    // TODO: Verify Firebase JWT token
    // TODO: Query task_state from PostgreSQL
    res.json({ status: "idle" });
  } catch (error) {
    console.error("GET /status error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.post("/link/generate-otp", async (req, res) => {
  try {
    // TODO: Verify Firebase JWT token
    // TODO: Generate 6-digit OTP
    // TODO: Save to settings table with expiry
    res.json({ code: "123456" });
  } catch (error) {
    console.error("POST /link/generate-otp error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/link/status", async (req, res) => {
  try {
    // TODO: Verify Firebase JWT token
    // TODO: Check if Telegram is linked
    res.json({ linked: false });
  } catch (error) {
    console.error("GET /link/status error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.post("/link/unlink", async (req, res) => {
  try {
    // TODO: Verify Firebase JWT token
    // TODO: Remove Telegram link from settings
    res.json({ success: true });
  } catch (error) {
    console.error("POST /link/unlink error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

// ============================================================================
// WebSocket Server
// ============================================================================

const wss = new WebSocketServer({ server, path: "/ws" });

// Store active connections: connectionId -> { ws, userId }
const connections = new Map<string, { ws: WebSocket; userId: string }>();

wss.on("connection", async (ws: WebSocket, req) => {
  const url = new URL(req.url!, `ws://localhost:${PORT}`);
  const token = url.searchParams.get("token");

  if (!token) {
    ws.close(1008, "Missing token");
    return;
  }

  // TODO: Verify Firebase JWT token
  // For now, use a placeholder userId
  const userId = "placeholder-user-id";
  const connectionId = `ws-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

  // Save connection to database
  try {
    await pool.query(
      `INSERT INTO connections (connection_id, user_id, expires_at)
       VALUES ($1, $2, $3)`,
      [connectionId, userId, new Date(Date.now() + 24 * 60 * 60 * 1000)]
    );

    connections.set(connectionId, { ws, userId });
    console.log(`WebSocket connected: ${connectionId} (userId: ${userId})`);
  } catch (error) {
    console.error("Failed to save connection:", error);
    ws.close(1011, "Database error");
    return;
  }

  // Handle incoming messages
  ws.on("message", async (data: Buffer) => {
    try {
      const message = JSON.parse(data.toString());
      console.log(`Message from ${connectionId}:`, message);

      // TODO: Handle message actions (getStatus, sendMessage, getHistory)
      // TODO: Route to OpenClaw container
      // TODO: Wake container if sleeping (Railway auto-sleep)

      ws.send(JSON.stringify({ type: "status", status: "idle" }));
    } catch (error) {
      console.error("WebSocket message error:", error);
      ws.send(JSON.stringify({ type: "error", error: "Invalid message" }));
    }
  });

  // Handle disconnect
  ws.on("close", async () => {
    console.log(`WebSocket disconnected: ${connectionId}`);
    connections.delete(connectionId);

    // Delete connection from database
    try {
      await pool.query(
        `DELETE FROM connections WHERE connection_id = $1`,
        [connectionId]
      );
    } catch (error) {
      console.error("Failed to delete connection:", error);
    }
  });

  // Handle errors
  ws.on("error", (error) => {
    console.error(`WebSocket error for ${connectionId}:`, error);
  });
});

// ============================================================================
// Background Tasks
// ============================================================================

// Watchdog: Cleanup expired connections and inactive tasks
async function watchdog() {
  try {
    // Clean up expired connections
    const expiredConns = await pool.query(
      `DELETE FROM connections WHERE expires_at < NOW() RETURNING connection_id`
    );
    if (expiredConns.rowCount && expiredConns.rowCount > 0) {
      console.log(`Watchdog: Cleaned up ${expiredConns.rowCount} expired connections`);

      // Close WebSocket connections
      for (const row of expiredConns.rows) {
        const conn = connections.get(row.connection_id);
        if (conn) {
          conn.ws.close(1000, "Connection expired");
          connections.delete(row.connection_id);
        }
      }
    }

    // Clean up expired pending messages
    const expiredMessages = await pool.query(
      `DELETE FROM pending_messages WHERE expires_at < NOW()`
    );
    if (expiredMessages.rowCount && expiredMessages.rowCount > 0) {
      console.log(`Watchdog: Cleaned up ${expiredMessages.rowCount} expired pending messages`);
    }

    // TODO: Stop inactive Railway containers
    // Query task_state for inactive tasks
    // Send stop signal to Railway API
  } catch (error) {
    console.error("Watchdog error:", error);
  }
}

// Run watchdog every 5 minutes
setInterval(watchdog, 5 * 60 * 1000);

// ============================================================================
// Server Startup
// ============================================================================

server.listen(PORT, () => {
  console.log(`🚀 Gateway API server listening on port ${PORT}`);
  console.log(`   HTTP: http://localhost:${PORT}`);
  console.log(`   WebSocket: ws://localhost:${PORT}/ws`);
  console.log(`   Health: http://localhost:${PORT}/health`);
});

// Graceful shutdown
process.on("SIGTERM", async () => {
  console.log("SIGTERM received, shutting down gracefully...");
  server.close(() => {
    console.log("HTTP server closed");
    pool.end().then(() => {
      console.log("Database pool closed");
      process.exit(0);
    });
  });
});

process.on("SIGINT", async () => {
  console.log("\nSIGINT received, shutting down gracefully...");
  server.close(() => {
    console.log("HTTP server closed");
    pool.end().then(() => {
      console.log("Database pool closed");
      process.exit(0);
    });
  });
});
