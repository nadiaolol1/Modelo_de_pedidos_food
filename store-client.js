(function (root) {
  const M = root.LU_MENU_DATA;
  const STATIC_DB_KEY = 'lu_platform_db_v2';

  let mode = 'checking';

  function uid(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function getStaticSessionId() {
    try {
      return sessionStorage.getItem('lb_static_session') || '';
    } catch {
      return '';
    }
  }

  function setStaticSessionId(val) {
    try {
      if (val) sessionStorage.setItem('lb_static_session', val);
      else sessionStorage.removeItem('lb_static_session');
    } catch {
      // ignore storage errors
    }
  }

  function buildStoreSeed() {
    const ts = nowIso();
    const storeId = 'store_lu_burguers';
    return {
      stores: [
        {
          ...clone(M.DEFAULT_STORE_CONFIG),
          id: storeId,
          createdAt: ts,
          updatedAt: ts,
        },
      ],
      photos: M.DEFAULT_STORE_PHOTOS.map((p, idx) => ({
        id: `photo_lu_${idx + 1}`,
        storeId,
        url: p.url,
        caption: p.caption,
        sortOrder: idx,
        createdAt: ts,
      })),
      categories: M.CATEGORIES.map((c, idx) => ({
        id: c.id,
        dbId: `cat_lu_${c.id}`,
        storeId,
        slug: c.id,
        label: c.label,
        sortOrder: idx,
        active: true,
      })),
      products: M.MENU_ITEMS.map((item, idx) => ({
        ...clone(item),
        storeId,
        available: item.available !== false,
        featured: Boolean(item.featured),
        allowExtras: item.allowExtras !== false,
        sortOrder: idx,
        createdAt: ts,
        updatedAt: ts,
      })),
      addons: M.ADDONS.map((a, idx) => ({
        ...clone(a),
        storeId,
        available: a.available !== false,
        sortOrder: idx,
      })),
      zones: M.DEFAULT_DELIVERY_ZONES.map((z, idx) => ({
        ...clone(z),
        storeId,
        sortOrder: idx,
      })),
      users: [],
      sessions: {},
      orders: [],
      messages: [],
      auditLogs: [],
    };
  }

  function loadStaticDb() {
    try {
      const raw = localStorage.getItem(STATIC_DB_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.stores) && parsed.stores.length > 0) {
          return parsed;
        }
      }
    } catch {
      // rebuild seed
    }
    const seed = buildStoreSeed();
    saveStaticDb(seed);
    return seed;
  }

  function saveStaticDb(db) {
    try {
      localStorage.setItem(STATIC_DB_KEY, JSON.stringify(db));
    } catch {
      throw new Error('Limite de armazenamento do navegador atingido. Remova fotos grandes ou use o servidor local.');
    }
  }

  function pushAudit(db, storeId, actor, action, details) {
    const nextId = (db.auditLogs[0]?.id || 0) + 1;
    db.auditLogs.unshift({
      id: nextId,
      storeId: storeId || null,
      actorUserId: actor?.id || null,
      actorRole: actor?.role || 'system',
      action,
      details: details || {},
      createdAt: nowIso(),
    });
    if (db.auditLogs.length > 150) db.auditLogs.length = 150;
  }

  function stripSensitiveUser(u) {
    if (!u) return null;
    return { ...u };
  }

  function staticGetAuthUser(db) {
    const tok = getStaticSessionId();
    if (!tok) return null;
    const uidRef = db.sessions?.[tok];
    if (!uidRef) return null;
    const u = db.users.find((x) => x.id === uidRef && x.active !== false);
    return u ? stripSensitiveUser(u) : null;
  }

  function decorateStoreWithPrep(store, products) {
    const prepStats = M.computeStorePrepStats(products, store);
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

  function findStoreOrThrow(db, slug) {
    const store = db.stores.find((s) => s.slug === slug);
    if (!store) throw new Error('Estabelecimento não encontrado.');
    return store;
  }

  function requireStaticManager(db, store) {
    const u = staticGetAuthUser(db);
    if (!u) throw new Error('Faça login para continuar.');
    if (u.role === 'platform_admin') return u;
    if (u.role === 'store_owner' && u.storeId === store.id) return u;
    throw new Error('Acesso restrito aos responsáveis deste estabelecimento.');
  }

  function normalizeIngredientsInput(raw) {
    const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[,\n;]+/);
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      const clean = M.sanitizeText(item, 60);
      const key = clean.toLowerCase();
      if (!clean || seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
    }
    return out;
  }

  async function apiFetch(url, options = {}) {
    const headers = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.headers || {}),
    };

    const res = await fetch(url, {
      ...options,
      credentials: 'same-origin',
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'Erro ao comunicar com o servidor.');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function detectMode() {
    const params = new URLSearchParams(location.search);
    if (
      params.get('mode') === 'static' ||
      location.hostname.endsWith('.github.io') ||
      location.protocol === 'file:'
    ) {
      mode = 'static';
      return 'static';
    }
    try {
      const res = await fetch('api/health', { cache: 'no-store' });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const json = await res.json().catch(() => null);
        if (json && json.ok === true) {
          mode = 'api';
          return 'api';
        }
      }
    } catch {
      // fall back cleanly
    }
    mode = 'static';
    return 'static';
  }

  function compressImageFileToDataUrl(file, maxDim = 900, quality = 0.82) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
        return reject(new Error('Selecione uma imagem PNG, JPG ou WEBP.'));
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          const outMime = file.type === 'image/png' && width <= 600 ? 'image/png' : 'image/jpeg';
          resolve(canvas.toDataURL(outMime, quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function toPublicZoneQuote(zone) {
    if (!zone) return null;
    return {
      id: zone.id,
      name: zone.name,
      fee: Math.max(0, Number(zone.fee) || 0),
      extraMinutes: Math.max(0, Number(zone.extraMinutes) || 0),
    };
  }

  function prefixForSlug(slug) {
    if (slug === 'lu-burguers') return 'LB';
    const parts = String(slug || 'st').split('-').filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return String(slug || 'ST').replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || 'ST';
  }

  const client = {
    detectMode,
    getMode: () => mode,
    compressImageFileToDataUrl,

    async lookupCep(rawCep, slug) {
      const digits = M.normalizeBrCep(rawCep);
      if (digits.length !== 8) {
        throw new Error('Informe um CEP válido com 8 dígitos.');
      }
      if (mode === 'api') {
        const qs = slug ? `?store=${encodeURIComponent(slug)}` : '';
        return apiFetch(`api/cep/${digits}${qs}`);
      }
      const hood = M.PINDA_CEP_PREFIX_MAP?.[digits.slice(0, 5)];
      if (!hood) {
        throw new Error('CEP não localizado offline. Preencha o endereço manualmente.');
      }
      const info = {
        cep: M.formatBrCep(digits),
        street: '',
        neighborhood: hood,
        city: 'Pindamonhangaba',
        state: 'SP',
        complement: '',
        offline: true,
      };
      info.formatted = M.composeAddressFromCep(info, '', '');
      if (slug) {
        const db = loadStaticDb();
        const store = db.stores.find((s) => s.slug === slug);
        if (store) {
          const storeZones = db.zones.filter((z) => z.storeId === store.id);
          const matched = M.resolveDeliveryZoneForAddress(storeZones, info, {
            allowFallback: true,
          });
          info.deliveryZone = toPublicZoneQuote(matched);
        }
      }
      return info;
    },

    async quoteDelivery(slug, { address, cep } = {}) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/delivery-quote`, {
          method: 'POST',
          body: JSON.stringify({ address: address || '', cep: cep || '' }),
        });
      }
      const cleanAddr = String(address || '').trim();
      const cepDigits = M.normalizeBrCep(cep);
      if (cleanAddr.length < 3 && cepDigits.length !== 8) {
        return { deliveryZone: null };
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      const storeZones = db.zones.filter((z) => z.storeId === store.id);
      const matched = M.resolveDeliveryZoneForAddress(
        storeZones,
        { address: cleanAddr, cep: cepDigits },
        { allowFallback: cepDigits.length === 8 || cleanAddr.length >= 5 }
      );
      return { deliveryZone: toPublicZoneQuote(matched) };
    },

    async listPublicStores() {
      if (mode === 'api') return apiFetch('api/stores');
      const db = loadStaticDb();
      return db.stores.filter((s) => s.active !== false).map((s) => ({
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
    },

    async getStoreBootstrap(slug) {
      if (mode === 'api') return apiFetch(`api/stores/${encodeURIComponent(slug)}/bootstrap`);
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      const products = db.products.filter((p) => p.storeId === store.id);
      const storeZones = db.zones
        .filter((z) => z.storeId === store.id)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      const activeZones = storeZones.filter((z) => z.active !== false);
      const decorated = decorateStoreWithPrep(store, products);
      decorated.minDeliveryFee = activeZones.length
        ? Math.min(...activeZones.map((z) => Math.max(0, Number(z.fee) || 0)))
        : Math.max(0, Number(store.deliveryFee) || 0);
      const auth = staticGetAuthUser(db);
      const isMgr =
        auth &&
        (auth.role === 'platform_admin' ||
          (auth.role === 'store_owner' && auth.storeId === store.id));
      return {
        store: decorated,
        categories: db.categories.filter((c) => c.storeId === store.id).sort((a, b) => a.sortOrder - b.sortOrder),
        products: products.sort((a, b) => a.sortOrder - b.sortOrder),
        addons: db.addons.filter((a) => a.storeId === store.id).sort((a, b) => a.sortOrder - b.sortOrder),
        zones: isMgr ? storeZones : [],
        photos: db.photos.filter((p) => p.storeId === store.id).sort((a, b) => a.sortOrder - b.sortOrder),
      };
    },

    async loginStaff(email, password) {
      if (mode === 'api') {
        return apiFetch('api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
      }
      throw new Error('O acesso administrativo requer o servidor autenticado conectado ao banco de dados.');
    },

    async loginCustomer(payload) {
      if (mode === 'api') {
        return apiFetch('api/auth/customer', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      const db = loadStaticDb();
      const phone = M.normalizeBrPhone(payload.phone);
      if (phone.length < 10 || phone.length > 11) {
        throw new Error('Informe um WhatsApp válido com DDD.');
      }
      const ts = nowIso();
      let user = db.users.find((u) => u.role === 'customer' && u.phone === phone);
      if (user) {
        if (payload.name && payload.name.trim().length >= 2) user.name = payload.name.trim();
        if (payload.address !== undefined) user.defaultAddress = M.sanitizeText(payload.address, 220);
        if (payload.zoneId !== undefined) user.defaultZoneId = M.sanitizeText(payload.zoneId, 80);
        user.updatedAt = ts;
      } else {
        user = {
          id: uid('usr'),
          role: 'customer',
          storeId: null,
          name: M.sanitizeText(payload.name || 'Cliente', 80),
          email: null,
          phone,
          defaultAddress: M.sanitizeText(payload.address || '', 220),
          defaultZoneId: M.sanitizeText(payload.zoneId || '', 80),
          active: true,
          createdAt: ts,
          updatedAt: ts,
        };
        db.users.push(user);
      }
      const tok = uid('sess');
      db.sessions[tok] = user.id;
      saveStaticDb(db);
      setStaticSessionId(tok);
      return { user: stripSensitiveUser(user) };
    },

    async enterDemoRole(role, storeSlug = 'lu-burguers') {
      if (role !== 'customer' && role !== 'store_owner') {
        throw new Error('Perfil não permitido no modo teste.');
      }
      if (mode === 'api') {
        return apiFetch('api/auth/demo', {
          method: 'POST',
          body: JSON.stringify({ role, storeSlug }),
        });
      }
      const db = loadStaticDb();
      const targetStore = db.stores.find((s) => s.slug === storeSlug) || db.stores[0];
      if (!targetStore) throw new Error('Estabelecimento não encontrado.');
      const ts = nowIso();
      if (role === 'customer') {
        let user = db.users.find((u) => u.role === 'customer' && u.phone === '12999990001');
        if (!user) {
          user = {
            id: uid('usr'),
            role: 'customer',
            storeId: null,
            name: 'Cliente Teste',
            email: null,
            phone: '12999990001',
            defaultAddress: 'Rua Central, 100 — Centro',
            defaultZoneId: 'centro',
            active: true,
            createdAt: ts,
            updatedAt: ts,
          };
          db.users.push(user);
        }
        const tok = uid('sess');
        db.sessions[tok] = user.id;
        saveStaticDb(db);
        setStaticSessionId(tok);
        return { user: stripSensitiveUser(user), storeSlug: targetStore.slug };
      }
      let owner = db.users.find(
        (u) => u.role === 'store_owner' && u.storeId === targetStore.id
      );
      if (!owner) {
        owner = {
          id: uid('usr'),
          role: 'store_owner',
          storeId: targetStore.id,
          name: `${targetStore.name} (Modo Teste)`,
          email: null,
          phone: targetStore.whatsapp || '',
          defaultAddress: '',
          defaultZoneId: '',
          active: true,
          createdAt: ts,
          updatedAt: ts,
        };
        db.users.push(owner);
      }
      const tok = uid('sess');
      db.sessions[tok] = owner.id;
      saveStaticDb(db);
      setStaticSessionId(tok);
      return { user: stripSensitiveUser(owner), storeSlug: targetStore.slug };
    },

    async getMe() {
      if (mode === 'api') {
        return apiFetch('api/auth/me');
      }
      const db = loadStaticDb();
      const user = staticGetAuthUser(db);
      if (!user) return { user: null, storeSlug: null, demoEnabled: true };
      const store = user.storeId ? db.stores.find((s) => s.id === user.storeId) : null;
      return { user, storeSlug: store ? store.slug : null, demoEnabled: true };
    },

    async updateProfile(patch) {
      if (mode === 'api') {
        return apiFetch('api/auth/profile', {
          method: 'PUT',
          body: JSON.stringify(patch),
        });
      }
      const db = loadStaticDb();
      const auth = staticGetAuthUser(db);
      if (!auth) throw new Error('Faça login para atualizar o perfil.');
      const user = db.users.find((u) => u.id === auth.id);
      if (patch.name !== undefined) user.name = M.sanitizeText(patch.name, 80) || user.name;
      if (patch.phone !== undefined) user.phone = M.normalizeBrPhone(patch.phone);
      if (patch.defaultAddress !== undefined) user.defaultAddress = M.sanitizeText(patch.defaultAddress, 220);
      if (patch.defaultZoneId !== undefined) user.defaultZoneId = M.sanitizeText(patch.defaultZoneId, 80);
      user.updatedAt = nowIso();
      saveStaticDb(db);
      return { user: stripSensitiveUser(user) };
    },

    async logout() {
      if (mode === 'api') {
        await apiFetch('api/auth/logout', { method: 'POST' }).catch(() => {});
        return { ok: true };
      }
      const db = loadStaticDb();
      const tok = getStaticSessionId();
      if (tok && db.sessions[tok]) delete db.sessions[tok];
      saveStaticDb(db);
      setStaticSessionId('');
      return { ok: true };
    },

    // Platform Admin
    async getPlatformOverview() {
      if (mode === 'api') return apiFetch('api/platform/overview');
      const db = loadStaticDb();
      const stores = db.stores.map((s) => {
        const sOrders = db.orders.filter((o) => o.storeId === s.id);
        return {
          ...s,
          stats: {
            totalOrders: sOrders.length,
            newOrders: sOrders.filter((o) => o.status === 'novo').length,
            revenue: sOrders.filter((o) => o.status !== 'cancelado').reduce((sum, o) => sum + (Number(o.total) || 0), 0),
            activeProducts: db.products.filter((p) => p.storeId === s.id && p.available !== false).length,
          },
        };
      });
      return {
        totalStores: stores.length,
        activeStores: stores.filter((s) => s.active !== false).length,
        totalOrders: db.orders.length,
        newOrders: db.orders.filter((o) => o.status === 'novo').length,
        totalRevenue: db.orders.filter((o) => o.status !== 'cancelado').reduce((s, o) => s + (Number(o.total) || 0), 0),
        users: {
          admins: db.users.filter((u) => u.role === 'platform_admin').length,
          storeOwners: db.users.filter((u) => u.role === 'store_owner').length,
          customers: db.users.filter((u) => u.role === 'customer').length,
        },
        totalMessages: db.messages.length,
        stores,
      };
    },

    async createPlatformStore(payload) {
      if (mode === 'api') {
        return apiFetch('api/platform/stores', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      const db = loadStaticDb();
      const actor = staticGetAuthUser(db);
      if (!actor || actor.role !== 'platform_admin') throw new Error('Acesso restrito.');
      const name = M.sanitizeText(payload.name, 60);
      const slug = M.slugify(payload.slug || name);
      if (!name || !slug) throw new Error('Nome inválido.');
      if (db.stores.some((s) => s.slug === slug)) throw new Error('Slug já em uso.');
      const ts = nowIso();
      const id = uid('store');
      const store = {
        ...clone(M.DEFAULT_STORE_CONFIG),
        id,
        slug,
        name,
        since: M.sanitizeText(payload.since || 'Novo parceiro', 30),
        subtitle: M.sanitizeText(payload.subtitle || 'Peça pelo cardápio digital', 100),
        city: M.sanitizeText(payload.city || 'Sua Cidade - SP', 80),
        address: M.sanitizeText(payload.address || payload.city || 'Sua Cidade - SP', 160),
        whatsapp: M.normalizeBrPhone(payload.whatsapp || ''),
        primaryColor: /^#[0-9a-f]{6}$/i.test(payload.primaryColor || '') ? payload.primaryColor : '#e86614',
        plan: payload.plan || 'pro',
        rating: '5,0',
        reviewCount: 0,
        active: true,
        createdAt: ts,
        updatedAt: ts,
      };
      db.stores.push(store);
      db.categories.push(
        { id: 'destaques', dbId: uid('cat'), storeId: id, slug: 'destaques', label: 'Destaques', sortOrder: 0, active: true },
        { id: 'lanches', dbId: uid('cat'), storeId: id, slug: 'lanches', label: 'Lanches', sortOrder: 1, active: true },
        { id: 'bebidas', dbId: uid('cat'), storeId: id, slug: 'bebidas', label: 'Bebidas', sortOrder: 2, active: true }
      );
      db.zones.push({
        id: uid('zone'),
        storeId: id,
        name: 'Centro',
        neighborhoods: 'Região central',
        fee: Number(payload.deliveryFee) || 5,
        extraMinutes: 15,
        active: true,
        sortOrder: 0,
      });
      let owner = null;
      if (payload.ownerEmail) {
        owner = {
          id: uid('usr'),
          role: 'store_owner',
          storeId: id,
          name: M.sanitizeText(payload.ownerName || `${name} (Loja)`, 80),
          email: payload.ownerEmail.trim().toLowerCase(),
          phone: store.whatsapp,
          defaultAddress: '',
          defaultZoneId: '',
          active: true,
          createdAt: ts,
          updatedAt: ts,
        };
        db.users.push(owner);
      }
      pushAudit(db, id, actor, 'store_created', { slug, name });
      saveStaticDb(db);
      return { store, owner: stripSensitiveUser(owner) };
    },

    async updatePlatformStoreMeta(storeId, patch) {
      if (mode === 'api') {
        return apiFetch(`api/platform/stores/${encodeURIComponent(storeId)}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
      }
      const db = loadStaticDb();
      const actor = staticGetAuthUser(db);
      if (!actor || actor.role !== 'platform_admin') throw new Error('Acesso restrito.');
      const st = db.stores.find((s) => s.id === storeId);
      if (!st) throw new Error('Estabelecimento não encontrado.');
      if (patch.active !== undefined) st.active = Boolean(patch.active);
      if (patch.plan) st.plan = patch.plan;
      if (patch.primaryColor) st.primaryColor = patch.primaryColor;
      st.updatedAt = nowIso();
      pushAudit(db, storeId, actor, 'store_meta_updated', patch);
      saveStaticDb(db);
      return st;
    },

    async listPlatformUsers(role) {
      if (mode === 'api') {
        return apiFetch(`api/platform/users${role ? '?role=' + encodeURIComponent(role) : ''}`);
      }
      const db = loadStaticDb();
      return (role ? db.users.filter((u) => u.role === role) : db.users).map(stripSensitiveUser);
    },

    async createPlatformUser(payload) {
      if (mode === 'api') {
        return apiFetch('api/platform/users', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      const db = loadStaticDb();
      const actor = staticGetAuthUser(db);
      if (!actor || actor.role !== 'platform_admin') throw new Error('Acesso restrito.');
      const email = String(payload.email || '').trim().toLowerCase();
      if (db.users.some((u) => u.email && u.email.toLowerCase() === email)) {
        throw new Error('E-mail já cadastrado.');
      }
      const ts = nowIso();
      const user = {
        id: uid('usr'),
        role: payload.role,
        storeId: payload.role === 'store_owner' ? payload.storeId : null,
        name: M.sanitizeText(payload.name, 80),
        email,
        phone: M.normalizeBrPhone(payload.phone || ''),
        defaultAddress: '',
        defaultZoneId: '',
        active: true,
        createdAt: ts,
        updatedAt: ts,
      };
      db.users.push(user);
      pushAudit(db, user.storeId, actor, 'staff_user_created', { email, role: user.role });
      saveStaticDb(db);
      return stripSensitiveUser(user);
    },

    async listAuditLogs(limit = 50) {
      if (mode === 'api') return apiFetch(`api/platform/audit?limit=${limit}`);
      const db = loadStaticDb();
      return db.auditLogs.slice(0, limit);
    },

    // Store Config & Photos
    async updateStoreConfig(slug, patch) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/config`, {
          method: 'PUT',
          body: JSON.stringify(patch),
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      const actor = requireStaticManager(db, store);
      Object.assign(store, {
        ...patch,
        whatsapp: patch.whatsapp !== undefined ? M.normalizeBrPhone(patch.whatsapp) : store.whatsapp,
        updatedAt: nowIso(),
      });
      pushAudit(db, store.id, actor, 'store_config_updated', { name: store.name });
      saveStaticDb(db);
      return decorateStoreWithPrep(store, db.products.filter((p) => p.storeId === store.id));
    },

    async uploadImage(slug, dataUrl) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/uploads`, {
          method: 'POST',
          body: JSON.stringify({ dataUrl }),
        });
      }
      if (!M.isSafeImageUrl(dataUrl)) throw new Error('Imagem inválida.');
      return { url: dataUrl };
    },

    async addStorePhoto(slug, payload) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/photos`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      requireStaticManager(db, store);
      const url = payload.dataUrl || payload.url;
      if (!M.isSafeImageUrl(url)) throw new Error('Foto inválida.');
      const photo = {
        id: uid('photo'),
        storeId: store.id,
        url,
        caption: M.sanitizeText(payload.caption || 'Foto do espaço', 80),
        sortOrder: db.photos.filter((p) => p.storeId === store.id).length,
        createdAt: nowIso(),
      };
      db.photos.push(photo);
      saveStaticDb(db);
      return photo;
    },

    async deleteStorePhoto(slug, photoId) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/photos/${encodeURIComponent(photoId)}`, {
          method: 'DELETE',
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      requireStaticManager(db, store);
      db.photos = db.photos.filter((p) => !(p.storeId === store.id && p.id === photoId));
      saveStaticDb(db);
      return { ok: true };
    },

    // Categories
    async createCategory(slug, payload) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/categories`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      requireStaticManager(db, store);
      const cSlug = M.slugify(payload.slug || payload.label);
      const cat = {
        id: cSlug,
        dbId: uid('cat'),
        storeId: store.id,
        slug: cSlug,
        label: M.sanitizeText(payload.label, 40),
        sortOrder: db.categories.filter((c) => c.storeId === store.id).length,
        active: true,
      };
      db.categories.push(cat);
      saveStaticDb(db);
      return cat;
    },

    async deleteCategory(slug, catId) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/categories/${encodeURIComponent(catId)}`, {
          method: 'DELETE',
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      requireStaticManager(db, store);
      db.categories = db.categories.filter((c) => !(c.storeId === store.id && (c.id === catId || c.dbId === catId)));
      saveStaticDb(db);
      return { ok: true };
    },

    // Products
    async createProduct(slug, payload) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/products`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      const actor = requireStaticManager(db, store);
      const ts = nowIso();
      const priceVal =
        payload.price === null || payload.price === undefined || payload.price === ''
          ? null
          : Number(String(payload.price).replace(',', '.'));
      const prod = {
        id: `${M.slugify(payload.name) || 'item'}-${Math.random().toString(36).slice(2, 5)}`,
        storeId: store.id,
        category: payload.category || 'hamburgueres',
        name: M.sanitizeText(payload.name, 80),
        description: M.sanitizeText(payload.description || '', 280),
        ingredients: normalizeIngredientsInput(payload.ingredients),
        price: priceVal,
        prepTimeMinutes: Math.max(1, Number(payload.prepTimeMinutes) || 15),
        image: payload.image || { type: 'img', src: payload.imageUrl || 'img/hero.jpg' },
        featured: Boolean(payload.featured),
        allowExtras: payload.allowExtras !== false,
        available: payload.available !== false,
        sortOrder: db.products.filter((p) => p.storeId === store.id).length,
        createdAt: ts,
        updatedAt: ts,
      };
      db.products.push(prod);
      pushAudit(db, store.id, actor, 'product_created', { id: prod.id, name: prod.name });
      saveStaticDb(db);
      return prod;
    },

    async updateProduct(slug, prodId, payload) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/products/${encodeURIComponent(prodId)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      requireStaticManager(db, store);
      const prod = db.products.find((p) => p.storeId === store.id && p.id === prodId);
      if (!prod) throw new Error('Produto não encontrado.');
      if (payload.name !== undefined) prod.name = M.sanitizeText(payload.name, 80);
      if (payload.category !== undefined) prod.category = payload.category;
      if (payload.description !== undefined) prod.description = M.sanitizeText(payload.description, 280);
      if (payload.ingredients !== undefined) prod.ingredients = normalizeIngredientsInput(payload.ingredients);
      if (payload.price !== undefined) {
        prod.price = payload.price === null || payload.price === '' ? null : Number(String(payload.price).replace(',', '.'));
      }
      if (payload.prepTimeMinutes !== undefined) prod.prepTimeMinutes = Math.max(1, Number(payload.prepTimeMinutes) || 15);
      if (payload.image !== undefined) prod.image = payload.image;
      if (payload.featured !== undefined) prod.featured = Boolean(payload.featured);
      if (payload.allowExtras !== undefined) prod.allowExtras = Boolean(payload.allowExtras);
      if (payload.available !== undefined) prod.available = Boolean(payload.available);
      prod.updatedAt = nowIso();
      saveStaticDb(db);
      return prod;
    },

    async deleteProduct(slug, prodId) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/products/${encodeURIComponent(prodId)}`, {
          method: 'DELETE',
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      requireStaticManager(db, store);
      db.products = db.products.filter((p) => !(p.storeId === store.id && p.id === prodId));
      saveStaticDb(db);
      return { ok: true };
    },

    // Addons
    async createAddon(slug, payload) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/addons`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      requireStaticManager(db, store);
      const addon = {
        id: `${M.slugify(payload.name) || 'extra'}-${Math.random().toString(36).slice(2, 5)}`,
        storeId: store.id,
        name: M.sanitizeText(payload.name, 60),
        price: Number(String(payload.price ?? 0).replace(',', '.')) || 0,
        available: true,
        sortOrder: db.addons.filter((a) => a.storeId === store.id).length,
      };
      db.addons.push(addon);
      saveStaticDb(db);
      return addon;
    },

    async deleteAddon(slug, addonId) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/addons/${encodeURIComponent(addonId)}`, {
          method: 'DELETE',
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      requireStaticManager(db, store);
      db.addons = db.addons.filter((a) => !(a.storeId === store.id && a.id === addonId));
      saveStaticDb(db);
      return { ok: true };
    },

    // Delivery Zones
    async createZone(slug, payload) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/zones`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      requireStaticManager(db, store);
      const zone = {
        id: `${M.slugify(payload.name) || 'zona'}-${Math.random().toString(36).slice(2, 5)}`,
        storeId: store.id,
        name: M.sanitizeText(payload.name, 80),
        neighborhoods: M.sanitizeText(payload.neighborhoods || '', 220),
        fee: Number(String(payload.fee ?? 0).replace(',', '.')) || 0,
        extraMinutes: Math.max(0, Number(payload.extraMinutes) || 0),
        active: payload.active !== false,
        sortOrder: db.zones.filter((z) => z.storeId === store.id).length,
      };
      db.zones.push(zone);
      saveStaticDb(db);
      return zone;
    },

    async updateZone(slug, zoneId, payload) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/zones/${encodeURIComponent(zoneId)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      requireStaticManager(db, store);
      const zone = db.zones.find((z) => z.storeId === store.id && z.id === zoneId);
      if (!zone) throw new Error('Região não encontrada.');
      if (payload.name !== undefined) zone.name = M.sanitizeText(payload.name, 80);
      if (payload.neighborhoods !== undefined) zone.neighborhoods = M.sanitizeText(payload.neighborhoods, 220);
      if (payload.fee !== undefined) zone.fee = Number(String(payload.fee).replace(',', '.')) || 0;
      if (payload.extraMinutes !== undefined) zone.extraMinutes = Math.max(0, Number(payload.extraMinutes) || 0);
      if (payload.active !== undefined) zone.active = Boolean(payload.active);
      saveStaticDb(db);
      return zone;
    },

    async deleteZone(slug, zoneId) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/zones/${encodeURIComponent(zoneId)}`, {
          method: 'DELETE',
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      requireStaticManager(db, store);
      db.zones = db.zones.filter((z) => !(z.storeId === store.id && z.id === zoneId));
      saveStaticDb(db);
      return { ok: true };
    },

    // Customers directory
    async listCustomers(slug, q = '') {
      if (mode === 'api') {
        const qs = q ? `?q=${encodeURIComponent(q)}` : '';
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/customers${qs}`);
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      requireStaticManager(db, store);
      const map = new Map();
      for (const o of db.orders.filter((x) => x.storeId === store.id)) {
        const key = M.normalizeBrPhone(o.customer?.phone);
        if (!map.has(key)) {
          map.set(key, {
            phone: key,
            name: o.customer?.name || 'Cliente',
            lastAddress: o.address || '',
            lastZone: o.deliveryZoneName || '',
            lastOrderCode: o.code || '',
            orderCount: 0,
            completedCount: 0,
            totalSpent: 0,
            lastOrderAt: o.createdAt,
          });
        }
        const entry = map.get(key);
        entry.orderCount += 1;
        if (o.status === 'concluido') entry.completedCount += 1;
        if (o.status !== 'cancelado') entry.totalSpent += Number(o.total) || 0;
        if (o.createdAt >= entry.lastOrderAt) {
          entry.lastOrderAt = o.createdAt;
          entry.lastAddress = o.address || entry.lastAddress;
          entry.lastZone = o.deliveryZoneName || entry.lastZone;
          entry.lastOrderCode = o.code || entry.lastOrderCode;
        }
      }
      let list = [...map.values()].sort((a, b) => (b.lastOrderAt || '').localeCompare(a.lastOrderAt || ''));
      const term = String(q || '').trim().toLowerCase();
      if (term) {
        const digits = M.normalizeBrPhone(term);
        list = list.filter((c) => c.name.toLowerCase().includes(term) || c.lastAddress.toLowerCase().includes(term) || (digits && M.normalizeBrPhone(c.phone).includes(digits)));
      }
      return list;
    },

    async getAnalytics(slug, params = {}) {
      if (mode === 'api') {
        const qs = new URLSearchParams();
        if (params.from) qs.set('from', params.from);
        if (params.to) qs.set('to', params.to);
        const q = qs.toString();
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/analytics${q ? '?' + q : ''}`);
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      requireStaticManager(db, store);
      let list = db.orders.filter((o) => o.storeId === store.id);
      if (params.from) list = list.filter((o) => (o.createdAt || '').slice(0, 10) >= params.from);
      if (params.to) list = list.filter((o) => (o.createdAt || '').slice(0, 10) <= params.to);
      const valid = list.filter((o) => o.status !== 'cancelado');
      const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
      const revenue = round2(valid.reduce((s, o) => s + (Number(o.total) || 0), 0));
      const deliveryFees = round2(valid.reduce((s, o) => s + (Number(o.deliveryFee) || 0), 0));
      const payMap = new Map();
      const modeMap = new Map();
      const itemMap = new Map();
      const dayMap = new Map();
      for (const o of valid) {
        const method = o.paymentMethod || 'outro';
        const pm = payMap.get(method) || { method, count: 0, total: 0 };
        pm.count += 1;
        pm.total += Number(o.total) || 0;
        payMap.set(method, pm);

        const dmKey = o.deliveryMode || 'entrega';
        const dm = modeMap.get(dmKey) || { mode: dmKey, count: 0, total: 0 };
        dm.count += 1;
        dm.total += Number(o.total) || 0;
        modeMap.set(dmKey, dm);

        const day = String(o.createdAt || '').slice(0, 10);
        if (day) {
          const dy = dayMap.get(day) || { day, orders: 0, revenue: 0 };
          dy.orders += 1;
          dy.revenue += Number(o.total) || 0;
          dayMap.set(day, dy);
        }

        for (const it of o.items || []) {
          const name = it.name || 'Item';
          const im = itemMap.get(name) || { name, qty: 0, total: 0 };
          im.qty += Number(it.qty) || 0;
          im.total += Number(it.lineTotal) || 0;
          itemMap.set(name, im);
        }
      }
      return {
        totalOrders: list.length,
        completedOrders: list.filter((o) => o.status === 'concluido').length,
        activeOrders: list.filter((o) => ['novo', 'confirmado', 'preparando', 'saiu'].includes(o.status)).length,
        cancelledOrders: list.filter((o) => o.status === 'cancelado').length,
        revenue,
        deliveryFees,
        averageTicket: valid.length ? round2(revenue / valid.length) : 0,
        byPayment: [...payMap.values()]
          .map((r) => ({ method: r.method, count: r.count, total: round2(r.total) }))
          .sort((a, b) => b.total - a.total),
        byDeliveryMode: [...modeMap.values()].map((r) => ({
          mode: r.mode,
          count: r.count,
          total: round2(r.total),
        })),
        topItems: [...itemMap.values()]
          .map((r) => ({ name: r.name, qty: r.qty, total: round2(r.total) }))
          .sort((a, b) => b.qty - a.qty || b.total - a.total)
          .slice(0, 10),
        daily: [...dayMap.values()]
          .map((r) => ({ day: r.day, orders: r.orders, revenue: round2(r.revenue) }))
          .sort((a, b) => b.day.localeCompare(a.day))
          .slice(0, 14),
      };
    },

    // Orders
    async listOrders(slug, params = {}) {
      if (mode === 'api') {
        const qs = new URLSearchParams();
        if (params.status) qs.set('status', params.status);
        if (params.phone) qs.set('phone', params.phone);
        if (params.from) qs.set('from', params.from);
        if (params.to) qs.set('to', params.to);
        const q = qs.toString();
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/orders${q ? '?' + q : ''}`);
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      const auth = staticGetAuthUser(db);
      if (!auth) return [];
      const products = db.products.filter((p) => p.storeId === store.id);
      const cfg = decorateStoreWithPrep(store, products);
      let list = db.orders.filter((o) => o.storeId === store.id);
      if (auth.role === 'customer') {
        const norm = M.normalizeBrPhone(auth.phone);
        list = list.filter((o) => M.normalizeBrPhone(o.customer?.phone) === norm);
      } else if (params.phone) {
        const norm = M.normalizeBrPhone(params.phone);
        list = list.filter((o) => M.normalizeBrPhone(o.customer?.phone) === norm);
      }
      if (params.status) list = list.filter((o) => o.status === params.status);
      return list.map((o) => M.decorateOrder(o, cfg));
    },

    async createOrder(slug, payload) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/orders`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      const products = db.products.filter((p) => p.storeId === store.id);
      const addons = db.addons.filter((a) => a.storeId === store.id);
      const zones = db.zones.filter((z) => z.storeId === store.id);
      const cfg = decorateStoreWithPrep(store, products);
      const maxNum = db.orders
        .filter((o) => o.storeId === store.id)
        .reduce((acc, o) => Math.max(acc, Number(o.orderNumber) || 1000), 1000);
      const order = M.buildOrderRecord(payload, cfg, products, addons, zones, maxNum + 1);
      order.storeId = store.id;
      order.code = `#${prefixForSlug(store.slug)}-${order.orderNumber}`;
      order.history = [
        { id: 1, fromStatus: null, toStatus: 'novo', actorRole: 'customer', note: 'Pedido criado', changedAt: order.createdAt },
      ];
      db.orders.unshift(order);
      pushAudit(db, store.id, staticGetAuthUser(db), 'order_created', { code: order.code, total: order.total });
      saveStaticDb(db);
      return M.decorateOrder(order, cfg);
    },

    async editOrder(slug, orderId, payload) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/orders/${encodeURIComponent(orderId)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      const auth = staticGetAuthUser(db);
      const idx = db.orders.findIndex((o) => o.storeId === store.id && o.id === orderId);
      if (idx === -1) throw new Error('Pedido não encontrado.');
      const cur = db.orders[idx];
      if (auth?.role === 'customer' && cur.status !== 'novo') {
        throw new Error('Pedido já está em andamento e não pode mais ser editado.');
      }
      const products = db.products.filter((p) => p.storeId === store.id);
      const addons = db.addons.filter((a) => a.storeId === store.id);
      const zones = db.zones.filter((z) => z.storeId === store.id);
      const cfg = decorateStoreWithPrep(store, products);
      const merged = {
        customer: {
          name: payload.customer?.name || cur.customer.name,
          phone: payload.customer?.phone || cur.customer.phone,
        },
        deliveryMode: payload.deliveryMode || cur.deliveryMode,
        deliveryZoneId: payload.deliveryZoneId !== undefined ? payload.deliveryZoneId : cur.deliveryZoneId,
        address: payload.address !== undefined ? payload.address : cur.address,
        paymentMethod: payload.paymentMethod || cur.paymentMethod,
        changeFor: payload.changeFor !== undefined ? payload.changeFor : cur.changeFor,
        items:
          Array.isArray(payload.items) && payload.items.length > 0
            ? payload.items
            : cur.items.map((it) => ({
                id: it.id,
                qty: it.qty,
                extraIds: (it.extras || []).map((e) => e.id),
                removedIngredients: it.removedIngredients || [],
                notes: it.notes || '',
              })),
      };
      const rebuilt = M.buildOrderRecord(merged, cfg, products, addons, zones, cur.orderNumber);
      const next = {
        ...cur,
        ...rebuilt,
        id: cur.id,
        code: cur.code,
        createdAt: cur.createdAt,
        updatedAt: nowIso(),
        status: cur.status,
        storeId: store.id,
        history: [
          ...(cur.history || []),
          {
            id: (cur.history?.length || 0) + 1,
            fromStatus: cur.status,
            toStatus: cur.status,
            actorRole: auth?.role || 'customer',
            note: 'Pedido editado',
            changedAt: nowIso(),
          },
        ],
      };
      db.orders[idx] = next;
      saveStaticDb(db);
      return M.decorateOrder(next, cfg);
    },

    async updateOrderStatus(slug, orderId, patch) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/orders/${encodeURIComponent(orderId)}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      const auth = staticGetAuthUser(db);
      const idx = db.orders.findIndex((o) => o.storeId === store.id && o.id === orderId);
      if (idx === -1) throw new Error('Pedido não encontrado.');
      const cur = db.orders[idx];
      if (auth?.role === 'customer' && (patch.status !== 'cancelado' || cur.status !== 'novo')) {
        throw new Error('Cliente só pode cancelar pedidos pendentes.');
      }
      const prevStatus = cur.status;
      if (patch.status) cur.status = patch.status;
      if (auth?.role !== 'customer') {
        if (patch.etaMinutes !== undefined) cur.etaMinutes = M.sanitizeText(patch.etaMinutes, 20);
        if (patch.storeNote !== undefined) cur.storeNote = M.sanitizeText(patch.storeNote, 180);
      }
      cur.updatedAt = nowIso();
      if (prevStatus !== cur.status) {
        cur.history = [
          ...(cur.history || []),
          {
            id: (cur.history?.length || 0) + 1,
            fromStatus: prevStatus,
            toStatus: cur.status,
            actorRole: auth?.role || 'store_owner',
            note: cur.storeNote || `Status: ${M.ORDER_STATUSES[cur.status]?.label || cur.status}`,
            changedAt: cur.updatedAt,
          },
        ];
      }
      saveStaticDb(db);
      const cfg = decorateStoreWithPrep(store, db.products.filter((p) => p.storeId === store.id));
      return M.decorateOrder(cur, cfg);
    },

    async deleteOrder(slug, orderId) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/orders/${encodeURIComponent(orderId)}`, {
          method: 'DELETE',
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      requireStaticManager(db, store);
      db.orders = db.orders.filter((o) => !(o.storeId === store.id && o.id === orderId));
      saveStaticDb(db);
      return { ok: true };
    },

    // Chat Messages
    async listMessageThreads(slug) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/messages`);
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      const list = db.messages.filter((m) => m.storeId === store.id);
      const map = new Map();
      for (const m of list) {
        if (!map.has(m.customerPhone)) {
          map.set(m.customerPhone, {
            customerPhone: m.customerPhone,
            customerName: m.customerName || 'Cliente',
            messageCount: 0,
            unreadCount: 0,
            lastAt: m.createdAt,
            lastBody: m.body,
            lastSenderRole: m.senderRole,
          });
        }
        const t = map.get(m.customerPhone);
        t.messageCount += 1;
        if (m.senderRole === 'customer' && !m.readByStore) t.unreadCount += 1;
        if (m.createdAt >= t.lastAt) {
          t.lastAt = m.createdAt;
          t.lastBody = m.body;
          t.lastSenderRole = m.senderRole;
        }
      }
      const threads = [...map.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
      return { threads, unreadCount: threads.reduce((s, t) => s + t.unreadCount, 0) };
    },

    async listMessages(slug, phone) {
      if (mode === 'api') {
        const q = phone ? `?phone=${encodeURIComponent(phone)}` : '';
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/messages${q}`);
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      const auth = staticGetAuthUser(db);
      if (!auth) return { messages: [], unreadCount: 0 };
      const targetPhone =
        auth.role === 'customer' ? M.normalizeBrPhone(auth.phone) : M.normalizeBrPhone(phone);
      const messages = db.messages.filter(
        (m) => m.storeId === store.id && m.customerPhone === targetPhone
      );
      const unreadCount =
        auth.role === 'customer'
          ? messages.filter((m) => m.senderRole !== 'customer' && !m.readByCustomer).length
          : messages.filter((m) => m.senderRole === 'customer' && !m.readByStore).length;
      return { messages, unreadCount };
    },

    async sendMessage(slug, payload) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/messages`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      const auth = staticGetAuthUser(db);
      if (!auth) throw new Error('Entre para enviar mensagens.');
      const isCust = auth.role === 'customer';
      const targetPhone = isCust
        ? M.normalizeBrPhone(auth.phone)
        : M.normalizeBrPhone(payload.customerPhone);
      const msg = {
        id: uid('msg'),
        storeId: store.id,
        customerPhone: targetPhone,
        customerName: isCust ? auth.name : payload.customerName || 'Cliente',
        orderId: payload.orderId || null,
        senderRole: auth.role,
        senderName: auth.name || (isCust ? 'Cliente' : store.name),
        body: M.sanitizeText(payload.body, 600),
        readByStore: !isCust,
        readByCustomer: isCust,
        createdAt: nowIso(),
      };
      if (!msg.body) throw new Error('Escreva uma mensagem.');
      db.messages.push(msg);
      saveStaticDb(db);
      return msg;
    },

    async markMessagesRead(slug, phone) {
      if (mode === 'api') {
        return apiFetch(`api/stores/${encodeURIComponent(slug)}/messages/read`, {
          method: 'POST',
          body: JSON.stringify({ customerPhone: phone }),
        });
      }
      const db = loadStaticDb();
      const store = findStoreOrThrow(db, slug);
      const auth = staticGetAuthUser(db);
      if (!auth) return { ok: true };
      const target =
        auth.role === 'customer' ? M.normalizeBrPhone(auth.phone) : M.normalizeBrPhone(phone);
      for (const m of db.messages) {
        if (m.storeId === store.id && m.customerPhone === target) {
          if (auth.role === 'customer') m.readByCustomer = true;
          else m.readByStore = true;
        }
      }
      saveStaticDb(db);
      return { ok: true };
    },
  };

  root.LU_CLIENT = client;
})(typeof globalThis !== 'undefined' ? globalThis : window);
