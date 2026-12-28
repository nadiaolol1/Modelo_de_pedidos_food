# Deploy Gratuito em Produção (Render + Supabase)

Este guia coloca a plataforma **Lu Burguers** online em um link HTTPS público **salvando tudo no Supabase PostgreSQL e Supabase Storage**, sem expor nenhuma chave, URL interna ou API no navegador.

---

## Passo 1 — Criar as tabelas e bucket no Supabase

1. Acesse o painel do seu projeto no **Supabase** → **SQL Editor**.
2. Cole e execute **`supabase/migrations/001_initial_schema.sql`** (cria as 13 tabelas com **RLS obrigatório (`ENABLE` + `FORCE`)**, negação total para `anon`/`authenticated` e o bucket privado `store-media`).
3. Em seguida, cole e execute **`supabase/migrations/002_seed_lu_burguers.sql`** (popula a `Lu Burguers`, 13 categorias, 51 produtos, 7 adicionais, 5 regiões de frete e 3 fotos iniciais).

---

## Passo 2 — Subir o servidor BFF grátis no Render (Blueprint)

1. Crie uma conta gratuita em https://render.com usando seu GitHub.
2. Clique em **New → Blueprint** e selecione o repositório `nadiaolol1/Modelo_de_pedidos_food`.
3. O Render lerá automaticamente o arquivo `render.yaml` (`Dockerfile` não-root + health check `/api/health` + `SESSION_SECRET` gerado automaticamente).
4. Preencha as **5 variáveis secretas** solicitadas pelo painel do Render (nenhuma delas vai para o GitHub):
   - `SUPABASE_URL`: URL HTTPS do seu projeto no Supabase
   - `SUPABASE_PUBLISHABLE_KEY`: chave *publishable* do Supabase
   - `SUPABASE_SECRET_KEY`: chave secreta do servidor (**Project Settings → API → Secret / `service_role`**)
   - `PLATFORM_ADMIN_PASSWORD`: senha forte para a conta **Gestão da Plataforma** (`admin@plataforma.com`)
   - `DEFAULT_STORE_PASSWORD`: senha forte para a conta **Loja** (`loja@luburguers.com`)
5. Clique em **Apply / Deploy** e aguarde ~2 minutos.

O Render gerará um link público HTTPS (ex.: `https://lu-burguers-plataforma.onrender.com`). A partir daí:
- Tudo que você testar (pedidos, edição de lanches, ingredientes, regiões de frete, chat e **upload de fotos**) será gravado diretamente no **Supabase**!
- Toda nova atualização enviada para a branch `main` no GitHub faz redeploy automático.

---

## Passo 3 — Fechar o Modo Teste ao abrir para clientes reais

Enquanto estiver testando, `ALLOW_DEMO_MODE` está como `"true"` no `render.yaml` para exibir os botões **Usar como Usuário** e **Usar como Loja**.

Quando for divulgar para clientes finais:
1. No painel do Render → **Environment**, altere `ALLOW_DEMO_MODE` para `"false"` e salve.
2. Os botões de modo teste somem automaticamente e a rota `POST /api/auth/demo` passa a retornar `403`.

> **Observação do plano gratuito:** o Render pode hibernar após ~15 min sem acessos; a primeira abertura leva alguns segundos para acordar o container. O GitHub Pages (`https://nadiaolol1.github.io/Modelo_de_pedidos_food/`) continua disponível como vitrine estática com envio direto ao WhatsApp.
