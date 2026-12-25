import mongoose from 'mongoose';

/**
 * Escapes HTML special characters to prevent XSS in server-rendered print views
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escapes regular expression metacharacters to prevent ReDoS and regex injection
 * @param {string} value
 * @returns {string}
 */
export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Validates whether a value is a well-formed 24-character hex MongoDB ObjectId
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidObjectId(value) {
  return typeof value === 'string' && /^[0-9a-fA-F]{24}$/.test(value) && mongoose.Types.ObjectId.isValid(value);
}

/**
 * Extracts a trimmed plain string from a query parameter, rejecting objects/arrays
 * to prevent Express qs-based MongoDB operator injection (e.g. ?field[$ne]=x)
 * @param {unknown} value
 * @returns {string|null}
 */
export function safeQueryString(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Parses a date string from query parameters safely, returning null if invalid
 * @param {unknown} value
 * @returns {Date|null}
 */
export function safeQueryDate(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const d = new Date(value.trim());
  return Number.isNaN(d.getTime()) ? null : d;
}
