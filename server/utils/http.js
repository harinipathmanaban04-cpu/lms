import mongoose from 'mongoose';
import { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const validate = (schema, source = 'body') => (req, _res, next) => {
  try {
    req[source] = schema.parse(req[source]);
    next();
  } catch (e) {
    next(e instanceof ZodError ? e : new ApiError(400, 'Invalid request'));
  }
};

export const isId = (v) => mongoose.isValidObjectId(v) && String(new mongoose.Types.ObjectId(v)) === String(v);
export const oid = (v) => new mongoose.Types.ObjectId(String(v));
export function mustId(v, label = 'id') {
  if (!isId(v)) throw new ApiError(400, `Invalid ${label}`);
  return String(v);
}

export function pageParams(q, defLimit = 20) {
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(q.limit, 10) || defLimit));
  return { page, limit, skip: (page - 1) * limit };
}
export const paged = (items, total, { page, limit }) => ({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)), limit });

export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const round = (n, d = 1) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;
export const pct = (a, b) => (b ? round((a / b) * 100) : 0);
export const uniqIds = (arr) => [...new Set(arr.filter(Boolean).map(String))];
