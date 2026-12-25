import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

/**
 * Rate limiter for authentication and login endpoints
 * Mitigates brute-force credential stuffing and password guessing
 */
const windowMinutes = Math.max(1, Math.round(env.AUTH_RATE_LIMIT_WINDOW_MS / 60000));

export const authRateLimiter = rateLimit({
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS, // 15 minutes default
  max: env.AUTH_RATE_LIMIT_MAX_REQUESTS,   // Max 10 attempts default
  standardHeaders: true,                   // Return standard RateLimit-* headers
  legacyHeaders: false,                    // Disable X-RateLimit-* headers
  handler: (req, res) => {
    res.status(429).json({
      success: false,
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: `Too many login or verification attempts from this IP address. Please wait ${windowMinutes} minutes before trying again.`,
      },
    });
  },
});
