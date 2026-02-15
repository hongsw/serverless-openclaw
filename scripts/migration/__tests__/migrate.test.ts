import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Pool } from "pg";
import {
  transformConversationItem,
  transformSettingsItem,
  transformTaskStateItem,
  transformConnectionItem,
  transformPendingMessageItem,
} from "../migrate.js";

describe("DynamoDB to PostgreSQL migration", () => {
  describe("transformConversationItem", () => {
    it("should transform DynamoDB conversation item to PostgreSQL row", () => {
      const dynamoItem = {
        PK: "USER#user123",
        SK: "CONV#conv1#MSG#1234567890",
        role: "user",
        content: "Hello world",
        channel: "web",
        metadata: { foo: "bar" },
        ttl: 1739923200, // Unix timestamp
      };

      const result = transformConversationItem(dynamoItem);

      expect(result).toEqual({
        user_id: "user123",
        conversation_id: "conv1",
        timestamp: 1234567890,
        role: "user",
        content: "Hello world",
        channel: "web",
        metadata: { foo: "bar" },
        expires_at: new Date(1739923200 * 1000),
      });
    });

    it("should handle missing optional fields", () => {
      const dynamoItem = {
        PK: "USER#user456",
        SK: "CONV#default#MSG#9876543210",
        role: "assistant",
        content: "Hi there",
        channel: "telegram",
      };

      const result = transformConversationItem(dynamoItem);

      expect(result).toEqual({
        user_id: "user456",
        conversation_id: "default",
        timestamp: 9876543210,
        role: "assistant",
        content: "Hi there",
        channel: "telegram",
        metadata: null,
        expires_at: null,
      });
    });
  });

  describe("transformSettingsItem", () => {
    it("should transform DynamoDB settings item to PostgreSQL row", () => {
      const dynamoItem = {
        PK: "USER#user123",
        SK: "SETTING#otp",
        value: { code: "123456", expiresAt: "2026-02-16T00:00:00Z" },
        updatedAt: "2026-02-15T23:00:00Z",
      };

      const result = transformSettingsItem(dynamoItem);

      expect(result).toEqual({
        user_id: "user123",
        key: "otp",
        value: { code: "123456", expiresAt: "2026-02-16T00:00:00Z" },
        updated_at: new Date("2026-02-15T23:00:00Z"),
      });
    });

    it("should handle string values", () => {
      const dynamoItem = {
        PK: "USER#user789",
        SK: "SETTING#preference",
        value: "dark_mode",
        updatedAt: "2026-02-15T22:00:00Z",
      };

      const result = transformSettingsItem(dynamoItem);

      expect(result).toEqual({
        user_id: "user789",
        key: "preference",
        value: "dark_mode",
        updated_at: new Date("2026-02-15T22:00:00Z"),
      });
    });
  });

  describe("transformTaskStateItem", () => {
    it("should transform DynamoDB task state item to PostgreSQL row", () => {
      const dynamoItem = {
        PK: "USER#user123",
        taskArn: "arn:aws:ecs:us-east-1:123456:task/xyz",
        status: "Running",
        publicIp: "1.2.3.4",
        startedAt: "2026-02-15T20:00:00Z",
        lastActivity: "2026-02-15T23:00:00Z",
        ttl: 1739923200,
      };

      const result = transformTaskStateItem(dynamoItem);

      expect(result).toEqual({
        user_id: "user123",
        task_arn: "arn:aws:ecs:us-east-1:123456:task/xyz",
        status: "Running",
        railway_url: "http://1.2.3.4:8080",
        started_at: new Date("2026-02-15T20:00:00Z"),
        last_activity: new Date("2026-02-15T23:00:00Z"),
        expires_at: new Date(1739923200 * 1000),
      });
    });

    it("should handle missing publicIp", () => {
      const dynamoItem = {
        PK: "USER#user456",
        status: "Starting",
        startedAt: "2026-02-15T20:00:00Z",
        lastActivity: "2026-02-15T20:05:00Z",
      };

      const result = transformTaskStateItem(dynamoItem);

      expect(result).toEqual({
        user_id: "user456",
        task_arn: null,
        status: "Starting",
        railway_url: null,
        started_at: new Date("2026-02-15T20:00:00Z"),
        last_activity: new Date("2026-02-15T20:05:00Z"),
        expires_at: null,
      });
    });
  });

  describe("transformConnectionItem", () => {
    it("should transform DynamoDB connection item to PostgreSQL row", () => {
      const dynamoItem = {
        PK: "CONN#conn123",
        userId: "user123",
        connectedAt: "2026-02-15T23:00:00Z",
        ttl: 1739923200,
      };

      const result = transformConnectionItem(dynamoItem);

      expect(result).toEqual({
        connection_id: "conn123",
        user_id: "user123",
        connected_at: new Date("2026-02-15T23:00:00Z"),
        expires_at: new Date(1739923200 * 1000),
      });
    });
  });

  describe("transformPendingMessageItem", () => {
    it("should transform DynamoDB pending message item to PostgreSQL row", () => {
      const dynamoItem = {
        PK: "USER#user123",
        SK: "MSG#1234567890#abc-def-123",
        message: "Hello from cold start",
        channel: "web",
        connectionId: "conn123",
        createdAt: "2026-02-15T23:00:00Z",
        ttl: 1739923200,
      };

      const result = transformPendingMessageItem(dynamoItem);

      expect(result).toEqual({
        user_id: "user123",
        timestamp: 1234567890,
        uuid: "abc-def-123",
        message: "Hello from cold start",
        channel: "web",
        connection_id: "conn123",
        created_at: new Date("2026-02-15T23:00:00Z"),
        expires_at: new Date(1739923200 * 1000),
      });
    });
  });
});
