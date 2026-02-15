# Web UI Migration Guide

This document outlines the changes needed to migrate the Web UI from AWS Cognito to Firebase Authentication and update API/WebSocket URLs for Railway.

## Authentication Migration (Cognito → Firebase)

### 1. Update AuthProvider Hook

Replace `useAuth` import with `useFirebaseAuth`:

```diff
// src/components/Auth/AuthProvider.tsx
- import { useAuth } from "../../hooks/useAuth";
- import type { AuthState } from "../../hooks/useAuth";
+ import { useFirebaseAuth } from "../../hooks/useFirebaseAuth";
+ import type { AuthState } from "../../hooks/useFirebaseAuth";

export function AuthProvider({ children }: { children: ReactNode }) {
-  const auth = useAuth();
+  const auth = useFirebaseAuth();
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}
```

### 2. Update LoginForm Component

Update to use simplified Firebase auth (no MFA for now):

```diff
// src/components/Auth/LoginForm.tsx
  const { signIn, loading, error } = useAuthContext();

- // Remove MFA handling code
- if (mfa) { ... }

  const handleSignIn = async () => {
    try {
      await signIn(email, password);
-     // MFA flow removed
    } catch (err) {
      // Error already set in useAuthContext
    }
  };
```

### 3. Update Components Using Session

Replace Cognito session references with Firebase user/token:

```diff
- const { session } = useAuthContext();
- const token = session?.getIdToken().getJwtToken();
+ const { user, token } = useAuthContext();

- if (!session) return <LoginForm />;
+ if (!user) return <LoginForm />;
```

## API & WebSocket URLs

### 1. Environment Variables

Create `.env` file (or `.env.production` for deployment):

```bash
# Firebase Configuration
VITE_FIREBASE_API_KEY=your-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project-id

# Railway Gateway URLs
VITE_API_URL=https://your-gateway.railway.app
VITE_WS_URL=wss://your-gateway.railway.app/ws
```

### 2. Update WebSocket Connection

```diff
// src/components/Chat/ChatContainer.tsx
- const WS_URL = import.meta.env.VITE_WS_URL || "wss://your-api-gateway.execute-api.region.amazonaws.com/prod";
+ const WS_URL = import.meta.env.VITE_WS_URL;

  useEffect(() => {
    if (token) {
      wsClient.connect(WS_URL, token);
    }
  }, [token]);
```

## Build Configuration

### 1. Update Vite Config (if needed)

No changes required - Vite automatically handles Firebase client SDK bundling.

### 2. Build for Cloudflare Pages

```bash
cd packages/web
npm run build

# Output: dist/ directory
# Deploy to Cloudflare Pages via:
# - Dashboard upload
# - Git integration
# - wrangler pages deploy dist/
```

### 3. Environment Variables in Cloudflare Pages

In Cloudflare Pages dashboard, set:
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_API_URL`
- `VITE_WS_URL`

## Testing Checklist

- [ ] Firebase sign up flow works
- [ ] Firebase sign in flow works
- [ ] Firebase sign out works
- [ ] WebSocket connects to Railway Gateway
- [ ] Messages send and receive correctly
- [ ] Conversation history loads from Railway API
- [ ] Status endpoint works
- [ ] Link/unlink functionality works
- [ ] Auto-reconnect works after disconnect
- [ ] Token refresh works (Firebase handles automatically)

## Migration Steps

1. ✅ Create `useFirebaseAuth` hook
2. ⏳ Update `AuthProvider` to use `useFirebaseAuth`
3. ⏳ Update `LoginForm` component
4. ⏳ Update `ChatContainer` to use new auth state
5. ⏳ Update API service calls to use Firebase token
6. ⏳ Test locally with Railway backend
7. ⏳ Build for production
8. ⏳ Deploy to Cloudflare Pages
9. ⏳ Verify all functionality

## Notes

- Firebase tokens auto-refresh - no manual refresh needed
- Firebase session persists in localStorage - user stays logged in
- MFA can be added later using Firebase MFA API
- Firebase handles email verification if enabled in console
