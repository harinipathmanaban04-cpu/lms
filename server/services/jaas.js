import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { ApiError } from '../utils/http.js';

const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let cachedPrivateKey = null;
let cachedKeyPath = '';

export function jaasEnabled() {
  return Boolean(config.jaas?.appId && config.jaas?.apiKeyId && config.jaas?.privateKeyPath);
}

export function resolvePrivateKeyPath() {
  const raw = config.jaas?.privateKeyPath || './secrets/jaas_private.pem';
  return path.isAbsolute(raw) ? raw : path.resolve(SERVER_ROOT, raw);
}

function loadPrivateKey() {
  const resolved = resolvePrivateKeyPath();
  if (cachedPrivateKey && cachedKeyPath === resolved) return cachedPrivateKey;
  if (!fs.existsSync(resolved)) {
    throw new ApiError(503, 'JaaS private key file is missing on the server.');
  }
  const pem = fs.readFileSync(resolved, 'utf8');
  try {
    crypto.createPrivateKey(pem);
  } catch {
    throw new ApiError(503, 'JaaS private key is invalid or unreadable.');
  }
  cachedPrivateKey = pem;
  cachedKeyPath = resolved;
  return cachedPrivateKey;
}

export function clearJaasKeyCache() {
  cachedPrivateKey = null;
  cachedKeyPath = '';
}

export function jaasRoomName(roomName) {
  const appId = config.jaas?.appId || '';
  const clean = String(roomName || '').replace(/^\/+/, '');
  if (!appId) return clean;
  if (clean.startsWith(`${appId}/`)) return clean;
  return `${appId}/${clean}`;
}

export function jaasMeetingUrl(roomName) {
  const domain = config.jaas?.domain || '8x8.vc';
  return `https://${domain}/${jaasRoomName(roomName)}`;
}

export function jaasScriptUrl() {
  const domain = config.jaas?.domain || '8x8.vc';
  const appId = config.jaas?.appId || '';
  return appId ? `https://${domain}/${appId}/external_api.js` : `https://${domain}/external_api.js`;
}

/**
 * Generates a short-lived RS256 JaaS JWT restricted to the specified user and meeting room.
 * Never logs or exposes the private key or JWT.
 */
export function signJaasJwt({ user, roomName, isModerator = false }) {
  if (!config.jaas?.appId || !config.jaas?.apiKeyId) {
    throw new ApiError(503, 'JaaS credentials (JAAS_APP_ID / JAAS_API_KEY_ID) are not configured.');
  }
  if (!user?._id || !roomName) {
    throw new ApiError(400, 'Participant and room name are required for JaaS token generation.');
  }

  const privateKey = loadPrivateKey();
  const nowSec = Math.floor(Date.now() / 1000);
  const ttl = Math.max(300, Math.min(28800, Number(config.jaas.tokenTtlSec) || 7200));

  const shortRoom = String(roomName).replace(/^\/+/, '').replace(new RegExp(`^${config.jaas.appId}/`), '');

  const payload = {
    aud: 'jitsi',
    iss: 'chat',
    sub: config.jaas.appId,
    room: shortRoom,
    nbf: nowSec - 10,
    exp: nowSec + ttl,
    context: {
      user: {
        id: String(user._id),
        name: String(user.name || 'Participant'),
        email: String(user.email || ''),
        avatar: '',
        moderator: Boolean(isModerator),
      },
      features: {
        livestreaming: Boolean(isModerator),
        recording: Boolean(isModerator),
        transcription: Boolean(isModerator),
        'outbound-call': false,
      },
    },
  };

  return jwt.sign(payload, privateKey, {
    algorithm: 'RS256',
    header: {
      kid: config.jaas.apiKeyId,
      typ: 'JWT',
    },
  });
}
