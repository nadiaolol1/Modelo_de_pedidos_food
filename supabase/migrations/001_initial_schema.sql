-- Lu Burguers Plataforma Multi-Estabelecimento
-- Migração Inicial PostgreSQL / Supabase com Row-Level Security (RLS) Estrito (Zero-Trust BFF)
--
-- Arquitetura de segurança:
--   - TODAS as tabelas têm ENABLE ROW LEVEL SECURITY + FORCE ROW LEVEL SECURITY.
--   - TODOS os privilégios de `anon`, `authenticated` e `PUBLIC` são revogados (negação total por padrão).
--   - Somente o servidor Node.js (BFF) usando `service_role` / `sb_secret_...` realiza operações.
--   - Nenhuma chave privilegiada, URL interna ou dado de cliente fica exposto diretamente no navegador.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Função genérica de atualização automática de updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 1. Estabelecimentos (multi-tenant)
CREATE TABLE IF NOT EXISTS public.stores (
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
  prep_time_mode TEXT NOT NULL DEFAULT 'auto' CHECK (prep_time_mode IN ('auto', 'manual')),
  manual_prep_minutes INTEGER NOT NULL DEFAULT 20,
  delivery_time TEXT NOT NULL DEFAULT '25–45 min',
  pickup_time TEXT NOT NULL DEFAULT '15–25 min',
  delivery_fee NUMERIC(10, 2) NOT NULL DEFAULT 5.00,
  promo_text TEXT NOT NULL DEFAULT '',
  status_mode TEXT NOT NULL DEFAULT 'open' CHECK (status_mode IN ('auto', 'open', 'closed')),
  hours_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  plan TEXT NOT NULL DEFAULT 'pro' CHECK (plan IN ('start', 'pro', 'enterprise')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Galeria de fotos do espaço
CREATE TABLE IF NOT EXISTS public.store_photos (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_photos_store ON public.store_photos(store_id, sort_order);

-- 3. Usuários (3 níveis: platform_admin, store_owner, customer)
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('platform_admin', 'store_owner', 'customer')),
  store_id TEXT REFERENCES public.stores(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT,
  default_address TEXT NOT NULL DEFAULT '',
  default_zone_id TEXT NOT NULL DEFAULT '',
  password_hash TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_customer_phone
  ON public.users(role, phone)
  WHERE role = 'customer' AND phone IS NOT NULL AND phone <> '';

CREATE INDEX IF NOT EXISTS idx_users_store ON public.users(store_id);

-- 4. Sessões (armazena APENAS o hash SHA-256 do token assinado HMAC)
CREATE TABLE IF NOT EXISTS public.sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON public.sessions(user_id);

-- 5. Categorias
CREATE TABLE IF NOT EXISTS public.categories (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (store_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_categories_store ON public.categories(store_id, sort_order);

-- 6. Produtos
CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  category_slug TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  ingredients_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  price NUMERIC(10, 2),
  prep_time_minutes INTEGER NOT NULL DEFAULT 15,
  image_type TEXT NOT NULL DEFAULT 'img',
  image_src TEXT NOT NULL DEFAULT 'img/hero.jpg',
  image_pos TEXT NOT NULL DEFAULT '50% 50%',
  image_bg TEXT NOT NULL DEFAULT '#1d1916',
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  allow_extras BOOLEAN NOT NULL DEFAULT TRUE,
  available BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_store ON public.products(store_id, sort_order);

-- 7. Adicionais
CREATE TABLE IF NOT EXISTS public.addons (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  available BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_addons_store ON public.addons(store_id, sort_order);

-- 8. Regiões de frete
CREATE TABLE IF NOT EXISTS public.delivery_zones (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  neighborhoods TEXT NOT NULL DEFAULT '',
  fee NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  extra_minutes INTEGER NOT NULL DEFAULT 10,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_delivery_zones_store ON public.delivery_zones(store_id, sort_order);

-- 9. Pedidos
CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  order_number INTEGER NOT NULL,
  code TEXT NOT NULL,
  customer_user_id TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  delivery_mode TEXT NOT NULL CHECK (delivery_mode IN ('entrega', 'retirada')),
  delivery_zone_id TEXT NOT NULL DEFAULT '',
  delivery_zone_name TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL CHECK (payment_method IN ('pix', 'cartao', 'dinheiro')),
  change_for TEXT NOT NULL DEFAULT '',
  subtotal NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  delivery_fee NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  total NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  has_consult_items BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'novo' CHECK (status IN ('novo', 'confirmado', 'preparando', 'saiu', 'concluido', 'cancelado')),
  eta_minutes TEXT NOT NULL DEFAULT '',
  store_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (store_id, order_number)
);

CREATE INDEX IF NOT EXISTS idx_orders_store_created ON public.orders(store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_store_phone ON public.orders(store_id, customer_phone);
CREATE INDEX IF NOT EXISTS idx_orders_customer_user ON public.orders(customer_user_id);

-- 10. Itens do pedido
CREATE TABLE IF NOT EXISTS public.order_items (
  id BIGSERIAL PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0 AND qty <= 50),
  base_price NUMERIC(10, 2),
  unit_price NUMERIC(10, 2),
  line_total NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  extras_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  removed_ingredients_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT NOT NULL DEFAULT '',
  image_json JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON public.order_items(order_id);

-- 11. Histórico de status do pedido
CREATE TABLE IF NOT EXISTS public.order_status_history (
  id BIGSERIAL PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order ON public.order_status_history(order_id);

-- 12. Mensagens (Chat bidirecional cliente <-> loja)
CREATE TABLE IF NOT EXISTS public.messages (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  customer_phone TEXT NOT NULL,
  customer_name TEXT NOT NULL DEFAULT '',
  order_id TEXT REFERENCES public.orders(id) ON DELETE SET NULL,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('customer', 'store_owner', 'platform_admin')),
  sender_name TEXT NOT NULL,
  body TEXT NOT NULL,
  read_by_store BOOLEAN NOT NULL DEFAULT FALSE,
  read_by_customer BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_store_phone ON public.messages(store_id, customer_phone, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_order ON public.messages(order_id);

-- 13. Auditoria
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id BIGSERIAL PRIMARY KEY,
  store_id TEXT,
  actor_user_id TEXT,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_store ON public.audit_logs(store_id, created_at DESC);

-- Triggers de updated_at (idempotentes sem DROP)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_stores_updated_at') THEN
    CREATE TRIGGER trg_stores_updated_at BEFORE UPDATE ON public.stores
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_users_updated_at') THEN
    CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON public.users
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_products_updated_at') THEN
    CREATE TRIGGER trg_products_updated_at BEFORE UPDATE ON public.products
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_orders_updated_at') THEN
    CREATE TRIGGER trg_orders_updated_at BEFORE UPDATE ON public.orders
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END $$;

-- =========================================================================
-- ROW-LEVEL SECURITY (RLS) ESTRITO + NEGAÇÃO TOTAL POR PADRÃO (ZERO-TRUST)
-- =========================================================================
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores FORCE ROW LEVEL SECURITY;

ALTER TABLE public.store_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_photos FORCE ROW LEVEL SECURITY;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;

ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;

ALTER TABLE public.addons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.addons FORCE ROW LEVEL SECURITY;

ALTER TABLE public.delivery_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_zones FORCE ROW LEVEL SECURITY;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history FORCE ROW LEVEL SECURITY;

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages FORCE ROW LEVEL SECURITY;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

-- Revoga acesso direto de anon, authenticated e PUBLIC (apenas backend BFF service_role acessa)
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated, PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated, PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated, PUBLIC;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated, PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated, PUBLIC;

-- Garante acesso exclusivo ao backend BFF (service_role)
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;

-- Bucket privado de mídia da loja (uploads/leitura intermediados pelo backend BFF)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('store-media', 'store-media', FALSE, 2621440, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO NOTHING;
