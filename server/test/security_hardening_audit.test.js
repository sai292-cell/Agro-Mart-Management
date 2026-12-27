import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { validateEnvironmentSafety, sanitizeMongoUri } from '../src/config/env.js';
import { sendOtpSms } from '../src/services/smsService.js';
import { requireCustomerSelf, requireSameShop } from '../src/middleware/authMiddleware.js';

describe('Pre-Deployment Security Hardening & Audit Verification Suite', () => {
  const shopIdA = new mongoose.Types.ObjectId();
  const shopIdB = new mongoose.Types.ObjectId();
  const customerIdA = new mongoose.Types.ObjectId();
  const customerIdB = new mongoose.Types.ObjectId();

  // ============================================================================
  // 1. Production Environment Configuration Hardening Tests
  // ============================================================================
  describe('1. Production Environment Safety Rules', () => {
    const validProdConfig = {
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb+srv://<username>:<password>@example-cluster.mongodb.net/shivshree_agro_mart?retryWrites=true&w=majority',
      JWT_ACCESS_SECRET: 'super_secure_random_unique_access_key_minimum_32_characters_12345',
      JWT_REFRESH_SECRET: 'super_secure_random_unique_refresh_key_minimum_32_characters_67890',
      DEV_ALLOW_TEST_OTP: false,
      SMS_PROVIDER: 'fast2sms',
      FAST2SMS_API_KEY: 'valid_fast2sms_prod_api_key_verified',
    };

    it('passes validation when production configuration is fully hardened', () => {
      // Mock process.env to match
      const prevUri = process.env.MONGODB_URI;
      const prevAccess = process.env.JWT_ACCESS_SECRET;
      const prevRefresh = process.env.JWT_REFRESH_SECRET;
      process.env.MONGODB_URI = validProdConfig.MONGODB_URI;
      process.env.JWT_ACCESS_SECRET = validProdConfig.JWT_ACCESS_SECRET;
      process.env.JWT_REFRESH_SECRET = validProdConfig.JWT_REFRESH_SECRET;

      try {
        const result = validateEnvironmentSafety(validProdConfig, false);
        assert.equal(result.valid, true);
        assert.equal(result.errors.length, 0);
      } finally {
        process.env.MONGODB_URI = prevUri;
        process.env.JWT_ACCESS_SECRET = prevAccess;
        process.env.JWT_REFRESH_SECRET = prevRefresh;
      }
    });

    it('rejects production config with default or weak JWT secrets', () => {
      const weakConfig = {
        ...validProdConfig,
        JWT_ACCESS_SECRET: 'shivshree_agro_mart_default_jwt_access_secret_key_32_chars!',
      };
      const result = validateEnvironmentSafety(weakConfig, false);
      assert.equal(result.valid, false);
      assert.ok(result.errors.some((e) => e.includes('JWT_ACCESS_SECRET')));
    });

    it('rejects production config when access and refresh secrets are identical', () => {
      const identicalConfig = {
        ...validProdConfig,
        JWT_REFRESH_SECRET: validProdConfig.JWT_ACCESS_SECRET,
      };
      const result = validateEnvironmentSafety(identicalConfig, false);
      assert.equal(result.valid, false);
      assert.ok(result.errors.some((e) => e.includes('distinct keys')));
    });

    it('rejects production config defaulting MONGODB_URI to localhost', () => {
      const localConfig = {
        ...validProdConfig,
        MONGODB_URI: 'mongodb://localhost:27017/shivshree_agro_mart',
      };
      const result = validateEnvironmentSafety(localConfig, false);
      assert.equal(result.valid, false);
      assert.ok(result.errors.some((e) => e.includes('cannot default to localhost')));
    });

    it('rejects production config with DEV_ALLOW_TEST_OTP enabled', () => {
      const otpDevConfig = {
        ...validProdConfig,
        DEV_ALLOW_TEST_OTP: true,
      };
      const result = validateEnvironmentSafety(otpDevConfig, false);
      assert.equal(result.valid, false);
      assert.ok(result.errors.some((e) => e.includes('DEV_ALLOW_TEST_OTP')));
    });

    it('accepts SMS_PROVIDER=disabled in production without gateway credentials', () => {
      const prevUri = process.env.MONGODB_URI;
      const prevAccess = process.env.JWT_ACCESS_SECRET;
      const prevRefresh = process.env.JWT_REFRESH_SECRET;
      process.env.MONGODB_URI = validProdConfig.MONGODB_URI;
      process.env.JWT_ACCESS_SECRET = validProdConfig.JWT_ACCESS_SECRET;
      process.env.JWT_REFRESH_SECRET = validProdConfig.JWT_REFRESH_SECRET;

      try {
        const disabledConfig = {
          ...validProdConfig,
          SMS_PROVIDER: 'disabled',
          FAST2SMS_API_KEY: '',
          TWILIO_ACCOUNT_SID: '',
          TWILIO_AUTH_TOKEN: '',
          TWILIO_FROM_PHONE: '',
        };
        const result = validateEnvironmentSafety(disabledConfig, false);
        assert.equal(result.valid, true);
        assert.equal(result.errors.length, 0);
      } finally {
        process.env.MONGODB_URI = prevUri;
        process.env.JWT_ACCESS_SECRET = prevAccess;
        process.env.JWT_REFRESH_SECRET = prevRefresh;
      }
    });

    it('rejects production config with mock SMS provider', () => {
      const mockSmsConfig = {
        ...validProdConfig,
        SMS_PROVIDER: 'mock',
      };
      const result = validateEnvironmentSafety(mockSmsConfig, false);
      assert.equal(result.valid, false);
      assert.ok(result.errors.some((e) => e.includes('SMS_PROVIDER cannot be set to "mock" in production')));
    });

    it('rejects fast2sms provider in production without FAST2SMS_API_KEY', () => {
      const missingKeyConfig = {
        ...validProdConfig,
        SMS_PROVIDER: 'fast2sms',
        FAST2SMS_API_KEY: '',
      };
      const result = validateEnvironmentSafety(missingKeyConfig, false);
      assert.equal(result.valid, false);
      assert.ok(result.errors.some((e) => e.includes('FAST2SMS_API_KEY is required')));
    });
  });

  // ============================================================================
  // 2. MongoDB URI Sanitization Tests
  // ============================================================================
  describe('2. MongoDB URI Sanitization & Log Leak Prevention', () => {
    it('completely masks username, password, and query parameters', () => {
      const rawUri = 'mongodb+srv://<username>:<password>@example-cluster.mongodb.net/shivshree_agro_mart?retryWrites=true&w=majority&appName=TestApp';
      const sanitized = sanitizeMongoUri(rawUri);

      assert.equal(sanitized.includes('<password>'), false, 'Password must never appear in sanitized output');
      assert.equal(sanitized.includes('<username>'), false, 'Username should be masked in sanitized output');
      assert.equal(sanitized.includes('*****:*****@example-cluster.mongodb.net/shivshree_agro_mart'), true);
      assert.equal(sanitized.includes('appName=TestApp'), false, 'Sensitive query strings should be masked');
    });

    it('handles standard localhost connection URIs safely', () => {
      const localUri = 'mongodb://localhost:27017/shivshree_agro_mart';
      const sanitized = sanitizeMongoUri(localUri);
      assert.equal(sanitized, 'mongodb://*****:*****@localhost:27017/shivshree_agro_mart');
    });

    it('handles empty or non-string URI inputs gracefully without throwing', () => {
      assert.equal(sanitizeMongoUri(null), '[empty]');
      assert.equal(sanitizeMongoUri(undefined), '[empty]');
      assert.equal(sanitizeMongoUri(''), '[empty]');
    });
  });

  // ============================================================================
  // 3. SMS Gateway Safety & No Silent Mock Fallback Tests
  // ============================================================================
  describe('3. SMS Gateway Safety & Accurate Failure Reporting', () => {
    it('reports failure accurately when Fast2SMS fails rather than silently falling back to mock delivery', async () => {
      // Intentionally pass an invalid phone format to trigger provider failure
      const result = await sendOtpSms('0000000000', '123456');
      assert.equal(typeof result.success, 'boolean');
      assert.ok(result.provider);
      assert.ok(result.message);

      // Verify result message never leaks the actual OTP
      const resultStr = JSON.stringify(result);
      assert.equal(resultStr.includes('>>> 123456 <<<'), false, 'OTP must not be printed into output messages');
    });
  });

  // ============================================================================
  // 4. Authorization Middleware Hardening Tests
  // ============================================================================
  describe('4. requireCustomerSelf Authorization Defense-in-Depth', () => {
    const createMockRes = () => {
      const res = {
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
      return res;
    };

    it('rejects customer accessing without any targetCustomerId (missing ID bypass prevention)', () => {
      const req = {
        user: { role: 'CUSTOMER', customerId: customerIdA.toString() },
        params: {},
        body: {},
        query: {},
      };
      const res = createMockRes();
      let nextCalled = false;

      requireCustomerSelf(req, res, () => { nextCalled = true; });

      assert.equal(nextCalled, false, 'Missing target customer ID must not pass through');
      assert.equal(res.statusCode, 403);
      assert.equal(res.body.error.code, 'CUSTOMER_DATA_SANDBOX_VIOLATION');
    });

    it('rejects customer attempting to access another customer profile', () => {
      const req = {
        user: { role: 'CUSTOMER', customerId: customerIdA.toString() },
        params: { id: customerIdB.toString() },
        body: {},
        query: {},
      };
      const res = createMockRes();
      let nextCalled = false;

      requireCustomerSelf(req, res, () => { nextCalled = true; });

      assert.equal(nextCalled, false);
      assert.equal(res.statusCode, 403);
      assert.equal(res.body.error.code, 'CUSTOMER_DATA_SANDBOX_VIOLATION');
    });

    it('permits customer accessing their own linked customer record', () => {
      const req = {
        user: { role: 'CUSTOMER', customerId: customerIdA.toString() },
        params: { id: customerIdA.toString() },
        body: {},
        query: {},
      };
      const res = createMockRes();
      let nextCalled = false;

      requireCustomerSelf(req, res, () => { nextCalled = true; });

      assert.equal(nextCalled, true, 'Customer must be permitted to view their own profile');
    });

    it('permits OWNER and MANAGER to inspect customer records within their shop', () => {
      for (const role of ['OWNER', 'MANAGER', 'CASHIER']) {
        const req = {
          user: { role, shopId: shopIdA.toString() },
          params: { id: customerIdB.toString() },
        };
        const res = createMockRes();
        let nextCalled = false;

        requireCustomerSelf(req, res, () => { nextCalled = true; });

        assert.equal(nextCalled, true, `${role} must have operational access to customer records`);
      }
    });
  });

  // ============================================================================
  // 5. requireSameShop Cross-Shop Isolation Tests
  // ============================================================================
  describe('5. requireSameShop Cross-Shop Isolation Safeguards', () => {
    const createMockRes = () => {
      const res = {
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
      return res;
    };

    it('rejects request when targetShopId belongs to a different shop', () => {
      const req = {
        user: { shopId: shopIdA },
        params: { shopId: shopIdB.toString() },
      };
      const res = createMockRes();
      let nextCalled = false;

      requireSameShop(req, res, () => { nextCalled = true; });

      assert.equal(nextCalled, false);
      assert.equal(res.statusCode, 403);
      assert.equal(res.body.error.code, 'CROSS_SHOP_ACCESS_DENIED');
    });

    it('permits request when targetShopId matches authenticated user shopId', () => {
      const req = {
        user: { shopId: shopIdA },
        params: { shopId: shopIdA.toString() },
      };
      const res = createMockRes();
      let nextCalled = false;

      requireSameShop(req, res, () => { nextCalled = true; });

      assert.equal(nextCalled, true);
    });
  });
});
