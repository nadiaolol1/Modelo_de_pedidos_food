const crypto = require('crypto');
const { createSupabaseAdminClient } = require('./supabase-client.js');
const {
  sha256Hex,
  generateSignedToken,
  verifySignedToken,
  hashPassword,
  verifyPassword,
} = require('./security.js');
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

const VALID_STATUSES = Object.keys(ORDER_STATUSES);
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;

function uid(prefix) {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

function nowIso() {
  return new Date().toISOString();
}

function storePrefixFromSlug(slug) {
  if (slug === 'lu-burguers') return 'LB';
  const parts = String(slug || 'st').split('-').filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(slug || 'ST').replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || 'ST';
}

function must(res, fallbackMsg = 'Erro ao acessar banco de dados.') {
  if (res.error) {
    throw Object.assign(new Error(fallbackMsg), { status: 400 });
  }
  return res.data;
}

function mapStore(r) {
  if (!r) return null;
  const hours = Array.isArray(r.hours_json) && r.hours_json.length === 7
    ? r.hours_json
    : DEFAULT_STORE_CONFIG.hours;
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    since: r.since,
    subtitle: r.subtitle,
    whatsapp: r.whatsapp,
    phoneLandline: r.phone_landline,
    instagram: r.instagram,
    facebook: r.facebook,
    city: r.city,
    address: r.address,
    logoUrl: r.logo_url,
    bannerUrl: r.banner_url,
    primaryColor: r.primary_color,
    rating: r.rating,
    reviewCount: r.review_count,
    prepTimeMode: r.prep_time_mode,
    manualPrepMinutes: r.manual_prep_minutes,
    deliveryTime: r.delivery_time,
    pickupTime: r.pickup_time,
    deliveryFee: Number(r.delivery_fee) || 0,
    promoText: r.promo_text,
    statusMode: r.status_mode,
    hours,
    plan: r.plan,
    active: Boolean(r.active),
    activeUnitId: 'principal',
    units: [{ id: 'principal', name: r.city || r.name, city: r.city || r.name, address: r.address || r.city || r.name }],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapUser(r) {
  if (!r) return null;
  return {
    id: r.id,
    role: r.role,
    storeId: r.store_id || null,
    name: r.name,
    email: r.email || null,
    phone: r.phone || '',
    defaultAddress: r.default_address || '',
    defaultZoneId: r.default_zone_id || '',
    active: Boolean(r.active),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapProduct(r) {
  return {
    id: r.id,
    storeId: r.store_id,
    category: r.category_slug,
    name: r.name,
    description: r.description,
    ingredients: Array.isArray(r.ingredients_json) ? r.ingredients_json : [],
    price: r.price === null || r.price === undefined ? null : Number(r.price),
    prepTimeMinutes: Number(r.prep_time_minutes) || 15,
    image: {
      type: r.image_type || 'img',
      src: r.image_src || 'img/hero.jpg',
      pos: r.image_pos || '50% 50%',
      bg: r.image_bg || '#1d1916',
    },
    featured: Boolean(r.featured),
    allowExtras: Boolean(r.allow_extras),
    available: Boolean(r.available),
    sortOrder: r.sort_order,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapZone(r) {
  return {
    id: r.id,
    storeId: r.store_id,
    name: r.name,
    neighborhoods: r.neighborhoods || '',
    fee: Number(r.fee) || 0,
    extraMinutes: Number(r.extra_minutes) || 0,
    active: Boolean(r.active),
    sortOrder: r.sort_order,
  };
}

function mapPhoto(r) {
  return {
    id: r.id,
    storeId: r.store_id,
    url: r.url,
    caption: r.caption || '',
    sortOrder: r.sort_order,
    createdAt: r.created_at,
  };
}

function mapCategory(r) {
  return {
    id: r.slug,
    dbId: r.id,
    storeId: r.store_id,
    slug: r.slug,
    label: r.label,
    sortOrder: r.sort_order,
    active: Boolean(r.active),
  };
}

function mapAddon(r) {
  return {
    id: r.id,
    storeId: r.store_id,
    name: r.name,
    price: Number(r.price) || 0,
    available: Boolean(r.available),
    sortOrder: r.sort_order,
  };
}

function buildStoreWithPrep(store, products) {
  const prepStats = computeStorePrepStats(products, store);
  return {
    ...store,
    avgPrepMinutes: prepStats.avgPrepMinutes,
    effectivePrepMinutes: prepStats.effectivePrepMinutes,
    computedDeliveryTime: prepStats.deliveryTimeLabel,
    computedPickupTime: prepStats.pickupTimeLabel,
    deliveryTime: store.prepTimeMode === 'auto' ? prepStats.deliveryTimeLabel : store.deliveryTime,
    pickupTime: store.prepTimeMode === 'auto' ? prepStats.pickupTimeLabel : store.pickupTime,
  };
}

function normalizeIngredients(raw) {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[,\n;]+/);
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

async function createSupabaseDatabase({ sessionSecret } = {}) {
  const supabase = createSupabaseAdminClient();
  const hmacSecret = sessionSecret || process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

  const STORE_TTL_MS = 20_000;
  const SESSION_TTL_CACHE_MS = 10_000;
  const SESSION_CACHE_MAX = 200;

  const storeBySlugCache = new Map();
  const storeByIdCache = new Map();
  const bootstrapBySlugCache = new Map();
  let publicStoresCache = { value: null, expiresAt: 0 };
  const sessionCache = new Map();

  function invalidateStoreCache() {
    storeBySlugCache.clear();
    storeByIdCache.clear();
    bootstrapBySlugCache.clear();
    publicStoresCache = { value: null, expiresAt: 0 };
  }

  function invalidateSessionCache(tokenHash) {
    if (tokenHash) sessionCache.delete(tokenHash);
    else sessionCache.clear();
  }

  function cloneBootstrap(entry) {
    if (!entry) return null;
    return {
      ...entry,
      store: { ...entry.store },
      categories: entry.categories,
      products: entry.products,
      addons: entry.addons,
      zones: entry.zones,
      photos: entry.photos,
    };
  }

  function cacheStore(store) {
    if (!store) return;
    const expiresAt = Date.now() + STORE_TTL_MS;
    storeBySlugCache.set(store.slug, { value: store, expiresAt });
    storeByIdCache.set(store.id, { value: store, expiresAt });
  }

  async function logAudit({ storeId, actor, action, details }) {
    await supabase.from('audit_logs').insert({
      store_id: storeId || null,
      actor_user_id: actor?.id || null,
      actor_role: actor?.role || 'system',
      action: sanitizeText(action, 80),
      details_json: details || {},
    });
  }

  async function ensureSeed() {
    const [storesRes, adminRes, ownerRes] = await Promise.all([
      supabase.from('stores').select('id').limit(1),
      supabase.from('users').select('id').eq('role', 'platform_admin').limit(1),
      supabase.from('users').select('id').eq('role', 'store_owner').eq('store_id', 'store_lu_burguers').limit(1),
    ]);
    const stores = must(storesRes, 'Erro ao verificar lojas no banco de dados.');
    const adminRows = must(adminRes, 'Erro ao verificar usuário administrador no banco de dados.');
    const ownerRows = must(ownerRes, 'Erro ao verificar usuário da loja no banco de dados.');

    if (!stores || stores.length === 0) {
      const storeId = 'store_lu_burguers';
      must(
        await supabase.from('stores').insert({
          id: storeId,
          slug: DEFAULT_STORE_CONFIG.slug,
          name: DEFAULT_STORE_CONFIG.name,
          since: DEFAULT_STORE_CONFIG.since,
          subtitle: DEFAULT_STORE_CONFIG.subtitle,
          whatsapp: DEFAULT_STORE_CONFIG.whatsapp,
          phone_landline: DEFAULT_STORE_CONFIG.phoneLandline,
          instagram: DEFAULT_STORE_CONFIG.instagram,
          facebook: DEFAULT_STORE_CONFIG.facebook,
          city: DEFAULT_STORE_CONFIG.city,
          address: DEFAULT_STORE_CONFIG.address,
          logo_url: DEFAULT_STORE_CONFIG.logoUrl,
          banner_url: DEFAULT_STORE_CONFIG.bannerUrl,
          primary_color: DEFAULT_STORE_CONFIG.primaryColor,
          rating: DEFAULT_STORE_CONFIG.rating,
          review_count: DEFAULT_STORE_CONFIG.reviewCount,
          prep_time_mode: DEFAULT_STORE_CONFIG.prepTimeMode,
          manual_prep_minutes: DEFAULT_STORE_CONFIG.manualPrepMinutes,
          delivery_time: DEFAULT_STORE_CONFIG.deliveryTime,
          pickup_time: DEFAULT_STORE_CONFIG.pickupTime,
          delivery_fee: DEFAULT_STORE_CONFIG.deliveryFee,
          promo_text: DEFAULT_STORE_CONFIG.promoText,
          status_mode: DEFAULT_STORE_CONFIG.statusMode,
          hours_json: DEFAULT_STORE_CONFIG.hours,
          plan: 'pro',
          active: true,
        }),
        'Erro ao criar loja inicial no banco de dados.'
      );
      await Promise.all([
        supabase.from('store_photos').insert(
          DEFAULT_STORE_PHOTOS.map((p, idx) => ({ id: `photo_lu_${idx + 1}`, store_id: storeId, url: p.url, caption: p.caption, sort_order: idx }))
        ).then((r) => must(r, 'Erro ao criar fotos iniciais no banco de dados.')),
        supabase.from('categories').insert(
          CATEGORIES.map((c, idx) => ({ id: `cat_lu_${c.id}`, store_id: storeId, slug: c.id, label: c.label, sort_order: idx, active: true }))
        ).then((r) => must(r, 'Erro ao criar categorias iniciais no banco de dados.')),
        supabase.from('addons').insert(
          ADDONS.map((a, idx) => ({ id: a.id, store_id: storeId, name: a.name, price: a.price, available: true, sort_order: idx }))
        ).then((r) => must(r, 'Erro ao criar adicionais iniciais no banco de dados.')),
        supabase.from('delivery_zones').insert(
          DEFAULT_DELIVERY_ZONES.map((z, idx) => ({ id: z.id, store_id: storeId, name: z.name, neighborhoods: z.neighborhoods, fee: z.fee, extra_minutes: z.extraMinutes, active: true, sort_order: idx }))
        ).then((r) => must(r, 'Erro ao criar regiões de entrega iniciais no banco de dados.')),
        supabase.from('products').insert(
          MENU_ITEMS.map((item, idx) => ({
            id: item.id,
            store_id: storeId,
            category_slug: item.category,
            name: item.name,
            description: item.description || '',
            ingredients_json: item.ingredients || [],
            price: item.price,
            prep_time_minutes: Number(item.prepTimeMinutes) || 15,
            image_type: item.image?.type || 'img',
            image_src: item.image?.src || 'img/hero.jpg',
            image_pos: item.image?.pos || '50% 50%',
            image_bg: item.image?.bg || '#1d1916',
            featured: Boolean(item.featured),
            allow_extras: item.allowExtras !== false,
            available: item.available !== false,
            sort_order: idx,
          }))
        ).then((r) => must(r, 'Erro ao criar produtos iniciais no banco de dados.')),
      ]);
    }

    const adminPwd = String(process.env.PLATFORM_ADMIN_PASSWORD || '');
    const storePwd = String(process.env.DEFAULT_STORE_PASSWORD || '');
    const usersToUpsert = [];
    if ((!adminRows || adminRows.length === 0) && adminPwd) {
      usersToUpsert.push({
        id: 'user_platform_admin',
        role: 'platform_admin',
        store_id: null,
        name: 'Gestão da Plataforma',
        email: 'admin@plataforma.com',
        phone: '',
        password_hash: hashPassword(adminPwd),
        active: true,
      });
    }
    if ((!ownerRows || ownerRows.length === 0) && storePwd) {
      usersToUpsert.push({
        id: 'user_lu_owner',
        role: 'store_owner',
        store_id: 'store_lu_burguers',
        name: 'Lu Burguers (Loja)',
        email: 'loja@luburguers.com',
        phone: DEFAULT_STORE_CONFIG.whatsapp,
        password_hash: hashPassword(storePwd),
        active: true,
      });
    }
    if (usersToUpsert.length > 0) {
      must(await supabase.from('users').upsert(usersToUpsert), 'Erro ao criar contas iniciais no banco de dados.');
    }
  }

  async function createSession(userId, role) {
    const exp = Math.floor((Date.now() + SESSION_TTL_MS) / 1000);
    const token = generateSignedToken({ uid: userId, role, exp }, hmacSecret);
    const tokenHash = sha256Hex(token);
    must(
      await supabase.from('sessions').insert({
        token_hash: tokenHash,
        user_id: userId,
        expires_at: new Date(exp * 1000).toISOString(),
      })
    );
    return token;
  }

  async function getSessionUser(token) {
    const claims = verifySignedToken(token, hmacSecret);
    if (!claims) return null;
    const tokenHash = sha256Hex(token);
    const now = Date.now();
    const cached = sessionCache.get(tokenHash);
    if (cached && cached.cacheExpiresAt > now && cached.sessionExpiresAt > now) {
      return cached.user;
    }
    const { data: s, error } = await supabase
      .from('sessions')
      .select('user_id, expires_at, users(*)')
      .eq('token_hash', tokenHash)
      .maybeSingle();
    let row = s;
    let u = row ? (Array.isArray(row.users) ? row.users[0] : row.users) : null;
    if (error) {
      const fallback = await supabase
        .from('sessions')
        .select('user_id, expires_at')
        .eq('token_hash', tokenHash)
        .maybeSingle();
      row = fallback.data;
      u = null;
    }
    const sessionExpiresAt = row ? Date.parse(row.expires_at) : 0;
    if (!row || !sessionExpiresAt || sessionExpiresAt < now) {
      sessionCache.delete(tokenHash);
      return null;
    }
    if (!u) {
      const uRes = await supabase.from('users').select('*').eq('id', row.user_id).maybeSingle();
      u = uRes.data;
    }
    if (!u || !u.active) {
      sessionCache.delete(tokenHash);
      return null;
    }
    const user = mapUser(u);
    if (sessionCache.size >= SESSION_CACHE_MAX) {
      const oldestKey = sessionCache.keys().next().value;
      sessionCache.delete(oldestKey);
    }
    sessionCache.set(tokenHash, {
      user,
      sessionExpiresAt,
      cacheExpiresAt: now + SESSION_TTL_CACHE_MS,
    });
    return user;
  }

  async function deleteSession(token) {
    if (!token) return;
    const tokenHash = sha256Hex(token);
    invalidateSessionCache(tokenHash);
    await supabase.from('sessions').delete().eq('token_hash', tokenHash);
  }

  async function getStoreBySlug(slug) {
    const cached = storeBySlugCache.get(slug);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.value };
    }
    const { data } = await supabase.from('stores').select('*').eq('slug', slug).maybeSingle();
    const mapped = mapStore(data);
    cacheStore(mapped);
    return mapped ? { ...mapped } : null;
  }

  async function getStoreById(id) {
    const cached = storeByIdCache.get(id);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.value };
    }
    const { data } = await supabase.from('stores').select('*').eq('id', id).maybeSingle();
    const mapped = mapStore(data);
    cacheStore(mapped);
    return mapped ? { ...mapped } : null;
  }

  async function listStoreCategories(storeId) {
    const data = must(await supabase.from('categories').select('*').eq('store_id', storeId).order('sort_order'));
    return (data || []).map(mapCategory);
  }

  async function listStoreProducts(storeId) {
    const data = must(await supabase.from('products').select('*').eq('store_id', storeId).order('sort_order'));
    return (data || []).map(mapProduct);
  }

  async function listStoreAddons(storeId) {
    const data = must(await supabase.from('addons').select('*').eq('store_id', storeId).order('sort_order'));
    return (data || []).map(mapAddon);
  }

  async function listStoreZones(storeId) {
    const data = must(await supabase.from('delivery_zones').select('*').eq('store_id', storeId).order('sort_order'));
    return (data || []).map(mapZone);
  }

  async function listStorePhotos(storeId) {
    const data = must(await supabase.from('store_photos').select('*').eq('store_id', storeId).order('sort_order'));
    return (data || []).map(mapPhoto);
  }

  async function getStoreBootstrap(slug, existingStore = null) {
    const cached = bootstrapBySlugCache.get(slug);
    if (cached && cached.expiresAt > Date.now()) {
      return cloneBootstrap(cached.value);
    }
    const store = existingStore || (await getStoreBySlug(slug));
    if (!store) return null;
    const [categories, products, addons, zones, photos] = await Promise.all([
      listStoreCategories(store.id),
      listStoreProducts(store.id),
      listStoreAddons(store.id),
      listStoreZones(store.id),
      listStorePhotos(store.id),
    ]);
    const entry = {
      store: buildStoreWithPrep(store, products),
      categories,
      products,
      addons,
      zones,
      photos,
    };
    bootstrapBySlugCache.set(store.slug, {
      value: entry,
      expiresAt: Date.now() + STORE_TTL_MS,
    });
    return cloneBootstrap(entry);
  }

  async function authenticateStaff(email, password) {
    const cleanEmail = sanitizeText(email, 120).toLowerCase();
    const { data: u } = await supabase
      .from('users')
      .select('*')
      .ilike('email', cleanEmail)
      .in('role', ['platform_admin', 'store_owner'])
      .maybeSingle();
    if (!u || !u.active || !verifyPassword(password, u.password_hash)) return null;
    const token = await createSession(u.id, u.role);
    const store = u.store_id ? await getStoreById(u.store_id) : null;
    return { token, user: mapUser(u), storeSlug: store ? store.slug : null };
  }

  async function upsertCustomerAndLogin({ phone, name, address, zoneId }) {
    const cleanPhone = normalizeBrPhone(phone);
    if (cleanPhone.length < 10 || cleanPhone.length > 11) {
      throw new Error('Informe um número de WhatsApp válido com DDD.');
    }
    const { data: existing } = await supabase
      .from('users')
      .select('*')
      .eq('role', 'customer')
      .eq('phone', cleanPhone)
      .maybeSingle();

    let userRow;
    if (existing) {
      userRow = must(
        await supabase
          .from('users')
          .update({
            name: sanitizeText(name, 80).length >= 2 ? sanitizeText(name, 80) : existing.name,
            default_address: address !== undefined ? sanitizeText(address, 220) : existing.default_address,
            default_zone_id: zoneId !== undefined ? sanitizeText(zoneId, 80) : existing.default_zone_id,
          })
          .eq('id', existing.id)
          .select('*')
          .single()
      );
    } else {
      userRow = must(
        await supabase
          .from('users')
          .insert({
            id: uid('usr'),
            role: 'customer',
            name: sanitizeText(name, 80).length >= 2 ? sanitizeText(name, 80) : 'Cliente',
            phone: cleanPhone,
            default_address: sanitizeText(address || '', 220),
            default_zone_id: sanitizeText(zoneId || '', 80),
            active: true,
          })
          .select('*')
          .single()
      );
    }
    const token = await createSession(userRow.id, 'customer');
    return { token, user: mapUser(userRow) };
  }

  async function updateUserProfile(userId, patch) {
    const { data: row } = await supabase.from('users').select('*').eq('id', userId).maybeSingle();
    if (!row) throw new Error('Usuário não encontrado.');
    const nextName = patch.name !== undefined ? sanitizeText(patch.name, 80) : row.name;
    if (nextName.length < 2) throw new Error('Informe um nome válido.');
    const nextPhone = patch.phone !== undefined ? normalizeBrPhone(patch.phone) : row.phone;
    const updated = must(
      await supabase
        .from('users')
        .update({
          name: nextName,
          phone: nextPhone,
          default_address: patch.defaultAddress !== undefined ? sanitizeText(patch.defaultAddress, 220) : row.default_address,
          default_zone_id: patch.defaultZoneId !== undefined ? sanitizeText(patch.defaultZoneId, 80) : row.default_zone_id,
        })
        .eq('id', userId)
        .select('*')
        .single()
    );
    invalidateSessionCache();
    return mapUser(updated);
  }

  async function listStores({ includeInactive = false, includeStats = true } = {}) {
    if (!includeInactive && !includeStats && publicStoresCache.value && publicStoresCache.expiresAt > Date.now()) {
      return publicStoresCache.value.map((s) => ({ ...s }));
    }
    let q = supabase.from('stores').select('*').order('created_at', { ascending: true });
    if (!includeInactive) q = q.eq('active', true);
    const stores = must(await q) || [];
    if (!includeStats) {
      const mapped = stores.map((r) => mapStore(r));
      if (!includeInactive) {
        publicStoresCache = { value: mapped, expiresAt: Date.now() + STORE_TTL_MS };
      }
      return mapped.map((s) => ({ ...s }));
    }
    return Promise.all(
      stores.map(async (r) => {
        const [ordsRes, countRes] = await Promise.all([
          supabase.from('orders').select('status, total').eq('store_id', r.id),
          supabase
            .from('products')
            .select('id', { count: 'exact', head: true })
            .eq('store_id', r.id)
            .eq('available', true),
        ]);
        const list = ordsRes.data || [];
        return {
          ...mapStore(r),
          stats: {
            totalOrders: list.length,
            newOrders: list.filter((o) => o.status === 'novo').length,
            revenue: Math.round(list.filter((o) => o.status !== 'cancelado').reduce((s, o) => s + Number(o.total || 0), 0) * 100) / 100,
            activeProducts: countRes.count || 0,
          },
        };
      })
    );
  }

  async function hydrateOrders(storeId, rows) {
    if (!rows || !rows.length) return [];
    const store = await getStoreById(storeId);
    const cachedBoot = store ? bootstrapBySlugCache.get(store.slug) : null;
    const products =
      cachedBoot && cachedBoot.expiresAt > Date.now()
        ? cachedBoot.value.products
        : await listStoreProducts(storeId);
    const cfg = buildStoreWithPrep(store, products);
    const ids = rows.map((r) => r.id);
    const [{ data: items }, { data: hist }] = await Promise.all([
      supabase.from('order_items').select('*').in('order_id', ids).order('id'),
      supabase.from('order_status_history').select('*').in('order_id', ids).order('id'),
    ]);
    return rows.map((row) =>
      decorateOrder(
        {
          id: row.id,
          storeId: row.store_id,
          orderNumber: row.order_number,
          code: row.code,
          customer: { name: row.customer_name, phone: row.customer_phone },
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
          items: (items || [])
            .filter((it) => it.order_id === row.id)
            .map((it) => ({
              id: it.product_id,
              name: it.product_name,
              qty: it.qty,
              basePrice: it.base_price === null ? null : Number(it.base_price),
              unitPrice: it.unit_price === null ? null : Number(it.unit_price),
              lineTotal: Number(it.line_total) || 0,
              extras: it.extras_json || [],
              removedIngredients: it.removed_ingredients_json || [],
              notes: it.notes || '',
              image: it.image_json || { type: 'img', src: 'img/hero.jpg' },
            })),
          history: (hist || [])
            .filter((h) => h.order_id === row.id)
            .map((h) => ({
              id: h.id,
              fromStatus: h.from_status,
              toStatus: h.to_status,
              actorRole: h.actor_role,
              note: h.note || '',
              changedAt: h.changed_at,
            })),
        },
        cfg
      )
    );
  }

  async function listOrders(storeId, { phone, status, from, to } = {}) {
    let q = supabase.from('orders').select('*').eq('store_id', storeId).order('created_at', { ascending: false });
    if (phone) q = q.eq('customer_phone', normalizeBrPhone(phone));
    if (status && VALID_STATUSES.includes(status)) q = q.eq('status', status);
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(String(from))) {
      q = q.gte('created_at', `${from}T00:00:00.000Z`);
    }
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(String(to))) {
      q = q.lte('created_at', `${to}T23:59:59.999Z`);
    }
    return hydrateOrders(storeId, must(await q) || []);
  }

  async function getOrderById(storeId, orderId) {
    const { data } = await supabase.from('orders').select('*').eq('store_id', storeId).eq('id', orderId).maybeSingle();
    if (!data) return null;
    const list = await hydrateOrders(storeId, [data]);
    return list[0] || null;
  }

  async function createOrder(storeId, payload, actor) {
    const [store, products, addons, zones] = await Promise.all([
      getStoreById(storeId),
      listStoreProducts(storeId),
      listStoreAddons(storeId),
      listStoreZones(storeId),
    ]);
    if (!store) throw new Error('Estabelecimento não encontrado.');
    const cfg = buildStoreWithPrep(store, products);
    const { data: latest } = await supabase
      .from('orders')
      .select('order_number')
      .eq('store_id', storeId)
      .order('order_number', { ascending: false })
      .limit(1);
    const nextNum = ((latest && latest[0]?.order_number) || 1000) + 1;
    const order = buildOrderRecord(payload, cfg, products, addons, zones, nextNum);
    order.code = `#${storePrefixFromSlug(store.slug)}-${nextNum}`;

    must(
      await supabase.from('orders').insert({
        id: order.id,
        store_id: storeId,
        order_number: order.orderNumber,
        code: order.code,
        customer_user_id: actor?.role === 'customer' ? actor.id : null,
        customer_name: order.customer.name,
        customer_phone: order.customer.phone,
        delivery_mode: order.deliveryMode,
        delivery_zone_id: order.deliveryZoneId,
        delivery_zone_name: order.deliveryZoneName,
        address: order.address,
        payment_method: order.paymentMethod,
        change_for: order.changeFor,
        subtotal: order.subtotal,
        delivery_fee: order.deliveryFee,
        total: order.total,
        has_consult_items: Boolean(order.hasConsultItems),
        status: 'novo',
      })
    );
    must(
      await supabase.from('order_items').insert(
        order.items.map((it) => ({
          order_id: order.id,
          product_id: it.id,
          product_name: it.name,
          qty: it.qty,
          base_price: it.basePrice,
          unit_price: it.unitPrice,
          line_total: it.lineTotal,
          extras_json: it.extras || [],
          removed_ingredients_json: it.removedIngredients || [],
          notes: it.notes || '',
          image_json: it.image || {},
        }))
      )
    );
    await supabase.from('order_status_history').insert({
      order_id: order.id,
      from_status: null,
      to_status: 'novo',
      actor_role: actor?.role || 'customer',
      note: 'Pedido criado',
    });
    await logAudit({ storeId, actor: actor || { role: 'customer' }, action: 'order_created', details: { code: order.code, total: order.total } });
    return getOrderById(storeId, order.id);
  }

  async function editOrder(storeId, orderId, payload, actor) {
    const existing = await getOrderById(storeId, orderId);
    if (!existing) throw Object.assign(new Error('Pedido não encontrado.'), { status: 404 });
    if (actor?.role === 'customer' && existing.status !== 'novo') {
      throw Object.assign(new Error('Pedido já está em andamento e não pode mais ser editado.'), { status: 409 });
    }
    const [store, products, addons, zones] = await Promise.all([
      getStoreById(storeId),
      listStoreProducts(storeId),
      listStoreAddons(storeId),
      listStoreZones(storeId),
    ]);
    const cfg = buildStoreWithPrep(store, products);
    const rebuilt = buildOrderRecord(
      {
        customer: existing.customer,
        deliveryMode: payload.deliveryMode || existing.deliveryMode,
        deliveryZoneId: payload.deliveryZoneId !== undefined ? payload.deliveryZoneId : existing.deliveryZoneId,
        address: payload.address !== undefined ? payload.address : existing.address,
        paymentMethod: payload.paymentMethod || existing.paymentMethod,
        changeFor: payload.changeFor !== undefined ? payload.changeFor : existing.changeFor,
        items:
          Array.isArray(payload.items) && payload.items.length
            ? payload.items
            : existing.items.map((it) => ({
                id: it.id,
                qty: it.qty,
                extraIds: (it.extras || []).map((e) => e.id),
                removedIngredients: it.removedIngredients || [],
                notes: it.notes || '',
              })),
      },
      cfg,
      products,
      addons,
      zones,
      existing.orderNumber
    );
    must(
      await supabase
        .from('orders')
        .update({
          delivery_mode: rebuilt.deliveryMode,
          delivery_zone_id: rebuilt.deliveryZoneId,
          delivery_zone_name: rebuilt.deliveryZoneName,
          address: rebuilt.address,
          payment_method: rebuilt.paymentMethod,
          change_for: rebuilt.changeFor,
          subtotal: rebuilt.subtotal,
          delivery_fee: rebuilt.deliveryFee,
          total: rebuilt.total,
          has_consult_items: Boolean(rebuilt.hasConsultItems),
        })
        .eq('id', orderId)
        .eq('store_id', storeId)
    );
    await supabase.from('order_items').delete().eq('order_id', orderId);
    must(
      await supabase.from('order_items').insert(
        rebuilt.items.map((it) => ({
          order_id: orderId,
          product_id: it.id,
          product_name: it.name,
          qty: it.qty,
          base_price: it.basePrice,
          unit_price: it.unitPrice,
          line_total: it.lineTotal,
          extras_json: it.extras || [],
          removed_ingredients_json: it.removedIngredients || [],
          notes: it.notes || '',
          image_json: it.image || {},
        }))
      )
    );
    await supabase.from('order_status_history').insert({
      order_id: orderId,
      from_status: existing.status,
      to_status: existing.status,
      actor_role: actor?.role || 'customer',
      note: 'Pedido editado',
    });
    return getOrderById(storeId, orderId);
  }

  async function getCachedStoreCfg(storeId) {
    const store = await getStoreById(storeId);
    if (!store) return null;
    const cachedBoot = bootstrapBySlugCache.get(store.slug);
    const products =
      cachedBoot && cachedBoot.expiresAt > Date.now()
        ? cachedBoot.value.products
        : await listStoreProducts(storeId);
    return buildStoreWithPrep(store, products);
  }

  function mapOrderItems(items) {
    return (items || []).map((it) => ({
      id: it.product_id,
      name: it.product_name,
      qty: it.qty,
      basePrice: it.base_price === null ? null : Number(it.base_price),
      unitPrice: it.unit_price === null ? null : Number(it.unit_price),
      lineTotal: Number(it.line_total) || 0,
      extras: it.extras_json || [],
      removedIngredients: it.removed_ingredients_json || [],
      notes: it.notes || '',
      image: it.image_json || { type: 'img', src: 'img/hero.jpg' },
    }));
  }

  function mapOrderHistory(hist) {
    return (hist || []).map((h) => ({
      id: h.id,
      fromStatus: h.from_status,
      toStatus: h.to_status,
      actorRole: h.actor_role,
      note: h.note || '',
      changedAt: h.changed_at,
    }));
  }

  async function updateOrderStatus(storeId, orderId, patch, actor, existingOrder = null) {
    if (patch.status && !VALID_STATUSES.includes(patch.status)) {
      throw Object.assign(new Error('Status inválido.'), { status: 400 });
    }

    let existing = existingOrder;
    let cfg = null;

    if (!existing) {
      const [rowRes, itemsRes, histRes, storeCfg] = await Promise.all([
        supabase.from('orders').select('*').eq('store_id', storeId).eq('id', orderId).maybeSingle(),
        supabase.from('order_items').select('*').eq('order_id', orderId).order('id'),
        supabase.from('order_status_history').select('*').eq('order_id', orderId).order('id'),
        getCachedStoreCfg(storeId),
      ]);
      const row = rowRes.data;
      if (!row) throw Object.assign(new Error('Pedido não encontrado.'), { status: 404 });
      cfg = storeCfg;
      existing = {
        id: row.id,
        storeId: row.store_id,
        orderNumber: row.order_number,
        code: row.code,
        customer: { name: row.customer_name, phone: row.customer_phone },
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
        items: mapOrderItems(itemsRes.data),
        history: mapOrderHistory(histRes.data),
      };
    }

    if (!existing) throw Object.assign(new Error('Pedido não encontrado.'), { status: 404 });
    if (actor?.role === 'customer' && (patch.status !== 'cancelado' || existing.status !== 'novo')) {
      throw Object.assign(new Error('Operação não permitida.'), { status: 403 });
    }

    const nextStatus = patch.status || existing.status;
    const nextEta =
      actor?.role !== 'customer' && patch.etaMinutes !== undefined
        ? sanitizeText(patch.etaMinutes, 20)
        : existing.etaMinutes;
    const nextNote =
      actor?.role !== 'customer' && patch.storeNote !== undefined
        ? sanitizeText(patch.storeNote, 180)
        : existing.storeNote;

    const writeOps = [
      supabase
        .from('orders')
        .update({
          status: nextStatus,
          eta_minutes: nextEta,
          store_note: nextNote,
        })
        .eq('id', orderId)
        .eq('store_id', storeId)
        .select('*')
        .single(),
    ];
    if (nextStatus !== existing.status) {
      writeOps.push(
        supabase
          .from('order_status_history')
          .insert({
            order_id: orderId,
            from_status: existing.status,
            to_status: nextStatus,
            actor_role: actor?.role || 'store_owner',
            note: `Status alterado para ${ORDER_STATUSES[nextStatus]?.label || nextStatus}`,
          })
          .select('*')
          .single()
      );
    }
    if (!cfg) writeOps.push(getCachedStoreCfg(storeId));

    const results = await Promise.all(writeOps);
    const updatedRow = must(results[0]);
    let nextHist = existing.history || [];
    let idx = 1;
    if (nextStatus !== existing.status) {
      const hRow = results[idx]?.data;
      if (hRow) nextHist = [...nextHist, ...mapOrderHistory([hRow])];
      idx += 1;
    }
    if (!cfg) cfg = results[idx];

    return decorateOrder(
      {
        id: updatedRow.id,
        storeId: updatedRow.store_id,
        orderNumber: updatedRow.order_number,
        code: updatedRow.code,
        customer: { name: updatedRow.customer_name, phone: updatedRow.customer_phone },
        deliveryMode: updatedRow.delivery_mode,
        deliveryZoneId: updatedRow.delivery_zone_id || '',
        deliveryZoneName: updatedRow.delivery_zone_name || '',
        address: updatedRow.address || '',
        paymentMethod: updatedRow.payment_method,
        changeFor: updatedRow.change_for || '',
        subtotal: Number(updatedRow.subtotal) || 0,
        deliveryFee: Number(updatedRow.delivery_fee) || 0,
        total: Number(updatedRow.total) || 0,
        hasConsultItems: Boolean(updatedRow.has_consult_items),
        status: updatedRow.status,
        etaMinutes: updatedRow.eta_minutes || '',
        storeNote: updatedRow.store_note || '',
        createdAt: updatedRow.created_at,
        updatedAt: updatedRow.updated_at,
        items: existing.items || [],
        history: nextHist,
      },
      cfg
    );
  }

  await ensureSeed();

  return {
    hashPassword,
    verifyPassword,
    authenticateStaff,
    upsertCustomerAndLogin,
    async createDemoSessionForRole(role, storeSlug = 'lu-burguers') {
      if (role !== 'customer' && role !== 'store_owner') {
        throw Object.assign(new Error('Perfil não permitido no modo teste.'), { status: 403 });
      }
      if (role === 'customer') {
        const result = await upsertCustomerAndLogin({
          phone: '12999990001',
          name: 'Cliente Teste',
          address: 'Rua Central, 100 — Centro',
          zoneId: 'centro',
        });
        await logAudit({ storeId: null, actor: result.user, action: 'demo_login', details: { role: 'customer' } });
        return { token: result.token, user: result.user, storeSlug: storeSlug || 'lu-burguers' };
      }
      const targetSlug = sanitizeText(storeSlug || 'lu-burguers', 60) || 'lu-burguers';
      const store = (await getStoreBySlug(targetSlug)) || (await getStoreBySlug('lu-burguers'));
      if (!store) throw Object.assign(new Error('Estabelecimento não encontrado.'), { status: 404 });
      const { data: ownerRow } = await supabase
        .from('users')
        .select('*')
        .eq('role', 'store_owner')
        .eq('store_id', store.id)
        .eq('active', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (!ownerRow) throw Object.assign(new Error('Nenhum usuário de loja ativo para teste.'), { status: 404 });
      const user = mapUser(ownerRow);
      const token = await createSession(ownerRow.id, 'store_owner');
      await logAudit({ storeId: store.id, actor: user, action: 'demo_login', details: { role: 'store_owner', storeSlug: store.slug } });
      return { token, user, storeSlug: store.slug };
    },
    getSessionUser,
    deleteSession,
    updateUserProfile,
    async listUsers({ role } = {}) {
      let q = supabase.from('users').select('*').order('created_at', { ascending: false });
      if (role) q = q.eq('role', role);
      return (must(await q) || []).map(mapUser);
    },
    async createStaffUser({ name, email, password, role, storeId, phone }, actor) {
      const id = uid('usr');
      const row = must(
        await supabase
          .from('users')
          .insert({
            id,
            role,
            store_id: role === 'store_owner' ? storeId : null,
            name: sanitizeText(name, 80),
            email: sanitizeText(email, 120).toLowerCase(),
            phone: normalizeBrPhone(phone || ''),
            password_hash: hashPassword(password),
            active: true,
          })
          .select('*')
          .single()
      );
      await logAudit({ storeId: row.store_id, actor, action: 'staff_user_created', details: { role } });
      return mapUser(row);
    },
    listStores,
    getStoreBySlug,
    getStoreById,
    async createStore(payload, actor) {
      const slug = slugify(payload.slug || payload.name);
      const id = uid('store');
      const storeRow = must(
        await supabase
          .from('stores')
          .insert({
            id,
            slug,
            name: sanitizeText(payload.name, 60),
            city: sanitizeText(payload.city || 'Sua Cidade - SP', 80),
            address: sanitizeText(payload.address || payload.city || 'Sua Cidade - SP', 160),
            whatsapp: normalizeBrPhone(payload.whatsapp || ''),
            primary_color: /^#[0-9a-f]{6}$/i.test(payload.primaryColor || '') ? payload.primaryColor : '#e86614',
            plan: ['start', 'pro', 'enterprise'].includes(payload.plan) ? payload.plan : 'pro',
            hours_json: DEFAULT_STORE_CONFIG.hours,
            active: true,
          })
          .select('*')
          .single()
      );
      await supabase.from('categories').insert([
        { id: uid('cat'), store_id: id, slug: 'destaques', label: 'Destaques', sort_order: 0, active: true },
        { id: uid('cat'), store_id: id, slug: 'lanches', label: 'Lanches', sort_order: 1, active: true },
      ]);
      await supabase.from('delivery_zones').insert({
        id: uid('zone'), store_id: id, name: 'Centro', neighborhoods: 'Região central', fee: 5, extra_minutes: 15, active: true, sort_order: 0,
      });
      let owner = null;
      if (payload.ownerEmail && payload.ownerPassword) {
        const uRow = must(
          await supabase
            .from('users')
            .insert({
              id: uid('usr'),
              role: 'store_owner',
              store_id: id,
              name: sanitizeText(payload.ownerName || `${payload.name} (Loja)`, 80),
              email: sanitizeText(payload.ownerEmail, 120).toLowerCase(),
              password_hash: hashPassword(payload.ownerPassword),
              active: true,
            })
            .select('*')
            .single()
        );
        owner = mapUser(uRow);
      }
      await logAudit({ storeId: id, actor, action: 'store_created', details: { slug } });
      invalidateStoreCache();
      return { store: mapStore(storeRow), owner };
    },
    async updateStoreMeta(storeId, patch, actor) {
      const upd = {};
      if (patch.active !== undefined) upd.active = Boolean(patch.active);
      if (patch.plan) upd.plan = patch.plan;
      if (patch.primaryColor) upd.primary_color = patch.primaryColor;
      const row = must(await supabase.from('stores').update(upd).eq('id', storeId).select('*').single());
      await logAudit({ storeId, actor, action: 'store_meta_updated', details: upd });
      invalidateStoreCache();
      return mapStore(row);
    },
    async getPlatformOverview() {
      const stores = await listStores({ includeInactive: true });
      const { data: users } = await supabase.from('users').select('role');
      const { count: msgCount } = await supabase.from('messages').select('id', { count: 'exact', head: true });
      return {
        totalStores: stores.length,
        activeStores: stores.filter((s) => s.active).length,
        totalOrders: stores.reduce((s, x) => s + x.stats.totalOrders, 0),
        newOrders: stores.reduce((s, x) => s + x.stats.newOrders, 0),
        totalRevenue: Math.round(stores.reduce((s, x) => s + x.stats.revenue, 0) * 100) / 100,
        users: {
          admins: (users || []).filter((u) => u.role === 'platform_admin').length,
          storeOwners: (users || []).filter((u) => u.role === 'store_owner').length,
          customers: (users || []).filter((u) => u.role === 'customer').length,
        },
        totalMessages: msgCount || 0,
        stores,
      };
    },
    async listAuditLogs(limit = 50) {
      const data = must(await supabase.from('audit_logs').select('*').order('id', { ascending: false }).limit(Math.min(200, Number(limit) || 50)));
      return (data || []).map((r) => ({
        id: r.id,
        storeId: r.store_id,
        actorUserId: r.actor_user_id,
        actorRole: r.actor_role,
        action: r.action,
        details: r.details_json || {},
        createdAt: r.created_at,
      }));
    },
    getStoreBootstrap,
    async updateStoreConfig(storeId, patch, actor) {
      const upd = {};
      if (patch.name !== undefined) upd.name = sanitizeText(patch.name, 60);
      if (patch.since !== undefined) upd.since = sanitizeText(patch.since, 30);
      if (patch.subtitle !== undefined) upd.subtitle = sanitizeText(patch.subtitle, 100);
      if (patch.whatsapp !== undefined) upd.whatsapp = normalizeBrPhone(patch.whatsapp);
      if (patch.phoneLandline !== undefined) upd.phone_landline = sanitizeText(patch.phoneLandline, 30);
      if (patch.instagram !== undefined) upd.instagram = sanitizeText(patch.instagram, 60);
      if (patch.facebook !== undefined) upd.facebook = sanitizeText(patch.facebook, 60);
      if (patch.city !== undefined) upd.city = sanitizeText(patch.city, 80);
      if (patch.address !== undefined) upd.address = sanitizeText(patch.address, 180);
      if (patch.logoUrl && isSafeImageUrl(patch.logoUrl)) upd.logo_url = patch.logoUrl;
      if (patch.bannerUrl && isSafeImageUrl(patch.bannerUrl)) upd.banner_url = patch.bannerUrl;
      if (patch.statusMode && ['auto', 'open', 'closed'].includes(patch.statusMode)) upd.status_mode = patch.statusMode;
      if (patch.prepTimeMode && ['auto', 'manual'].includes(patch.prepTimeMode)) upd.prep_time_mode = patch.prepTimeMode;
      if (patch.manualPrepMinutes !== undefined) upd.manual_prep_minutes = Math.max(1, Math.min(180, Math.round(Number(patch.manualPrepMinutes) || 20)));
      if (patch.promoText !== undefined) upd.promo_text = sanitizeText(patch.promoText, 120);
      if (Array.isArray(patch.hours) && patch.hours.length === 7) upd.hours_json = patch.hours;
      const row = must(await supabase.from('stores').update(upd).eq('id', storeId).select('*').single());
      await logAudit({ storeId, actor, action: 'store_config_updated', details: { fields: Object.keys(upd) } });
      invalidateStoreCache();
      return buildStoreWithPrep(mapStore(row), await listStoreProducts(storeId));
    },
    async addStorePhoto(storeId, { url, caption }) {
      if (!isSafeImageUrl(url)) throw new Error('Endereço de foto inválido.');
      const row = must(await supabase.from('store_photos').insert({ id: uid('photo'), store_id: storeId, url, caption: sanitizeText(caption || 'Foto', 80), sort_order: 99 }).select('*').single());
      invalidateStoreCache();
      return mapPhoto(row);
    },
    async deleteStorePhoto(storeId, photoId) {
      must(await supabase.from('store_photos').delete().eq('id', photoId).eq('store_id', storeId));
      invalidateStoreCache();
      return { ok: true };
    },
    listStoreCategories,
    async createCategory(storeId, payload) {
      const slug = slugify(payload.slug || payload.label);
      const row = must(await supabase.from('categories').insert({ id: uid('cat'), store_id: storeId, slug, label: sanitizeText(payload.label, 40), sort_order: 99, active: true }).select('*').single());
      invalidateStoreCache();
      return mapCategory(row);
    },
    async updateCategory(storeId, idOrSlug, payload) {
      const upd = {};
      if (payload.label !== undefined) upd.label = sanitizeText(payload.label, 40);
      if (payload.active !== undefined) upd.active = Boolean(payload.active);
      const row = must(await supabase.from('categories').update(upd).eq('store_id', storeId).or(`id.eq.${idOrSlug},slug.eq.${idOrSlug}`).select('*').single());
      invalidateStoreCache();
      return mapCategory(row);
    },
    async deleteCategory(storeId, idOrSlug) {
      must(await supabase.from('categories').delete().eq('store_id', storeId).or(`id.eq.${idOrSlug},slug.eq.${idOrSlug}`));
      invalidateStoreCache();
      return { ok: true };
    },
    listStoreProducts,
    async createProduct(storeId, payload) {
      const id = `${slugify(payload.name) || 'item'}-${crypto.randomBytes(2).toString('hex')}`;
      const row = must(
        await supabase
          .from('products')
          .insert({
            id,
            store_id: storeId,
            category_slug: sanitizeText(payload.category || 'hamburgueres', 60),
            name: sanitizeText(payload.name, 80),
            description: sanitizeText(payload.description || '', 280),
            ingredients_json: normalizeIngredients(payload.ingredients),
            price: payload.price === null || payload.price === '' ? null : Number(payload.price),
            prep_time_minutes: Math.max(1, Math.min(180, Math.round(Number(payload.prepTimeMinutes) || 15))),
            image_type: payload.image?.type === 'sprite' ? 'sprite' : 'img',
            image_src: isSafeImageUrl(payload.image?.src) ? payload.image.src : 'img/hero.jpg',
            featured: Boolean(payload.featured),
            allow_extras: payload.allowExtras !== false,
            available: payload.available !== false,
            sort_order: 99,
          })
          .select('*')
          .single()
      );
      invalidateStoreCache();
      return mapProduct(row);
    },
    async updateProduct(storeId, prodId, payload) {
      const upd = {};
      if (payload.name !== undefined) upd.name = sanitizeText(payload.name, 80);
      if (payload.category !== undefined) upd.category_slug = sanitizeText(payload.category, 60);
      if (payload.description !== undefined) upd.description = sanitizeText(payload.description, 280);
      if (payload.ingredients !== undefined) upd.ingredients_json = normalizeIngredients(payload.ingredients);
      if (payload.price !== undefined) upd.price = payload.price === null || payload.price === '' ? null : Number(payload.price);
      if (payload.prepTimeMinutes !== undefined) upd.prep_time_minutes = Math.max(1, Math.min(180, Math.round(Number(payload.prepTimeMinutes) || 15)));
      if (payload.image?.src && isSafeImageUrl(payload.image.src)) {
        upd.image_src = payload.image.src;
        upd.image_type = payload.image.type === 'sprite' ? 'sprite' : 'img';
      }
      if (payload.featured !== undefined) upd.featured = Boolean(payload.featured);
      if (payload.allowExtras !== undefined) upd.allow_extras = Boolean(payload.allowExtras);
      if (payload.available !== undefined) upd.available = Boolean(payload.available);
      const row = must(await supabase.from('products').update(upd).eq('id', prodId).eq('store_id', storeId).select('*').single());
      invalidateStoreCache();
      return mapProduct(row);
    },
    async deleteProduct(storeId, prodId) {
      must(await supabase.from('products').delete().eq('id', prodId).eq('store_id', storeId));
      invalidateStoreCache();
      return { ok: true };
    },
    listStoreAddons,
    async createAddon(storeId, payload) {
      const id = `${slugify(payload.name) || 'extra'}-${crypto.randomBytes(2).toString('hex')}`;
      const row = must(await supabase.from('addons').insert({ id, store_id: storeId, name: sanitizeText(payload.name, 60), price: Number(payload.price) || 0, available: true, sort_order: 99 }).select('*').single());
      invalidateStoreCache();
      return mapAddon(row);
    },
    async updateAddon(storeId, id, payload) {
      const upd = {};
      if (payload.name !== undefined) upd.name = sanitizeText(payload.name, 60);
      if (payload.price !== undefined) upd.price = Number(payload.price) || 0;
      if (payload.available !== undefined) upd.available = Boolean(payload.available);
      const row = must(await supabase.from('addons').update(upd).eq('id', id).eq('store_id', storeId).select('*').single());
      invalidateStoreCache();
      return mapAddon(row);
    },
    async deleteAddon(storeId, id) {
      must(await supabase.from('addons').delete().eq('id', id).eq('store_id', storeId));
      invalidateStoreCache();
      return { ok: true };
    },
    listStoreZones,
    async createZone(storeId, payload) {
      const id = `${slugify(payload.name) || 'zona'}-${crypto.randomBytes(2).toString('hex')}`;
      const row = must(await supabase.from('delivery_zones').insert({
        id, store_id: storeId, name: sanitizeText(payload.name, 80), neighborhoods: sanitizeText(payload.neighborhoods || '', 220),
        fee: Math.max(0, Number(payload.fee) || 0), extra_minutes: Math.max(0, Math.round(Number(payload.extraMinutes) || 0)), active: true, sort_order: 99,
      }).select('*').single());
      invalidateStoreCache();
      return mapZone(row);
    },
    async updateZone(storeId, id, payload) {
      const upd = {};
      if (payload.name !== undefined) upd.name = sanitizeText(payload.name, 80);
      if (payload.neighborhoods !== undefined) upd.neighborhoods = sanitizeText(payload.neighborhoods, 220);
      if (payload.fee !== undefined) upd.fee = Math.max(0, Number(payload.fee) || 0);
      if (payload.extraMinutes !== undefined) upd.extra_minutes = Math.max(0, Math.round(Number(payload.extraMinutes) || 0));
      if (payload.active !== undefined) upd.active = Boolean(payload.active);
      const row = must(await supabase.from('delivery_zones').update(upd).eq('id', id).eq('store_id', storeId).select('*').single());
      invalidateStoreCache();
      return mapZone(row);
    },
    async deleteZone(storeId, id) {
      must(await supabase.from('delivery_zones').delete().eq('id', id).eq('store_id', storeId));
      invalidateStoreCache();
      return { ok: true };
    },
    listOrders,
    getOrderById,
    createOrder,
    editOrder,
    updateOrderStatus,
    async deleteOrder(storeId, orderId) {
      const deleted = must(
        await supabase
          .from('orders')
          .delete()
          .eq('id', orderId)
          .eq('store_id', storeId)
          .select('id')
          .maybeSingle()
      );
      if (!deleted) throw Object.assign(new Error('Pedido não encontrado.'), { status: 404 });
      return { ok: true };
    },
    async listStoreCustomers(storeId, query = '') {
      const rows = must(
        await supabase
          .from('orders')
          .select('code, customer_name, customer_phone, delivery_zone_name, address, total, status, created_at')
          .eq('store_id', storeId)
          .order('created_at', { ascending: false })
      ) || [];
      const map = new Map();
      for (const o of rows) {
        const k = o.customer_phone;
        if (!map.has(k)) {
          map.set(k, {
            phone: k,
            name: o.customer_name || 'Cliente',
            lastAddress: o.address || '',
            lastZone: o.delivery_zone_name || '',
            lastOrderCode: o.code || '',
            orderCount: 0,
            completedCount: 0,
            totalSpent: 0,
            lastOrderAt: o.created_at,
          });
        }
        const entry = map.get(k);
        if (!entry.lastAddress && o.address) entry.lastAddress = o.address;
        if (!entry.lastZone && o.delivery_zone_name) entry.lastZone = o.delivery_zone_name;
        entry.orderCount += 1;
        if (o.status === 'concluido') entry.completedCount += 1;
        if (o.status !== 'cancelado') {
          entry.totalSpent += Number(o.total) || 0;
        }
      }
      const mapped = [...map.values()]
        .map((c) => ({
          ...c,
          totalSpent: Math.round((Number(c.totalSpent) || 0) * 100) / 100,
        }))
        .sort((a, b) => String(b.lastOrderAt || '').localeCompare(String(a.lastOrderAt || '')));
      const q = String(query || '').trim().toLowerCase();
      if (!q) return mapped;
      const qDigits = normalizeBrPhone(q);
      return mapped.filter((c) => {
        const nameMatch = c.name.toLowerCase().includes(q);
        const addrMatch = c.lastAddress.toLowerCase().includes(q);
        const phoneMatch = qDigits ? normalizeBrPhone(c.phone).includes(qDigits) : c.phone.includes(q);
        return nameMatch || addrMatch || phoneMatch;
      });
    },
    async getStoreAnalytics(storeId, { from, to } = {}) {
      let q = supabase
        .from('orders')
        .select('id, payment_method, delivery_mode, delivery_fee, total, status, created_at')
        .eq('store_id', storeId)
        .order('created_at', { ascending: false });
      if (from && /^\d{4}-\d{2}-\d{2}$/.test(String(from))) {
        q = q.gte('created_at', `${from}T00:00:00.000Z`);
      }
      if (to && /^\d{4}-\d{2}-\d{2}$/.test(String(to))) {
        q = q.lte('created_at', `${to}T23:59:59.999Z`);
      }
      const orders = must(await q) || [];
      const activeStatuses = new Set(['novo', 'confirmado', 'preparando', 'saiu']);
      const validOrders = orders.filter((o) => o.status !== 'cancelado');
      const totalOrders = orders.length;
      const completedOrders = orders.filter((o) => o.status === 'concluido').length;
      const activeOrders = orders.filter((o) => activeStatuses.has(o.status)).length;
      const cancelledOrders = orders.filter((o) => o.status === 'cancelado').length;
      const revenue =
        Math.round(validOrders.reduce((s, o) => s + (Number(o.total) || 0), 0) * 100) / 100;
      const deliveryFees =
        Math.round(validOrders.reduce((s, o) => s + (Number(o.delivery_fee) || 0), 0) * 100) / 100;
      const averageTicket =
        validOrders.length > 0 ? Math.round((revenue / validOrders.length) * 100) / 100 : 0;

      const payMap = new Map();
      const modeMap = new Map();
      const itemMap = new Map();
      const dayMap = new Map();

      for (const o of validOrders) {
        const method = o.payment_method || 'outro';
        const pm = payMap.get(method) || { method, count: 0, total: 0 };
        pm.count += 1;
        pm.total += Number(o.total) || 0;
        payMap.set(method, pm);

        const mode = o.delivery_mode || 'entrega';
        const dm = modeMap.get(mode) || { mode, count: 0, total: 0 };
        dm.count += 1;
        dm.total += Number(o.total) || 0;
        modeMap.set(mode, dm);

        const day = String(o.created_at || '').slice(0, 10);
        if (day) {
          const dy = dayMap.get(day) || { day, orders: 0, revenue: 0 };
          dy.orders += 1;
          dy.revenue += Number(o.total) || 0;
          dayMap.set(day, dy);
        }
      }

      if (validOrders.length > 0) {
        const validIds = validOrders.map((o) => o.id);
        const items = must(
          await supabase
            .from('order_items')
            .select('order_id, product_id, product_name, qty, line_total')
            .in('order_id', validIds)
        ) || [];
        for (const it of items) {
          const name = it.product_name || 'Item';
          const im = itemMap.get(name) || { name, qty: 0, total: 0 };
          im.qty += Number(it.qty) || 0;
          im.total += Number(it.line_total) || 0;
          itemMap.set(name, im);
        }
      }

      const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
      const byPayment = [...payMap.values()]
        .map((r) => ({ method: r.method, count: r.count, total: round2(r.total) }))
        .sort((a, b) => b.total - a.total);
      const byDeliveryMode = [...modeMap.values()].map((r) => ({
        mode: r.mode,
        count: r.count,
        total: round2(r.total),
      }));
      const topItems = [...itemMap.values()]
        .map((r) => ({ name: r.name, qty: r.qty, total: round2(r.total) }))
        .sort((a, b) => b.qty - a.qty || b.total - a.total)
        .slice(0, 10);
      const daily = [...dayMap.values()]
        .map((r) => ({ day: r.day, orders: r.orders, revenue: round2(r.revenue) }))
        .sort((a, b) => b.day.localeCompare(a.day))
        .slice(0, 14);

      return {
        totalOrders,
        completedOrders,
        activeOrders,
        cancelledOrders,
        revenue,
        deliveryFees,
        averageTicket,
        byPayment,
        byDeliveryMode,
        topItems,
        daily,
      };
    },
    async listMessageThreads(storeId) {
      const list = must(await supabase.from('messages').select('*').eq('store_id', storeId).order('created_at', { ascending: true })) || [];
      const map = new Map();
      for (const m of list) {
        if (!map.has(m.customer_phone)) {
          map.set(m.customer_phone, {
            customerPhone: m.customer_phone, customerName: m.customer_name || 'Cliente',
            messageCount: 0, unreadCount: 0, lastAt: m.created_at, lastBody: m.body, lastSenderRole: m.sender_role,
          });
        }
        const t = map.get(m.customer_phone);
        t.messageCount += 1;
        if (m.sender_role === 'customer' && !m.read_by_store) t.unreadCount += 1;
        t.lastAt = m.created_at;
        t.lastBody = m.body;
        t.lastSenderRole = m.sender_role;
      }
      return [...map.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
    },
    async listMessages(storeId, phone) {
      const data = must(await supabase.from('messages').select('*').eq('store_id', storeId).eq('customer_phone', normalizeBrPhone(phone)).order('created_at'));
      return (data || []).map((r) => ({
        id: r.id, storeId: r.store_id, customerPhone: r.customer_phone, customerName: r.customer_name,
        orderId: r.order_id, senderRole: r.sender_role, senderName: r.sender_name, body: r.body,
        readByStore: Boolean(r.read_by_store), readByCustomer: Boolean(r.read_by_customer), createdAt: r.created_at,
      }));
    },
    async sendMessage(storeId, { customerPhone, customerName, orderId, senderRole, senderName, body }) {
      const row = must(
        await supabase
          .from('messages')
          .insert({
            id: uid('msg'),
            store_id: storeId,
            customer_phone: normalizeBrPhone(customerPhone),
            customer_name: sanitizeText(customerName || 'Cliente', 80),
            order_id: orderId || null,
            sender_role: senderRole,
            sender_name: sanitizeText(senderName || 'Loja', 80),
            body: sanitizeText(body, 600),
            read_by_store: senderRole !== 'customer',
            read_by_customer: senderRole === 'customer',
          })
          .select('*')
          .single()
      );
      return {
        id: row.id, storeId: row.store_id, customerPhone: row.customer_phone, customerName: row.customer_name,
        orderId: row.order_id, senderRole: row.sender_role, senderName: row.sender_name, body: row.body,
        readByStore: Boolean(row.read_by_store), readByCustomer: Boolean(row.read_by_customer), createdAt: row.created_at,
      };
    },
    async markMessagesRead(storeId, phone, readerRole) {
      const upd = readerRole === 'customer' ? { read_by_customer: true } : { read_by_store: true };
      await supabase.from('messages').update(upd).eq('store_id', storeId).eq('customer_phone', normalizeBrPhone(phone));
      return { ok: true };
    },
    async getUnreadCountForCustomer(storeId, phone) {
      const { count } = await supabase
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('store_id', storeId)
        .eq('customer_phone', normalizeBrPhone(phone))
        .neq('sender_role', 'customer')
        .eq('read_by_customer', false);
      return count || 0;
    },
    async getUnreadCountForStore(storeId) {
      const { count } = await supabase
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('store_id', storeId)
        .eq('sender_role', 'customer')
        .eq('read_by_store', false);
      return count || 0;
    },
    close() {},
  };
}

module.exports = { createSupabaseDatabase };
