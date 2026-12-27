# Shivshree Agro Mart OS — Production Deployment Guide

This guide is provider-neutral and applies to any standard Node.js + static frontend hosting setup (for example: Render / Railway / Fly.io / VPS + Nginx for the backend, and Vercel / Netlify / Cloudflare Pages / Nginx for the frontend), backed by **MongoDB Atlas**.

> **Important:** Never commit real `.env` files, database credentials, JWT secrets, or SMS API keys to Git. Configure secrets exclusively in your hosting provider's encrypted environment variable store.

---

## 1. Prerequisites

- **Node.js:** v20 LTS or v22 LTS (verified on `v22.22.3`)
- **Database:** MongoDB Atlas cluster (M0+ replica set required for multi-document transactions during POS checkout, cancellations, ledger payments, purchases, and reversals)
- **SMS Provider (if OTP SMS is used in production):** Fast2SMS or Twilio account with valid production credentials
- **HTTPS:** Required in production because refresh token cookies use `Secure` + `HttpOnly` + `SameSite=Lax`

---

## 2. Environment Variables Reference

### Backend (`server/`)

| Variable | Required in Production | Purpose | Example / Format |
| :--- | :---: | :--- | :--- |
| `NODE_ENV` | **Yes** | Enables production safety checks, secure cookies, `autoIndex: false`, and safe error responses | `production` |
| `PORT` | **Yes** (or set by host) | HTTP port for Express server | `5000` |
| `CLIENT_ORIGIN` | **Yes** | Exact allowed frontend origin(s), comma-separated. Wildcard `*` is rejected in production | `https://app.yourdomain.com` |
| `TRUST_PROXY` | Recommended | Enables Express `trust proxy` behind reverse proxies so rate limiting tracks real client IPs | `true` |
| `BODY_LIMIT` | No (default `1mb`) | Max JSON / URL-encoded request body size | `1mb` |
| `API_PREFIX` | No (default `/api/v1`) | Base prefix for API routes | `/api/v1` |
| `MONGODB_URI` | **Yes** | MongoDB Atlas replica-set connection URI. Localhost / `127.0.0.1` / `0.0.0.0` / `[::1]` are rejected in production | `mongodb+srv://<user>:<pass>@<cluster>/<db>?retryWrites=true&w=majority` |
| `MONGODB_DIRECT_URI` | No | Optional non-SRV direct replica seed URI fallback if DNS SRV lookup fails | `mongodb://<user>:<pass>@<nodes>/<db>?ssl=true&replicaSet=<rs>&authSource=admin` |
| `JWT_ACCESS_SECRET` | **Yes** | Cryptographically random 32+ character secret for signing access tokens | Generated via `crypto.randomBytes(32).toString('hex')` |
| `JWT_REFRESH_SECRET` | **Yes** | Distinct cryptographically random 32+ character secret for signing refresh tokens | Generated via `crypto.randomBytes(32).toString('hex')` |
| `JWT_ACCESS_EXPIRES_IN` | No (default `15m`) | Access token lifetime | `15m` |
| `JWT_REFRESH_EXPIRES_IN` | No (default `7d`) | Refresh token lifetime | `7d` |
| `AUTH_RATE_LIMIT_WINDOW_MS` | No (default `900000`) | Rate-limit window for auth endpoints (ms) | `900000` |
| `AUTH_RATE_LIMIT_MAX_REQUESTS` | No (default `10`) | Max auth requests per IP per window | `10` |
| `DEV_ALLOW_TEST_OTP` | **Yes (`false`)** | Fails safe to `false`; production startup rejects `true` | `false` |
| `SMS_PROVIDER` | **Yes** | Explicit SMS provider (`disabled`, `fast2sms`, or `twilio`). Use `disabled` when SMS/OTP is unused. `mock` is rejected in production | `disabled` |
| `FAST2SMS_API_KEY` | If `fast2sms` | Fast2SMS production API key | Provider secret |
| `TWILIO_ACCOUNT_SID` | If `twilio` | Twilio Account SID | Provider secret |
| `TWILIO_AUTH_TOKEN` | If `twilio` | Twilio Auth Token | Provider secret |
| `TWILIO_FROM_PHONE` | If `twilio` | Twilio sender phone number (E.164) | `+1...` |

### Frontend (`client/`)

| Variable | Required in Production | Purpose | Example / Format |
| :--- | :---: | :--- | :--- |
| `VITE_API_BASE_URL` | **Yes** (if separate origin) | Public backend API base URL (built into client bundle — do **not** put secrets here) | `https://api.yourdomain.com/api/v1` |
| `VITE_APP_NAME` | No | Display application name | `"Shivshree Agro Mart OS"` |
| `VITE_DEFAULT_LANGUAGE` | No | Default UI language (`mr` or `en`) | `mr` |

> **Cookie note:** If frontend and backend are deployed on different domains (cross-site), browsers may restrict `SameSite=Lax` cookies. For smoothest refresh-token cookie operation, serve both on the same parent domain (e.g., `app.yourdomain.com` + `api.yourdomain.com`) or proxy `/api/v1` through the frontend origin.

---

## 3. Generate Production Secrets

Run locally (never commit the output):

```bash
node -e "console.log('JWT_ACCESS_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('JWT_REFRESH_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
```

---

## 4. Build & Start Commands

### Backend (`server/`)
- **Install:** `npm ci --prefix server --omit=dev` (or `npm ci --prefix server`)
- **Start:** `npm start --prefix server` (`node src/server.js`)
- **Health liveness endpoint:** `GET /api/v1/health` (returns HTTP `200` when Express process is alive)
- **Health readiness endpoint:** `GET /api/v1/health/ready` (returns HTTP `200` when MongoDB is connected, `503` otherwise)

### Frontend (`client/`)
- **Install:** `npm ci --prefix client`
- **Build:** `npm run build --prefix client`
- **Output directory:** `client/dist`
- **SPA routing rewrite:** Configure your static host to serve `index.html` for all non-asset paths (e.g., `/owner/login`, `/admin/pos`, `/customer/dashboard`).

---

## 5. Safe MongoDB Atlas Index Deployment Plan

Because `autoIndex` is intentionally disabled when `NODE_ENV=production`, Mongoose will not automatically build indexes at server startup on production clusters.

Before opening production traffic to a new cluster (or after schema changes), run this **non-destructive, additive-only** index plan in a maintenance window:

1. Take an Atlas snapshot/backup first.
2. Verify duplicate data does **not** exist for unique indexes before creating them:
   - `users`: `{ shopId: 1, email: 1 }` (partial: email is string), `{ shopId: 1, phone: 1 }` (partial: phone is string), `{ farmerId: 1 }` (partial: farmerId is string)
   - `customers`: `{ shopId: 1, farmerId: 1 }` (unique, sparse)
   - `categories`: `{ shopId: 1, slug: 1 }`
   - `products`: `{ shopId: 1, sku: 1 }`, `{ shopId: 1, barcode: 1 }` (partial: barcode is string)
   - `batches`: `{ shopId: 1, productId: 1, batchNumber: 1 }`
   - `invoices`: `{ shopId: 1, invoiceNumber: 1 }`, `{ shopId: 1, idempotencyKey: 1 }` (partial)
   - `payments`: `{ shopId: 1, idempotencyKey: 1 }` (partial)
   - `customerledgerentries`: `{ shopId: 1, idempotencyKey: 1 }` (partial)
   - `supplierledgerentries`: `{ shopId: 1, idempotencyKey: 1 }` (partial)
   - `purchases`: `{ shopId: 1, purchaseNumber: 1 }`, `{ shopId: 1, idempotencyKey: 1 }` (partial)
   - `expenses`: `{ shopId: 1, expenseNumber: 1 }`, `{ shopId: 1, idempotencyKey: 1 }` (partial)
   - `cashdrawersessions`: `{ shopId: 1, sessionNumber: 1 }`, `{ shopId: 1, status: 1 }` (partial: `status: 'OPEN'`)
   - `counters`: `{ shopId: 1, sequenceName: 1 }`
   - TTL indexes: `refreshtokens.expiresAt` (`expireAfterSeconds: 0`), `otpverifications.expiresAt` (`expireAfterSeconds: 0`)
3. Build indexes explicitly (never run `syncIndexes()`, which can drop existing indexes!):
   ```bash
   # Run from server/ against the target environment using a one-off script calling Model.createIndexes()
   node -e "import('./src/config/db.js').then(async ({connectToDatabase, closeDbConnection}) => { await connectToDatabase(); const models = await import('./src/models/index.js'); for (const [k, M] of Object.entries(models)) { if (M?.createIndexes) { console.log('Creating indexes for', k); await M.createIndexes(); } } await closeDbConnection(); })"
   ```
   > **Safety:** `Model.createIndexes()` only adds missing indexes and never drops existing indexes or documents.

4. Verify Atlas Network Access IP Allowlist includes your backend server's static/egress IP addresses.
5. Verify your production database user has least-privilege permissions (`readWrite` on `shivshree_agro_mart` only).

---

## 6. One-Time Owner Account Provisioning

Only after verifying the shop has no existing `OWNER` account:

```bash
node server/src/scripts/checkOwnerStatus.js
npm run seed:owner -- --name="Owner Name" --email="owner@yourdomain.com" --password="StrongPassword123!"
```

The script refuses to overwrite or duplicate an existing `OWNER` account and never prints passwords.

---

## 7. Known Residual Notes

1. **`i18next` moderate advisory (`GHSA-6jcc-5g8w-32mx`):** Fix requires major upgrade to `i18next@27` (breaking change). Not force-upgraded. Translation files (`en.json`, `mr.json`) are static bundled files, not user input. Plan a controlled `i18next` major upgrade in a future sprint.
2. **HTML print URL helpers:** `InvoiceReceiptModal.jsx` and `CustomerStatementModal.jsx` use in-app `window.print()` with the authenticated React view. The backend `/invoices/:id/print` and `/customers/:id/statement?format=html` routes require Bearer/cookie auth; if opened directly in a new browser tab, pass auth via a fetch + blob view or avoid direct unauthenticated tab navigation.
3. **Single-shop `farmerId` uniqueness:** `User.farmerId` has a global unique index while counter sequences are shop-scoped (`FARM-YYYY-XXXXXX`). Safe for single-shop deployment; if expanding to multi-shop hosting, incorporate a shop code prefix into generated `farmerId`.
4. **SMS / Provider Setup:** Production startup rejects `mock` (and defaults to `mock` if unset). If SMS/OTP is not used, explicitly set `SMS_PROVIDER=disabled` in production—no Fast2SMS/Twilio credentials are required. All active login, registration, and password-reset flows use passwords and do not depend on SMS.
