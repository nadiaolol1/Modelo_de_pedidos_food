const http = require('http');
const fs = require('fs');
const path = require('path');
const {
  DEFAULT_STORE_CONFIG,
  ORDER_STATUSES,
  digitsOnly,
  sanitizeText,
  decorateOrder,
  buildOrderRecord,
} = require('./menu-data.js');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const IMG_DIR = path.join(ROOT, 'img');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 8080;
const MAX_BODY_BYTES = 64 * 1024;

const ALLOWED_STATIC = new Map([
  ['/', path.join(ROOT, 'index.html')],
  ['/index.html', path.join(ROOT, 'index.html')],
  ['/styles.css', path.join(ROOT, 'styles.css')],
  ['/app.js', path.join(ROOT, 'app.js')],
  ['/menu-data.js', path.join(ROOT, 'menu-data.js')],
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
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const VALID_STATUSES = Object.keys(ORDER_STATUSES);

function ensureDataFiles() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(ORDERS_FILE)) {
    fs.writeFileSync(ORDERS_FILE, '[]\n', 'utf8');
  }
  if (!fs.existsSync(CONFIG_FILE)) {
    fs.writeFileSync(
      CONFIG_FILE,
      JSON.stringify(DEFAULT_STORE_CONFIG, null, 2) + '\n',
      'utf8'
    );
  }
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  const tmp = filePath + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, filePath);
}

function getConfig() {
  const saved = readJson(CONFIG_FILE, {});
  const units =
    Array.isArray(saved.units) && saved.units.length > 0
      ? saved.units
      : DEFAULT_STORE_CONFIG.units;
  const activeUnitId = units.some((u) => u.id === saved.activeUnitId)
    ? saved.activeUnitId
    : units[0].id;
  return {
    ...DEFAULT_STORE_CONFIG,
    ...saved,
    units,
    activeUnitId,
    hours:
      Array.isArray(saved.hours) && saved.hours.length === 7
        ? saved.hours
        : DEFAULT_STORE_CONFIG.hours,
  };
}

function getOrders() {
  const list = readJson(ORDERS_FILE, []);
  return Array.isArray(list) ? list : [];
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  if (ALLOWED_STATIC.has(pathname)) {
    return streamFile(res, ALLOWED_STATIC.get(pathname));
  }
  if (pathname.startsWith('/img/')) {
    let decoded;
    try {
      decoded = decodeURIComponent(pathname.slice('/img/'.length));
    } catch {
      return sendJson(res, 400, { error: 'Caminho inválido.' });
    }
    const candidate = path.resolve(IMG_DIR, decoded);
    if (!candidate.startsWith(IMG_DIR + path.sep)) {
      return sendJson(res, 403, { error: 'Acesso negado.' });
    }
    return streamFile(res, candidate);
  }
  return sendJson(res, 404, { error: 'Não encontrado.' });
}

function streamFile(res, filePath) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      return sendJson(res, 404, { error: 'Arquivo não encontrado.' });
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

function handleUpdateConfig(body, res) {
  const current = getConfig();
  const next = { ...current };

  if (body.name !== undefined) {
    const name = sanitizeText(body.name, 60);
    if (name) next.name = name;
  }
  if (body.subtitle !== undefined) {
    next.subtitle = sanitizeText(body.subtitle, 100);
  }
  if (body.whatsapp !== undefined) {
    const d = digitsOnly(body.whatsapp);
    if (d && d.length < 10) {
      return sendJson(res, 400, {
        error: 'Informe um WhatsApp válido com DDD (10 ou 11 dígitos).',
      });
    }
    next.whatsapp = d.slice(0, 13);
  }
  if (body.instagram !== undefined) {
    next.instagram = sanitizeText(body.instagram, 60);
  }
  if (body.deliveryFee !== undefined) {
    const fee = Number(body.deliveryFee);
    if (!Number.isFinite(fee) || fee < 0 || fee > 200) {
      return sendJson(res, 400, { error: 'Taxa de entrega inválida.' });
    }
    next.deliveryFee = Math.round(fee * 100) / 100;
  }
  if (body.deliveryTime !== undefined) {
    next.deliveryTime = sanitizeText(body.deliveryTime, 40);
  }
  if (body.pickupTime !== undefined) {
    next.pickupTime = sanitizeText(body.pickupTime, 40);
  }
  if (body.promoText !== undefined) {
    next.promoText = sanitizeText(body.promoText, 120);
  }
  if (
    body.statusMode !== undefined &&
    ['auto', 'open', 'closed'].includes(body.statusMode)
  ) {
    next.statusMode = body.statusMode;
  }
  if (body.unit && typeof body.unit === 'object') {
    next.units = next.units.map((u) => {
      if (u.id !== next.activeUnitId) return u;
      return {
        ...u,
        name: sanitizeText(body.unit.name, 60) || u.name,
        city: sanitizeText(body.unit.city, 60) || u.city,
        address: sanitizeText(body.unit.address, 140) || u.address,
      };
    });
  }
  if (
    body.activeUnitId !== undefined &&
    next.units.some((u) => u.id === body.activeUnitId)
  ) {
    next.activeUnitId = body.activeUnitId;
  }

  writeJson(CONFIG_FILE, next);
  return sendJson(res, 200, next);
}

function handleCreateOrder(body, res) {
  const config = getConfig();
  const orders = getOrders();
  let order;
  try {
    order = buildOrderRecord(body, config, orders);
  } catch (err) {
    return sendJson(res, 400, { error: err.message || 'Pedido inválido.' });
  }
  orders.unshift(order);
  writeJson(ORDERS_FILE, orders);
  return sendJson(res, 201, decorateOrder(order, config));
}

function handleUpdateOrder(orderId, body, res) {
  const orders = getOrders();
  const idx = orders.findIndex((o) => o.id === orderId);
  if (idx === -1) {
    return sendJson(res, 404, { error: 'Pedido não encontrado.' });
  }

  const order = orders[idx];
  if (body.status !== undefined) {
    if (!VALID_STATUSES.includes(body.status)) {
      return sendJson(res, 400, { error: 'Status inválido.' });
    }
    order.status = body.status;
  }
  if (body.etaMinutes !== undefined) {
    order.etaMinutes = sanitizeText(body.etaMinutes, 20);
  }
  if (body.storeNote !== undefined) {
    order.storeNote = sanitizeText(body.storeNote, 180);
  }
  order.updatedAt = new Date().toISOString();

  orders[idx] = order;
  writeJson(ORDERS_FILE, orders);
  return sendJson(res, 200, decorateOrder(order, getConfig()));
}

function handleDeleteOrder(orderId, res) {
  const orders = getOrders();
  const next = orders.filter((o) => o.id !== orderId);
  if (next.length === orders.length) {
    return sendJson(res, 404, { error: 'Pedido não encontrado.' });
  }
  writeJson(ORDERS_FILE, next);
  return sendJson(res, 200, { ok: true });
}

ensureDataFiles();

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;
  const method = req.method || 'GET';

  try {
    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === '/api/config' && method === 'GET') {
      return sendJson(res, 200, getConfig());
    }
    if (pathname === '/api/config' && method === 'PUT') {
      return handleUpdateConfig(await readBody(req), res);
    }
    if (pathname === '/api/orders' && method === 'GET') {
      const config = getConfig();
      const phoneFilter = digitsOnly(urlObj.searchParams.get('phone'));
      let list = getOrders();
      if (phoneFilter) {
        const norm =
          phoneFilter.startsWith('55') && phoneFilter.length >= 12
            ? phoneFilter.slice(2)
            : phoneFilter;
        list = list.filter((o) => digitsOnly(o.customer?.phone) === norm);
      }
      return sendJson(res, 200, list.map((o) => decorateOrder(o, config)));
    }
    if (pathname === '/api/orders' && method === 'POST') {
      return handleCreateOrder(await readBody(req), res);
    }
    if (pathname.startsWith('/api/orders/')) {
      const orderId = decodeURIComponent(pathname.slice('/api/orders/'.length));
      if (method === 'PATCH') {
        return handleUpdateOrder(orderId, await readBody(req), res);
      }
      if (method === 'DELETE') {
        return handleDeleteOrder(orderId, res);
      }
    }
    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'Rota da API não encontrada.' });
    }
    if (method === 'GET' || method === 'HEAD') {
      return serveStatic(req, res, pathname);
    }
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    const status = err && err.status ? err.status : 500;
    return sendJson(res, status, {
      error: status === 500 ? 'Erro interno no servidor.' : err.message,
    });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Lu Burguers servidor rodando em http://${HOST}:${PORT}`);
});
