import { env } from '../config/env.js';

/**
 * 404 Not Found handler for unmatched API routes
 */
export const notFoundHandler = (req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `The requested endpoint ${req.method} ${req.originalUrl} does not exist.`,
    },
  });
};

/**
 * Centralized error handler
 */
export const errorHandler = (err, req, res, next) => { // eslint-disable-line no-unused-vars
  // Handle Zod 4 validation errors cleanly as HTTP 400
  if (err?.name === 'ZodError' && Array.isArray(err.issues)) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: err.issues[0]?.message || 'Validation failed.',
        details: err.issues.map((issue) => ({
          path: issue.path,
          message: issue.message,
        })),
      },
    });
  }

  // Handle malformed JSON request bodies
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON in request body.',
      },
    });
  }

  // Handle invalid MongoDB ObjectId CastErrors safely
  if (err?.name === 'CastError') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_ID',
        message: `Invalid identifier format for field '${err.path || 'id'}'.`,
      },
    });
  }

  const statusCode = err.statusCode || err.status || 500;
  const message = err.message || 'Internal Server Error';

  // Log safe summary in production; detailed error in dev/test
  if (env.NODE_ENV === 'production') {
    console.error(`[Error] ${req.method} ${req.originalUrl} -> ${statusCode} ${err.code || err.name || 'ERROR'}: ${message}`);
  } else {
    console.error(`[Error] ${req.method} ${req.originalUrl}:`, err);
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code: err.code || 'INTERNAL_ERROR',
      message: statusCode >= 500 && env.NODE_ENV === 'production'
        ? 'An unexpected internal server error occurred.'
        : message,
      ...(env.NODE_ENV !== 'production' && { stack: err.stack }),
    },
  });
};
