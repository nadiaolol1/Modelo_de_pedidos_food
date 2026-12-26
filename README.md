# Lu Burguers — Sistema de Pedidos (`food01`)

Sistema completo de pedidos da hamburgueria **Lu Burguers**, com cardápio digital interativo, painel de pedidos recebidos, backend em **Node.js** sem dependências externas e confirmação de pedidos via **WhatsApp**.

## Acesso Online (GitHub Pages)

O projeto funciona **100% online no GitHub Pages** (sem servidor externo) em:

`https://nadiaolol1.github.io/Modelo_de_pedidos_food/`

No modo online, o site detecta automaticamente que está no GitHub Pages, envia os pedidos prontos direto para o WhatsApp da **Lu Burguers** (`(12) 99111-7359`) e salva os pedidos feitos no próprio dispositivo em **Meus Pedidos / Painel da Loja**. Toda atualização enviada para a branch `main` publica automaticamente em ~1 minuto.

### Como ativar uma única vez (para a administradora `nadiaolol1`)

1. Abra `https://github.com/nadiaolol1/Modelo_de_pedidos_food/settings/pages`
2. Em **Source**, escolha **Deploy from a branch**
3. Em **Branch**, selecione **`main`** e pasta **`/ (root)`**, e clique em **Save**

## Como Rodar Localmente (com Servidor Node.js)

Quando quiser usar a API local centralizada (`data/orders.json` + painel compartilhado na rede local), é necessário ter o **Node.js** instalado (sem `npm install`):

```bash
npm start
# ou: node server.js
```

Depois acesse **http://127.0.0.1:8080** no navegador.

> **Configurar o WhatsApp da loja:** abra **Pedidos → Painel da Loja → Configurar loja / WhatsApp** e informe o número com DDD, taxa de entrega, horários e endereço.

## Funcionalidades Principais

- **Cardápio visual completo** usando todas as imagens reais em `img/` (incluindo recortes de `img/sprite.jpg`), busca instantânea, categorias fixas em pílulas e card flutuante da loja com seletor de entrega/retirada e horários.
- **Personalização e Sacola:** modal para escolher adicionais (queijo, bacon, ovo, carne, maionese, sem cebola/tomate), observações, quantidade e gaveta de checkout com Entrega ou Retirada, Pix/Cartão/Dinheiro (com troco) e cálculo automático no servidor.
- **Acesso rápido por celular (`+55`):** tela **Entrar** para salvar nome, WhatsApp e endereço padrão e acompanhar pedidos anteriores em **Meus Pedidos**.
- **Painel da Loja + WhatsApp (`wa.me`):** recebe pedidos salvos localmente em `data/orders.json` (ignorado pelo Git), exibe as fotos de cada item pedido, KPIs, atualização de status e botão de 1 clique para enviar a confirmação humanizada (com emotes) no WhatsApp do cliente.
- **Botão Ver Mobile (desktop):** prévia interativa em moldura de celular (`390px` / `360px`) direto na barra lateral esquerda.

## Estrutura do Projeto

```text
food01/
├── .github/
│   ├── PULL_REQUEST_TEMPLATE.md  # Checklist padrão para Pull Requests
│   └── workflows/                # Workflows do GitHub Actions
├── img/                          # Imagens do cardápio, logo e espaço físico
│   ├── burger_solo.png
│   ├── contra.jpg
│   ├── fritas.jpg
│   ├── geladeiras.jpg
│   ├── hero.jpg
│   ├── hotdog.jpg
│   ├── logo_hd.png
│   ├── salao.jpg
│   ├── sprite.jpg
│   ├── trailer.jpg
│   ├── xbacon.jpg
│   └── xcontra.jpg
├── .editorconfig                 # Padrão de formatação entre editores
├── .gitattributes                # Normalização de quebras de linha (LF) e binários
├── .gitignore                    # Ignora arquivos temporários e data/
├── .nojekyll                     # Publicação direta no GitHub Pages sem Jekyll
├── CHANGELOG.md                  # Histórico de alterações do projeto
├── CONTRIBUTING.md               # Guia de colaboração em dupla (GitHub Flow)
├── README.md
├── app.js                        # Interface dinâmica, sacola, checkout e painel
├── index.html                    # Estrutura principal da aplicação
├── menu-data.js                  # Catálogo compartilhado (40 itens + adicionais + config)
├── package.json                  # Script npm start
├── server.js                     # Servidor HTTP Node.js e API REST (/api/config, /api/orders)
└── styles.css                    # Visual claro responsivo com laranja da marca
```

## Como Atualizar o Projeto (Fluxo em Dupla)

Para evitar conflitos e manter o histórico organizado, não enviamos commits direto para a branch `main`. O fluxo resumido é:

1. **Atualize a `main`**: `git switch main && git pull origin main`
2. **Crie uma branch para a tarefa**: `git switch -c feat/nome-curto`
3. **Edite, confira e envie**: teste o sistema com `node server.js`, faça `git add`, `git commit -m "feat: ..."` e `git push -u origin feat/nome-curto`
4. **Abra um Pull Request** para `main` no GitHub

Veja o passo a passo completo, convenções de commit e dicas para evitar conflitos em [CONTRIBUTING.md](CONTRIBUTING.md). As mudanças relevantes são registradas em [CHANGELOG.md](CHANGELOG.md).
