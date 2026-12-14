# DumLove 💕

Aplicativo privado para casais registrarem sua história, guardarem memórias e planejarem o futuro juntos. Produto da **DUMTech**.

PWA estático (HTML5 + CSS3 + JavaScript puro) sobre **Supabase** (banco, autenticação e armazenamento). Sem frameworks, sem build obrigatório — publica em qualquer host estático e instala como aplicativo no Android, iPhone e Windows.

---

## ✨ O que já está pronto (v1 — núcleo)

- **Onboarding** de primeiro acesso e **autenticação** (criar conta, entrar, recuperar senha).
- **Conexão do casal**: um usuário cria o espaço e gera um **convite** (código/link); o par entra com o código. Cada casal tem seus próprios dados isolados.
- **Início — Nossa História**: foto de capa, nomes, data de início, **contador dinâmico** (dias/horas/minutos/segundos), **próxima data especial** (aniversário e mêsversário), atalhos e memórias recentes.
- **Nossa História (linha do tempo)**: marcos com título, descrição, data, categoria, local e fotos.
- **Memórias**: galeria privada com upload de fotos, álbuns, busca, categorias e visualização em tela cheia.
- **Planos** (aba única com seções):
  - **Presentes**: ideias de presente com foto, link, preço, para quem, favoritos e status (ideia / presenteado).
  - **Lugares**: passeios, viagens e restaurantes com foto, link, custo, local, data pretendida e status (quer ir / já fomos).
  - **Datas especiais**: datas personalizadas (namoro, aniversário, casamento, noivado...) com **contagem regressiva**, recorrência anual e destaque no Início.
- **Lousa compartilhada**: quadro de desenho **em tempo real** entre o casal (via Supabase Realtime), **persistente** (reabre como ficou), com paleta de cores, borracha, espessuras, **desfazer** e **limpar**.
- **Nós**: perfil, par, convite e configurações (sair do casal, sair da conta) — acessível pelo avatar no topo (celular) e no rodapé do menu (desktop).
- **PWA de verdade**: `manifest`, Service Worker, ícones, splash, modo standalone, estratégia de cache, atualização controlada.
- **Offline**: abre e navega pelo que já foi carregado; cria marcos/memórias offline e **sincroniza** quando a conexão volta; banners de status.
- **Segurança**: Supabase Auth + **Row Level Security** por casal + Storage privado com políticas de acesso.

> Próximas áreas previstas (ainda não implementadas): **Nosso Futuro**, **Diário** e **Experiências**, além de **exclusão de conta** via Edge Function. A arquitetura já está preparada para recebê-las.

---

## 🚀 Como configurar (passo a passo)

### 1. Criar o projeto no Supabase
1. Acesse [supabase.com](https://supabase.com) → **New project**.
2. Em **Project Settings → API**, copie:
   - **Project URL**
   - **anon public** (chave pública — pode ficar no front-end)

### 2. Preencher as credenciais
Abra **`config.js`** na raiz e substitua os valores:

```js
window.DUMLOVE_CONFIG = {
  SUPABASE_URL: "https://seu-projeto.supabase.co",
  SUPABASE_ANON_KEY: "sua-chave-anon-publica",
};
```

> ⚠️ Nunca coloque a chave **service_role** aqui. Apenas a **anon public**.

### 3. Criar o banco e as políticas
No Supabase, vá em **SQL Editor** → cole todo o conteúdo de **`supabase/schema.sql`** → **Run**.
Isso cria tabelas, funções, RLS e o bucket de Storage `media` (privado).

> **Já tinha rodado o schema antes?** Para adicionar as áreas novas (Planos, Datas e Lousa) **sem reexecutar tudo**, rode apenas **`supabase/migration_plans_board.sql`** no SQL Editor. A **Lousa em tempo real** usa Realtime **Broadcast** — não precisa ativar replicação nem configurar nada a mais.

### 3.1 Correção de confiabilidade (projetos já existentes)
Se o banco já estava configurado, rode também **`supabase/migration_reliability.sql`** no SQL Editor. Essa migração serializa resgates simultâneos de convite para impedir que duas pessoas ocupem a segunda vaga ao mesmo tempo.

### 4. Autenticação (recomendado)
Em **Authentication → Providers → Email**: mantenha o e-mail/senha ativo.
- Para testes rápidos, você pode **desativar "Confirm email"** (o app também lida com confirmação ativada).
- Em **Authentication → URL Configuration**, adicione a URL do seu site em **Redirect URLs** (necessário para o link de recuperação de senha).

### 5. Pronto
Abra o app. Se faltar configuração, a própria tela inicial avisa o que fazer.

---

## 🖥️ Rodar localmente

Requer apenas Node.js (para o servidor de desenvolvimento):

```bash
npm run dev      # http://localhost:5173
```

Ou use qualquer servidor estático (ex.: `python -m http.server`). Não há etapa de build.

**Validação do projeto:**
```bash
npm run check    # sintaxe dos módulos, JSON e consistência do Service Worker
```

**Regerar os ícones** (a partir de `assets/icons/icon.svg`):
```bash
npm run icons
```

---

## 📲 Instalar como aplicativo

- **Android (Chrome)**: menu → *Instalar app* / *Adicionar à tela inicial*.
- **iPhone (Safari)**: Compartilhar → *Adicionar à Tela de Início*.
- **Windows (Chrome/Edge)**: ícone de instalar na barra de endereço.

Depois de instalado, abre em tela cheia pelo ícone, sem aparência de navegador.

> PWA exige **HTTPS** em produção (o Service Worker não roda em `http://`, exceto `localhost`).

---

## ☁️ Publicar (deploy)

Qualquer host estático com HTTPS serve: **Netlify, Vercel, Cloudflare Pages, GitHub Pages, Supabase Hosting**, etc. Basta subir a pasta do projeto (com o `config.js` preenchido).

Ao publicar uma **nova versão do código**, altere `CACHE_VERSION` em `sw.js` para forçar a atualização do cache nos dispositivos.

---

## 🧱 Arquitetura

```
index.html            App shell + registro de scripts
config.js             Credenciais do Supabase (network-first, nunca cacheado fixo)
manifest.json         Manifesto PWA
sw.js                 Service Worker (cache do shell, imagens e offline)
css/                  tokens · base · components · screens
js/
  app.js              Bootstrap: shell, navegação, auth, offline
  lib/                supabase, store, router, db, cache, outbox, media, ui, icons, dates, uploader, viewer
  screens/            setup, auth, profile, couple, home, timeline, memories, nos
assets/               ícones, fonte (Fraunces, self-hosted), Supabase vendorizado
supabase/schema.sql   Banco + RLS + Storage
scripts/              serve · check · generate-icons
```

**Fluxo de dados:** o cliente fala direto com o Supabase. A leitura usa cache (localStorage) para abrir offline; as criações offline vão para uma fila (IndexedDB) e são reenviadas ao reconectar. Imagens usam URLs assinadas (bucket privado) e ficam disponíveis offline depois de vistas (cache do Service Worker).

---

## 🔒 Segurança

- **RLS** em todas as tabelas: um usuário só acessa dados do **próprio casal**.
- Entrada no casal por **função `security definer`** (`redeem_invitation`), evitando exposição de convites.
- **Storage privado**: arquivos sob `couple_id/...` e avatares sob `avatars/user_id/...`, validados por política.
- A chave no front-end é a **anon public**; a segurança real está nas políticas do Supabase, não no JavaScript.

---

## 🗺️ Roadmap

- Áreas: Nosso Futuro, Diário (privado/compartilhado), Datas Especiais (calendário + lembretes), Experiências.
- Notificações push (datas especiais).
- Planos Free/Premium (limites de armazenamento e recursos).
- **Exclusão total da conta** de autenticação (requer uma *Edge Function* com `service_role` — fora do escopo estático; hoje o app oferece *sair do casal* e *sair da conta*).

---

© DUMTech · DumLove v0.1.0
