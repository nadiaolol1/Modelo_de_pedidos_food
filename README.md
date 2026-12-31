# Lu Burguers — Plataforma de Pedidos

Plataforma multi-estabelecimento de pedidos da **Lu Burguers** com arquitetura **BFF (Backend-for-Frontend)** segura, suporte a **Supabase PostgreSQL** (`@supabase/supabase-js` + `@supabase/ssr`) com fallback local em **SQLite** (`node:sqlite`), hierarquia de **3 tipos de usuários** (`platform_admin`, `store_owner`, `customer`), chat cliente ↔ loja, frete por região, upload validado de fotos e confirmação via **WhatsApp**.

## Arquitetura de Segurança (Exposição Zero)

- **Zero chaves ou URLs no frontend:** o navegador conversa exclusivamente com rotas relativas no mesmo domínio (`api/...`), sem receber URLs de API externa, chaves do Supabase ou detalhes internos do banco.
- **Cookies `HttpOnly` + `SameSite=Strict` + HMAC-SHA256:** sessões assinadas criptograficamente e armazenadas no banco apenas como hash SHA-256 (`token_hash`).
- **Proteção CSRF:** métodos mutáveis autenticados por cookie exigem `X-Requested-With: XMLHttpRequest` e validação de `Origin`/`Referer`.
- **Supabase com Row-Level Security (RLS) estrito:** todas as 13 tabelas possuem `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` e `REVOKE ALL FROM anon, authenticated, PUBLIC`.
- **Headers OWASP + CSP + Rate Limiting:** `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `X-XSS-Protection`, `Referrer-Policy`, `Permissions-Policy`, `COOP`/`CORP`, CORS restrito e *sliding-window rate limiter* com HTTP `429`.

## Configuração do Supabase (Backend-for-Frontend)

1. Instale as dependências:
   ```bash
   npm install
   ```
2. Copie `.env.example` para `.env.local` (ignorado pelo Git) e preencha:
   - `SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY` (chave secreta do servidor — **nunca** envie para o repositório ou frontend)
   - `SESSION_SECRET`, `PLATFORM_ADMIN_PASSWORD` e `DEFAULT_STORE_PASSWORD`
3. No **SQL Editor** do painel Supabase, execute na ordem:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_seed_lu_burguers.sql`

> Enquanto `SUPABASE_SECRET_KEY` ou o schema remoto não estiverem configurados (com `DB_ENGINE=auto`), o servidor funciona localmente com SQLite (`data/platform.db`, ignorado pelo Git).

## Como Rodar e Testar

```bash
# Iniciar servidor
npm start

# Executar suíte funcional + auditoria de segurança OWASP
npm test
```

Acesse **http://127.0.0.1:8080** no navegador.

## Deploy Online com Banco Supabase Real

Para publicar o link público HTTPS salvando todos os pedidos, cadastros, análises, mensagens e fotos diretamente no **Supabase** (sem expor chaves ou APIs), siga o guia passo a passo em [DEPLOY.md](DEPLOY.md):

- **Opção A (Netlify + Functions BFF):** build isolado `dist/` (`npm run build:netlify`), função `netlify/functions/api.js`, headers OWASP + CSP em `netlify.toml`.
- **Opção B (Render Blueprint + Docker):** container não-root via `Dockerfile` e `render.yaml`.

## Acesso Online (GitHub Pages)

O repositório mantém compatibilidade com o modo estático do GitHub Pages para clientes (`https://nadiaolol1.github.io/Modelo_de_pedidos_food/`): cardápio, sacola, cálculo regional de frete e envio direto para o WhatsApp funcionam normalmente, enquanto o painel administrativo autenticado opera exclusivamente quando conectado ao servidor BFF.

## Fluxo de Colaboração

Siga o guia em [CONTRIBUTING.md](CONTRIBUTING.md) (branches curtas + Pull Requests para `main`). Nunca faça commit de `.env.local`, `data/` ou chaves reais.
