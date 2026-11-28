import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { User } from '../models/User.js';
import { ApiError, asyncHandler } from '../utils/http.js';

export const signAccess = (user) => jwt.sign({ id: String(user._id), role: user.role, typ: 'access' }, config.jwtSecret, { expiresIn: config.jwtExpires });
export const signMedia = (user) => jwt.sign({ id: String(user._id), role: user.role, typ: 'media' }, config.jwtSecret, { expiresIn: config.mediaTokenExpires });

export function verifyToken(token, typ) {
  const d = jwt.verify(token, config.jwtSecret);
  if (typ && d.typ !== typ) throw new Error('wrong token type');
  return d;
}

/** Loads the user from MongoDB on every request, so deactivation / deletion take effect immediately. */
export async function loadUser(decoded) {
  const user = await User.findById(decoded.id);
  if (!user) throw new ApiError(401, 'Session is no longer valid', 'SESSION_INVALID');
  if (user.status !== 'active') throw new ApiError(403, 'Your account is inactive. Please contact the administrator.', 'ACCOUNT_INACTIVE');
  if (user.role !== decoded.role) throw new ApiError(401, 'Session is no longer valid', 'SESSION_INVALID');
  return user;
}

const MEDIA_QUERY_PATH_RX = /^\/api\/(videos\/[^/]+\/stream|materials\/[^/]+\/file|chat\/messages\/[^/]+\/file|assignments\/(?:[^/]+\/reference-file\/\d+|submissions\/[^/]+(?:\/history\/\d+)?\/file\/\d+)|certificates\/[^/]+\/download)$/;

export const authenticate = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const fullPath = `${req.baseUrl || ''}${req.path || ''}`;
  let decoded;
  try {
    if (header.startsWith('Bearer ')) decoded = verifyToken(header.slice(7), 'access');
    else if (req.method === 'GET' && typeof req.query.t === 'string' && MEDIA_QUERY_PATH_RX.test(fullPath)) decoded = verifyToken(req.query.t, 'media');
    else throw new Error('missing');
  } catch {
    throw new ApiError(401, 'Authentication required', 'UNAUTHENTICATED');
  }
  req.user = await loadUser(decoded);
  next();
});

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(new ApiError(403, 'You do not have permission to perform this action', 'FORBIDDEN'));
  next();
};
