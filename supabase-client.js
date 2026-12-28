const { createClient } = require('@supabase/supabase-js');
const { createServerClient } = require('@supabase/ssr');
const { parseCookies, assertSafePathParam } = require('./security.js');

const MEDIA_BUCKET = 'store-media';

function getSupabaseConfig() {
  const url = String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const publishableKey = String(
    process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || ''
  ).trim();
  const secretKey = String(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  ).trim();

  const validUrl = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url);
  return {
    url: validUrl ? url : '',
    publishableKey,
    secretKey,
    hasPublicConfig: Boolean(validUrl && publishableKey),
    hasServerSecret: Boolean(validUrl && secretKey),
  };
}

function createSupabaseAdminClient() {
  const cfg = getSupabaseConfig();
  if (!cfg.hasServerSecret) {
    throw new Error('Supabase server secret key not configured.');
  }
  return createClient(cfg.url, cfg.secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        'X-Client-Info': 'luburguers-bff',
      },
    },
  });
}

function createSupabaseSSRClient(req, res) {
  const cfg = getSupabaseConfig();
  if (!cfg.hasPublicConfig) {
    throw new Error('Supabase public config not configured.');
  }
  const parsed = parseCookies(req);
  return createServerClient(cfg.url, cfg.publishableKey, {
    cookies: {
      getAll() {
        return Object.entries(parsed).map(([name, value]) => ({ name, value }));
      },
      setAll(cookiesToSet) {
        if (!res || typeof res.setHeader !== 'function') return;
        const serialized = cookiesToSet.map(({ name, value, options }) => {
          const parts = [
            `${name}=${encodeURIComponent(value || '')}`,
            'HttpOnly',
            'SameSite=Strict',
            `Path=${options?.path || '/'}`,
          ];
          if (options?.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`);
          if (options?.secure) parts.push('Secure');
          return parts.join('; ');
        });
        const existing = res.getHeader('Set-Cookie');
        const merged = Array.isArray(existing)
          ? existing.concat(serialized)
          : existing
            ? [existing, ...serialized]
            : serialized;
        res.setHeader('Set-Cookie', merged);
      },
    },
  });
}

async function probeSupabaseReady() {
  const cfg = getSupabaseConfig();
  if (!cfg.hasServerSecret) return false;
  try {
    const client = createSupabaseAdminClient();
    const { error } = await client.from('stores').select('id').limit(1);
    if (error) return false;
    return true;
  } catch {
    return false;
  }
}

async function uploadToSupabaseStorage(fileName, buffer, contentType) {
  const safeName = assertSafePathParam(fileName, 'arquivo');
  const client = createSupabaseAdminClient();
  const { error } = await client.storage
    .from(MEDIA_BUCKET)
    .upload(safeName, buffer, {
      contentType: contentType || 'application/octet-stream',
      upsert: false,
      cacheControl: '86400',
    });
  if (error) {
    throw Object.assign(new Error('Não foi possível salvar a imagem no servidor.'), {
      status: 500,
    });
  }
  return { url: `uploads/${safeName}` };
}

async function downloadFromSupabaseStorage(fileName) {
  const safeName = assertSafePathParam(fileName, 'arquivo');
  const client = createSupabaseAdminClient();
  const { data, error } = await client.storage
    .from(MEDIA_BUCKET)
    .download(safeName);
  if (error || !data) return null;
  const arr = await data.arrayBuffer();
  return {
    buffer: Buffer.from(arr),
    contentType: data.type || 'application/octet-stream',
  };
}

module.exports = {
  getSupabaseConfig,
  createSupabaseAdminClient,
  createSupabaseSSRClient,
  probeSupabaseReady,
  uploadToSupabaseStorage,
  downloadFromSupabaseStorage,
};
