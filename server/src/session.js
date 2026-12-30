import crypto from 'node:crypto';
import { config } from './config.js';

const COOKIE = 'alumnx_session';
const YEAR = 365 * 24 * 60 * 60 * 1000;

/**
 * No sign-up: each browser gets a long random session id in an httpOnly cookie.
 * Only its hash is stored, so the database alone cannot be used to open someone's chats.
 */
export function session(req, res, next) {
  let token = req.cookies[COOKIE];
  if (!/^[\w-]{43}$/.test(token ?? '')) token = crypto.randomBytes(32).toString('base64url');
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: config.production, maxAge: YEAR });
  req.userId = crypto.createHash('sha256').update(token).digest('hex');
  next();
}
