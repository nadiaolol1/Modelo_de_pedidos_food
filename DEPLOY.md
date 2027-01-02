# Deploy Gratuito em Produção (Netlify ou Render + Supabase)

Este guia coloca a plataforma **Lu Burguers** online em um link HTTPS público **salvando tudo no Supabase PostgreSQL e Supabase Storage**, sem expor nenhuma chave, URL interna ou API no navegador.

---

## Passo 1 — Criar as tabelas e bucket no Supabase

1. Acesse o painel do seu projeto no **Supabase** → **SQL Editor**.
2. Cole e execute **`supabase/migrations/001_initial_schema.sql`** (cria as 13 tabelas com **RLS obrigatório (`ENABLE` + `FORCE`)**, negação total para `anon`/`authenticated` e o bucket privado `store-media`).
3. Em seguida, cole e execute **`supabase/migrations/002_seed_lu_burguers.sql`** (popula a `Lu Burguers`, 13 categorias, 51 produtos, 7 adicionais, 5 regiões de frete e 3 fotos iniciais).

---

## Opção A — Deploy completo no Netlify + Supabase (Site + API BFF)

O repositório já está configurado com `netlify.toml`, build isolado `dist/` (`scripts/build-netlify.js` — copia **somente** HTML/CSS/JS públicos e `img/`, com `404.html` próprio) e a **Netlify Function BFF** (`netlify/functions/api.js`) que atende `/api/*` e `/uploads/*` via Supabase privado.

1. Acesse https://app.netlify.com e clique em **Add new site → Import an existing project** → selecione `nadiaolol1/Modelo_de_pedidos_food` (branch `main`).
2. O Netlify lerá automaticamente o `netlify.toml`:
   - **Build command:** `npm run build:netlify`
   - **Publish directory:** `dist`
   - **Functions directory:** `netlify/functions`
3. Em **Site configuration → Environment variables**, cadastre as **6 variáveis secretas** (nenhuma delas vai para o GitHub):
   - `SUPABASE_URL`: URL HTTPS do seu projeto no Supabase
   - `SUPABASE_PUBLISHABLE_KEY`: chave *publishable* do Supabase
   - `SUPABASE_SECRET_KEY`: chave secreta do servidor (**Project Settings → API → Secret / `service_role`**)
   - `SESSION_SECRET`: string aleatória longa (ex.: 64 caracteres hex) para assinar cookies `HttpOnly`
   - `PLATFORM_ADMIN_PASSWORD`: senha forte para a conta **Gestão da Plataforma** (`admin@plataforma.com`)
   - `DEFAULT_STORE_PASSWORD`: senha forte para a conta **Loja** (`loja@luburguers.com`)
   - *(Opcional)* `ALLOW_DEMO_MODE`: `"false"` em produção (padrão seguro)
4. Clique em **Deploy site**.

> Enquanto `SUPABASE_SECRET_KEY` não estiver configurada, `GET /api/health` responde `503 { "ok": false }` sem vazar detalhes, e o frontend cai automaticamente para o modo vitrine offline. Assim que salvar as variáveis e disparar **Trigger deploy**, pedidos, clientes, análises, chat e fotos passam a salvar diretamente no **Supabase**.

### Pastas locais prontas para deploy manual (sem segredos)

Você também pode gerar pastas locais isoladas com 1 comando:

```bash
# Gera somente a pasta estática dist/ (com 404.html e _headers OWASP/CSP) para arrastar no Netlify Drop
npm run build:netlify

# Gera o pacote completo full-stack em netlify-deploy/ (netlify.toml, Functions BFF, backend e dist/)
npm run package:netlify
```

- **`netlify-deploy/`**: contém tudo reunido em uma única pasta para deploy full-stack (Site + API BFF + Supabase), sem `.env.local`, `data/`, `node_modules/`, `.git/` ou `tests/`.
- **`dist/`**: ideal para arrastar diretamente em https://app.netlify.com/drop (modo vitrine estática com headers OWASP/CSP via `_headers` e envio direto pelo WhatsApp).

---

## Opção B — Servidor Node.js contínuo no Render (Docker + Blueprint)

1. Crie uma conta gratuita em https://render.com usando seu GitHub.
2. Clique em **New → Blueprint** e selecione o repositório `nadiaolol1/Modelo_de_pedidos_food`.
3. O Render lerá automaticamente o arquivo `render.yaml` (`Dockerfile` não-root + health check `/api/health` + `SESSION_SECRET` gerado automaticamente).
4. Preencha as **5 variáveis secretas** solicitadas pelo painel do Render:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY`
   - `PLATFORM_ADMIN_PASSWORD`
   - `DEFAULT_STORE_PASSWORD`
5. Clique em **Apply / Deploy** e aguarde ~2 minutos.

> **Observação dos planos gratuitos:** o Render pode hibernar após ~15 min sem acessos; no Netlify Functions a API sobe sob demanda. O GitHub Pages (`https://nadiaolol1.github.io/Modelo_de_pedidos_food/`) continua disponível como vitrine estática com envio direto ao WhatsApp.
