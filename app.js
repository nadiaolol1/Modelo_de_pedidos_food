(() => {
  const M = window.LU_MENU_DATA;
  const API = window.LU_CLIENT;

  const STORAGE_KEYS = {
    mode: 'lu_burguers_mode_v2',
    activeSlug: 'lu_burguers_slug_v2',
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
      // ignore quota errors
    }
  }

  function bagKeyFor(slug) {
    return `lu_burguers_bag_v2_${slug || 'lu-burguers'}`;
  }

  const state = {
    activeSlug: readStorage(STORAGE_KEYS.activeSlug, 'lu-burguers'),
    publicStores: [],
    store: { ...M.DEFAULT_STORE_CONFIG },
    categories: [...M.CATEGORIES],
    products: [...M.MENU_ITEMS],
    addons: [...M.ADDONS],
    zones: [],
    photos: [...M.DEFAULT_STORE_PHOTOS],
    user: null,
    userStoreSlug: null,
    demoEnabled: false,
    orders: [],
    chatThreads: [],
    chatMessages: [],
    chatUnreadCount: 0,
    activeChatPhone: '',
    activeChatName: '',
    view: 'menu',
    prevView: 'menu',
    storeTab: 'orders',
    platformTab: 'overview',
    storeOrderFilter: 'all',
    storeOrderPhoneFilter: '',
    storeOrderSearch: '',
    storeCustomers: [],
    storeCustomerSearch: '',
    storeAnalytics: null,
    storeAnalyticsRange: 'all',
    storeAnalyticsFrom: '',
    storeAnalyticsTo: '',
    catalogSearch: '',
    catalogCategory: 'all',
    catsManageOpen: false,
    addonsManageOpen: false,
    bag: [],
    deliveryMode: readStorage(STORAGE_KEYS.mode, 'entrega'),
    activeCategory: 'destaques',
    searchQuery: '',
    hoursOpen: false,
    spaceOpen: false,
    pendingDeleteOrderId: '',
    pendingCancelOrderId: '',
    pendingDeleteProdId: '',
    pendingDeleteZoneId: '',
    authTab: 'staff',
    authStep: 'phone',
    authPhoneDraft: '',
    modalItem: null,
    modalQty: 1,
    modalExtras: new Set(),
    modalRemovedIng: new Set(),
    modalNotes: '',
    checkoutPayment: 'pix',
    checkoutName: '',
    checkoutPhone: '',
    checkoutCep: '',
    checkoutNumber: '',
    checkoutCepInfo: null,
    checkoutCepLoading: false,
    checkoutCepError: '',
    checkoutAddress: '',
    checkoutZone: null,
    checkoutChangeFor: '',
    checkoutError: '',
    checkoutSubmitting: false,
    profileCep: '',
    profileCepInfo: null,
    profileCepLoading: false,
    profileCepError: '',
    profileZoneId: '',
    editingOrder: null,
    editorState: null,
    platformOverview: null,
    platformUsers: [],
    platformUserFilter: 'all',
    platformAudit: [],
    storeCustomers: [],
  };

  let pollTimer = null;
  let toastTimer = null;
  let coQuoteTimer = null;
  let eoQuoteTimer = null;
  let ordersInFlight = null;
  let chatInFlight = null;
  let lastOrdersAt = 0;
  let lastChatAt = 0;
  const pendingStatusOrderIds = new Set();

  function renderOrdersViews() {
    renderBadges();
    if (state.view === 'orders') renderOrdersView();
    if (state.view === 'storePanel' && state.storeTab === 'orders') renderStorePanel();
  }

  function upsertOrderInState(order) {
    if (!order || !order.id) return;
    const idx = state.orders.findIndex((o) => o.id === order.id);
    if (idx === -1) state.orders.unshift(order);
    else state.orders[idx] = order;
    lastOrdersAt = Date.now();
    renderOrdersViews();
  }

  function removeOrderInState(orderId) {
    state.orders = state.orders.filter((o) => o.id !== orderId);
    lastOrdersAt = Date.now();
    renderOrdersViews();
  }

  const BOOT_CACHE_PREFIX = 'lu_boot_cache_v1_';
  const FETCH_FRESH_MS = 4000;

  function bootCacheKey(slug) {
    return `${BOOT_CACHE_PREFIX}${slug || 'lu-burguers'}`;
  }

  function hydrateBootstrapFromCache(slug) {
    const cached = readStorage(bootCacheKey(slug), null);
    if (!cached || !cached.store || !Array.isArray(cached.products)) return false;
    state.store = cached.store;
    state.categories = Array.isArray(cached.categories) ? cached.categories : state.categories;
    state.products = cached.products;
    state.addons = Array.isArray(cached.addons) ? cached.addons : state.addons;
    state.photos = Array.isArray(cached.photos) ? cached.photos : state.photos;
    if (!state.categories.some((c) => c.id === state.activeCategory)) {
      state.activeCategory = state.categories[0]?.id || 'destaques';
    }
    applyStoreTheme();
    return true;
  }

  function saveBootstrapToCache(data) {
    if (!data || !data.store || !Array.isArray(data.products)) return;
    // Never cache delivery zones in localStorage
    writeStorage(bootCacheKey(data.store.slug), {
      store: data.store,
      categories: Array.isArray(data.categories) ? data.categories : [],
      products: data.products,
      addons: Array.isArray(data.addons) ? data.addons : [],
      photos: Array.isArray(data.photos) ? data.photos : [],
      savedAt: Date.now(),
    });
  }

  const PRESET_IMAGES = [
    { label: 'X Tudo', src: 'img/hero.jpg' },
    { label: 'X Bacon', src: 'img/xbacon.jpg' },
    { label: 'Contra Filé', src: 'img/contra.jpg' },
    { label: 'X Contra', src: 'img/xcontra.jpg' },
    { label: 'Hot Dog', src: 'img/hotdog.jpg' },
    { label: 'Batata Frita', src: 'img/fritas.jpg' },
    { label: 'Salão', src: 'img/salao.jpg' },
    { label: 'Trailer', src: 'img/trailer.jpg' },
    { label: 'Geladeiras', src: 'img/geladeiras.jpg' },
  ];

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeSrc(url, fallback = 'img/hero.jpg') {
    return M.isSafeImageUrl(url) ? url : fallback;
  }

  function productMap() {
    return new Map(state.products.map((p) => [p.id, p]));
  }

  function addonMap() {
    return new Map(state.addons.map((a) => [a.id, a]));
  }

  function activeZones() {
    return state.zones.filter((z) => z.active !== false);
  }

  function isManager() {
    if (!state.user) return false;
    if (state.user.role === 'platform_admin') return true;
    return state.user.role === 'store_owner' && state.user.storeId === state.store.id;
  }

  function isAdmin() {
    return state.user?.role === 'platform_admin';
  }

  function formatDateTime(iso) {
    try {
      return new Date(iso).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }

  function formatTimeOnly(iso) {
    try {
      return new Date(iso).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }

  function renderThumb(image, alt, sizeClass) {
    const safeAlt = escapeHtml(alt || 'Item');
    if (image && image.type === 'sprite' && M.isSafeImageUrl(image.src)) {
      const pos = escapeHtml(image.pos || '50% 50%');
      const bg = escapeHtml(image.bg || '#1d1916');
      return `<div class="thumb ${sizeClass}" style="background:${bg}" role="img" aria-label="${safeAlt}"><div class="thumb-sprite" style="background-image:url(${escapeHtml(image.src)});background-position:${pos}"></div></div>`;
    }
    const src = escapeHtml(safeSrc(image?.src || image));
    return `<div class="thumb ${sizeClass}"><img loading="lazy" decoding="async" src="${src}" alt="${safeAlt}"></div>`;
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2900);
  }

  function applyStoreTheme() {
    const color = /^#[0-9a-f]{6}$/i.test(state.store.primaryColor || '')
      ? state.store.primaryColor
      : '#e86614';
    document.documentElement.style.setProperty('--brand', color);
    document.title = `${state.store.name || 'Lu Burguers'} — Pedidos`;
  }

  function loadBagForStore() {
    state.bag = readStorage(bagKeyFor(state.activeSlug), []);
    if (!Array.isArray(state.bag)) state.bag = [];
  }

  function saveBag() {
    writeStorage(bagKeyFor(state.activeSlug), state.bag);
    renderBadges();
    renderMenuSections();
  }

  function qtyInBag(itemId) {
    return state.bag
      .filter((e) => e.id === itemId)
      .reduce((sum, e) => sum + (Number(e.qty) || 0), 0);
  }

  function computeBagSummary() {
    const pMap = productMap();
    const aMap = addonMap();
    let count = 0;
    let subtotal = 0;
    let hasConsultItems = false;

    for (const entry of state.bag) {
      const product = pMap.get(entry.id);
      if (!product) continue;
      const qty = Math.max(1, Number(entry.qty) || 1);
      count += qty;
      let extrasSum = 0;
      if (product.allowExtras) {
        for (const eid of entry.extraIds || []) {
          const addon = aMap.get(eid);
          if (addon && addon.available !== false) extrasSum += Number(addon.price) || 0;
        }
      }
      if (product.price !== null && product.price !== undefined) {
        subtotal += (Number(product.price) + extrasSum) * qty;
      } else {
        hasConsultItems = true;
        subtotal += extrasSum * qty;
      }
    }

    const zone = state.deliveryMode === 'entrega' ? state.checkoutZone : null;
    const feeKnown = state.deliveryMode !== 'entrega' || Boolean(zone);
    const fee =
      state.deliveryMode === 'entrega' && count > 0 && zone
        ? Number(zone.fee) || 0
        : 0;

    return {
      count,
      subtotal: Math.round(subtotal * 100) / 100,
      deliveryFee: Math.round(fee * 100) / 100,
      total: Math.round((subtotal + fee) * 100) / 100,
      hasConsultItems,
      zone,
      feeKnown,
    };
  }

  /* Data Loading */
  async function loadPublicStores() {
    try {
      state.publicStores = await API.listPublicStores();
    } catch {
      state.publicStores = [];
    }
    renderStoreSwitcher();
  }

  async function loadBootstrap(slug) {
    const targetSlug = slug || state.activeSlug || 'lu-burguers';
    try {
      const data = await API.getStoreBootstrap(targetSlug);
      state.activeSlug = data.store.slug;
      writeStorage(STORAGE_KEYS.activeSlug, state.activeSlug);
      state.store = data.store;
      state.categories = Array.isArray(data.categories) ? data.categories : [];
      state.products = Array.isArray(data.products) ? data.products : [];
      state.addons = Array.isArray(data.addons) ? data.addons : [];
      state.zones = Array.isArray(data.zones) ? data.zones : [];
      state.photos = Array.isArray(data.photos) ? data.photos : [];
      if (!state.categories.some((c) => c.id === state.activeCategory)) {
        state.activeCategory = state.categories[0]?.id || 'destaques';
      }
      saveBootstrapToCache(data);
      applyStoreTheme();
    } catch (err) {
      if (targetSlug !== 'lu-burguers') {
        return loadBootstrap('lu-burguers');
      }
      showToast(err.message || 'Erro ao carregar dados da loja.');
    }
    loadBagForStore();
    renderStoreHeader();
    renderCategoryPills();
    renderMenuSections();
    renderBadges();
    renderStoreSwitcher();
  }

  async function loadOrders(force = false) {
    if (!state.user) {
      state.orders = [];
      lastOrdersAt = 0;
      renderBadges();
      return;
    }
    if (!force && ordersInFlight) return ordersInFlight;
    if (!force && Date.now() - lastOrdersAt < FETCH_FRESH_MS) return;
    ordersInFlight = (async () => {
      try {
        state.orders = await API.listOrders(state.activeSlug);
        lastOrdersAt = Date.now();
      } catch {
        state.orders = [];
      } finally {
        ordersInFlight = null;
      }
      renderBadges();
      if (state.view === 'orders') renderOrdersView();
      if (state.view === 'storePanel' && state.storeTab === 'orders') renderStorePanelBody();
    })();
    return ordersInFlight;
  }

  async function loadChatData(force = false) {
    if (!state.user) {
      state.chatThreads = [];
      state.chatMessages = [];
      state.chatUnreadCount = 0;
      lastChatAt = 0;
      renderBadges();
      return;
    }
    if (!force && chatInFlight) return chatInFlight;
    if (!force && Date.now() - lastChatAt < FETCH_FRESH_MS) return;
    chatInFlight = (async () => {
      try {
        if (isManager()) {
          const res = await API.listMessageThreads(state.activeSlug);
          state.chatThreads = res.threads || [];
          state.chatUnreadCount = Number(res.unreadCount) || 0;
          if (state.activeChatPhone) {
            const msgRes = await API.listMessages(state.activeSlug, state.activeChatPhone);
            state.chatMessages = msgRes.messages || [];
          } else if (state.chatThreads.length > 0 && state.view === 'storePanel' && state.storeTab === 'messages') {
            state.activeChatPhone = state.chatThreads[0].customerPhone;
            state.activeChatName = state.chatThreads[0].customerName;
            const msgRes = await API.listMessages(state.activeSlug, state.activeChatPhone);
            state.chatMessages = msgRes.messages || [];
          }
        } else {
          const res = await API.listMessages(state.activeSlug);
          state.chatMessages = res.messages || [];
          state.chatUnreadCount = Number(res.unreadCount) || 0;
        }
        lastChatAt = Date.now();
      } catch {
        // ignore transient chat errors
      } finally {
        chatInFlight = null;
      }
      renderBadges();
      if (state.view === 'chat') renderChatView();
      if (state.view === 'storePanel' && state.storeTab === 'messages') renderStorePanelBody();
    })();
    return chatInFlight;
  }

  async function loadPlatformData() {
    if (!isAdmin()) return;
    try {
      const [overview, users, audit] = await Promise.all([
        API.getPlatformOverview(),
        API.listPlatformUsers(state.platformUserFilter === 'all' ? undefined : state.platformUserFilter),
        API.listAuditLogs(60),
      ]);
      state.platformOverview = overview;
      state.platformUsers = users;
      state.platformAudit = audit;
    } catch (err) {
      showToast(err.message);
    }
    if (state.view === 'platformPanel') renderPlatformPanelBody();
  }

  /* Navigation & Chrome */
  function renderStoreSwitcher() {
    const el = document.getElementById('sidebarStoreSwitcher');
    if (!el) return;
    const list = state.publicStores;
    if (list.length <= 1 && !isAdmin()) {
      el.classList.add('hidden');
      return;
    }
    const items = isAdmin() && state.platformOverview?.stores?.length
      ? state.platformOverview.stores
      : list;
    if (items.length <= 1) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    el.innerHTML = `<select id="storeSwitchSelect" aria-label="Selecionar estabelecimento">
      ${items.map((s) => `<option value="${escapeHtml(s.slug)}" ${s.slug === state.activeSlug ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}
    </select>`;
  }

  function renderBadges() {
    const sum = computeBagSummary();
    const sBag = document.getElementById('sidebarBagCount');
    if (sBag) {
      sBag.textContent = String(sum.count);
      sBag.classList.toggle('hidden', sum.count === 0);
    }

    const floatingBar = document.getElementById('floatingBagBar');
    if (floatingBar) {
      const showFloat = sum.count > 0 && state.view === 'menu';
      floatingBar.classList.toggle('hidden', !showFloat);
      document.getElementById('floatingBagCount').textContent = String(sum.count);
      document.getElementById('floatingBagTotal').textContent =
        M.formatBRL(sum.total) + (sum.hasConsultItems ? '+' : '');
    }

    const newCount = state.orders.filter((o) => o.status === 'novo').length;
    const sOrd = document.getElementById('sidebarOrdersBadge');
    const mOrd = document.getElementById('mobileOrdersBadge');
    const stBadge = document.getElementById('sidebarStoreBadge');

    if (sOrd) {
      sOrd.textContent = String(newCount);
      sOrd.classList.toggle('hidden', newCount === 0 || isManager());
    }
    if (mOrd) {
      mOrd.textContent = String(newCount);
      mOrd.classList.toggle('hidden', newCount === 0);
    }
    if (stBadge) {
      stBadge.textContent = String(newCount);
      stBadge.classList.toggle('hidden', newCount === 0);
    }

    const sChat = document.getElementById('sidebarChatBadge');
    const mChat = document.getElementById('mobileChatBadge');
    const stChatDot = document.getElementById('storeChatDot');
    for (const el of [sChat, mChat, stChatDot]) {
      if (!el) continue;
      el.textContent = String(state.chatUnreadCount);
      el.classList.toggle('hidden', state.chatUnreadCount <= 0);
    }

    // Role visibility
    const showStore = isManager();
    const showPlatform = isAdmin();
    document.getElementById('sidebarStaffDivider')?.classList.toggle('hidden', !showStore && !showPlatform);
    document.getElementById('navStorePanel')?.classList.toggle('hidden', !showStore);
    document.getElementById('navPlatformPanel')?.classList.toggle('hidden', !showPlatform);

    const demoBox = document.getElementById('sidebarDemoBox');
    if (demoBox) {
      demoBox.classList.toggle('hidden', !state.demoEnabled);
      demoBox.querySelectorAll('[data-demo-role]').forEach((btn) => {
        btn.classList.toggle('active', state.user?.role === btn.dataset.demoRole);
      });
    }

    const mobPanel = document.getElementById('mobNavPanel');
    const mobPanelLabel = document.getElementById('mobNavPanelLabel');
    if (mobPanel && mobPanelLabel) {
      if (showPlatform) {
        mobPanel.classList.remove('hidden');
        mobPanel.dataset.nav = 'platformPanel';
        mobPanelLabel.textContent = 'Gestão';
      } else if (showStore) {
        mobPanel.classList.remove('hidden');
        mobPanel.dataset.nav = 'storePanel';
        mobPanelLabel.textContent = 'Loja';
      } else {
        mobPanel.classList.add('hidden');
      }
    }

    // Account footer (sem cadastro de cliente: apenas acesso administrativo da loja)
    const accTitle = document.getElementById('accountTitle');
    const accSub = document.getElementById('accountSub');
    const accAvatar = document.getElementById('accountAvatar');
    if (state.user && (state.user.role === 'store_owner' || state.user.role === 'platform_admin')) {
      accTitle.textContent = state.user.name || 'Lu Burguers';
      accSub.textContent =
        state.user.role === 'platform_admin'
          ? 'Gestão da Plataforma'
          : 'Painel da Loja';
      accAvatar.textContent = (state.user.name || 'L').trim().charAt(0).toUpperCase();
    } else {
      accTitle.textContent = 'Acesso da Loja';
      accSub.textContent = 'Entrar no painel';
      accAvatar.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
    }
  }

  function renderStoreHeader() {
    const s = state.store;
    document.getElementById('sidebarBrandName').textContent = s.name;
    document.getElementById('sidebarBrandLogo').src = safeSrc(s.logoUrl, 'img/logo_hd.png');
    document.getElementById('storeName').textContent = s.name;
    document.getElementById('storeLogoImg').src = safeSrc(s.logoUrl, 'img/logo_hd.png');
    document.getElementById('storeSubtitle').textContent = s.subtitle || '';

    const bannerEl = document.getElementById('storeBanner');
    if (bannerEl) {
      const bUrl = safeSrc(s.bannerUrl, 'img/salao.jpg');
      bannerEl.style.backgroundImage = `linear-gradient(180deg, rgba(20, 15, 12, 0.22) 0%, rgba(20, 15, 12, 0.66) 100%), url('${bUrl.replace(/'/g, '%27')}')`;
      bannerEl.style.backgroundPosition = 'center 42%';
      bannerEl.style.backgroundSize = 'cover';
    }

    const badgeEl = document.getElementById('bannerBadge');
    if (badgeEl) {
      const cityShort = (s.city || 'Pindamonhangaba').replace(/\s*-\s*SP$/i, '');
      badgeEl.textContent = `${s.since || 'Desde 2001'} · ${cityShort}`;
    }

    document.getElementById('storeRating').innerHTML = `<span>★ ${escapeHtml(s.rating || '5,0')}</span><span class="muted-count">(${escapeHtml(s.reviewCount ?? 0)})</span>`;

    const promoText = String(s.promoText || '').trim();
    const promoBar = document.getElementById('storePromoBar');
    if (promoBar) {
      promoBar.classList.toggle('hidden', !promoText);
      document.getElementById('storePromoText').textContent = promoText;
    }

    const minFee =
      s.minDeliveryFee !== undefined && s.minDeliveryFee !== null
        ? Number(s.minDeliveryFee) || 0
        : Number(s.deliveryFee) || 0;
    const avgPrep = s.effectivePrepMinutes || s.avgPrepMinutes || 20;

    document.getElementById('storeMetaRow').innerHTML = `
      <span class="meta-item">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        ~${escapeHtml(avgPrep)} min preparo
      </span>
      <span class="meta-item">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>
        Retirada ${escapeHtml(s.pickupTime || '15–25 min')}
      </span>
      <span class="meta-item">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6h3l2 5h-5V6zM5.5 17.5L9 10h6"/></svg>
        Entrega <strong>a partir de ${escapeHtml(M.formatBRL(minFee))}</strong>
      </span>
    `;

    document.getElementById('storeAddressText').textContent =
      s.address || s.city || 'Pindamonhangaba - SP';

    const open = M.isStoreOpenAt(s, new Date());
    const iconWrap = document.getElementById('statusIconWrap');
    if (iconWrap) {
      iconWrap.classList.toggle('is-open', open);
      iconWrap.classList.toggle('is-closed', !open);
    }
    document.getElementById('storeStatusText').textContent = open
      ? 'Aberto agora'
      : 'Fechado agora';
    document.getElementById('hoursToggle').setAttribute('aria-expanded', String(state.hoursOpen));
    document.getElementById('hoursToggleLabel').textContent = state.hoursOpen ? 'Ocultar' : 'Horários';
    const hoursList = document.getElementById('hoursList');
    hoursList.classList.toggle('hidden', !state.hoursOpen);
    hoursList.innerHTML = (s.hours || [])
      .map(
        (h) => `<div class="hours-row"><span>${escapeHtml(h.day)}</span><strong>${h.closed ? 'Fechado' : `${escapeHtml(h.open)} – ${escapeHtml(h.close)}`}</strong></div>`
      )
      .join('');

    // Photos gallery
    const spaceBox = document.getElementById('spaceBox');
    const spaceBody = document.getElementById('spaceBody');
    const spaceGallery = document.getElementById('spaceGallery');
    if (spaceBox) {
      const hasPhotos = state.photos.length > 0;
      spaceBox.classList.toggle('hidden', !hasPhotos);
      if (hasPhotos && spaceGallery) {
        spaceGallery.innerHTML = state.photos
          .map(
            (ph) => `
          <figure class="space-photo">
            <img loading="lazy" decoding="async" src="${escapeHtml(safeSrc(ph.url))}" alt="${escapeHtml(ph.caption || s.name)}">
            <figcaption>${escapeHtml(ph.caption || s.name)}</figcaption>
          </figure>`
          )
          .join('');
      }
    }
    if (spaceBody) {
      spaceBody.classList.toggle('hidden', !state.spaceOpen);
      document.getElementById('spaceToggle').setAttribute('aria-expanded', String(state.spaceOpen));
      document.getElementById('spaceToggleLabel').textContent = state.spaceOpen ? 'Ocultar' : 'Ver fotos';
    }

    const waIntl = M.toBrPhoneIntl(s.whatsapp);
    const waHref = waIntl ? `https://wa.me/${waIntl}` : '';
    const waText = waIntl ? M.formatBrPhone(s.whatsapp) : '';
    const igHandle = s.instagram || '';
    const igHref = igHandle ? `https://instagram.com/${encodeURIComponent(igHandle.replace(/^@/, ''))}` : '';
    const fbHandle = s.facebook || '';
    const fbHref = fbHandle ? `https://facebook.com/${encodeURIComponent(fbHandle.replace(/^\//, ''))}` : '';
    const landline = s.phoneLandline || '';

    const spaceContacts = document.getElementById('spaceContacts');
    if (spaceContacts) {
      spaceContacts.innerHTML = [
        waHref ? `<a class="space-chip" href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer">WhatsApp ${escapeHtml(waText)}</a>` : '',
        landline ? `<span class="space-chip">Disk ${escapeHtml(landline)}</span>` : '',
        igHref ? `<a class="space-chip" href="${escapeHtml(igHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(igHandle)}</a>` : '',
        fbHref ? `<a class="space-chip" href="${escapeHtml(fbHref)}" target="_blank" rel="noopener noreferrer">fb${escapeHtml(fbHandle)}</a>` : '',
      ].filter(Boolean).join('');
    }

    const footer = document.getElementById('storeFooter');
    if (footer) {
      footer.innerHTML = `
        <span><strong>${escapeHtml(s.name)}</strong> · ${escapeHtml(s.since || '')} · ${escapeHtml(s.city || '')}</span>
        <div class="footer-links">
          ${waHref ? `<a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer">WhatsApp: ${escapeHtml(waText)}</a>` : ''}
          ${landline ? `<span>Disk: ${escapeHtml(landline)}</span>` : ''}
          ${igHref ? `<a href="${escapeHtml(igHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(igHandle)}</a>` : ''}
        </div>
      `;
    }
  }

  function renderCategoryPills() {
    const visibleCats = state.categories.filter((c) => c.active !== false);
    const container = document.getElementById('catPills');
    container.innerHTML = visibleCats
      .map(
        (cat) =>
          `<button type="button" class="cat-pill ${state.activeCategory === cat.id ? 'active' : ''}" data-cat="${escapeHtml(cat.id)}" role="tab" aria-selected="${state.activeCategory === cat.id}">${escapeHtml(cat.label)}</button>`
      )
      .join('');
  }

  function renderProductCard(item) {
    const priceText =
      item.price !== null && item.price !== undefined
        ? M.formatBRL(item.price)
        : 'Consulte';
    const qty = qtyInBag(item.id);
    const soldOut = item.available === false;
    return `
      <button type="button" class="product-card ${soldOut ? 'is-soldout' : ''}" data-open-item="${escapeHtml(item.id)}" ${soldOut ? 'disabled' : ''}>
        <div class="product-info">
          <h3 class="product-name">${escapeHtml(item.name)}</h3>
          <p class="product-desc">${escapeHtml(item.description || '')}</p>
          <div class="product-bottom">
            <span class="product-price">${escapeHtml(priceText)}</span>
            ${soldOut ? '<span class="product-soldout-pill">Esgotado</span>' : `<span class="product-meta-tag">~${escapeHtml(item.prepTimeMinutes || 15)} min</span>`}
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
      const matched = state.products.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          (item.description || '').toLowerCase().includes(q) ||
          (Array.isArray(item.ingredients) && item.ingredients.some((i) => i.toLowerCase().includes(q)))
      );
      if (!matched.length) {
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

    const visibleCats = state.categories.filter((c) => c.active !== false);
    const html = visibleCats
      .map((cat) => {
        const items =
          cat.id === 'destaques'
            ? state.products.filter((i) => i.featured)
            : state.products.filter((i) => i.category === cat.id);
        if (!items.length) return '';
        return `
          <div class="menu-section" id="sec-${escapeHtml(cat.id)}">
            <h2 class="menu-section-title">${escapeHtml(cat.label)}</h2>
            <div class="products-grid">${items.map(renderProductCard).join('')}</div>
          </div>
        `;
      })
      .join('');

    container.innerHTML =
      html ||
      '<div class="empty-state"><h3>Cardápio em atualização</h3><p>Logo teremos novidades por aqui.</p></div>';
  }

  function switchView(viewName) {
    if (viewName === 'storePanel' && !isManager()) {
      showToast('Entre com sua conta da loja para acessar o painel.');
      return switchView('auth');
    }
    if (viewName === 'platformPanel' && !isAdmin()) {
      showToast('Acesso restrito à Gestão da Plataforma.');
      return switchView('menu');
    }
    if (viewName === 'auth' && state.view !== 'auth') {
      state.prevView = state.view;
      state.authStep = 'phone';
      state.authPhoneDraft = state.user?.phone ? M.formatBrPhone(state.user.phone) : '';
    }

    state.view = viewName;
    const map = {
      menu: 'viewMenu',
      orders: 'viewOrders',
      chat: 'viewChat',
      profile: 'viewProfile',
      storePanel: 'viewStorePanel',
      platformPanel: 'viewPlatformPanel',
      auth: 'viewAuth',
    };
    Object.entries(map).forEach(([k, id]) => {
      document.getElementById(id)?.classList.toggle('hidden', k !== viewName);
    });
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === viewName);
    });

    renderBadges();

    if (viewName === 'orders') {
      renderOrdersView();
      loadOrders();
      startPolling();
    } else if (viewName === 'chat') {
      renderChatView();
      loadChatData().then(() => {
        if (state.user && state.user.role === 'customer' && state.chatUnreadCount > 0) {
          API.markMessagesRead(state.activeSlug).then(() => {
            state.chatUnreadCount = 0;
            renderBadges();
          });
        }
      });
      startPolling();
    } else if (viewName === 'storePanel') {
      renderStorePanel();
      Promise.all([loadOrders(), loadChatData()]);
      if (state.storeTab === 'settings') renderStorePanelBody();
      startPolling();
    } else if (viewName === 'platformPanel') {
      renderPlatformPanel();
      loadPlatformData();
      stopPolling();
    } else {
      stopPolling();
    }

    if (viewName === 'profile') renderProfileView();
    if (viewName === 'auth') renderAuthView();

    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function startPolling() {
    stopPolling();
    if (API.getMode() !== 'api') return;
    pollTimer = setInterval(() => {
      if (document.hidden || !state.user) return;
      if (state.view === 'orders') loadOrders(true);
      if (state.view === 'chat') loadChatData(true);
      if (state.view === 'storePanel') {
        loadOrders(true);
        loadChatData(true);
      }
    }, 8000);
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  /* Item Customization Modal */
  function openItemModal(itemId) {
    const item = productMap().get(itemId);
    if (!item || item.available === false) return;
    state.modalItem = item;
    state.modalQty = 1;
    state.modalExtras = new Set();
    state.modalRemovedIng = new Set();
    state.modalNotes = '';
    renderItemModal();
    document.getElementById('itemModal').classList.remove('hidden');
  }

  function closeItemModal() {
    document.getElementById('itemModal').classList.add('hidden');
    state.modalItem = null;
  }

  function computeModalUnitTotal() {
    const item = state.modalItem;
    if (!item) return { unit: null, extrasSum: 0 };
    const aMap = addonMap();
    let extrasSum = 0;
    if (item.allowExtras) {
      for (const eid of state.modalExtras) {
        const addon = aMap.get(eid);
        if (addon && addon.available !== false) extrasSum += Number(addon.price) || 0;
      }
    }
    if (item.price === null || item.price === undefined) return { unit: null, extrasSum };
    return { unit: Number(item.price) + extrasSum, extrasSum };
  }

  function renderItemModal() {
    const item = state.modalItem;
    if (!item) return;
    const priceLabel =
      item.price !== null && item.price !== undefined
        ? M.formatBRL(item.price)
        : 'Consulte o preço';
    const ingredients = Array.isArray(item.ingredients) ? item.ingredients : [];

    const ingHtml = ingredients.length
      ? `
      <div>
        <p class="section-caption">Ingredientes — toque para retirar</p>
        <div class="chip-list">
          ${ingredients
            .map((ing) => {
              const rem = state.modalRemovedIng.has(ing);
              return `<button type="button" class="ing-chip ${rem ? 'removed' : ''}" data-toggle-ing="${escapeHtml(ing)}">${rem ? 'Sem ' : ''}${escapeHtml(ing)}</button>`;
            })
            .join('')}
        </div>
      </div>`
      : '';

    const activeAddons = state.addons.filter((a) => a.available !== false);
    const addonsHtml =
      item.allowExtras && activeAddons.length
        ? `
      <div>
        <p class="section-caption">Adicionais (opcional)</p>
        <div class="addon-list">
          ${activeAddons
            .map(
              (a) => `
            <label class="addon-row">
              <span class="addon-row-left">
                <input type="checkbox" data-addon="${escapeHtml(a.id)}" ${state.modalExtras.has(a.id) ? 'checked' : ''}>
                <span>${escapeHtml(a.name)}</span>
              </span>
              <span class="product-price">${Number(a.price) > 0 ? '+ ' + escapeHtml(M.formatBRL(a.price)) : 'Grátis'}</span>
            </label>`
            )
            .join('')}
        </div>
      </div>`
        : '';

    document.getElementById('itemModalBody').innerHTML = `
      ${renderThumb(item.image, item.name, 'thumb-lg')}
      <div>
        <h2 id="itemModalTitle" style="margin:0;font-size:21px;font-weight:700;letter-spacing:-0.02em">${escapeHtml(item.name)}</h2>
        <p style="margin:5px 0 8px;font-size:13.5px;line-height:1.45;color:var(--muted)">${escapeHtml(item.description || '')}</p>
        <div style="display:flex;align-items:center;gap:10px">
          <strong class="product-price" style="font-size:16px">${escapeHtml(priceLabel)}</strong>
          <span class="product-meta-tag">Preparo ~${escapeHtml(item.prepTimeMinutes || 15)} min</span>
        </div>
      </div>
      ${ingHtml}
      ${addonsHtml}
      <div class="field">
        <label for="itemNotesInput">Observações</label>
        <textarea id="itemNotesInput" maxlength="180" placeholder="Ex.: ponto da carne, maionese à parte...">${escapeHtml(state.modalNotes)}</textarea>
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
      btn.textContent = `Adicionar · ${M.formatBRL(unit * state.modalQty)}`;
    } else if (extrasSum > 0) {
      btn.textContent = `Adicionar · Consulta (+${M.formatBRL(extrasSum * state.modalQty)})`;
    } else {
      btn.textContent = 'Adicionar · Sob consulta';
    }
  }

  function addModalItemToBag() {
    const item = state.modalItem;
    if (!item) return;
    const extraIds = [...state.modalExtras].sort();
    const removedIngredients = [...state.modalRemovedIng].sort();
    const notes = state.modalNotes.trim().slice(0, 180);
    const signature = `${item.id}|${extraIds.join(',')}|${removedIngredients.join(',')}|${notes}`;
    const existing = state.bag.find((b) => b.signature === signature);
    if (existing) {
      existing.qty += state.modalQty;
    } else {
      state.bag.push({
        signature,
        id: item.id,
        qty: state.modalQty,
        extraIds,
        removedIngredients,
        notes,
      });
    }
    saveBag();
    closeItemModal();
    showToast(`${item.name} adicionado à sacola`);
  }

  /* Bag & Checkout */
  function renderCepResultCard(info, errText, loading) {
    if (loading) {
      return '<div class="cep-result-card"><span class="cep-result-hint">Buscando endereço pelo CEP...</span></div>';
    }
    if (errText) {
      return `<div class="cep-error">${escapeHtml(errText)}</div>`;
    }
    if (!info) return '';
    const cityState = [info.city, info.state].filter(Boolean).join(' - ');
    const headline = [info.street, info.neighborhood].filter(Boolean).join(' · ');
    const summaryLine = [headline, cityState].filter(Boolean).join(', ');
    const dz = info.deliveryZone || null;
    return `
      <div class="cep-result-card">
        <span class="cep-result-line">📍 ${escapeHtml(summaryLine || info.formatted || info.cep)}</span>
        ${!info.street ? '<span class="cep-result-hint">Complete o nome da rua e o número abaixo.</span>' : ''}
        ${
          dz
            ? `<span class="cep-zone-badge">Entrega (${escapeHtml(dz.name)}) · ${escapeHtml(M.formatBRL(dz.fee))}</span>`
            : '<span class="cep-result-hint">Valor da entrega será confirmado pela loja.</span>'
        }
      </div>
    `;
  }

  function renderCheckoutTotalsInner(summary) {
    const avgPrep = state.store.effectivePrepMinutes || state.store.avgPrepMinutes || 20;
    const estMinutes = summary.zone
      ? avgPrep + (Number(summary.zone.extraMinutes) || 0)
      : avgPrep + 15;
    const consultTag = summary.hasConsultItems ? ' (+ consulta)' : '';
    const addrLen = String(state.checkoutAddress || '').trim().length;
    const deliveryLabel =
      state.deliveryMode === 'entrega'
        ? summary.zone
          ? `Entrega · ${escapeHtml(summary.zone.name)}`
          : 'Entrega'
        : 'Retirada';
    const deliveryVal =
      state.deliveryMode === 'entrega'
        ? summary.zone
          ? escapeHtml(M.formatBRL(summary.deliveryFee))
          : addrLen >= 5
            ? 'Definido pela loja'
            : 'Informe o CEP'
        : 'Grátis';
    const totalVal =
      state.deliveryMode === 'entrega' && !summary.zone
        ? `${escapeHtml(M.formatBRL(summary.subtotal))}${consultTag} + entrega`
        : `${escapeHtml(M.formatBRL(summary.total))}${consultTag}`;
    return `
      <div class="totals-line">
        <span>Subtotal</span>
        <span>${escapeHtml(M.formatBRL(summary.subtotal))}${consultTag}</span>
      </div>
      <div class="totals-line">
        <span>${deliveryLabel}</span>
        <span>${deliveryVal}</span>
      </div>
      <div class="totals-line">
        <span>Previsão estimada</span>
        <span>${state.deliveryMode === 'entrega' ? `~${estMinutes} min` : escapeHtml(state.store.pickupTime)}</span>
      </div>
      <div class="totals-line grand">
        <span>Total</span>
        <span>${totalVal}</span>
      </div>
    `;
  }

  function updateCheckoutTotalsInPlace() {
    const box = document.getElementById('checkoutTotalsBox');
    if (box) box.innerHTML = renderCheckoutTotalsInner(computeBagSummary());
  }

  function scheduleCheckoutQuote(address, cep) {
    clearTimeout(coQuoteTimer);
    coQuoteTimer = setTimeout(async () => {
      try {
        const res = await API.quoteDelivery(state.activeSlug, { address, cep });
        state.checkoutZone = res?.deliveryZone || null;
        updateCheckoutTotalsInPlace();
      } catch {
        // ignore transient quote errors
      }
    }, 400);
  }

  function updateEditOrderTotalsInPlace() {
    const eo = state.editingOrder;
    const box = document.getElementById('editOrderTotalsBox');
    if (!eo || !box) return;
    const estSubtotal = eo.items.reduce(
      (sum, it) => sum + (it.unitPrice !== null ? Number(it.unitPrice) * it.qty : 0),
      0
    );
    const hasZone = eo.deliveryMode !== 'entrega' || Boolean(eo.deliveryZone);
    const estFee =
      eo.deliveryMode === 'entrega' && eo.deliveryZone
        ? Number(eo.deliveryZone.fee) || 0
        : 0;
    const feeText =
      eo.deliveryMode !== 'entrega'
        ? 'Grátis'
        : hasZone
          ? escapeHtml(M.formatBRL(estFee))
          : 'Definido pela loja';
    const totalText =
      eo.deliveryMode === 'entrega' && !hasZone
        ? `${escapeHtml(M.formatBRL(estSubtotal))} + entrega`
        : escapeHtml(M.formatBRL(estSubtotal + estFee));
    box.innerHTML = `
      <div class="totals-line"><span>Subtotal estimado</span><span>${escapeHtml(M.formatBRL(estSubtotal))}</span></div>
      <div class="totals-line"><span>${eo.deliveryMode === 'entrega' && eo.deliveryZone?.name ? `Entrega · ${escapeHtml(eo.deliveryZone.name)}` : 'Frete'}</span><span>${feeText}</span></div>
      <div class="totals-line grand"><span>Novo total</span><span>${totalText}</span></div>
    `;
  }

  function scheduleEditOrderQuote(eo) {
    clearTimeout(eoQuoteTimer);
    const targetId = eo.id;
    eoQuoteTimer = setTimeout(async () => {
      if (!state.editingOrder || state.editingOrder.id !== targetId) return;
      try {
        const res = await API.quoteDelivery(state.activeSlug, {
          address: state.editingOrder.address,
          cep: state.editingOrder.cep,
        });
        if (!state.editingOrder || state.editingOrder.id !== targetId) return;
        state.editingOrder.deliveryZone = res?.deliveryZone || null;
        state.editingOrder.deliveryZoneId = res?.deliveryZone?.id || '';
        updateEditOrderTotalsInPlace();
      } catch {
        // ignore transient quote errors
      }
    }, 400);
  }

  function syncCheckoutDraftFromDom() {
    const n = document.getElementById('coName');
    const p = document.getElementById('coPhone');
    const c = document.getElementById('coCep');
    const num = document.getElementById('coNumber');
    const a = document.getElementById('coAddress');
    const ch = document.getElementById('coChange');
    if (n) state.checkoutName = n.value;
    if (p) state.checkoutPhone = M.formatBrPhone(p.value);
    if (c) state.checkoutCep = M.formatBrCep(c.value);
    if (num) state.checkoutNumber = num.value;
    if (a) state.checkoutAddress = a.value;
    if (ch) state.checkoutChangeFor = ch.value;
  }

  async function lookupCepIntoCheckout(rawCep) {
    syncCheckoutDraftFromDom();
    const digits = M.normalizeBrCep(rawCep !== undefined ? rawCep : state.checkoutCep);
    state.checkoutCep = M.formatBrCep(digits);
    if (digits.length !== 8) {
      state.checkoutCepInfo = null;
      state.checkoutCepLoading = false;
      state.checkoutCepError = 'Informe um CEP válido com 8 dígitos.';
      renderBagDrawer();
      return;
    }
    state.checkoutCepLoading = true;
    state.checkoutCepError = '';
    renderBagDrawer();
    try {
      const info = await API.lookupCep(digits, state.activeSlug);
      if (M.normalizeBrCep(state.checkoutCep) !== digits) return;
      state.checkoutCepLoading = false;
      state.checkoutCepInfo = info;
      state.checkoutCepError = '';
      state.checkoutAddress = M.composeAddressFromCep(
        info,
        state.checkoutNumber,
        info.complement
      );
      state.checkoutZone = info.deliveryZone || null;
      if (state.checkoutZone) {
        showToast(
          `Endereço encontrado! Entrega: ${M.formatBRL(state.checkoutZone.fee)}`
        );
      } else {
        showToast('Endereço preenchido pelo CEP!');
      }
      renderBagDrawer();
    } catch (err) {
      if (M.normalizeBrCep(state.checkoutCep) !== digits) return;
      state.checkoutCepLoading = false;
      state.checkoutCepInfo = null;
      state.checkoutCepError =
        err.message || 'Não foi possível consultar o CEP agora.';
      renderBagDrawer();
    }
  }

  async function lookupCepIntoProfile(rawCep) {
    const pfNameVal = document.getElementById('pfName')?.value;
    const pfPhoneVal = document.getElementById('pfPhone')?.value;
    const digits = M.normalizeBrCep(rawCep !== undefined ? rawCep : state.profileCep);
    state.profileCep = M.formatBrCep(digits);
    if (digits.length !== 8) {
      state.profileCepInfo = null;
      state.profileCepLoading = false;
      state.profileCepError = 'Informe um CEP válido com 8 dígitos.';
      renderProfileView();
      return;
    }
    state.profileCepLoading = true;
    state.profileCepError = '';
    const keepName = pfNameVal !== undefined ? pfNameVal : state.user?.name || '';
    const keepPhone = pfPhoneVal !== undefined ? pfPhoneVal : M.formatBrPhone(state.user?.phone || '');
    renderProfileView();
    const restoreBasics = () => {
      const nEl = document.getElementById('pfName');
      const pEl = document.getElementById('pfPhone');
      if (nEl) nEl.value = keepName;
      if (pEl) pEl.value = keepPhone;
    };
    restoreBasics();
    try {
      const info = await API.lookupCep(digits, state.activeSlug);
      if (M.normalizeBrCep(state.profileCep) !== digits) return;
      state.profileCepLoading = false;
      state.profileCepInfo = info;
      state.profileCepError = '';
      state.profileZoneId = info.deliveryZone?.id || '';
      const formatted = M.composeAddressFromCep(info, '', info.complement);
      renderProfileView();
      restoreBasics();
      const addrEl = document.getElementById('pfAddress');
      if (addrEl) addrEl.value = formatted;
      showToast(
        info.deliveryZone
          ? `Endereço encontrado! Entrega: ${M.formatBRL(info.deliveryZone.fee)}`
          : 'Endereço preenchido pelo CEP!'
      );
    } catch (err) {
      if (M.normalizeBrCep(state.profileCep) !== digits) return;
      state.profileCepLoading = false;
      state.profileCepInfo = null;
      state.profileCepError =
        err.message || 'Não foi possível consultar o CEP agora.';
      renderProfileView();
      restoreBasics();
    }
  }

  async function lookupCepIntoEditOrder(rawCep) {
    const eo = state.editingOrder;
    if (!eo) return;
    const addrEl = document.getElementById('eoAddr');
    if (addrEl) eo.address = addrEl.value;
    const digits = M.normalizeBrCep(rawCep !== undefined ? rawCep : eo.cep);
    eo.cep = M.formatBrCep(digits);
    if (digits.length !== 8) {
      eo.cepInfo = null;
      eo.cepLoading = false;
      eo.cepError = 'Informe um CEP válido com 8 dígitos.';
      renderEditOrderModal();
      return;
    }
    eo.cepLoading = true;
    eo.cepError = '';
    renderEditOrderModal();
    try {
      const info = await API.lookupCep(digits, state.activeSlug);
      if (!state.editingOrder || state.editingOrder.id !== eo.id) return;
      if (M.normalizeBrCep(state.editingOrder.cep) !== digits) return;
      eo.cepLoading = false;
      eo.cepInfo = info;
      eo.cepError = '';
      eo.address = M.composeAddressFromCep(info, '', info.complement);
      eo.deliveryZone = info.deliveryZone || null;
      eo.deliveryZoneId = info.deliveryZone?.id || '';
      if (eo.deliveryZone) {
        showToast(
          `Endereço encontrado! Entrega: ${M.formatBRL(eo.deliveryZone.fee)}`
        );
      } else {
        showToast('Endereço preenchido pelo CEP!');
      }
      renderEditOrderModal();
    } catch (err) {
      if (!state.editingOrder || state.editingOrder.id !== eo.id) return;
      if (M.normalizeBrCep(state.editingOrder.cep) !== digits) return;
      eo.cepLoading = false;
      eo.cepInfo = null;
      eo.cepError = err.message || 'Não foi possível consultar o CEP agora.';
      renderEditOrderModal();
    }
  }

  function openBagDrawer() {
    state.checkoutError = '';
    if (!state.checkoutName && state.user?.name && state.user.role === 'customer') {
      state.checkoutName = state.user.name;
    }
    if (!state.checkoutPhone && state.user?.phone) {
      state.checkoutPhone = M.formatBrPhone(state.user.phone);
    }
    if (!state.checkoutAddress && state.user?.defaultAddress) {
      state.checkoutAddress = state.user.defaultAddress;
    }
    if (!state.checkoutZone && (state.checkoutAddress || state.checkoutCep)) {
      scheduleCheckoutQuote(state.checkoutAddress, state.checkoutCep);
    }
    renderBagDrawer();
    document.getElementById('bagDrawer').classList.remove('hidden');
  }

  function closeBagDrawer() {
    document.getElementById('bagDrawer').classList.add('hidden');
  }

  function renderBagDrawer() {
    const body = document.getElementById('bagDrawerBody');
    const summary = computeBagSummary();
    const pMap = productMap();
    const aMap = addonMap();

    if (!state.bag.length) {
      body.innerHTML = `
        <div class="empty-state" style="margin-top:16px">
          <h3>Sua sacola está vazia</h3>
          <p>Escolha seus lanches, porções, combos ou bebidas no cardápio.</p>
          <button type="button" class="btn-primary btn-sm" id="bagGoMenuBtn">Explorar cardápio</button>
        </div>
      `;
      return;
    }

    const itemsHtml = state.bag
      .map((entry, idx) => {
        const product = pMap.get(entry.id);
        if (!product) return '';
        let extrasSum = 0;
        const extraNames = [];
        for (const eid of entry.extraIds || []) {
          const addon = aMap.get(eid);
          if (addon) {
            extraNames.push(addon.name);
            extrasSum += Number(addon.price) || 0;
          }
        }
        const priceLabel =
          product.price !== null && product.price !== undefined
            ? M.formatBRL((Number(product.price) + extrasSum) * entry.qty)
            : extrasSum > 0
              ? `Consulta (+${M.formatBRL(extrasSum * entry.qty)})`
              : 'Sob consulta';

        return `
          <div class="bag-item">
            ${renderThumb(product.image, product.name, 'thumb-sm')}
            <div class="bag-item-info">
              <div class="bag-item-title">${escapeHtml(product.name)}</div>
              ${extraNames.length ? `<div class="bag-item-meta">+ ${escapeHtml(extraNames.join(', '))}</div>` : ''}
              ${entry.removedIngredients?.length ? `<div class="bag-item-meta">− Sem ${escapeHtml(entry.removedIngredients.join(', '))}</div>` : ''}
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

    body.innerHTML = `
      <div>${itemsHtml}</div>

      <div>
        <p class="section-caption">Recebimento</p>
        <div class="ios-segmented full" style="margin-bottom:0">
          <button type="button" class="ios-seg-btn ${state.deliveryMode === 'entrega' ? 'active' : ''}" data-checkout-mode="entrega">Entrega</button>
          <button type="button" class="ios-seg-btn ${state.deliveryMode === 'retirada' ? 'active' : ''}" data-checkout-mode="retirada">Retirada grátis</button>
        </div>
      </div>

      <form id="checkoutForm" style="display:flex;flex-direction:column;gap:12px">
        <div class="field">
          <label for="coName">Seu nome</label>
          <input type="text" id="coName" required placeholder="Ex.: Maria Silva" value="${escapeHtml(state.checkoutName)}">
        </div>
        <div class="field">
          <label for="coPhone">Seu WhatsApp</label>
          <div class="phone-input-wrap">
            <span class="phone-prefix">+55</span>
            <input type="tel" id="coPhone" required placeholder="(12) 90000-0000" value="${escapeHtml(state.checkoutPhone)}">
          </div>
        </div>
        ${
          state.deliveryMode === 'entrega'
            ? `
          <div class="cep-row">
            <div class="field">
              <label for="coCep">CEP</label>
              <input type="text" id="coCep" inputmode="numeric" maxlength="9" placeholder="00000-000" value="${escapeHtml(state.checkoutCep)}">
            </div>
            <button type="button" class="btn-secondary btn-sm" id="coCepSearchBtn" ${state.checkoutCepLoading ? 'disabled' : ''}>${state.checkoutCepLoading ? 'Buscando...' : 'Buscar'}</button>
            <div class="field cep-number-field">
              <label for="coNumber">Número</label>
              <input type="text" id="coNumber" maxlength="20" placeholder="Nº" value="${escapeHtml(state.checkoutNumber)}">
            </div>
          </div>
          ${renderCepResultCard(state.checkoutCepInfo, state.checkoutCepError, state.checkoutCepLoading)}
          <div class="field">
            <label for="coAddress">Endereço completo</label>
            <textarea id="coAddress" required placeholder="Rua, número, bairro e complemento">${escapeHtml(state.checkoutAddress)}</textarea>
          </div>`
            : `
          <div class="notice-bar" style="margin:0">
            Retirada em <strong>${escapeHtml(state.store.city || state.store.name)}</strong> · Previsão ${escapeHtml(state.store.pickupTime || '15–25 min')}
          </div>`
        }

        <div>
          <p class="section-caption">Pagamento</p>
          <div class="ios-segmented cols-3" style="margin-bottom:0">
            <button type="button" class="ios-seg-btn ${state.checkoutPayment === 'pix' ? 'active' : ''}" data-pay="pix">Pix</button>
            <button type="button" class="ios-seg-btn ${state.checkoutPayment === 'cartao' ? 'active' : ''}" data-pay="cartao">Cartão</button>
            <button type="button" class="ios-seg-btn ${state.checkoutPayment === 'dinheiro' ? 'active' : ''}" data-pay="dinheiro">Dinheiro</button>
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

        <div class="totals-box" id="checkoutTotalsBox">
          ${renderCheckoutTotalsInner(summary)}
        </div>

        ${state.checkoutError ? `<div class="form-error">${escapeHtml(state.checkoutError)}</div>` : ''}

        <button type="submit" class="btn-primary btn-block" ${state.checkoutSubmitting ? 'disabled' : ''}>
          ${state.checkoutSubmitting ? 'Enviando pedido...' : 'Enviar pedido'}
        </button>
      </form>
    `;
  }

  async function submitOrder(e) {
    e.preventDefault();
    if (state.checkoutSubmitting) return;

    const name = (document.getElementById('coName')?.value || state.checkoutName).trim();
    const phoneDigits = M.normalizeBrPhone(document.getElementById('coPhone')?.value || state.checkoutPhone);
    const cepVal = document.getElementById('coCep')?.value;
    const numVal = document.getElementById('coNumber')?.value;
    const address = (document.getElementById('coAddress')?.value || state.checkoutAddress).trim();
    const changeFor = (document.getElementById('coChange')?.value || state.checkoutChangeFor).trim();

    state.checkoutName = name;
    state.checkoutPhone = M.formatBrPhone(phoneDigits);
    if (cepVal !== undefined) state.checkoutCep = M.formatBrCep(cepVal);
    if (numVal !== undefined) state.checkoutNumber = numVal;
    state.checkoutAddress = address;
    state.checkoutChangeFor = changeFor;

    if (name.length < 2) {
      state.checkoutError = 'Informe seu nome.';
      return renderBagDrawer();
    }
    if (phoneDigits.length < 10 || phoneDigits.length > 11) {
      state.checkoutError = 'Informe um WhatsApp válido com DDD.';
      return renderBagDrawer();
    }
    if (state.deliveryMode === 'entrega' && address.length < 5) {
      state.checkoutError = 'Informe o endereço completo para entrega.';
      return renderBagDrawer();
    }

    const zone = state.deliveryMode === 'entrega' ? state.checkoutZone : null;
    state.checkoutError = '';
    state.checkoutSubmitting = true;
    renderBagDrawer();

    try {
      const order = await API.createOrder(state.activeSlug, {
        customer: { name, phone: phoneDigits },
        deliveryMode: state.deliveryMode,
        deliveryZoneId: zone ? zone.id : '',
        cep: state.checkoutCep,
        address,
        paymentMethod: state.checkoutPayment,
        changeFor,
        items: state.bag.map((b) => ({
          id: b.id,
          qty: b.qty,
          extraIds: b.extraIds || [],
          removedIngredients: b.removedIngredients || [],
          notes: b.notes || '',
        })),
      });

      // Automatically ensure customer has a real session to view/edit/chat about their order
      if (!state.user) {
        const authRes = await API.loginCustomer({
          phone: phoneDigits,
          name,
          address,
          zoneId: zone ? zone.id : '',
        });
        state.user = authRes.user;
      }

      state.bag = [];
      state.checkoutChangeFor = '';
      state.checkoutSubmitting = false;
      saveBag();
      closeBagDrawer();
      upsertOrderInState(order);
      openConfirmModal(order);
    } catch (err) {
      state.checkoutSubmitting = false;
      state.checkoutError = err.message || 'Não foi possível enviar o pedido.';
      renderBagDrawer();
    }
  }

  /* Confirmation Modal */
  function openConfirmModal(order) {
    const waUrl = order.whatsapp?.customerToStoreUrl || '';
    const previewText = order.whatsapp?.storeText || order.whatsapp?.confirmationText || '';
    const itemsHtml = (order.items || [])
      .map(
        (it) => `
        <div class="order-item-row">
          ${renderThumb(it.image, it.name, 'thumb-xs')}
          <div class="order-item-info">
            <div class="order-item-title">${it.qty}x ${escapeHtml(it.name)}</div>
            ${it.extras?.length ? `<div class="order-item-sub">+ ${escapeHtml(it.extras.map((x) => x.name).join(', '))}</div>` : ''}
            ${it.removedIngredients?.length ? `<div class="order-item-sub">− Sem ${escapeHtml(it.removedIngredients.join(', '))}</div>` : ''}
            ${it.notes ? `<div class="order-item-sub">Obs.: ${escapeHtml(it.notes)}</div>` : ''}
          </div>
          <span class="order-item-price">${it.unitPrice !== null ? escapeHtml(M.formatBRL(it.lineTotal)) : 'Consulta'}</span>
        </div>`
      )
      .join('');

    document.getElementById('confirmModalBody').innerHTML = `
      <div style="text-align:center;padding-top:6px">
        <div style="display:inline-flex;width:54px;height:54px;border-radius:999px;background:var(--ok-bg);color:var(--ok-text);align-items:center;justify-content:center;font-size:26px;font-weight:700;margin-bottom:10px">✓</div>
        <h2 style="margin:0;font-size:22px;font-weight:700;letter-spacing:-0.02em">Pedido ${escapeHtml(order.code)} enviado!</h2>
        <p style="margin:6px 0 0;font-size:13.5px;color:var(--muted)">Confirme no WhatsApp ou acompanhe pelo app.</p>
      </div>
      <div class="order-items">${itemsHtml}</div>
      <div class="totals-box">
        <div class="totals-line grand" style="margin:0;padding:0;border:0">
          <span>Total</span>
          <span>${escapeHtml(M.formatBRL(order.total))}${order.hasConsultItems ? ' (+ consulta)' : ''}</span>
        </div>
      </div>
      <div>
        <p class="section-caption">Resumo pronto</p>
        <div class="wa-preview">${escapeHtml(previewText)}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px">
        ${waUrl ? `<a class="btn-wa btn-block" href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer">Confirmar no WhatsApp da loja</a>` : ''}
        <button type="button" class="btn-secondary btn-block" data-copy-text="${escapeHtml(previewText)}">Copiar resumo</button>
        <button type="button" class="btn-primary btn-block" id="confirmGoOrdersBtn">Acompanhar em Pedidos</button>
      </div>
    `;
    document.getElementById('confirmModal').classList.remove('hidden');
  }

  function closeConfirmModal() {
    document.getElementById('confirmModal').classList.add('hidden');
  }

  /* Order Timeline & Card */
  function renderTimeline(status) {
    if (status === 'cancelado') return '';
    const steps = ['novo', 'confirmado', 'preparando', 'saiu'];
    const labels = ['Recebido', 'Confirmado', 'Preparo', 'Entrega / Pronto'];
    const idx = status === 'concluido' ? 4 : steps.indexOf(status);
    return `
      <div class="order-timeline">
        ${steps
          .map(
            (_, i) => `
          <div class="tl-step ${i <= idx ? 'done' : ''}">
            <div class="tl-bar"></div>
            <span class="tl-label">${labels[i]}</span>
          </div>`
          )
          .join('')}
      </div>
    `;
  }

  function renderOrderCard(order, isStoreView) {
    const st = M.ORDER_STATUSES[order.status] || M.ORDER_STATUSES.novo;
    const statusLabel =
      !isStoreView && order.status === 'novo'
        ? 'Aguardando confirmação'
        : st.label;
    const payLabel =
      M.PAYMENT_LABELS[order.paymentMethod] +
      (order.paymentMethod === 'dinheiro' && order.changeFor ? ` (troco: ${order.changeFor})` : '');

    const itemsHtml = (order.items || [])
      .map(
        (it) => `
        <div class="order-item-row">
          ${renderThumb(it.image, it.name, 'thumb-xs')}
          <div class="order-item-info">
            <div class="order-item-title">${it.qty}x ${escapeHtml(it.name)}</div>
            ${it.extras?.length ? `<div class="order-item-sub">+ ${escapeHtml(it.extras.map((e) => e.name).join(', '))}</div>` : ''}
            ${it.removedIngredients?.length ? `<div class="order-item-sub">− Sem ${escapeHtml(it.removedIngredients.join(', '))}</div>` : ''}
            ${it.notes ? `<div class="order-item-sub">Obs.: ${escapeHtml(it.notes)}</div>` : ''}
          </div>
          <span class="order-item-price">${it.unitPrice !== null ? escapeHtml(M.formatBRL(it.lineTotal)) : 'Consulta'}</span>
        </div>`
      )
      .join('');

    const motoboySummary = [
      `Pedido ${order.code}`,
      `Cliente: ${order.customer?.name || ''}`,
      `Tel: +55 ${M.formatBrPhone(order.customer?.phone || '')}`,
      order.deliveryMode === 'entrega'
        ? `Endereço: ${order.address}${order.deliveryZoneName ? ` (${order.deliveryZoneName})` : ''}`
        : 'Retirada na loja',
      `Pagamento: ${payLabel}`,
      `Total: ${M.formatBRL(order.total)}`,
    ].join(' | ');

    const actions = isStoreView
      ? `
        <div class="order-actions">
          ${order.status === 'novo' ? `<button type="button" class="btn-primary btn-sm" data-set-status="${escapeHtml(order.id)}|confirmado">Confirmar</button>` : ''}
          ${order.status === 'confirmado' ? `<button type="button" class="btn-primary btn-sm" data-set-status="${escapeHtml(order.id)}|preparando">Preparar</button>` : ''}
          ${order.status === 'preparando' ? `<button type="button" class="btn-primary btn-sm" data-set-status="${escapeHtml(order.id)}|saiu">${order.deliveryMode === 'retirada' ? 'Pronto' : 'Saiu p/ entrega'}</button>` : ''}
          ${order.status === 'saiu' ? `<button type="button" class="btn-primary btn-sm" data-set-status="${escapeHtml(order.id)}|concluido">Concluir</button>` : ''}
          ${order.status !== 'cancelado' && order.status !== 'concluido' ? `<button type="button" class="btn-danger-soft btn-sm" data-set-status="${escapeHtml(order.id)}|cancelado">Cancelar</button>` : ''}
          ${order.whatsapp?.storeToCustomerUrl ? `<a class="btn-wa btn-sm" href="${escapeHtml(order.whatsapp.storeToCustomerUrl)}" target="_blank" rel="noopener noreferrer">WhatsApp cliente</a>` : ''}
          <button type="button" class="btn-secondary btn-sm" data-copy-text="${escapeHtml(motoboySummary)}">📋 Motoboy</button>
          <button type="button" class="btn-secondary btn-sm" data-open-thread="${escapeHtml(order.customer?.phone || '')}|${escapeHtml(order.customer?.name || 'Cliente')}">Chat</button>
          <button type="button" class="btn-secondary btn-sm" data-copy-text="${escapeHtml(order.whatsapp?.confirmationText || '')}">Copiar msg</button>
          <button type="button" class="btn-secondary btn-sm" data-delete-order="${escapeHtml(order.id)}">${state.pendingDeleteOrderId === order.id ? 'Confirmar?' : 'Excluir'}</button>
        </div>`
      : `
        <div class="order-actions">
          ${order.status === 'novo' ? `<button type="button" class="btn-primary btn-sm" data-edit-order="${escapeHtml(order.id)}">Editar pedido</button>` : ''}
          ${order.status === 'novo' ? `<button type="button" class="btn-danger-soft btn-sm" data-cancel-order="${escapeHtml(order.id)}">${state.pendingCancelOrderId === order.id ? 'Confirmar cancelamento?' : 'Cancelar'}</button>` : ''}
          <button type="button" class="btn-secondary btn-sm" data-nav="chat">Falar com a loja</button>
          ${order.whatsapp?.customerToStoreUrl ? `<a class="btn-wa btn-sm" href="${escapeHtml(order.whatsapp.customerToStoreUrl)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}
          <button type="button" class="btn-secondary btn-sm" data-copy-text="${escapeHtml(order.whatsapp?.storeText || '')}">Copiar resumo</button>
        </div>`;

    return `
      <article class="order-card">
        <div class="order-head">
          <div>
            <div class="order-code">${escapeHtml(order.code)}</div>
            <div class="order-time">${escapeHtml(formatDateTime(order.createdAt))} · ${order.deliveryMode === 'retirada' ? 'Retirada' : `Entrega${order.deliveryZoneName ? ` (${escapeHtml(order.deliveryZoneName)})` : ''}`}</div>
          </div>
          <span class="status-badge tone-${escapeHtml(st.tone)}">${escapeHtml(statusLabel)}</span>
        </div>
        ${renderTimeline(order.status)}
        <div class="order-customer">
          <span><strong>Cliente:</strong> ${escapeHtml(order.customer?.name || '')}</span>
          <span><strong>Telefone:</strong> <a href="tel:+55${escapeHtml(M.normalizeBrPhone(order.customer?.phone || ''))}" style="color:var(--brand-text);font-weight:700">+55 ${escapeHtml(M.formatBrPhone(order.customer?.phone || ''))}</a></span>
          <span><strong>Pagamento:</strong> ${escapeHtml(payLabel)}</span>
          ${order.deliveryMode === 'entrega' ? `<span><strong>Endereço:</strong> ${escapeHtml(order.address)}</span>` : ''}
          ${order.etaMinutes ? `<span><strong>Previsão:</strong> ${escapeHtml(order.etaMinutes)} min</span>` : ''}
          ${order.storeNote ? `<span><strong>Recado:</strong> ${escapeHtml(order.storeNote)}</span>` : ''}
        </div>
        <div class="order-items">${itemsHtml}</div>
        <div class="order-totals-row">
          <span>Subtotal ${escapeHtml(M.formatBRL(order.subtotal))}${order.deliveryMode === 'entrega' ? ` · Frete ${escapeHtml(M.formatBRL(order.deliveryFee))}` : ''}</span>
          <strong>Total ${escapeHtml(M.formatBRL(order.total))}${order.hasConsultItems ? ' (+ consulta)' : ''}</strong>
        </div>
        ${actions}
      </article>
    `;
  }

  /* Customer Order Edit Modal */
  function openEditOrderModal(orderId) {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return;
    state.editingOrder = {
      id: order.id,
      code: order.code,
      deliveryMode: order.deliveryMode,
      deliveryZoneId: order.deliveryZoneId || '',
      deliveryZone: order.deliveryZoneId
        ? {
            id: order.deliveryZoneId,
            name: order.deliveryZoneName || '',
            fee: Number(order.deliveryFee) || 0,
            extraMinutes: 0,
          }
        : null,
      cep: '',
      cepInfo: null,
      cepLoading: false,
      cepError: '',
      address: order.address || '',
      paymentMethod: order.paymentMethod || 'pix',
      changeFor: order.changeFor || '',
      items: (order.items || []).map((it) => ({
        id: it.id,
        name: it.name,
        qty: it.qty,
        extraIds: (it.extras || []).map((e) => e.id),
        removedIngredients: it.removedIngredients || [],
        notes: it.notes || '',
        image: it.image,
        unitPrice: it.unitPrice,
      })),
    };
    renderEditOrderModal();
    document.getElementById('editOrderModal').classList.remove('hidden');
  }

  function closeEditOrderModal() {
    document.getElementById('editOrderModal').classList.add('hidden');
    state.editingOrder = null;
  }

  function renderEditOrderModal() {
    const eo = state.editingOrder;
    if (!eo) return;
    document.getElementById('editOrderTitle').textContent = `Editar ${eo.code}`;

    document.getElementById('editOrderBody').innerHTML = `
      <form id="editOrderForm" style="display:flex;flex-direction:column;gap:14px">
        <div class="order-items">
          ${eo.items
            .map(
              (it, idx) => `
            <div class="order-item-row">
              ${renderThumb(it.image, it.name, 'thumb-xs')}
              <div class="order-item-info">
                <div class="order-item-title">${escapeHtml(it.name)}</div>
                ${it.removedIngredients?.length ? `<div class="order-item-sub">− Sem ${escapeHtml(it.removedIngredients.join(', '))}</div>` : ''}
                <div class="mini-stepper" style="margin-top:6px">
                  <button type="button" data-eo-dec="${idx}">−</button>
                  <span>${it.qty}</span>
                  <button type="button" data-eo-inc="${idx}">+</button>
                </div>
              </div>
              <button type="button" class="btn-danger-soft btn-sm" data-eo-rm="${idx}" ${eo.items.length <= 1 ? 'disabled' : ''}>Remover</button>
            </div>`
            )
            .join('')}
        </div>

        <div class="ios-segmented full" style="margin:0">
          <button type="button" class="ios-seg-btn ${eo.deliveryMode === 'entrega' ? 'active' : ''}" data-eo-mode="entrega">Entrega</button>
          <button type="button" class="ios-seg-btn ${eo.deliveryMode === 'retirada' ? 'active' : ''}" data-eo-mode="retirada">Retirada</button>
        </div>

        ${
          eo.deliveryMode === 'entrega'
            ? `
          <div class="cep-row compact">
            <div class="field">
              <label for="eoCep">CEP</label>
              <input type="text" id="eoCep" inputmode="numeric" maxlength="9" placeholder="00000-000" value="${escapeHtml(eo.cep || '')}">
            </div>
            <button type="button" class="btn-secondary btn-sm" id="eoCepSearchBtn" ${eo.cepLoading ? 'disabled' : ''}>${eo.cepLoading ? 'Buscando...' : 'Buscar'}</button>
          </div>
          ${renderCepResultCard(eo.cepInfo, eo.cepError, eo.cepLoading)}
          <div class="field">
            <label for="eoAddr">Endereço</label>
            <textarea id="eoAddr" required>${escapeHtml(eo.address)}</textarea>
          </div>`
            : ''
        }

        <div class="ios-segmented cols-3" style="margin:0">
          <button type="button" class="ios-seg-btn ${eo.paymentMethod === 'pix' ? 'active' : ''}" data-eo-pay="pix">Pix</button>
          <button type="button" class="ios-seg-btn ${eo.paymentMethod === 'cartao' ? 'active' : ''}" data-eo-pay="cartao">Cartão</button>
          <button type="button" class="ios-seg-btn ${eo.paymentMethod === 'dinheiro' ? 'active' : ''}" data-eo-pay="dinheiro">Dinheiro</button>
        </div>

        ${
          eo.paymentMethod === 'dinheiro'
            ? `<div class="field"><label for="eoChange">Troco para</label><input type="text" id="eoChange" value="${escapeHtml(eo.changeFor)}" placeholder="Ex.: R$ 100,00"></div>`
            : ''
        }

        <div class="totals-box" id="editOrderTotalsBox"></div>

        <button type="submit" class="btn-primary btn-block">Salvar alterações do pedido</button>
      </form>
    `;
    updateEditOrderTotalsInPlace();
  }

  /* Customer Views: Orders, Chat, Profile */
  function renderOrdersView() {
    const body = document.getElementById('ordersBody');
    const hdr = document.getElementById('ordersHeaderAction');
    if (hdr) {
      hdr.innerHTML = isManager()
        ? `<button type="button" class="btn-secondary btn-sm" data-nav="storePanel">Ir para Painel da Loja</button>`
        : '';
    }
    if (!state.user) {
      body.innerHTML = `
        <div class="empty-state">
          <h3>Entre com seu WhatsApp</h3>
          <p>Para acompanhar, editar pedidos pendentes ou conversar com a loja.</p>
          <button type="button" class="btn-primary btn-sm" data-nav="auth">Entrar</button>
        </div>
      `;
      return;
    }
    const myPhone = M.normalizeBrPhone(state.user.phone);
    const mine = isManager()
      ? state.orders
      : state.orders.filter((o) => M.normalizeBrPhone(o.customer?.phone) === myPhone);
    if (!mine.length) {
      body.innerHTML = `
        <div class="empty-state">
          <h3>Nenhum pedido ainda</h3>
          <p>Escolha seus lanches favoritos no cardápio e faça seu pedido.</p>
          <button type="button" class="btn-primary btn-sm" data-nav="menu">Ver cardápio</button>
        </div>
      `;
      return;
    }
    body.innerHTML = `<div class="orders-list">${mine.map((o) => renderOrderCard(o, false)).join('')}</div>`;
  }

  function renderChatView() {
    const body = document.getElementById('chatBody');
    if (!state.user) {
      body.innerHTML = `
        <div class="empty-state">
          <h3>Fale direto com ${escapeHtml(state.store.name)}</h3>
          <p>Entre com seu WhatsApp para enviar mensagens e receber respostas aqui no app.</p>
          <button type="button" class="btn-primary btn-sm" data-nav="auth">Entrar</button>
        </div>
      `;
      return;
    }
    if (isManager()) {
      body.innerHTML = `
        <div class="empty-state">
          <h3>Você está logado como responsável</h3>
          <p>Responda todos os clientes pela aba Mensagens do Painel da Loja.</p>
          <button type="button" class="btn-primary btn-sm" id="goStoreMessagesBtn">Abrir Mensagens da Loja</button>
        </div>
      `;
      return;
    }

    const msgsHtml = state.chatMessages.length
      ? state.chatMessages
          .map(
            (m) => `<div class="chat-bubble ${m.senderRole === 'customer' ? 'outgoing' : 'incoming'}">${escapeHtml(m.body)}<span class="chat-bubble-meta">${escapeHtml(m.senderRole === 'customer' ? 'Você' : state.store.name)} · ${escapeHtml(formatTimeOnly(m.createdAt))}</span></div>`
          )
          .join('')
      : `<div style="margin:auto;text-align:center;color:var(--muted);font-size:13.5px">Envie uma mensagem para tirar dúvidas ou pedir alguma alteração.</div>`;

    body.innerHTML = `
      <div class="chat-shell single">
        <div class="chat-window">
          <div class="chat-window-head">
            <strong>${escapeHtml(state.store.name)}</strong>
            <span class="status-badge tone-ok">Online</span>
          </div>
          <div class="chat-messages" id="customerChatScroll">${msgsHtml}</div>
          <form class="chat-compose" id="customerChatForm">
            <input type="text" id="customerChatInput" maxlength="600" placeholder="Escreva uma mensagem..." autocomplete="off">
            <button type="submit" class="btn-primary btn-sm">Enviar</button>
          </form>
        </div>
      </div>
    `;
    const sc = document.getElementById('customerChatScroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
  }

  function renderDemoProfileCard() {
    return '';
  }

  function renderProfileView() {
    const el = document.getElementById('profileBody');
    if (!state.user || state.user.role === 'customer') {
      el.innerHTML = `
        <div class="profile-card">
          <h2 style="margin:0;font-size:20px">Acesso restrito à Loja</h2>
          <p style="margin:0;color:var(--muted);font-size:13.5px">Clientes não precisam de cadastro: basta escolher os lanches no cardápio e informar o telefone na sacola.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button type="button" class="btn-primary" id="profileGoStaffAuth">Acesso da Loja</button>
          </div>
        </div>
      `;
      return;
    }

    const roleLabel =
      state.user.role === 'platform_admin'
        ? 'Gestão da Plataforma'
        : state.user.role === 'store_owner'
          ? 'Responsável da Loja'
          : 'Cliente';

    el.innerHTML = `
      <form class="profile-card" id="profileForm">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <span class="status-badge tone-brand">${escapeHtml(roleLabel)}</span>
          ${state.user.email ? `<span style="font-size:12.5px;color:var(--muted)">${escapeHtml(state.user.email)}</span>` : ''}
        </div>
        <div class="field">
          <label for="pfName">Nome</label>
          <input type="text" id="pfName" required value="${escapeHtml(state.user.name || '')}">
        </div>
        <div class="field">
          <label for="pfPhone">WhatsApp</label>
          <div class="phone-input-wrap">
            <span class="phone-prefix">+55</span>
            <input type="tel" id="pfPhone" value="${escapeHtml(M.formatBrPhone(state.user.phone || ''))}" placeholder="(12) 90000-0000">
          </div>
        </div>
        ${
          state.user.role === 'customer'
            ? `
          <div class="cep-row compact">
            <div class="field">
              <label for="pfCep">CEP</label>
              <input type="text" id="pfCep" inputmode="numeric" maxlength="9" placeholder="00000-000" value="${escapeHtml(state.profileCep || '')}">
            </div>
            <button type="button" class="btn-secondary btn-sm" id="pfCepSearchBtn" ${state.profileCepLoading ? 'disabled' : ''}>${state.profileCepLoading ? 'Buscando...' : 'Buscar'}</button>
          </div>
          ${renderCepResultCard(state.profileCepInfo, state.profileCepError, state.profileCepLoading)}
          <div class="field">
            <label for="pfAddress">Endereço padrão</label>
            <textarea id="pfAddress" placeholder="Rua, número, bairro e complemento">${escapeHtml(state.user.defaultAddress || '')}</textarea>
          </div>`
            : ''
        }
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button type="submit" class="btn-primary">Salvar dados</button>
          ${isManager() ? `<button type="button" class="btn-secondary" data-nav="storePanel">Painel da Loja</button>` : ''}
          ${isAdmin() ? `<button type="button" class="btn-secondary" data-nav="platformPanel">Plataforma</button>` : ''}
          <button type="button" class="btn-danger-soft" id="logoutBtn">Sair</button>
        </div>
      </form>
      ${renderDemoProfileCard()}
    `;
  }

  /* Store Panel (store_owner / platform_admin) */
  function renderStorePanel() {
    document.getElementById('storePanelTitle').textContent = state.store.name;
    const badge = document.getElementById('storePanelContextBadge');
    if (badge) {
      badge.innerHTML = '';
    }
    document.querySelectorAll('[data-store-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.storeTab === state.storeTab);
    });
    renderStorePanelBody();
  }

  function renderStorePanelBody() {
    const body = document.getElementById('storePanelBody');
    if (!body) return;

    if (state.storeTab === 'orders') {
      const novo = state.orders.filter((o) => o.status === 'novo').length;
      const prep = state.orders.filter((o) => ['confirmado', 'preparando', 'saiu'].includes(o.status)).length;
      const done = state.orders.filter((o) => o.status === 'concluido').length;
      const rev = state.orders.filter((o) => o.status !== 'cancelado').reduce((s, o) => s + (Number(o.total) || 0), 0);
      const qTerm = state.storeOrderSearch.trim().toLowerCase();
      const qDigits = M.normalizeBrPhone(qTerm);
      const phoneFilter = M.normalizeBrPhone(state.storeOrderPhoneFilter);
      const filtered = state.orders.filter((o) => {
        if (state.storeOrderFilter !== 'all' && o.status !== state.storeOrderFilter) return false;
        if (phoneFilter && M.normalizeBrPhone(o.customer?.phone) !== phoneFilter) return false;
        if (qTerm) {
          const nameOk = (o.customer?.name || '').toLowerCase().includes(qTerm);
          const codeOk = (o.code || '').toLowerCase().includes(qTerm);
          const addrOk = (o.address || '').toLowerCase().includes(qTerm);
          const phoneOk = qDigits
            ? M.normalizeBrPhone(o.customer?.phone || '').includes(qDigits)
            : (o.customer?.phone || '').includes(qTerm);
          if (!nameOk && !codeOk && !addrOk && !phoneOk) return false;
        }
        return true;
      });

      body.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Novos</div><div class="kpi-value accent">${novo}</div></div>
          <div class="kpi-card"><div class="kpi-label">Em andamento</div><div class="kpi-value">${prep}</div></div>
          <div class="kpi-card"><div class="kpi-label">Concluídos</div><div class="kpi-value">${done}</div></div>
          <div class="kpi-card"><div class="kpi-label">Faturamento</div><div class="kpi-value accent">${escapeHtml(M.formatBRL(rev))}</div></div>
        </div>
        <div class="catalog-toolbar" style="margin-bottom:10px">
          <div class="search-box" style="flex:1;width:auto">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
            <input type="search" id="storeOrderSearchInput" placeholder="Buscar por telefone, nome, código ou endereço..." value="${escapeHtml(state.storeOrderSearch)}">
          </div>
          ${phoneFilter ? `<button type="button" class="btn-secondary btn-sm" id="clearStorePhoneFilterBtn">Telefone: +55 ${escapeHtml(M.formatBrPhone(phoneFilter))} ✕</button>` : ''}
        </div>
        <div class="filter-row">
          ${[
            ['all', 'Todos'],
            ['novo', 'Novos'],
            ['confirmado', 'Confirmados'],
            ['preparando', 'Preparo'],
            ['saiu', 'Saiu / Pronto'],
            ['concluido', 'Concluídos'],
            ['cancelado', 'Cancelados'],
          ]
            .map(([k, l]) => `<button type="button" class="cat-pill ${state.storeOrderFilter === k ? 'active' : ''}" data-store-order-filter="${k}">${l}</button>`)
            .join('')}
        </div>
        ${
          filtered.length
            ? `<div class="orders-list">${filtered.map((o) => renderOrderCard(o, true)).join('')}</div>`
            : `<div class="empty-state"><h3>Nenhum pedido encontrado</h3><p>Novos pedidos ou resultados da busca aparecerão aqui.</p></div>`
        }
      `;
      return;
    }

    if (state.storeTab === 'customers') {
      const q = state.storeCustomerSearch.trim().toLowerCase();
      const qDigits = M.normalizeBrPhone(q);
      const list = (state.storeCustomers || []).filter((c) => {
        if (!q) return true;
        return (
          (c.name || '').toLowerCase().includes(q) ||
          (c.lastAddress || '').toLowerCase().includes(q) ||
          (qDigits && M.normalizeBrPhone(c.phone || '').includes(qDigits))
        );
      });
      body.innerHTML = `
        <div class="panel-card">
          <div class="panel-card-head">
            <div>
              <h2>Clientes &amp; Histórico (${list.length})</h2>
              <p class="auth-sub" style="margin:2px 0 0">Telefones e endereços salvos automaticamente a cada pedido.</p>
            </div>
            <button type="button" class="btn-secondary btn-sm" id="refreshCustomersBtn">Atualizar</button>
          </div>
          <div class="search-box" style="width:100%;margin-bottom:14px">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
            <input type="search" id="storeCustomerSearchInput" placeholder="Consulta rápida por telefone, nome ou endereço..." value="${escapeHtml(state.storeCustomerSearch)}">
          </div>
          ${
            list.length
              ? `<div class="manage-list">${list
                  .map(
                    (c) => `
                  <div class="manage-row" style="flex-wrap:wrap;gap:10px">
                    <div style="flex:1;min-width:220px">
                      <strong style="font-size:14.5px">${escapeHtml(c.name || 'Cliente')}</strong>
                      <div style="font-size:13px;color:var(--brand-text);font-weight:700;margin-top:2px">+55 ${escapeHtml(M.formatBrPhone(c.phone))}</div>
                      ${c.lastAddress ? `<div style="font-size:12.5px;color:var(--muted);margin-top:2px">📍 ${escapeHtml(c.lastAddress)}${c.lastZone ? ` (${escapeHtml(c.lastZone)})` : ''}</div>` : ''}
                    </div>
                    <div style="text-align:right;min-width:130px">
                      <div style="font-size:13.5px;font-weight:700">${c.orderCount} pedido${c.orderCount === 1 ? '' : 's'} · ${escapeHtml(M.formatBRL(c.totalSpent))}</div>
                      <div style="font-size:11.5px;color:var(--muted)">Último: ${escapeHtml(c.lastOrderCode || '')} · ${escapeHtml(formatDateTime(c.lastOrderAt))}</div>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap">
                      <button type="button" class="btn-primary btn-sm" data-view-customer-orders="${escapeHtml(c.phone)}">Ver histórico</button>
                      <a class="btn-wa btn-sm" href="https://wa.me/55${escapeHtml(M.normalizeBrPhone(c.phone))}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
                    </div>
                  </div>`
                  )
                  .join('')}</div>`
              : `<div class="empty-state"><h3>Nenhum cliente encontrado</h3><p>Os clientes aparecem aqui automaticamente assim que fazem um pedido com telefone.</p></div>`
          }
        </div>
      `;
      return;
    }

    if (state.storeTab === 'analytics') {
      const a = state.storeAnalytics || {
        totalOrders: 0,
        completedOrders: 0,
        activeOrders: 0,
        cancelledOrders: 0,
        revenue: 0,
        deliveryFees: 0,
        averageTicket: 0,
        byPayment: [],
        byDeliveryMode: [],
        topItems: [],
        daily: [],
      };
      const payHtml = (a.byPayment || []).length
        ? a.byPayment
            .map(
              (p) => `
            <div class="manage-row">
              <strong>${escapeHtml(M.PAYMENT_LABELS[p.method] || p.method)}</strong>
              <span>${p.count} pedido${p.count === 1 ? '' : 's'} · <strong style="color:var(--brand-text)">${escapeHtml(M.formatBRL(p.total))}</strong></span>
            </div>`
            )
            .join('')
        : '<p style="color:var(--muted);font-size:13px">Sem dados no período.</p>';
      const modeHtml = (a.byDeliveryMode || []).length
        ? a.byDeliveryMode
            .map(
              (m) => `
            <div class="manage-row">
              <strong>${m.mode === 'retirada' ? 'Retirada na loja' : 'Entrega'}</strong>
              <span>${m.count} pedido${m.count === 1 ? '' : 's'} · <strong style="color:var(--brand-text)">${escapeHtml(M.formatBRL(m.total))}</strong></span>
            </div>`
            )
            .join('')
        : '<p style="color:var(--muted);font-size:13px">Sem dados no período.</p>';
      const topHtml = (a.topItems || []).length
        ? a.topItems
            .map(
              (it, idx) => `
            <div class="manage-row">
              <span><strong>#${idx + 1}</strong> ${escapeHtml(it.name)}</span>
              <span>${it.qty}x · <strong style="color:var(--brand-text)">${escapeHtml(M.formatBRL(it.total))}</strong></span>
            </div>`
            )
            .join('')
        : '<p style="color:var(--muted);font-size:13px">Sem itens vendidos no período.</p>';
      const dailyHtml = (a.daily || []).length
        ? a.daily
            .map(
              (d) => `
            <div class="manage-row">
              <strong>${escapeHtml(d.day.split('-').reverse().join('/'))}</strong>
              <span>${d.orders} pedido${d.orders === 1 ? '' : 's'} · <strong style="color:var(--brand-text)">${escapeHtml(M.formatBRL(d.revenue))}</strong></span>
            </div>`
            )
            .join('')
        : '<p style="color:var(--muted);font-size:13px">Sem movimentação no período.</p>';

      body.innerHTML = `
        <div class="panel-card" style="margin-bottom:14px">
          <div class="panel-card-head">
            <div>
              <h2>Análise de Dados &amp; Ganhos</h2>
              <p class="auth-sub" style="margin:2px 0 0">Consulte faturamento, ticket médio, formas de pagamento e exporte o histórico.</p>
            </div>
            <button type="button" class="btn-primary btn-sm" id="exportOrdersCsvBtn">📥 Exportar CSV</button>
          </div>
          <div class="filter-row" style="margin-bottom:12px">
            ${[
              ['all', 'Todo o período'],
              ['today', 'Hoje'],
              ['7d', 'Últimos 7 dias'],
              ['30d', 'Últimos 30 dias'],
              ['custom', 'Personalizado'],
            ]
              .map(([k, l]) => `<button type="button" class="cat-pill ${state.storeAnalyticsRange === k ? 'active' : ''}" data-analytics-range="${k}">${l}</button>`)
              .join('')}
          </div>
          ${
            state.storeAnalyticsRange === 'custom'
              ? `<div class="form-grid" style="margin-bottom:12px">
                  <div class="field"><label for="analyticsFrom">De</label><input type="date" id="analyticsFrom" value="${escapeHtml(state.storeAnalyticsFrom)}"></div>
                  <div class="field"><label for="analyticsTo">Até</label><input type="date" id="analyticsTo" value="${escapeHtml(state.storeAnalyticsTo)}"></div>
                </div>`
              : ''
          }
          <div class="kpi-grid">
            <div class="kpi-card"><div class="kpi-label">Faturamento</div><div class="kpi-value accent">${escapeHtml(M.formatBRL(a.revenue))}</div></div>
            <div class="kpi-card"><div class="kpi-label">Ticket Médio</div><div class="kpi-value">${escapeHtml(M.formatBRL(a.averageTicket))}</div></div>
            <div class="kpi-card"><div class="kpi-label">Pedidos Concluídos</div><div class="kpi-value">${a.completedOrders} / ${a.totalOrders}</div></div>
            <div class="kpi-card"><div class="kpi-label">Fretes / Cancelados</div><div class="kpi-value">${escapeHtml(M.formatBRL(a.deliveryFees))} · ${a.cancelledOrders}</div></div>
          </div>
        </div>
        <div class="form-grid">
          <div class="panel-card"><h3>Por Forma de Pagamento</h3><div class="manage-list">${payHtml}</div></div>
          <div class="panel-card"><h3>Entrega vs Retirada</h3><div class="manage-list">${modeHtml}</div></div>
          <div class="panel-card"><h3>Mais Vendidos</h3><div class="manage-list">${topHtml}</div></div>
          <div class="panel-card"><h3>Resumo Diário</h3><div class="manage-list">${dailyHtml}</div></div>
        </div>
      `;
      return;
    }

    if (state.storeTab === 'catalog') {
      const q = state.catalogSearch.trim().toLowerCase();
      const filtered = state.products.filter((p) => {
        if (state.catalogCategory !== 'all' && p.category !== state.catalogCategory) return false;
        if (q && !p.name.toLowerCase().includes(q)) return false;
        return true;
      });
      const avgPrep = state.store.avgPrepMinutes || 20;

      body.innerHTML = `
        <div class="panel-card">
          <div class="panel-card-head">
            <div>
              <h2>Produtos (${state.products.length})</h2>
              <div style="font-size:12.5px;color:var(--muted)">Tempo médio calculado automaticamente: <strong>${avgPrep} min</strong></div>
            </div>
            <button type="button" class="btn-primary btn-sm" id="btnNewProduct">+ Novo item</button>
          </div>
          <div class="form-grid">
            <div class="field"><input type="search" id="catalogSearchInput" placeholder="Buscar produto..." value="${escapeHtml(state.catalogSearch)}"></div>
            <div class="field">
              <select id="catalogCategoryFilter">
                <option value="all">Todas as categorias</option>
                ${state.categories.filter((c) => c.id !== 'destaques').map((c) => `<option value="${escapeHtml(c.id)}" ${state.catalogCategory === c.id ? 'selected' : ''}>${escapeHtml(c.label)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="list-stack">
            ${filtered
              .map(
                (p) => `
              <div class="manage-row">
                ${renderThumb(p.image, p.name, 'thumb-sm')}
                <div class="manage-row-info">
                  <div class="manage-row-title">${escapeHtml(p.name)}</div>
                  <div class="manage-row-sub">${escapeHtml(p.price !== null ? M.formatBRL(p.price) : 'Sob consulta')} · ~${escapeHtml(p.prepTimeMinutes || 15)} min · ${escapeHtml((p.ingredients || []).length)} ingredientes</div>
                </div>
                <div class="manage-row-actions">
                  <label class="ios-switch" title="${p.available !== false ? 'Disponível' : 'Esgotado'}">
                    <input type="checkbox" data-toggle-product="${escapeHtml(p.id)}" ${p.available !== false ? 'checked' : ''}>
                    <span class="ios-switch-track"></span>
                  </label>
                  <button type="button" class="btn-secondary btn-sm" data-edit-product="${escapeHtml(p.id)}">Editar</button>
                  <button type="button" class="btn-danger-soft btn-sm" data-delete-product="${escapeHtml(p.id)}">${state.pendingDeleteProdId === p.id ? 'Confirmar?' : 'Excluir'}</button>
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>

        <div class="panel-card">
          <button type="button" class="ios-row ios-row-btn" id="toggleCatsManage" style="padding:0">
            <span class="ios-row-text"><strong>Categorias</strong> (${state.categories.length})</span>
            <span class="ios-row-trailing">${state.catsManageOpen ? 'Ocultar' : 'Gerenciar'}</span>
          </button>
          ${
            state.catsManageOpen
              ? `
            <div class="chip-list">
              ${state.categories
                .map(
                  (c) => `<span class="ing-chip-remove">${escapeHtml(c.label)}${c.id !== 'destaques' ? ` <button type="button" data-delete-cat="${escapeHtml(c.id)}" aria-label="Excluir categoria">×</button>` : ''}</span>`
                )
                .join('')}
            </div>
            <form id="newCategoryForm" style="display:flex;gap:8px">
              <input type="text" id="newCatInput" placeholder="Nova categoria (ex.: Bebidas Artesanais)" required style="flex:1;padding:9px 12px;border:1px solid var(--border-strong);border-radius:10px">
              <button type="submit" class="btn-primary btn-sm">Adicionar</button>
            </form>`
              : ''
          }
        </div>

        <div class="panel-card">
          <button type="button" class="ios-row ios-row-btn" id="toggleAddonsManage" style="padding:0">
            <span class="ios-row-text"><strong>Adicionais</strong> (${state.addons.length})</span>
            <span class="ios-row-trailing">${state.addonsManageOpen ? 'Ocultar' : 'Gerenciar'}</span>
          </button>
          ${
            state.addonsManageOpen
              ? `
            <div class="list-stack">
              ${state.addons
                .map(
                  (a) => `<div class="manage-row"><div class="manage-row-info"><div class="manage-row-title">${escapeHtml(a.name)}</div><div class="manage-row-sub">${escapeHtml(Number(a.price) > 0 ? M.formatBRL(a.price) : 'Grátis')}</div></div><button type="button" class="btn-danger-soft btn-sm" data-delete-addon="${escapeHtml(a.id)}">Excluir</button></div>`
                )
                .join('')}
            </div>
            <form id="newAddonForm" style="display:flex;gap:8px;flex-wrap:wrap">
              <input type="text" id="newAddonName" placeholder="Nome (ex.: Cheddar)" required style="flex:2;min-width:160px;padding:9px 12px;border:1px solid var(--border-strong);border-radius:10px">
              <input type="number" id="newAddonPrice" step="0.50" min="0" placeholder="R$" style="flex:1;min-width:90px;padding:9px 12px;border:1px solid var(--border-strong);border-radius:10px">
              <button type="submit" class="btn-primary btn-sm">Adicionar</button>
            </form>`
              : ''
          }
        </div>
      `;
      return;
    }

    if (state.storeTab === 'zones') {
      body.innerHTML = `
        <div class="panel-card">
          <div class="panel-card-head">
            <div>
              <h2>Frete por Região</h2>
              <div style="font-size:12.5px;color:var(--muted)">Apenas a loja vê e define os valores de entrega por bairro. Para o cliente, o frete é calculado automaticamente pelo CEP/endereço.</div>
            </div>
            <button type="button" class="btn-primary btn-sm" id="btnNewZone">+ Nova região</button>
          </div>
          <div class="list-stack">
            ${
              state.zones.length
                ? state.zones
                    .map(
                      (z) => `
                  <div class="manage-row">
                    <div class="manage-row-info">
                      <div class="manage-row-title">${escapeHtml(z.name)} · <span class="product-price">${escapeHtml(M.formatBRL(z.fee))}</span></div>
                      <div class="manage-row-sub">${escapeHtml(z.neighborhoods || 'Sem bairros descritos')} · +${escapeHtml(z.extraMinutes || 0)} min entrega</div>
                    </div>
                    <div class="manage-row-actions">
                      <label class="ios-switch" title="${z.active !== false ? 'Ativa' : 'Pausada'}">
                        <input type="checkbox" data-toggle-zone="${escapeHtml(z.id)}" ${z.active !== false ? 'checked' : ''}>
                        <span class="ios-switch-track"></span>
                      </label>
                      <button type="button" class="btn-secondary btn-sm" data-edit-zone="${escapeHtml(z.id)}">Editar</button>
                      <button type="button" class="btn-danger-soft btn-sm" data-delete-zone="${escapeHtml(z.id)}">${state.pendingDeleteZoneId === z.id ? 'Confirmar?' : 'Excluir'}</button>
                    </div>
                  </div>`
                    )
                    .join('')
                : '<div class="empty-state"><h3>Nenhuma região cadastrada</h3><p>Adicione sua primeira região para cobrar frete personalizado.</p></div>'
            }
          </div>
        </div>
      `;
      return;
    }

    if (state.storeTab === 'messages') {
      const threadsHtml = state.chatThreads.length
        ? state.chatThreads
            .map(
              (t) => `
            <button type="button" class="chat-thread-btn ${state.activeChatPhone === t.customerPhone ? 'active' : ''}" data-select-thread="${escapeHtml(t.customerPhone)}|${escapeHtml(t.customerName)}">
              <div class="account-avatar">${escapeHtml((t.customerName || 'C').charAt(0).toUpperCase())}</div>
              <div class="chat-thread-meta">
                <div class="chat-thread-name">
                  <span>${escapeHtml(t.customerName)}</span>
                  ${t.unreadCount > 0 ? `<span class="seg-dot">${t.unreadCount}</span>` : ''}
                </div>
                <div class="chat-thread-last">${escapeHtml(t.lastBody)}</div>
              </div>
            </button>`
            )
            .join('')
        : '<div style="padding:20px;text-align:center;color:var(--muted);font-size:13px">Nenhuma conversa ainda.</div>';

      const msgsHtml = state.activeChatPhone
        ? state.chatMessages.length
          ? state.chatMessages
              .map(
                (m) => `<div class="chat-bubble ${m.senderRole === 'customer' ? 'incoming' : 'outgoing'}">${escapeHtml(m.body)}<span class="chat-bubble-meta">${escapeHtml(m.senderName)} · ${escapeHtml(formatTimeOnly(m.createdAt))}</span></div>`
              )
              .join('')
          : '<div style="margin:auto;color:var(--muted);font-size:13px">Sem mensagens nesta conversa.</div>'
        : '<div style="margin:auto;color:var(--muted);font-size:13.5px">Selecione um cliente ao lado para responder.</div>';

      body.innerHTML = `
        <div class="chat-shell">
          <div class="chat-threads">${threadsHtml}</div>
          <div class="chat-window">
            <div class="chat-window-head">
              <strong>${state.activeChatPhone ? escapeHtml(state.activeChatName || 'Cliente') : 'Mensagens'}</strong>
              ${state.activeChatPhone ? `<span style="font-size:12px;color:var(--muted)">+55 ${escapeHtml(M.formatBrPhone(state.activeChatPhone))}</span>` : ''}
            </div>
            <div class="chat-messages" id="storeChatScroll">${msgsHtml}</div>
            ${
              state.activeChatPhone
                ? `
              <form class="chat-compose" id="storeChatForm">
                <input type="text" id="storeChatInput" maxlength="600" placeholder="Responder ao cliente..." autocomplete="off">
                <button type="submit" class="btn-primary btn-sm">Enviar</button>
              </form>`
                : ''
            }
          </div>
        </div>
      `;
      const sc = document.getElementById('storeChatScroll');
      if (sc) sc.scrollTop = sc.scrollHeight;
      return;
    }

    if (state.storeTab === 'settings') {
      const s = state.store;
      const hoursHtml = (s.hours || [])
        .map(
          (h, idx) => `
        <div class="manage-row" style="padding:9px 12px">
          <strong style="min-width:78px;font-size:13px">${escapeHtml(h.day)}</strong>
          <label class="ios-switch"><input type="checkbox" data-hour-open="${idx}" ${!h.closed ? 'checked' : ''}><span class="ios-switch-track"></span></label>
          <input type="time" data-hour-start="${idx}" value="${escapeHtml(h.open || '18:00')}" style="padding:5px 8px;border:1px solid var(--border-strong);border-radius:8px" ${h.closed ? 'disabled' : ''}>
          <span style="color:var(--muted)">às</span>
          <input type="time" data-hour-end="${idx}" value="${escapeHtml(h.close || '23:30')}" style="padding:5px 8px;border:1px solid var(--border-strong);border-radius:8px" ${h.closed ? 'disabled' : ''}>
        </div>`
        )
        .join('');

      body.innerHTML = `
        <form class="panel-card" id="storeSettingsForm">
          <div class="panel-card-head">
            <h2>Informações e Tempo de Preparo</h2>
            <button type="submit" class="btn-primary btn-sm">Salvar loja</button>
          </div>
          <div class="form-grid">
            <div class="field"><label for="stName">Nome da loja</label><input type="text" id="stName" value="${escapeHtml(s.name)}" required></div>
            <div class="field"><label for="stSince">Selo / Desde</label><input type="text" id="stSince" value="${escapeHtml(s.since || '')}"></div>
            <div class="field full"><label for="stSubtitle">Subtítulo</label><input type="text" id="stSubtitle" value="${escapeHtml(s.subtitle || '')}"></div>
            <div class="field"><label for="stWhatsapp">WhatsApp</label><input type="tel" id="stWhatsapp" value="${escapeHtml(M.formatBrPhone(s.whatsapp || ''))}"></div>
            <div class="field"><label for="stLandline">Telefone fixo</label><input type="text" id="stLandline" value="${escapeHtml(s.phoneLandline || '')}"></div>
            <div class="field"><label for="stInstagram">Instagram</label><input type="text" id="stInstagram" value="${escapeHtml(s.instagram || '')}"></div>
            <div class="field"><label for="stCity">Cidade</label><input type="text" id="stCity" value="${escapeHtml(s.city || '')}"></div>
            <div class="field full"><label for="stAddress">Endereço exibido</label><input type="text" id="stAddress" value="${escapeHtml(s.address || '')}"></div>
            <div class="field">
              <label for="stStatus">Status da loja</label>
              <select id="stStatus">
                <option value="open" ${s.statusMode === 'open' ? 'selected' : ''}>Aberto agora</option>
                <option value="closed" ${s.statusMode === 'closed' ? 'selected' : ''}>Fechado agora</option>
                <option value="auto" ${s.statusMode === 'auto' ? 'selected' : ''}>Automático por horário</option>
              </select>
            </div>
            <div class="field">
              <label for="stPrepMode">Cálculo de preparo</label>
              <select id="stPrepMode">
                <option value="auto" ${s.prepTimeMode !== 'manual' ? 'selected' : ''}>Média dos itens (~${escapeHtml(s.avgPrepMinutes || 20)} min)</option>
                <option value="manual" ${s.prepTimeMode === 'manual' ? 'selected' : ''}>Definir manualmente</option>
              </select>
            </div>
            <div class="field"><label for="stManualPrep">Média manual (min)</label><input type="number" id="stManualPrep" min="1" max="180" value="${escapeHtml(s.manualPrepMinutes || 20)}"></div>
            <div class="field"><label for="stPromo">Faixa de destaque (opcional)</label><input type="text" id="stPromo" placeholder="Deixe vazio para ocultar" value="${escapeHtml(s.promoText || '')}"></div>
            <div class="field full">
              <label>Logo e Banner</label>
              <div class="form-grid">
                <div class="photo-preview-box">
                  <img class="logo-preview-dark" src="${escapeHtml(safeSrc(s.logoUrl, 'img/logo_hd.png'))}" alt="Logo atual">
                  <label class="upload-label">Trocar logo<input type="file" accept="image/png,image/jpeg,image/webp" id="uploadLogoInput"></label>
                </div>
                <div class="photo-preview-box">
                  <img src="${escapeHtml(safeSrc(s.bannerUrl, 'img/salao.jpg'))}" alt="Banner atual">
                  <label class="upload-label">Trocar banner<input type="file" accept="image/png,image/jpeg,image/webp" id="uploadBannerInput"></label>
                </div>
              </div>
            </div>
          </div>
          <div style="margin-top:6px">
            <p class="section-caption">Horários de funcionamento</p>
            <div class="list-stack">${hoursHtml}</div>
          </div>
        </form>

        <div class="panel-card">
          <div class="panel-card-head">
            <h3>Galeria do Espaço (${state.photos.length})</h3>
            <label class="upload-label">+ Adicionar foto<input type="file" accept="image/png,image/jpeg,image/webp" id="uploadGalleryInput"></label>
          </div>
          <div class="photo-admin-grid">
            ${state.photos
              .map(
                (ph) => `
              <div class="photo-admin-card">
                <img loading="lazy" decoding="async" src="${escapeHtml(safeSrc(ph.url))}" alt="${escapeHtml(ph.caption)}">
                <div class="photo-admin-foot">
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(ph.caption)}</span>
                  <button type="button" class="btn-danger-soft btn-sm" style="min-height:26px;padding:0 8px" data-delete-photo="${escapeHtml(ph.id)}">×</button>
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>
      `;
    }
  }

  /* Platform Admin Panel */
  function renderPlatformPanel() {
    document.querySelectorAll('[data-platform-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.platformTab === state.platformTab);
    });
    renderPlatformPanelBody();
  }

  function renderPlatformPanelBody() {
    const body = document.getElementById('platformPanelBody');
    const ov = state.platformOverview;
    if (!body) return;
    if (!ov) {
      body.innerHTML = '<div class="empty-state"><h3>Carregando dados globais...</h3></div>';
      return;
    }

    if (state.platformTab === 'overview') {
      body.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Lojas ativas</div><div class="kpi-value accent">${ov.activeStores}/${ov.totalStores}</div></div>
          <div class="kpi-card"><div class="kpi-label">Pedidos globais</div><div class="kpi-value">${ov.totalOrders}</div></div>
          <div class="kpi-card"><div class="kpi-label">Faturamento</div><div class="kpi-value accent">${escapeHtml(M.formatBRL(ov.totalRevenue))}</div></div>
          <div class="kpi-card"><div class="kpi-label">Usuários</div><div class="kpi-value">${ov.users.admins + ov.users.storeOwners + ov.users.customers}</div></div>
        </div>
        <div class="panel-card">
          <div class="panel-card-head">
            <h3>Resumo por estabelecimento</h3>
            <button type="button" class="btn-primary btn-sm" id="btnNewStoreQuick">+ Novo estabelecimento</button>
          </div>
          <div class="list-stack">
            ${ov.stores
              .map(
                (st) => `
              <div class="manage-row">
                <span class="brand-mark"><img src="${escapeHtml(safeSrc(st.logoUrl, 'img/logo_hd.png'))}" alt="${escapeHtml(st.name)}"></span>
                <div class="manage-row-info">
                  <div class="manage-row-title">${escapeHtml(st.name)} <span class="status-badge tone-brand" style="margin-left:6px">${escapeHtml(st.plan)}</span></div>
                  <div class="manage-row-sub">${st.stats.totalOrders} pedidos · ${escapeHtml(M.formatBRL(st.stats.revenue))} · ${st.stats.activeProducts} itens ativos</div>
                </div>
                <div class="manage-row-actions">
                  <button type="button" class="btn-secondary btn-sm" data-switch-manage="${escapeHtml(st.slug)}">Gerenciar</button>
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>
      `;
      return;
    }

    if (state.platformTab === 'stores') {
      body.innerHTML = `
        <div class="panel-card">
          <div class="panel-card-head">
            <h2>Estabelecimentos (${ov.stores.length})</h2>
            <button type="button" class="btn-primary btn-sm" id="btnNewStore">+ Novo estabelecimento</button>
          </div>
          <div class="list-stack">
            ${ov.stores
              .map(
                (st) => `
              <div class="manage-row">
                <span class="brand-mark" style="border-color:${escapeHtml(st.primaryColor || '#e86614')}"><img src="${escapeHtml(safeSrc(st.logoUrl, 'img/logo_hd.png'))}" alt="${escapeHtml(st.name)}"></span>
                <div class="manage-row-info">
                  <div class="manage-row-title">${escapeHtml(st.name)}</div>
                  <div class="manage-row-sub">slug: <code>${escapeHtml(st.slug)}</code> · plano: ${escapeHtml(st.plan)} · ${escapeHtml(st.city || '')}</div>
                </div>
                <div class="manage-row-actions">
                  <label class="ios-switch" title="${st.active ? 'Ativa' : 'Pausada'}">
                    <input type="checkbox" data-toggle-store-active="${escapeHtml(st.id)}" ${st.active ? 'checked' : ''}>
                    <span class="ios-switch-track"></span>
                  </label>
                  <button type="button" class="btn-secondary btn-sm" data-switch-menu="${escapeHtml(st.slug)}">Ver cardápio</button>
                  <button type="button" class="btn-primary btn-sm" data-switch-manage="${escapeHtml(st.slug)}">Gerenciar</button>
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>
      `;
      return;
    }

    if (state.platformTab === 'users') {
      body.innerHTML = `
        <div class="panel-card">
          <div class="panel-card-head">
            <h2>Usuários da Plataforma</h2>
            <button type="button" class="btn-primary btn-sm" id="btnNewStaff">+ Novo acesso</button>
          </div>
          <div class="filter-row">
            ${[
              ['all', 'Todos'],
              ['platform_admin', 'Gestão'],
              ['store_owner', 'Lojas'],
              ['customer', 'Clientes'],
            ]
              .map(([k, l]) => `<button type="button" class="cat-pill ${state.platformUserFilter === k ? 'active' : ''}" data-user-filter="${k}">${l}</button>`)
              .join('')}
          </div>
          <div class="list-stack">
            ${state.platformUsers
              .map(
                (u) => `
              <div class="manage-row">
                <div class="account-avatar">${escapeHtml((u.name || 'U').charAt(0).toUpperCase())}</div>
                <div class="manage-row-info">
                  <div class="manage-row-title">${escapeHtml(u.name)}</div>
                  <div class="manage-row-sub">${escapeHtml(u.email || ('+55 ' + M.formatBrPhone(u.phone)))}</div>
                </div>
                <span class="status-badge tone-${u.role === 'platform_admin' ? 'brand' : u.role === 'store_owner' ? 'info' : 'ok'}">${u.role === 'platform_admin' ? 'Gestão' : u.role === 'store_owner' ? 'Loja' : 'Cliente'}</span>
              </div>`
              )
              .join('')}
          </div>
        </div>
      `;
      return;
    }

    body.innerHTML = `
      <div class="panel-card">
        <h3>Auditoria Recente</h3>
        <div class="list-stack">
          ${state.platformAudit
            .map(
              (a) => `
            <div class="manage-row" style="padding:10px 12px">
              <div class="manage-row-info">
                <div class="manage-row-title">${escapeHtml(a.action)}</div>
                <div class="manage-row-sub">${escapeHtml(a.actorRole)} · ${escapeHtml(formatDateTime(a.createdAt))} · ${escapeHtml(JSON.stringify(a.details || {}))}</div>
              </div>
            </div>`
            )
            .join('')}
        </div>
      </div>
    `;
  }

  /* Reusable CRUD Editor Modal */
  function openEditor(title, html, editorState) {
    state.editorState = editorState || {};
    document.getElementById('editorModalTitle').textContent = title;
    document.getElementById('editorModalBody').innerHTML = html;
    document.getElementById('editorModal').classList.remove('hidden');
  }

  function closeEditor() {
    document.getElementById('editorModal').classList.add('hidden');
    state.editorState = null;
  }

  function openProductEditor(prodId) {
    const existing = prodId ? productMap().get(prodId) : null;
    const ingList = existing ? [...(existing.ingredients || [])] : ['Pão', 'Hambúrguer'];
    const imgObj = existing?.image || { type: 'img', src: 'img/hero.jpg' };

    const cats = state.categories.filter((c) => c.id !== 'destaques');
    const es = { type: 'product', id: existing?.id || null, ingredients: ingList, image: { ...imgObj } };

    openEditor(
      existing ? `Editar ${existing.name}` : 'Novo item do cardápio',
      `
      <form id="productEditorForm" style="display:flex;flex-direction:column;gap:12px">
        <div class="form-grid">
          <div class="field full"><label for="peName">Nome do item</label><input type="text" id="peName" required value="${escapeHtml(existing?.name || '')}"></div>
          <div class="field">
            <label for="peCat">Categoria</label>
            <select id="peCat">${cats.map((c) => `<option value="${escapeHtml(c.id)}" ${existing?.category === c.id ? 'selected' : ''}>${escapeHtml(c.label)}</option>`).join('')}</select>
          </div>
          <div class="field"><label for="pePrice">Preço R$ (vazio = consulta)</label><input type="number" step="0.50" min="0" id="pePrice" value="${existing && existing.price !== null ? escapeHtml(existing.price) : ''}"></div>
          <div class="field"><label for="pePrep">Tempo de preparo (min)</label><input type="number" min="1" max="180" id="pePrep" value="${escapeHtml(existing?.prepTimeMinutes || 15)}"></div>
          <div class="field" style="flex-direction:row;align-items:center;gap:14px;padding-top:18px">
            <label style="display:flex;align-items:center;gap:6px;font-size:13px;color:var(--ink)"><input type="checkbox" id="peFeatured" ${existing?.featured ? 'checked' : ''}> Destaque</label>
            <label style="display:flex;align-items:center;gap:6px;font-size:13px;color:var(--ink)"><input type="checkbox" id="peExtras" ${existing?.allowExtras !== false ? 'checked' : ''}> Adicionais</label>
          </div>
          <div class="field full"><label for="peDesc">Descrição</label><textarea id="peDesc">${escapeHtml(existing?.description || '')}</textarea></div>
        </div>

        <div>
          <p class="section-caption">Ingredientes do lanche</p>
          <div class="chip-list" id="peIngList" style="margin-bottom:8px"></div>
          <div style="display:flex;gap:8px">
            <input type="text" id="peIngInput" placeholder="Adicionar ingrediente (ex.: Cebola caramelizada)" style="flex:1;padding:9px 12px;border:1px solid var(--border-strong);border-radius:10px">
            <button type="button" class="btn-secondary btn-sm" id="peIngAddBtn">+ Incluir</button>
          </div>
        </div>

        <div>
          <p class="section-caption">Foto do produto</p>
          <div class="photo-preview-box" style="margin-bottom:8px">
            <img id="peImgPreview" src="${escapeHtml(safeSrc(imgObj.src))}" alt="Prévia">
            <div style="display:flex;flex-direction:column;gap:6px">
              <label class="upload-label">Enviar foto do aparelho<input type="file" accept="image/png,image/jpeg,image/webp" id="peFileInput"></label>
              <select id="pePresetSelect" style="padding:6px 8px;border:1px solid var(--border-strong);border-radius:8px;font-size:12px">
                <option value="">Ou escolher da galeria...</option>
                ${PRESET_IMAGES.map((pr) => `<option value="${escapeHtml(pr.src)}">${escapeHtml(pr.label)}</option>`).join('')}
              </select>
            </div>
          </div>
        </div>

        <button type="submit" class="btn-primary btn-block">Salvar produto</button>
      </form>`,
      es
    );
    renderProductEditorIngredients();
  }

  function renderProductEditorIngredients() {
    const listEl = document.getElementById('peIngList');
    if (!listEl || !state.editorState) return;
    listEl.innerHTML = state.editorState.ingredients
      .map(
        (ing, idx) => `<span class="ing-chip-remove">${escapeHtml(ing)} <button type="button" data-pe-rm-ing="${idx}" aria-label="Remover">×</button></span>`
      )
      .join('');
  }

  function openZoneEditor(zoneId) {
    const existing = zoneId ? state.zones.find((z) => z.id === zoneId) : null;
    openEditor(
      existing ? `Editar região` : 'Nova região de entrega',
      `
      <form id="zoneEditorForm" style="display:flex;flex-direction:column;gap:12px">
        <div class="field"><label for="zeName">Nome da região</label><input type="text" id="zeName" required placeholder="Ex.: Zona Sul" value="${escapeHtml(existing?.name || '')}"></div>
        <div class="field"><label for="zeHoods">Bairros incluídos</label><input type="text" id="zeHoods" placeholder="Ex.: Vila Rica, Jardim das Flores" value="${escapeHtml(existing?.neighborhoods || '')}"></div>
        <div class="form-grid">
          <div class="field"><label for="zeFee">Valor do frete (R$)</label><input type="number" step="0.50" min="0" id="zeFee" required value="${escapeHtml(existing ? existing.fee : 7)}"></div>
          <div class="field"><label for="zeMin">Tempo extra de entrega (min)</label><input type="number" min="0" max="180" id="zeMin" value="${escapeHtml(existing ? existing.extraMinutes : 15)}"></div>
        </div>
        <button type="submit" class="btn-primary btn-block">Salvar região</button>
      </form>`,
      { type: 'zone', id: existing?.id || null }
    );
  }

  function openNewStoreEditor() {
    openEditor(
      'Novo estabelecimento',
      `
      <form id="storeEditorForm" style="display:flex;flex-direction:column;gap:12px">
        <div class="form-grid">
          <div class="field"><label for="nsName">Nome da loja</label><input type="text" id="nsName" required placeholder="Ex.: Burger da Praça"></div>
          <div class="field"><label for="nsSlug">Slug (opcional)</label><input type="text" id="nsSlug" placeholder="burger-da-praca"></div>
          <div class="field"><label for="nsCity">Cidade</label><input type="text" id="nsCity" value="Pindamonhangaba - SP"></div>
          <div class="field"><label for="nsWhatsapp">WhatsApp</label><input type="tel" id="nsWhatsapp" placeholder="(12) 99999-9999"></div>
          <div class="field">
            <label for="nsPlan">Plano</label>
            <select id="nsPlan"><option value="start">Start</option><option value="pro" selected>Pro</option><option value="enterprise">Enterprise</option></select>
          </div>
          <div class="field"><label for="nsColor">Cor principal</label><input type="color" id="nsColor" value="#e86614" style="height:44px;padding:4px"></div>
          <div class="field full"><label for="nsOwnerName">Nome do responsável</label><input type="text" id="nsOwnerName" placeholder="Ex.: João Silva"></div>
          <div class="field"><label for="nsOwnerEmail">E-mail de acesso</label><input type="email" id="nsOwnerEmail" required placeholder="dono@loja.com"></div>
          <div class="field"><label for="nsOwnerPass">Senha inicial</label><input type="password" id="nsOwnerPass" required minlength="6" placeholder="Mín. 6 caracteres"></div>
        </div>
        <button type="submit" class="btn-primary btn-block">Criar estabelecimento</button>
      </form>`,
      { type: 'store' }
    );
  }

  function openNewStaffEditor() {
    const stores = state.platformOverview?.stores || state.publicStores;
    openEditor(
      'Novo usuário administrativo',
      `
      <form id="staffEditorForm" style="display:flex;flex-direction:column;gap:12px">
        <div class="field"><label for="suName">Nome</label><input type="text" id="suName" required></div>
        <div class="field"><label for="suEmail">E-mail</label><input type="email" id="suEmail" required></div>
        <div class="field"><label for="suPass">Senha (mín. 6 caracteres)</label><input type="password" id="suPass" required minlength="6"></div>
        <div class="field">
          <label for="suRole">Perfil</label>
          <select id="suRole">
            <option value="store_owner">Responsável da Loja</option>
            <option value="platform_admin">Gestão da Plataforma</option>
          </select>
        </div>
        <div class="field">
          <label for="suStore">Estabelecimento (para Loja)</label>
          <select id="suStore">${stores.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('')}</select>
        </div>
        <button type="submit" class="btn-primary btn-block">Criar acesso</button>
      </form>`,
      { type: 'staff' }
    );
  }

  function renderAuthDemoBox() {
    return '';
  }

  async function loadStoreCustomers(q = '') {
    try {
      state.storeCustomers = await API.listCustomers(state.activeSlug, q);
    } catch {
      state.storeCustomers = [];
    }
    if (state.view === 'storePanel' && state.storeTab === 'customers') renderStorePanelBody();
  }

  async function loadStoreAnalytics() {
    const today = new Date().toISOString().slice(0, 10);
    let from = state.storeAnalyticsFrom || undefined;
    let to = state.storeAnalyticsTo || undefined;
    if (state.storeAnalyticsRange === 'all') {
      from = undefined;
      to = undefined;
    } else if (state.storeAnalyticsRange === 'today') {
      from = today;
      to = today;
    } else if (state.storeAnalyticsRange === '7d') {
      const d = new Date();
      d.setDate(d.getDate() - 6);
      from = d.toISOString().slice(0, 10);
      to = today;
    } else if (state.storeAnalyticsRange === '30d') {
      const d = new Date();
      d.setDate(d.getDate() - 29);
      from = d.toISOString().slice(0, 10);
      to = today;
    }
    try {
      state.storeAnalytics = await API.getAnalytics(state.activeSlug, { from, to });
    } catch {
      state.storeAnalytics = null;
    }
    if (state.view === 'storePanel' && state.storeTab === 'analytics') renderStorePanelBody();
  }

  function exportOrdersCsv() {
    const rows = [
      ['Codigo', 'Data', 'Status', 'Cliente', 'Telefone', 'Modalidade', 'Endereco', 'Pagamento', 'Subtotal', 'Frete', 'Total', 'Itens'],
      ...state.orders.map((o) => [
        o.code || '',
        o.createdAt || '',
        o.status || '',
        o.customer?.name || '',
        '+55 ' + M.formatBrPhone(o.customer?.phone || ''),
        o.deliveryMode || '',
        o.address || '',
        M.PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod || '',
        String(o.subtotal ?? 0),
        String(o.deliveryFee ?? 0),
        String(o.total ?? 0),
        (o.items || []).map((i) => `${i.qty}x ${i.name}`).join('; '),
      ]),
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `historico-pedidos-${state.activeSlug || 'lu-burguers'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Histórico exportado em CSV!');
  }

  /* Auth View (Acesso exclusivo da Loja / Gestão — clientes não têm cadastro) */
  function renderAuthView() {
    const box = document.getElementById('authBox');
    box.innerHTML = `
      <div class="auth-brand">
        <span class="brand-mark"><img src="${escapeHtml(safeSrc(state.store.logoUrl, 'img/logo_hd.png'))}" alt="${escapeHtml(state.store.name)}"></span>
        <span>${escapeHtml(state.store.name)}</span>
      </div>
      <h1>Acesso da Loja</h1>
      <p class="auth-sub">Área restrita para gerenciamento de pedidos, clientes e ganhos.</p>
      <form id="authStaffForm" style="display:flex;flex-direction:column;gap:12px">
        <div class="field"><label for="staffEmailInput">Login (E-mail)</label><input type="email" id="staffEmailInput" required placeholder="loja@luburguers.com" autocomplete="username"></div>
        <div class="field">
          <label for="staffPassInput">Senha</label>
          <div class="password-field-wrap">
            <input type="password" id="staffPassInput" required placeholder="Sua senha" autocomplete="current-password">
            <button type="button" class="password-toggle-btn" id="staffPassToggle" aria-label="Mostrar senha" aria-pressed="false">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/>
                <circle cx="12" cy="12" r="3"/>
              </svg>
            </button>
          </div>
        </div>
        <button type="submit" class="btn-primary btn-block" id="authStaffSubmitBtn">Entrar no Painel</button>
      </form>
      ${renderAuthDemoBox()}
    `;
  }

  function copyToClipboard(text) {
    if (!text) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('Resumo copiado!')).catch(() => showToast('Não foi possível copiar.'));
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

  /* Global Click Delegation */
  document.addEventListener('click', async (e) => {
    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) return switchView(navBtn.dataset.nav);

    const catBtn = e.target.closest('[data-cat]');
    if (catBtn) {
      const catId = catBtn.dataset.cat;
      state.activeCategory = catId;
      state.searchQuery = '';
      document.getElementById('searchInput').value = '';
      renderCategoryPills();
      renderMenuSections();
      document.getElementById('sec-' + catId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    const itemCard = e.target.closest('[data-open-item]');
    if (itemCard) return openItemModal(itemCard.dataset.openItem);

    const ingBtn = e.target.closest('[data-toggle-ing]');
    if (ingBtn) {
      const ing = ingBtn.dataset.toggleIng;
      if (state.modalRemovedIng.has(ing)) state.modalRemovedIng.delete(ing);
      else state.modalRemovedIng.add(ing);
      renderItemModal();
      return;
    }

    const bagDec = e.target.closest('[data-bag-dec]');
    if (bagDec) {
      const i = Number(bagDec.dataset.bagDec);
      if (state.bag[i]) {
        state.bag[i].qty -= 1;
        if (state.bag[i].qty <= 0) state.bag.splice(i, 1);
        saveBag();
        renderBagDrawer();
      }
      return;
    }
    const bagInc = e.target.closest('[data-bag-inc]');
    if (bagInc) {
      const i = Number(bagInc.dataset.bagInc);
      if (state.bag[i]) {
        state.bag[i].qty += 1;
        saveBag();
        renderBagDrawer();
      }
      return;
    }

    const checkoutMode = e.target.closest('[data-checkout-mode]');
    if (checkoutMode) {
      syncCheckoutDraftFromDom();
      state.deliveryMode = checkoutMode.dataset.checkoutMode;
      writeStorage(STORAGE_KEYS.mode, state.deliveryMode);
      renderBagDrawer();
      return;
    }
    const payBtn = e.target.closest('[data-pay]');
    if (payBtn) {
      syncCheckoutDraftFromDom();
      state.checkoutPayment = payBtn.dataset.pay;
      renderBagDrawer();
      return;
    }
    if (e.target.id === 'coCepSearchBtn') {
      return lookupCepIntoCheckout();
    }
    if (e.target.id === 'pfCepSearchBtn') {
      return lookupCepIntoProfile();
    }
    if (e.target.id === 'eoCepSearchBtn') {
      return lookupCepIntoEditOrder();
    }

    // Order actions
    const editOrd = e.target.closest('[data-edit-order]');
    if (editOrd) return openEditOrderModal(editOrd.dataset.editOrder);

    const cancelOrd = e.target.closest('[data-cancel-order]');
    if (cancelOrd) {
      const id = cancelOrd.dataset.cancelOrder;
      if (state.pendingCancelOrderId !== id) {
        state.pendingCancelOrderId = id;
        renderOrdersView();
        setTimeout(() => {
          if (state.pendingCancelOrderId === id) {
            state.pendingCancelOrderId = '';
            if (state.view === 'orders') renderOrdersView();
          }
        }, 4000);
        return;
      }
      const prevOrder = state.orders.find((o) => o.id === id);
      const prevSnap = prevOrder ? { ...prevOrder } : null;
      if (prevOrder) {
        prevOrder.status = 'cancelado';
        lastOrdersAt = Date.now();
      }
      state.pendingCancelOrderId = '';
      renderOrdersViews();
      try {
        const updated = await API.updateOrderStatus(state.activeSlug, id, { status: 'cancelado' });
        upsertOrderInState(updated);
        showToast('Pedido cancelado.');
      } catch (err) {
        if (prevSnap) upsertOrderInState(prevSnap);
        showToast(err.message);
      }
      return;
    }

    // Edit order modal actions
    const eoDec = e.target.closest('[data-eo-dec]');
    if (eoDec && state.editingOrder) {
      const i = Number(eoDec.dataset.eoDec);
      if (state.editingOrder.items[i] && state.editingOrder.items[i].qty > 1) {
        state.editingOrder.items[i].qty -= 1;
        renderEditOrderModal();
      }
      return;
    }
    const eoInc = e.target.closest('[data-eo-inc]');
    if (eoInc && state.editingOrder) {
      const i = Number(eoInc.dataset.eoInc);
      if (state.editingOrder.items[i]) {
        state.editingOrder.items[i].qty = Math.min(50, state.editingOrder.items[i].qty + 1);
        renderEditOrderModal();
      }
      return;
    }
    const eoRm = e.target.closest('[data-eo-rm]');
    if (eoRm && state.editingOrder && state.editingOrder.items.length > 1) {
      state.editingOrder.items.splice(Number(eoRm.dataset.eoRm), 1);
      renderEditOrderModal();
      return;
    }
    const eoMode = e.target.closest('[data-eo-mode]');
    if (eoMode && state.editingOrder) {
      state.editingOrder.deliveryMode = eoMode.dataset.eoMode;
      renderEditOrderModal();
      return;
    }
    const eoPay = e.target.closest('[data-eo-pay]');
    if (eoPay && state.editingOrder) {
      state.editingOrder.paymentMethod = eoPay.dataset.eoPay;
      renderEditOrderModal();
      return;
    }

    // Store panel tabs & actions
    const stTab = e.target.closest('[data-store-tab]');
    if (stTab) {
      state.storeTab = stTab.dataset.storeTab;
      renderStorePanel();
      if (state.storeTab === 'messages') loadChatData();
      if (state.storeTab === 'customers') loadStoreCustomers(state.storeCustomerSearch);
      if (state.storeTab === 'analytics') loadStoreAnalytics();
      return;
    }
    if (e.target.closest('#clearStorePhoneFilterBtn')) {
      state.storeOrderPhoneFilter = '';
      renderStorePanelBody();
      return;
    }
    if (e.target.closest('#refreshCustomersBtn')) {
      loadStoreCustomers(state.storeCustomerSearch);
      return;
    }
    const viewCustBtn = e.target.closest('[data-view-customer-orders]');
    if (viewCustBtn) {
      state.storeOrderPhoneFilter = viewCustBtn.dataset.viewCustomerOrders;
      state.storeOrderFilter = 'all';
      state.storeTab = 'orders';
      renderStorePanel();
      return;
    }
    const rangeBtn = e.target.closest('[data-analytics-range]');
    if (rangeBtn) {
      state.storeAnalyticsRange = rangeBtn.dataset.analyticsRange;
      renderStorePanelBody();
      if (state.storeAnalyticsRange !== 'custom') loadStoreAnalytics();
      return;
    }
    if (e.target.closest('#exportOrdersCsvBtn')) {
      exportOrdersCsv();
      return;
    }
    const stFilter = e.target.closest('[data-store-order-filter]');
    if (stFilter) {
      state.storeOrderFilter = stFilter.dataset.storeOrderFilter;
      renderStorePanelBody();
      return;
    }
    const statusBtn = e.target.closest('[data-set-status]');
    if (statusBtn) {
      const [id, st] = statusBtn.dataset.setStatus.split('|');
      if (pendingStatusOrderIds.has(id)) return;
      const cur = state.orders.find((o) => o.id === id);
      const prevSnap = cur ? { ...cur } : null;
      pendingStatusOrderIds.add(id);
      if (cur) {
        cur.status = st;
        lastOrdersAt = Date.now();
        renderOrdersViews();
      }
      try {
        const updated = await API.updateOrderStatus(state.activeSlug, id, { status: st });
        upsertOrderInState(updated);
        showToast(`Status atualizado: ${M.ORDER_STATUSES[st]?.label || st}`);
      } catch (err) {
        if (prevSnap) upsertOrderInState(prevSnap);
        showToast(err.message);
      } finally {
        pendingStatusOrderIds.delete(id);
      }
      return;
    }
    const delOrd = e.target.closest('[data-delete-order]');
    if (delOrd) {
      const id = delOrd.dataset.deleteOrder;
      if (state.pendingDeleteOrderId !== id) {
        state.pendingDeleteOrderId = id;
        renderStorePanelBody();
        return;
      }
      const prevOrders = state.orders.slice();
      state.pendingDeleteOrderId = '';
      removeOrderInState(id);
      try {
        await API.deleteOrder(state.activeSlug, id);
        showToast('Pedido excluído.');
      } catch (err) {
        state.orders = prevOrders;
        renderOrdersViews();
        showToast(err.message);
      }
      return;
    }
    const openThreadBtn = e.target.closest('[data-open-thread]');
    if (openThreadBtn) {
      const [phone, name] = openThreadBtn.dataset.openThread.split('|');
      state.storeTab = 'messages';
      state.activeChatPhone = phone;
      state.activeChatName = name || 'Cliente';
      renderStorePanel();
      await Promise.all([loadChatData(true), API.markMessagesRead(state.activeSlug, phone).catch(() => {})]);
      const t = state.chatThreads.find((x) => x.customerPhone === phone);
      if (t && t.unreadCount > 0) {
        state.chatUnreadCount = Math.max(0, state.chatUnreadCount - t.unreadCount);
        t.unreadCount = 0;
        renderBadges();
        if (state.view === 'storePanel' && state.storeTab === 'messages') renderStorePanelBody();
      }
      return;
    }
    const selThread = e.target.closest('[data-select-thread]');
    if (selThread) {
      const [phone, name] = selThread.dataset.selectThread.split('|');
      state.activeChatPhone = phone;
      state.activeChatName = name || 'Cliente';
      await Promise.all([loadChatData(true), API.markMessagesRead(state.activeSlug, phone).catch(() => {})]);
      const t = state.chatThreads.find((x) => x.customerPhone === phone);
      if (t && t.unreadCount > 0) {
        state.chatUnreadCount = Math.max(0, state.chatUnreadCount - t.unreadCount);
        t.unreadCount = 0;
        renderBadges();
        if (state.view === 'storePanel' && state.storeTab === 'messages') renderStorePanelBody();
      }
      return;
    }

    // Catalog editor buttons
    if (e.target.id === 'btnNewProduct') return openProductEditor(null);
    const editProd = e.target.closest('[data-edit-product]');
    if (editProd) return openProductEditor(editProd.dataset.editProduct);
    const delProd = e.target.closest('[data-delete-product]');
    if (delProd) {
      const id = delProd.dataset.deleteProduct;
      if (state.pendingDeleteProdId !== id) {
        state.pendingDeleteProdId = id;
        renderStorePanelBody();
        return;
      }
      try {
        await API.deleteProduct(state.activeSlug, id);
        state.pendingDeleteProdId = '';
        await loadBootstrap(state.activeSlug);
        renderStorePanelBody();
        showToast('Produto excluído.');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'staffPassToggle' || e.target.closest('#staffPassToggle')) {
      const inp = document.getElementById('staffPassInput');
      const btn = document.getElementById('staffPassToggle');
      if (inp && btn) {
        const show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        btn.setAttribute('aria-pressed', show ? 'true' : 'false');
        btn.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
      }
      return;
    }
    if (e.target.id === 'toggleCatsManage' || e.target.closest('#toggleCatsManage')) {
      state.catsManageOpen = !state.catsManageOpen;
      renderStorePanelBody();
      return;
    }
    if (e.target.id === 'toggleAddonsManage' || e.target.closest('#toggleAddonsManage')) {
      state.addonsManageOpen = !state.addonsManageOpen;
      renderStorePanelBody();
      return;
    }
    const delCat = e.target.closest('[data-delete-cat]');
    if (delCat) {
      try {
        await API.deleteCategory(state.activeSlug, delCat.dataset.deleteCat);
        await loadBootstrap(state.activeSlug);
        renderStorePanelBody();
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    const delAddon = e.target.closest('[data-delete-addon]');
    if (delAddon) {
      try {
        await API.deleteAddon(state.activeSlug, delAddon.dataset.deleteAddon);
        await loadBootstrap(state.activeSlug);
        renderStorePanelBody();
      } catch (err) {
        showToast(err.message);
      }
      return;
    }

    // Product editor ingredients chips
    if (e.target.id === 'peIngAddBtn' && state.editorState) {
      const inp = document.getElementById('peIngInput');
      const val = (inp?.value || '').trim();
      if (val && !state.editorState.ingredients.includes(val)) {
        state.editorState.ingredients.push(val);
        renderProductEditorIngredients();
      }
      if (inp) inp.value = '';
      return;
    }
    const rmIng = e.target.closest('[data-pe-rm-ing]');
    if (rmIng && state.editorState) {
      state.editorState.ingredients.splice(Number(rmIng.dataset.peRmIng), 1);
      renderProductEditorIngredients();
      return;
    }

    // Zones
    if (e.target.id === 'btnNewZone') return openZoneEditor(null);
    const editZone = e.target.closest('[data-edit-zone]');
    if (editZone) return openZoneEditor(editZone.dataset.editZone);
    const delZone = e.target.closest('[data-delete-zone]');
    if (delZone) {
      const id = delZone.dataset.deleteZone;
      if (state.pendingDeleteZoneId !== id) {
        state.pendingDeleteZoneId = id;
        renderStorePanelBody();
        return;
      }
      try {
        await API.deleteZone(state.activeSlug, id);
        state.pendingDeleteZoneId = '';
        await loadBootstrap(state.activeSlug);
        renderStorePanelBody();
        showToast('Região excluída.');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }

    // Photos delete
    const delPh = e.target.closest('[data-delete-photo]');
    if (delPh) {
      try {
        await API.deleteStorePhoto(state.activeSlug, delPh.dataset.deletePhoto);
        await loadBootstrap(state.activeSlug);
        renderStorePanelBody();
        showToast('Foto removida.');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }

    // Platform Admin actions
    const plTab = e.target.closest('[data-platform-tab]');
    if (plTab) {
      state.platformTab = plTab.dataset.platformTab;
      renderPlatformPanel();
      return;
    }
    const uFilter = e.target.closest('[data-user-filter]');
    if (uFilter) {
      state.platformUserFilter = uFilter.dataset.userFilter;
      await loadPlatformData();
      return;
    }
    if (e.target.id === 'btnNewStore' || e.target.id === 'btnNewStoreQuick') return openNewStoreEditor();
    if (e.target.id === 'btnNewStaff') return openNewStaffEditor();
    const swManage = e.target.closest('[data-switch-manage]');
    if (swManage) {
      await loadBootstrap(swManage.dataset.switchManage);
      state.storeTab = 'orders';
      return switchView('storePanel');
    }
    const swMenu = e.target.closest('[data-switch-menu]');
    if (swMenu) {
      await loadBootstrap(swMenu.dataset.switchMenu);
      return switchView('menu');
    }

    // Misc
    const copyBtn = e.target.closest('[data-copy-text]');
    if (copyBtn) return copyToClipboard(copyBtn.dataset.copyText);

    const authTabBtn = e.target.closest('[data-auth-tab]');
    if (authTabBtn) {
      state.authTab = authTabBtn.dataset.authTab;
      return renderAuthView();
    }

    if (e.target.id === 'clearSearchBtn') {
      state.searchQuery = '';
      document.getElementById('searchInput').value = '';
      return renderMenuSections();
    }
    if (e.target.id === 'bagGoMenuBtn') {
      closeBagDrawer();
      return switchView('menu');
    }
    if (e.target.id === 'confirmGoOrdersBtn') {
      closeConfirmModal();
      return switchView('orders');
    }
    if (e.target.id === 'goStoreMessagesBtn') {
      state.storeTab = 'messages';
      return switchView('storePanel');
    }
    if (e.target.id === 'profileGoCustomerAuth') {
      state.authTab = 'customer';
      return switchView('auth');
    }
    if (e.target.id === 'profileGoStaffAuth') {
      state.authTab = 'staff';
      return switchView('auth');
    }
    if (e.target.id === 'authBackPhoneBtn') {
      state.authStep = 'phone';
      return renderAuthView();
    }

    if (e.target.id === 'logoutBtn') {
      await API.logout();
      state.user = null;
      state.orders = [];
      state.chatMessages = [];
      state.chatThreads = [];
      state.chatUnreadCount = 0;
      await loadBootstrap(state.activeSlug);
      renderBadges();
      renderProfileView();
      showToast('Você saiu da conta.');
      return;
    }

    // Backdrop close
    if (e.target === document.getElementById('itemModal')) closeItemModal();
    if (e.target === document.getElementById('bagDrawer')) closeBagDrawer();
    if (e.target === document.getElementById('confirmModal')) closeConfirmModal();
    if (e.target === document.getElementById('editOrderModal')) closeEditOrderModal();
    if (e.target === document.getElementById('editorModal')) closeEditor();
  });

  /* Change Delegation (switches, uploads, selects) */
  document.addEventListener('change', async (e) => {
    const addonCb = e.target.closest('[data-addon]');
    if (addonCb && state.modalItem) {
      if (addonCb.checked) state.modalExtras.add(addonCb.dataset.addon);
      else state.modalExtras.delete(addonCb.dataset.addon);
      return updateItemModalFooter();
    }

    if (e.target.id === 'storeSwitchSelect') {
      await loadBootstrap(e.target.value);
      if (state.user) {
        await Promise.all([loadOrders(true), loadChatData(true)]);
      }
      if (state.view === 'storePanel') renderStorePanel();
      return;
    }

    if (e.target.id === 'catalogCategoryFilter') {
      state.catalogCategory = e.target.value;
      return renderStorePanelBody();
    }

    const togProd = e.target.closest('[data-toggle-product]');
    if (togProd) {
      try {
        await API.updateProduct(state.activeSlug, togProd.dataset.toggleProduct, { available: togProd.checked });
        await loadBootstrap(state.activeSlug);
        renderStorePanelBody();
        showToast(togProd.checked ? 'Produto ativado.' : 'Marcado como esgotado.');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }

    const togZone = e.target.closest('[data-toggle-zone]');
    if (togZone) {
      try {
        await API.updateZone(state.activeSlug, togZone.dataset.toggleZone, { active: togZone.checked });
        await loadBootstrap(state.activeSlug);
        renderStorePanelBody();
      } catch (err) {
        showToast(err.message);
      }
      return;
    }

    const togStore = e.target.closest('[data-toggle-store-active]');
    if (togStore) {
      try {
        await API.updatePlatformStoreMeta(togStore.dataset.toggleStoreActive, { active: togStore.checked });
        await loadPlatformData();
        await loadPublicStores();
        showToast(togStore.checked ? 'Loja ativada.' : 'Loja pausada.');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }

    const hOpen = e.target.closest('[data-hour-open]');
    if (hOpen) {
      const idx = Number(hOpen.dataset.hourOpen);
      const start = document.querySelector(`[data-hour-start="${idx}"]`);
      const end = document.querySelector(`[data-hour-end="${idx}"]`);
      if (start) start.disabled = !hOpen.checked;
      if (end) end.disabled = !hOpen.checked;
      return;
    }

    if (e.target.id === 'pePresetSelect' && state.editorState && e.target.value) {
      state.editorState.image = { type: 'img', src: e.target.value };
      const prev = document.getElementById('peImgPreview');
      if (prev) prev.src = e.target.value;
      return;
    }

    // File uploads (compressed client-side before sending)
    if (e.target.id === 'peFileInput' && e.target.files?.[0] && state.editorState) {
      try {
        const dataUrl = await API.compressImageFileToDataUrl(e.target.files[0], 800, 0.82);
        const uploaded = await API.uploadImage(state.activeSlug, dataUrl);
        state.editorState.image = { type: 'img', src: uploaded.url };
        const prev = document.getElementById('peImgPreview');
        if (prev) prev.src = uploaded.url;
        showToast('Foto carregada!');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'uploadLogoInput' && e.target.files?.[0]) {
      try {
        const dataUrl = await API.compressImageFileToDataUrl(e.target.files[0], 500, 0.86);
        const uploaded = await API.uploadImage(state.activeSlug, dataUrl);
        await API.updateStoreConfig(state.activeSlug, { logoUrl: uploaded.url });
        await loadBootstrap(state.activeSlug);
        renderStorePanelBody();
        showToast('Logo atualizado!');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'uploadBannerInput' && e.target.files?.[0]) {
      try {
        const dataUrl = await API.compressImageFileToDataUrl(e.target.files[0], 1200, 0.8);
        const uploaded = await API.uploadImage(state.activeSlug, dataUrl);
        await API.updateStoreConfig(state.activeSlug, { bannerUrl: uploaded.url });
        await loadBootstrap(state.activeSlug);
        renderStorePanelBody();
        showToast('Banner atualizado!');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'uploadGalleryInput' && e.target.files?.[0]) {
      try {
        const dataUrl = await API.compressImageFileToDataUrl(e.target.files[0], 900, 0.8);
        const caption = e.target.files[0].name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Nosso espaço';
        await API.addStorePhoto(state.activeSlug, { dataUrl, caption });
        await loadBootstrap(state.activeSlug);
        renderStorePanelBody();
        showToast('Foto adicionada à galeria!');
      } catch (err) {
        showToast(err.message);
      }
    }
  });

  /* Input Delegation */
  document.addEventListener('input', (e) => {
    if (e.target.id === 'searchInput') {
      state.searchQuery = e.target.value;
      return renderMenuSections();
    }
    if (e.target.id === 'catalogSearchInput') {
      state.catalogSearch = e.target.value;
      const pos = e.target.selectionStart;
      renderStorePanelBody();
      const restored = document.getElementById('catalogSearchInput');
      if (restored) {
        restored.focus();
        try { restored.setSelectionRange(pos, pos); } catch {}
      }
      return;
    }
    if (e.target.id === 'storeOrderSearchInput') {
      state.storeOrderSearch = e.target.value;
      const pos = e.target.selectionStart;
      renderStorePanelBody();
      const restored = document.getElementById('storeOrderSearchInput');
      if (restored) {
        restored.focus();
        try { restored.setSelectionRange(pos, pos); } catch {}
      }
      return;
    }
    if (e.target.id === 'storeCustomerSearchInput') {
      state.storeCustomerSearch = e.target.value;
      const pos = e.target.selectionStart;
      renderStorePanelBody();
      const restored = document.getElementById('storeCustomerSearchInput');
      if (restored) {
        restored.focus();
        try { restored.setSelectionRange(pos, pos); } catch {}
      }
      return;
    }
    if (e.target.id === 'analyticsFrom') {
      state.storeAnalyticsFrom = e.target.value;
      loadStoreAnalytics();
      return;
    }
    if (e.target.id === 'analyticsTo') {
      state.storeAnalyticsTo = e.target.value;
      loadStoreAnalytics();
      return;
    }
    if (e.target.id === 'itemNotesInput') state.modalNotes = e.target.value;
    if (e.target.id === 'coName') state.checkoutName = e.target.value;
    if (e.target.id === 'coAddress') {
      state.checkoutAddress = e.target.value;
      scheduleCheckoutQuote(state.checkoutAddress, state.checkoutCep);
      return;
    }
    if (e.target.id === 'coChange') state.checkoutChangeFor = e.target.value;
    if (e.target.id === 'coCep') {
      const formatted = M.formatBrCep(e.target.value);
      const digits = M.normalizeBrCep(formatted);
      const prevDigits = M.normalizeBrCep(state.checkoutCepInfo?.cep || '');
      e.target.value = formatted;
      state.checkoutCep = formatted;
      state.checkoutCepError = '';
      if (digits.length === 8 && digits !== prevDigits && !state.checkoutCepLoading) {
        lookupCepIntoCheckout(digits);
      }
      return;
    }
    if (e.target.id === 'coNumber') {
      state.checkoutNumber = e.target.value;
      if (state.checkoutCepInfo) {
        const composed = M.composeAddressFromCep(
          state.checkoutCepInfo,
          state.checkoutNumber,
          state.checkoutCepInfo.complement
        );
        state.checkoutAddress = composed;
        const addrEl = document.getElementById('coAddress');
        if (addrEl) addrEl.value = composed;
      }
      return;
    }
    if (e.target.id === 'pfCep') {
      const formatted = M.formatBrCep(e.target.value);
      const digits = M.normalizeBrCep(formatted);
      const prevDigits = M.normalizeBrCep(state.profileCepInfo?.cep || '');
      e.target.value = formatted;
      state.profileCep = formatted;
      state.profileCepError = '';
      if (digits.length === 8 && digits !== prevDigits && !state.profileCepLoading) {
        lookupCepIntoProfile(digits);
      }
      return;
    }
    if (e.target.id === 'eoCep' && state.editingOrder) {
      const formatted = M.formatBrCep(e.target.value);
      const digits = M.normalizeBrCep(formatted);
      const prevDigits = M.normalizeBrCep(state.editingOrder.cepInfo?.cep || '');
      e.target.value = formatted;
      state.editingOrder.cep = formatted;
      state.editingOrder.cepError = '';
      if (digits.length === 8 && digits !== prevDigits && !state.editingOrder.cepLoading) {
        lookupCepIntoEditOrder(digits);
      }
      return;
    }
    if (e.target.id === 'eoAddr' && state.editingOrder) {
      state.editingOrder.address = e.target.value;
      scheduleEditOrderQuote(state.editingOrder);
      return;
    }
    if (e.target.id === 'eoChange' && state.editingOrder) state.editingOrder.changeFor = e.target.value;
    if (['coPhone', 'pfPhone', 'stWhatsapp', 'nsWhatsapp'].includes(e.target.id)) {
      e.target.value = M.formatBrPhone(e.target.value);
      if (e.target.id === 'coPhone') state.checkoutPhone = e.target.value;
    }
    if (e.target.id === 'authPhoneInput') {
      const f = M.formatBrPhone(e.target.value);
      e.target.value = f;
      state.authPhoneDraft = f;
      const d = M.normalizeBrPhone(f);
      const btn = document.getElementById('authContinueBtn');
      if (btn) btn.disabled = !(d.length >= 10 && d.length <= 11);
    }
  });

  /* Form Submit Delegation */
  document.addEventListener('submit', async (e) => {
    if (e.target.id === 'checkoutForm') return submitOrder(e);

    if (e.target.id === 'authPhoneForm') {
      e.preventDefault();
      if (M.normalizeBrPhone(state.authPhoneDraft).length < 10) return;
      state.authStep = 'profile';
      return renderAuthView();
    }
    if (e.target.id === 'authProfileForm') {
      e.preventDefault();
      try {
        const name = (document.getElementById('authNameInput')?.value || '').trim();
        const address = (document.getElementById('authAddrInput')?.value || '').trim();
        const res = await API.loginCustomer({
          phone: state.authPhoneDraft,
          name,
          address,
        });
        state.user = res.user;
        await Promise.all([loadOrders(), loadChatData()]);
        showToast(`Bem-vindo(a), ${res.user.name}!`);
        switchView(state.prevView === 'auth' ? 'menu' : state.prevView);
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'authStaffForm') {
      e.preventDefault();
      const submitBtn = document.getElementById('authStaffSubmitBtn');
      const origLabel = submitBtn ? submitBtn.textContent : 'Entrar no Painel';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Entrando...';
      }
      try {
        const email = document.getElementById('staffEmailInput').value;
        const pass = document.getElementById('staffPassInput').value;
        const res = await API.loginStaff(email, pass);
        state.user = res.user;
        state.userStoreSlug = res.storeSlug;
        await Promise.all([
          loadBootstrap(res.storeSlug || state.activeSlug),
          loadOrders(true),
          loadChatData(true),
        ]);
        showToast(`Bem-vindo(a), ${res.user.name}!`);
        if (res.user.role === 'platform_admin') {
          await loadPlatformData();
          switchView('platformPanel');
        } else {
          switchView('storePanel');
        }
      } catch (err) {
        showToast(err.message);
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = origLabel;
        }
      }
      return;
    }
    if (e.target.id === 'profileForm') {
      e.preventDefault();
      try {
        const res = await API.updateProfile({
          name: document.getElementById('pfName').value,
          phone: document.getElementById('pfPhone').value,
          defaultAddress: document.getElementById('pfAddress')?.value,
          defaultZoneId: state.profileZoneId || state.user?.defaultZoneId || '',
        });
        state.user = res.user;
        renderBadges();
        showToast('Dados atualizados!');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'editOrderForm' && state.editingOrder) {
      e.preventDefault();
      try {
        const updated = await API.editOrder(state.activeSlug, state.editingOrder.id, {
          deliveryMode: state.editingOrder.deliveryMode,
          deliveryZoneId: state.editingOrder.deliveryZoneId,
          cep: state.editingOrder.cep || '',
          address: state.editingOrder.address,
          paymentMethod: state.editingOrder.paymentMethod,
          changeFor: state.editingOrder.changeFor,
          items: state.editingOrder.items.map((it) => ({
            id: it.id,
            qty: it.qty,
            extraIds: it.extraIds || [],
            removedIngredients: it.removedIngredients || [],
            notes: it.notes || '',
          })),
        });
        closeEditOrderModal();
        upsertOrderInState(updated);
        showToast('Pedido atualizado!');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'customerChatForm') {
      e.preventDefault();
      const inp = document.getElementById('customerChatInput');
      const bodyText = (inp?.value || '').trim();
      if (!bodyText) return;
      try {
        const msg = await API.sendMessage(state.activeSlug, { body: bodyText });
        inp.value = '';
        if (msg && msg.id) {
          state.chatMessages.push(msg);
          if (state.view === 'chat') renderChatView();
        }
        loadChatData(true);
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'storeChatForm' && state.activeChatPhone) {
      e.preventDefault();
      const inp = document.getElementById('storeChatInput');
      const bodyText = (inp?.value || '').trim();
      if (!bodyText) return;
      try {
        const msg = await API.sendMessage(state.activeSlug, {
          customerPhone: state.activeChatPhone,
          customerName: state.activeChatName,
          body: bodyText,
        });
        inp.value = '';
        if (msg && msg.id) {
          state.chatMessages.push(msg);
          if (state.view === 'storePanel' && state.storeTab === 'messages') renderStorePanelBody();
        }
        loadChatData(true);
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'productEditorForm' && state.editorState) {
      e.preventDefault();
      try {
        const rawPrice = document.getElementById('pePrice').value;
        const payload = {
          name: document.getElementById('peName').value,
          category: document.getElementById('peCat').value,
          price: rawPrice === '' ? null : Number(rawPrice),
          prepTimeMinutes: Number(document.getElementById('pePrep').value) || 15,
          description: document.getElementById('peDesc').value,
          featured: document.getElementById('peFeatured').checked,
          allowExtras: document.getElementById('peExtras').checked,
          ingredients: state.editorState.ingredients,
          image: state.editorState.image,
        };
        if (state.editorState.id) {
          await API.updateProduct(state.activeSlug, state.editorState.id, payload);
        } else {
          await API.createProduct(state.activeSlug, payload);
        }
        closeEditor();
        await loadBootstrap(state.activeSlug);
        renderStorePanelBody();
        showToast('Produto salvo!');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'zoneEditorForm' && state.editorState) {
      e.preventDefault();
      try {
        const payload = {
          name: document.getElementById('zeName').value,
          neighborhoods: document.getElementById('zeHoods').value,
          fee: Number(document.getElementById('zeFee').value) || 0,
          extraMinutes: Number(document.getElementById('zeMin').value) || 0,
        };
        if (state.editorState.id) {
          await API.updateZone(state.activeSlug, state.editorState.id, payload);
        } else {
          await API.createZone(state.activeSlug, payload);
        }
        closeEditor();
        await loadBootstrap(state.activeSlug);
        renderStorePanelBody();
        showToast('Região salva!');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'newCategoryForm') {
      e.preventDefault();
      try {
        await API.createCategory(state.activeSlug, { label: document.getElementById('newCatInput').value });
        await loadBootstrap(state.activeSlug);
        renderStorePanelBody();
        showToast('Categoria adicionada!');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'newAddonForm') {
      e.preventDefault();
      try {
        await API.createAddon(state.activeSlug, {
          name: document.getElementById('newAddonName').value,
          price: Number(document.getElementById('newAddonPrice').value) || 0,
        });
        await loadBootstrap(state.activeSlug);
        renderStorePanelBody();
        showToast('Adicional adicionado!');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'storeSettingsForm') {
      e.preventDefault();
      try {
        const hours = (state.store.hours || M.DEFAULT_STORE_CONFIG.hours).map((h, idx) => ({
          day: h.day,
          closed: !document.querySelector(`[data-hour-open="${idx}"]`)?.checked,
          open: document.querySelector(`[data-hour-start="${idx}"]`)?.value || h.open,
          close: document.querySelector(`[data-hour-end="${idx}"]`)?.value || h.close,
        }));
        await API.updateStoreConfig(state.activeSlug, {
          name: document.getElementById('stName').value,
          since: document.getElementById('stSince').value,
          subtitle: document.getElementById('stSubtitle').value,
          whatsapp: M.normalizeBrPhone(document.getElementById('stWhatsapp').value),
          phoneLandline: document.getElementById('stLandline').value,
          instagram: document.getElementById('stInstagram').value,
          city: document.getElementById('stCity').value,
          address: document.getElementById('stAddress').value,
          statusMode: document.getElementById('stStatus').value,
          prepTimeMode: document.getElementById('stPrepMode').value,
          manualPrepMinutes: Number(document.getElementById('stManualPrep').value) || 20,
          promoText: document.getElementById('stPromo').value,
          hours,
        });
        await loadBootstrap(state.activeSlug);
        renderStorePanel();
        showToast('Configurações da loja salvas!');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'storeEditorForm') {
      e.preventDefault();
      try {
        await API.createPlatformStore({
          name: document.getElementById('nsName').value,
          slug: document.getElementById('nsSlug').value,
          city: document.getElementById('nsCity').value,
          whatsapp: document.getElementById('nsWhatsapp').value,
          plan: document.getElementById('nsPlan').value,
          primaryColor: document.getElementById('nsColor').value,
          ownerName: document.getElementById('nsOwnerName').value,
          ownerEmail: document.getElementById('nsOwnerEmail').value,
          ownerPassword: document.getElementById('nsOwnerPass').value,
        });
        closeEditor();
        await Promise.all([loadPlatformData(), loadPublicStores()]);
        showToast('Estabelecimento criado!');
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (e.target.id === 'staffEditorForm') {
      e.preventDefault();
      try {
        await API.createPlatformUser({
          name: document.getElementById('suName').value,
          email: document.getElementById('suEmail').value,
          password: document.getElementById('suPass').value,
          role: document.getElementById('suRole').value,
          storeId: document.getElementById('suStore').value,
        });
        closeEditor();
        await loadPlatformData();
        showToast('Acesso criado!');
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
  document.getElementById('floatingBagBar').addEventListener('click', openBagDrawer);
  document.getElementById('bagDrawerClose').addEventListener('click', closeBagDrawer);
  document.getElementById('accountBtn').addEventListener('click', () => {
    const isStaff = state.user && (state.user.role === 'store_owner' || state.user.role === 'platform_admin');
    switchView(isStaff ? 'profile' : 'auth');
  });
  document.getElementById('authCloseBtn').addEventListener('click', () => {
    switchView(state.prevView === 'auth' ? 'menu' : state.prevView);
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
  document.getElementById('editOrderClose').addEventListener('click', closeEditOrderModal);
  document.getElementById('editorModalClose').addEventListener('click', closeEditor);

  // Desktop iPhone Preview
  const btnMobileView = document.getElementById('btnMobileView');
  const mobilePreview = document.getElementById('mobilePreview');
  const mobileFrame = document.getElementById('mobileFrame');
  const mobileDeviceFrame = document.getElementById('mobileDeviceFrame');
  const mobilePreviewWidthLabel = document.getElementById('mobilePreviewWidthLabel');
  const btnCloseMobileView = document.getElementById('btnCloseMobileView');

  let isInIframe = false;
  try { isInIframe = window.self !== window.top; } catch { isInIframe = true; }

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
    btnCloseMobileView?.addEventListener('click', closeMobilePreview);
    mobilePreview.addEventListener('click', (e) => {
      if (e.target === mobilePreview) closeMobilePreview();
    });
    document.querySelectorAll('[data-preview-w]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = Number(btn.dataset.previewW) || 390;
        if (mobileDeviceFrame) mobileDeviceFrame.style.width = `${w}px`;
        if (mobilePreviewWidthLabel) mobilePreviewWidthLabel.textContent = `${w}px`;
        document.querySelectorAll('[data-preview-w]').forEach((o) => o.classList.toggle('active', o === btn));
      });
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeItemModal();
      closeBagDrawer();
      closeConfirmModal();
      closeEditOrderModal();
      closeEditor();
      closeMobilePreview();
    }
  });

  // Scroll spy
  const toolbar = document.getElementById('menuToolbar');
  let scrollTick = false;
  window.addEventListener(
    'scroll',
    () => {
      if (state.view !== 'menu' || state.searchQuery.trim() || scrollTick) return;
      scrollTick = true;
      requestAnimationFrame(() => {
        toolbar.classList.toggle('scrolled', window.scrollY > 200);
        const visibleCats = state.categories.filter((c) => c.active !== false);
        let current = visibleCats[0]?.id || 'destaques';
        for (const cat of visibleCats) {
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

  // Bootstrap (instant SWR cache hydration + parallel network burst)
  hydrateBootstrapFromCache(state.activeSlug);
  renderStoreHeader();
  renderCategoryPills();
  renderMenuSections();
  renderBadges();

  (async function bootstrap() {
    await API.detectMode();
    const [me] = await Promise.all([
      API.getMe().catch(() => ({ user: null, storeSlug: null })),
      loadPublicStores(),
      loadBootstrap(state.activeSlug),
    ]);
    state.user = me?.user || null;
    state.userStoreSlug = me?.storeSlug || null;
    state.demoEnabled = false;
    if (state.user) {
      renderBadges();
      const tasks = [loadOrders(true), loadChatData(true)];
      if (state.user.role === 'store_owner' || state.user.role === 'platform_admin') {
        tasks.push(loadBootstrap(state.userStoreSlug || state.activeSlug));
      }
      await Promise.all(tasks);
    }
  })();
})();
