const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createApp } = require('../server.js');
const M = require('../menu-data.js');

const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function jsonReq(baseUrl, method, urlPath, { body, cookie } = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  const setCookie = res.headers.get('set-cookie');
  const nextCookie = setCookie ? setCookie.split(';')[0] : '';
  return { status: res.status, headers: res.headers, json, cookie: nextCookie };
}

test('Plataforma completa SQLite, RBAC, CRUD, Upload, Pedidos, Edição e Chat', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lu-platform-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const uploadsDir = path.join(tmpDir, 'uploads');
  const legacyOrdersPath = path.join(tmpDir, 'orders.json');

  const prevAdminPass = process.env.PLATFORM_ADMIN_PASSWORD;
  const prevStorePass = process.env.DEFAULT_STORE_PASSWORD;
  const prevSecret = process.env.SESSION_SECRET;
  const testAdminPass = 'AdmTest_' + crypto.randomBytes(6).toString('hex');
  const testStorePass = 'StoreTest_' + crypto.randomBytes(6).toString('hex');
  const testSecret = crypto.randomBytes(32).toString('hex');
  process.env.PLATFORM_ADMIN_PASSWORD = testAdminPass;
  process.env.DEFAULT_STORE_PASSWORD = testStorePass;
  process.env.SESSION_SECRET = testSecret;

  fs.writeFileSync(
    legacyOrdersPath,
    JSON.stringify([
      {
        id: 'legacy_ord_1',
        code: '#LB-1001',
        createdAt: '2026-12-20T20:00:00.000Z',
        updatedAt: '2026-12-20T20:00:00.000Z',
        status: 'concluido',
        customer: { name: 'Cliente Legado', phone: '12999990000' },
        deliveryMode: 'entrega',
        address: 'Rua Antiga, 100',
        paymentMethod: 'pix',
        changeFor: '',
        items: [
          {
            id: 'x-bacon',
            name: 'X Bacon',
            qty: 1,
            basePrice: 33,
            unitPrice: 33,
            lineTotal: 33,
            extras: [],
            notes: '',
            image: { type: 'img', src: 'img/xbacon.jpg' },
          },
        ],
        subtotal: 33,
        deliveryFee: 5,
        total: 38,
        hasConsultItems: false,
      },
    ]),
    'utf8'
  );

  const { server, repo } = createApp({
    dbPath,
    uploadsDir,
    legacyOrdersPath,
    sessionSecret: testSecret,
    rateLimitDisabled: true,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    repo.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevAdminPass === undefined) delete process.env.PLATFORM_ADMIN_PASSWORD;
    else process.env.PLATFORM_ADMIN_PASSWORD = prevAdminPass;
    if (prevStorePass === undefined) delete process.env.DEFAULT_STORE_PASSWORD;
    else process.env.DEFAULT_STORE_PASSWORD = prevStorePass;
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
  });

  let adminCookie = '';
  let luOwnerCookie = '';
  let store2OwnerCookie = '';
  let cust1Cookie = '';
  let cust2Cookie = '';
  let createdOrderId = '';
  let createdProdId = '';
  let uploadedUrl = '';

  await t.test('1. Seed completo SQLite e migração de orders.json legado', async () => {
    const health = await jsonReq(baseUrl, 'GET', '/api/health');
    assert.equal(health.status, 200);
    assert.deepEqual(health.json, { ok: true });
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(health.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

    const boot = await jsonReq(baseUrl, 'GET', '/api/stores/lu-burguers/bootstrap');
    assert.equal(boot.status, 200);
    assert.equal(boot.json.categories.length, 13);
    assert.equal(boot.json.products.length, 51);
    assert.equal(boot.json.zones.length, 0, 'Public bootstrap must hide delivery zones from customers');
    assert.equal(boot.json.store.minDeliveryFee, 5);
    assert.equal(boot.json.photos.length, 3);
    assert.ok(boot.json.products.every((p) => Array.isArray(p.ingredients) && p.prepTimeMinutes > 0));
    assert.ok(boot.json.store.avgPrepMinutes > 0);
  });

  await t.test('2. Autenticação dos 3 níveis por cookie HttpOnly, senha inválida e logout', async () => {
    const bad = await jsonReq(baseUrl, 'POST', '/api/auth/login', {
      body: { email: 'admin@plataforma.com', password: 'wrong' },
    });
    assert.equal(bad.status, 401);

    const adminLogin = await jsonReq(baseUrl, 'POST', '/api/auth/login', {
      body: { email: 'admin@plataforma.com', password: testAdminPass },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.json.user.role, 'platform_admin');
    adminCookie = adminLogin.cookie;
    assert.ok(adminCookie);

    const ownerLogin = await jsonReq(baseUrl, 'POST', '/api/auth/login', {
      body: { email: 'loja@luburguers.com', password: testStorePass },
    });
    assert.equal(ownerLogin.status, 200);
    assert.equal(ownerLogin.json.user.role, 'store_owner');
    luOwnerCookie = ownerLogin.cookie;

    const ordersAfterSeed = await jsonReq(baseUrl, 'GET', '/api/stores/lu-burguers/orders', {
      cookie: luOwnerCookie,
    });
    assert.equal(ordersAfterSeed.status, 200);
    assert.ok(ordersAfterSeed.json.some((o) => o.id === 'legacy_ord_1' && o.code === '#LB-1001'));

    const c1 = await jsonReq(baseUrl, 'POST', '/api/auth/customer', {
      body: { phone: '12988881111', name: 'Ana Teste', address: 'Rua Um, 10' },
    });
    assert.equal(c1.status, 200);
    assert.equal(c1.json.user.role, 'customer');
    cust1Cookie = c1.cookie;

    const c2 = await jsonReq(baseUrl, 'POST', '/api/auth/customer', {
      body: { phone: '12977772222', name: 'Bruno Outro', address: 'Rua Dois, 20' },
    });
    assert.equal(c2.status, 200);
    cust2Cookie = c2.cookie;

    const pf = await jsonReq(baseUrl, 'PUT', '/api/auth/profile', {
      cookie: cust1Cookie,
      body: { name: 'Ana Paula Teste', defaultAddress: 'Rua Nova, 99' },
    });
    assert.equal(pf.status, 200);
    assert.equal(pf.json.user.name, 'Ana Paula Teste');

    const ownerBoot = await jsonReq(baseUrl, 'GET', '/api/stores/lu-burguers/bootstrap', {
      cookie: luOwnerCookie,
    });
    assert.equal(ownerBoot.status, 200);
    assert.equal(ownerBoot.json.zones.length, 5, 'Store owner must receive all delivery zones');

    const custBoot = await jsonReq(baseUrl, 'GET', '/api/stores/lu-burguers/bootstrap', {
      cookie: cust1Cookie,
    });
    assert.equal(custBoot.status, 200);
    assert.equal(custBoot.json.zones.length, 0, 'Customer must not receive delivery zones list');

    const temp = await jsonReq(baseUrl, 'POST', '/api/auth/customer', {
      body: { phone: '12966663333', name: 'Temp User' },
    });
    const out = await jsonReq(baseUrl, 'POST', '/api/auth/logout', { cookie: temp.cookie });
    assert.equal(out.status, 200);
    const meAfter = await jsonReq(baseUrl, 'GET', '/api/auth/me', { cookie: temp.cookie });
    assert.equal(meAfter.json.user, null);
  });

  await t.test('3. Isolamento RBAC multi-tenant entre plataforma, lojas e cliente', async () => {
    const custPlat = await jsonReq(baseUrl, 'GET', '/api/platform/overview', { cookie: cust1Cookie });
    assert.equal(custPlat.status, 403);
    const custProd = await jsonReq(baseUrl, 'POST', '/api/stores/lu-burguers/products', {
      cookie: cust1Cookie,
      body: { name: 'Hack Burger', category: 'hamburgueres', price: 1 },
    });
    assert.equal(custProd.status, 403);

    const st2Pass = 'Store2_' + crypto.randomBytes(6).toString('hex');
    const st2 = await jsonReq(baseUrl, 'POST', '/api/platform/stores', {
      cookie: adminCookie,
      body: {
        name: 'Burger Teste',
        slug: 'burger-teste',
        city: 'Taubaté - SP',
        ownerName: 'Dono 2',
        ownerEmail: 'dono2@teste.com',
        ownerPassword: st2Pass,
      },
    });
    assert.equal(st2.status, 201);
    assert.equal(st2.json.store.slug, 'burger-teste');

    const login2 = await jsonReq(baseUrl, 'POST', '/api/auth/login', {
      body: { email: 'dono2@teste.com', password: st2Pass },
    });
    assert.equal(login2.status, 200);
    store2OwnerCookie = login2.cookie;

    const crossProd = await jsonReq(baseUrl, 'POST', '/api/stores/burger-teste/products', {
      cookie: luOwnerCookie,
      body: { name: 'Invasão', category: 'lanches', price: 10 },
    });
    assert.equal(crossProd.status, 403);

    const crossZone = await jsonReq(baseUrl, 'POST', '/api/stores/burger-teste/zones', {
      cookie: luOwnerCookie,
      body: { name: 'Invasão', fee: 1 },
    });
    assert.equal(crossZone.status, 403);

    const ownProd = await jsonReq(baseUrl, 'POST', '/api/stores/burger-teste/products', {
      cookie: store2OwnerCookie,
      body: { name: 'Clássico Taubaté', category: 'lanches', price: 29, prepTimeMinutes: 14 },
    });
    assert.equal(ownProd.status, 201);
  });

  await t.test('4. CRUD de produto, tempo médio automático, regiões de frete e upload seguro', async () => {
    const bootBefore = await jsonReq(baseUrl, 'GET', '/api/stores/lu-burguers/bootstrap');
    const avgBefore = bootBefore.json.store.avgPrepMinutes;

    const prod = await jsonReq(baseUrl, 'POST', '/api/stores/lu-burguers/products', {
      cookie: luOwnerCookie,
      body: {
        name: 'X Especial Turbo',
        category: 'hamburgueres',
        price: 55,
        prepTimeMinutes: 120,
        ingredients: ['Pão brioche', 'Blend 180g', 'Cebola roxa', 'Queijo cheddar'],
        description: 'Teste de tempo médio',
      },
    });
    assert.equal(prod.status, 201);
    createdProdId = prod.json.id;
    assert.deepEqual(prod.json.ingredients, [
      'Pão brioche',
      'Blend 180g',
      'Cebola roxa',
      'Queijo cheddar',
    ]);

    const bootAfter = await jsonReq(baseUrl, 'GET', '/api/stores/lu-burguers/bootstrap');
    assert.ok(bootAfter.json.store.avgPrepMinutes > avgBefore);

    const paused = await jsonReq(
      baseUrl,
      'PATCH',
      `/api/stores/lu-burguers/products/${createdProdId}`,
      { cookie: luOwnerCookie, body: { available: false } }
    );
    assert.equal(paused.status, 200);
    assert.equal(paused.json.available, false);

    const z = await jsonReq(baseUrl, 'POST', '/api/stores/lu-burguers/zones', {
      cookie: luOwnerCookie,
      body: { name: 'Bairro Teste', neighborhoods: 'Vila Nova', fee: 11.5, extraMinutes: 20 },
    });
    assert.equal(z.status, 201);
    assert.equal(z.json.fee, 11.5);

    const up = await jsonReq(baseUrl, 'POST', '/api/stores/lu-burguers/uploads', {
      cookie: luOwnerCookie,
      body: { dataUrl: VALID_PNG_DATA_URL },
    });
    assert.equal(up.status, 201);
    assert.match(up.json.url, /^uploads\/img_.*\.png$/);
    uploadedUrl = up.json.url;

    const imgRes = await fetch(`${baseUrl}/${uploadedUrl}`);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/png');

    const gal = await jsonReq(baseUrl, 'POST', '/api/stores/lu-burguers/photos', {
      cookie: luOwnerCookie,
      body: { url: uploadedUrl, caption: 'Foto teste' },
    });
    assert.equal(gal.status, 201);
    const delGal = await jsonReq(
      baseUrl,
      'DELETE',
      `/api/stores/lu-burguers/photos/${gal.json.id}`,
      { cookie: luOwnerCookie }
    );
    assert.equal(delGal.status, 200);

    const badUp = await jsonReq(baseUrl, 'POST', '/api/stores/lu-burguers/uploads', {
      cookie: luOwnerCookie,
      body: { dataUrl: 'data:image/png;base64,' + Buffer.from('not-a-png-at-all').toString('base64') },
    });
    assert.equal(badUp.status, 400);

    const svgUp = await jsonReq(baseUrl, 'POST', '/api/stores/lu-burguers/uploads', {
      cookie: luOwnerCookie,
      body: { dataUrl: 'data:image/svg+xml;base64,' + Buffer.from('<svg></svg>').toString('base64') },
    });
    assert.equal(svgUp.status, 400);

    const trav = await fetch(`${baseUrl}/uploads/..%2Ftest.db`);
    assert.equal(trav.status, 403);
    const travImg = await fetch(`${baseUrl}/img/..%2Fserver.js`);
    assert.equal(travImg.status, 403);
  });

  await t.test('5. Pedido com frete regional, ingredientes removidos e edição pelo cliente', async () => {
    const soldOutTry = await jsonReq(baseUrl, 'POST', '/api/stores/lu-burguers/orders', {
      cookie: cust1Cookie,
      body: {
        customer: { name: 'Ana Paula Teste', phone: '12988881111' },
        deliveryMode: 'entrega',
        deliveryZoneId: 'centro',
        address: 'Rua Nova, 99',
        paymentMethod: 'pix',
        items: [{ id: createdProdId, qty: 1 }],
      },
    });
    assert.equal(soldOutTry.status, 400);

    const ord = await jsonReq(baseUrl, 'POST', '/api/stores/lu-burguers/orders', {
      cookie: cust1Cookie,
      body: {
        customer: { name: 'Ana Paula Teste', phone: '12988881111' },
        deliveryMode: 'entrega',
        deliveryZoneId: 'moreira-cesar',
        address: 'Av. Principal, 500',
        paymentMethod: 'pix',
        items: [
          {
            id: 'x-bacon',
            qty: 2,
            extraIds: ['queijo-extra'],
            removedIngredients: ['Tomate'],
            notes: 'Bem passado',
          },
        ],
      },
    });
    assert.equal(ord.status, 201);
    createdOrderId = ord.json.id;
    assert.equal(ord.json.subtotal, 74);
    assert.equal(ord.json.deliveryFee, 12);
    assert.equal(ord.json.total, 86);
    assert.equal(ord.json.deliveryZoneName, 'Moreira César');
    assert.deepEqual(ord.json.items[0].removedIngredients, ['Tomate']);
    assert.match(ord.json.whatsapp.storeText, /Sem Tomate/);
    assert.match(ord.json.whatsapp.storeText, /Moreira César/);

    // Enforce store pricing based on CEP/address even if client spoofs a cheaper deliveryZoneId
    const spoofed = await jsonReq(baseUrl, 'POST', '/api/stores/lu-burguers/orders', {
      cookie: cust1Cookie,
      body: {
        customer: { name: 'Ana Paula Teste', phone: '12988881111' },
        deliveryMode: 'entrega',
        deliveryZoneId: 'centro',
        cep: '12440-010',
        address: 'Av. das Palmeiras, 120 - Moreira César',
        paymentMethod: 'pix',
        items: [{ id: 'x-bacon', qty: 1 }],
      },
    });
    assert.equal(spoofed.status, 201);
    assert.equal(spoofed.json.deliveryZoneName, 'Moreira César');
    assert.equal(spoofed.json.deliveryFee, 12);

    const otherRead = await jsonReq(
      baseUrl,
      'GET',
      `/api/stores/lu-burguers/orders/${createdOrderId}`,
      { cookie: cust2Cookie }
    );
    assert.equal(otherRead.status, 403);
    const otherEdit = await jsonReq(
      baseUrl,
      'PUT',
      `/api/stores/lu-burguers/orders/${createdOrderId}`,
      { cookie: cust2Cookie, body: { deliveryMode: 'retirada' } }
    );
    assert.equal(otherEdit.status, 403);

    const edited = await jsonReq(
      baseUrl,
      'PUT',
      `/api/stores/lu-burguers/orders/${createdOrderId}`,
      {
        cookie: cust1Cookie,
        body: {
          deliveryMode: 'retirada',
          paymentMethod: 'cartao',
          items: [
            {
              id: 'x-bacon',
              qty: 1,
              extraIds: ['queijo-extra'],
              removedIngredients: ['Tomate', 'Alface'],
            },
          ],
        },
      }
    );
    assert.equal(edited.status, 200);
    assert.equal(edited.json.subtotal, 37);
    assert.equal(edited.json.deliveryFee, 0);
    assert.equal(edited.json.total, 37);
    assert.ok(edited.json.history.some((h) => /editado pelo cliente/i.test(h.note)));

    const adv = await jsonReq(
      baseUrl,
      'PATCH',
      `/api/stores/lu-burguers/orders/${createdOrderId}`,
      { cookie: luOwnerCookie, body: { status: 'preparando', etaMinutes: '25' } }
    );
    assert.equal(adv.status, 200);
    assert.equal(adv.json.status, 'preparando');

    const locked = await jsonReq(
      baseUrl,
      'PUT',
      `/api/stores/lu-burguers/orders/${createdOrderId}`,
      { cookie: cust1Cookie, body: { deliveryMode: 'entrega', address: 'Rua X, 123', deliveryZoneId: 'centro' } }
    );
    assert.equal(locked.status, 409);
  });

  await t.test('6. Chat bidirecional cliente <-> loja com isolamento', async () => {
    const send1 = await jsonReq(baseUrl, 'POST', '/api/stores/lu-burguers/messages', {
      cookie: cust1Cookie,
      body: { body: 'Olá, meu pedido pode ir com sachês extras?', orderId: createdOrderId },
    });
    assert.equal(send1.status, 201);

    const snoop = await jsonReq(
      baseUrl,
      'GET',
      '/api/stores/lu-burguers/messages?phone=12988881111',
      { cookie: cust2Cookie }
    );
    assert.equal(snoop.status, 403);

    const threads = await jsonReq(baseUrl, 'GET', '/api/stores/lu-burguers/messages', {
      cookie: luOwnerCookie,
    });
    assert.equal(threads.status, 200);
    assert.equal(threads.json.unreadCount, 1);
    assert.equal(threads.json.threads[0].customerPhone, '12988881111');

    await jsonReq(baseUrl, 'POST', '/api/stores/lu-burguers/messages/read', {
      cookie: luOwnerCookie,
      body: { customerPhone: '12988881111' },
    });
    const reply = await jsonReq(baseUrl, 'POST', '/api/stores/lu-burguers/messages', {
      cookie: luOwnerCookie,
      body: { customerPhone: '12988881111', customerName: 'Ana Paula Teste', body: 'Claro! Mandaremos ketchup e maionese.' },
    });
    assert.equal(reply.status, 201);

    const cMsgs = await jsonReq(baseUrl, 'GET', '/api/stores/lu-burguers/messages', {
      cookie: cust1Cookie,
    });
    assert.equal(cMsgs.status, 200);
    assert.equal(cMsgs.json.messages.length, 2);
    assert.equal(cMsgs.json.unreadCount, 1);
  });

  await t.test('7. Regressão: horário pós-meia-noite e URLs seguras', () => {
    const overnightCfg = {
      statusMode: 'auto',
      hours: [
        { day: 'Segunda', open: '18:00', close: '01:00', closed: false },
        { day: 'Terça', open: '18:00', close: '01:00', closed: false },
        { day: 'Quarta', open: '18:00', close: '01:00', closed: false },
        { day: 'Quinta', open: '18:00', close: '01:00', closed: false },
        { day: 'Sexta', open: '18:00', close: '02:00', closed: false },
        { day: 'Sábado', open: '18:00', close: '02:00', closed: false },
        { day: 'Domingo', open: '18:00', close: '23:00', closed: false },
      ],
    };
    const satEarly = new Date(2026, 11, 26, 0, 30, 0);
    assert.equal(M.isStoreOpenAt(overnightCfg, satEarly), true);
    const monNoon = new Date(2026, 11, 28, 12, 0, 0);
    assert.equal(M.isStoreOpenAt(overnightCfg, monNoon), false);

    assert.equal(M.isSafeImageUrl('javascript:alert(1)'), false);
    assert.equal(M.isSafeImageUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
    assert.equal(M.isSafeImageUrl('img/salao.jpg'), true);
    assert.equal(M.isSafeImageUrl('uploads/img_123.png'), true);
  });

  await t.test('8. Alternância de teste entre Usuário (cliente) e Loja', async () => {
    const asUser = await jsonReq(baseUrl, 'POST', '/api/auth/demo', {
      body: { role: 'customer', storeSlug: 'lu-burguers' },
    });
    assert.equal(asUser.status, 200);
    assert.equal(asUser.json.user.role, 'customer');
    const userCookie = asUser.cookie;
    assert.ok(userCookie);

    const meUser = await jsonReq(baseUrl, 'GET', '/api/auth/me', { cookie: userCookie });
    assert.equal(meUser.status, 200);
    assert.equal(meUser.json.user.role, 'customer');
    assert.equal(meUser.json.demoEnabled, true);

    // Switch to store_owner passing previous cookie so old session gets revoked
    const asStore = await jsonReq(baseUrl, 'POST', '/api/auth/demo', {
      cookie: userCookie,
      body: { role: 'store_owner', storeSlug: 'lu-burguers' },
    });
    assert.equal(asStore.status, 200);
    assert.equal(asStore.json.user.role, 'store_owner');
    const storeCookie = asStore.cookie;
    assert.ok(storeCookie);

    // Old customer cookie must be revoked
    const oldMe = await jsonReq(baseUrl, 'GET', '/api/auth/me', { cookie: userCookie });
    assert.equal(oldMe.json.user, null);

    // New store_owner session can access store orders
    const orders = await jsonReq(baseUrl, 'GET', '/api/stores/lu-burguers/orders', {
      cookie: storeCookie,
    });
    assert.equal(orders.status, 200);
    assert.ok(Array.isArray(orders.json));
  });

  await t.test('9. Consulta de CEP pelo BFF, cache e detecção automática de região', async () => {
    const cepTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lu-cep-test-'));
    const calls = [];
    const mockLookup = async (cleanCep) => {
      calls.push(cleanCep);
      if (cleanCep === '12400010') {
        return {
          cep: '12400-010',
          street: 'Praça Monsenhor Marcondes',
          neighborhood: 'Centro',
          city: 'Pindamonhangaba',
          state: 'SP',
          complement: '',
        };
      }
      if (cleanCep === '12440010') {
        return {
          cep: '12440-010',
          street: 'Avenida das Palmeiras',
          neighborhood: 'Loteamento São Vicente de Paulo',
          city: 'Pindamonhangaba',
          state: 'SP',
          complement: '',
        };
      }
      return null;
    };
    const cepApp = createApp({
      dbPath: path.join(cepTmp, 'cep.db'),
      uploadsDir: path.join(cepTmp, 'uploads'),
      legacyOrdersPath: null,
      sessionSecret: testSecret,
      rateLimitDisabled: true,
      cepLookup: mockLookup,
    });
    await new Promise((resolve) => cepApp.server.listen(0, '127.0.0.1', resolve));
    const cepBase = `http://127.0.0.1:${cepApp.server.address().port}`;
    try {
      const ok1 = await jsonReq(cepBase, 'GET', '/api/cep/12400-010');
      assert.equal(ok1.status, 200);
      assert.equal(ok1.json.cep, '12400-010');
      assert.equal(ok1.json.neighborhood, 'Centro');
      assert.equal(ok1.json.city, 'Pindamonhangaba');
      assert.equal(ok1.json.state, 'SP');
      assert.match(ok1.json.formatted, /Praça Monsenhor Marcondes/);
      assert.equal(calls.length, 1);

      // Second lookup must hit cache
      const ok2 = await jsonReq(cepBase, 'GET', '/api/cep/12400010');
      assert.equal(ok2.status, 200);
      assert.equal(ok2.json.cep, '12400-010');
      assert.equal(calls.length, 1, 'Repeated CEP lookup should be served from cache');

      const okMc = await jsonReq(cepBase, 'GET', '/api/cep/12440-010?store=lu-burguers');
      assert.equal(okMc.status, 200);
      assert.equal(okMc.json.deliveryZone?.id, 'moreira-cesar');
      assert.equal(okMc.json.deliveryZone?.fee, 12);
      assert.equal(okMc.json.zones, undefined);

      // Delivery quote endpoint returns only single matched zone or null
      const quoteSantana = await jsonReq(cepBase, 'POST', '/api/stores/lu-burguers/delivery-quote', {
        body: { address: 'Rua Teste, 50 - Santana' },
      });
      assert.equal(quoteSantana.status, 200);
      assert.equal(quoteSantana.json.deliveryZone?.name, 'Santana / Bosque');
      assert.equal(quoteSantana.json.deliveryZone?.fee, 7);
      assert.equal(quoteSantana.json.deliveryZone?.neighborhoods, undefined);

      const quoteEmpty = await jsonReq(cepBase, 'POST', '/api/stores/lu-burguers/delivery-quote', {
        body: { address: '' },
      });
      assert.equal(quoteEmpty.status, 200);
      assert.equal(quoteEmpty.json.deliveryZone, null);

      // Invalid formats rejected with 400
      for (const bad of ['12345', 'abcdefgh', '12400-01a']) {
        const r = await jsonReq(cepBase, 'GET', `/api/cep/${bad}`);
        assert.equal(r.status, 400, `Expected 400 for invalid CEP: ${bad}`);
      }

      // Unknown valid CEP returns 404
      const missing = await jsonReq(cepBase, 'GET', '/api/cep/99999-999');
      assert.equal(missing.status, 404);

      // Verify matchDeliveryZoneByAddress for Centro and Moreira César
      const zCentro = M.matchDeliveryZoneByAddress(M.DEFAULT_DELIVERY_ZONES, ok1.json);
      assert.equal(zCentro?.id, 'centro');
      const zMc = M.matchDeliveryZoneByAddress(M.DEFAULT_DELIVERY_ZONES, okMc.json);
      assert.equal(zMc?.id, 'moreira-cesar');

      // Verify composeAddressFromCep includes number and complement cleanly
      const composed = M.composeAddressFromCep(ok1.json, '120', 'Apto 4');
      assert.equal(
        composed,
        'Praça Monsenhor Marcondes, 120 (Apto 4) - Centro, Pindamonhangaba - SP (CEP 12400-010)'
      );
    } finally {
      await new Promise((resolve) => cepApp.server.close(resolve));
      cepApp.repo.close();
      fs.rmSync(cepTmp, { recursive: true, force: true });
    }
  });

  await t.test('10. Clientes com busca, filtro por data e Análise & Ganhos', async () => {
    const custBlocked = await jsonReq(baseUrl, 'GET', '/api/stores/lu-burguers/customers?q=Ana', {
      cookie: cust1Cookie,
    });
    assert.equal(custBlocked.status, 403);

    const custSearch = await jsonReq(baseUrl, 'GET', '/api/stores/lu-burguers/customers?q=Ana', {
      cookie: luOwnerCookie,
    });
    assert.equal(custSearch.status, 200);
    assert.ok(custSearch.json.length >= 1);
    assert.ok(custSearch.json[0].orderCount >= 1);
    assert.equal(typeof custSearch.json[0].completedCount, 'number');
    assert.equal(typeof custSearch.json[0].lastOrderCode, 'string');
    assert.equal(typeof custSearch.json[0].totalSpent, 'number');

    const analyticsBlocked = await jsonReq(baseUrl, 'GET', '/api/stores/lu-burguers/analytics', {
      cookie: cust1Cookie,
    });
    assert.equal(analyticsBlocked.status, 403);

    const todayIso = new Date().toISOString().slice(0, 10);
    const analytics = await jsonReq(
      baseUrl,
      'GET',
      `/api/stores/lu-burguers/analytics?from=2026-01-01&to=${todayIso}`,
      { cookie: luOwnerCookie }
    );
    assert.equal(analytics.status, 200);
    assert.ok(analytics.json.totalOrders >= 2);
    assert.ok(analytics.json.revenue > 0);
    assert.equal(typeof analytics.json.deliveryFees, 'number');
    assert.equal(typeof analytics.json.averageTicket, 'number');
    assert.ok(Array.isArray(analytics.json.byPayment));
    assert.ok(Array.isArray(analytics.json.byDeliveryMode));
    assert.ok(Array.isArray(analytics.json.topItems));
    assert.ok(Array.isArray(analytics.json.daily));

    const rangedOrders = await jsonReq(
      baseUrl,
      'GET',
      `/api/stores/lu-burguers/orders?from=2026-01-01&to=${todayIso}`,
      { cookie: luOwnerCookie }
    );
    assert.equal(rangedOrders.status, 200);
    assert.ok(rangedOrders.json.length >= 2);
  });

  await t.test('11. Adaptador Netlify Functions BFF e build isolado dist/', async () => {
    const { createNetlifyHandler } = require('../netlify/functions/api.js');
    const { buildNetlifyDist } = require('../scripts/build-netlify.js');

    // Configured handler backed by local test repo
    const fnHandler = createNetlifyHandler({
      repo,
      storageMode: 'local',
      uploadsDir,
      rateLimitDisabled: true,
    });

    const healthRes = await fnHandler({
      httpMethod: 'GET',
      path: '/.netlify/functions/api/api/health',
      headers: { host: 'example.netlify.app' },
    });
    assert.equal(healthRes.statusCode, 200);
    assert.deepEqual(JSON.parse(healthRes.body), { ok: true });

    const loginRes = await fnHandler({
      httpMethod: 'POST',
      path: '/.netlify/functions/api/api/auth/login',
      headers: {
        host: 'example.netlify.app',
        'content-type': 'application/json',
        'x-requested-with': 'XMLHttpRequest',
        'x-forwarded-proto': 'https',
      },
      body: JSON.stringify({ email: 'loja@luburguers.com', password: testStorePass }),
    });
    assert.equal(loginRes.statusCode, 200);
    const loginBody = JSON.parse(loginRes.body);
    assert.equal(loginBody.token, undefined);
    const setCookies =
      loginRes.multiValueHeaders?.['Set-Cookie'] ||
      (loginRes.headers?.['Set-Cookie'] ? [loginRes.headers['Set-Cookie']] : []);
    assert.ok(setCookies.length > 0, 'Login response must include Set-Cookie');
    assert.ok(setCookies[0].includes('HttpOnly'));
    assert.ok(setCookies[0].includes('SameSite=Strict'));
    const cookiePair = setCookies[0].split(';')[0];

    const analyticsRes = await fnHandler({
      httpMethod: 'GET',
      path: '/.netlify/functions/api/api/stores/lu-burguers/analytics',
      headers: {
        host: 'example.netlify.app',
        cookie: cookiePair,
      },
    });
    assert.equal(analyticsRes.statusCode, 200);
    assert.ok(JSON.parse(analyticsRes.body).totalOrders >= 2);

    const imgRes = await fnHandler({
      httpMethod: 'GET',
      path: `/.netlify/functions/api/${uploadedUrl}`,
      headers: { host: 'example.netlify.app' },
    });
    assert.equal(imgRes.statusCode, 200);
    assert.equal(imgRes.isBase64Encoded, true);
    assert.equal(imgRes.headers['Content-Type'], 'image/png');
    const decoded = Buffer.from(imgRes.body, 'base64');
    assert.equal(decoded[0], 0x89);
    assert.equal(decoded[1], 0x50);
    assert.equal(decoded[2], 0x4e);
    assert.equal(decoded[3], 0x47);

    // Unconfigured Supabase falls back cleanly with 503 and zero leak
    const unconfHandler = createNetlifyHandler({ supabaseConfigured: false });
    const unconfHealth = await unconfHandler({
      httpMethod: 'GET',
      path: '/api/health',
      headers: { host: 'example.netlify.app' },
    });
    assert.equal(unconfHealth.statusCode, 503);
    assert.deepEqual(JSON.parse(unconfHealth.body), { ok: false });

    // Isolated dist/ build contains strictly public frontend assets
    const { packageNetlifyBundle } = require('../scripts/package-netlify.js');
    const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'lu-netlify-dist-'));
    const tmpBundle = fs.mkdtempSync(path.join(os.tmpdir(), 'lu-netlify-bundle-'));
    try {
      buildNetlifyDist(tmpDist);
      for (const pub of [
        'index.html',
        'styles.css',
        'app.js',
        'menu-data.js',
        'store-client.js',
        '404.html',
        '_headers',
        path.join('img', 'burger_solo.png'),
      ]) {
        assert.ok(fs.existsSync(path.join(tmpDist, pub)), `Missing public asset in dist: ${pub}`);
      }
      const headersTxt = fs.readFileSync(path.join(tmpDist, '_headers'), 'utf8');
      assert.ok(headersTxt.includes('Content-Security-Policy:'));
      assert.ok(headersTxt.includes('X-Content-Type-Options: nosniff'));
      for (const priv of [
        'server.js',
        'db.js',
        'supabase-db.js',
        'supabase-client.js',
        'security.js',
        'package.json',
        '.env.local',
      ]) {
        assert.equal(fs.existsSync(path.join(tmpDist, priv)), false, `Private file leaked into dist: ${priv}`);
      }

      // Self-contained full-stack Netlify deploy bundle
      packageNetlifyBundle(tmpBundle);
      for (const expected of [
        'netlify.toml',
        'package.json',
        'package-lock.json',
        '.env.example',
        'server.js',
        'supabase-db.js',
        'supabase-client.js',
        path.join('scripts', 'build-netlify.js'),
        path.join('netlify', 'functions', 'api.js'),
        path.join('dist', 'index.html'),
        path.join('dist', '_headers'),
        path.join('dist', '404.html'),
        path.join('dist', 'img', 'burger_solo.png'),
      ]) {
        assert.ok(fs.existsSync(path.join(tmpBundle, expected)), `Missing file in netlify-deploy bundle: ${expected}`);
      }
      for (const forbidden of ['.env.local', '.env', 'data', 'node_modules', '.git', 'tests']) {
        assert.equal(fs.existsSync(path.join(tmpBundle, forbidden)), false, `Forbidden entry leaked into netlify-deploy: ${forbidden}`);
      }
    } finally {
      fs.rmSync(tmpDist, { recursive: true, force: true });
      fs.rmSync(tmpBundle, { recursive: true, force: true });
    }
  });
});
