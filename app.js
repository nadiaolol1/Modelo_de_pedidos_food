(() => {
  const {
    DEFAULT_STORE_CONFIG,
    CATEGORIES,
    ADDONS,
    MENU_ITEMS,
    ORDER_STATUSES,
    decorateOrder,
    buildOrderRecord,
  } = window.LU_MENU_DATA;

  const MENU_MAP = new Map(MENU_ITEMS.map((item) => [item.id, item]));
  const ADDON_MAP = new Map(ADDONS.map((addon) => [addon.id, addon]));

  const STORAGE_KEYS = {
    bag: 'lu_burguers_bag_v1',
    user: 'lu_burguers_user_v1',
    mode: 'lu_burguers_mode_v1',
    orders: 'lu_burguers_orders_v1',
    config: 'lu_burguers_config_v1',
  };

  function readStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeStorage(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // ignore storage quota errors
    }
  }

  const state = {
    view: 'menu',
    prevView: 'menu',
    ordersTab: 'customer',
    storeFilter: 'all',
    config: { ...DEFAULT_STORE_CONFIG },
    backendMode: 'checking',
    orders: [],
    bag: readStorage(STORAGE_KEYS.bag, []),
    user: readStorage(STORAGE_KEYS.user, null),
    deliveryMode: readStorage(STORAGE_KEYS.mode, 'entrega'),
    activeCategory: 'destaques',
    searchQuery: '',
    unitOpen: false,
    hoursOpen: false,
    spaceOpen: false,
    settingsOpen: false,
    pendingDeleteId: '',
    authStep: 'phone',
    authPhoneDraft: '',
    modalItem: null,
    modalQty: 1,
    modalExtras: new Set(),
    modalNotes: '',
    checkoutPayment: 'pix',
    checkoutName: '',
    checkoutPhone: '',
    checkoutAddress: '',
    checkoutChangeFor: '',
    checkoutError: '',
    checkoutSubmitting: false,
  };

  let pollTimer = null;
  let toastTimer = null;

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function digitsOnly(str) {
    return String(str || '').replace(/\D/g, '');
  }

  function formatBrPhone(raw) {
    const d = digitsOnly(raw).replace(/^55(?=\d{10,11}$)/, '').slice(0, 11);
    if (!d) return '';
    if (d.length <= 2) return `(${d}`;
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }

  function formatBRL(value) {
    const num = Number(value) || 0;
    return 'R$ ' + num.toFixed(2).replace('.', ',');
  }

  function formatDateTime(iso) {
    try {
      const dt = new Date(iso);
      return dt.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }

  function renderThumb(image, alt, sizeClass) {
    const safeAlt = escapeHtml(alt || 'Item Lu Burguers');
    if (image && image.type === 'sprite') {
      const pos = escapeHtml(image.pos || '50% 0%');
      const bg = escapeHtml(image.bg || '#1d1916');
      return `<div class="thumb ${sizeClass}" style="background:${bg}" role="img" aria-label="${safeAlt}"><div class="thumb-sprite" style="background-image:url(${escapeHtml(image.src)});background-position:${pos}"></div></div>`;
    }
    const src = escapeHtml(image && image.src ? image.src : 'img/burger_solo.png');
    return `<div class="thumb ${sizeClass}"><img loading="lazy" decoding="async" src="${src}" alt="${safeAlt}"></div>`;
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  function isStoreOpenNow() {
    if (state.config.statusMode === 'open') return true;
    if (state.config.statusMode === 'closed') return false;
    const now = new Date();
    const mapDay = [6, 0, 1, 2, 3, 4, 5]; // JS Sun=0 -> hours[6]
    const h = state.config.hours[mapDay[now.getDay()]];
    if (!h || h.closed || !h.open || !h.close) return false;
    const cur = now.getHours() * 60 + now.getMinutes();
    const [oh, om] = h.open.split(':').map(Number);
    const [ch, cm] = h.close.split(':').map(Number);
    return cur >= oh * 60 + om && cur <= ch * 60 + cm;
  }

  function getActiveUnit() {
    return (
      state.config.units.find((u) => u.id === state.config.activeUnitId) ||
      state.config.units[0] || {
        id: 'principal',
        name: 'Unidade Principal',
        city: state.config.name,
        address: 'Configure o endereço no Painel da Loja',
      }
    );
  }

  async function apiFetch(url, options) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Erro ao comunicar com o servidor.');
    }
    return data;
  }

  function getLocalConfig() {
    const saved = readStorage(STORAGE_KEYS.config, {});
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

  function getLocalOrders() {
    const list = readStorage(STORAGE_KEYS.orders, []);
    return Array.isArray(list) ? list : [];
  }

  async function detectBackendMode() {
    const params = new URLSearchParams(location.search);
    if (
      params.get('mode') === 'static' ||
      location.hostname.endsWith('.github.io') ||
      location.protocol === 'file:'
    ) {
      state.backendMode = 'static';
      return 'static';
    }
    try {
      const res = await fetch('api/health', { cache: 'no-store' });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const json = await res.json().catch(() => null);
        if (json && json.ok === true) {
          state.backendMode = 'api';
          return 'api';
        }
      }
    } catch {
      // fall back cleanly to static mode
    }
    state.backendMode = 'static';
    return 'static';
  }

  const storeService = {
    async getConfig() {
      if (state.backendMode === 'api') return apiFetch('api/config');
      return getLocalConfig();
    },
    async saveConfig(payload) {
      if (state.backendMode === 'api') {
        return apiFetch('api/config', {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      }
      const cur = getLocalConfig();
      const next = {
        ...cur,
        whatsapp: payload.whatsapp !== undefined ? payload.whatsapp : cur.whatsapp,
        deliveryFee:
          payload.deliveryFee !== undefined ? payload.deliveryFee : cur.deliveryFee,
        deliveryTime:
          payload.deliveryTime !== undefined ? payload.deliveryTime : cur.deliveryTime,
        pickupTime:
          payload.pickupTime !== undefined ? payload.pickupTime : cur.pickupTime,
        statusMode: payload.statusMode || cur.statusMode,
        promoText: payload.promoText !== undefined ? payload.promoText : cur.promoText,
        units: payload.unit
          ? cur.units.map((u) =>
              u.id === cur.activeUnitId
                ? {
                    ...u,
                    name: payload.unit.name || u.name,
                    address: payload.unit.address || u.address,
                  }
                : u
            )
          : cur.units,
      };
      writeStorage(STORAGE_KEYS.config, next);
      return next;
    },
    async listOrders() {
      if (state.backendMode === 'api') return apiFetch('api/orders');
      const cfg = getLocalConfig();
      return getLocalOrders().map((o) => decorateOrder(o, cfg));
    },
    async createOrder(payload) {
      if (state.backendMode === 'api') {
        return apiFetch('api/orders', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      const cfg = getLocalConfig();
      const list = getLocalOrders();
      const order = buildOrderRecord(payload, cfg, list);
      list.unshift(order);
      writeStorage(STORAGE_KEYS.orders, list);
      return decorateOrder(order, cfg);
    },
    async updateOrder(orderId, patch) {
      if (state.backendMode === 'api') {
        return apiFetch(`api/orders/${encodeURIComponent(orderId)}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
      }
      const cfg = getLocalConfig();
      const list = getLocalOrders();
      const idx = list.findIndex((o) => o.id === orderId);
      if (idx === -1) throw new Error('Pedido não encontrado.');
      const next = {
        ...list[idx],
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      list[idx] = next;
      writeStorage(STORAGE_KEYS.orders, list);
      return decorateOrder(next, cfg);
    },
    async deleteOrder(orderId) {
      if (state.backendMode === 'api') {
        return apiFetch(`api/orders/${encodeURIComponent(orderId)}`, {
          method: 'DELETE',
        });
      }
      const list = getLocalOrders();
      const next = list.filter((o) => o.id !== orderId);
      if (next.length === list.length) throw new Error('Pedido não encontrado.');
      writeStorage(STORAGE_KEYS.orders, next);
      return { ok: true };
    },
  };

  async function loadConfig() {
    try {
      state.config = await storeService.getConfig();
    } catch {
      // keep defaults if server offline momentarily
    }
    renderStoreHeader();
  }

  async function loadOrders() {
    try {
      state.orders = await storeService.listOrders();
    } catch {
      // ignore transient errors
    }
    renderBadges();
    if (state.view === 'orders') renderOrdersView();
  }

  function computeBagSummary() {
    let count = 0;
    let subtotal = 0;
    let hasConsultItems = false;
    for (const entry of state.bag) {
      const product = MENU_MAP.get(entry.id);
      if (!product) continue;
      count += entry.qty;
      let extrasSum = 0;
      if (product.allowExtras) {
        for (const eid of entry.extraIds || []) {
          const addon = ADDON_MAP.get(eid);
          if (addon) extrasSum += addon.price;
        }
      }
      if (product.price !== null) {
        subtotal += (product.price + extrasSum) * entry.qty;
      } else {
        hasConsultItems = true;
        subtotal += extrasSum * entry.qty;
      }
    }
    const fee =
      state.deliveryMode === 'entrega' && count > 0
        ? Number(state.config.deliveryFee) || 0
        : 0;
    return {
      count,
      subtotal: Math.round(subtotal * 100) / 100,
      deliveryFee: fee,
      total: Math.round((subtotal + fee) * 100) / 100,
      hasConsultItems,
    };
  }

  function saveBag() {
    writeStorage(STORAGE_KEYS.bag, state.bag);
    renderBadges();
    renderMenuSections();
  }

  function renderBadges() {
    const bagSum = computeBagSummary();
    const sBag = document.getElementById('sidebarBagCount');
    const mBag = document.getElementById('mobileBagCount');
    if (bagSum.count > 0) {
      sBag.textContent = String(bagSum.count);
      sBag.classList.remove('hidden');
      mBag.textContent = String(bagSum.count);
      mBag.classList.remove('hidden');
    } else {
      sBag.classList.add('hidden');
      mBag.classList.add('hidden');
    }

    const newCount = state.orders.filter((o) => o.status === 'novo').length;
    const sOrd = document.getElementById('sidebarOrdersBadge');
    const mOrd = document.getElementById('mobileOrdersBadge');
    const stOrd = document.getElementById('storeNewCountBadge');
    for (const el of [sOrd, mOrd, stOrd]) {
      if (!el) continue;
      if (newCount > 0) {
        el.textContent = String(newCount);
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    }

    const accTitle = document.getElementById('accountTitle');
    const accSub = document.getElementById('accountSub');
    const accAvatar = document.getElementById('accountAvatar');
    if (state.user && state.user.phone) {
      accTitle.textContent = state.user.name || 'Minha conta';
      accSub.textContent = '+55 ' + formatBrPhone(state.user.phone);
      const init = (state.user.name || 'U').trim().charAt(0).toUpperCase();
      accAvatar.textContent = init;
    } else {
      accTitle.textContent = 'Entrar';
      accSub.textContent = 'Peça com a sua conta';
      accAvatar.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-3.8 3.6-6 8-6s8 2.2 8 6"/></svg>';
    }
  }

  function renderStoreHeader() {
    document.getElementById('sidebarBrandName').textContent = state.config.name;
    document.getElementById('storeName').textContent = state.config.name;
    const badgeEl = document.getElementById('bannerBadge');
    const unit = getActiveUnit();
    if (badgeEl) {
      badgeEl.textContent = `${state.config.since || 'Desde 2001'} · ${(unit.city || 'Pindamonhangaba').replace(/\s*-\s*SP$/i, '')}`;
    }
    document.getElementById('storeSubtitle').textContent = state.config.subtitle;
    document.getElementById('storeRating').innerHTML = `<span>★ ${escapeHtml(state.config.rating)}</span><span class="muted-count">(${escapeHtml(state.config.reviewCount)})</span>`;

    const promoText = String(state.config.promoText || '').trim();
    const promoBar = document.getElementById('storePromoBar');
    if (promoBar) {
      promoBar.classList.toggle('hidden', !promoText);
      document.getElementById('storePromoText').textContent = promoText;
    }

    document.getElementById('storeMetaRow').innerHTML = `
      <span class="meta-item">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        ${escapeHtml(state.config.deliveryTime)}
      </span>
      <span class="meta-item">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>
        Retirada ${escapeHtml(state.config.pickupTime)}
      </span>
      <span class="meta-item">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6h3l2 5h-5V6zM5.5 17.5L9 10h6"/></svg>
        <strong>a partir de ${escapeHtml(formatBRL(state.config.deliveryFee))}</strong>
      </span>
    `;

    const addrEl = document.getElementById('storeAddressText');
    if (addrEl) {
      addrEl.textContent = unit.address || unit.city || 'Pindamonhangaba - SP';
    }

    const open = isStoreOpenNow();
    const statusBox = document.getElementById('statusBox');
    statusBox.classList.toggle('is-open', open);
    statusBox.classList.toggle('is-closed', !open);
    document.getElementById('storeStatusText').textContent = open
      ? 'Aberto agora'
      : 'Fechado agora';

    const hoursList = document.getElementById('hoursList');
    hoursList.classList.toggle('hidden', !state.hoursOpen);
    document.getElementById('hoursToggle').setAttribute('aria-expanded', String(state.hoursOpen));
    document.getElementById('hoursToggleLabel').textContent = state.hoursOpen
      ? 'Ver horários ⌃'
      : 'Ver horários ⌄';
    hoursList.innerHTML = state.config.hours
      .map(
        (h) => `
        <div class="hours-row">
          <span>${escapeHtml(h.day)}</span>
          <strong>${h.closed ? 'Fechado' : `${escapeHtml(h.open)} – ${escapeHtml(h.close)}`}</strong>
        </div>`
      )
      .join('');

    const spaceBody = document.getElementById('spaceBody');
    const spaceToggle = document.getElementById('spaceToggle');
    const spaceToggleLabel = document.getElementById('spaceToggleLabel');
    if (spaceBody && spaceToggle && spaceToggleLabel) {
      spaceBody.classList.toggle('hidden', !state.spaceOpen);
      spaceToggle.setAttribute('aria-expanded', String(state.spaceOpen));
      spaceToggleLabel.textContent = state.spaceOpen ? 'Ocultar fotos ⌃' : 'Ver fotos ⌄';
    }

    const waDigits = digitsOnly(state.config.whatsapp);
    const waHref = waDigits ? `https://wa.me/${waDigits.startsWith('55') ? waDigits : '55' + waDigits}` : '';
    const waText = waDigits ? formatBrPhone(waDigits) : '';
    const igHandle = state.config.instagram || '';
    const igHref = igHandle ? `https://instagram.com/${encodeURIComponent(igHandle.replace(/^@/, ''))}` : '';
    const fbHandle = state.config.facebook || '';
    const fbHref = fbHandle ? `https://facebook.com/${encodeURIComponent(fbHandle.replace(/^\//, ''))}` : '';
    const landline = state.config.phoneLandline || '';

    const spaceContacts = document.getElementById('spaceContacts');
    if (spaceContacts) {
      spaceContacts.innerHTML = [
        waHref ? `<a class="space-chip" href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer">WhatsApp ${escapeHtml(waText)}</a>` : '',
        landline ? `<span class="space-chip">Disk Lanches ${escapeHtml(landline)}</span>` : '',
        igHref ? `<a class="space-chip" href="${escapeHtml(igHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(igHandle)}</a>` : '',
        fbHref ? `<a class="space-chip" href="${escapeHtml(fbHref)}" target="_blank" rel="noopener noreferrer">fb${escapeHtml(fbHandle)}</a>` : '',
      ].filter(Boolean).join('');
    }

    const storeFooter = document.getElementById('storeFooter');
    if (storeFooter) {
      storeFooter.innerHTML = `
        <span><strong>${escapeHtml(state.config.name)}</strong> · ${escapeHtml(state.config.since || 'Desde 2001')} · ${escapeHtml(unit.city || 'Pindamonhangaba - SP')}</span>
        <div class="footer-links">
          ${waHref ? `<a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer">WhatsApp: ${escapeHtml(waText)}</a>` : ''}
          ${landline ? `<span>Disk: ${escapeHtml(landline)}</span>` : ''}
          ${igHref ? `<a href="${escapeHtml(igHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(igHandle)}</a>` : ''}
          ${fbHref ? `<a href="${escapeHtml(fbHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(fbHandle)}</a>` : ''}
        </div>
      `;
    }
  }

  function renderCategoryPills() {
    const container = document.getElementById('catPills');
    container.innerHTML = CATEGORIES.map(
      (cat) =>
        `<button type="button" class="cat-pill ${state.activeCategory === cat.id ? 'active' : ''}" data-cat="${escapeHtml(cat.id)}" role="tab" aria-selected="${state.activeCategory === cat.id}">${escapeHtml(cat.label)}</button>`
    ).join('');
  }

  function qtyInBag(itemId) {
    return state.bag
      .filter((entry) => entry.id === itemId)
      .reduce((sum, entry) => sum + entry.qty, 0);
  }

  function renderProductCard(item) {
    const priceText =
      item.price !== null ? formatBRL(item.price) : 'Consulte o preço';
    const qty = qtyInBag(item.id);
    return `
      <button type="button" class="product-card" data-open-item="${escapeHtml(item.id)}">
        <div class="product-info">
          <h3 class="product-name">${escapeHtml(item.name)}</h3>
          <p class="product-desc">${escapeHtml(item.description || '')}</p>
          <div class="product-bottom">
            <span class="product-price">${escapeHtml(priceText)}</span>
            ${qty > 0 ? `<span class="product-qty-pill">${qty} na sacola</span>` : ''}
          </div>
        </div>
        ${renderThumb(item.image, item.name, 'thumb-md')}
      </button>
    `;
  }

  function renderMenuSections() {
    const container = document.getElementById('menuSections');
    const q = state.searchQuery.trim().toLowerCase();

    if (q) {
      const matched = MENU_ITEMS.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          (item.description || '').toLowerCase().includes(q)
      );
      if (matched.length === 0) {
        container.innerHTML = `
          <div class="empty-state">
            <h3>Nenhum item encontrado</h3>
            <p>Não encontramos resultados para "${escapeHtml(state.searchQuery)}".</p>
            <button type="button" class="btn-secondary btn-sm" id="clearSearchBtn">Limpar busca</button>
          </div>
        `;
        return;
      }
      container.innerHTML = `
        <div class="menu-section">
          <h2 class="menu-section-title">Resultados (${matched.length})</h2>
          <div class="products-grid">${matched.map(renderProductCard).join('')}</div>
        </div>
      `;
      return;
    }

    const sectionsHtml = CATEGORIES.map((cat) => {
      const items =
        cat.id === 'destaques'
          ? MENU_ITEMS.filter((i) => i.featured)
          : MENU_ITEMS.filter((i) => i.category === cat.id);
      if (items.length === 0) return '';
      return `
        <div class="menu-section" id="sec-${escapeHtml(cat.id)}">
          <h2 class="menu-section-title">${escapeHtml(cat.label)}</h2>
          <div class="products-grid">${items.map(renderProductCard).join('')}</div>
        </div>
      `;
    }).join('');

    container.innerHTML = sectionsHtml;
  }

  function switchView(viewName) {
    if (viewName === 'auth' && state.view !== 'auth') {
      state.prevView = state.view;
      state.authStep = 'phone';
      state.authPhoneDraft = state.user ? formatBrPhone(state.user.phone) : '';
    }
    state.view = viewName;

    document.getElementById('viewMenu').classList.toggle('hidden', viewName !== 'menu');
    document.getElementById('viewOrders').classList.toggle('hidden', viewName !== 'orders');
    document.getElementById('viewProfile').classList.toggle('hidden', viewName !== 'profile');
    document.getElementById('viewAuth').classList.toggle('hidden', viewName !== 'auth');

    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === viewName);
    });

    if (viewName === 'orders') {
      renderOrdersView();
      loadOrders();
      startPolling();
    } else {
      stopPolling();
    }

    if (viewName === 'profile') renderProfileView();
    if (viewName === 'auth') renderAuthView();

    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function startPolling() {
    stopPolling();
    if (state.backendMode !== 'api') return;
    pollTimer = setInterval(() => {
      if (state.view === 'orders' && state.backendMode === 'api' && !document.hidden) {
        loadOrders();
      }
    }, 10000);
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  /* Item Customization Modal */
  function openItemModal(itemId) {
    const item = MENU_MAP.get(itemId);
    if (!item) return;
    state.modalItem = item;
    state.modalQty = 1;
    state.modalExtras = new Set();
    state.modalNotes = '';

    renderItemModal();
    document.getElementById('itemModal').classList.remove('hidden');
  }

  function closeItemModal() {
    document.getElementById('itemModal').classList.add('hidden');
    state.modalItem = null;
  }

  function computeModalUnitTotal() {
    if (!state.modalItem) return { unit: null, extrasSum: 0 };
    let extrasSum = 0;
    if (state.modalItem.allowExtras) {
      for (const eid of state.modalExtras) {
        const addon = ADDON_MAP.get(eid);
        if (addon) extrasSum += addon.price;
      }
    }
    if (state.modalItem.price === null) {
      return { unit: null, extrasSum };
    }
    return { unit: state.modalItem.price + extrasSum, extrasSum };
  }

  function renderItemModal() {
    const item = state.modalItem;
    if (!item) return;
    const priceLabel =
      item.price !== null ? formatBRL(item.price) : 'Consulte o preço';

    const addonsHtml = item.allowExtras
      ? `
        <div>
          <p class="section-caption">Adicionais e preferências (opcional)</p>
          <div class="addon-list">
            ${ADDONS.map(
              (a) => `
              <label class="addon-row">
                <span class="addon-row-left">
                  <input type="checkbox" data-addon="${escapeHtml(a.id)}" ${state.modalExtras.has(a.id) ? 'checked' : ''}>
                  <span>${escapeHtml(a.name)}</span>
                </span>
                <span class="product-price">${a.price > 0 ? '+ ' + escapeHtml(formatBRL(a.price)) : 'Grátis'}</span>
              </label>`
            ).join('')}
          </div>
        </div>`
      : '';

    document.getElementById('itemModalBody').innerHTML = `
      ${renderThumb(item.image, item.name, 'thumb-lg')}
      <div>
        <h2 id="itemModalTitle" style="margin:0;font-size:20px;font-weight:800">${escapeHtml(item.name)}</h2>
        <p style="margin:6px 0 8px;font-size:13.5px;line-height:1.5;color:var(--muted)">${escapeHtml(item.description || '')}</p>
        <strong class="product-price" style="font-size:16px">${escapeHtml(priceLabel)}</strong>
      </div>
      ${addonsHtml}
      <div class="field">
        <label for="itemNotesInput">Alguma observação?</label>
        <textarea id="itemNotesInput" maxlength="180" placeholder="Ex.: carne bem passada, maionese à parte...">${escapeHtml(state.modalNotes)}</textarea>
      </div>
    `;

    updateItemModalFooter();
  }

  function updateItemModalFooter() {
    const item = state.modalItem;
    if (!item) return;
    document.getElementById('itemQtyVal').textContent = String(state.modalQty);
    const { unit, extrasSum } = computeModalUnitTotal();
    const btn = document.getElementById('itemAddBtn');
    if (unit !== null) {
      btn.textContent = `Adicionar · ${formatBRL(unit * state.modalQty)}`;
    } else if (extrasSum > 0) {
      btn.textContent = `Adicionar · Sob consulta (+ ${formatBRL(extrasSum * state.modalQty)})`;
    } else {
      btn.textContent = 'Adicionar · Sob consulta';
    }
  }

  function addModalItemToBag() {
    const item = state.modalItem;
    if (!item) return;
    const extraIds = [...state.modalExtras].sort();
    const notes = state.modalNotes.trim().slice(0, 180);
    const signature = `${item.id}|${extraIds.join(',')}|${notes}`;
    const existing = state.bag.find((b) => b.signature === signature);
    if (existing) {
      existing.qty += state.modalQty;
    } else {
      state.bag.push({
        signature,
        id: item.id,
        qty: state.modalQty,
        extraIds,
        notes,
      });
    }
    saveBag();
    closeItemModal();
    showToast(`${item.name} adicionado à sacola!`);
  }

  /* Bag & Checkout Drawer */
  function openBagDrawer() {
    state.checkoutError = '';
    if (!state.checkoutName && state.user?.name) state.checkoutName = state.user.name;
    if (!state.checkoutPhone && state.user?.phone) state.checkoutPhone = formatBrPhone(state.user.phone);
    if (!state.checkoutAddress && state.user?.address) state.checkoutAddress = state.user.address;
    renderBagDrawer();
    document.getElementById('bagDrawer').classList.remove('hidden');
  }

  function closeBagDrawer() {
    document.getElementById('bagDrawer').classList.add('hidden');
  }

  function renderBagDrawer() {
    const body = document.getElementById('bagDrawerBody');
    const summary = computeBagSummary();

    if (state.bag.length === 0) {
      body.innerHTML = `
        <div class="empty-state" style="margin-top:24px">
          <h3>Sua sacola está vazia</h3>
          <p>Escolha seus lanches, porções e bebidas no cardápio para montar seu pedido.</p>
          <button type="button" class="btn-primary btn-sm" id="bagGoMenuBtn">Ver cardápio</button>
        </div>
      `;
      return;
    }

    const itemsHtml = state.bag
      .map((entry, idx) => {
        const product = MENU_MAP.get(entry.id);
        if (!product) return '';
        let extrasSum = 0;
        const extraNames = [];
        for (const eid of entry.extraIds || []) {
          const addon = ADDON_MAP.get(eid);
          if (addon) {
            extraNames.push(addon.name);
            extrasSum += addon.price;
          }
        }
        const priceLabel =
          product.price !== null
            ? formatBRL((product.price + extrasSum) * entry.qty)
            : extrasSum > 0
              ? `Sob consulta (+${formatBRL(extrasSum * entry.qty)})`
              : 'Sob consulta';

        return `
          <div class="bag-item">
            ${renderThumb(product.image, product.name, 'thumb-sm')}
            <div class="bag-item-info">
              <div class="bag-item-title">${escapeHtml(product.name)}</div>
              ${extraNames.length ? `<div class="bag-item-meta">+ ${escapeHtml(extraNames.join(', '))}</div>` : ''}
              ${entry.notes ? `<div class="bag-item-meta">Obs.: ${escapeHtml(entry.notes)}</div>` : ''}
              <div class="bag-item-actions">
                <div class="mini-stepper">
                  <button type="button" data-bag-dec="${idx}" aria-label="Diminuir">−</button>
                  <span>${entry.qty}</span>
                  <button type="button" data-bag-inc="${idx}" aria-label="Aumentar">+</button>
                </div>
                <strong class="product-price">${escapeHtml(priceLabel)}</strong>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    const uName = state.checkoutName;
    const uPhone = state.checkoutPhone;
    const uAddr = state.checkoutAddress;
    const consultTag = summary.hasConsultItems ? ' (+ itens sob consulta)' : '';

    body.innerHTML = `
      <div>${itemsHtml}</div>

      <div>
        <p class="section-caption">Como deseja receber?</p>
        <div class="pill-group cols-2">
          <button type="button" class="choice-pill ${state.deliveryMode === 'entrega' ? 'active' : ''}" data-checkout-mode="entrega">Entrega</button>
          <button type="button" class="choice-pill ${state.deliveryMode === 'retirada' ? 'active' : ''}" data-checkout-mode="retirada">Retirada na loja</button>
        </div>
      </div>

      <form id="checkoutForm" style="display:flex;flex-direction:column;gap:12px">
        <div class="field">
          <label for="coName">Seu nome</label>
          <input type="text" id="coName" required placeholder="Ex.: Maria Silva" value="${escapeHtml(uName)}">
        </div>
        <div class="field">
          <label for="coPhone">Seu WhatsApp (para receber a confirmação)</label>
          <div class="phone-input-wrap">
            <span class="phone-prefix">+55</span>
            <input type="tel" id="coPhone" required placeholder="(12) 90000-0000" value="${escapeHtml(uPhone)}">
          </div>
        </div>
        ${
          state.deliveryMode === 'entrega'
            ? `
          <div class="field">
            <label for="coAddress">Endereço de entrega</label>
            <textarea id="coAddress" required placeholder="Rua, número, bairro e complemento">${escapeHtml(uAddr)}</textarea>
          </div>`
            : `
          <div class="promo-bar" style="background:var(--surface-cream);color:var(--ink-soft);border:1px solid var(--border)">
            <span>Retirada em: <strong>${escapeHtml(getActiveUnit().name)}</strong> (${escapeHtml(state.config.pickupTime)})</span>
          </div>`
        }

        <div>
          <p class="section-caption">Forma de pagamento</p>
          <div class="pill-group">
            <button type="button" class="choice-pill ${state.checkoutPayment === 'pix' ? 'active' : ''}" data-pay="pix">Pix</button>
            <button type="button" class="choice-pill ${state.checkoutPayment === 'cartao' ? 'active' : ''}" data-pay="cartao">Cartão</button>
            <button type="button" class="choice-pill ${state.checkoutPayment === 'dinheiro' ? 'active' : ''}" data-pay="dinheiro">Dinheiro</button>
          </div>
        </div>

        ${
          state.checkoutPayment === 'dinheiro'
            ? `
          <div class="field">
            <label for="coChange">Troco para quanto? (opcional)</label>
            <input type="text" id="coChange" placeholder="Ex.: R$ 100,00" value="${escapeHtml(state.checkoutChangeFor)}">
          </div>`
            : ''
        }

        <div class="totals-box">
          <div class="totals-line">
            <span>Subtotal</span>
            <span>${escapeHtml(formatBRL(summary.subtotal))}${consultTag}</span>
          </div>
          <div class="totals-line">
            <span>Entrega</span>
            <span>${state.deliveryMode === 'entrega' ? escapeHtml(formatBRL(summary.deliveryFee)) : 'Grátis'}</span>
          </div>
          <div class="totals-line grand">
            <span>Total</span>
            <span>${escapeHtml(formatBRL(summary.total))}${consultTag}</span>
          </div>
        </div>

        ${state.checkoutError ? `<div class="form-error">${escapeHtml(state.checkoutError)}</div>` : ''}

        <button type="submit" class="btn-primary btn-block" ${state.checkoutSubmitting ? 'disabled' : ''}>
          ${state.checkoutSubmitting ? 'Enviando pedido...' : 'Finalizar pedido'}
        </button>
      </form>
    `;
  }

  async function submitOrder(e) {
    e.preventDefault();
    if (state.checkoutSubmitting) return;

    const name = (document.getElementById('coName')?.value || '').trim();
    const phoneDigits = digitsOnly(document.getElementById('coPhone')?.value || '');
    const address = (document.getElementById('coAddress')?.value || '').trim();
    const changeFor = (document.getElementById('coChange')?.value || '').trim();

    state.checkoutName = name;
    state.checkoutPhone = formatBrPhone(phoneDigits);
    state.checkoutAddress = address;
    state.checkoutChangeFor = changeFor;

    if (name.length < 2) {
      state.checkoutError = 'Informe seu nome.';
      return renderBagDrawer();
    }
    if (phoneDigits.length < 10 || phoneDigits.length > 11) {
      state.checkoutError = 'Informe um WhatsApp válido com DDD (10 ou 11 dígitos).';
      return renderBagDrawer();
    }
    if (state.deliveryMode === 'entrega' && address.length < 5) {
      state.checkoutError = 'Informe o endereço completo para entrega.';
      return renderBagDrawer();
    }

    state.checkoutError = '';
    state.checkoutSubmitting = true;
    renderBagDrawer();

    try {
      const order = await storeService.createOrder({
        customer: { name, phone: phoneDigits },
        deliveryMode: state.deliveryMode,
        address,
        paymentMethod: state.checkoutPayment,
        changeFor,
        items: state.bag.map((b) => ({
          id: b.id,
          qty: b.qty,
          extraIds: b.extraIds || [],
          notes: b.notes || '',
        })),
      });

      // Remember customer details for future orders
      state.user = {
        name,
        phone: phoneDigits,
        address: address || state.user?.address || '',
      };
      writeStorage(STORAGE_KEYS.user, state.user);

      state.bag = [];
      state.checkoutName = name;
      state.checkoutPhone = formatBrPhone(phoneDigits);
      state.checkoutAddress = address || state.user?.address || '';
      state.checkoutChangeFor = '';
      state.checkoutSubmitting = false;
      saveBag();
      closeBagDrawer();
      await loadOrders();
      openConfirmModal(order);
    } catch (err) {
      state.checkoutSubmitting = false;
      state.checkoutError = err.message || 'Não foi possível enviar o pedido.';
      renderBagDrawer();
    }
  }

  /* Confirmation Modal */
  function openConfirmModal(order) {
    const waUrl =
      order.whatsapp?.customerToStoreUrl || order.whatsapp?.storeToCustomerUrl || '';
    const waLabel = order.whatsapp?.hasStoreWhatsapp
      ? 'Confirmar no WhatsApp da loja'
      : 'Abrir resumo no meu WhatsApp';
    const previewText = order.whatsapp?.hasStoreWhatsapp
      ? order.whatsapp.storeText
      : order.whatsapp?.confirmationText || '';
    const itemsHtml = (order.items || [])
      .map(
        (it) => `
        <div class="order-item-row">
          ${renderThumb(it.image, it.name, 'thumb-xs')}
          <div class="order-item-info">
            <div class="order-item-title">${it.qty}x ${escapeHtml(it.name)}</div>
            ${it.extras?.length ? `<div class="order-item-sub">+ ${escapeHtml(it.extras.map((x) => x.name).join(', '))}</div>` : ''}
            ${it.notes ? `<div class="order-item-sub">Obs.: ${escapeHtml(it.notes)}</div>` : ''}
          </div>
          <span class="order-item-price">${it.unitPrice !== null ? escapeHtml(formatBRL(it.lineTotal)) : 'Sob consulta'}</span>
        </div>`
      )
      .join('');

    document.getElementById('confirmModalBody').innerHTML = `
      <div style="text-align:center;padding-top:6px">
        <div style="display:inline-flex;width:54px;height:54px;border-radius:999px;background:var(--ok-bg);color:var(--ok-text);align-items:center;justify-content:center;font-size:26px;font-weight:800;margin-bottom:10px">✓</div>
        <h2 style="margin:0;font-size:22px;font-weight:800">Pedido ${escapeHtml(order.code)} recebido!</h2>
        <p style="margin:6px 0 0;font-size:13.5px;color:var(--muted)">Agora é só confirmar no WhatsApp da Lu Burguers 🍔</p>
      </div>

      <div class="order-items">${itemsHtml}</div>

      <div class="totals-box">
        <div class="totals-line grand" style="margin:0;padding:0;border:0">
          <span>Total</span>
          <span>${escapeHtml(formatBRL(order.total))}${order.hasConsultItems ? ' (+ consulta)' : ''}</span>
        </div>
      </div>

      <div>
        <p class="section-caption">Mensagem pronta para WhatsApp</p>
        <div class="wa-preview">${escapeHtml(previewText)}</div>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px">
        ${waUrl ? `<a class="btn-wa btn-block" href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(waLabel)}</a>` : ''}
        <button type="button" class="btn-secondary btn-block" data-copy-text="${escapeHtml(previewText)}">Copiar resumo do pedido</button>
        <button type="button" class="btn-primary btn-block" id="confirmGoOrdersBtn">Ver em Pedidos / Painel da Loja</button>
      </div>
    `;
    document.getElementById('confirmModal').classList.remove('hidden');
  }

  function closeConfirmModal() {
    document.getElementById('confirmModal').classList.add('hidden');
  }

  /* Orders & Store Panel View */
  function renderOrderCard(order, isStoreView) {
    const st = ORDER_STATUSES[order.status] || ORDER_STATUSES.novo;
    const statusLabel =
      !isStoreView && order.status === 'novo'
        ? 'Aguardando confirmação'
        : st.label;
    const payLabel =
      order.paymentMethod === 'pix'
        ? 'Pix'
        : order.paymentMethod === 'cartao'
          ? 'Cartão'
          : 'Dinheiro' + (order.changeFor ? ` (troco: ${order.changeFor})` : '');

    const itemsHtml = (order.items || [])
      .map(
        (it) => `
        <div class="order-item-row">
          ${renderThumb(it.image, it.name, 'thumb-xs')}
          <div class="order-item-info">
            <div class="order-item-title">${it.qty}x ${escapeHtml(it.name)}</div>
            ${it.extras?.length ? `<div class="order-item-sub">+ ${escapeHtml(it.extras.map((e) => e.name).join(', '))}</div>` : ''}
            ${it.notes ? `<div class="order-item-sub">Obs.: ${escapeHtml(it.notes)}</div>` : ''}
          </div>
          <span class="order-item-price">${it.unitPrice !== null ? escapeHtml(formatBRL(it.lineTotal)) : 'Sob consulta'}</span>
        </div>`
      )
      .join('');

    const storeActions = isStoreView
      ? `
        <div class="order-actions">
          ${order.status === 'novo' ? `<button type="button" class="btn-primary btn-sm" data-set-status="${escapeHtml(order.id)}|confirmado">Confirmar pedido</button>` : ''}
          ${order.status === 'confirmado' ? `<button type="button" class="btn-primary btn-sm" data-set-status="${escapeHtml(order.id)}|preparando">Em preparo</button>` : ''}
          ${order.status === 'preparando' ? `<button type="button" class="btn-primary btn-sm" data-set-status="${escapeHtml(order.id)}|saiu">${order.deliveryMode === 'retirada' ? 'Pronto p/ retirada' : 'Saiu p/ entrega'}</button>` : ''}
          ${order.status === 'saiu' ? `<button type="button" class="btn-primary btn-sm" data-set-status="${escapeHtml(order.id)}|concluido">Concluir</button>` : ''}
          ${order.status !== 'cancelado' && order.status !== 'concluido' ? `<button type="button" class="btn-danger-soft btn-sm" data-set-status="${escapeHtml(order.id)}|cancelado">Cancelar</button>` : ''}
          ${
            order.whatsapp?.storeToCustomerUrl
              ? `<a class="btn-wa btn-sm" href="${escapeHtml(order.whatsapp.storeToCustomerUrl)}" target="_blank" rel="noopener noreferrer">Enviar confirmação no WhatsApp do cliente</a>`
              : ''
          }
          <button type="button" class="btn-secondary btn-sm" data-copy-text="${escapeHtml(order.whatsapp?.confirmationText || '')}">Copiar mensagem</button>
          <button type="button" class="btn-secondary btn-sm" data-delete-order="${escapeHtml(order.id)}">${state.pendingDeleteId === order.id ? 'Confirmar exclusão?' : 'Excluir'}</button>
        </div>
      `
      : `
        <div class="order-actions">
          ${
            order.whatsapp?.customerToStoreUrl
              ? `<a class="btn-wa btn-sm" href="${escapeHtml(order.whatsapp.customerToStoreUrl)}" target="_blank" rel="noopener noreferrer">Enviar no WhatsApp da loja</a>`
              : ''
          }
          <button type="button" class="btn-secondary btn-sm" data-copy-text="${escapeHtml(order.whatsapp?.confirmationText || '')}">Copiar resumo</button>
        </div>
      `;

    return `
      <article class="order-card">
        <div class="order-head">
          <div>
            <div class="order-code">${escapeHtml(order.code)}</div>
            <div class="order-time">${escapeHtml(formatDateTime(order.createdAt))} · ${order.deliveryMode === 'retirada' ? 'Retirada na loja' : 'Entrega'}</div>
          </div>
          <span class="status-badge tone-${escapeHtml(st.tone)}">${escapeHtml(statusLabel)}</span>
        </div>

        <div class="order-customer">
          <span><strong>Cliente:</strong> ${escapeHtml(order.customer?.name || '')}</span>
          <span><strong>WhatsApp:</strong> +55 ${escapeHtml(formatBrPhone(order.customer?.phone || ''))}</span>
          <span><strong>Pagamento:</strong> ${escapeHtml(payLabel)}</span>
          ${order.deliveryMode === 'entrega' ? `<span><strong>Endereço:</strong> ${escapeHtml(order.address)}</span>` : ''}
        </div>

        <div class="order-items">${itemsHtml}</div>

        <div class="order-totals-row">
          <span>Subtotal: ${escapeHtml(formatBRL(order.subtotal))}${order.deliveryMode === 'entrega' ? ` · Entrega: ${escapeHtml(formatBRL(order.deliveryFee))}` : ''}</span>
          <strong>Total: ${escapeHtml(formatBRL(order.total))}${order.hasConsultItems ? ' (+ consulta)' : ''}</strong>
        </div>

        ${storeActions}
      </article>
    `;
  }

  function renderOrdersView() {
    document.querySelectorAll('[data-orders-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ordersTab === state.ordersTab);
    });

    const body = document.getElementById('ordersTabBody');

    if (state.ordersTab === 'customer') {
      const myPhone = state.user ? digitsOnly(state.user.phone) : '';
      const myOrders = myPhone
        ? state.orders.filter((o) => digitsOnly(o.customer?.phone) === myPhone)
        : [];

      if (!state.user) {
        body.innerHTML = `
          <div class="empty-state">
            <h3>Entre com seu WhatsApp</h3>
            <p>Informe seu celular para acompanhar todos os seus pedidos em tempo real.</p>
            <button type="button" class="btn-primary btn-sm" id="ordersGoLoginBtn">Entrar agora</button>
          </div>
        `;
        return;
      }
      if (myOrders.length === 0) {
        body.innerHTML = `
          <div class="empty-state">
            <h3>Você ainda não tem pedidos</h3>
            <p>Escolha seus lanches favoritos no cardápio e faça seu primeiro pedido.</p>
            <button type="button" class="btn-primary btn-sm" id="ordersGoMenuBtn">Ir para o cardápio</button>
          </div>
        `;
        return;
      }
      body.innerHTML = `<div class="orders-list">${myOrders.map((o) => renderOrderCard(o, false)).join('')}</div>`;
      return;
    }

    // Painel da Loja
    const counts = {
      novo: state.orders.filter((o) => o.status === 'novo').length,
      prep: state.orders.filter((o) => o.status === 'confirmado' || o.status === 'preparando').length,
      done: state.orders.filter((o) => o.status === 'concluido').length,
      revenue: state.orders
        .filter((o) => o.status !== 'cancelado')
        .reduce((sum, o) => sum + (Number(o.total) || 0), 0),
    };

    const unit = getActiveUnit();
    const filtered =
      state.storeFilter === 'all'
        ? state.orders
        : state.orders.filter((o) => o.status === state.storeFilter);

    const staticNotice =
      state.backendMode === 'static'
        ? `<div class="promo-bar" style="margin-bottom:14px;background:var(--gold-bg);color:var(--gold-text);border:1px solid var(--gold-border)">
            <span>Modo online (GitHub Pages): os pedidos chegam direto no WhatsApp da loja${state.config.whatsapp ? ` (+55 ${escapeHtml(formatBrPhone(state.config.whatsapp))})` : ''}. Este painel mostra os pedidos feitos neste dispositivo.</span>
          </div>`
        : '';

    body.innerHTML = `
      ${staticNotice}
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Novos</div>
          <div class="kpi-value accent">${counts.novo}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Em andamento</div>
          <div class="kpi-value">${counts.prep}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Concluídos</div>
          <div class="kpi-value">${counts.done}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total recebido</div>
          <div class="kpi-value accent">${escapeHtml(formatBRL(counts.revenue))}</div>
        </div>
      </div>

      <div class="settings-card">
        <button type="button" class="settings-toggle" id="settingsToggleBtn">
          <span>Configurar loja / WhatsApp ${state.config.whatsapp ? `(+55 ${escapeHtml(formatBrPhone(state.config.whatsapp))})` : '(não definido)'}</span>
          <span>${state.settingsOpen ? '⌃' : '⌄'}</span>
        </button>
        ${
          state.settingsOpen
            ? `
          <form class="settings-body" id="storeSettingsForm">
            <div class="field">
              <label for="stWhatsapp">WhatsApp da hamburgueria (com DDD)</label>
              <input type="tel" id="stWhatsapp" placeholder="(12) 99999-9999" value="${escapeHtml(formatBrPhone(state.config.whatsapp))}">
            </div>
            <div class="field">
              <label for="stFee">Taxa de entrega (R$)</label>
              <input type="number" step="0.50" min="0" id="stFee" value="${escapeHtml(state.config.deliveryFee)}">
            </div>
            <div class="field">
              <label for="stDeliveryTime">Tempo de entrega</label>
              <input type="text" id="stDeliveryTime" value="${escapeHtml(state.config.deliveryTime)}">
            </div>
            <div class="field">
              <label for="stPickupTime">Tempo de retirada</label>
              <input type="text" id="stPickupTime" value="${escapeHtml(state.config.pickupTime)}">
            </div>
            <div class="field">
              <label for="stStatus">Status da loja</label>
              <select id="stStatus">
                <option value="open" ${state.config.statusMode === 'open' ? 'selected' : ''}>Aberto agora</option>
                <option value="closed" ${state.config.statusMode === 'closed' ? 'selected' : ''}>Fechado agora</option>
                <option value="auto" ${state.config.statusMode === 'auto' ? 'selected' : ''}>Automático (por horário)</option>
              </select>
            </div>
            <div class="field">
              <label for="stUnitName">Nome da unidade</label>
              <input type="text" id="stUnitName" value="${escapeHtml(unit.name)}">
            </div>
            <div class="field full">
              <label for="stUnitAddr">Endereço da loja</label>
              <input type="text" id="stUnitAddr" value="${escapeHtml(unit.address)}">
            </div>
            <div class="field full">
              <label for="stPromo">Mensagem de destaque (opcional)</label>
              <input type="text" id="stPromo" placeholder="Opcional — deixe vazio para ocultar a faixa" value="${escapeHtml(state.config.promoText)}">
            </div>
            <div class="full" style="display:flex;justify-content:flex-end;gap:8px">
              <button type="submit" class="btn-primary btn-sm">Salvar configurações</button>
            </div>
          </form>`
            : ''
        }
      </div>

      <div class="filter-row">
        ${[
          ['all', 'Todos'],
          ['novo', 'Novos'],
          ['confirmado', 'Confirmados'],
          ['preparando', 'Em preparo'],
          ['saiu', 'Saiu / Pronto'],
          ['concluido', 'Concluídos'],
          ['cancelado', 'Cancelados'],
        ]
          .map(
            ([key, label]) =>
              `<button type="button" class="cat-pill ${state.storeFilter === key ? 'active' : ''}" data-store-filter="${key}">${label}</button>`
          )
          .join('')}
      </div>

      ${
        filtered.length === 0
          ? `<div class="empty-state"><h3>Nenhum pedido nesta fila</h3><p>Quando um cliente finalizar um pedido, ele aparecerá aqui com as fotos dos itens e botão de confirmação no WhatsApp.</p></div>`
          : `<div class="orders-list">${filtered.map((o) => renderOrderCard(o, true)).join('')}</div>`
      }
    `;
  }

  /* Profile View */
  function renderProfileView() {
    const el = document.getElementById('profileBody');
    if (!state.user) {
      el.innerHTML = `
        <div class="profile-card">
          <h2 style="margin:0;font-size:19px">Você ainda não entrou</h2>
          <p style="margin:0;color:var(--muted);font-size:13.5px">Entre com seu número de WhatsApp para salvar nome, endereço e ver seus pedidos.</p>
          <div><button type="button" class="btn-primary" id="profileGoAuthBtn">Entrar com WhatsApp</button></div>
        </div>
      `;
      return;
    }

    el.innerHTML = `
      <form class="profile-card" id="profileForm">
        <div class="field">
          <label for="pfName">Nome</label>
          <input type="text" id="pfName" required value="${escapeHtml(state.user.name || '')}">
        </div>
        <div class="field">
          <label for="pfPhone">WhatsApp</label>
          <div class="phone-input-wrap">
            <span class="phone-prefix">+55</span>
            <input type="tel" id="pfPhone" required value="${escapeHtml(formatBrPhone(state.user.phone || ''))}">
          </div>
        </div>
        <div class="field">
          <label for="pfAddress">Endereço padrão de entrega</label>
          <textarea id="pfAddress" placeholder="Rua, número, bairro e complemento">${escapeHtml(state.user.address || '')}</textarea>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button type="submit" class="btn-primary">Salvar dados</button>
          <button type="button" class="btn-secondary" id="logoutBtn">Sair da conta</button>
        </div>
      </form>
    `;
  }

  /* Auth View ("Entrar" — Screenshot 3) */
  function renderAuthView() {
    const box = document.getElementById('authBox');
    const phoneDigits = digitsOnly(state.authPhoneDraft);
    const validPhone = phoneDigits.length >= 10 && phoneDigits.length <= 11;

    if (state.authStep === 'phone') {
      box.innerHTML = `
        <div class="auth-brand">
          <span class="brand-mark brand-mark-dark"><img src="img/logo_hd.png" alt="Lu Burguers"></span>
          <span>${escapeHtml(state.config.name)}</span>
        </div>
        <h1>Entrar</h1>
        <p class="auth-sub">Sua próxima refeição em poucos cliques.</p>
        <form id="authPhoneForm" style="display:flex;flex-direction:column;gap:14px">
          <div class="field">
            <label for="authPhoneInput">Celular</label>
            <div class="phone-input-wrap">
              <span class="phone-prefix">+55</span>
              <input type="tel" id="authPhoneInput" inputmode="numeric" placeholder="(12) 90000-0000" value="${escapeHtml(state.authPhoneDraft)}">
            </div>
          </div>
          <button type="submit" class="btn-primary btn-block" id="authContinueBtn" ${validPhone ? '' : 'disabled'}>Continuar</button>
        </form>
        <p class="auth-terms">Ao continuar, você concorda com os <a href="#termos" id="authTermsLink">Termos</a> e a <a href="#privacidade" id="authPrivLink">Política de Privacidade</a>.</p>
      `;
      const input = document.getElementById('authPhoneInput');
      if (input) input.focus();
      return;
    }

    box.innerHTML = `
      <div class="auth-brand">
        <span class="brand-mark brand-mark-dark"><img src="img/logo_hd.png" alt="Lu Burguers"></span>
        <span>${escapeHtml(state.config.name)}</span>
      </div>
      <h1>Quase lá!</h1>
      <p class="auth-sub">+55 ${escapeHtml(formatBrPhone(phoneDigits))}</p>
      <form id="authProfileForm" style="display:flex;flex-direction:column;gap:14px">
        <div class="field">
          <label for="authNameInput">Seu nome</label>
          <input type="text" id="authNameInput" required placeholder="Como devemos te chamar?" value="${escapeHtml(state.user?.name || '')}">
        </div>
        <div class="field">
          <label for="authAddrInput">Endereço padrão (opcional)</label>
          <input type="text" id="authAddrInput" placeholder="Rua, número e bairro" value="${escapeHtml(state.user?.address || '')}">
        </div>
        <button type="submit" class="btn-primary btn-block">Concluir acesso</button>
        <button type="button" class="btn-secondary btn-block" id="authBackPhoneBtn">Trocar número</button>
      </form>
    `;
    const nameInput = document.getElementById('authNameInput');
    if (nameInput) nameInput.focus();
  }

  function copyToClipboard(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => showToast('Resumo copiado!'))
        .catch(() => showToast('Não foi possível copiar.'));
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showToast('Resumo copiado!');
      } catch {
        showToast('Não foi possível copiar.');
      }
      ta.remove();
    }
  }

  /* Global Event Delegation */
  document.addEventListener('click', async (e) => {
    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) {
      switchView(navBtn.dataset.nav);
      return;
    }

    const catBtn = e.target.closest('[data-cat]');
    if (catBtn) {
      const catId = catBtn.dataset.cat;
      state.activeCategory = catId;
      state.searchQuery = '';
      document.getElementById('searchInput').value = '';
      renderCategoryPills();
      renderMenuSections();
      const target = document.getElementById('sec-' + catId);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    const itemCard = e.target.closest('[data-open-item]');
    if (itemCard) {
      openItemModal(itemCard.dataset.openItem);
      return;
    }

    const ordersTabBtn = e.target.closest('[data-orders-tab]');
    if (ordersTabBtn) {
      state.ordersTab = ordersTabBtn.dataset.ordersTab;
      renderOrdersView();
      return;
    }

    const storeFilterBtn = e.target.closest('[data-store-filter]');
    if (storeFilterBtn) {
      state.storeFilter = storeFilterBtn.dataset.storeFilter;
      renderOrdersView();
      return;
    }

    const bagDec = e.target.closest('[data-bag-dec]');
    if (bagDec) {
      const idx = Number(bagDec.dataset.bagDec);
      if (state.bag[idx]) {
        state.bag[idx].qty -= 1;
        if (state.bag[idx].qty <= 0) state.bag.splice(idx, 1);
        saveBag();
        renderBagDrawer();
      }
      return;
    }

    const bagInc = e.target.closest('[data-bag-inc]');
    if (bagInc) {
      const idx = Number(bagInc.dataset.bagInc);
      if (state.bag[idx]) {
        state.bag[idx].qty += 1;
        saveBag();
        renderBagDrawer();
      }
      return;
    }

    const checkoutMode = e.target.closest('[data-checkout-mode]');
    if (checkoutMode) {
      state.deliveryMode = checkoutMode.dataset.checkoutMode;
      writeStorage(STORAGE_KEYS.mode, state.deliveryMode);
      renderStoreHeader();
      renderBagDrawer();
      return;
    }

    const payBtn = e.target.closest('[data-pay]');
    if (payBtn) {
      state.checkoutPayment = payBtn.dataset.pay;
      renderBagDrawer();
      return;
    }

    const statusBtn = e.target.closest('[data-set-status]');
    if (statusBtn) {
      const [orderId, newStatus] = statusBtn.dataset.setStatus.split('|');
      try {
        await storeService.updateOrder(orderId, { status: newStatus });
        showToast(`Status atualizado para "${ORDER_STATUSES[newStatus]?.label || newStatus}".`);
        await loadOrders();
      } catch (err) {
        showToast(err.message);
      }
      return;
    }

    const deleteBtn = e.target.closest('[data-delete-order]');
    if (deleteBtn) {
      const id = deleteBtn.dataset.deleteOrder;
      if (state.pendingDeleteId !== id) {
        state.pendingDeleteId = id;
        renderOrdersView();
        setTimeout(() => {
          if (state.pendingDeleteId === id) {
            state.pendingDeleteId = '';
            if (state.view === 'orders') renderOrdersView();
          }
        }, 4000);
        return;
      }
      try {
        await storeService.deleteOrder(id);
        state.pendingDeleteId = '';
        showToast('Pedido excluído.');
        await loadOrders();
      } catch (err) {
        showToast(err.message);
      }
      return;
    }

    const copyBtn = e.target.closest('[data-copy-text]');
    if (copyBtn) {
      copyToClipboard(copyBtn.dataset.copyText);
      return;
    }

    if (e.target.id === 'clearSearchBtn') {
      state.searchQuery = '';
      document.getElementById('searchInput').value = '';
      renderMenuSections();
      return;
    }

    if (e.target.id === 'bagGoMenuBtn' || e.target.id === 'ordersGoMenuBtn') {
      closeBagDrawer();
      switchView('menu');
      return;
    }

    if (e.target.id === 'ordersGoLoginBtn' || e.target.id === 'profileGoAuthBtn') {
      switchView('auth');
      return;
    }

    if (e.target.id === 'confirmGoOrdersBtn') {
      closeConfirmModal();
      state.ordersTab = 'store';
      switchView('orders');
      return;
    }

    if (e.target.id === 'settingsToggleBtn' || e.target.closest('#settingsToggleBtn')) {
      state.settingsOpen = !state.settingsOpen;
      renderOrdersView();
      return;
    }

    if (e.target.id === 'logoutBtn') {
      state.user = null;
      writeStorage(STORAGE_KEYS.user, null);
      renderBadges();
      renderProfileView();
      showToast('Você saiu da conta.');
      return;
    }

    if (e.target.id === 'authBackPhoneBtn') {
      state.authStep = 'phone';
      renderAuthView();
      return;
    }

    if (e.target.id === 'authTermsLink' || e.target.id === 'authPrivLink') {
      e.preventDefault();
      showToast('Seus dados são usados apenas para confirmar e entregar seu pedido.');
      return;
    }

    if (e.target === document.getElementById('itemModal')) closeItemModal();
    if (e.target === document.getElementById('bagDrawer')) closeBagDrawer();
    if (e.target === document.getElementById('confirmModal')) closeConfirmModal();
  });

  document.addEventListener('change', (e) => {
    const addonCb = e.target.closest('[data-addon]');
    if (addonCb && state.modalItem) {
      if (addonCb.checked) state.modalExtras.add(addonCb.dataset.addon);
      else state.modalExtras.delete(addonCb.dataset.addon);
      updateItemModalFooter();
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'searchInput') {
      state.searchQuery = e.target.value;
      renderMenuSections();
      return;
    }

    if (e.target.id === 'itemNotesInput') {
      state.modalNotes = e.target.value;
      return;
    }

    if (e.target.id === 'coName') {
      state.checkoutName = e.target.value;
      return;
    }

    if (e.target.id === 'coAddress') {
      state.checkoutAddress = e.target.value;
      return;
    }

    if (e.target.id === 'coChange') {
      state.checkoutChangeFor = e.target.value;
      return;
    }

    if (
      e.target.id === 'coPhone' ||
      e.target.id === 'pfPhone' ||
      e.target.id === 'stWhatsapp'
    ) {
      e.target.value = formatBrPhone(e.target.value);
      if (e.target.id === 'coPhone') state.checkoutPhone = e.target.value;
      return;
    }

    if (e.target.id === 'authPhoneInput') {
      const formatted = formatBrPhone(e.target.value);
      e.target.value = formatted;
      state.authPhoneDraft = formatted;
      const d = digitsOnly(formatted);
      const btn = document.getElementById('authContinueBtn');
      if (btn) btn.disabled = !(d.length >= 10 && d.length <= 11);
    }
  });

  document.addEventListener('submit', async (e) => {
    if (e.target.id === 'checkoutForm') {
      await submitOrder(e);
      return;
    }

    if (e.target.id === 'authPhoneForm') {
      e.preventDefault();
      const d = digitsOnly(state.authPhoneDraft);
      if (d.length < 10 || d.length > 11) return;
      state.authStep = 'profile';
      renderAuthView();
      return;
    }

    if (e.target.id === 'authProfileForm') {
      e.preventDefault();
      const name = (document.getElementById('authNameInput')?.value || '').trim();
      const address = (document.getElementById('authAddrInput')?.value || '').trim();
      if (name.length < 2) return;
      state.user = {
        name,
        phone: digitsOnly(state.authPhoneDraft),
        address,
      };
      writeStorage(STORAGE_KEYS.user, state.user);
      renderBadges();
      showToast(`Bem-vindo(a), ${name}!`);
      switchView(state.prevView || 'menu');
      return;
    }

    if (e.target.id === 'profileForm') {
      e.preventDefault();
      const name = (document.getElementById('pfName')?.value || '').trim();
      const phone = digitsOnly(document.getElementById('pfPhone')?.value || '');
      const address = (document.getElementById('pfAddress')?.value || '').trim();
      if (name.length < 2 || phone.length < 10) {
        showToast('Confira nome e WhatsApp.');
        return;
      }
      state.user = { name, phone, address };
      writeStorage(STORAGE_KEYS.user, state.user);
      renderBadges();
      showToast('Dados salvos com sucesso!');
      return;
    }

    if (e.target.id === 'storeSettingsForm') {
      e.preventDefault();
      try {
        const payload = {
          whatsapp: digitsOnly(document.getElementById('stWhatsapp')?.value || ''),
          deliveryFee: Number(document.getElementById('stFee')?.value || 0),
          deliveryTime: (document.getElementById('stDeliveryTime')?.value || '').trim(),
          pickupTime: (document.getElementById('stPickupTime')?.value || '').trim(),
          statusMode: document.getElementById('stStatus')?.value || 'open',
          promoText: (document.getElementById('stPromo')?.value || '').trim(),
          unit: {
            name: (document.getElementById('stUnitName')?.value || '').trim(),
            address: (document.getElementById('stUnitAddr')?.value || '').trim(),
          },
        };
        state.config = await storeService.saveConfig(payload);
        renderStoreHeader();
        await loadOrders();
        showToast('Configurações da loja salvas!');
      } catch (err) {
        showToast(err.message);
      }
    }
  });

  // Static listeners
  document.getElementById('hoursToggle').addEventListener('click', () => {
    state.hoursOpen = !state.hoursOpen;
    renderStoreHeader();
  });

  document.getElementById('spaceToggle').addEventListener('click', () => {
    state.spaceOpen = !state.spaceOpen;
    renderStoreHeader();
  });

  document.getElementById('openBagBtn').addEventListener('click', openBagDrawer);
  document.getElementById('mobileBagBtn').addEventListener('click', openBagDrawer);
  document.getElementById('bagDrawerClose').addEventListener('click', closeBagDrawer);
  document.getElementById('accountBtn').addEventListener('click', () => {
    switchView(state.user ? 'profile' : 'auth');
  });
  document.getElementById('authCloseBtn').addEventListener('click', () => {
    switchView(state.prevView || 'menu');
  });
  document.getElementById('itemModalClose').addEventListener('click', closeItemModal);
  document.getElementById('itemQtyDec').addEventListener('click', () => {
    state.modalQty = Math.max(1, state.modalQty - 1);
    updateItemModalFooter();
  });
  document.getElementById('itemQtyInc').addEventListener('click', () => {
    state.modalQty = Math.min(50, state.modalQty + 1);
    updateItemModalFooter();
  });
  document.getElementById('itemAddBtn').addEventListener('click', addModalItemToBag);
  document.getElementById('confirmModalClose').addEventListener('click', closeConfirmModal);

  const btnMobileView = document.getElementById('btnMobileView');
  const mobilePreview = document.getElementById('mobilePreview');
  const mobileFrame = document.getElementById('mobileFrame');
  const mobileDeviceFrame = document.getElementById('mobileDeviceFrame');
  const mobilePreviewWidthLabel = document.getElementById('mobilePreviewWidthLabel');
  const btnCloseMobileView = document.getElementById('btnCloseMobileView');

  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }

  function closeMobilePreview() {
    if (!mobilePreview) return;
    mobilePreview.classList.add('hidden');
    document.body.style.overflow = '';
  }

  if (btnMobileView && isInIframe) {
    btnMobileView.classList.add('hidden');
  } else if (btnMobileView && mobilePreview && mobileFrame) {
    btnMobileView.addEventListener('click', () => {
      mobileFrame.src = location.href.split('#')[0];
      mobilePreview.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
    });
    if (btnCloseMobileView) {
      btnCloseMobileView.addEventListener('click', closeMobilePreview);
    }
    mobilePreview.addEventListener('click', (e) => {
      if (e.target === mobilePreview) closeMobilePreview();
    });
    document.querySelectorAll('[data-preview-w]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = Number(btn.dataset.previewW) || 390;
        if (mobileDeviceFrame) mobileDeviceFrame.style.width = `${w}px`;
        if (mobilePreviewWidthLabel) mobilePreviewWidthLabel.textContent = `${w}px`;
        document.querySelectorAll('[data-preview-w]').forEach((other) => {
          other.classList.toggle('active', other === btn);
        });
      });
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeItemModal();
      closeBagDrawer();
      closeConfirmModal();
      closeMobilePreview();
    }
  });

  // Scroll-spy active category pill
  const toolbar = document.getElementById('menuToolbar');
  let scrollTick = false;
  window.addEventListener(
    'scroll',
    () => {
      if (state.view !== 'menu' || state.searchQuery.trim()) return;
      if (scrollTick) return;
      scrollTick = true;
      requestAnimationFrame(() => {
        toolbar.classList.toggle('scrolled', window.scrollY > 220);
        let current = CATEGORIES[0].id;
        for (const cat of CATEGORIES) {
          const sec = document.getElementById('sec-' + cat.id);
          if (!sec) continue;
          if (sec.getBoundingClientRect().top <= 130) current = cat.id;
          else break;
        }
        if (current !== state.activeCategory) {
          state.activeCategory = current;
          renderCategoryPills();
        }
        scrollTick = false;
      });
    },
    { passive: true }
  );

  // Initial render + detect backend mode (Node.js API vs GitHub Pages static)
  renderStoreHeader();
  renderCategoryPills();
  renderMenuSections();
  renderBadges();
  (async function bootstrap() {
    await detectBackendMode();
    await loadConfig();
    await loadOrders();
  })();
})();
