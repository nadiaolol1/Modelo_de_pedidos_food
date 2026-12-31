const { loadEnv } = require('./env.js');
loadEnv();

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createSupabaseDatabase } = require('./supabase-db.js');

function loadSqliteCreateDatabase() {
  return require('./db.js').createDatabase;
}
const {
  probeSupabaseReady,
  uploadToSupabaseStorage,
  downloadFromSupabaseStorage,
} = require('./supabase-client.js');
const {
  normalizeBrPhone,
  normalizeBrCep,
  formatBrCep,
  composeAddressFromCep,
  resolveDeliveryZoneForAddress,
  sanitizeText,
} = require('./menu-data.js');

function toPublicZoneQuote(zone) {
  if (!zone) return null;
  return {
    id: zone.id,
    name: zone.name,
    fee: Math.max(0, Number(zone.fee) || 0),
    extraMinutes: Math.max(0, Number(zone.extraMinutes) || 0),
  };
}
const {
  SESSION_COOKIE_NAME,
  getSecurityHeaders,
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
} = require('./security.js');

const ROOT = __dirname;
const DEFAULT_DATA_DIR = path.join(ROOT, 'data');
const DEFAULT_DB_PATH = path.join(DEFAULT_DATA_DIR, 'platform.db');
const DEFAULT_UPLOADS_DIR = path.join(DEFAULT_DATA_DIR, 'uploads');
const DEFAULT_LEGACY_ORDERS = path.join(DEFAULT_DATA_DIR, 'orders.json');
const IMG_DIR = path.join(ROOT, 'img');

const HOST =
  process.env.HOST ||
  (process.env.NODE_ENV === 'production' || process.env.RENDER
    ? '0.0.0.0'
    : '127.0.0.1');
const PORT = Number(process.env.PORT) || 8080;
const MAX_JSON_BYTES = 128 * 1024;
const MAX_UPLOAD_JSON_BYTES = 4 * 1024 * 1024;
const MAX_UPLOAD_BINARY_BYTES = 2.5 * 1024 * 1024;

const ALLOWED_STATIC = new Map([
  ['/', path.join(ROOT, 'index.html')],
  ['/index.html', path.join(ROOT, 'index.html')],
  ['/styles.css', path.join(ROOT, 'styles.css')],
  ['/app.js', path.join(ROOT, 'app.js')],
  ['/menu-data.js', path.join(ROOT, 'menu-data.js')],
  ['/store-client.js', path.join(ROOT, 'store-client.js')],
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
};

function parseAllowedOrigins() {
  const list = [];
  const raw = String(process.env.ALLOWED_ORIGINS || '').trim();
  if (raw) {
    for (const s of raw.split(',')) {
      const clean = s.trim();
      if (clean) list.push(clean);
    }
  } else {
    list.push(`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`);
  }
  const envOrigins = [
    process.env.RENDER_EXTERNAL_URL,
    process.env.URL,
    process.env.DEPLOY_PRIME_URL,
    process.env.SITE_URL,
  ];
  for (const candidate of envOrigins) {
    const clean = String(candidate || '').trim();
    if (/^https:\/\/[a-z0-9.-]+$/i.test(clean) && !list.includes(clean)) {
      list.push(clean);
    }
  }
  return list;
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    ...getSecurityHeaders(),
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function readBody(req, maxBytes = MAX_JSON_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error('Payload muito grande.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        if (!text) return resolve({});
        if (hasRawForbiddenJsonKeys(text)) {
          return reject(Object.assign(new Error('Chave JSON não permitida.'), { status: 400 }));
        }
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(Object.assign(new Error('JSON inválido.'), { status: 400 }));
        }
        assertSafeObject(parsed);
        resolve(parsed);
      } catch (err) {
        const status = err && err.status ? err.status : 400;
        reject(Object.assign(new Error(status === 400 && err?.message ? err.message : 'JSON inválido.'), { status }));
      }
    });
    req.on('error', reject);
  });
}

function detectImageTypeByMagic(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function validateUploadDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw Object.assign(new Error('Envie uma imagem PNG, JPG ou WEBP válida.'), { status: 400 });
  }
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) {
    throw Object.assign(new Error('Formato de imagem não suportado. Use PNG, JPG ou WEBP.'), { status: 400 });
  }
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (!buffer.length || buffer.length > MAX_UPLOAD_BINARY_BYTES) {
    throw Object.assign(new Error('Imagem excede o limite de 2,5 MB.'), { status: 400 });
  }
  const detected = detectImageTypeByMagic(buffer);
  if (!detected) {
    throw Object.assign(new Error('O arquivo enviado não é uma imagem válida.'), { status: 400 });
  }
  const fileName = `img_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${detected.ext}`;
  return { fileName, buffer, mime: detected.mime, size: buffer.length };
}

async function saveValidatedUpload(uploadsDir, dataUrl, storageMode = 'local') {
  const validated = validateUploadDataUrl(dataUrl);
  if (storageMode === 'supabase') {
    await uploadToSupabaseStorage(validated.fileName, validated.buffer, validated.mime);
    return { url: `uploads/${validated.fileName}`, mime: validated.mime, size: validated.size };
  }
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
  fs.writeFileSync(path.join(uploadsDir, validated.fileName), validated.buffer);
  return { url: `uploads/${validated.fileName}`, mime: validated.mime, size: validated.size };
}

function streamFile(res, filePath, cacheControl) {
  return new Promise((resolve) => {
    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) {
        sendJson(res, 404, { error: 'Arquivo não encontrado.' });
        return resolve();
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        ...getSecurityHeaders(),
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': cacheControl || (ext === '.html' ? 'no-cache' : 'public, max-age=300'),
      });
      const rs = fs.createReadStream(filePath);
      rs.on('error', () => {
        try { res.end(); } catch {}
        resolve();
      });
      rs.on('end', resolve);
      rs.pipe(res);
    });
  });
}

function safeResolveSubdir(baseDir, rawSegment) {
  let decoded;
  try {
    decoded = decodeURIComponent(rawSegment);
  } catch {
    return { error: 400 };
  }
  if (!decoded || decoded.includes('\0') || decoded.includes('\\') || decoded.includes('..')) {
    return { error: 403 };
  }
  const resolvedBase = path.resolve(baseDir);
  const candidate = path.resolve(resolvedBase, decoded);
  if (!candidate.startsWith(resolvedBase + path.sep)) {
    return { error: 403 };
  }
  return { path: candidate };
}

function extractSessionCredential(req) {
  const auth = String(req.headers.authorization || '');
  if (auth.startsWith('Bearer ')) {
    return { token: auth.slice(7).trim(), viaCookie: false };
  }
  const cookies = parseCookies(req);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], viaCookie: true };
  }
  return { token: '', viaCookie: false };
}

function getClientIp(req) {
  const nfIp = String(req.headers?.['x-nf-client-connection-ip'] || '').trim();
  if (nfIp) return nfIp.slice(0, 64);
  const fwd = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  if (fwd) return fwd.slice(0, 64);
  return String(req.socket?.remoteAddress || 'local').slice(0, 64);
}

function isHttpsRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return proto === 'https' || Boolean(req.socket?.encrypted) || process.env.NODE_ENV === 'production';
}

const CEP_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CEP_CACHE_MAX_ENTRIES = 1000;

async function fetchJsonWithTimeout(url, timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function lookupCepUpstream(cleanCep) {
  if (!/^\d{8}$/.test(cleanCep)) return null;
  let lastError = null;

  try {
    const via = await fetchJsonWithTimeout(`https://viacep.com.br/ws/${cleanCep}/json/`, 4000);
    if (via.ok && via.data) {
      if (via.data.erro === true || via.data.erro === 'true') {
        return null;
      }
      if (via.data.cep || via.data.localidade || via.data.logradouro) {
        const info = {
          cep: formatBrCep(via.data.cep || cleanCep),
          street: sanitizeText(via.data.logradouro, 120),
          neighborhood: sanitizeText(via.data.bairro, 80),
          city: sanitizeText(via.data.localidade, 80),
          state: sanitizeText(via.data.uf, 2).toUpperCase(),
          complement: sanitizeText(via.data.complemento, 60),
        };
        info.formatted = composeAddressFromCep(info, '', info.complement);
        return info;
      }
    } else if (via.status === 404) {
      return null;
    } else {
      lastError = new Error(`ViaCEP status ${via.status}`);
    }
  } catch (err) {
    lastError = err;
  }

  try {
    const br = await fetchJsonWithTimeout(`https://brasilapi.com.br/api/cep/v1/${cleanCep}`, 4000);
    if (br.status === 404) return null;
    if (br.ok && br.data && (br.data.cep || br.data.city || br.data.street)) {
      const info = {
        cep: formatBrCep(br.data.cep || cleanCep),
        street: sanitizeText(br.data.street, 120),
        neighborhood: sanitizeText(br.data.neighborhood, 80),
        city: sanitizeText(br.data.city, 80),
        state: sanitizeText(br.data.state, 2).toUpperCase(),
        complement: '',
      };
      info.formatted = composeAddressFromCep(info, '', '');
      return info;
    }
    lastError = new Error(`BrasilAPI status ${br.status}`);
  } catch (err) {
    lastError = err;
  }

  throw lastError || new Error('Serviço de CEP indisponível.');
}

function createRequestHandler(repo, options = {}) {
  const uploadsDir = options.uploadsDir || DEFAULT_UPLOADS_DIR;
  const storageMode = options.storageMode === 'supabase' ? 'supabase' : 'local';
  const allowedOrigins = options.allowedOrigins || parseAllowedOrigins();
  const rateLimitDisabled = Boolean(options.rateLimitDisabled);
  const cepLookup =
    typeof options.cepLookup === 'function' ? options.cepLookup : lookupCepUpstream;
  const cepCache = new Map();
  const demoEnabled =
    options.demoEnabled !== undefined
      ? Boolean(options.demoEnabled)
      : process.env.ALLOW_DEMO_MODE === 'true' ||
        (process.env.ALLOW_DEMO_MODE !== 'false' && process.env.NODE_ENV !== 'production');

  const authLimiter = createRateLimiter({ windowMs: 60_000, max: 10 });
  const writeLimiter = createRateLimiter({ windowMs: 60_000, max: 45 });
  const apiLimiter = createRateLimiter({ windowMs: 60_000, max: 180 });
  const cepLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });

  if (storageMode === 'local' && !fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  async function getAuthContext(req) {
    const { token, viaCookie } = extractSessionCredential(req);
    if (!token) return { user: null, token: '', viaCookie: false };
    const user = await repo.getSessionUser(token);
    return { user, token, viaCookie };
  }

  async function requireAuth(req, res) {
    const ctx = await getAuthContext(req);
    if (!ctx.user) {
      sendJson(res, 401, { error: 'Faça login para continuar.' });
      return null;
    }
    if (!isCsrfSafe(req, ctx.viaCookie, allowedOrigins)) {
      sendJson(res, 403, { error: 'Requisição bloqueada por proteção CSRF.' });
      return null;
    }
    return ctx.user;
  }

  function isStoreManager(user, store) {
    if (!user || !store) return false;
    if (user.role === 'platform_admin') return true;
    return user.role === 'store_owner' && user.storeId === store.id;
  }

  async function requireStoreManager(req, res, store) {
    const user = await requireAuth(req, res);
    if (!user) return null;
    if (!isStoreManager(user, store)) {
      sendJson(res, 403, { error: 'Acesso restrito aos responsáveis deste estabelecimento.' });
      return null;
    }
    return user;
  }

  async function requirePlatformAdmin(req, res) {
    const user = await requireAuth(req, res);
    if (!user) return null;
    if (user.role !== 'platform_admin') {
      sendJson(res, 403, { error: 'Acesso restrito à Gestão da Plataforma.' });
      return null;
    }
    return user;
  }

  async function serveStatic(req, res, pathname) {
    if (ALLOWED_STATIC.has(pathname)) {
      return streamFile(res, ALLOWED_STATIC.get(pathname));
    }
    if (pathname.startsWith('/img/')) {
      const check = safeResolveSubdir(IMG_DIR, pathname.slice('/img/'.length));
      if (check.error) {
        return sendJson(res, check.error, {
          error: check.error === 403 ? 'Acesso negado.' : 'Caminho inválido.',
        });
      }
      return streamFile(res, check.path, 'public, max-age=600');
    }
    if (pathname.startsWith('/uploads/')) {
      const rawName = pathname.slice('/uploads/'.length);
      const check = safeResolveSubdir(uploadsDir, rawName);
      if (check.error) {
        return sendJson(res, check.error, {
          error: check.error === 403 ? 'Acesso negado.' : 'Caminho inválido.',
        });
      }
      if (storageMode === 'supabase') {
        const fileName = decodeURIComponent(rawName);
        const media = await downloadFromSupabaseStorage(fileName);
        if (!media) return sendJson(res, 404, { error: 'Arquivo não encontrado.' });
        res.writeHead(200, {
          ...getSecurityHeaders(),
          'Content-Type': media.contentType,
          'Cache-Control': 'public, max-age=86400',
        });
        return res.end(media.buffer);
      }
      return streamFile(res, check.path, 'public, max-age=86400');
    }
    return sendJson(res, 404, { error: 'Não encontrado.' });
  }

  function mapStoreError(res, err) {
    const status = err && err.status ? err.status : 400;
    return sendJson(res, status, { error: err?.message || 'Operação inválida.' });
  }

  function enforceRate(res, limiter, key) {
    if (rateLimitDisabled) return true;
    const verdict = limiter(key);
    if (!verdict.allowed) {
      sendJson(
        res,
        429,
        { error: 'Muitas tentativas em sequência. Aguarde alguns segundos.' },
        { 'Retry-After': String(verdict.retryAfterSec) }
      );
      return false;
    }
    return true;
  }

  const handler = async (req, res) => {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname;
    const method = String(req.method || 'GET').toUpperCase();
    const origin = req.headers.origin;
    const host = req.headers.host;
    const secureCookie = isHttpsRequest(req);

    try {
      // Strict CORS handling (never emits wildcard *)
      if (origin && !isAllowedOrigin(origin, host, allowedOrigins)) {
        if (method === 'OPTIONS' || pathname.startsWith('/api/')) {
          if (method === 'OPTIONS') {
            return sendJson(res, 403, { error: 'Origem não autorizada.' });
          }
        }
      }

      if (method === 'OPTIONS') {
        if (!origin || !isAllowedOrigin(origin, host, allowedOrigins)) {
          return sendJson(res, 403, { error: 'Origem não autorizada.' });
        }
        res.writeHead(204, {
          ...getSecurityHeaders(),
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Credentials': 'true',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE',
          'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With',
          Vary: 'Origin',
        });
        return res.end();
      }

      const ip = getClientIp(req);

      if (pathname.startsWith('/api/')) {
        if (!enforceRate(res, apiLimiter, `api:${ip}`)) return;
      }

      // Health — zero metadata disclosure
      if (pathname === '/api/health' && method === 'GET') {
        return sendJson(res, 200, { ok: true });
      }

      // CEP Lookup BFF proxy (keeps external APIs off the browser & respects connect-src 'self')
      const cepMatch = /^\/api\/cep\/([^/]+)$/.exec(pathname);
      if (cepMatch && method === 'GET') {
        if (!enforceRate(res, cepLimiter, `cep:${ip}`)) return;
        let rawSeg;
        try {
          rawSeg = decodeURIComponent(cepMatch[1]);
        } catch {
          return sendJson(res, 400, { error: 'CEP inválido. Informe 8 dígitos.' });
        }
        if (!/^\d{5}-?\d{3}$/.test(rawSeg)) {
          return sendJson(res, 400, { error: 'CEP inválido. Informe 8 dígitos.' });
        }
        const cleanCep = normalizeBrCep(rawSeg);
        const storeParam = urlObj.searchParams.get('store') || '';
        const attachQuote = async (addrInfo) => {
          if (!storeParam) return addrInfo;
          let targetSlug;
          try {
            targetSlug = assertSafePathParam(
              assertBoundedString(storeParam, 'loja', { min: 1, max: 60 }),
              'slug'
            );
          } catch {
            return addrInfo;
          }
          const st = await repo.getStoreBySlug(targetSlug);
          if (!st) return { ...addrInfo, deliveryZone: null };
          const zones = await repo.listStoreZones(st.id);
          const matched = resolveDeliveryZoneForAddress(zones, addrInfo, {
            allowFallback: true,
          });
          return { ...addrInfo, deliveryZone: toPublicZoneQuote(matched) };
        };
        const cached = cepCache.get(cleanCep);
        if (cached && cached.expiresAt > Date.now()) {
          return sendJson(res, 200, await attachQuote(cached.value));
        }
        try {
          const info = await cepLookup(cleanCep);
          if (!info) {
            return sendJson(res, 404, { error: 'CEP não encontrado.' });
          }
          const normalized = {
            cep: formatBrCep(info.cep || cleanCep),
            street: sanitizeText(info.street, 120),
            neighborhood: sanitizeText(info.neighborhood, 80),
            city: sanitizeText(info.city, 80),
            state: sanitizeText(info.state, 2).toUpperCase(),
            complement: sanitizeText(info.complement, 60),
          };
          normalized.formatted =
            sanitizeText(info.formatted, 220) ||
            composeAddressFromCep(normalized, '', normalized.complement);
          if (cepCache.size >= CEP_CACHE_MAX_ENTRIES) {
            const oldestKey = cepCache.keys().next().value;
            cepCache.delete(oldestKey);
          }
          cepCache.set(cleanCep, {
            value: normalized,
            expiresAt: Date.now() + CEP_CACHE_TTL_MS,
          });
          return sendJson(res, 200, await attachQuote(normalized));
        } catch (err) {
          console.error('[cep lookup error]', sanitizeForLog(err));
          return sendJson(res, 503, {
            error: 'Não foi possível consultar o CEP agora. Preencha o endereço manualmente.',
          });
        }
      }

      // Public Stores list
      if (pathname === '/api/stores' && method === 'GET') {
        const stores = (await repo.listStores({ includeInactive: false })).map((s) => ({
          id: s.id,
          slug: s.slug,
          name: s.name,
          since: s.since,
          subtitle: s.subtitle,
          city: s.city,
          logoUrl: s.logoUrl,
          bannerUrl: s.bannerUrl,
          primaryColor: s.primaryColor,
          rating: s.rating,
          reviewCount: s.reviewCount,
        }));
        return sendJson(res, 200, stores);
      }

      // Auth Routes
      if (pathname === '/api/auth/login' && method === 'POST') {
        if (!enforceRate(res, authLimiter, `login:${ip}`)) return;
        const body = await readBody(req);
        const email = assertBoundedString(body.email, 'email', { min: 3, max: 120 });
        const password = assertBoundedString(body.password, 'senha', { min: 1, max: 128 });
        const result = await repo.authenticateStaff(email, password);
        if (!result) {
          return sendJson(res, 401, { error: 'E-mail ou senha incorretos.' });
        }
        return sendJson(
          res,
          200,
          { user: result.user, storeSlug: result.storeSlug },
          { 'Set-Cookie': buildSessionCookie(result.token, { secure: secureCookie }) }
        );
      }

      if (pathname === '/api/auth/customer' && method === 'POST') {
        if (!enforceRate(res, authLimiter, `cust_auth:${ip}`)) return;
        const body = await readBody(req);
        const phone = assertBoundedString(body.phone, 'telefone', { min: 8, max: 25 });
        const name = assertBoundedString(body.name, 'nome', { min: 0, max: 80 });
        const address = assertBoundedString(body.address, 'endereço', { min: 0, max: 220 });
        const zoneId = assertBoundedString(body.zoneId, 'região', { min: 0, max: 80 });
        try {
          const result = await repo.upsertCustomerAndLogin({ phone, name, address, zoneId });
          return sendJson(
            res,
            200,
            { user: result.user },
            { 'Set-Cookie': buildSessionCookie(result.token, { secure: secureCookie }) }
          );
        } catch (err) {
          return mapStoreError(res, err);
        }
      }

      if (pathname === '/api/auth/demo' && method === 'POST') {
        if (!demoEnabled) {
          return sendJson(res, 403, { error: 'Modo teste desativado em produção.' });
        }
        if (!enforceRate(res, authLimiter, `demo_auth:${ip}`)) return;
        if (!isCsrfSafe(req, true, allowedOrigins)) {
          return sendJson(res, 403, { error: 'Requisição bloqueada por proteção CSRF.' });
        }
        const body = await readBody(req);
        const role = assertBoundedString(body.role, 'perfil', { min: 1, max: 30 });
        if (role !== 'customer' && role !== 'store_owner') {
          return sendJson(res, 403, { error: 'Perfil não permitido no modo teste.' });
        }
        const storeSlug = body.storeSlug
          ? assertSafePathParam(assertBoundedString(body.storeSlug, 'slug', { min: 1, max: 60 }), 'slug')
          : 'lu-burguers';
        const prevCtx = await getAuthContext(req);
        try {
          const result = await repo.createDemoSessionForRole(role, storeSlug);
          if (prevCtx.token) {
            await repo.deleteSession(prevCtx.token);
          }
          return sendJson(
            res,
            200,
            { user: result.user, storeSlug: result.storeSlug },
            { 'Set-Cookie': buildSessionCookie(result.token, { secure: secureCookie }) }
          );
        } catch (err) {
          return mapStoreError(res, err);
        }
      }

      if (pathname === '/api/auth/me' && method === 'GET') {
        const ctx = await getAuthContext(req);
        if (!ctx.user) return sendJson(res, 200, { user: null, storeSlug: null, demoEnabled });
        const store = ctx.user.storeId ? await repo.getStoreById(ctx.user.storeId) : null;
        return sendJson(res, 200, {
          user: ctx.user,
          storeSlug: store ? store.slug : null,
          demoEnabled,
        });
      }

      if (pathname === '/api/auth/profile' && method === 'PUT') {
        if (!enforceRate(res, writeLimiter, `write:${ip}`)) return;
        const user = await requireAuth(req, res);
        if (!user) return;
        const body = await readBody(req);
        if (body.name !== undefined) assertBoundedString(body.name, 'nome', { min: 2, max: 80 });
        if (body.phone !== undefined) assertBoundedString(body.phone, 'telefone', { min: 0, max: 25 });
        if (body.defaultAddress !== undefined) assertBoundedString(body.defaultAddress, 'endereço', { min: 0, max: 220 });
        const updated = await repo.updateUserProfile(user.id, body);
        return sendJson(res, 200, { user: updated });
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        const ctx = await getAuthContext(req);
        if (ctx.user && !isCsrfSafe(req, ctx.viaCookie, allowedOrigins)) {
          return sendJson(res, 403, { error: 'Requisição bloqueada por proteção CSRF.' });
        }
        if (ctx.token) await repo.deleteSession(ctx.token);
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': buildClearSessionCookie({ secure: secureCookie }) });
      }

      // Platform Admin Routes
      if (pathname.startsWith('/api/platform/')) {
        const admin = await requirePlatformAdmin(req, res);
        if (!admin) return;
        if (method !== 'GET' && !enforceRate(res, writeLimiter, `write:${ip}`)) return;

        if (pathname === '/api/platform/overview' && method === 'GET') {
          return sendJson(res, 200, await repo.getPlatformOverview());
        }
        if (pathname === '/api/platform/stores' && method === 'GET') {
          return sendJson(res, 200, await repo.listStores({ includeInactive: true }));
        }
        if (pathname === '/api/platform/stores' && method === 'POST') {
          const body = await readBody(req);
          assertBoundedString(body.name, 'nome', { min: 2, max: 60 });
          if (body.ownerPassword) assertBoundedString(body.ownerPassword, 'senha', { min: 6, max: 128 });
          return sendJson(res, 201, await repo.createStore(body, admin));
        }
        const stMetaMatch = /^\/api\/platform\/stores\/([^/]+)$/.exec(pathname);
        if (stMetaMatch && method === 'PATCH') {
          const storeId = assertSafePathParam(decodeURIComponent(stMetaMatch[1]), 'id da loja');
          const body = await readBody(req);
          return sendJson(res, 200, await repo.updateStoreMeta(storeId, body, admin));
        }
        if (pathname === '/api/platform/users' && method === 'GET') {
          const role = urlObj.searchParams.get('role') || undefined;
          return sendJson(res, 200, await repo.listUsers({ role }));
        }
        if (pathname === '/api/platform/users' && method === 'POST') {
          const body = await readBody(req);
          assertBoundedString(body.name, 'nome', { min: 2, max: 80 });
          assertBoundedString(body.email, 'email', { min: 3, max: 120 });
          assertBoundedString(body.password, 'senha', { min: 6, max: 128 });
          return sendJson(res, 201, await repo.createStaffUser(body, admin));
        }
        if (pathname === '/api/platform/audit' && method === 'GET') {
          const limit = Number(urlObj.searchParams.get('limit')) || 50;
          return sendJson(res, 200, await repo.listAuditLogs(limit));
        }
        return sendJson(res, 404, { error: 'Rota da plataforma não encontrada.' });
      }

      // Scoped Store Routes
      const storeMatch = /^\/api\/stores\/([^/]+)\/(.+)$/.exec(pathname);
      if (storeMatch) {
        let slug;
        try {
          slug = assertSafePathParam(decodeURIComponent(storeMatch[1]), 'slug');
        } catch (err) {
          return mapStoreError(res, err);
        }
        const subPath = storeMatch[2];
        if (subPath.includes('..') || subPath.includes('\\') || subPath.includes('\0')) {
          return sendJson(res, 403, { error: 'Caminho inválido.' });
        }

        const store = await repo.getStoreBySlug(slug);
        if (!store) return sendJson(res, 404, { error: 'Estabelecimento não encontrado.' });

        if (method !== 'GET' && !enforceRate(res, writeLimiter, `write:${ip}`)) return;

        if (subPath === 'bootstrap' && method === 'GET') {
          const boot = await repo.getStoreBootstrap(slug);
          const ctx = await getAuthContext(req);
          const manager = isStoreManager(ctx.user, store);
          const active = (boot.zones || []).filter((z) => z && z.active !== false);
          boot.store.minDeliveryFee = active.length
            ? Math.min(...active.map((z) => Math.max(0, Number(z.fee) || 0)))
            : Math.max(0, Number(boot.store.deliveryFee) || 0);
          if (!manager) {
            boot.zones = [];
          }
          return sendJson(res, 200, boot);
        }

        if (subPath === 'delivery-quote' && method === 'POST') {
          if (!enforceRate(res, cepLimiter, `cep:${ip}`)) return;
          const body = await readBody(req);
          const address =
            body.address !== undefined
              ? assertBoundedString(body.address, 'endereço', { min: 0, max: 220 })
              : '';
          const cep =
            body.cep !== undefined
              ? assertBoundedString(body.cep, 'cep', { min: 0, max: 15 })
              : '';
          const cepDigits = normalizeBrCep(cep);
          if (address.length < 3 && cepDigits.length !== 8) {
            return sendJson(res, 200, { deliveryZone: null });
          }
          const zones = await repo.listStoreZones(store.id);
          const matched = resolveDeliveryZoneForAddress(
            zones,
            { address, cep: cepDigits },
            { allowFallback: cepDigits.length === 8 || address.length >= 5 }
          );
          return sendJson(res, 200, { deliveryZone: toPublicZoneQuote(matched) });
        }

        if (subPath === 'config' && method === 'PUT') {
          const actor = await requireStoreManager(req, res, store);
          if (!actor) return;
          const body = await readBody(req);
          return sendJson(res, 200, await repo.updateStoreConfig(store.id, body, actor));
        }

        if (subPath === 'uploads' && method === 'POST') {
          const actor = await requireStoreManager(req, res, store);
          if (!actor) return;
          const body = await readBody(req, MAX_UPLOAD_JSON_BYTES);
          return sendJson(res, 201, await saveValidatedUpload(uploadsDir, body.dataUrl, storageMode));
        }

        if (subPath === 'photos' && method === 'POST') {
          const actor = await requireStoreManager(req, res, store);
          if (!actor) return;
          const body = await readBody(req, MAX_UPLOAD_JSON_BYTES);
          let photoUrl = body.url || '';
          if (body.dataUrl) {
            photoUrl = (await saveValidatedUpload(uploadsDir, body.dataUrl, storageMode)).url;
          }
          return sendJson(res, 201, await repo.addStorePhoto(store.id, { url: photoUrl, caption: body.caption }, actor));
        }

        const photoMatch = /^photos\/([^/]+)$/.exec(subPath);
        if (photoMatch && method === 'DELETE') {
          const actor = await requireStoreManager(req, res, store);
          if (!actor) return;
          const photoId = assertSafePathParam(decodeURIComponent(photoMatch[1]), 'foto');
          return sendJson(res, 200, await repo.deleteStorePhoto(store.id, photoId, actor));
        }

        if (subPath === 'categories' && method === 'POST') {
          const actor = await requireStoreManager(req, res, store);
          if (!actor) return;
          return sendJson(res, 201, await repo.createCategory(store.id, await readBody(req), actor));
        }
        const catMatch = /^categories\/([^/]+)$/.exec(subPath);
        if (catMatch) {
          const actor = await requireStoreManager(req, res, store);
          if (!actor) return;
          const catId = assertSafePathParam(decodeURIComponent(catMatch[1]), 'categoria');
          if (method === 'PUT' || method === 'PATCH') {
            return sendJson(res, 200, await repo.updateCategory(store.id, catId, await readBody(req), actor));
          }
          if (method === 'DELETE') {
            return sendJson(res, 200, await repo.deleteCategory(store.id, catId, actor));
          }
        }

        if (subPath === 'products' && method === 'POST') {
          const actor = await requireStoreManager(req, res, store);
          if (!actor) return;
          return sendJson(res, 201, await repo.createProduct(store.id, await readBody(req), actor));
        }
        const prodMatch = /^products\/([^/]+)$/.exec(subPath);
        if (prodMatch) {
          const actor = await requireStoreManager(req, res, store);
          if (!actor) return;
          const prodId = assertSafePathParam(decodeURIComponent(prodMatch[1]), 'produto');
          if (method === 'PUT' || method === 'PATCH') {
            return sendJson(res, 200, await repo.updateProduct(store.id, prodId, await readBody(req), actor));
          }
          if (method === 'DELETE') {
            return sendJson(res, 200, await repo.deleteProduct(store.id, prodId, actor));
          }
        }

        if (subPath === 'addons' && method === 'POST') {
          const actor = await requireStoreManager(req, res, store);
          if (!actor) return;
          return sendJson(res, 201, await repo.createAddon(store.id, await readBody(req), actor));
        }
        const addonMatch = /^addons\/([^/]+)$/.exec(subPath);
        if (addonMatch) {
          const actor = await requireStoreManager(req, res, store);
          if (!actor) return;
          const addonId = assertSafePathParam(decodeURIComponent(addonMatch[1]), 'adicional');
          if (method === 'PUT' || method === 'PATCH') {
            return sendJson(res, 200, await repo.updateAddon(store.id, addonId, await readBody(req), actor));
          }
          if (method === 'DELETE') {
            return sendJson(res, 200, await repo.deleteAddon(store.id, addonId, actor));
          }
        }

        if (subPath === 'zones' && method === 'POST') {
          const actor = await requireStoreManager(req, res, store);
          if (!actor) return;
          return sendJson(res, 201, await repo.createZone(store.id, await readBody(req), actor));
        }
        const zoneMatch = /^zones\/([^/]+)$/.exec(subPath);
        if (zoneMatch) {
          const actor = await requireStoreManager(req, res, store);
          if (!actor) return;
          const zoneId = assertSafePathParam(decodeURIComponent(zoneMatch[1]), 'região');
          if (method === 'PUT' || method === 'PATCH') {
            return sendJson(res, 200, await repo.updateZone(store.id, zoneId, await readBody(req), actor));
          }
          if (method === 'DELETE') {
            return sendJson(res, 200, await repo.deleteZone(store.id, zoneId, actor));
          }
        }

        if (subPath === 'customers' && method === 'GET') {
          const actor = await requireStoreManager(req, res, store);
          if (!actor) return;
          const q = urlObj.searchParams.get('q') || '';
          if (q) assertBoundedString(q, 'busca', { min: 0, max: 80 });
          return sendJson(res, 200, await repo.listStoreCustomers(store.id, q));
        }

        if (subPath === 'analytics' && method === 'GET') {
          const actor = await requireStoreManager(req, res, store);
          if (!actor) return;
          const from = urlObj.searchParams.get('from') || undefined;
          const to = urlObj.searchParams.get('to') || undefined;
          return sendJson(res, 200, await repo.getStoreAnalytics(store.id, { from, to }));
        }

        if (subPath === 'orders' && method === 'GET') {
          const user = await requireAuth(req, res);
          if (!user) return;
          const status = urlObj.searchParams.get('status') || undefined;
          if (isStoreManager(user, store)) {
            const phone = urlObj.searchParams.get('phone') || undefined;
            const from = urlObj.searchParams.get('from') || undefined;
            const to = urlObj.searchParams.get('to') || undefined;
            return sendJson(res, 200, await repo.listOrders(store.id, { phone, status, from, to }));
          }
          if (user.role === 'customer') {
            return sendJson(res, 200, await repo.listOrders(store.id, { phone: user.phone, status }));
          }
          return sendJson(res, 403, { error: 'Acesso negado.' });
        }

        if (subPath === 'orders' && method === 'POST') {
          const ctx = await getAuthContext(req);
          if (ctx.user && !isCsrfSafe(req, ctx.viaCookie, allowedOrigins)) {
            return sendJson(res, 403, { error: 'Requisição bloqueada por proteção CSRF.' });
          }
          const body = await readBody(req);
          try {
            return sendJson(res, 201, await repo.createOrder(store.id, body, ctx.user));
          } catch (err) {
            return mapStoreError(res, err);
          }
        }

        const ordMatch = /^orders\/([^/]+)$/.exec(subPath);
        if (ordMatch) {
          const user = await requireAuth(req, res);
          if (!user) return;
          const orderId = assertSafePathParam(decodeURIComponent(ordMatch[1]), 'pedido');
          const order = await repo.getOrderById(store.id, orderId);
          if (!order) return sendJson(res, 404, { error: 'Pedido não encontrado.' });

          const manager = isStoreManager(user, store);
          const ownerCustomer =
            user.role === 'customer' &&
            normalizeBrPhone(user.phone) &&
            normalizeBrPhone(user.phone) === normalizeBrPhone(order.customer?.phone);

          if (!manager && !ownerCustomer) {
            return sendJson(res, 403, { error: 'Você não tem permissão para acessar este pedido.' });
          }

          if (method === 'GET') return sendJson(res, 200, order);
          if (method === 'PUT') return sendJson(res, 200, await repo.editOrder(store.id, orderId, await readBody(req), user));
          if (method === 'PATCH') return sendJson(res, 200, await repo.updateOrderStatus(store.id, orderId, await readBody(req), user));
          if (method === 'DELETE') {
            if (!manager) return sendJson(res, 403, { error: 'Somente a loja pode excluir pedidos.' });
            return sendJson(res, 200, await repo.deleteOrder(store.id, orderId, user));
          }
        }

        if (subPath === 'messages' && method === 'GET') {
          const user = await requireAuth(req, res);
          if (!user) return;
          const reqPhone = urlObj.searchParams.get('phone');
          if (isStoreManager(user, store)) {
            if (reqPhone) {
              return sendJson(res, 200, { messages: await repo.listMessages(store.id, reqPhone) });
            }
            return sendJson(res, 200, {
              threads: await repo.listMessageThreads(store.id),
              unreadCount: await repo.getUnreadCountForStore(store.id),
            });
          }
          if (user.role === 'customer') {
            if (reqPhone && normalizeBrPhone(reqPhone) !== normalizeBrPhone(user.phone)) {
              return sendJson(res, 403, { error: 'Acesso negado à conversa de outro cliente.' });
            }
            return sendJson(res, 200, {
              messages: await repo.listMessages(store.id, user.phone),
              unreadCount: await repo.getUnreadCountForCustomer(store.id, user.phone),
            });
          }
          return sendJson(res, 403, { error: 'Acesso negado.' });
        }

        if (subPath === 'messages' && method === 'POST') {
          const user = await requireAuth(req, res);
          if (!user) return;
          const body = await readBody(req);
          const cleanBody = assertBoundedString(body.body, 'mensagem', { min: 1, max: 600 });
          const manager = isStoreManager(user, store);
          if (manager) {
            return sendJson(
              res,
              201,
              await repo.sendMessage(store.id, {
                customerPhone: normalizeBrPhone(body.customerPhone),
                customerName: body.customerName || 'Cliente',
                orderId: body.orderId || null,
                senderRole: user.role,
                senderName: user.name || store.name,
                body: cleanBody,
              })
            );
          }
          if (user.role === 'customer') {
            if (body.customerPhone && normalizeBrPhone(body.customerPhone) !== normalizeBrPhone(user.phone)) {
              return sendJson(res, 403, { error: 'Você só pode enviar mensagens com sua própria conta.' });
            }
            return sendJson(
              res,
              201,
              await repo.sendMessage(store.id, {
                customerPhone: user.phone,
                customerName: user.name || 'Cliente',
                orderId: body.orderId || null,
                senderRole: 'customer',
                senderName: user.name || 'Cliente',
                body: cleanBody,
              })
            );
          }
          return sendJson(res, 403, { error: 'Acesso negado.' });
        }

        if (subPath === 'messages/read' && method === 'POST') {
          const user = await requireAuth(req, res);
          if (!user) return;
          const body = await readBody(req);
          if (isStoreManager(user, store)) {
            return sendJson(res, 200, await repo.markMessagesRead(store.id, body.customerPhone, user.role));
          }
          if (user.role === 'customer') {
            if (body.customerPhone && normalizeBrPhone(body.customerPhone) !== normalizeBrPhone(user.phone)) {
              return sendJson(res, 403, { error: 'Acesso negado.' });
            }
            return sendJson(res, 200, await repo.markMessagesRead(store.id, user.phone, 'customer'));
          }
          return sendJson(res, 403, { error: 'Acesso negado.' });
        }

        return sendJson(res, 404, { error: 'Rota do estabelecimento não encontrada.' });
      }

      if (pathname.startsWith('/api/')) {
        return sendJson(res, 404, { error: 'Rota da API não encontrada.' });
      }

      if (method === 'GET' || method === 'HEAD') {
        return await serveStatic(req, res, pathname);
      }

      return sendJson(res, 405, { error: 'Método não permitido.' });
    } catch (err) {
      const status = err && err.status ? err.status : 500;
      if (status === 500) {
        console.error('[server error]', sanitizeForLog(err));
      }
      return sendJson(res, status, {
        error: status === 500 ? 'Erro interno no servidor.' : err.message,
      });
    }
  };

  return { handler, repo, uploadsDir };
}

function createServerFromRepo(repo, options = {}) {
  const { handler, uploadsDir } = createRequestHandler(repo, options);
  const server = http.createServer(handler);
  return { server, handler, repo, uploadsDir };
}

function createApp(options = {}) {
  const dbPath = options.dbPath || DEFAULT_DB_PATH;
  const legacyOrdersPath =
    options.legacyOrdersPath !== undefined ? options.legacyOrdersPath : DEFAULT_LEGACY_ORDERS;
  const createDatabase = loadSqliteCreateDatabase();
  const repo = createDatabase({
    dbPath,
    legacyOrdersPath,
    sessionSecret: options.sessionSecret,
  });
  return createServerFromRepo(repo, options);
}

async function startServer() {
  const enginePref = String(process.env.DB_ENGINE || 'auto').toLowerCase();
  const useSupabase =
    enginePref === 'supabase' || (enginePref === 'auto' && (await probeSupabaseReady()));
  let repo;
  if (useSupabase) {
    repo = await createSupabaseDatabase({ sessionSecret: process.env.SESSION_SECRET });
  } else {
    const createDatabase = loadSqliteCreateDatabase();
    repo = createDatabase({
      dbPath: DEFAULT_DB_PATH,
      legacyOrdersPath: DEFAULT_LEGACY_ORDERS,
      sessionSecret: process.env.SESSION_SECRET,
    });
  }
  const { server } = createServerFromRepo(repo, {
    uploadsDir: DEFAULT_UPLOADS_DIR,
    storageMode: useSupabase ? 'supabase' : 'local',
  });
  server.listen(PORT, HOST, () => {
    console.log(`Lu Burguers servidor ativo em http://${HOST}:${PORT}`);
  });

  const shutdown = () => {
    server.close(() => {
      if (repo && typeof repo.close === 'function') repo.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('[startup error]', sanitizeForLog(err));
    process.exit(1);
  });
}

module.exports = { createApp, createServerFromRepo, createRequestHandler, startServer };
