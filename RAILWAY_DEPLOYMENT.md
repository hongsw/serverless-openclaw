# Railway Deployment Guide

Complete guide for deploying Serverless OpenClaw to Railway.

## Prerequisites

1. **Railway Account**: Sign up at https://railway.app
2. **Railway CLI**: Install via `npm install -g @railway/cli`
3. **Firebase Project**: Created at https://console.firebase.google.com
4. **Telegram Bot**: Created via @BotFather
5. **Anthropic API Key**: From https://console.anthropic.com

## Step 1: Create Railway Project

```bash
# Login to Railway
railway login

# Create new project
railway init

# Link to GitHub repository (optional but recommended)
railway link
```

## Step 2: Provision PostgreSQL Database

```bash
# Add PostgreSQL service
railway add --database postgres

# Railway automatically sets DATABASE_URL environment variable
```

## Step 3: Set Environment Variables

### Gateway API Service

```bash
railway variables set \
  FIREBASE_PROJECT_ID="your-project-id" \
  FIREBASE_SERVICE_ACCOUNT_KEY='{"type":"service_account",...}' \
  TELEGRAM_BOT_TOKEN="your-telegram-bot-token" \
  TELEGRAM_SECRET_TOKEN="your-secret-token" \
  BRIDGE_AUTH_TOKEN="$(openssl rand -base64 32)"
```

### OpenClaw Container Service

```bash
railway variables set \
  OPENCLAW_GATEWAY_TOKEN="your-openclaw-token" \
  ANTHROPIC_API_KEY="your-anthropic-key"
```

**Note:** `BRIDGE_AUTH_TOKEN` must be the same for both services.

## Step 4: Initialize Database Schema

After PostgreSQL is provisioned:

```bash
# Get database connection string
railway variables get DATABASE_URL

# Apply schema from local machine
psql "$DATABASE_URL" < scripts/migration/schema.sql
```

Or deploy via Railway shell:

```bash
railway run bash
cat scripts/migration/schema.sql | psql $DATABASE_URL
```

## Step 5: Deploy Services

```bash
# Deploy all services
railway up

# Or deploy specific service
railway up gateway-api
railway up openclaw-container
```

Railway will:
1. Build Docker images from `packages/gateway` and `packages/container`
2. Deploy to Railway infrastructure
3. Assign public domains (e.g., `gateway-api.railway.app`)
4. Start health checks

## Step 6: Configure Telegram Webhook

After Gateway API deploys, get the public URL:

```bash
railway domain

# Set Telegram webhook
curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -H "Content-Type: application/json" \
  -d "{
    \"url\": \"https://your-gateway.railway.app/telegram\",
    \"secret_token\": \"$TELEGRAM_SECRET_TOKEN\"
  }"
```

Verify webhook:

```bash
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getWebhookInfo"
```

## Step 7: Update Firebase Configuration

In Firebase Console → Authentication → Settings:

1. Add authorized domain: `your-gateway.railway.app`
2. Enable Email/Password provider
3. Optional: Enable Google OAuth

## Step 8: Deploy Web UI to Cloudflare Pages

```bash
cd packages/web

# Create .env.production
cat > .env.production <<EOF
VITE_FIREBASE_API_KEY=your-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project-id
VITE_API_URL=https://your-gateway.railway.app
VITE_WS_URL=wss://your-gateway.railway.app/ws
EOF

# Build
npm run build

# Deploy to Cloudflare Pages
npx wrangler pages deploy dist --project-name=openclaw
```

## Step 9: Verify Deployment

### Health Checks

```bash
# Gateway API
curl https://your-gateway.railway.app/health

# OpenClaw Container (will wake from sleep)
curl -H "Authorization: Bearer $BRIDGE_AUTH_TOKEN" \
  https://your-container.railway.app/health
```

### Test Authentication

```bash
# Test Firebase auth endpoint
curl -X POST https://your-gateway.railway.app/link/generate-otp \
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN"
```

### Test WebSocket

```javascript
const ws = new WebSocket('wss://your-gateway.railway.app/ws?token=FIREBASE_ID_TOKEN');
ws.onopen = () => console.log('Connected!');
ws.onmessage = (msg) => console.log('Received:', msg.data);
ws.send(JSON.stringify({ action: 'getStatus' }));
```

## Step 10: Migrate Data from AWS

If you have existing data in DynamoDB:

```bash
# Set AWS credentials
export AWS_REGION=us-east-1
export AWS_PROFILE=your-profile

# Get Railway DATABASE_URL
export DATABASE_URL=$(railway variables get DATABASE_URL)

# Run migration script
cd scripts/migration
npx tsx migrate.ts

# Verify row counts
psql "$DATABASE_URL" -c "SELECT 'conversations' as table, COUNT(*) FROM conversations"
psql "$DATABASE_URL" -c "SELECT 'settings' as table, COUNT(*) FROM settings"
```

## Monitoring & Logs

### View Logs

```bash
# Gateway API logs
railway logs --service gateway-api

# OpenClaw Container logs
railway logs --service openclaw-container

# Follow logs in real-time
railway logs --service gateway-api --tail
```

### Metrics Dashboard

Railway automatically provides:
- CPU usage
- Memory usage
- Network traffic
- Request latency
- Error rates

Access at: https://railway.app/project/YOUR_PROJECT_ID

## Cost Monitoring

### Expected Monthly Cost

With Railway Hobby Plan ($5/month credit):
- Gateway API (always-on): ~$0.13/month
- OpenClaw Container (auto-sleep): ~$0.02/month
- PostgreSQL (starter): $0/month (free tier)
- **Total: ~$0.15/month** (within free credit)

### Cost Optimization

1. **Auto-sleep for container**: Enabled by default (5 min timeout)
2. **Minimize memory**: Both services use minimal RAM allocations
3. **Use free tier PostgreSQL**: 512MB RAM, 1GB storage sufficient
4. **Cloudflare Pages**: Free tier for Web UI hosting

## Troubleshooting

### Container Won't Wake

Check auto-sleep settings:

```bash
railway service --service openclaw-container
railway variables list
```

Increase timeout if needed:
```toml
[services.autoSleep]
inactivityTimeout = 600  # 10 minutes
```

### Database Connection Issues

```bash
# Test connection
railway run psql $DATABASE_URL -c "SELECT version();"

# Check connection pool
railway logs --service gateway-api | grep "PostgreSQL"
```

### WebSocket Disconnects

Check Gateway logs:
```bash
railway logs --service gateway-api | grep "WebSocket"
```

Verify CORS settings in `packages/gateway/src/server.ts`:
```typescript
app.use(cors({ origin: "*", credentials: true }));
```

## Rollback Procedure

If migration fails, rollback to AWS:

1. **DNS**: Point domain back to AWS CloudFront
2. **Telegram**: Update webhook back to AWS API Gateway
3. **Web UI**: Redeploy to S3 + CloudFront
4. **Database**: AWS DynamoDB remains untouched

**Time to rollback: < 15 minutes**

## Next Steps

After successful deployment:
1. Monitor for 48 hours
2. Run end-to-end tests
3. Verify cost tracking
4. Set up UptimeFlare monitoring (Task #11)
5. Decommission AWS resources (Task #12)
