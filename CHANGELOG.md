# Changelog

Todas as mudanças relevantes deste projeto são documentadas neste arquivo.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [Não lançado]

### Adicionado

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
