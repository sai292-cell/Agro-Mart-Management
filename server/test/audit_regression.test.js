import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  escapeHtml,
  escapeRegex,
  isValidObjectId,
  safeQueryString,
  safeQueryDate,
} from '../src/utils/securityUtils.js';
import { validateEnvironmentSafety, env } from '../src/config/env.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { requireSameShop } from '../src/middleware/authMiddleware.js';
import { sendOtpSms } from '../src/services/smsService.js';
import { z } from '../src/config/zod.js';

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('Audit Regression Test Suite', () => {
  describe('1. Security Utility Safeguards', () => {
    it('escapes HTML special characters to prevent stored XSS in printable views', () => {
      const payload = `<script>alert("xss")</script> & 'farmer'`;
      const escaped = escapeHtml(payload);
      assert.equal(escaped.includes('<script>'), false);
      assert.equal(escaped.includes('</script>'), false);
      assert.equal(escaped.includes('"'), false);
      assert.equal(escaped.includes("'"), false);
      assert.equal(escaped, '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;farmer&#39;');
    });

    it('handles null and undefined safely in escapeHtml', () => {
      assert.equal(escapeHtml(null), '');
      assert.equal(escapeHtml(undefined), '');
    });

    it('escapes regex metacharacters to prevent ReDoS and regex injection', () => {
      const malicious = '(((.*)+)+)+[a-z]^$?';
      const escaped = escapeRegex(malicious);
      const regex = new RegExp(escaped, 'i');
      assert.equal(regex.test(malicious), true);
      assert.equal(regex.test('abc'), false);
    });

    it('validates MongoDB ObjectIds strictly', () => {
      const valid = new mongoose.Types.ObjectId().toString();
      assert.equal(isValidObjectId(valid), true);
      assert.equal(isValidObjectId('not-an-id'), false);
      assert.equal(isValidObjectId(''), false);
      assert.equal(isValidObjectId({ $ne: null }), false);
      assert.equal(isValidObjectId('12345678901234567890123g'), false);
    });

    it('rejects MongoDB operator objects in query parameters via safeQueryString', () => {
      assert.equal(safeQueryString('  SEED  '), 'SEED');
      assert.equal(safeQueryString('   '), null);
      assert.equal(safeQueryString({ $ne: 'ADMIN' }), null);
      assert.equal(safeQueryString(['a', 'b']), null);
      assert.equal(safeQueryString(123), null);
    });

    it('parses valid dates and rejects invalid/object values via safeQueryDate', () => {
      const parsed = safeQueryDate('2026-12-25');
      assert.ok(parsed instanceof Date);
      assert.equal(Number.isNaN(parsed.getTime()), false);
      assert.equal(safeQueryDate('not-a-date'), null);
      assert.equal(safeQueryDate({ $gt: '' }), null);
    });
  });

  describe('2. Production Environment Hardening', () => {
    const baseProd = {
      NODE_ENV: 'production',
      CLIENT_ORIGIN: 'https://shivshreeagro.example.com',
      MONGODB_URI: 'mongodb+srv://<username>:<password>@example-cluster.mongodb.net/shivshree_agro_mart?retryWrites=true&w=majority',
      JWT_ACCESS_SECRET: 'a_very_strong_random_prod_access_secret_key_over_32_chars',
      JWT_REFRESH_SECRET: 'a_very_strong_random_prod_refresh_secret_key_over_32_chars',
      DEV_ALLOW_TEST_OTP: false,
      SMS_PROVIDER: 'fast2sms',
      FAST2SMS_API_KEY: 'live_api_key_placeholder',
    };

    it('defaults DEV_ALLOW_TEST_OTP safely to false when unset', () => {
      if (process.env.DEV_ALLOW_TEST_OTP === undefined) {
        assert.equal(env.DEV_ALLOW_TEST_OTP, false);
      }
    });

    it('rejects wildcard CORS origin "*" in production', () => {
      const prevUri = process.env.MONGODB_URI;
      const prevAccess = process.env.JWT_ACCESS_SECRET;
      const prevRefresh = process.env.JWT_REFRESH_SECRET;
      process.env.MONGODB_URI = baseProd.MONGODB_URI;
      process.env.JWT_ACCESS_SECRET = baseProd.JWT_ACCESS_SECRET;
      process.env.JWT_REFRESH_SECRET = baseProd.JWT_REFRESH_SECRET;
      try {
        const res = validateEnvironmentSafety({ ...baseProd, CLIENT_ORIGIN: '*' }, false);
        assert.equal(res.valid, false);
        assert.ok(res.errors.some((e) => e.includes('CLIENT_ORIGIN')));
      } finally {
        process.env.MONGODB_URI = prevUri;
        process.env.JWT_ACCESS_SECRET = prevAccess;
        process.env.JWT_REFRESH_SECRET = prevRefresh;
      }
    });

    it('rejects IPv4 0.0.0.0 and IPv6 [::1] localhost URIs in production', () => {
      for (const uri of ['mongodb://0.0.0.0:27017/db', 'mongodb://[::1]:27017/db']) {
        const res = validateEnvironmentSafety({ ...baseProd, MONGODB_URI: uri }, false);
        assert.equal(res.valid, false);
        assert.ok(res.errors.some((e) => e.includes('localhost')));
      }
    });
  });

  describe('3. Centralized Error Handler Hardening', () => {
    it('maps ZodError (Zod 4 issues) to HTTP 400 VALIDATION_ERROR', () => {
      const schema = z.object({ amount: z.number().positive('Amount must be positive') });
      const parsed = schema.safeParse({ amount: -5 });
      assert.equal(parsed.success, false);

      const res = createMockRes();
      errorHandler(parsed.error, { method: 'POST', originalUrl: '/api/v1/test' }, res, () => {});
      assert.equal(res.statusCode, 400);
      assert.equal(res.body.success, false);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
      assert.equal(res.body.error.message, 'Amount must be positive');
    });

    it('maps Mongoose CastError to HTTP 400 INVALID_ID', () => {
      const castErr = new Error('Cast to ObjectId failed');
      castErr.name = 'CastError';
      castErr.path = '_id';

      const res = createMockRes();
      errorHandler(castErr, { method: 'GET', originalUrl: '/api/v1/test/bad' }, res, () => {});
      assert.equal(res.statusCode, 400);
      assert.equal(res.body.error.code, 'INVALID_ID');
    });

    it('maps malformed JSON body error to HTTP 400 INVALID_JSON', () => {
      const jsonErr = new SyntaxError('Unexpected token');
      jsonErr.type = 'entity.parse.failed';

      const res = createMockRes();
      errorHandler(jsonErr, { method: 'POST', originalUrl: '/api/v1/test' }, res, () => {});
      assert.equal(res.statusCode, 400);
      assert.equal(res.body.error.code, 'INVALID_JSON');
    });
  });

  describe('4. Multi-Tenant Fail-Closed Authorization', () => {
    it('denies access when targetShopId is provided and authenticated user has no shopId', () => {
      const req = {
        user: { role: 'CASHIER' },
        params: { shopId: new mongoose.Types.ObjectId().toString() },
      };
      const res = createMockRes();
      let nextCalled = false;

      requireSameShop(req, res, () => {
        nextCalled = true;
      });

      assert.equal(nextCalled, false);
      assert.equal(res.statusCode, 403);
      assert.equal(res.body.error.code, 'CROSS_SHOP_ACCESS_DENIED');
    });
  });

  describe('5. SMS Service Safety', () => {
    it('rejects malformed short phone numbers without attempting delivery', async () => {
      const result = await sendOtpSms('12345', '654321');
      assert.equal(result.success, false);
      assert.equal(result.message.includes('654321'), false);
    });

    it('returns explicit failure without falling back to mock when SMS_PROVIDER is disabled', async () => {
      const prevProvider = env.SMS_PROVIDER;
      env.SMS_PROVIDER = 'disabled';
      try {
        const result = await sendOtpSms('9822012345', '654321');
        assert.equal(result.success, false);
        assert.equal(result.provider, 'disabled');
        assert.equal(result.message, 'SMS service is disabled in this environment.');
        assert.equal(result.message.includes('654321'), false);
      } finally {
        env.SMS_PROVIDER = prevProvider;
      }
    });
  });
});
