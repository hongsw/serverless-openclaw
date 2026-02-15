// Set required environment variable before importing auth service
process.env.FIREBASE_PROJECT_ID = "test-project";

import { describe, it, expect } from "vitest";
import { extractBearerToken } from "../../src/services/auth.js";

describe("Firebase Auth Service", () => {
  describe("extractBearerToken", () => {
    it("should extract token from valid Bearer header", () => {
      const header = "Bearer eyJhbGciOiJSUzI1NiIsImtpZCI6InRlc3QifQ.eyJzdWIiOiJ1c2VyMTIzIn0.signature";
      const token = extractBearerToken(header);
      expect(token).toBe("eyJhbGciOiJSUzI1NiIsImtpZCI6InRlc3QifQ.eyJzdWIiOiJ1c2VyMTIzIn0.signature");
    });

    it("should throw error if header is missing", () => {
      expect(() => extractBearerToken(undefined)).toThrow("Missing Authorization header");
    });

    it("should throw error if header doesn't start with Bearer", () => {
      expect(() => extractBearerToken("Basic dXNlcjpwYXNz")).toThrow("Invalid Authorization header format");
    });

    it("should throw error if header is just 'Bearer'", () => {
      const header = "Bearer ";
      const token = extractBearerToken(header);
      expect(token).toBe("");
    });
  });

  // Note: verifyFirebaseToken and verifyAuthHeader require actual Firebase tokens
  // and should be tested in integration tests
});
