/**
 * Firebase Authentication Service
 *
 * Verifies Firebase ID tokens and extracts user information
 * Replaces AWS Cognito JWT verification
 */

import { initializeApp, cert, getApps, type ServiceAccount } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

// ============================================================================
// Firebase Admin Initialization
// ============================================================================

// Initialize Firebase Admin lazily to allow tests to set env vars first
function getFirebaseAuth() {
  if (getApps().length === 0) {
    const projectId = process.env.FIREBASE_PROJECT_ID;

    if (!projectId) {
      throw new Error("FIREBASE_PROJECT_ID environment variable is required");
    }

    // For local development: use default credentials
    // For production (Railway/Cloud): use service account key from env
    if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
      const serviceAccount = JSON.parse(
        process.env.FIREBASE_SERVICE_ACCOUNT_KEY
      ) as ServiceAccount;

      initializeApp({
        credential: cert(serviceAccount),
        projectId,
      });
    } else {
      // Local development: use Application Default Credentials
      initializeApp({ projectId });
    }

    console.log(`✅ Firebase Admin initialized (project: ${projectId})`);
  }

  return getAuth();
}

// ============================================================================
// Token Verification
// ============================================================================

/**
 * Verify Firebase ID token and return user ID
 *
 * @param token - Firebase ID token from Authorization header
 * @returns User ID (Firebase UID)
 * @throws Error if token is invalid or expired
 */
export async function verifyFirebaseToken(token: string): Promise<string> {
  try {
    const auth = getFirebaseAuth();
    const decodedToken = await auth.verifyIdToken(token);
    return decodedToken.uid;
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`Invalid Firebase token: ${error.message}`);
    }
    throw new Error("Invalid Firebase token");
  }
}

/**
 * Extract Bearer token from Authorization header
 *
 * @param authHeader - Authorization header value
 * @returns Token without "Bearer " prefix
 * @throws Error if header format is invalid
 */
export function extractBearerToken(authHeader: string | undefined): string {
  if (!authHeader) {
    throw new Error("Missing Authorization header");
  }

  if (!authHeader.startsWith("Bearer ")) {
    throw new Error("Invalid Authorization header format");
  }

  return authHeader.slice(7); // Remove "Bearer " prefix
}

/**
 * Middleware-style function to verify Firebase JWT from request header
 *
 * @param authHeader - Authorization header value
 * @returns User ID if token is valid
 * @throws Error if authentication fails
 */
export async function verifyAuthHeader(authHeader: string | undefined): Promise<string> {
  const token = extractBearerToken(authHeader);
  return await verifyFirebaseToken(token);
}
