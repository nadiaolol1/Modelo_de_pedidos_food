const { PassThrough } = require('stream');
const { createRequestHandler } = require('../../app-handler.js');
const { createSupabaseDatabase } = require('../../supabase-db.js');
const { getSupabaseConfig } = require('../../supabase-client.js');
const { getSecurityHeaders, sanitizeForLog } = require('../../security.js');

const BINARY_CONTENT_TYPES = /^(image\/|application\/octet-stream)/i;

function normalizeHeaders(rawHeaders) {
  const out = {};
  if (!rawHeaders || typeof rawHeaders !== 'object') return out;
  for (const [k, v] of Object.entries(rawHeaders)) {
    if (v === undefined || v === null) continue;
    out[String(k).toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v);
  }
  return out;
}

function buildRequestUrl(event) {
  let reqPath = String(event?.path || '/');
  reqPath = reqPath.replace(/^\/\.netlify\/functions\/api(?=\/|$)/, '');
  if (!reqPath) reqPath = '/';
  if (!reqPath.startsWith('/')) reqPath = `/${reqPath}`;

  if (event?.rawQuery) {
    return `${reqPath}?${String(event.rawQuery).replace(/^\?/, '')}`;
  }
  if (event?.queryStringParameters && typeof event.queryStringParameters === 'object') {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(event.queryStringParameters)) {
      if (v !== undefined && v !== null) qs.set(k, String(v));
    }
    const encoded = qs.toString();
    if (encoded) return `${reqPath}?${encoded}`;
  }
  return reqPath;
}

function invokeNodeHandler(handler, event) {
  return new Promise((resolve) => {
    const headers = normalizeHeaders(event?.headers);
    const method = String(event?.httpMethod || 'GET').toUpperCase();
    const url = buildRequestUrl(event);
    const nfIp = headers['x-nf-client-connection-ip'];
    const fwdIp = String(headers['x-forwarded-for'] || '').split(',')[0].trim();
    const remoteAddress = nfIp || fwdIp || 'netlify';

    const nodeReq = new PassThrough();
    nodeReq.method = method;
    nodeReq.url = url;
    nodeReq.headers = headers;
    nodeReq.socket = { remoteAddress, encrypted: true };

    const bodyBuffer = event?.body
      ? Buffer.from(event.body, event.isBase64Encoded ? 'base64' : 'utf8')
      : Buffer.alloc(0);

    let statusCode = 200;
    const headerStore = new Map();
    const chunks = [];
    let finished = false;

    const setSingleOrMultiHeader = (name, value) => {
      const lower = String(name).toLowerCase();
      headerStore.set(lower, { name: String(name), value });
    };

    const finalize = () => {
      if (finished) return;
      finished = true;
      const singleHeaders = {};
      const multiValueHeaders = {};
      for (const { name, value } of headerStore.values()) {
        if (Array.isArray(value)) {
          multiValueHeaders[name] = value.map(String);
        } else {
          singleHeaders[name] = String(value);
        }
      }
      const rawContentType = String(headerStore.get('content-type')?.value || '');
      const isBinary = BINARY_CONTENT_TYPES.test(rawContentType);
      const buf = Buffer.concat(chunks);
      const response = {
        statusCode,
        headers: singleHeaders,
        isBase64Encoded: isBinary,
        body: isBinary ? buf.toString('base64') : buf.toString('utf8'),
      };
      if (Object.keys(multiValueHeaders).length > 0) {
        response.multiValueHeaders = multiValueHeaders;
      }
      resolve(response);
    };

    const nodeRes = {
      statusCode: 200,
      setHeader(name, value) {
        setSingleOrMultiHeader(name, value);
      },
      getHeader(name) {
        return headerStore.get(String(name).toLowerCase())?.value;
      },
      writeHead(code, hdrs) {
        statusCode = code;
        nodeRes.statusCode = code;
        if (hdrs && typeof hdrs === 'object') {
          for (const [k, v] of Object.entries(hdrs)) {
            if (v !== undefined) setSingleOrMultiHeader(k, v);
          }
        }
        return nodeRes;
      },
      write(chunk) {
        if (chunk !== undefined && chunk !== null) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        return true;
      },
      end(chunk) {
        if (chunk !== undefined && chunk !== null) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        finalize();
      },
      once() {
        return nodeRes;
      },
      on() {
        return nodeRes;
      },
      emit() {
        return false;
      },
      removeListener() {
        return nodeRes;
      },
    };

    nodeReq.end(bodyBuffer);

    Promise.resolve()
      .then(() => handler(nodeReq, nodeRes))
      .then(() => {
        if (!finished) finalize();
      })
      .catch((err) => {
        console.error('[netlify api error]', sanitizeForLog(err));
        statusCode = 500;
        setSingleOrMultiHeader('Content-Type', 'application/json; charset=utf-8');
        setSingleOrMultiHeader('Cache-Control', 'no-store');
        for (const [k, v] of Object.entries(getSecurityHeaders())) {
          setSingleOrMultiHeader(k, v);
        }
        chunks.length = 0;
        chunks.push(Buffer.from(JSON.stringify({ error: 'Erro interno no servidor.' }), 'utf8'));
        finalize();
      });
  });
}

function unconfiguredResponse(event) {
  const reqUrl = buildRequestUrl(event);
  const reqPath = reqUrl.split('?')[0];
  const headers = {
    ...getSecurityHeaders(),
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  const body =
    reqPath === '/api/health'
      ? JSON.stringify({ ok: false })
      : JSON.stringify({ error: 'Serviço de banco de dados ainda não configurado.' });
  return {
    statusCode: 503,
    headers,
    isBase64Encoded: false,
    body,
  };
}

function createNetlifyHandler(options = {}) {
  let cachedPromise = null;

  async function resolveHandler() {
    if (typeof options.handler === 'function') return options.handler;
    if (options.repo) {
      return createRequestHandler(options.repo, {
        storageMode: options.storageMode || 'local',
        uploadsDir: options.uploadsDir,
        rateLimitDisabled: Boolean(options.rateLimitDisabled),
        demoEnabled: options.demoEnabled,
        allowedOrigins: options.allowedOrigins,
        cepLookup: options.cepLookup,
      }).handler;
    }
    const configured =
      options.supabaseConfigured !== undefined
        ? Boolean(options.supabaseConfigured)
        : getSupabaseConfig().hasServerSecret;
    if (!configured) return null;

    if (!cachedPromise) {
      cachedPromise = (async () => {
        const repo = await createSupabaseDatabase({
          sessionSecret: process.env.SESSION_SECRET,
        });
        return createRequestHandler(repo, {
          storageMode: 'supabase',
          demoEnabled: process.env.ALLOW_DEMO_MODE === 'true',
        }).handler;
      })().catch((err) => {
        cachedPromise = null;
        throw err;
      });
    }
    return cachedPromise;
  }

  return async function netlifyHandler(event) {
    try {
      const reqMethod = String(event?.httpMethod || 'GET').toUpperCase();
      const reqPath = buildRequestUrl(event).split('?')[0];
      if (
        reqMethod === 'GET' &&
        reqPath === '/api/health' &&
        typeof options.handler !== 'function' &&
        !options.repo &&
        options.supabaseConfigured === undefined &&
        getSupabaseConfig().hasServerSecret
      ) {
        return {
          statusCode: 200,
          headers: {
            ...getSecurityHeaders(),
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          },
          isBase64Encoded: false,
          body: JSON.stringify({ ok: true }),
        };
      }
      const handler = await resolveHandler();
      if (!handler) return unconfiguredResponse(event);
      return await invokeNodeHandler(handler, event);
    } catch (err) {
      console.error('[netlify bootstrap error]', sanitizeForLog(err));
      return {
        statusCode: 503,
        headers: {
          ...getSecurityHeaders(),
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
        isBase64Encoded: false,
        body: JSON.stringify({ error: 'Serviço temporariamente indisponível.' }),
      };
    }
  };
}

exports.createNetlifyHandler = createNetlifyHandler;
exports.invokeNodeHandler = invokeNodeHandler;
exports.handler = createNetlifyHandler();
