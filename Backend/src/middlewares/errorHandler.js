/**
 * @fileoverview Terminal Express middleware for 404 handling and centralized error serialization.
 * Must be registered after all API routers: `notFoundHandler` first, followed by `errorHandler`.
 * Normalizes `AppError`, Mongoose validation/cast/duplicate-key errors, and JWT errors into
 * consistent `{ success: false, code, message, details? }` JSON responses.
 */

import { AppError } from '../utils/AppError.js';

/**
 * Handle unmatched routes with a structured 404 JSON payload.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @returns {void}
 */
export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    code: 'NOT_FOUND',
    message: `Route ${req.method} ${req.originalUrl} not found`,
  });
}

/**
 * Global 4-argument Express error handling middleware.
 * Delegates to Express's default handler if headers were already flushed, otherwise maps known
 * application, Mongoose, MongoDB (`11000`), and JWT errors to HTTP status codes and redacts
 * unexpected internal error messages in production.
 *
 * @param {any} err
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {any}
 */
export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (err?.name === 'ValidationError') {
    const details = Object.values(err.errors || {}).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    return res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: details[0]?.message || 'Validation failed',
      details,
    });
  }

  if (err?.name === 'CastError') {
    return res.status(400).json({
      success: false,
      code: 'INVALID_ID',
      message: `Invalid ${err.path || 'identifier'} value`,
    });
  }

  // MongoDB E11000 unique index violation
  if (err?.code === 11000) {
    const fields = Object.keys(err.keyPattern || err.keyValue || {});
    return res.status(409).json({
      success: false,
      code: 'DUPLICATE_KEY',
      message: `Duplicate value for ${fields.join(', ') || 'unique field'}`,
      details: err.keyValue || null,
    });
  }

  if (err?.name === 'JsonWebTokenError' || err?.name === 'TokenExpiredError') {
    return res.status(401).json({
      success: false,
      code: 'INVALID_TOKEN',
      message: 'Invalid or expired authentication token',
    });
  }

  const statusCode = err?.statusCode || 500;
  return res.status(statusCode).json({
    success: false,
    code: 'INTERNAL_SERVER_ERROR',
    message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err?.message || 'Internal server error',
  });
}
