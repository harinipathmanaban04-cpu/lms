import { ZodError } from 'zod';
import { ApiError } from '../utils/http.js';
import multer from 'multer';

export function notFound(_req, _res, next) {
  next(new ApiError(404, 'Route not found'));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({ message: err.issues[0]?.message ? `${err.issues[0].path.join('.') || 'input'}: ${err.issues[0].message}` : 'Invalid input', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
  }
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : err.message });
  }
  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'value';
    return res.status(409).json({ message: `A record with this ${field} already exists` });
  }
  if (err?.name === 'CastError') return res.status(400).json({ message: 'Invalid identifier' });
  if (err?.name === 'ValidationError') return res.status(400).json({ message: err.message });
  if (typeof err?.code === 'string' && err.code.startsWith('ERR_ERL_')) {
    console.error(`[rate-limit] ${err.code}: ${err.message}`);
  }
  const status = err.status || 500;
  if (status >= 500 && process.env.NODE_ENV !== 'test') console.error(err);
  const exposeMessage = err instanceof ApiError || status < 500;
  res.status(status).json({ message: exposeMessage ? err.message : 'Something went wrong on the server', code: err.code });
}
