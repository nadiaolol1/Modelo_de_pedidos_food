# Guia de Colaboração — Lu Burguers (`food01`)

Este guia define como **nadiaolol1** e **isaacmotta932-max** atualizam o repositório de forma organizada, segura e sem perder alterações uma da outra.

## Regra principal (GitHub Flow)

> **Nunca envie commits direto para a branch `main`.**
> Toda atualização entra por meio de uma **branch separada + Pull Request (PR)** revisado antes do merge.

Assim, a `main` fica sempre estável e fácil de acompanhar.

---

## Configuração inicial (apenas uma vez por computador)

1. Clone o repositório via HTTPS:

```bash
git clone https://github.com/nadiaolol1/food01.git
cd food01
```

2. Configure seu nome e e-mail do Git (substitua pelos seus dados do GitHub):

```bash
git config --global user.name "seu-usuario-github"
git config --global user.email "seu-email@exemplo.com"
```

3. (Opcional, recomendado) Faça o Git limpar automaticamente branches remotas já removidas:

```bash
git config fetch.prune true
```

> **Dica de autenticação:** você pode usar o [GitHub CLI (`gh`)](https://cli.github.com/) (`gh auth login` e depois `gh auth setup-git`) ou o Git Credential Manager para autenticar via HTTPS sem precisar configurar chave SSH.

---

## Passo a passo para fazer uma atualização

### 1. Atualize a `main` local antes de começar

```bash
git switch main
git pull origin main
```

### 2. Crie uma branch para a tarefa

Use um nome curto e descritivo seguindo o padrão `<tipo>/<descricao-curta>`:

```bash
git switch -c feat/novo-lanche-xtudo
```

### 3. Faça as alterações, confira e commite

Edite os arquivos, teste `index.html` no navegador (desktop e mobile) e depois confira o que mudou:

```bash
git status
git diff
```

Adicione apenas os arquivos da sua tarefa e crie o commit:

```bash
git add index.html img/xtudo.jpg
git commit -m "feat: adiciona lanche X-Tudo no cardápio"
```

### 4. Envie a branch para o GitHub

```bash
git push -u origin feat/novo-lanche-xtudo
```

### 5. Abra um Pull Request no GitHub

1. Acesse o repositório no GitHub e clique em **Compare & pull request** (base: `main`).
2. Preencha o template automático explicando o que mudou e como testar.
3. Peça revisão/aprovação da outra pessoa em **Reviewers** antes de fazer o merge.
4. Após aprovado, clique em **Merge pull request** e depois em **Delete branch** para manter o repositório limpo.

### 6. Sincronize seu computador após o merge

```bash
git switch main
git pull origin main
git branch -d feat/novo-lanche-xtudo
```

---

## Padrão de nomes de branches

| Prefixo | Quando usar | Exemplo |
| --- | --- | --- |
| `feat/` | Novo item, seção ou funcionalidade | `feat/novo-lanche-xtudo` |
| `fix/` | Correção de preço, texto, link ou imagem | `fix/preco-xbacon` |
| `style/` | Ajuste visual / CSS sem mudar conteúdo | `style/espacamento-menu-mobile` |
| `docs/` | Alteração em documentação | `docs/atualiza-readme-contato` |
| `chore/` | Organização, configuração ou manutenção | `chore/otimiza-imagens` |

---

## Padrão de mensagens de commit (Conventional Commits)

Seguimos o formato `<tipo>: <resumo curto no imperativo>`:

- `feat: adiciona categoria de combos`
- `fix: corrige preço do X-Bacon`
- `style: melhora alinhamento dos cards no celular`
- `docs: atualiza horário de funcionamento no README`
- `chore: adiciona template de Pull Request e .gitignore`

---

## Como evitar conflitos trabalhando em dupla

Como hoje todo o site fica concentrado em um único arquivo (`index.html`), dois cuidados evitam quase todos os conflitos:

1. **Combinem quem edita cada seção antes de começar** (por exemplo: uma pessoa altera preços/itens do `#cardapio` enquanto a outra ajusta estilos, `#sobre` ou `#contato`).
2. **Façam Pull Requests pequenos e frequentes**, em vez de acumular muitas mudanças em uma mesma branch.

### Se acontecer um conflito no merge

Dentro da sua branch de trabalho, traga as novidades da `main`:

```bash
git fetch origin
git merge origin/main
```

1. Abra os arquivos marcados com conflito e escolha/combine as linhas corretas (remova os marcadores `<<<<<<<`, `=======` e `>>>>>>>`).
2. Salve e teste o `index.html` no navegador.
3. Finalize o merge e envie de volta para a sua branch:

```bash
git add .
git commit -m "chore: resolve conflito com a branch main"
git push
```

O Pull Request no GitHub será atualizado automaticamente.

---

## Proteção da branch `main` (para a administradora `nadiaolol1`)

Para garantir que ninguém faça `push` direto na `main` por engano, a dona do repositório pode ativar a proteção no GitHub:

1. Abra o repositório `nadiaolol1/food01` → **Settings**.
2. Vá em **Branches** (ou **Rules → Rulesets** → **New ruleset → New branch ruleset**).
3. Crie uma regra para a branch `main` (no Ruleset, defina *Target branches* como `main` e *Enforcement status* como `Active`).
4. Marque **Require a pull request before merging**.
5. (Opcional, recomendado) Marque **Require approvals** e defina **1** aprovação.
   - *Nota:* com 1 aprovação obrigatória, uma pessoa sempre precisa aprovar o PR da outra antes do merge.
6. Salve as alterações (**Save changes** / **Create**).
