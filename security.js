const crypto = require('crypto');

const SESSION_COOKIE_NAME = 'lb_session';
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function getSecurityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'X-XSS-Protection': '1; mode=block',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      "connect-src 'self'",
      "frame-src 'self'",
      "frame-ancestors 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  };
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value || ''), 'utf8').digest('hex');
}

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain || ''), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(plain, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  try {
    const derived = crypto.scryptSync(String(plain || ''), salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function generateSignedToken(payload, secretKey) {
  if (!secretKey || typeof secretKey !== 'string') {
    throw new Error('SESSION_SECRET não configurado.');
  }
  const body = {
    ...payload,
    iat: Math.floor(Date.now() / 1000),
    jti: crypto.randomBytes(16).toString('hex'),
  };
  const b64 = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secretKey).update(b64).digest('hex');
  return `${b64}.${sig}`;
}

function verifySignedToken(token, secretKey) {
  if (!token || typeof token !== 'string' || !secretKey) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  if (!b64 || !/^[0-9a-f]{64}$/i.test(sig)) return null;
  try {
    const expected = crypto.createHmac('sha256', secretKey).update(b64).digest('hex');
    const a = Buffer.from(sig, 'hex');
    const b = Buffer.from(expected, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const data = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    if (!data || typeof data !== 'object' || !data.uid) return null;
    if (data.exp && Date.now() / 1000 > Number(data.exp)) return null;
    return data;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = String(req?.headers?.cookie || '');
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k || FORBIDDEN_KEYS.has(k)) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function buildSessionCookie(token, { secure = false, maxAgeSec = 60 * 60 * 24 * 14 } = {}) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function buildClearSessionCookie({ secure = false } = {}) {
  return buildSessionCookie('', { secure, maxAgeSec: 0 });
}

function createRateLimiter({ windowMs = 60_000, max = 30, maxKeys = 5000 } = {}) {
  const buckets = new Map();

  function cleanup(now) {
    if (buckets.size <= maxKeys) return;
    for (const [key, list] of buckets.entries()) {
      const fresh = list.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) buckets.delete(key);
      else buckets.set(key, fresh);
    }
  }

  return function check(key) {
    const now = Date.now();
    const safeKey = String(key || 'anon').slice(0, 128);
    let list = buckets.get(safeKey);
    if (!list) {
      cleanup(now);
      list = [];
    }
    const fresh = list.filter((ts) => now - ts < windowMs);
    if (fresh.length >= max) {
      buckets.set(safeKey, fresh);
      const oldest = fresh[0];
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      return { allowed: false, retryAfterSec };
    }
    fresh.push(now);
    buckets.set(safeKey, fresh);
    return { allowed: true, retryAfterSec: 0 };
  };
}

function isAllowedOrigin(origin, host, allowedList) {
  if (!origin) return true;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (host && parsed.host.toLowerCase() === String(host).toLowerCase()) {
    return true;
  }
  if (Array.isArray(allowedList)) {
    return allowedList.includes(parsed.origin);
  }
  return false;
}

function isCsrfSafe(req, usedCookieAuth, allowedOrigins) {
  const method = String(req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (!usedCookieAuth) return true;

  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const host = req.headers.host;

  if (origin && !isAllowedOrigin(origin, host, allowedOrigins)) return false;
  if (!origin && referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (!isAllowedOrigin(refOrigin, host, allowedOrigins)) return false;
    } catch {
      return false;
    }
  }

  const xrw = String(req.headers['x-requested-with'] || '');
  return xrw.toLowerCase() === 'xmlhttprequest';
}

function containsUnsafeControlChars(str) {
  // Block NUL and non-whitespace ASCII control chars (allow \n, \r, \t)
  return /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(str);
}

function assertSafeObject(value, depth = 0) {
  if (depth > 8) {
    throw Object.assign(new Error('Estrutura de dados muito profunda.'), { status: 400 });
  }
  if (typeof value === 'string') {
    if (containsUnsafeControlChars(value)) {
      throw Object.assign(new Error('Caracteres inválidos detectados.'), { status: 400 });
    }
    return;
  }
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    if (value.length > 200) {
      throw Object.assign(new Error('Lista excede o limite permitido.'), { status: 400 });
    }
    for (const item of value) assertSafeObject(item, depth + 1);
    return;
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw Object.assign(new Error('Chave JSON não permitida.'), { status: 400 });
    }
    assertSafeObject(value[key], depth + 1);
  }
}

function assertBoundedString(val, fieldName, { min = 0, max = 200 } = {}) {
  if (val === undefined || val === null) return '';
  if (typeof val !== 'string') {
    throw Object.assign(new Error(`Campo ${fieldName} inválido.`), { status: 400 });
  }
  if (containsUnsafeControlChars(val)) {
    throw Object.assign(new Error(`Campo ${fieldName} contém caracteres inválidos.`), { status: 400 });
  }
  const trimmed = val.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw Object.assign(
      new Error(`Campo ${fieldName} deve ter entre ${min} e ${max} caracteres.`),
      { status: 400 }
    );
  }
  return trimmed;
}

function assertSafePathParam(val, fieldName = 'identificador') {
  const s = String(val || '');
  if (
    !s ||
    s.length > 100 ||
    s.includes('\0') ||
    s.includes('..') ||
    s.includes('/') ||
    s.includes('\\') ||
    !/^[A-Za-z0-9._-]+$/.test(s)
  ) {
    throw Object.assign(new Error(`${fieldName} inválido.`), { status: 400 });
  }
  return s;
}

function sanitizeForLog(input) {
  let str =
    input instanceof Error
      ? `${input.name}: ${input.message}`
      : typeof input === 'string'
        ? input
        : (() => {
            try {
              return JSON.stringify(input);
            } catch {
              return String(input);
            }
          })();

  return str
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [REDACTED]')
    .replace(/sb_publishable_[A-Za-z0-9_\-]+/g, 'sb_publishable_[REDACTED]')
    .replace(/sb_secret_[A-Za-z0-9_\-]+/g, 'sb_secret_[REDACTED]')
    .replace(/eyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+/g, '[JWT_REDACTED]')
    .replace(/(password|secret|apikey|api_key|token)(["']?\s*[:=]\s*["']?)[^\s"',;}]+/gi, '$1$2[REDACTED]');
}

function hasRawForbiddenJsonKeys(rawText) {
  return /"(__proto__|constructor|prototype)"\s*:/.test(String(rawText || ''));
}

module.exports = {
  SESSION_COOKIE_NAME,
  getSecurityHeaders,
  sha256Hex,
  hashPassword,
  verifyPassword,
  generateSignedToken,
  verifySignedToken,
  parseCookies,
  buildSessionCookie,
  buildClearSessionCookie,
  createRateLimiter,
  isAllowedOrigin,
  isCsrfSafe,
  assertSafeObject,
  assertBoundedString,
  assertSafePathParam,
  hasRawForbiddenJsonKeys,
  sanitizeForLog,
};
