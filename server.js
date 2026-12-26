const http = require('http');
const fs = require('fs');
const path = require('path');
const {
  DEFAULT_STORE_CONFIG,
  MENU_ITEMS,
  ADDONS,
  ORDER_STATUSES,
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

const MENU_MAP = new Map(MENU_ITEMS.map((item) => [item.id, item]));
const ADDON_MAP = new Map(ADDONS.map((addon) => [addon.id, addon]));
const VALID_STATUSES = Object.keys(ORDER_STATUSES);

const PAYMENT_LABELS = {
  pix: 'Pix',
  cartao: 'Cartão',
  dinheiro: 'Dinheiro',
};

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
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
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

function digitsOnly(str) {
  return String(str || '').replace(/\D/g, '');
}

function toBrPhoneIntl(raw) {
  const d = digitsOnly(raw);
  if (!d) return '';
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return d;
  if (d.length === 10 || d.length === 11) return '55' + d;
  return '';
}

function formatBRL(value) {
  const num = Number(value) || 0;
  return 'R$ ' + num.toFixed(2).replace('.', ',');
}

function formatOrderItemsText(order) {
  return order.items
    .map((item) => {
      const unitKnown = item.unitPrice !== null && item.unitPrice !== undefined;
      const linePrice = unitKnown
        ? formatBRL(item.lineTotal)
        : 'Sob consulta';
      let line = `• ${item.qty}x ${item.name} (${linePrice})`;
      if (Array.isArray(item.extras) && item.extras.length > 0) {
        const extraNames = item.extras.map((e) => e.name).join(', ');
        line += `\n  ➕ ${extraNames}`;
      }
      if (item.notes) {
        line += `\n  📝 ${item.notes}`;
      }
      return line;
    })
    .join('\n');
}

function buildConfirmationText(order, config, audience) {
  const items = formatOrderItemsText(order);
  const consultSuffix = order.hasConsultItems ? ' (+ sob consulta)' : '';
  const totalLine =
    order.deliveryMode === 'entrega' && order.deliveryFee > 0
      ? `${formatBRL(order.total)}${consultSuffix} _(com entrega de ${formatBRL(order.deliveryFee)})_`
      : order.deliveryMode === 'retirada'
        ? `${formatBRL(order.total)}${consultSuffix} _(retirada grátis)_`
        : `${formatBRL(order.total)}${consultSuffix}`;

  const whereLine =
    order.deliveryMode === 'entrega'
      ? `📍 *Entrega:* ${order.address}`
      : '🏪 *Retirada na loja* (grátis)';

  let payLine = PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod;
  if (order.paymentMethod === 'dinheiro' && order.changeFor) {
    payLine += ` (troco para ${order.changeFor})`;
  }

  const eta = order.etaMinutes
    ? `${order.etaMinutes} min`
    : order.deliveryMode === 'retirada'
      ? config.pickupTime
      : config.deliveryTime;

  const storeNoteLine = order.storeNote
    ? `\n💬 *Recado da loja:* ${order.storeNote}`
    : '';

  if (audience === 'store') {
    return [
      `🍔 *Oi, ${config.name}!* Acabei de fazer um pedido (${order.code}) 😋`,
      '',
      `👤 *Nome:* ${order.customer.name}`,
      '',
      '🛍️ *Meu pedido:*',
      items,
      '',
      `💰 *Total:* ${totalLine}`,
      whereLine,
      `💳 *Pagamento:* ${payLine}${storeNoteLine}`,
      '',
      'Pode confirmar pra mim? 😊',
    ].join('\n');
  }

  const name = order.customer.name;
  switch (order.status) {
    case 'confirmado':
      return [
        `✅ *Oi, ${name}! Pedido ${order.code} confirmado!* 🍔`,
        '',
        '🛍️ *Seu pedido:*',
        items,
        '',
        `💰 *Total:* ${totalLine}`,
        whereLine,
        `💳 *Pagamento:* ${payLine}`,
        `⏱️ *Previsão:* ${eta}${storeNoteLine}`,
        '',
        'Já estamos preparando tudo fresquinho pra você! Qualquer coisa é só chamar aqui 😊',
      ].join('\n');

    case 'preparando':
      return [
        `🔥 *Oi, ${name}!* Seu pedido *${order.code}* já foi pra chapa aqui na *${config.name}*! 🍔`,
        '',
        '🛍️ *Seu pedido:*',
        items,
        '',
        `💰 *Total:* ${totalLine}`,
        `⏱️ *Previsão:* ${eta}${storeNoteLine}`,
        '',
        'Logo mais fica prontinho! 😋',
      ].join('\n');

    case 'saiu':
      if (order.deliveryMode === 'retirada') {
        return [
          `🛍️ *Oi, ${name}!* Seu pedido *${order.code}* já está prontinho pra retirada aqui na *${config.name}*! 🍔`,
          '',
          `💰 *Total:* ${formatBRL(order.total)}${consultSuffix} · 💳 ${payLine}${storeNoteLine}`,
          '',
          'Pode vir buscar quentinho! 😋',
        ].join('\n');
      }
      return [
        `🛵 *Oi, ${name}!* Seu pedido *${order.code}* acabou de sair para entrega! 🍔`,
        '',
        `📍 *Endereço:* ${order.address}`,
        `💰 *Total:* ${formatBRL(order.total)}${consultSuffix} · 💳 ${payLine}${storeNoteLine}`,
        '',
        'Já já chega quentinho aí! 🙌',
      ].join('\n');

    case 'concluido':
      return [
        `🍔 *Oi, ${name}!* Seu pedido *${order.code}* foi entregue.`,
        `Muito obrigado por pedir na *${config.name}*! Bom apetite e até a próxima! 🧡`,
      ].join('\n');

    case 'cancelado':
      return [
        `Oi, *${name}* 😔 Infelizmente precisamos cancelar o pedido *${order.code}*.`,
        'Se quiser refazer ou tirar alguma dúvida, é só chamar a gente por aqui! 🍔',
      ].join('\n');

    case 'novo':
    default:
      return [
        `🍔 *Oi, ${name}!* Tudo bem?`,
        `Recebemos seu pedido *${order.code}* aqui na *${config.name}*! 🙌`,
        '',
        '🛍️ *Seu pedido:*',
        items,
        '',
        `💰 *Total:* ${totalLine}`,
        whereLine,
        `💳 *Pagamento:* ${payLine}`,
        `⏱️ *Previsão:* ${eta}${storeNoteLine}`,
        '',
        'Tá tudo certinho? É só confirmar aqui pra gente já mandar pra chapa! 🔥',
      ].join('\n');
  }
}

function buildWhatsAppData(order, config) {
  const confirmationText = buildConfirmationText(order, config, 'customer');
  const storeText = buildConfirmationText(order, config, 'store');
  const customerPhone = toBrPhoneIntl(order.customer.phone);
  const storePhone = toBrPhoneIntl(config.whatsapp);

  return {
    confirmationText,
    storeText,
    storeToCustomerUrl: customerPhone
      ? `https://wa.me/${customerPhone}?text=${encodeURIComponent(confirmationText)}`
      : '',
    customerToStoreUrl: storePhone
      ? `https://wa.me/${storePhone}?text=${encodeURIComponent(storeText)}`
      : '',
    hasStoreWhatsapp: Boolean(storePhone),
  };
}

function decorateOrder(order, config) {
  return {
    ...order,
    whatsapp: buildWhatsAppData(order, config),
  };
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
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

function sanitizeText(val, maxLen) {
  return String(val || '')
    .trim()
    .slice(0, maxLen);
}

function serveStatic(req, res, pathname) {
  if (ALLOWED_STATIC.has(pathname)) {
    const filePath = ALLOWED_STATIC.get(pathname);
    return streamFile(res, filePath);
  }
  if (pathname.startsWith('/img/')) {
    const rel = pathname.slice('/img/'.length);
    let decoded;
    try {
      decoded = decodeURIComponent(rel);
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
    const units = next.units.map((u) => {
      if (u.id !== next.activeUnitId) return u;
      return {
        ...u,
        name: sanitizeText(body.unit.name, 60) || u.name,
        city: sanitizeText(body.unit.city, 60) || u.city,
        address: sanitizeText(body.unit.address, 140) || u.address,
      };
    });
    next.units = units;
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
  const customerName = sanitizeText(body.customer?.name, 80);
  const customerPhone = digitsOnly(body.customer?.phone);

  if (customerName.length < 2) {
    return sendJson(res, 400, { error: 'Informe seu nome.' });
  }
  if (customerPhone.length < 10 || customerPhone.length > 13) {
    return sendJson(res, 400, {
      error: 'Informe um número de WhatsApp válido com DDD.',
    });
  }

  const deliveryMode =
    body.deliveryMode === 'retirada' ? 'retirada' : 'entrega';
  const address = sanitizeText(body.address, 220);
  if (deliveryMode === 'entrega' && address.length < 5) {
    return sendJson(res, 400, { error: 'Informe o endereço para entrega.' });
  }

  const paymentMethod = ['pix', 'cartao', 'dinheiro'].includes(
    body.paymentMethod
  )
    ? body.paymentMethod
    : 'pix';
  const changeFor =
    paymentMethod === 'dinheiro' ? sanitizeText(body.changeFor, 30) : '';

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    return sendJson(res, 400, { error: 'Sua sacola está vazia.' });
  }

  const items = [];
  let subtotal = 0;
  let hasConsultItems = false;

  for (const rawItem of rawItems) {
    const product = MENU_MAP.get(rawItem.id);
    if (!product) {
      return sendJson(res, 400, { error: 'Produto inválido no pedido.' });
    }
    const qty = Math.max(1, Math.min(50, Math.floor(Number(rawItem.qty) || 1)));
    const extraIds = Array.isArray(rawItem.extraIds) ? rawItem.extraIds : [];
    const extras = [];
    let extrasSum = 0;

    if (product.allowExtras) {
      const seen = new Set();
      for (const eid of extraIds) {
        if (seen.has(eid)) continue;
        seen.add(eid);
        const addon = ADDON_MAP.get(eid);
        if (addon) {
          extras.push({ id: addon.id, name: addon.name, price: addon.price });
          extrasSum += addon.price;
        }
      }
    }

    const notes = sanitizeText(rawItem.notes, 180);
    let unitPrice = null;
    let lineTotal = 0;
    if (product.price !== null) {
      unitPrice = Math.round((product.price + extrasSum) * 100) / 100;
      lineTotal = Math.round(unitPrice * qty * 100) / 100;
      subtotal += lineTotal;
    } else {
      hasConsultItems = true;
      if (extrasSum > 0) {
        lineTotal = Math.round(extrasSum * qty * 100) / 100;
        subtotal += lineTotal;
      }
    }

    items.push({
      id: product.id,
      name: product.name,
      qty,
      basePrice: product.price,
      unitPrice,
      lineTotal,
      extras,
      notes,
      image: product.image,
    });
  }

  subtotal = Math.round(subtotal * 100) / 100;
  const deliveryFee =
    deliveryMode === 'entrega' ? Number(config.deliveryFee) || 0 : 0;
  const total = Math.round((subtotal + deliveryFee) * 100) / 100;

  const orders = getOrders();
  const maxNum = orders.reduce((acc, o) => {
    const n = Number(String(o.code || '').replace(/\D/g, '')) || 1000;
    return Math.max(acc, n);
  }, 1000);
  const nextNum = maxNum + 1;
  const activeUnit =
    config.units.find((u) => u.id === config.activeUnitId) || config.units[0];

  const order = {
    id: `ord_${Date.now()}_${nextNum}`,
    code: `#LB-${nextNum}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: 'novo',
    customer: {
      name: customerName,
      phone: customerPhone.startsWith('55') && customerPhone.length >= 12
        ? customerPhone.slice(2)
        : customerPhone,
    },
    deliveryMode,
    address,
    unitId: activeUnit ? activeUnit.id : 'principal',
    unitName: activeUnit ? activeUnit.name : config.name,
    paymentMethod,
    changeFor,
    items,
    subtotal,
    deliveryFee,
    total,
    hasConsultItems,
    etaMinutes: '',
    storeNote: '',
  };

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
      const body = await readBody(req);
      return handleUpdateConfig(body, res);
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
      return sendJson(
        res,
        200,
        list.map((o) => decorateOrder(o, config))
      );
    }

    if (pathname === '/api/orders' && method === 'POST') {
      const body = await readBody(req);
      return handleCreateOrder(body, res);
    }

    if (pathname.startsWith('/api/orders/')) {
      const orderId = decodeURIComponent(pathname.slice('/api/orders/'.length));
      if (method === 'PATCH') {
        const body = await readBody(req);
        return handleUpdateOrder(orderId, body, res);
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
