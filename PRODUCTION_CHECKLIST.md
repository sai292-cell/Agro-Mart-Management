# Shivshree Agro Mart OS — Production Deployment Checklist

Use this checklist immediately before and after deploying to production.

## A. Security & Secrets
- [ ] All `.env` files are excluded from Git (verify `git status` shows no `.env` or `.env.backup`).
- [ ] Rotate any credentials previously exposed in local backups or earlier Git history before go-live (MongoDB Atlas user password, JWT secrets, SMS API keys).
- [ ] `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` are distinct, random 32+ character strings.
- [ ] `DEV_ALLOW_TEST_OTP` is set to `false`.
- [ ] `NODE_ENV` is set to `production`.
- [ ] `CLIENT_ORIGIN` contains only exact HTTPS production frontend origin(s) — no `*`.
- [ ] `TRUST_PROXY=true` if behind a reverse proxy (Render, Railway, Nginx, Cloudflare).
- [ ] `SMS_PROVIDER` is explicitly set to `disabled` (if SMS/OTP is unused) or configured (`fast2sms` / `twilio`) with live production credentials — never `mock`.

## B. Database (MongoDB Atlas)
- [ ] Production `MONGODB_URI` points to the production MongoDB Atlas replica-set cluster (never `localhost` or dev DB).
- [ ] Atlas IP Access List allows backend egress IPs.
- [ ] Atlas automated daily backups / snapshots are enabled.
- [ ] Database user has least-privilege (`readWrite` on `shivshree_agro_mart`).
- [ ] Additive indexes created via `Model.createIndexes()` (see `DEPLOYMENT.md` §5; never use destructive resets or `syncIndexes()`).
- [ ] `node server/src/scripts/checkOwnerStatus.js` confirms expected shop/owner count.

## C. Dependencies & Build Verification
- [ ] `npm audit --prefix server --omit=dev` shows `0 vulnerabilities`.
- [ ] `npm audit --prefix client` shows only the tracked `i18next` v27 breaking-change advisory (scheduled for future major upgrade).
- [ ] `npm test --prefix server` passes all tests with `0 fail`.
- [ ] `npm run build --prefix client` completes cleanly.
- [ ] Static host SPA fallback configured to serve `index.html` for client routes.

## D. Smoke Tests After Deployment
- [ ] `GET /api/v1/health` returns HTTP `200`.
- [ ] `GET /api/v1/health/ready` returns HTTP `200` with `"connected": true`.
- [ ] CORS allows requests from your production frontend origin and blocks untrusted origins with HTTP `403`.
- [ ] Owner login succeeds, issues `HttpOnly` `Secure` refresh cookie, and survives page reload via `/api/v1/auth/refresh`.
- [ ] Farmer registration creates unique `FARM-YYYY-XXXXXX` ID; Farmer login works and isolates farmer to their own profile/passbook.
- [ ] Staff (`CASHIER`) cannot access owner/manager routes (invoice cancellation, staff management, suppliers, purchases, daily closing, reports, credit limits).
- [ ] Create test invoice (non-production/staging or disposable test entry), inspect receipt modal values, verify cashbook/daily closing/reports figures.
- [ ] Check server logs confirm zero credential leaks, zero raw stack traces in responses, and zero unhandled promise rejections.
- [ ] Verify Marathi (`mr`) and English (`en`) language toggle works cleanly across key screens.

## E. Git Readiness (Before Commit/Push)
- [ ] Review `git status` and `git diff`.
- [ ] Confirm no secrets or personal data appear in staged changes.
- [ ] Confirm lockfiles (`server/package-lock.json`, `client/package-lock.json`) are committed alongside `package.json`.
- [ ] Commit and push only after your final review.
