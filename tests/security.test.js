const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const { createApp } = require('../server.js');

async function rawReq(baseUrl, method, urlPath, { body, headers = {} } = {}) {
  const reqHeaders = { ...headers };
  let payload;
  if (body !== undefined) {
    if (typeof body === 'string') {
      payload = body;
    } else {
      payload = JSON.stringify(body);
    }
    if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: reqHeaders,
    body: payload,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

test('OWASP Security & Zero-Exposure Audit Suite', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lu-sec-test-'));
  const dbPath = path.join(tmpDir, 'sec.db');
  const uploadsDir = path.join(tmpDir, 'uploads');

  const prevAdminPass = process.env.PLATFORM_ADMIN_PASSWORD;
  const prevStorePass = process.env.DEFAULT_STORE_PASSWORD;
  const prevSecret = process.env.SESSION_SECRET;
  const testAdminPass = 'SecTestAdmin_' + crypto.randomBytes(6).toString('hex');
  const testStorePass = 'SecTestStore_' + crypto.randomBytes(6).toString('hex');
  const testSecret = crypto.randomBytes(32).toString('hex');

  process.env.PLATFORM_ADMIN_PASSWORD = testAdminPass;
  process.env.DEFAULT_STORE_PASSWORD = testStorePass;
  process.env.SESSION_SECRET = testSecret;

  const { server, repo } = createApp({
    dbPath,
    uploadsDir,
    legacyOrdersPath: null,
    engine: 'sqlite',
    sessionSecret: testSecret,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (repo && typeof repo.close === 'function') repo.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevAdminPass === undefined) delete process.env.PLATFORM_ADMIN_PASSWORD;
    else process.env.PLATFORM_ADMIN_PASSWORD = prevAdminPass;
    if (prevStorePass === undefined) delete process.env.DEFAULT_STORE_PASSWORD;
    else process.env.DEFAULT_STORE_PASSWORD = prevStorePass;
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
  });

  await t.test('test_security_headers_present', async () => {
    const rHome = await rawReq(baseUrl, 'GET', '/');
    const rApi = await rawReq(baseUrl, 'GET', '/api/health');

    for (const r of [rHome, rApi]) {
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
      assert.equal(r.headers.get('x-xss-protection'), '1; mode=block');
      assert.equal(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.ok(r.headers.get('permissions-policy')?.includes('camera=()'));
      assert.equal(r.headers.get('cross-origin-opener-policy'), 'same-origin');
      assert.equal(r.headers.get('cross-origin-resource-policy'), 'same-origin');
      const csp = r.headers.get('content-security-policy') || '';
      assert.ok(csp.includes("default-src 'self'"), 'CSP missing default-src self');
      assert.ok(csp.includes("script-src 'self'"), 'CSP missing script-src self');
      assert.ok(csp.includes("connect-src 'self'"), 'CSP missing connect-src self');
      assert.ok(csp.includes("object-src 'none'"), 'CSP missing object-src none');
    }
  });

  await t.test('test_no_api_or_engine_disclosure', async () => {
    const health = await rawReq(baseUrl, 'GET', '/api/health');
    assert.equal(health.status, 200);
    assert.deepEqual(health.json, { ok: true }, '/api/health must not disclose engine/version/URLs');

    const publicAssets = ['/', '/app.js', '/store-client.js', '/menu-data.js', '/styles.css'];
    const forbiddenPatterns = [
      /supabase\.co/i,
      /sb_publishable_[A-Za-z0-9_-]+/,
      /sb_secret_[A-Za-z0-9_-]+/,
      /service_role/i,
      /admin123/,
      /loja123/,
      /demoPassword/,
      /auth-hint/,
      /SQLite conectado/i,
      /Modo GitHub Pages/i,
      /lu_platform_token_v2/,
      /viacep\.com\.br/i,
      /brasilapi\.com\.br/i,
    ];

    for (const asset of publicAssets) {
      const r = await rawReq(baseUrl, 'GET', asset);
      assert.equal(r.status, 200, `${asset} should load`);
      for (const pat of forbiddenPatterns) {
        assert.equal(pat.test(r.text), false, `${asset} leaked forbidden pattern: ${pat}`);
      }
    }

    const privatePaths = [
      '/.env',
      '/.env.local',
      '/.env.example',
      '/app-handler.js',
      '/server.js',
      '/db.js',
      '/security.js',
      '/env.js',
      '/supabase-client.js',
      '/supabase-db.js',
      '/package.json',
      '/package-lock.json',
      '/data/platform.db',
      '/supabase/migrations/001_initial_schema.sql',
    ];
    for (const priv of privatePaths) {
      const r = await rawReq(baseUrl, 'GET', priv);
      assert.equal(r.status, 404, `Private file must not be served: ${priv}`);
    }
  });

  await t.test('test_cors_strict_policy', async () => {
    const evilOrigin = await rawReq(baseUrl, 'OPTIONS', '/api/stores', {
      headers: {
        Origin: 'https://evil.example',
        'Access-Control-Request-Method': 'GET',
      },
    });
    assert.equal(evilOrigin.status, 403, 'Unauthorized CORS origin must be rejected');
    assert.equal(evilOrigin.headers.get('access-control-allow-origin'), null);

    const apiRes = await rawReq(baseUrl, 'GET', '/api/stores', {
      headers: { Origin: 'https://evil.example' },
    });
    assert.notEqual(apiRes.headers.get('access-control-allow-origin'), '*');
    assert.equal(apiRes.headers.get('access-control-allow-origin'), null);

    // Public bootstrap must never expose store delivery zone pricing table
    const pubBoot = await rawReq(baseUrl, 'GET', '/api/stores/lu-burguers/bootstrap');
    assert.equal(pubBoot.status, 200);
    assert.deepEqual(pubBoot.json.zones, []);

    const custAuth = await rawReq(baseUrl, 'POST', '/api/auth/customer', {
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      body: { phone: '12988887777', name: 'Cliente Seguranca' },
    });
    assert.equal(custAuth.status, 200);
    const custCookie = (custAuth.headers.get('set-cookie') || '').split(';')[0];
    const custBoot = await rawReq(baseUrl, 'GET', '/api/stores/lu-burguers/bootstrap', {
      headers: { Cookie: custCookie },
    });
    assert.equal(custBoot.status, 200);
    assert.deepEqual(custBoot.json.zones, []);
  });

  await t.test('test_hmac_anti_tampering_and_httponly_cookie', async () => {
    const login = await rawReq(baseUrl, 'POST', '/api/auth/login', {
      body: { email: 'loja@luburguers.com', password: testStorePass },
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    assert.equal(login.status, 200);
    const setCookie = login.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('HttpOnly'), 'Session cookie must be HttpOnly');
    assert.ok(setCookie.includes('SameSite=Strict'), 'Session cookie must be SameSite=Strict');
    assert.ok(setCookie.includes('Path=/'), 'Session cookie must specify Path=/');
    assert.equal(login.json.token, undefined, 'Session token must not be leaked in JSON body');

    const cookiePair = setCookie.split(';')[0];

    // Mutating request via cookie WITHOUT CSRF header must be blocked
    const noCsrf = await rawReq(baseUrl, 'PUT', '/api/stores/lu-burguers/config', {
      headers: { Cookie: cookiePair },
      body: { subtitle: 'CSRF attempt' },
    });
    assert.equal(noCsrf.status, 403, 'Cookie-authenticated write without X-Requested-With must return 403');

    // Mutating request via cookie WITH external Origin must be blocked
    const badOrigin = await rawReq(baseUrl, 'PUT', '/api/stores/lu-burguers/config', {
      headers: {
        Cookie: cookiePair,
        'X-Requested-With': 'XMLHttpRequest',
        Origin: 'https://evil.example',
      },
      body: { subtitle: 'CSRF origin attempt' },
    });
    assert.equal(badOrigin.status, 403, 'Cookie-authenticated write from foreign Origin must return 403');

    // Tampered HMAC bearer tokens must be rejected
    for (const forged of [
      'invalid-token',
      'eyJ1aWQiOiJhZG1pbiJ9.0000000000000000000000000000000000000000000000000000000000000000',
      'a.b.c',
    ]) {
      const r = await rawReq(baseUrl, 'GET', '/api/platform/overview', {
        headers: { Authorization: `Bearer ${forged}` },
      });
      assert.equal(r.status, 401, `Forged token must be rejected: ${forged}`);
    }

    // Valid cookie session works cleanly with CSRF header
    const validMe = await rawReq(baseUrl, 'GET', '/api/auth/me', {
      headers: { Cookie: cookiePair },
    });
    assert.equal(validMe.status, 200);
    assert.equal(validMe.json.user.role, 'store_owner');

    // Logout clears cookie
    const logoutRes = await rawReq(baseUrl, 'POST', '/api/auth/logout', {
      headers: { Cookie: cookiePair, 'X-Requested-With': 'XMLHttpRequest' },
    });
    assert.equal(logoutRes.status, 200);
    const clearCookie = logoutRes.headers.get('set-cookie') || '';
    assert.ok(/Max-Age=0/i.test(clearCookie), 'Logout must expire session cookie');
  });

  await t.test('test_input_validation_bounds_and_prototype_pollution', async () => {
    // Prototype pollution attempt
    const protoRes = await rawReq(baseUrl, 'POST', '/api/auth/customer', {
      body: '{"phone":"12999991111","name":"Test","__proto__":{"polluted":true}}',
    });
    assert.ok([400, 403].includes(protoRes.status), 'Prototype pollution key must be rejected');
    assert.equal(({}).polluted, undefined);

    // Oversized string payload
    const hugeName = 'A'.repeat(500);
    const oversized = await rawReq(baseUrl, 'POST', '/api/auth/customer', {
      body: { phone: '12999991111', name: hugeName },
    });
    assert.equal(oversized.status, 400, 'Oversized name field must be rejected');

    // Null byte control character
    const nullByte = await rawReq(baseUrl, 'POST', '/api/auth/customer', {
      body: { phone: '12999991111', name: 'Bad\x00Name' },
    });
    assert.equal(nullByte.status, 400, 'Null byte must be rejected');

    // Path traversal on static and API params
    for (const badPath of [
      '/img/..%2Fserver.js',
      '/uploads/..%2Fplatform.db',
      '/api/stores/..%2Fetc/bootstrap',
      '/api/stores/lu-burguers/products/..%2Fsecret',
    ]) {
      const r = await rawReq(baseUrl, 'GET', badPath);
      assert.ok([400, 401, 403, 404].includes(r.status), `Traversal must be rejected: ${badPath}`);
    }

    // Strict CEP param validation prevents SSRF/path traversal
    for (const badCepPath of [
      '/api/cep/..%2Fetc',
      '/api/cep/12345',
      '/api/cep/abcdefgh',
    ]) {
      const r = await rawReq(baseUrl, 'GET', badCepPath);
      assert.equal(r.status, 400, `Invalid CEP param must return 400: ${badCepPath}`);
    }
  });

  await t.test('test_rate_limiting_enforced', async () => {
    let saw429 = false;
    let retryAfter = null;
    for (let i = 0; i < 18; i++) {
      const r = await rawReq(baseUrl, 'POST', '/api/auth/login', {
        body: { email: 'admin@plataforma.com', password: 'wrong-password' },
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (r.status === 429) {
        saw429 = true;
        retryAfter = r.headers.get('retry-after');
        break;
      }
    }
    assert.equal(saw429, true, 'Rapid login attempts must trigger HTTP 429');
    assert.ok(retryAfter && Number(retryAfter) > 0, '429 must include positive Retry-After header');
  });

  await t.test('test_secrets_repo_and_rls_safety', async () => {
    const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
    assert.ok(gitignore.includes('.env'), '.gitignore must ignore .env');
    assert.ok(gitignore.includes('.env.*'), '.gitignore must ignore .env.*');
    assert.ok(gitignore.includes('data/'), '.gitignore must ignore data/');

    const dockerignorePath = path.join(ROOT, '.dockerignore');
    assert.ok(fs.existsSync(dockerignorePath), '.dockerignore must exist');
    const dockerignore = fs.readFileSync(dockerignorePath, 'utf8');
    assert.ok(dockerignore.includes('.env'), '.dockerignore must ignore .env');
    assert.ok(dockerignore.includes('data/'), '.dockerignore must ignore data/');

    const envExamplePath = path.join(ROOT, '.env.example');
    assert.ok(fs.existsSync(envExamplePath), '.env.example must exist');
    const envExample = fs.readFileSync(envExamplePath, 'utf8');
    assert.equal(/sb_publishable_[A-Za-z0-9_-]{12,}/.test(envExample), false);
    assert.equal(/sb_secret_[A-Za-z0-9_-]{12,}/.test(envExample), false);
    assert.equal(/qhadsyigupjjgwscrkcm/.test(envExample), false);

    // Ensure no tracked code file contains real Supabase credentials or weak fallback passwords
    const sourceFiles = [
      'app.js',
      'store-client.js',
      'menu-data.js',
      'app-handler.js',
      'db.js',
      'server.js',
      'security.js',
      'env.js',
      'supabase-client.js',
      'supabase-db.js',
      'index.html',
      'README.md',
    ];
    for (const file of sourceFiles) {
      const p = path.join(ROOT, file);
      assert.ok(fs.existsSync(p), `Missing expected file: ${file}`);
      const content = fs.readFileSync(p, 'utf8');
      assert.equal(/sb_publishable_[A-Za-z0-9_-]{12,}/.test(content), false, `Real key found in ${file}`);
      assert.equal(/sb_secret_[A-Za-z0-9_-]{12,}/.test(content), false, `Real secret key found in ${file}`);
      assert.equal(/qhadsyigupjjgwscrkcm/.test(content), false, `Project ref hardcoded in ${file}`);
      assert.equal(/'admin123'|"admin123"/.test(content), false, `Weak password fallback in ${file}`);
      assert.equal(/'loja123'|"loja123"/.test(content), false, `Weak password fallback in ${file}`);
    }

    // Verify RLS enabled and forced on all 13 tables in Supabase SQL migration
    const sqlPath = path.join(ROOT, 'supabase', 'migrations', '001_initial_schema.sql');
    assert.ok(fs.existsSync(sqlPath), 'Supabase schema migration must exist');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    const requiredTables = [
      'stores',
      'store_photos',
      'users',
      'sessions',
      'categories',
      'products',
      'addons',
      'delivery_zones',
      'orders',
      'order_items',
      'order_status_history',
      'messages',
      'audit_logs',
    ];
    for (const tbl of requiredTables) {
      assert.ok(
        new RegExp(`ALTER TABLE\\s+public\\.${tbl}\\s+ENABLE ROW LEVEL SECURITY`, 'i').test(sql),
        `Missing ENABLE ROW LEVEL SECURITY for ${tbl}`
      );
      assert.ok(
        new RegExp(`ALTER TABLE\\s+public\\.${tbl}\\s+FORCE ROW LEVEL SECURITY`, 'i').test(sql),
        `Missing FORCE ROW LEVEL SECURITY for ${tbl}`
      );
    }
    assert.ok(/REVOKE\s+ALL\s+ON\s+ALL\s+TABLES\s+IN\s+SCHEMA\s+public\s+FROM\s+anon/i.test(sql));

    // Verify log sanitizer masks secrets
    const { sanitizeForLog } = require('../security.js');
    const raw =
      'Authorization: Bearer my.secret.jwt key=sb_publishable_ABCDEFGHIJKLMNOP secret=sb_secret_1234567890 password=supersecret';
    const clean = sanitizeForLog(raw);
    assert.equal(clean.includes('ABCDEFGHIJKLMNOP'), false);
    assert.equal(clean.includes('sb_secret_1234567890'), false);
    assert.equal(clean.includes('supersecret'), false);
    assert.equal(clean.includes('my.secret.jwt'), false);
  });

  await t.test('test_supabase_sdk_transport_safety', () => {
    const supa = require('../supabase-client.js');
    assert.equal(typeof supa.createSupabaseAdminClient, 'function');
    assert.equal(typeof supa.createSupabaseSSRClient, 'function');
    assert.equal(typeof supa.getSupabaseConfig, 'function');
    const src = fs.readFileSync(path.join(ROOT, 'supabase-client.js'), 'utf8');
    assert.ok(src.includes('@supabase/supabase-js'));
    assert.ok(src.includes('@supabase/ssr'));
    assert.equal(/[?&](apikey|key|token)=/i.test(src), false, 'Never pass API keys in URL query params');
  });

  await t.test('test_demo_mode_hardened_and_disabled_in_prod', async () => {
    // Reject platform_admin escalation
    const esc = await rawReq(baseUrl, 'POST', '/api/auth/demo', {
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      body: { role: 'platform_admin' },
    });
    assert.equal(esc.status, 403, 'Demo mode must block platform_admin');

    // Reject missing CSRF header
    const noCsrf = await rawReq(baseUrl, 'POST', '/api/auth/demo', {
      body: { role: 'customer' },
    });
    assert.equal(noCsrf.status, 403, 'Demo mode must enforce CSRF header');

    // Dev mode emits HttpOnly SameSite=Strict cookie with zero token/password leak
    const okDemo = await rawReq(baseUrl, 'POST', '/api/auth/demo', {
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      body: { role: 'store_owner', storeSlug: 'lu-burguers' },
    });
    assert.equal(okDemo.status, 200);
    const sc = okDemo.headers.get('set-cookie') || '';
    assert.ok(sc.includes('HttpOnly'));
    assert.ok(sc.includes('SameSite=Strict'));
    assert.equal(okDemo.json.token, undefined);
    assert.equal(okDemo.json.user.role, 'store_owner');
    assert.equal(okDemo.json.user.password_hash, undefined);

    // Production server with demoEnabled: false blocks /api/auth/demo and exposes demoEnabled: false
    const prodTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lu-prod-demo-'));
    const prodApp = createApp({
      dbPath: path.join(prodTmp, 'prod.db'),
      uploadsDir: path.join(prodTmp, 'uploads'),
      legacyOrdersPath: null,
      sessionSecret: testSecret,
      demoEnabled: false,
    });
    await new Promise((resolve) => prodApp.server.listen(0, '127.0.0.1', resolve));
    const prodBase = `http://127.0.0.1:${prodApp.server.address().port}`;
    try {
      const me = await rawReq(prodBase, 'GET', '/api/auth/me');
      assert.equal(me.status, 200);
      assert.equal(me.json.demoEnabled, false);
      const blocked = await rawReq(prodBase, 'POST', '/api/auth/demo', {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        body: { role: 'customer' },
      });
      assert.equal(blocked.status, 403);
    } finally {
      await new Promise((resolve) => prodApp.server.close(resolve));
      prodApp.repo.close();
      fs.rmSync(prodTmp, { recursive: true, force: true });
    }
  });

  await t.test('test_deploy_configs_and_storage_proxy_safety', async () => {
    const dockerfilePath = path.join(ROOT, 'Dockerfile');
    const renderPath = path.join(ROOT, 'render.yaml');
    const deployDocPath = path.join(ROOT, 'DEPLOY.md');
    const netlifyTomlPath = path.join(ROOT, 'netlify.toml');
    const netlifyFnPath = path.join(ROOT, 'netlify', 'functions', 'api.js');
    const buildNetlifyPath = path.join(ROOT, 'scripts', 'build-netlify.js');
    const supabaseDbPath = path.join(ROOT, 'supabase-db.js');
    assert.ok(fs.existsSync(dockerfilePath), 'Dockerfile must exist');
    assert.ok(fs.existsSync(renderPath), 'render.yaml must exist');
    assert.ok(fs.existsSync(deployDocPath), 'DEPLOY.md must exist');
    assert.ok(fs.existsSync(netlifyTomlPath), 'netlify.toml must exist');
    assert.ok(fs.existsSync(netlifyFnPath), 'netlify/functions/api.js must exist');
    assert.ok(fs.existsSync(buildNetlifyPath), 'scripts/build-netlify.js must exist');

    const dockerfile = fs.readFileSync(dockerfilePath, 'utf8');
    assert.ok(/USER\s+node/i.test(dockerfile), 'Dockerfile must run as non-root node user');
    assert.ok(/HEALTHCHECK/i.test(dockerfile), 'Dockerfile must define HEALTHCHECK');

    const renderYaml = fs.readFileSync(renderPath, 'utf8');
    assert.ok(renderYaml.includes('healthCheckPath: /api/health'));
    assert.ok(renderYaml.includes('value: supabase'));
    assert.ok(renderYaml.includes('generateValue: true'));
    assert.ok(renderYaml.includes('sync: false'));

    const netlifyToml = fs.readFileSync(netlifyTomlPath, 'utf8');
    const pkgNetlifyPath = path.join(ROOT, 'scripts', 'package-netlify.js');
    assert.ok(fs.existsSync(pkgNetlifyPath), 'scripts/package-netlify.js must exist');
    assert.ok(
      netlifyToml.startsWith('"$schema" = "https://open-api.netlify.com/netlify.schema.json"'),
      'netlify.toml must start with official $schema directive'
    );
    assert.ok(/publish\s*=\s*"dist"/.test(netlifyToml), 'netlify.toml must publish isolated dist/ (not .)');
    assert.ok(/command\s*=\s*"npm run build:netlify"/.test(netlifyToml));
    assert.ok(netlifyToml.includes('/.netlify/functions/api/api/:splat'));
    assert.ok(netlifyToml.includes('/.netlify/functions/api/uploads/:splat'));
    assert.ok(netlifyToml.includes('Content-Security-Policy'));
    assert.ok(netlifyToml.includes("connect-src 'self'"));
    assert.ok(netlifyToml.includes('X-Content-Type-Options = "nosniff"'));
    assert.ok(netlifyToml.includes('Cross-Origin-Opener-Policy = "same-origin"'));

    const gi = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
    const di = fs.readFileSync(path.join(ROOT, '.dockerignore'), 'utf8');
    for (const ignored of ['dist/', 'netlify-deploy/', '.netlify/']) {
      assert.ok(gi.includes(ignored), `.gitignore must ignore ${ignored}`);
      assert.ok(di.includes(ignored), `.dockerignore must ignore ${ignored}`);
    }

    const supabaseDbSrc = fs.readFileSync(supabaseDbPath, 'utf8');
    assert.ok(supabaseDbSrc.includes('getStoreAnalytics'), 'supabase-db.js must implement getStoreAnalytics');
    assert.ok(supabaseDbSrc.includes('listStoreCustomers'), 'supabase-db.js must implement listStoreCustomers');
    assert.ok(supabaseDbSrc.includes("q.gte('created_at'"), 'supabase-db.js must support date range filter');

    const netlifyFnSrc = fs.readFileSync(netlifyFnPath, 'utf8');
    const appHandlerSrc = fs.readFileSync(path.join(ROOT, 'app-handler.js'), 'utf8');
    const pkgNetlifySrc = fs.readFileSync(pkgNetlifyPath, 'utf8');
    assert.ok(pkgNetlifySrc.includes("'app-handler.js'"), 'package-netlify.js must include app-handler.js');

    for (const [name, src] of [
      ['netlify/functions/api.js', netlifyFnSrc],
      ['app-handler.js', appHandlerSrc],
      ['supabase-db.js', supabaseDbSrc],
    ]) {
      assert.equal(src.includes("require('./db.js')"), false, `${name} must not import db.js`);
      assert.equal(src.includes("require('../../server.js')"), false, `${name} must not import server.js`);
      assert.equal(src.includes('node:sqlite'), false, `${name} must not reference node:sqlite`);
    }

    for (const [name, content] of [
      ['Dockerfile', dockerfile],
      ['render.yaml', renderYaml],
      ['DEPLOY.md', fs.readFileSync(deployDocPath, 'utf8')],
      ['netlify.toml', netlifyToml],
      ['netlify/functions/api.js', netlifyFnSrc],
      ['app-handler.js', appHandlerSrc],
      ['scripts/build-netlify.js', fs.readFileSync(buildNetlifyPath, 'utf8')],
      ['scripts/package-netlify.js', pkgNetlifySrc],
    ]) {
      assert.equal(/sb_publishable_[A-Za-z0-9_-]{12,}/.test(content), false, `Real key in ${name}`);
      assert.equal(/sb_secret_[A-Za-z0-9_-]{12,}/.test(content), false, `Real secret in ${name}`);
      assert.equal(/qhadsyigupjjgwscrkcm/.test(content), false, `Project ref in ${name}`);
    }

    const supa = require('../supabase-client.js');
    assert.equal(typeof supa.uploadToSupabaseStorage, 'function');
    assert.equal(typeof supa.downloadFromSupabaseStorage, 'function');
    await assert.rejects(() => supa.downloadFromSupabaseStorage('../secret.env'), /inválido/i);
    await assert.rejects(
      () => supa.uploadToSupabaseStorage('../../evil.png', Buffer.from('x'), 'image/png'),
      /inválido/i
    );
  });
});
