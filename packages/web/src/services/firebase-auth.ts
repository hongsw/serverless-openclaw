/**
 * Firebase Authentication Service (Frontend)
 *
 * Replaces AWS Cognito with Firebase Authentication
 * Provides sign in, sign up, and session management
 */

import { initializeApp } from "firebase/app";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User,
  type UserCredential,
} from "firebase/auth";

// ============================================================================
// Firebase Configuration
// ============================================================================

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// ============================================================================
// Authentication Functions
// ============================================================================

export interface SignInResult {
  user: User;
  token: string;
}

/**
 * Sign in with email and password
 *
 * @param email - User email address
 * @param password - User password
 * @returns User object and ID token
 */
export async function signIn(email: string, password: string): Promise<SignInResult> {
  const credential = await signInWithEmailAndPassword(auth, email, password);
  const token = await credential.user.getIdToken();

  return {
    user: credential.user,
    token,
  };
}

/**
 * Sign up with email and password
 *
 * @param email - User email address
 * @param password - User password
 * @returns User credential
 */
export async function signUp(email: string, password: string): Promise<UserCredential> {
  return await createUserWithEmailAndPassword(auth, email, password);
}

/**
 * Sign out the current user
 */
export async function signOut(): Promise<void> {
  await firebaseSignOut(auth);
}

/**
 * Get the current user
 *
 * @returns Current user or null if not authenticated
 */
export function getCurrentUser(): User | null {
  return auth.currentUser;
}

/**
 * Get the current user's ID token
 *
 * @returns ID token or null if not authenticated
 */
export async function getIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;

  return await user.getIdToken();
}

/**
 * Subscribe to authentication state changes
 *
 * @param callback - Function called when auth state changes
 * @returns Unsubscribe function
 */
export function onAuthChange(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

/**
 * Check if user is authenticated
 *
 * @returns True if user is signed in
 */
export function isAuthenticated(): boolean {
  return auth.currentUser !== null;
}
