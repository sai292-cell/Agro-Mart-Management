import dotenv from 'dotenv';
import { z } from './zod.js';

// Load environment variables from .env file if available
dotenv.config();

const envSchema = z.object({
  PORT: z.string().default('5000').transform((val) => parseInt(val, 10)).refine((n) => Number.isInteger(n) && n > 0 && n <= 65535, 'PORT must be a valid TCP port (1-65535)'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  TRUST_PROXY: z.string().optional().default(''),
  BODY_LIMIT: z.string().default('1mb'),
  API_PREFIX: z.string().default('/api/v1'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI must be provided in server environment').default('mongodb://localhost:27017/shivshree_agro_mart'),
  MONGODB_DIRECT_URI: z.string().optional().default(''),

  // JWT configuration
  JWT_ACCESS_SECRET: z.string().min(16).default('shivshree_agro_mart_default_jwt_access_secret_key_32_chars!'),
  JWT_REFRESH_SECRET: z.string().min(16).default('shivshree_agro_mart_default_jwt_refresh_secret_key_32_chars!'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

  // Rate limiting for auth routes (15 minutes window, 10 attempts by default)
  AUTH_RATE_LIMIT_WINDOW_MS: z.string().default('900000').transform((val) => parseInt(val, 10)).refine((n) => Number.isInteger(n) && n > 0, 'AUTH_RATE_LIMIT_WINDOW_MS must be a positive integer'),
  AUTH_RATE_LIMIT_MAX_REQUESTS: z.string().default('10').transform((val) => parseInt(val, 10)).refine((n) => Number.isInteger(n) && n > 0, 'AUTH_RATE_LIMIT_MAX_REQUESTS must be a positive integer'),

  // Development-only testing helpers (Strictly forbidden in production; fails safe to false)
  DEV_ALLOW_TEST_OTP: z.string().default('false').transform((val) => val === 'true'),

  // SMS Gateway Configuration (Disabled, Mock console, Fast2SMS, or Twilio)
  SMS_PROVIDER: z.enum(['disabled', 'mock', 'fast2sms', 'twilio']).default('mock'),
  FAST2SMS_API_KEY: z.string().optional().default(''),
  TWILIO_ACCOUNT_SID: z.string().optional().default(''),
  TWILIO_AUTH_TOKEN: z.string().optional().default(''),
  TWILIO_FROM_PHONE: z.string().optional().default(''),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('❌ Invalid server environment configuration:');
  console.error(parsedEnv.error.format());
  process.exit(1);
}

/**
 * Validates production environment safety rules
 * @param {object} config - parsed environment object
 * @param {boolean} exitOnError - whether to exit process on failure
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateEnvironmentSafety(config, exitOnError = false) {
  const errors = [];

  if (config.NODE_ENV === 'production') {
    // 1. MONGODB_URI must be explicitly set and cannot fall back to localhost in production
    const uriLower = String(config.MONGODB_URI || '').toLowerCase();
    const isLocalhost =
      !process.env.MONGODB_URI ||
      uriLower.includes('localhost') ||
      uriLower.includes('127.0.0.1') ||
      uriLower.includes('0.0.0.0') ||
      uriLower.includes('[::1]');

    if (isLocalhost) {
      errors.push('MONGODB_URI must be explicitly set to a production database URI and cannot default to localhost in production.');
    }

    // 1b. CORS origin cannot be wildcard '*' when credentials are enabled in production
    if (typeof config.CLIENT_ORIGIN === 'string' && config.CLIENT_ORIGIN.split(',').map((o) => o.trim()).includes('*')) {
      errors.push('CLIENT_ORIGIN cannot contain wildcard "*" in production when credentials are enabled.');
    }

    // 2. JWT Secrets cannot be default or weak strings and must be at least 32 characters
    const forbiddenSecrets = [
      'shivshree_agro_mart_default_jwt_access_secret_key_32_chars!',
      'shivshree_agro_mart_default_jwt_refresh_secret_key_32_chars!',
      'your_jwt_access_secret_key_minimum_32_characters_long_here',
      'your_jwt_refresh_secret_key_minimum_32_characters_long_here',
      'your_jwt_secret_key_min_32_characters_here',
      'secret',
      'changeme',
    ];

    if (!process.env.JWT_ACCESS_SECRET || forbiddenSecrets.includes(config.JWT_ACCESS_SECRET) || config.JWT_ACCESS_SECRET.length < 32) {
      errors.push('Unique JWT_ACCESS_SECRET of at least 32 characters is required in production.');
    }

    if (!process.env.JWT_REFRESH_SECRET || forbiddenSecrets.includes(config.JWT_REFRESH_SECRET) || config.JWT_REFRESH_SECRET.length < 32) {
      errors.push('Unique JWT_REFRESH_SECRET of at least 32 characters is required in production.');
    }

    if (config.JWT_ACCESS_SECRET && config.JWT_ACCESS_SECRET === config.JWT_REFRESH_SECRET) {
      errors.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct keys in production.');
    }

    // 3. Test OTP flag must be strictly disabled
    if (config.DEV_ALLOW_TEST_OTP) {
      errors.push('DEV_ALLOW_TEST_OTP cannot be enabled in production environment.');
    }

    // 4. SMS Provider cannot be mock in production ('disabled' is permitted when SMS/OTP is unused)
    if (config.SMS_PROVIDER === 'disabled') {
      // SMS explicitly disabled; no gateway credentials required
    } else if (config.SMS_PROVIDER === 'mock') {
      errors.push('SMS_PROVIDER cannot be set to "mock" in production. Configure a live SMS gateway or set SMS_PROVIDER=disabled.');
    } else if (config.SMS_PROVIDER === 'fast2sms' && !config.FAST2SMS_API_KEY) {
      errors.push('FAST2SMS_API_KEY is required when SMS_PROVIDER is "fast2sms" in production.');
    } else if (config.SMS_PROVIDER === 'twilio') {
      if (!config.TWILIO_ACCOUNT_SID || !config.TWILIO_AUTH_TOKEN || !config.TWILIO_FROM_PHONE) {
        errors.push('TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_PHONE are required when SMS_PROVIDER is "twilio" in production.');
      }
    }
  }

  if (errors.length > 0) {
    if (exitOnError) {
      for (const err of errors) {
        console.error(`❌ FATAL CONFIG ERROR: ${err}`);
      }
      process.exit(1);
    }
    return { valid: false, errors };
  }

  return { valid: true, errors: [] };
}

// Execute production safety checks at startup
validateEnvironmentSafety(parsedEnv.data, true);

export const env = parsedEnv.data;

/**
 * Sanitizes a MongoDB connection URI to mask credentials and sensitive parameters for safe logging
 * Never exposes username, password, or sensitive query strings.
 * @param {string} uri
 * @returns {string} Sanitized URI
 */
export function sanitizeMongoUri(uri) {
  if (!uri || typeof uri !== 'string') return '[empty]';
  return uri.replace(
    /(mongodb(?:\+srv)?:\/\/)(?:[^:]+:[^@]+@|[^@]+@)?([^?]+)(?:\?.*)?/i,
    (match, protocol, hostAndDb) => `${protocol}*****:*****@${hostAndDb}`
  );
}
