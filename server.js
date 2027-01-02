const { loadEnv } = require('./env.js');
loadEnv();

const http = require('http');
const path = require('path');
const { createSupabaseDatabase } = require('./supabase-db.js');
const { probeSupabaseReady } = require('./supabase-client.js');
const { sanitizeForLog } = require('./security.js');
const { createRequestHandler, DEFAULT_UPLOADS_DIR } = require('./app-handler.js');

function loadSqliteCreateDatabase() {
  return require('./db.js').createDatabase;
}

const ROOT = __dirname;
const DEFAULT_DATA_DIR = path.join(ROOT, 'data');
const DEFAULT_DB_PATH = path.join(DEFAULT_DATA_DIR, 'platform.db');
const DEFAULT_LEGACY_ORDERS = path.join(DEFAULT_DATA_DIR, 'orders.json');

const HOST =
  process.env.HOST ||
  (process.env.NODE_ENV === 'production' || process.env.RENDER
    ? '0.0.0.0'
    : '127.0.0.1');
const PORT = Number(process.env.PORT) || 8080;

function createServerFromRepo(repo, options = {}) {
  const { handler, uploadsDir } = createRequestHandler(repo, options);
  const server = http.createServer(handler);
  return { server, handler, repo, uploadsDir };
}

function createApp(options = {}) {
  const dbPath = options.dbPath || DEFAULT_DB_PATH;
  const legacyOrdersPath =
    options.legacyOrdersPath !== undefined ? options.legacyOrdersPath : DEFAULT_LEGACY_ORDERS;
  const createDatabase = loadSqliteCreateDatabase();
  const repo = createDatabase({
    dbPath,
    legacyOrdersPath,
    sessionSecret: options.sessionSecret,
  });
  return createServerFromRepo(repo, options);
}

async function startServer() {
  const enginePref = String(process.env.DB_ENGINE || 'auto').toLowerCase();
  const useSupabase =
    enginePref === 'supabase' || (enginePref === 'auto' && (await probeSupabaseReady()));
  let repo;
  if (useSupabase) {
    repo = await createSupabaseDatabase({ sessionSecret: process.env.SESSION_SECRET });
  } else {
    const createDatabase = loadSqliteCreateDatabase();
    repo = createDatabase({
      dbPath: DEFAULT_DB_PATH,
      legacyOrdersPath: DEFAULT_LEGACY_ORDERS,
      sessionSecret: process.env.SESSION_SECRET,
    });
  }
  const { server } = createServerFromRepo(repo, {
    uploadsDir: DEFAULT_UPLOADS_DIR,
    storageMode: useSupabase ? 'supabase' : 'local',
  });
  server.listen(PORT, HOST, () => {
    console.log(`Lu Burguers servidor ativo em http://${HOST}:${PORT}`);
  });

  const shutdown = () => {
    server.close(() => {
      if (repo && typeof repo.close === 'function') repo.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('[startup error]', sanitizeForLog(err));
    process.exit(1);
  });
}

module.exports = { createApp, createServerFromRepo, createRequestHandler, startServer };
