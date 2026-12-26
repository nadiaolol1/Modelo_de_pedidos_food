# Guia de Colaboração — `food01`

Este repositório é mantido em dupla. Siga este fluxo para manter o histórico organizado e evitar conflitos ao atualizar o projeto.

## 1. Acesso ao repositório (para a parceira)

Antes de tudo, quem é dona do repositório (`nadiaolol1`) precisa adicionar a parceira no GitHub:

1. Acesse o repositório no GitHub: `https://github.com/nadiaolol1/food01`
2. Vá em **Settings** → **Collaborators** → **Add people**
3. Digite o usuário ou e-mail do GitHub da parceira e envie o convite
4. A parceira precisa **aceitar o convite** (no e-mail ou nas notificações do GitHub)

Depois de aceitar, ela pode clonar o repositório na máquina dela:

```powershell
git clone https://github.com/nadiaolol1/food01.git
cd food01
```

E configurar o nome e e-mail dela no Git (uma única vez):

```powershell
git config --global user.name "usuario-dela"
git config --global user.email "email-dela@exemplo.com"
```

---

## 2. Fluxo diário para atualizar o site

Sempre siga essa ordem para não sobrescrever o trabalho da outra pessoa:

1. **Baixe as atualizações mais recentes antes de começar:**
   ```powershell
   git pull --rebase origin main
   ```
2. **Faça suas modificações** nos arquivos (`index.html`, imagens em `img/`, etc.).
3. **Confira o que foi alterado:**
   ```powershell
   git status
   ```
4. **Adicione e crie um commit com mensagem clara:**
   ```powershell
   git add .
   git commit -m "feat: descrição curta do que foi feito"
   ```
5. **Envie para o GitHub:**
   ```powershell
   git push origin main
   ```

> **Dica:** Para mudanças maiores (ex.: reformular uma seção inteira), crie uma branch separada antes de editar:
> ```powershell
> git checkout -b feat/nome-da-melhoria
> ```
> Depois suba com `git push -u origin feat/nome-da-melhoria` e faça o **Pull Request** no GitHub para revisar antes de juntar na `main`.

---

## 3. Padrão de mensagens de commit

Use prefixos curtos para facilitar o histórico:

- `feat:` — nova funcionalidade, novo item no cardápio ou nova seção
- `fix:` — correção de erro visual, link quebrado ou preço errado
- `style:` — ajustes de cores, fontes, espaçamento ou layout
- `docs:` — atualização de `README.md` ou documentação
- `chore:` — organização de arquivos, imagens ou configurações

**Exemplos:**
- `feat: adiciona novos sabores na seção Gourmet`
- `fix: corrige botão Pedir no layout mobile`
- `style: ajusta espaçamento do rodapé`

---

## 4. Se der conflito ao dar `git push`

Se o Git avisar que o remoto tem alterações novas (`Updates were rejected`):

1. Rode `git pull --rebase origin main`
2. Se aparecer conflito em algum arquivo, resolva escolhendo o código final desejado, depois rode:
   ```powershell
   git add .
   git rebase --continue
   git push origin main
   ```
