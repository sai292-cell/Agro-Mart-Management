import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import apiRouter from './routes/index.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

const app = express();

// Trust reverse proxy headers in production (for accurate IP rate limiting behind Render/Railway/Nginx)
if (env.TRUST_PROXY === 'true' || env.TRUST_PROXY === '1') {
  app.set('trust proxy', 1);
} else if (env.NODE_ENV === 'production' && env.TRUST_PROXY !== 'false' && env.TRUST_PROXY !== '0') {
  app.set('trust proxy', 1);
}

// Security headers with Helmet
app.use(helmet());

// Explicit CORS configuration supporting comma-separated allowed origins
const allowedOrigins = env.CLIENT_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, or server-to-server)
      if (!origin || allowedOrigins.includes(origin) || (env.NODE_ENV !== 'production' && allowedOrigins.includes('*'))) {
        callback(null, true);
      } else {
        const corsErr = new Error('Origin not allowed by CORS policy');
        corsErr.statusCode = 403;
        corsErr.code = 'CORS_ORIGIN_DENIED';
        callback(corsErr);
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Idempotency-Key', 'idempotency-key', 'X-Idempotency-Key'],
  })
);

// Body and cookie parsing
app.use(express.json({ limit: env.BODY_LIMIT }));
app.use(express.urlencoded({ extended: true, limit: env.BODY_LIMIT }));
app.use(cookieParser());

// Versioned API routes
app.use(env.API_PREFIX, apiRouter);

// 404 handler for unknown routes
app.use(notFoundHandler);

// Centralized error handler
app.use(errorHandler);

export default app;
