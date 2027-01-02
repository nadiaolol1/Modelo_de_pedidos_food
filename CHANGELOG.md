# Changelog

Todas as mudanças relevantes deste projeto são documentadas neste arquivo.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [Não lançado]

### Otimizado

- **Desempenho completo de imagens, BFF Supabase e frontend (`img/`, `index.html`, `styles.css`, `app.js`, `app-handler.js`, `supabase-db.js`, `netlify/functions/api.js`, `netlify.toml`, `scripts/build-netlify.js`):**
  - Imagens otimizadas (`img/` reduzido de 3,8 MB para ~838 KB no disco e ~740 KB transferidos, com `burger_solo.webp` de 65 KB via `<picture>` e `burger_solo.png` otimizado de 1,4 MB para 99 KB mantendo transparência).
  - Scripts com `defer`, `fetchpriority="high"` na imagem hero e `loading="lazy" decoding="async"` nas miniaturas e fotos da galeria.
  - Fast-path imediato para `GET /api/health` na Netlify Function; cache em memória de curta duração (com invalidação automática em escritas) e `ensureSeed()` paralelizado em `supabase-db.js`; join relacional `sessions -> users(*)` em 1 consulta; `listStoreCustomers()` e `getStoreAnalytics()` usando consultas leves em `orders`/`order_items`.
  - Cabeçalhos `Netlify-CDN-Cache-Control` (`durable`) e `Netlify-Vary: cookie=lb_session` em `/api/stores` e `/api/stores/:slug/bootstrap` público; cache CDN ampliado para `/img/*`, `/*.css` e `/*.js`.
  - Startup paralelo no frontend com hidratação imediata via cache `localStorage` (sem jamais salvar `zones`), deduplicação de chamadas `orders`/`messages`, polling ajustado para 20s, botão **"Entrando..."** no login e alternância mostrar/ocultar senha.

### Corrigido

- **Atualização instantânea do status do pedido (`app.js`, `app-handler.js`, `supabase-db.js`):** corrigido o atraso/travamento ao mudar status, cancelar, editar ou excluir pedidos. No frontend, a interface agora atualiza imediatamente (otimista com *rollback* em caso de erro) e aplica o pedido retornado sem depender de `loadOrders()` bloqueado pela janela de 4s; chat/troca de loja também usam `force = true` e o polling caiu para 8s. No backend, `PATCH`/`DELETE /orders/:id` deixaram de chamar `getOrderById()` 3 vezes e agora executam leituras/escritas em paralelo (2 round-trips no total).
- **Permissões `service_role` no Supabase (`supabase/migrations/003_grant_service_role.sql`, `supabase/migrations/001_initial_schema.sql`):** concedido acesso explícito ao papel `service_role` no schema `public` (tabelas, sequências e funções + *default privileges*) para o backend BFF operar sem erro `42501 permission denied`, mantendo `anon`, `authenticated` e `PUBLIC` totalmente bloqueados.
- **Banco Supabase provisionado e BFF Netlify desacoplado de `node:sqlite` (`supabase/migrations/001_initial_schema.sql`, `app-handler.js`, `server.js`, `security.js`, `db.js`, `supabase-db.js`, `netlify/functions/api.js`, `scripts/package-netlify.js`):** aplicadas as migrações de esquema (13 tabelas com RLS `ENABLE`/`FORCE` e bucket privado `store-media`) e seed inicial no Supabase; trigger `set_updated_at()` alterado para `SECURITY INVOKER SET search_path = ''` e adicionados 10 índices de chaves estrangeiras; `hashPassword`/`verifyPassword` movidos para `security.js`; handler HTTP extraído para `app-handler.js` para remover `node:sqlite` do bundle da Netlify Function; `ensureSeed()` endurecido com verificação de erros via `must(...)` e criação de contas administrativas somente quando `PLATFORM_ADMIN_PASSWORD` / `DEFAULT_STORE_PASSWORD` estiverem definidas.

### Adicionado

- **Paridade completa do Supabase para Clientes e Análise & Ganhos (`supabase-db.js`, `store-client.js`):** adicionados `getStoreAnalytics()`, filtro de busca `q` em `listStoreCustomers()` (com `completedCount` e `lastOrderCode`) e filtro por período (`from`/`to`) em `listOrders()`, além de agregações completas no modo estático.
- **Deploy full-stack seguro no Netlify (`netlify/functions/api.js`, `scripts/build-netlify.js`, `scripts/package-netlify.js`, `netlify.toml`):** build isolado `dist/` contendo apenas frontend público, `404.html` e `_headers` (OWASP/CSP para Netlify Drop), empacotador `npm run package:netlify` gerando `netlify-deploy/` (pasta única completa sem segredos, `data/` ou `node_modules/`), schema JSON oficial no `netlify.toml`, função BFF serverless preservando `Set-Cookie` (`HttpOnly; SameSite=Strict`) e respostas binárias de `/uploads/*`, headers OWASP + `Content-Security-Policy` completos e fallback limpo `503 { "ok": false }` enquanto `SUPABASE_SECRET_KEY` não estiver configurada.
- **Busca de endereço por CEP (`menu-data.js`, `server.js`, `store-client.js`, `app.js`, `styles.css`):** consulta server-side pelo proxy BFF `GET /api/cep/:cep` (ViaCEP com fallback BrasilAPI, cache em memória de 24h, rate limit e validação estrita de 8 dígitos mantendo `connect-src 'self'` e zero URLs externas no navegador). Preenche automaticamente endereço e detecta a região de entrega (com atualização do frete) na **Sacola**, em **Perfil** e em **Editar pedido**, além de tabela offline de prefixos de Pindamonhangaba no modo estático (GitHub Pages).
- **Deploy gratuito em produção (Render + Docker + Supabase Storage):** adicionados `Dockerfile` (Node 24 Alpine, usuário não-root `node`, `HEALTHCHECK` em `/api/health`), `render.yaml` (Blueprint sem chaves reais, `SESSION_SECRET` autogerado, variáveis secretas com `sync: false`) e guia completo em `DEPLOY.md`.
- **Proxy seguro de imagens no Supabase Storage (`supabase-client.js`, `server.js`):** quando conectado ao Supabase, uploads e leituras de `/uploads/<arquivo>` passam pelo bucket privado `store-media` via servidor BFF, mantendo zero URLs ou chaves do Supabase expostas ao navegador.
- **Modo teste com 1 toque (`Usar como Usuário` / `Usar como Loja`):** alternância rápida na barra lateral desktop, em **Perfil** e na tela **Entrar**, protegida via `POST /api/auth/demo` (cookie `HttpOnly; SameSite=Strict`, rotação/revogação da sessão anterior, proteção CSRF, rate limit, bloqueio `403` para `platform_admin` e desativação automática em produção). No GitHub Pages (`?mode=static`), permite testar o **Painel da Loja** em sandbox local no próprio dispositivo sem senhas embutidas.

## [2.0.0] - 2026-12-27

### Adicionado

- **Banco de dados relacional completo (SQLite + Supabase BFF):** 13 tabelas (`stores`, `store_photos`, `users`, `sessions`, `categories`, `products`, `addons`, `delivery_zones`, `orders`, `order_items`, `order_status_history`, `messages`, `audit_logs`) em `db.js` (`node:sqlite`, WAL, chaves estrangeiras e migração de `data/orders.json` legado) e integração server-side com `@supabase/supabase-js` e `@supabase/ssr` (`supabase-client.js`, `supabase-db.js`, `env.js`).
- **Migrações SQL Supabase com RLS estrito (`supabase/migrations/`):** `001_initial_schema.sql` (`ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` em todas as 13 tabelas, `REVOKE ALL` para `anon`/`authenticated`/`PUBLIC` e bucket privado `store-media`) e `002_seed_lu_burguers.sql` (seed idempotente sem senhas hardcoded).
- **Hierarquia de 3 níveis de acesso (RBAC):** **Gestão da Plataforma** (`platform_admin`), **Loja** (`store_owner`) e **Cliente** (`customer`), com isolamento multi-estabelecimento rigoroso.
- **Gestão completa da loja e do cardápio:** 13 categorias (incluindo `Combos`) e 51 itens com ingredientes editáveis e tempo de preparo (com cálculo automático da média), pausar esgotados, upload de fotos validado por *magic bytes* (PNG/JPG/WEBP), gerenciamento de galeria do espaço e **frete + tempo extra por região de entrega**.
- **Recursos para clientes:** remoção de ingredientes por toque, cálculo automático do frete regional, **edição de pedido** enquanto aguarda confirmação (`novo`), cancelamento pendente, linha do tempo visual e **chat bidirecional cliente ↔ loja**.
- **Endurecimento de segurança OWASP (`security.js`):** cookies `HttpOnly; SameSite=Strict`, tokens assinados com **HMAC-SHA256** (armazenados como hash SHA-256 no banco), proteção **CSRF**, *sliding-window rate limiter* (`HTTP 429`), CORS restrito, `Content-Security-Policy` e headers OWASP completos, proteção contra *prototype pollution*, limites de entrada, mascaramento de logs e exposição zero de APIs/chaves/engine no frontend.
- **Suítes de testes automatizados (`npm test`):** `tests/platform.test.js` (funcional e RBAC) e `tests/security.test.js` (auditoria OWASP e exposição zero).
- Arquivos de higiene de segredos: `.dockerignore` e `.env.example` (apenas placeholders seguros).

### Alterado

- **Interface refinada com estética iOS (iPhone) preservando a paleta Lu Burguers:** tab bar inferior translúcida, barra flutuante de sacola, sheets inferiores com alça, switches iOS, segmented controls, fade suave na barra de categorias desktop, contraste escuro na prévia da logo e chat estilo Messages com padding corrigido.
- `/api/health` agora retorna exclusivamente `{ "ok": true }`; removidos badges de infraestrutura, dicas de credenciais e qualquer fallback de senha fraca.
- `.gitignore` atualizado para ignorar `.env.*` (mantendo `!.env.example`).
- `store-client.js` atualizado para usar exclusivamente cookies `same-origin` + `X-Requested-With` no modo API e manter o modo estático do GitHub Pages seguro para clientes sem embutir credenciais administrativas.
- `README.md` atualizado com instruções de arquitetura BFF e configuração segura do Supabase.

### Adicionado (versões anteriores)

- Compatibilidade completa com hospedagem no **GitHub Pages** (`.nojekyll`, detecção automática de modo estático em `*.github.io` / `?mode=static` com envio direto ao WhatsApp da loja e fallback em `localStorage`, além de aviso discreto no **Painel da Loja**).
- Lógica compartilhada de cálculo de pedidos e mensagens humanizadas do WhatsApp centralizada em `menu-data.js` (reutilizada tanto por `server.js` quanto pelo navegador).
- Identidade visual inspirada no espaço físico da **Lu Burguers**: fotos reais em `img/` (`salao.jpg`, `trailer.jpg`, `geladeiras.jpg`), banner do salão com borda terracota, selo **Desde 2001 · Pindamonhangaba**, galeria retrátil **"Conheça nosso espaço"** e contatos reais (`(12) 99111-7359`, `(12) 3642-3203`, `@luburguers`, `/LuBurguersPinda`).
- Botão **Ver Mobile** na barra lateral desktop com prévia interativa em moldura de celular (`390px` / `360px`).
- Sistema completo de pedidos **Lu Burguers** com backend Node.js sem dependências externas (`server.js`, `package.json`, `menu-data.js`), API REST (`/api/config`, `/api/orders`, `/api/health`) e persistência local em `data/` (ignorado pelo Git).
- Nova interface clara responsiva (`index.html`, `styles.css`, `app.js`) com cor laranja da marca (`#e86614` / `#f5821f`): menu lateral fixo (barra inferior no mobile), card flutuante da loja com horários e seletor entrega/retirada, busca e categorias em pílulas, cards em 2 colunas com todas as imagens existentes em `img/`.
- Modal de personalização de itens (adicionais, observações e quantidade), gaveta de **Sacola** com checkout completo e tela **Entrar** por celular (`+55`).
- Painel **Pedidos** com abas **Meus Pedidos** e **Painel da Loja**, exibindo miniaturas reais dos itens em cada pedido, KPIs, troca de status, configurações da loja (incluindo WhatsApp) e botão de confirmação direta via WhatsApp (`wa.me`).
- Fluxo de colaboração em dupla (GitHub Flow) documentado em `CONTRIBUTING.md`.
- Template de Pull Request em `.github/PULL_REQUEST_TEMPLATE.md`.
- Arquivos de padronização e higiene do repositório (`.gitignore`, `.gitattributes`, `.editorconfig`).
- Este arquivo `CHANGELOG.md`.

### Alterado

- Card da loja mais limpo e enxuto: removido o selo `DESDE 2001` ao lado do título e a repetição no subtítulo, faixa promocional oculta por padrão (exibida apenas se preenchida nas configurações), endereço fixo sem botão **"Trocar"** e título **`LU BURGUERS`** ajustado para 1 linha no mobile.
- Mensagens de WhatsApp humanizadas com emotes (removendo `*Status:* Novo` e textos robotizados) e mantendo apenas as informações essenciais do pedido; status inicial exibido como **"Aguardando confirmação"** em **Meus Pedidos**.
- `README.md` atualizado com a nova estrutura do repositório e resumo do fluxo de atualização em dupla.

### Corrigido

- Gaveta **Sacola**: campos de nome, WhatsApp, endereço e troco agora permanecem preenchidos ao alternar entre `Entrega`/`Retirada` ou `Pix`/`Cartão`/`Dinheiro`.
- Seletor da loja no mobile: texto longo quebra linha corretamente antes do botão **"Trocar ⌄"**.

## [0.1.0] - 2026-12-26

### Adicionado

- Site inicial do cardápio digital **Lu Burguers** (`index.html`) com seções de Início, Destaques, Cardápio, Sobre nós e Contato.
- Imagens do cardápio, destaque e logo na pasta `img/`.
- Documentação inicial em `README.md`.
