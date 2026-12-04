import rateLimit from 'express-rate-limit';

/**
 * Creates an express-rate-limit middleware backed by the built-in MemoryStore
 * with safe diagnostic logging on limit hits and store errors.
 */
export function createRateLimiter(name, options) {
  const message = options?.message || { message: 'Too many requests, please slow down.' };

  return rateLimit({
    standardHeaders: true,
    legacyHeaders: false,
    passOnStoreError: true,
    ...options,
    handler: (req, res, _next, opts) => {
      if (process.env.NODE_ENV !== 'test') {
        console.warn(
          `[rate-limit:${name}] 429 limit exceeded method=${req.method} path=${req.originalUrl || req.url} ip=${req.ip}`
        );
      }
      res.status(opts.statusCode || 429).json(typeof message === 'function' ? message(req, res) : message);
    },
  });
}
