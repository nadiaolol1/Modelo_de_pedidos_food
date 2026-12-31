const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  DEFAULT_STORE_CONFIG,
  DEFAULT_STORE_PHOTOS,
  DEFAULT_DELIVERY_ZONES,
  CATEGORIES,
  ADDONS,
  MENU_ITEMS,
  ORDER_STATUSES,
  normalizeBrPhone,
  sanitizeText,
  slugify,
  isSafeImageUrl,
  computeStorePrepStats,
  decorateOrder,
  buildOrderRecord,
} = require('./menu-data.js');
const { sha256Hex, generateSignedToken, verifySignedToken } = require('./security.js');

const VALID_STATUSES = Object.keys(ORDER_STATUSES);
const VALID_ROLES = ['platform_admin', 'store_owner', 'customer'];
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

function uid(prefix) {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

function nowIso() {
  return new Date().toISOString();
}

function boolInt(v) {
  return v ? 1 : 0;
}

function safeJsonParse(str, fallback) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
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

function storePrefixFromSlug(slug) {
  if (slug === 'lu-burguers') return 'LB';
  const parts = String(slug || 'st')
    .split('-')
    .filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return String(slug || 'ST').replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || 'ST';
}

function createDatabase({ dbPath, legacyOrdersPath, sessionSecret } = {}) {
  const { DatabaseSync } = require('node:sqlite');
  const hmacSecret = sessionSecret || process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
  const resolvedDbPath =
    dbPath || path.join(__dirname, 'data', 'platform.db');
  if (resolvedDbPath !== ':memory:') {
    const dir = path.dirname(resolvedDbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(resolvedDbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  function initSchema() {
    db.exec(`
      CREATE TABLE IF NOT EXISTS stores (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        since TEXT NOT NULL DEFAULT 'Desde 2001',
        subtitle TEXT NOT NULL DEFAULT '',
        whatsapp TEXT NOT NULL DEFAULT '',
        phone_landline TEXT NOT NULL DEFAULT '',
        instagram TEXT NOT NULL DEFAULT '',
        facebook TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        logo_url TEXT NOT NULL DEFAULT 'img/logo_hd.png',
        banner_url TEXT NOT NULL DEFAULT 'img/salao.jpg',
        primary_color TEXT NOT NULL DEFAULT '#e86614',
        rating TEXT NOT NULL DEFAULT '5,0',
        review_count INTEGER NOT NULL DEFAULT 0,
        prep_time_mode TEXT NOT NULL DEFAULT 'auto',
        manual_prep_minutes INTEGER NOT NULL DEFAULT 20,
        delivery_time TEXT NOT NULL DEFAULT '25–45 min',
        pickup_time TEXT NOT NULL DEFAULT '15–25 min',
        delivery_fee REAL NOT NULL DEFAULT 5,
        promo_text TEXT NOT NULL DEFAULT '',
        status_mode TEXT NOT NULL DEFAULT 'open',
        hours_json TEXT NOT NULL DEFAULT '[]',
        plan TEXT NOT NULL DEFAULT 'pro',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS store_photos (
        id TEXT PRIMARY KEY,
        store_id TEXT NOT NULL,
        url TEXT NOT NULL,
        caption TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        role TEXT NOT NULL CHECK (role IN ('platform_admin', 'store_owner', 'customer')),
        store_id TEXT,
        name TEXT NOT NULL,
        email TEXT UNIQUE,
        phone TEXT,
        default_address TEXT NOT NULL DEFAULT '',
        default_zone_id TEXT NOT NULL DEFAULT '',
        password_hash TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_customer_phone
        ON users(role, phone)
        WHERE role = 'customer' AND phone IS NOT NULL AND phone != '';

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY,
        store_id TEXT NOT NULL,
        slug TEXT NOT NULL,
        label TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1,
        UNIQUE(store_id, slug),
        FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        store_id TEXT NOT NULL,
        category_slug TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        ingredients_json TEXT NOT NULL DEFAULT '[]',
        price REAL,
        prep_time_minutes INTEGER NOT NULL DEFAULT 15,
        image_type TEXT NOT NULL DEFAULT 'img',
        image_src TEXT NOT NULL DEFAULT 'img/hero.jpg',
        image_pos TEXT NOT NULL DEFAULT '50% 50%',
        image_bg TEXT NOT NULL DEFAULT '#1d1916',
        featured INTEGER NOT NULL DEFAULT 0,
        allow_extras INTEGER NOT NULL DEFAULT 1,
        available INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_products_store ON products(store_id, sort_order);

      CREATE TABLE IF NOT EXISTS addons (
        id TEXT PRIMARY KEY,
        store_id TEXT NOT NULL,
        name TEXT NOT NULL,
        price REAL NOT NULL DEFAULT 0,
        available INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS delivery_zones (
        id TEXT PRIMARY KEY,
        store_id TEXT NOT NULL,
        name TEXT NOT NULL,
        neighborhoods TEXT NOT NULL DEFAULT '',
        fee REAL NOT NULL DEFAULT 0,
        extra_minutes INTEGER NOT NULL DEFAULT 10,
        active INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        store_id TEXT NOT NULL,
        order_number INTEGER NOT NULL,
        code TEXT NOT NULL,
        customer_user_id TEXT,
        customer_name TEXT NOT NULL,
        customer_phone TEXT NOT NULL,
        delivery_mode TEXT NOT NULL,
        delivery_zone_id TEXT NOT NULL DEFAULT '',
        delivery_zone_name TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        payment_method TEXT NOT NULL,
        change_for TEXT NOT NULL DEFAULT '',
        subtotal REAL NOT NULL DEFAULT 0,
        delivery_fee REAL NOT NULL DEFAULT 0,
        total REAL NOT NULL DEFAULT 0,
        has_consult_items INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'novo',
        eta_minutes TEXT NOT NULL DEFAULT '',
        store_note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(store_id, order_number),
        FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
        FOREIGN KEY (customer_user_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_orders_store_created ON orders(store_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_orders_store_phone ON orders(store_id, customer_phone);

      CREATE TABLE IF NOT EXISTS order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        product_name TEXT NOT NULL,
        qty INTEGER NOT NULL,
        base_price REAL,
        unit_price REAL,
        line_total REAL NOT NULL DEFAULT 0,
        extras_json TEXT NOT NULL DEFAULT '[]',
        removed_ingredients_json TEXT NOT NULL DEFAULT '[]',
        notes TEXT NOT NULL DEFAULT '',
        image_json TEXT NOT NULL DEFAULT '{}',
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

      CREATE TABLE IF NOT EXISTS order_status_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT NOT NULL,
        from_status TEXT,
        to_status TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        changed_at TEXT NOT NULL,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        store_id TEXT NOT NULL,
        customer_phone TEXT NOT NULL,
        customer_name TEXT NOT NULL DEFAULT '',
        order_id TEXT,
        sender_role TEXT NOT NULL CHECK (sender_role IN ('customer', 'store_owner', 'platform_admin')),
        sender_name TEXT NOT NULL,
        body TEXT NOT NULL,
        read_by_store INTEGER NOT NULL DEFAULT 0,
        read_by_customer INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_messages_store_phone ON messages(store_id, customer_phone, created_at);

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        store_id TEXT,
        actor_user_id TEXT,
        actor_role TEXT NOT NULL,
        action TEXT NOT NULL,
        details_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );
    `);
  }

  function logAudit({ storeId, actor, action, details }) {
    db.prepare(
      `INSERT INTO audit_logs (store_id, actor_user_id, actor_role, action, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      storeId || null,
      actor?.id || null,
      actor?.role || 'system',
      sanitizeText(action, 80),
      JSON.stringify(details || {}),
      nowIso()
    );
  }

  function mapStoreRow(row) {
    if (!row) return null;
    const hours = safeJsonParse(row.hours_json, DEFAULT_STORE_CONFIG.hours);
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      since: row.since,
      subtitle: row.subtitle,
      whatsapp: row.whatsapp,
      phoneLandline: row.phone_landline,
      instagram: row.instagram,
      facebook: row.facebook,
      city: row.city,
      address: row.address,
      logoUrl: row.logo_url,
      bannerUrl: row.banner_url,
      primaryColor: row.primary_color,
      rating: row.rating,
      reviewCount: row.review_count,
      prepTimeMode: row.prep_time_mode,
      manualPrepMinutes: row.manual_prep_minutes,
      deliveryTime: row.delivery_time,
      pickupTime: row.pickup_time,
      deliveryFee: Number(row.delivery_fee) || 0,
      promoText: row.promo_text,
      statusMode: row.status_mode,
      hours: Array.isArray(hours) && hours.length === 7 ? hours : DEFAULT_STORE_CONFIG.hours,
      plan: row.plan,
      active: Boolean(row.active),
      activeUnitId: 'principal',
      units: [
        {
          id: 'principal',
          name: row.city || row.name,
          city: row.city || row.name,
          address: row.address || row.city || row.name,
        },
      ],
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  function mapUserRow(row) {
    if (!row) return null;
    return {
      id: row.id,
      role: row.role,
      storeId: row.store_id || null,
      name: row.name,
      email: row.email || null,
      phone: row.phone || '',
      defaultAddress: row.default_address || '',
      defaultZoneId: row.default_zone_id || '',
      active: Boolean(row.active),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  function mapCategoryRow(row) {
    return {
      id: row.slug,
      dbId: row.id,
      storeId: row.store_id,
      slug: row.slug,
      label: row.label,
      sortOrder: row.sort_order,
      active: Boolean(row.active),
    };
  }

  function mapProductRow(row) {
    const ingredients = safeJsonParse(row.ingredients_json, []);
    return {
      id: row.id,
      storeId: row.store_id,
      category: row.category_slug,
      name: row.name,
      description: row.description,
      ingredients: Array.isArray(ingredients) ? ingredients : [],
      price: row.price === null || row.price === undefined ? null : Number(row.price),
      prepTimeMinutes: Number(row.prep_time_minutes) || 15,
      image: {
        type: row.image_type || 'img',
        src: row.image_src || 'img/hero.jpg',
        pos: row.image_pos || '50% 50%',
        bg: row.image_bg || '#1d1916',
      },
      featured: Boolean(row.featured),
      allowExtras: Boolean(row.allow_extras),
      available: Boolean(row.available),
      sortOrder: row.sort_order,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  function mapAddonRow(row) {
    return {
      id: row.id,
      storeId: row.store_id,
      name: row.name,
      price: Number(row.price) || 0,
      available: Boolean(row.available),
      sortOrder: row.sort_order,
    };
  }

  function mapZoneRow(row) {
    return {
      id: row.id,
      storeId: row.store_id,
      name: row.name,
      neighborhoods: row.neighborhoods || '',
      fee: Number(row.fee) || 0,
      extraMinutes: Number(row.extra_minutes) || 0,
      active: Boolean(row.active),
      sortOrder: row.sort_order,
    };
  }

  function mapPhotoRow(row) {
    return {
      id: row.id,
      storeId: row.store_id,
      url: row.url,
      caption: row.caption || '',
      sortOrder: row.sort_order,
      createdAt: row.created_at,
    };
  }

  function mapOrderRow(row, items, history, storeConfig) {
    const order = {
      id: row.id,
      storeId: row.store_id,
      orderNumber: row.order_number,
      code: row.code,
      customerUserId: row.customer_user_id || null,
      customer: {
        name: row.customer_name,
        phone: row.customer_phone,
      },
      deliveryMode: row.delivery_mode,
      deliveryZoneId: row.delivery_zone_id || '',
      deliveryZoneName: row.delivery_zone_name || '',
      address: row.address || '',
      paymentMethod: row.payment_method,
      changeFor: row.change_for || '',
      subtotal: Number(row.subtotal) || 0,
      deliveryFee: Number(row.delivery_fee) || 0,
      total: Number(row.total) || 0,
      hasConsultItems: Boolean(row.has_consult_items),
      status: row.status,
      etaMinutes: row.eta_minutes || '',
      storeNote: row.store_note || '',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      items: items.map((it) => ({
        id: it.product_id,
        name: it.product_name,
        qty: it.qty,
        basePrice: it.base_price === null || it.base_price === undefined ? null : Number(it.base_price),
        unitPrice: it.unit_price === null || it.unit_price === undefined ? null : Number(it.unit_price),
        lineTotal: Number(it.line_total) || 0,
        extras: safeJsonParse(it.extras_json, []),
        removedIngredients: safeJsonParse(it.removed_ingredients_json, []),
        notes: it.notes || '',
        image: safeJsonParse(it.image_json, { type: 'img', src: 'img/hero.jpg' }),
      })),
      history: history.map((h) => ({
        id: h.id,
        fromStatus: h.from_status,
        toStatus: h.to_status,
        actorRole: h.actor_role,
        note: h.note || '',
        changedAt: h.changed_at,
      })),
    };
    return decorateOrder(order, storeConfig);
  }

  function seedDefaultIfNeeded() {
    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM stores').get();
    if (countRow && countRow.cnt > 0) return;

    const ts = nowIso();
    const storeId = 'store_lu_burguers';
    const adminPassword =
      process.env.PLATFORM_ADMIN_PASSWORD || crypto.randomBytes(18).toString('base64url');
    const storePassword =
      process.env.DEFAULT_STORE_PASSWORD || crypto.randomBytes(18).toString('base64url');

    transaction(() => {
      db.prepare(
        `INSERT INTO stores (
          id, slug, name, since, subtitle, whatsapp, phone_landline, instagram, facebook,
          city, address, logo_url, banner_url, primary_color, rating, review_count,
          prep_time_mode, manual_prep_minutes, delivery_time, pickup_time, delivery_fee,
          promo_text, status_mode, hours_json, plan, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        storeId,
        DEFAULT_STORE_CONFIG.slug,
        DEFAULT_STORE_CONFIG.name,
        DEFAULT_STORE_CONFIG.since,
        DEFAULT_STORE_CONFIG.subtitle,
        DEFAULT_STORE_CONFIG.whatsapp,
        DEFAULT_STORE_CONFIG.phoneLandline,
        DEFAULT_STORE_CONFIG.instagram,
        DEFAULT_STORE_CONFIG.facebook,
        DEFAULT_STORE_CONFIG.city,
        DEFAULT_STORE_CONFIG.address,
        DEFAULT_STORE_CONFIG.logoUrl,
        DEFAULT_STORE_CONFIG.bannerUrl,
        DEFAULT_STORE_CONFIG.primaryColor,
        DEFAULT_STORE_CONFIG.rating,
        DEFAULT_STORE_CONFIG.reviewCount,
        DEFAULT_STORE_CONFIG.prepTimeMode,
        DEFAULT_STORE_CONFIG.manualPrepMinutes,
        DEFAULT_STORE_CONFIG.deliveryTime,
        DEFAULT_STORE_CONFIG.pickupTime,
        DEFAULT_STORE_CONFIG.deliveryFee,
        DEFAULT_STORE_CONFIG.promoText,
        DEFAULT_STORE_CONFIG.statusMode,
        JSON.stringify(DEFAULT_STORE_CONFIG.hours),
        DEFAULT_STORE_CONFIG.plan,
        1,
        ts,
        ts
      );

      // Photos
      const insPhoto = db.prepare(
        `INSERT INTO store_photos (id, store_id, url, caption, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      DEFAULT_STORE_PHOTOS.forEach((ph, idx) => {
        insPhoto.run(`photo_lu_${idx + 1}`, storeId, ph.url, ph.caption, idx, ts);
      });

      // Categories
      const insCat = db.prepare(
        `INSERT INTO categories (id, store_id, slug, label, sort_order, active)
         VALUES (?, ?, ?, ?, ?, 1)`
      );
      CATEGORIES.forEach((c, idx) => {
        insCat.run(`cat_lu_${c.id}`, storeId, c.id, c.label, idx);
      });

      // Addons
      const insAddon = db.prepare(
        `INSERT INTO addons (id, store_id, name, price, available, sort_order)
         VALUES (?, ?, ?, ?, 1, ?)`
      );
      ADDONS.forEach((a, idx) => {
        insAddon.run(a.id, storeId, a.name, a.price, idx);
      });

      // Products
      const insProd = db.prepare(
        `INSERT INTO products (
          id, store_id, category_slug, name, description, ingredients_json, price,
          prep_time_minutes, image_type, image_src, image_pos, image_bg,
          featured, allow_extras, available, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      MENU_ITEMS.forEach((item, idx) => {
        insProd.run(
          item.id,
          storeId,
          item.category,
          item.name,
          item.description || '',
          JSON.stringify(Array.isArray(item.ingredients) ? item.ingredients : []),
          item.price === null || item.price === undefined ? null : Number(item.price),
          Number(item.prepTimeMinutes) || 15,
          item.image?.type || 'img',
          item.image?.src || 'img/hero.jpg',
          item.image?.pos || '50% 50%',
          item.image?.bg || '#1d1916',
          boolInt(item.featured),
          boolInt(item.allowExtras !== false),
          boolInt(item.available !== false),
          idx,
          ts,
          ts
        );
      });

      // Delivery zones
      const insZone = db.prepare(
        `INSERT INTO delivery_zones (id, store_id, name, neighborhoods, fee, extra_minutes, active, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      DEFAULT_DELIVERY_ZONES.forEach((z, idx) => {
        insZone.run(z.id, storeId, z.name, z.neighborhoods, z.fee, z.extraMinutes, boolInt(z.active), idx);
      });

      // Platform admin + Lu Burguers owner
      const insUser = db.prepare(
        `INSERT INTO users (
          id, role, store_id, name, email, phone, default_address, default_zone_id,
          password_hash, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, '', '', ?, 1, ?, ?)`
      );
      insUser.run(
        'user_platform_admin',
        'platform_admin',
        null,
        'Gestão da Plataforma',
        'admin@plataforma.com',
        '',
        hashPassword(adminPassword),
        ts,
        ts
      );
      insUser.run(
        'user_lu_owner',
        'store_owner',
        storeId,
        'Lu Burguers (Loja)',
        'loja@luburguers.com',
        DEFAULT_STORE_CONFIG.whatsapp,
        hashPassword(storePassword),
        ts,
        ts
      );

      logAudit({
        storeId,
        actor: { id: 'system', role: 'system' },
        action: 'seed_initialized',
        details: { products: MENU_ITEMS.length, zones: DEFAULT_DELIVERY_ZONES.length },
      });
    });
  }

  function migrateLegacyOrdersIfNeeded() {
    if (!legacyOrdersPath || !fs.existsSync(legacyOrdersPath)) return;
    const cntRow = db.prepare('SELECT COUNT(*) AS cnt FROM orders').get();
    if (cntRow && cntRow.cnt > 0) return;

    const store = db.prepare('SELECT id FROM stores WHERE slug = ?').get('lu-burguers');
    if (!store) return;

    let legacyList = [];
    try {
      const parsed = JSON.parse(fs.readFileSync(legacyOrdersPath, 'utf8'));
      if (Array.isArray(parsed)) legacyList = parsed;
    } catch {
      return;
    }
    if (legacyList.length === 0) return;

    transaction(() => {
      const insOrder = db.prepare(
        `INSERT OR IGNORE INTO orders (
          id, store_id, order_number, code, customer_user_id, customer_name, customer_phone,
          delivery_mode, delivery_zone_id, delivery_zone_name, address, payment_method,
          change_for, subtotal, delivery_fee, total, has_consult_items, status,
          eta_minutes, store_note, created_at, updated_at
        ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insItem = db.prepare(
        `INSERT INTO order_items (
          order_id, product_id, product_name, qty, base_price, unit_price, line_total,
          extras_json, removed_ingredients_json, notes, image_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`
      );
      const insHist = db.prepare(
        `INSERT INTO order_status_history (order_id, from_status, to_status, actor_role, note, changed_at)
         VALUES (?, NULL, ?, 'system', 'Migrado do histórico JSON', ?)`
      );

      let fallbackNum = 1001;
      for (const old of [...legacyList].reverse()) {
        if (!old || !old.id) continue;
        const parsedNum = Number(String(old.code || '').replace(/\D/g, ''));
        const orderNumber = parsedNum > 0 ? parsedNum : fallbackNum++;
        const code = old.code || `#LB-${orderNumber}`;
        const created = old.createdAt || nowIso();
        const updated = old.updatedAt || created;
        const phone = normalizeBrPhone(old.customer?.phone);
        const status = VALID_STATUSES.includes(old.status) ? old.status : 'novo';

        const info = insOrder.run(
          old.id,
          store.id,
          orderNumber,
          code,
          sanitizeText(old.customer?.name || 'Cliente', 80),
          phone,
          old.deliveryMode === 'retirada' ? 'retirada' : 'entrega',
          sanitizeText(old.address || '', 220),
          ['pix', 'cartao', 'dinheiro'].includes(old.paymentMethod) ? old.paymentMethod : 'pix',
          sanitizeText(old.changeFor || '', 30),
          Number(old.subtotal) || 0,
          Number(old.deliveryFee) || 0,
          Number(old.total) || 0,
          boolInt(old.hasConsultItems),
          status,
          sanitizeText(old.etaMinutes || '', 20),
          sanitizeText(old.storeNote || '', 180),
          created,
          updated
        );

        if (info.changes > 0) {
          for (const it of old.items || []) {
            insItem.run(
              old.id,
              sanitizeText(it.id || 'item', 80),
              sanitizeText(it.name || 'Item', 120),
              Math.max(1, Number(it.qty) || 1),
              it.basePrice === null || it.basePrice === undefined ? null : Number(it.basePrice),
              it.unitPrice === null || it.unitPrice === undefined ? null : Number(it.unitPrice),
              Number(it.lineTotal) || 0,
              JSON.stringify(Array.isArray(it.extras) ? it.extras : []),
              sanitizeText(it.notes || '', 180),
              JSON.stringify(it.image || { type: 'img', src: 'img/hero.jpg' })
            );
          }
          insHist.run(old.id, status, created);
        }
      }
      logAudit({
        storeId: store.id,
        actor: { id: 'system', role: 'system' },
        action: 'legacy_orders_migrated',
        details: { count: legacyList.length },
      });
    });
  }

  function createSession(userId, role = 'customer') {
    const exp = Math.floor((Date.now() + SESSION_TTL_MS) / 1000);
    const token = generateSignedToken({ uid: userId, role, exp }, hmacSecret);
    const tokenHash = sha256Hex(token);
    const created = nowIso();
    const expires = new Date(exp * 1000).toISOString();
    db.prepare(
      'INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
    ).run(tokenHash, userId, expires, created);
    return token;
  }

  function getSessionUser(token) {
    if (!token || typeof token !== 'string') return null;
    const claims = verifySignedToken(token, hmacSecret);
    if (!claims) return null;
    const tokenHash = sha256Hex(token);
    const row = db
      .prepare(
        `SELECT u.*, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`
      )
      .get(tokenHash);
    if (!row) return null;
    if (!row.active || Date.parse(row.expires_at) < Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(tokenHash);
      return null;
    }
    return mapUserRow(row);
  }

  function deleteSession(token) {
    if (!token) return;
    db.prepare('DELETE FROM sessions WHERE token = ?').run(sha256Hex(token));
  }

  function authenticateStaff(email, password) {
    const cleanEmail = sanitizeText(email, 120).toLowerCase();
    if (!cleanEmail || !password) return null;
    const row = db
      .prepare(
        `SELECT * FROM users
         WHERE LOWER(email) = ? AND role IN ('platform_admin', 'store_owner')`
      )
      .get(cleanEmail);
    if (!row || !row.active) return null;
    if (!verifyPassword(password, row.password_hash)) return null;
    const token = createSession(row.id, row.role);
    const user = mapUserRow(row);
    const store = user.storeId ? getStoreById(user.storeId) : null;
    return { token, user, storeSlug: store ? store.slug : null };
  }

  function upsertCustomerAndLogin({ phone, name, address, zoneId }) {
    const cleanPhone = normalizeBrPhone(phone);
    if (cleanPhone.length < 10 || cleanPhone.length > 11) {
      throw new Error('Informe um número de WhatsApp válido com DDD.');
    }
    const cleanName = sanitizeText(name, 80);
    const cleanAddr = sanitizeText(address, 220);
    const cleanZone = sanitizeText(zoneId, 80);
    const ts = nowIso();

    const existing = db
      .prepare(`SELECT * FROM users WHERE role = 'customer' AND phone = ?`)
      .get(cleanPhone);

    let userId;
    if (existing) {
      userId = existing.id;
      const nextName = cleanName.length >= 2 ? cleanName : existing.name;
      const nextAddr = address !== undefined ? cleanAddr : existing.default_address;
      const nextZone = zoneId !== undefined ? cleanZone : existing.default_zone_id;
      db.prepare(
        `UPDATE users
         SET name = ?, default_address = ?, default_zone_id = ?, updated_at = ?
         WHERE id = ?`
      ).run(nextName, nextAddr, nextZone, ts, userId);
    } else {
      userId = uid('usr');
      db.prepare(
        `INSERT INTO users (
          id, role, store_id, name, email, phone, default_address, default_zone_id,
          password_hash, active, created_at, updated_at
        ) VALUES (?, 'customer', NULL, ?, NULL, ?, ?, ?, NULL, 1, ?, ?)`
      ).run(
        userId,
        cleanName.length >= 2 ? cleanName : 'Cliente',
        cleanPhone,
        cleanAddr,
        cleanZone,
        ts,
        ts
      );
    }

    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    const token = createSession(userId, 'customer');
    return { token, user: mapUserRow(row) };
  }

  function createDemoSessionForRole(role, storeSlug = 'lu-burguers') {
    if (role !== 'customer' && role !== 'store_owner') {
      throw Object.assign(new Error('Perfil não permitido no modo teste.'), { status: 403 });
    }
    if (role === 'customer') {
      const result = upsertCustomerAndLogin({
        phone: '12999990001',
        name: 'Cliente Teste',
        address: 'Rua Central, 100 — Centro',
        zoneId: 'centro',
      });
      logAudit({
        storeId: null,
        actor: result.user,
        action: 'demo_login',
        details: { role: 'customer' },
      });
      return { token: result.token, user: result.user, storeSlug: storeSlug || 'lu-burguers' };
    }
    const targetSlug = sanitizeText(storeSlug || 'lu-burguers', 60) || 'lu-burguers';
    const store = getStoreBySlug(targetSlug) || getStoreBySlug('lu-burguers');
    if (!store) {
      throw Object.assign(new Error('Estabelecimento não encontrado.'), { status: 404 });
    }
    const ownerRow = db
      .prepare(
        `SELECT * FROM users
         WHERE role = 'store_owner' AND store_id = ? AND active = 1
         ORDER BY created_at ASC LIMIT 1`
      )
      .get(store.id);
    if (!ownerRow) {
      throw Object.assign(new Error('Nenhum usuário de loja ativo para teste.'), { status: 404 });
    }
    const user = mapUserRow(ownerRow);
    const token = createSession(ownerRow.id, 'store_owner');
    logAudit({
      storeId: store.id,
      actor: user,
      action: 'demo_login',
      details: { role: 'store_owner', storeSlug: store.slug },
    });
    return { token, user, storeSlug: store.slug };
  }

  function updateUserProfile(userId, patch) {
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!row) throw new Error('Usuário não encontrado.');

    const nextName =
      patch.name !== undefined ? sanitizeText(patch.name, 80) : row.name;
    if (nextName.length < 2) throw new Error('Informe um nome válido.');

    let nextPhone = row.phone || '';
    if (patch.phone !== undefined) {
      const norm = normalizeBrPhone(patch.phone);
      if (norm && (norm.length < 10 || norm.length > 11)) {
        throw new Error('WhatsApp inválido. Use DDD + número (10 ou 11 dígitos).');
      }
      if (row.role === 'customer' && norm && norm !== row.phone) {
        const clash = db
          .prepare(`SELECT id FROM users WHERE role = 'customer' AND phone = ? AND id != ?`)
          .get(norm, userId);
        if (clash) {
          throw new Error('Já existe uma conta de cliente com esse WhatsApp.');
        }
      }
      nextPhone = norm;
    }

    const nextAddr =
      patch.defaultAddress !== undefined
        ? sanitizeText(patch.defaultAddress, 220)
        : row.default_address;
    const nextZone =
      patch.defaultZoneId !== undefined
        ? sanitizeText(patch.defaultZoneId, 80)
        : row.default_zone_id;

    db.prepare(
      `UPDATE users
       SET name = ?, phone = ?, default_address = ?, default_zone_id = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextName, nextPhone, nextAddr, nextZone, nowIso(), userId);

    return mapUserRow(db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
  }

  function listUsers({ role } = {}) {
    let rows;
    if (role && VALID_ROLES.includes(role)) {
      rows = db
        .prepare('SELECT * FROM users WHERE role = ? ORDER BY created_at DESC')
        .all(role);
    } else {
      rows = db
        .prepare(
          `SELECT * FROM users
           ORDER BY CASE role WHEN 'platform_admin' THEN 0 WHEN 'store_owner' THEN 1 ELSE 2 END, created_at DESC`
        )
        .all();
    }
    return rows.map(mapUserRow);
  }

  function createStaffUser({ name, email, password, role, storeId, phone }, actor) {
    if (!['platform_admin', 'store_owner'].includes(role)) {
      throw new Error('Perfil inválido.');
    }
    const cleanName = sanitizeText(name, 80);
    const cleanEmail = sanitizeText(email, 120).toLowerCase();
    if (cleanName.length < 2) throw new Error('Informe o nome do usuário.');
    if (!cleanEmail || !cleanEmail.includes('@')) throw new Error('Informe um e-mail válido.');
    if (!password || String(password).length < 6) {
      throw new Error('A senha deve ter pelo menos 6 caracteres.');
    }
    const exists = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail);
    if (exists) throw new Error('Este e-mail já está cadastrado.');

    if (role === 'store_owner') {
      if (!storeId) throw new Error('Selecione o estabelecimento da loja.');
      const st = getStoreById(storeId);
      if (!st) throw new Error('Estabelecimento não encontrado.');
    }

    const id = uid('usr');
    const ts = nowIso();
    db.prepare(
      `INSERT INTO users (
        id, role, store_id, name, email, phone, default_address, default_zone_id,
        password_hash, active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, '', '', ?, 1, ?, ?)`
    ).run(
      id,
      role,
      role === 'store_owner' ? storeId : null,
      cleanName,
      cleanEmail,
      normalizeBrPhone(phone || ''),
      hashPassword(password),
      ts,
      ts
    );

    logAudit({
      storeId: role === 'store_owner' ? storeId : null,
      actor,
      action: 'staff_user_created',
      details: { email: cleanEmail, role },
    });

    return mapUserRow(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
  }

  function getStoreBySlug(slug) {
    const row = db.prepare('SELECT * FROM stores WHERE slug = ?').get(slug);
    return mapStoreRow(row);
  }

  function getStoreById(id) {
    const row = db.prepare('SELECT * FROM stores WHERE id = ?').get(id);
    return mapStoreRow(row);
  }

  function listStores({ includeInactive = false } = {}) {
    const rows = includeInactive
      ? db.prepare('SELECT * FROM stores ORDER BY created_at ASC').all()
      : db.prepare('SELECT * FROM stores WHERE active = 1 ORDER BY created_at ASC').all();

    return rows.map((row) => {
      const st = mapStoreRow(row);
      const ordStats = db
        .prepare(
          `SELECT
             COUNT(*) AS total_orders,
             SUM(CASE WHEN status = 'novo' THEN 1 ELSE 0 END) AS new_orders,
             SUM(CASE WHEN status != 'cancelado' THEN total ELSE 0 END) AS revenue
           FROM orders WHERE store_id = ?`
        )
        .get(row.id);
      const prodStats = db
        .prepare('SELECT COUNT(*) AS cnt FROM products WHERE store_id = ? AND available = 1')
        .get(row.id);
      return {
        ...st,
        stats: {
          totalOrders: Number(ordStats?.total_orders) || 0,
          newOrders: Number(ordStats?.new_orders) || 0,
          revenue: Math.round((Number(ordStats?.revenue) || 0) * 100) / 100,
          activeProducts: Number(prodStats?.cnt) || 0,
        },
      };
    });
  }

  function listStoreCategories(storeId) {
    return db
      .prepare('SELECT * FROM categories WHERE store_id = ? ORDER BY sort_order ASC, label ASC')
      .all(storeId)
      .map(mapCategoryRow);
  }

  function listStoreProducts(storeId) {
    return db
      .prepare('SELECT * FROM products WHERE store_id = ? ORDER BY sort_order ASC, name ASC')
      .all(storeId)
      .map(mapProductRow);
  }

  function listStoreAddons(storeId) {
    return db
      .prepare('SELECT * FROM addons WHERE store_id = ? ORDER BY sort_order ASC, name ASC')
      .all(storeId)
      .map(mapAddonRow);
  }

  function listStoreZones(storeId) {
    return db
      .prepare('SELECT * FROM delivery_zones WHERE store_id = ? ORDER BY sort_order ASC, fee ASC')
      .all(storeId)
      .map(mapZoneRow);
  }

  function listStorePhotos(storeId) {
    return db
      .prepare('SELECT * FROM store_photos WHERE store_id = ? ORDER BY sort_order ASC, created_at ASC')
      .all(storeId)
      .map(mapPhotoRow);
  }

  function buildStorePayloadWithPrep(store, products) {
    const prepStats = computeStorePrepStats(products, store);
    return {
      ...store,
      avgPrepMinutes: prepStats.avgPrepMinutes,
      effectivePrepMinutes: prepStats.effectivePrepMinutes,
      computedDeliveryTime: prepStats.deliveryTimeLabel,
      computedPickupTime: prepStats.pickupTimeLabel,
      deliveryTime:
        store.prepTimeMode === 'auto' ? prepStats.deliveryTimeLabel : store.deliveryTime,
      pickupTime:
        store.prepTimeMode === 'auto' ? prepStats.pickupTimeLabel : store.pickupTime,
    };
  }

  function getStoreBootstrap(slug) {
    const store = getStoreBySlug(slug);
    if (!store) return null;
    const categories = listStoreCategories(store.id);
    const products = listStoreProducts(store.id);
    const addons = listStoreAddons(store.id);
    const zones = listStoreZones(store.id);
    const photos = listStorePhotos(store.id);
    return {
      store: buildStorePayloadWithPrep(store, products),
      categories,
      products,
      addons,
      zones,
      photos,
    };
  }

  function createStore(payload, actor) {
    const name = sanitizeText(payload.name, 60);
    if (name.length < 2) throw new Error('Informe o nome do estabelecimento.');
    const rawSlug = payload.slug ? slugify(payload.slug) : slugify(name);
    if (!rawSlug) throw new Error('Identificador (slug) inválido.');
    const exists = db.prepare('SELECT id FROM stores WHERE slug = ?').get(rawSlug);
    if (exists) throw new Error('Já existe um estabelecimento com esse identificador.');

    const ownerEmail = payload.ownerEmail
      ? sanitizeText(payload.ownerEmail, 120).toLowerCase()
      : '';
    if (ownerEmail) {
      const emailClash = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(ownerEmail);
      if (emailClash) throw new Error('O e-mail do responsável já está em uso.');
      if (!payload.ownerPassword || String(payload.ownerPassword).length < 6) {
        throw new Error('A senha do responsável precisa ter no mínimo 6 caracteres.');
      }
    }

    const id = uid('store');
    const ts = nowIso();
    const city = sanitizeText(payload.city, 80) || 'Sua Cidade - SP';
    const address = sanitizeText(payload.address, 160) || city;
    const whatsapp = normalizeBrPhone(payload.whatsapp || '');
    const primaryColor = /^#[0-9a-f]{6}$/i.test(String(payload.primaryColor || ''))
      ? payload.primaryColor
      : '#e86614';
    const plan = ['start', 'pro', 'enterprise'].includes(payload.plan) ? payload.plan : 'pro';

    return transaction(() => {
      db.prepare(
        `INSERT INTO stores (
          id, slug, name, since, subtitle, whatsapp, phone_landline, instagram, facebook,
          city, address, logo_url, banner_url, primary_color, rating, review_count,
          prep_time_mode, manual_prep_minutes, delivery_time, pickup_time, delivery_fee,
          promo_text, status_mode, hours_json, plan, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '5,0', 0, 'auto', 20, '30–45 min', '15–25 min', ?, '', 'open', ?, ?, 1, ?, ?)`
      ).run(
        id,
        rawSlug,
        name,
        sanitizeText(payload.since || 'Novo parceiro', 30),
        sanitizeText(payload.subtitle || 'Peça pelo cardápio digital', 100),
        whatsapp,
        sanitizeText(payload.phoneLandline || '', 30),
        sanitizeText(payload.instagram || '', 60),
        sanitizeText(payload.facebook || '', 60),
        city,
        address,
        isSafeImageUrl(payload.logoUrl) ? payload.logoUrl : 'img/logo_hd.png',
        isSafeImageUrl(payload.bannerUrl) ? payload.bannerUrl : 'img/salao.jpg',
        primaryColor,
        Math.max(0, Number(payload.deliveryFee) || 5),
        JSON.stringify(DEFAULT_STORE_CONFIG.hours),
        plan,
        ts,
        ts
      );

      // Default minimal categories & zone
      db.prepare(
        `INSERT INTO categories (id, store_id, slug, label, sort_order, active) VALUES (?, ?, 'destaques', 'Destaques', 0, 1)`
      ).run(uid('cat'), id);
      db.prepare(
        `INSERT INTO categories (id, store_id, slug, label, sort_order, active) VALUES (?, ?, 'lanches', 'Lanches', 1, 1)`
      ).run(uid('cat'), id);
      db.prepare(
        `INSERT INTO categories (id, store_id, slug, label, sort_order, active) VALUES (?, ?, 'bebidas', 'Bebidas', 2, 1)`
      ).run(uid('cat'), id);

      db.prepare(
        `INSERT INTO delivery_zones (id, store_id, name, neighborhoods, fee, extra_minutes, active, sort_order)
         VALUES (?, ?, 'Centro', 'Região central', ?, 15, 1, 0)`
      ).run(uid('zone'), id, Math.max(0, Number(payload.deliveryFee) || 5));

      let ownerUser = null;
      if (ownerEmail) {
        const ownerId = uid('usr');
        db.prepare(
          `INSERT INTO users (
            id, role, store_id, name, email, phone, default_address, default_zone_id,
            password_hash, active, created_at, updated_at
          ) VALUES (?, 'store_owner', ?, ?, ?, ?, '', '', ?, 1, ?, ?)`
        ).run(
          ownerId,
          id,
          sanitizeText(payload.ownerName || `${name} (Loja)`, 80),
          ownerEmail,
          whatsapp,
          hashPassword(payload.ownerPassword),
          ts,
          ts
        );
        ownerUser = mapUserRow(db.prepare('SELECT * FROM users WHERE id = ?').get(ownerId));
      }

      logAudit({
        storeId: id,
        actor,
        action: 'store_created',
        details: { slug: rawSlug, name, plan, ownerEmail: ownerEmail || null },
      });

      return { store: getStoreById(id), owner: ownerUser };
    });
  }

  function updateStoreMeta(storeId, patch, actor) {
    const cur = getStoreById(storeId);
    if (!cur) throw new Error('Estabelecimento não encontrado.');
    const nextPlan = ['start', 'pro', 'enterprise'].includes(patch.plan) ? patch.plan : cur.plan;
    const nextActive = patch.active !== undefined ? boolInt(patch.active) : boolInt(cur.active);
    const nextName = patch.name !== undefined ? sanitizeText(patch.name, 60) || cur.name : cur.name;
    const nextColor =
      patch.primaryColor && /^#[0-9a-f]{6}$/i.test(patch.primaryColor)
        ? patch.primaryColor
        : cur.primaryColor;

    db.prepare(
      'UPDATE stores SET name = ?, plan = ?, active = ?, primary_color = ?, updated_at = ? WHERE id = ?'
    ).run(nextName, nextPlan, nextActive, nextColor, nowIso(), storeId);

    logAudit({
      storeId,
      actor,
      action: 'store_meta_updated',
      details: { plan: nextPlan, active: Boolean(nextActive) },
    });
    return getStoreById(storeId);
  }

  function updateStoreConfig(storeId, patch, actor) {
    const cur = getStoreById(storeId);
    if (!cur) throw new Error('Estabelecimento não encontrado.');

    const next = { ...cur };
    if (patch.name !== undefined) {
      const n = sanitizeText(patch.name, 60);
      if (n) next.name = n;
    }
    if (patch.since !== undefined) next.since = sanitizeText(patch.since, 30);
    if (patch.subtitle !== undefined) next.subtitle = sanitizeText(patch.subtitle, 100);
    if (patch.whatsapp !== undefined) {
      const d = normalizeBrPhone(patch.whatsapp);
      if (d && (d.length < 10 || d.length > 11)) {
        throw new Error('Informe um WhatsApp válido com DDD (10 ou 11 dígitos).');
      }
      next.whatsapp = d;
    }
    if (patch.phoneLandline !== undefined) next.phoneLandline = sanitizeText(patch.phoneLandline, 30);
    if (patch.instagram !== undefined) next.instagram = sanitizeText(patch.instagram, 60);
    if (patch.facebook !== undefined) next.facebook = sanitizeText(patch.facebook, 60);
    if (patch.city !== undefined) next.city = sanitizeText(patch.city, 80);
    if (patch.address !== undefined) next.address = sanitizeText(patch.address, 180);
    if (patch.unit && typeof patch.unit === 'object') {
      if (patch.unit.name) next.city = sanitizeText(patch.unit.name, 80);
      if (patch.unit.address) next.address = sanitizeText(patch.unit.address, 180);
    }
    if (patch.logoUrl !== undefined && patch.logoUrl !== '') {
      if (!isSafeImageUrl(patch.logoUrl)) throw new Error('URL de logo inválida.');
      next.logoUrl = patch.logoUrl;
    }
    if (patch.bannerUrl !== undefined && patch.bannerUrl !== '') {
      if (!isSafeImageUrl(patch.bannerUrl)) throw new Error('URL de banner inválida.');
      next.bannerUrl = patch.bannerUrl;
    }
    if (patch.primaryColor && /^#[0-9a-f]{6}$/i.test(patch.primaryColor)) {
      next.primaryColor = patch.primaryColor;
    }
    if (patch.deliveryFee !== undefined) {
      const fee = Number(patch.deliveryFee);
      if (!Number.isFinite(fee) || fee < 0 || fee > 300) {
        throw new Error('Taxa padrão de entrega inválida.');
      }
      next.deliveryFee = Math.round(fee * 100) / 100;
    }
    if (patch.prepTimeMode !== undefined && ['auto', 'manual'].includes(patch.prepTimeMode)) {
      next.prepTimeMode = patch.prepTimeMode;
    }
    if (patch.manualPrepMinutes !== undefined) {
      const m = Math.round(Number(patch.manualPrepMinutes));
      if (!Number.isFinite(m) || m < 1 || m > 180) {
        throw new Error('Tempo médio de preparo deve estar entre 1 e 180 minutos.');
      }
      next.manualPrepMinutes = m;
    }
    if (patch.deliveryTime !== undefined) next.deliveryTime = sanitizeText(patch.deliveryTime, 40);
    if (patch.pickupTime !== undefined) next.pickupTime = sanitizeText(patch.pickupTime, 40);
    if (patch.promoText !== undefined) next.promoText = sanitizeText(patch.promoText, 120);
    if (patch.statusMode !== undefined && ['auto', 'open', 'closed'].includes(patch.statusMode)) {
      next.statusMode = patch.statusMode;
    }
    if (Array.isArray(patch.hours) && patch.hours.length === 7) {
      next.hours = patch.hours.map((h, idx) => ({
        day: sanitizeText(h.day || DEFAULT_STORE_CONFIG.hours[idx].day, 20),
        open: sanitizeText(h.open || '', 10),
        close: sanitizeText(h.close || '', 10),
        closed: Boolean(h.closed),
      }));
    }

    db.prepare(
      `UPDATE stores SET
        name = ?, since = ?, subtitle = ?, whatsapp = ?, phone_landline = ?,
        instagram = ?, facebook = ?, city = ?, address = ?, logo_url = ?, banner_url = ?,
        primary_color = ?, prep_time_mode = ?, manual_prep_minutes = ?, delivery_time = ?,
        pickup_time = ?, delivery_fee = ?, promo_text = ?, status_mode = ?, hours_json = ?,
        updated_at = ?
       WHERE id = ?`
    ).run(
      next.name,
      next.since,
      next.subtitle,
      next.whatsapp,
      next.phoneLandline,
      next.instagram,
      next.facebook,
      next.city,
      next.address,
      next.logoUrl,
      next.bannerUrl,
      next.primaryColor,
      next.prepTimeMode,
      next.manualPrepMinutes,
      next.deliveryTime,
      next.pickupTime,
      next.deliveryFee,
      next.promoText,
      next.statusMode,
      JSON.stringify(next.hours),
      nowIso(),
      storeId
    );

    logAudit({
      storeId,
      actor,
      action: 'store_config_updated',
      details: { name: next.name, prepTimeMode: next.prepTimeMode },
    });

    const updated = getStoreById(storeId);
    return buildStorePayloadWithPrep(updated, listStoreProducts(storeId));
  }

  function addStorePhoto(storeId, { url, caption }, actor) {
    if (!isSafeImageUrl(url)) throw new Error('Endereço de foto inválido.');
    const count = db
      .prepare('SELECT COUNT(*) AS cnt FROM store_photos WHERE store_id = ?')
      .get(storeId);
    const id = uid('photo');
    db.prepare(
      `INSERT INTO store_photos (id, store_id, url, caption, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, storeId, url, sanitizeText(caption || 'Foto do espaço', 80), Number(count?.cnt) || 0, nowIso());
    logAudit({ storeId, actor, action: 'store_photo_added', details: { id } });
    return mapPhotoRow(db.prepare('SELECT * FROM store_photos WHERE id = ?').get(id));
  }

  function deleteStorePhoto(storeId, photoId, actor) {
    const info = db
      .prepare('DELETE FROM store_photos WHERE id = ? AND store_id = ?')
      .run(photoId, storeId);
    if (info.changes === 0) throw new Error('Foto não encontrada.');
    logAudit({ storeId, actor, action: 'store_photo_deleted', details: { id: photoId } });
    return { ok: true };
  }

  // Categories CRUD
  function createCategory(storeId, payload, actor) {
    const label = sanitizeText(payload.label, 40);
    if (label.length < 2) throw new Error('Informe o nome da categoria.');
    const slug = slugify(payload.slug || label);
    if (!slug) throw new Error('Slug de categoria inválido.');
    const clash = db
      .prepare('SELECT id FROM categories WHERE store_id = ? AND slug = ?')
      .get(storeId, slug);
    if (clash) throw new Error('Já existe uma categoria com esse nome.');
    const maxRow = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM categories WHERE store_id = ?')
      .get(storeId);
    const id = uid('cat');
    db.prepare(
      `INSERT INTO categories (id, store_id, slug, label, sort_order, active)
       VALUES (?, ?, ?, ?, ?, 1)`
    ).run(id, storeId, slug, label, (Number(maxRow?.m) || 0) + 1);
    logAudit({ storeId, actor, action: 'category_created', details: { slug, label } });
    return mapCategoryRow(db.prepare('SELECT * FROM categories WHERE id = ?').get(id));
  }

  function updateCategory(storeId, catIdOrSlug, payload, actor) {
    const row = db
      .prepare('SELECT * FROM categories WHERE store_id = ? AND (id = ? OR slug = ?)')
      .get(storeId, catIdOrSlug, catIdOrSlug);
    if (!row) throw new Error('Categoria não encontrada.');
    const label =
      payload.label !== undefined ? sanitizeText(payload.label, 40) || row.label : row.label;
    const active = payload.active !== undefined ? boolInt(payload.active) : row.active;
    const sortOrder =
      payload.sortOrder !== undefined ? Number(payload.sortOrder) || 0 : row.sort_order;
    db.prepare('UPDATE categories SET label = ?, active = ?, sort_order = ? WHERE id = ?').run(
      label,
      active,
      sortOrder,
      row.id
    );
    logAudit({ storeId, actor, action: 'category_updated', details: { slug: row.slug, label } });
    return mapCategoryRow(db.prepare('SELECT * FROM categories WHERE id = ?').get(row.id));
  }

  function deleteCategory(storeId, catIdOrSlug, actor) {
    const row = db
      .prepare('SELECT * FROM categories WHERE store_id = ? AND (id = ? OR slug = ?)')
      .get(storeId, catIdOrSlug, catIdOrSlug);
    if (!row) throw new Error('Categoria não encontrada.');
    if (row.slug === 'destaques') throw new Error('A categoria Destaques não pode ser excluída.');
    db.prepare('DELETE FROM categories WHERE id = ?').run(row.id);
    logAudit({ storeId, actor, action: 'category_deleted', details: { slug: row.slug } });
    return { ok: true };
  }

  // Products CRUD
  function normalizeIngredients(raw) {
    let arr = [];
    if (Array.isArray(raw)) {
      arr = raw;
    } else if (typeof raw === 'string') {
      arr = raw.split(/[,\n;]+/);
    }
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      const clean = sanitizeText(item, 60);
      const key = clean.toLowerCase();
      if (!clean || seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
      if (out.length >= 30) break;
    }
    return out;
  }

  function createProduct(storeId, payload, actor) {
    const name = sanitizeText(payload.name, 80);
    if (name.length < 2) throw new Error('Informe o nome do produto.');
    const category = sanitizeText(payload.category, 60) || 'hamburgueres';
    const description = sanitizeText(payload.description || '', 280);
    const ingredients = normalizeIngredients(payload.ingredients);
    let price = null;
    if (payload.price !== null && payload.price !== undefined && payload.price !== '') {
      const num = Number(String(payload.price).replace(',', '.'));
      if (!Number.isFinite(num) || num < 0 || num > 10000) {
        throw new Error('Preço inválido.');
      }
      price = Math.round(num * 100) / 100;
    }
    const prepTimeMinutes = Math.max(
      1,
      Math.min(180, Math.round(Number(payload.prepTimeMinutes) || 15))
    );
    const imgSrc = payload.image?.src || payload.imageUrl || 'img/hero.jpg';
    if (!isSafeImageUrl(imgSrc)) throw new Error('Imagem do produto inválida.');
    const imageType = payload.image?.type === 'sprite' ? 'sprite' : 'img';
    const imagePos = sanitizeText(payload.image?.pos || '50% 50%', 30);
    const imageBg = sanitizeText(payload.image?.bg || '#1d1916', 20);

    const slugBase = slugify(name) || 'item';
    let id = `${slugBase}-${crypto.randomBytes(2).toString('hex')}`;
    while (db.prepare('SELECT id FROM products WHERE id = ?').get(id)) {
      id = `${slugBase}-${crypto.randomBytes(3).toString('hex')}`;
    }
    const maxRow = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM products WHERE store_id = ?')
      .get(storeId);
    const ts = nowIso();

    db.prepare(
      `INSERT INTO products (
        id, store_id, category_slug, name, description, ingredients_json, price,
        prep_time_minutes, image_type, image_src, image_pos, image_bg,
        featured, allow_extras, available, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      storeId,
      category,
      name,
      description,
      JSON.stringify(ingredients),
      price,
      prepTimeMinutes,
      imageType,
      imgSrc,
      imagePos,
      imageBg,
      boolInt(payload.featured),
      boolInt(payload.allowExtras !== false),
      boolInt(payload.available !== false),
      (Number(maxRow?.m) || 0) + 1,
      ts,
      ts
    );

    logAudit({ storeId, actor, action: 'product_created', details: { id, name, price } });
    return mapProductRow(db.prepare('SELECT * FROM products WHERE id = ?').get(id));
  }

  function updateProduct(storeId, productId, payload, actor) {
    const row = db
      .prepare('SELECT * FROM products WHERE id = ? AND store_id = ?')
      .get(productId, storeId);
    if (!row) throw new Error('Produto não encontrado.');

    const name = payload.name !== undefined ? sanitizeText(payload.name, 80) : row.name;
    if (name.length < 2) throw new Error('Informe o nome do produto.');
    const category =
      payload.category !== undefined
        ? sanitizeText(payload.category, 60) || row.category_slug
        : row.category_slug;
    const description =
      payload.description !== undefined
        ? sanitizeText(payload.description, 280)
        : row.description;
    const ingredientsJson =
      payload.ingredients !== undefined
        ? JSON.stringify(normalizeIngredients(payload.ingredients))
        : row.ingredients_json;

    let price = row.price;
    if (payload.price !== undefined) {
      if (payload.price === null || payload.price === '') {
        price = null;
      } else {
        const num = Number(String(payload.price).replace(',', '.'));
        if (!Number.isFinite(num) || num < 0 || num > 10000) {
          throw new Error('Preço inválido.');
        }
        price = Math.round(num * 100) / 100;
      }
    }

    const prepTimeMinutes =
      payload.prepTimeMinutes !== undefined
        ? Math.max(1, Math.min(180, Math.round(Number(payload.prepTimeMinutes) || 15)))
        : row.prep_time_minutes;

    let imageType = row.image_type;
    let imageSrc = row.image_src;
    let imagePos = row.image_pos;
    let imageBg = row.image_bg;
    if (payload.image !== undefined || payload.imageUrl !== undefined) {
      const candidateSrc =
        payload.image?.src !== undefined ? payload.image.src : payload.imageUrl;
      if (candidateSrc !== undefined && candidateSrc !== '') {
        if (!isSafeImageUrl(candidateSrc)) throw new Error('Imagem do produto inválida.');
        imageSrc = candidateSrc;
        imageType = payload.image?.type === 'sprite' ? 'sprite' : 'img';
        imagePos = sanitizeText(payload.image?.pos || '50% 50%', 30);
        imageBg = sanitizeText(payload.image?.bg || '#1d1916', 20);
      }
    }

    const featured = payload.featured !== undefined ? boolInt(payload.featured) : row.featured;
    const allowExtras =
      payload.allowExtras !== undefined ? boolInt(payload.allowExtras) : row.allow_extras;
    const available =
      payload.available !== undefined ? boolInt(payload.available) : row.available;

    db.prepare(
      `UPDATE products SET
        category_slug = ?, name = ?, description = ?, ingredients_json = ?, price = ?,
        prep_time_minutes = ?, image_type = ?, image_src = ?, image_pos = ?, image_bg = ?,
        featured = ?, allow_extras = ?, available = ?, updated_at = ?
       WHERE id = ? AND store_id = ?`
    ).run(
      category,
      name,
      description,
      ingredientsJson,
      price,
      prepTimeMinutes,
      imageType,
      imageSrc,
      imagePos,
      imageBg,
      featured,
      allowExtras,
      available,
      nowIso(),
      productId,
      storeId
    );

    logAudit({
      storeId,
      actor,
      action: 'product_updated',
      details: { id: productId, name, available: Boolean(available) },
    });
    return mapProductRow(db.prepare('SELECT * FROM products WHERE id = ?').get(productId));
  }

  function deleteProduct(storeId, productId, actor) {
    const info = db
      .prepare('DELETE FROM products WHERE id = ? AND store_id = ?')
      .run(productId, storeId);
    if (info.changes === 0) throw new Error('Produto não encontrado.');
    logAudit({ storeId, actor, action: 'product_deleted', details: { id: productId } });
    return { ok: true };
  }

  // Addons CRUD
  function createAddon(storeId, payload, actor) {
    const name = sanitizeText(payload.name, 60);
    if (name.length < 2) throw new Error('Informe o nome do adicional.');
    const price = Number(String(payload.price ?? 0).replace(',', '.'));
    if (!Number.isFinite(price) || price < 0 || price > 500) {
      throw new Error('Preço do adicional inválido.');
    }
    const maxRow = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM addons WHERE store_id = ?')
      .get(storeId);
    const id = `${slugify(name) || 'adicional'}-${crypto.randomBytes(2).toString('hex')}`;
    db.prepare(
      `INSERT INTO addons (id, store_id, name, price, available, sort_order)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, storeId, name, Math.round(price * 100) / 100, 1, (Number(maxRow?.m) || 0) + 1);
    logAudit({ storeId, actor, action: 'addon_created', details: { id, name } });
    return mapAddonRow(db.prepare('SELECT * FROM addons WHERE id = ?').get(id));
  }

  function updateAddon(storeId, addonId, payload, actor) {
    const row = db
      .prepare('SELECT * FROM addons WHERE id = ? AND store_id = ?')
      .get(addonId, storeId);
    if (!row) throw new Error('Adicional não encontrado.');
    const name = payload.name !== undefined ? sanitizeText(payload.name, 60) || row.name : row.name;
    let price = row.price;
    if (payload.price !== undefined) {
      const p = Number(String(payload.price).replace(',', '.'));
      if (!Number.isFinite(p) || p < 0 || p > 500) throw new Error('Preço inválido.');
      price = Math.round(p * 100) / 100;
    }
    const available = payload.available !== undefined ? boolInt(payload.available) : row.available;
    db.prepare('UPDATE addons SET name = ?, price = ?, available = ? WHERE id = ?').run(
      name,
      price,
      available,
      addonId
    );
    logAudit({ storeId, actor, action: 'addon_updated', details: { id: addonId, name } });
    return mapAddonRow(db.prepare('SELECT * FROM addons WHERE id = ?').get(addonId));
  }

  function deleteAddon(storeId, addonId, actor) {
    const info = db
      .prepare('DELETE FROM addons WHERE id = ? AND store_id = ?')
      .run(addonId, storeId);
    if (info.changes === 0) throw new Error('Adicional não encontrado.');
    logAudit({ storeId, actor, action: 'addon_deleted', details: { id: addonId } });
    return { ok: true };
  }

  // Delivery Zones CRUD
  function createZone(storeId, payload, actor) {
    const name = sanitizeText(payload.name, 80);
    if (name.length < 2) throw new Error('Informe o nome da região.');
    const fee = Number(String(payload.fee ?? 0).replace(',', '.'));
    if (!Number.isFinite(fee) || fee < 0 || fee > 300) {
      throw new Error('Valor de frete inválido.');
    }
    const extraMinutes = Math.max(0, Math.min(180, Math.round(Number(payload.extraMinutes) || 0)));
    const neighborhoods = sanitizeText(payload.neighborhoods || '', 220);
    const id = `${slugify(name) || 'zona'}-${crypto.randomBytes(2).toString('hex')}`;
    const maxRow = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM delivery_zones WHERE store_id = ?')
      .get(storeId);
    db.prepare(
      `INSERT INTO delivery_zones (id, store_id, name, neighborhoods, fee, extra_minutes, active, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      storeId,
      name,
      neighborhoods,
      Math.round(fee * 100) / 100,
      extraMinutes,
      boolInt(payload.active !== false),
      (Number(maxRow?.m) || 0) + 1
    );
    logAudit({ storeId, actor, action: 'zone_created', details: { id, name, fee } });
    return mapZoneRow(db.prepare('SELECT * FROM delivery_zones WHERE id = ?').get(id));
  }

  function updateZone(storeId, zoneId, payload, actor) {
    const row = db
      .prepare('SELECT * FROM delivery_zones WHERE id = ? AND store_id = ?')
      .get(zoneId, storeId);
    if (!row) throw new Error('Região não encontrada.');
    const name = payload.name !== undefined ? sanitizeText(payload.name, 80) || row.name : row.name;
    const neighborhoods =
      payload.neighborhoods !== undefined
        ? sanitizeText(payload.neighborhoods, 220)
        : row.neighborhoods;
    let fee = row.fee;
    if (payload.fee !== undefined) {
      const parsed = Number(String(payload.fee).replace(',', '.'));
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 300) {
        throw new Error('Valor de frete inválido.');
      }
      fee = Math.round(parsed * 100) / 100;
    }
    const extraMinutes =
      payload.extraMinutes !== undefined
        ? Math.max(0, Math.min(180, Math.round(Number(payload.extraMinutes) || 0)))
        : row.extra_minutes;
    const active = payload.active !== undefined ? boolInt(payload.active) : row.active;

    db.prepare(
      `UPDATE delivery_zones SET name = ?, neighborhoods = ?, fee = ?, extra_minutes = ?, active = ?
       WHERE id = ? AND store_id = ?`
    ).run(name, neighborhoods, fee, extraMinutes, active, zoneId, storeId);
    logAudit({ storeId, actor, action: 'zone_updated', details: { id: zoneId, name, fee } });
    return mapZoneRow(db.prepare('SELECT * FROM delivery_zones WHERE id = ?').get(zoneId));
  }

  function deleteZone(storeId, zoneId, actor) {
    const info = db
      .prepare('DELETE FROM delivery_zones WHERE id = ? AND store_id = ?')
      .run(zoneId, storeId);
    if (info.changes === 0) throw new Error('Região não encontrada.');
    logAudit({ storeId, actor, action: 'zone_deleted', details: { id: zoneId } });
    return { ok: true };
  }

  // Orders
  function hydrateOrders(storeId, rows) {
    if (!rows || rows.length === 0) return [];
    const store = getStoreById(storeId);
    const products = listStoreProducts(storeId);
    const cfg = buildStorePayloadWithPrep(store, products);
    const getItemsStmt = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC');
    const getHistStmt = db.prepare(
      'SELECT * FROM order_status_history WHERE order_id = ? ORDER BY id ASC'
    );
    return rows.map((row) =>
      mapOrderRow(row, getItemsStmt.all(row.id), getHistStmt.all(row.id), cfg)
    );
  }

  function listOrders(storeId, { phone, status, from, to } = {}) {
    const clauses = ['store_id = ?'];
    const params = [storeId];
    if (phone) {
      const norm = normalizeBrPhone(phone);
      clauses.push('customer_phone = ?');
      params.push(norm);
    }
    if (status && VALID_STATUSES.includes(status)) {
      clauses.push('status = ?');
      params.push(status);
    }
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(String(from))) {
      clauses.push('substr(created_at, 1, 10) >= ?');
      params.push(String(from));
    }
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(String(to))) {
      clauses.push('substr(created_at, 1, 10) <= ?');
      params.push(String(to));
    }
    const rows = db
      .prepare(`SELECT * FROM orders WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC`)
      .all(...params);
    return hydrateOrders(storeId, rows);
  }

  function getOrderById(storeId, orderId) {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ? AND store_id = ?')
      .get(orderId, storeId);
    if (!row) return null;
    return hydrateOrders(storeId, [row])[0];
  }

  function createOrder(storeId, payload, actor) {
    const store = getStoreById(storeId);
    if (!store) throw new Error('Estabelecimento não encontrado.');
    const products = listStoreProducts(storeId);
    const addons = listStoreAddons(storeId);
    const zones = listStoreZones(storeId);
    const cfg = buildStorePayloadWithPrep(store, products);

    return transaction(() => {
      const maxRow = db
        .prepare('SELECT COALESCE(MAX(order_number), 1000) AS m FROM orders WHERE store_id = ?')
        .get(storeId);
      const nextNum = (Number(maxRow?.m) || 1000) + 1;
      const order = buildOrderRecord(payload, cfg, products, addons, zones, nextNum);
      order.code = `#${storePrefixFromSlug(store.slug)}-${nextNum}`;

      // Keep customer user record linked by phone if exists
      let customerUserId = actor?.role === 'customer' ? actor.id : null;
      if (!customerUserId) {
        const cust = db
          .prepare(`SELECT id FROM users WHERE role = 'customer' AND phone = ?`)
          .get(order.customer.phone);
        if (cust) {
          customerUserId = cust.id;
        }
      }

      db.prepare(
        `INSERT INTO orders (
          id, store_id, order_number, code, customer_user_id, customer_name, customer_phone,
          delivery_mode, delivery_zone_id, delivery_zone_name, address, payment_method,
          change_for, subtotal, delivery_fee, total, has_consult_items, status,
          eta_minutes, store_note, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        order.id,
        storeId,
        order.orderNumber,
        order.code,
        customerUserId,
        order.customer.name,
        order.customer.phone,
        order.deliveryMode,
        order.deliveryZoneId,
        order.deliveryZoneName,
        order.address,
        order.paymentMethod,
        order.changeFor,
        order.subtotal,
        order.deliveryFee,
        order.total,
        boolInt(order.hasConsultItems),
        'novo',
        '',
        '',
        order.createdAt,
        order.updatedAt
      );

      const insItem = db.prepare(
        `INSERT INTO order_items (
          order_id, product_id, product_name, qty, base_price, unit_price, line_total,
          extras_json, removed_ingredients_json, notes, image_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const it of order.items) {
        insItem.run(
          order.id,
          it.id,
          it.name,
          it.qty,
          it.basePrice === null || it.basePrice === undefined ? null : Number(it.basePrice),
          it.unitPrice === null || it.unitPrice === undefined ? null : Number(it.unitPrice),
          Number(it.lineTotal) || 0,
          JSON.stringify(it.extras || []),
          JSON.stringify(it.removedIngredients || []),
          it.notes || '',
          JSON.stringify(it.image || {})
        );
      }

      db.prepare(
        `INSERT INTO order_status_history (order_id, from_status, to_status, actor_role, note, changed_at)
         VALUES (?, NULL, 'novo', ?, 'Pedido criado', ?)`
      ).run(order.id, actor?.role || 'customer', order.createdAt);

      logAudit({
        storeId,
        actor: actor || { role: 'customer' },
        action: 'order_created',
        details: { orderId: order.id, code: order.code, total: order.total },
      });

      return getOrderById(storeId, order.id);
    });
  }

  function editOrder(storeId, orderId, payload, actor) {
    const existingRow = db
      .prepare('SELECT * FROM orders WHERE id = ? AND store_id = ?')
      .get(orderId, storeId);
    if (!existingRow) {
      throw Object.assign(new Error('Pedido não encontrado.'), { status: 404 });
    }
    if (actor?.role === 'customer' && existingRow.status !== 'novo') {
      throw Object.assign(
        new Error('Pedido já está em andamento e não pode mais ser editado.'),
        { status: 409 }
      );
    }

    const store = getStoreById(storeId);
    const products = listStoreProducts(storeId);
    const addons = listStoreAddons(storeId);
    const zones = listStoreZones(storeId);
    const cfg = buildStorePayloadWithPrep(store, products);

    const existingItems = db
      .prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
      .all(orderId)
      .map((it) => ({
        id: it.product_id,
        qty: it.qty,
        extraIds: safeJsonParse(it.extras_json, []).map((e) => e.id),
        removedIngredients: safeJsonParse(it.removed_ingredients_json, []),
        notes: it.notes || '',
      }));

    const mergedInput = {
      customer: {
        name: payload.customer?.name || existingRow.customer_name,
        phone: payload.customer?.phone || existingRow.customer_phone,
      },
      deliveryMode: payload.deliveryMode || existingRow.delivery_mode,
      deliveryZoneId:
        payload.deliveryZoneId !== undefined
          ? payload.deliveryZoneId
          : existingRow.delivery_zone_id,
      address: payload.address !== undefined ? payload.address : existingRow.address,
      paymentMethod: payload.paymentMethod || existingRow.payment_method,
      changeFor: payload.changeFor !== undefined ? payload.changeFor : existingRow.change_for,
      items: Array.isArray(payload.items) && payload.items.length > 0 ? payload.items : existingItems,
    };

    return transaction(() => {
      const rebuilt = buildOrderRecord(
        mergedInput,
        cfg,
        products,
        addons,
        zones,
        existingRow.order_number
      );
      const ts = nowIso();

      db.prepare(
        `UPDATE orders SET
          customer_name = ?, delivery_mode = ?, delivery_zone_id = ?, delivery_zone_name = ?,
          address = ?, payment_method = ?, change_for = ?, subtotal = ?, delivery_fee = ?,
          total = ?, has_consult_items = ?, updated_at = ?
         WHERE id = ? AND store_id = ?`
      ).run(
        rebuilt.customer.name,
        rebuilt.deliveryMode,
        rebuilt.deliveryZoneId,
        rebuilt.deliveryZoneName,
        rebuilt.address,
        rebuilt.paymentMethod,
        rebuilt.changeFor,
        rebuilt.subtotal,
        rebuilt.deliveryFee,
        rebuilt.total,
        boolInt(rebuilt.hasConsultItems),
        ts,
        orderId,
        storeId
      );

      db.prepare('DELETE FROM order_items WHERE order_id = ?').run(orderId);
      const insItem = db.prepare(
        `INSERT INTO order_items (
          order_id, product_id, product_name, qty, base_price, unit_price, line_total,
          extras_json, removed_ingredients_json, notes, image_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const it of rebuilt.items) {
        insItem.run(
          orderId,
          it.id,
          it.name,
          it.qty,
          it.basePrice === null || it.basePrice === undefined ? null : Number(it.basePrice),
          it.unitPrice === null || it.unitPrice === undefined ? null : Number(it.unitPrice),
          Number(it.lineTotal) || 0,
          JSON.stringify(it.extras || []),
          JSON.stringify(it.removedIngredients || []),
          it.notes || '',
          JSON.stringify(it.image || {})
        );
      }

      db.prepare(
        `INSERT INTO order_status_history (order_id, from_status, to_status, actor_role, note, changed_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        orderId,
        existingRow.status,
        existingRow.status,
        actor?.role || 'customer',
        actor?.role === 'customer' ? 'Pedido editado pelo cliente' : 'Pedido editado pela loja',
        ts
      );

      logAudit({
        storeId,
        actor,
        action: 'order_edited',
        details: { orderId, code: existingRow.code, total: rebuilt.total },
      });

      return getOrderById(storeId, orderId);
    });
  }

  function updateOrderStatus(storeId, orderId, patch, actor) {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ? AND store_id = ?')
      .get(orderId, storeId);
    if (!row) throw Object.assign(new Error('Pedido não encontrado.'), { status: 404 });

    let nextStatus = row.status;
    if (patch.status !== undefined) {
      if (!VALID_STATUSES.includes(patch.status)) {
        throw Object.assign(new Error('Status inválido.'), { status: 400 });
      }
      if (actor?.role === 'customer') {
        if (patch.status !== 'cancelado' || row.status !== 'novo') {
          throw Object.assign(
            new Error('Cliente só pode cancelar pedidos que ainda estão aguardando confirmação.'),
            { status: 403 }
          );
        }
      }
      nextStatus = patch.status;
    }

    const nextEta =
      actor?.role !== 'customer' && patch.etaMinutes !== undefined
        ? sanitizeText(patch.etaMinutes, 20)
        : row.eta_minutes;
    const nextNote =
      actor?.role !== 'customer' && patch.storeNote !== undefined
        ? sanitizeText(patch.storeNote, 180)
        : row.store_note;
    const ts = nowIso();

    transaction(() => {
      db.prepare(
        'UPDATE orders SET status = ?, eta_minutes = ?, store_note = ?, updated_at = ? WHERE id = ? AND store_id = ?'
      ).run(nextStatus, nextEta, nextNote, ts, orderId, storeId);

      if (nextStatus !== row.status) {
        db.prepare(
          `INSERT INTO order_status_history (order_id, from_status, to_status, actor_role, note, changed_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(
          orderId,
          row.status,
          nextStatus,
          actor?.role || 'store_owner',
          nextNote || `Status alterado para ${ORDER_STATUSES[nextStatus]?.label || nextStatus}`,
          ts
        );
      }

      logAudit({
        storeId,
        actor,
        action: 'order_status_updated',
        details: { orderId, code: row.code, from: row.status, to: nextStatus },
      });
    });

    return getOrderById(storeId, orderId);
  }

  function deleteOrder(storeId, orderId, actor) {
    const row = db
      .prepare('SELECT id, code FROM orders WHERE id = ? AND store_id = ?')
      .get(orderId, storeId);
    if (!row) throw Object.assign(new Error('Pedido não encontrado.'), { status: 404 });
    db.prepare('DELETE FROM orders WHERE id = ? AND store_id = ?').run(orderId, storeId);
    logAudit({ storeId, actor, action: 'order_deleted', details: { orderId, code: row.code } });
    return { ok: true };
  }

  // Customers directory for a store (fast indexed lookup by phone or name)
  function listStoreCustomers(storeId, query = '') {
    const q = String(query || '').trim().toLowerCase();
    const qDigits = normalizeBrPhone(q);
    const rows = db
      .prepare(
        `SELECT
           customer_phone AS phone,
           (SELECT o2.customer_name FROM orders o2 WHERE o2.store_id = o.store_id AND o2.customer_phone = o.customer_phone ORDER BY o2.created_at DESC LIMIT 1) AS name,
           (SELECT o2.address FROM orders o2 WHERE o2.store_id = o.store_id AND o2.customer_phone = o.customer_phone AND o2.address != '' ORDER BY o2.created_at DESC LIMIT 1) AS last_address,
           (SELECT o2.delivery_zone_name FROM orders o2 WHERE o2.store_id = o.store_id AND o2.customer_phone = o.customer_phone AND o2.delivery_zone_name != '' ORDER BY o2.created_at DESC LIMIT 1) AS last_zone,
           (SELECT o2.code FROM orders o2 WHERE o2.store_id = o.store_id AND o2.customer_phone = o.customer_phone ORDER BY o2.created_at DESC LIMIT 1) AS last_order_code,
           COUNT(*) AS order_count,
           SUM(CASE WHEN status = 'concluido' THEN 1 ELSE 0 END) AS completed_count,
           SUM(CASE WHEN status != 'cancelado' THEN total ELSE 0 END) AS total_spent,
           MAX(created_at) AS last_order_at
         FROM orders o
         WHERE store_id = ?
         GROUP BY customer_phone
         ORDER BY last_order_at DESC`
      )
      .all(storeId);
    const mapped = rows.map((r) => ({
      phone: r.phone,
      name: r.name || 'Cliente',
      lastAddress: r.last_address || '',
      lastZone: r.last_zone || '',
      lastOrderCode: r.last_order_code || '',
      orderCount: Number(r.order_count) || 0,
      completedCount: Number(r.completed_count) || 0,
      totalSpent: Math.round((Number(r.total_spent) || 0) * 100) / 100,
      lastOrderAt: r.last_order_at,
    }));
    if (!q) return mapped;
    return mapped.filter((c) => {
      const nameMatch = c.name.toLowerCase().includes(q);
      const addrMatch = c.lastAddress.toLowerCase().includes(q);
      const phoneMatch = qDigits ? normalizeBrPhone(c.phone).includes(qDigits) : c.phone.includes(q);
      return nameMatch || addrMatch || phoneMatch;
    });
  }

  function getStoreAnalytics(storeId, { from, to } = {}) {
    const clauses = ['store_id = ?'];
    const params = [storeId];
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(String(from))) {
      clauses.push('substr(created_at, 1, 10) >= ?');
      params.push(String(from));
    }
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(String(to))) {
      clauses.push('substr(created_at, 1, 10) <= ?');
      params.push(String(to));
    }
    const whereSql = clauses.join(' AND ');

    const summary = db
      .prepare(
        `SELECT
           COUNT(*) AS total_orders,
           SUM(CASE WHEN status = 'concluido' THEN 1 ELSE 0 END) AS completed_orders,
           SUM(CASE WHEN status IN ('novo','confirmado','preparando','saiu') THEN 1 ELSE 0 END) AS active_orders,
           SUM(CASE WHEN status = 'cancelado' THEN 1 ELSE 0 END) AS cancelled_orders,
           SUM(CASE WHEN status != 'cancelado' THEN 1 ELSE 0 END) AS valid_orders,
           SUM(CASE WHEN status != 'cancelado' THEN total ELSE 0 END) AS revenue,
           SUM(CASE WHEN status != 'cancelado' THEN delivery_fee ELSE 0 END) AS delivery_fees
         FROM orders
         WHERE ${whereSql}`
      )
      .get(...params);

    const totalOrders = Number(summary?.total_orders) || 0;
    const validOrders = Number(summary?.valid_orders) || 0;
    const revenue = Math.round((Number(summary?.revenue) || 0) * 100) / 100;
    const deliveryFees = Math.round((Number(summary?.delivery_fees) || 0) * 100) / 100;
    const averageTicket = validOrders > 0 ? Math.round((revenue / validOrders) * 100) / 100 : 0;

    const byPayment = db
      .prepare(
        `SELECT payment_method AS method, COUNT(*) AS count, SUM(total) AS total
         FROM orders
         WHERE ${whereSql} AND status != 'cancelado'
         GROUP BY payment_method
         ORDER BY total DESC`
      )
      .all(...params)
      .map((r) => ({
        method: r.method || 'outro',
        count: Number(r.count) || 0,
        total: Math.round((Number(r.total) || 0) * 100) / 100,
      }));

    const byDeliveryMode = db
      .prepare(
        `SELECT delivery_mode AS mode, COUNT(*) AS count, SUM(total) AS total
         FROM orders
         WHERE ${whereSql} AND status != 'cancelado'
         GROUP BY delivery_mode`
      )
      .all(...params)
      .map((r) => ({
        mode: r.mode || 'entrega',
        count: Number(r.count) || 0,
        total: Math.round((Number(r.total) || 0) * 100) / 100,
      }));

    const topItems = db
      .prepare(
        `SELECT oi.product_name AS name, SUM(oi.qty) AS qty, SUM(oi.line_total) AS total
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE ${clauses.map((c) => c.replace(/^store_id/, 'o.store_id').replace(/created_at/g, 'o.created_at')).join(' AND ')}
           AND o.status != 'cancelado'
         GROUP BY oi.product_name
         ORDER BY qty DESC, total DESC
         LIMIT 10`
      )
      .all(...params)
      .map((r) => ({
        name: r.name,
        qty: Number(r.qty) || 0,
        total: Math.round((Number(r.total) || 0) * 100) / 100,
      }));

    const daily = db
      .prepare(
        `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS orders, SUM(total) AS revenue
         FROM orders
         WHERE ${whereSql} AND status != 'cancelado'
         GROUP BY substr(created_at, 1, 10)
         ORDER BY day DESC
         LIMIT 14`
      )
      .all(...params)
      .map((r) => ({
        day: r.day,
        orders: Number(r.orders) || 0,
        revenue: Math.round((Number(r.revenue) || 0) * 100) / 100,
      }));

    return {
      totalOrders,
      completedOrders: Number(summary?.completed_orders) || 0,
      activeOrders: Number(summary?.active_orders) || 0,
      cancelledOrders: Number(summary?.cancelled_orders) || 0,
      revenue,
      deliveryFees,
      averageTicket,
      byPayment,
      byDeliveryMode,
      topItems,
      daily,
    };
  }

  // Chat Messages
  function listMessageThreads(storeId) {
    const rows = db
      .prepare(
        `SELECT
           m.customer_phone,
           MAX(m.customer_name) AS customer_name,
           COUNT(*) AS message_count,
           SUM(CASE WHEN m.sender_role = 'customer' AND m.read_by_store = 0 THEN 1 ELSE 0 END) AS unread_count,
           MAX(m.created_at) AS last_at,
           (SELECT body FROM messages m2 WHERE m2.store_id = m.store_id AND m2.customer_phone = m.customer_phone ORDER BY m2.created_at DESC LIMIT 1) AS last_body,
           (SELECT sender_role FROM messages m3 WHERE m3.store_id = m.store_id AND m3.customer_phone = m.customer_phone ORDER BY m3.created_at DESC LIMIT 1) AS last_sender_role
         FROM messages m
         WHERE m.store_id = ?
         GROUP BY m.customer_phone
         ORDER BY last_at DESC`
      )
      .all(storeId);
    return rows.map((r) => ({
      customerPhone: r.customer_phone,
      customerName: r.customer_name || 'Cliente',
      messageCount: Number(r.message_count) || 0,
      unreadCount: Number(r.unread_count) || 0,
      lastAt: r.last_at,
      lastBody: r.last_body || '',
      lastSenderRole: r.last_sender_role || 'customer',
    }));
  }

  function listMessages(storeId, customerPhone) {
    const norm = normalizeBrPhone(customerPhone);
    if (!norm) return [];
    const rows = db
      .prepare(
        `SELECT * FROM messages
         WHERE store_id = ? AND customer_phone = ?
         ORDER BY created_at ASC`
      )
      .all(storeId, norm);
    return rows.map((r) => ({
      id: r.id,
      storeId: r.store_id,
      customerPhone: r.customer_phone,
      customerName: r.customer_name,
      orderId: r.order_id || null,
      senderRole: r.sender_role,
      senderName: r.sender_name,
      body: r.body,
      readByStore: Boolean(r.read_by_store),
      readByCustomer: Boolean(r.read_by_customer),
      createdAt: r.created_at,
    }));
  }

  function sendMessage(storeId, { customerPhone, customerName, orderId, senderRole, senderName, body }) {
    const norm = normalizeBrPhone(customerPhone);
    if (norm.length < 10 || norm.length > 11) {
      throw new Error('Telefone do cliente inválido para envio de mensagem.');
    }
    const cleanBody = sanitizeText(body, 600);
    if (!cleanBody) throw new Error('Escreva uma mensagem antes de enviar.');
    if (!['customer', 'store_owner', 'platform_admin'].includes(senderRole)) {
      throw new Error('Remetente inválido.');
    }
    const validOrderId =
      orderId && db.prepare('SELECT id FROM orders WHERE id = ? AND store_id = ?').get(orderId, storeId)
        ? orderId
        : null;

    const id = uid('msg');
    const ts = nowIso();
    const readByStore = senderRole !== 'customer' ? 1 : 0;
    const readByCustomer = senderRole === 'customer' ? 1 : 0;

    db.prepare(
      `INSERT INTO messages (
        id, store_id, customer_phone, customer_name, order_id, sender_role,
        sender_name, body, read_by_store, read_by_customer, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      storeId,
      norm,
      sanitizeText(customerName || 'Cliente', 80),
      validOrderId,
      senderRole,
      sanitizeText(senderName || (senderRole === 'customer' ? 'Cliente' : 'Loja'), 80),
      cleanBody,
      readByStore,
      readByCustomer,
      ts
    );

    const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
    return {
      id: row.id,
      storeId: row.store_id,
      customerPhone: row.customer_phone,
      customerName: row.customer_name,
      orderId: row.order_id || null,
      senderRole: row.sender_role,
      senderName: row.sender_name,
      body: row.body,
      readByStore: Boolean(row.read_by_store),
      readByCustomer: Boolean(row.read_by_customer),
      createdAt: row.created_at,
    };
  }

  function markMessagesRead(storeId, customerPhone, readerRole) {
    const norm = normalizeBrPhone(customerPhone);
    if (!norm) return { ok: true };
    if (readerRole === 'customer') {
      db.prepare(
        `UPDATE messages SET read_by_customer = 1 WHERE store_id = ? AND customer_phone = ?`
      ).run(storeId, norm);
    } else {
      db.prepare(
        `UPDATE messages SET read_by_store = 1 WHERE store_id = ? AND customer_phone = ?`
      ).run(storeId, norm);
    }
    return { ok: true };
  }

  function getUnreadCountForCustomer(storeId, customerPhone) {
    const norm = normalizeBrPhone(customerPhone);
    if (!norm) return 0;
    const row = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM messages
         WHERE store_id = ? AND customer_phone = ? AND sender_role != 'customer' AND read_by_customer = 0`
      )
      .get(storeId, norm);
    return Number(row?.cnt) || 0;
  }

  function getUnreadCountForStore(storeId) {
    const row = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM messages
         WHERE store_id = ? AND sender_role = 'customer' AND read_by_store = 0`
      )
      .get(storeId);
    return Number(row?.cnt) || 0;
  }

  function getPlatformOverview() {
    const stores = listStores({ includeInactive: true });
    const ordersAgg = db
      .prepare(
        `SELECT
           COUNT(*) AS total_orders,
           SUM(CASE WHEN status = 'novo' THEN 1 ELSE 0 END) AS new_orders,
           SUM(CASE WHEN status != 'cancelado' THEN total ELSE 0 END) AS total_revenue
         FROM orders`
      )
      .get();
    const usersAgg = db
      .prepare(
        `SELECT
           SUM(CASE WHEN role = 'platform_admin' THEN 1 ELSE 0 END) AS admins,
           SUM(CASE WHEN role = 'store_owner' THEN 1 ELSE 0 END) AS store_owners,
           SUM(CASE WHEN role = 'customer' THEN 1 ELSE 0 END) AS customers
         FROM users`
      )
      .get();
    const msgAgg = db.prepare('SELECT COUNT(*) AS total_messages FROM messages').get();
    return {
      totalStores: stores.length,
      activeStores: stores.filter((s) => s.active).length,
      totalOrders: Number(ordersAgg?.total_orders) || 0,
      newOrders: Number(ordersAgg?.new_orders) || 0,
      totalRevenue: Math.round((Number(ordersAgg?.total_revenue) || 0) * 100) / 100,
      users: {
        admins: Number(usersAgg?.admins) || 0,
        storeOwners: Number(usersAgg?.store_owners) || 0,
        customers: Number(usersAgg?.customers) || 0,
      },
      totalMessages: Number(msgAgg?.total_messages) || 0,
      stores,
    };
  }

  function listAuditLogs(limit = 50) {
    const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));
    const rows = db
      .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?')
      .all(safeLimit);
    return rows.map((r) => ({
      id: r.id,
      storeId: r.store_id || null,
      actorUserId: r.actor_user_id || null,
      actorRole: r.actor_role,
      action: r.action,
      details: safeJsonParse(r.details_json, {}),
      createdAt: r.created_at,
    }));
  }

  // Initialize database on startup
  initSchema();
  seedDefaultIfNeeded();
  migrateLegacyOrdersIfNeeded();

  return {
    dbPath: resolvedDbPath,
    hashPassword,
    verifyPassword,
    authenticateStaff,
    upsertCustomerAndLogin,
    createDemoSessionForRole,
    getSessionUser,
    deleteSession,
    updateUserProfile,
    listUsers,
    createStaffUser,
    listStores,
    getStoreBySlug,
    getStoreById,
    createStore,
    updateStoreMeta,
    getPlatformOverview,
    listAuditLogs,
    getStoreBootstrap,
    updateStoreConfig,
    addStorePhoto,
    deleteStorePhoto,
    listStoreCategories,
    createCategory,
    updateCategory,
    deleteCategory,
    listStoreProducts,
    createProduct,
    updateProduct,
    deleteProduct,
    listStoreAddons,
    createAddon,
    updateAddon,
    deleteAddon,
    listStoreZones,
    createZone,
    updateZone,
    deleteZone,
    listOrders,
    getOrderById,
    createOrder,
    editOrder,
    updateOrderStatus,
    deleteOrder,
    listStoreCustomers,
    getStoreAnalytics,
    listMessageThreads,
    listMessages,
    sendMessage,
    markMessagesRead,
    getUnreadCountForCustomer,
    getUnreadCountForStore,
    close: () => db.close(),
  };
}

module.exports = { createDatabase, hashPassword, verifyPassword };
