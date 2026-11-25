# CLAUDE.md — Repertório para Missa

Documento de contexto para o Claude Code. Descreve a arquitetura, convenções e fluxos do projeto para que futuras alterações sejam feitas com segurança e consistência.

> **Idioma:** todo o código de domínio (variáveis, tabelas, mensagens, UI) está em **português**. Mantenha esse padrão em novas contribuições.

---

## 1. Visão Geral

PWA para gestão de **repertório musical litúrgico** de missas católicas. Permite cadastrar músicas (cifras/partituras em PDF, YouTube, autores) associadas aos momentos da missa e a datas/tempos litúrgicos, montar o repertório de uma celebração e **gerar um PDF unificado** (cifras ou partituras mescladas em A4) para impressão. Inclui autenticação OAuth, controle de papéis (admin/editor/leitor) e repertórios salvos.

Projeto **monolítico**: um único app Next.js 15 (App Router) com **Supabase** como backend completo (Auth + Postgres + Storage). Não há backend separado — as páginas client falam direto com o Supabase; existe apenas **uma** rota de API server-side (merge de PDFs).

---

## 2. Arquitetura

Padrão **client-heavy / BaaS (Backend-as-a-Service)**.

```
Navegador (PWA, React 19 Client Components)
  ├─ Páginas "use client" → falam DIRETO com o Supabase (supabase-js, chave anon)
  ├─ Service Worker (public/sw.js) — network-first p/ navegações, SWR p/ assets
  └─ POST /api/merge-pdfs → Route Handler (Node) baixa PDFs e mescla com pdf-lib
                │
                ▼
Supabase (BaaS)
  ├─ PostgreSQL + Row Level Security (segurança real vive aqui)
  ├─ Auth (Google / Facebook OAuth)
  └─ Storage (buckets "cifras" e "partituras", PDFs públicos)

Middleware (src/middleware.ts) — roda no Edge, valida sessão e protege rotas.
```

**Princípios arquiteturais (importante para alterações):**
- **Segurança = RLS no Postgres**, não a camada de aplicação. As checagens de `isEditor`/`isAdmin` no front controlam apenas a **exibição** da UI; quem realmente autoriza leitura/escrita são as policies em `supabase/migrations/002_auth_perfis.sql`. Ao adicionar uma nova operação de dados, **verifique/atualize as policies RLS** correspondentes.
- O acesso a dados (CRUD de missas, músicas, repertórios, perfis) é feito **no cliente** via SDK Supabase. Não existe (e não se espera) uma API REST própria para isso.
- A única lógica server-side de negócio é `/api/merge-pdfs` (exige sessão autenticada e só baixa PDFs do host do Supabase Storage — allowlist anti-SSRF).

---

## 3. Stack / Dependências

| Camada | Tecnologia |
|---|---|
| Framework | Next.js **15.5** (App Router) + React **19.2** |
| Linguagem | TypeScript **5** (strict, `target ES2017`) |
| Estilo | Tailwind CSS **v4** (`@tailwindcss/postcss`), `tw-animate-css`, `next-themes` (dark mode) |
| UI | Radix UI (`checkbox`, `label`, `select`, `slot`) no padrão **shadcn/ui**; `class-variance-authority`, `clsx`, `tailwind-merge`; ícones **lucide-react** |
| Backend/BaaS | **Supabase**: `@supabase/supabase-js`, `@supabase/ssr` (Auth, Postgres, Storage) |
| PDFs | **pdf-lib** (mescla server-side) |
| PWA | Web App Manifest (`src/app/manifest.ts`) + Service Worker manual (`public/sw.js`) |
| UX | `nextjs-toploader` (barra de progresso de navegação) |
| Lint | ESLint 9 + `eslint-config-next` |
| Gerenciador de pacotes | **Yarn** (há `yarn.lock`) |

**Dependências externas críticas:**
- **Supabase** — sem ele a aplicação não funciona. Config via `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- **Provedores OAuth** Google e Facebook (configurados no dashboard Supabase).
- YouTube e URLs de PDF: apenas links armazenados / baixados; sem integração de API.
- Não há filas, mensageria, cache distribuído ou outros serviços.

---

## 4. Estrutura de Pastas

```
src/
├── app/                          # App Router (rotas = pastas)
│   ├── page.tsx                  # HOME: monta repertório + gera PDF (fluxo central)
│   ├── layout.tsx                # Layout raiz: ThemeProvider, AuthProvider, Navbar, SW, TopLoader
│   ├── loading.tsx               # UI de loading global
│   ├── globals.css               # Tailwind v4 + variáveis CSS de tema
│   ├── manifest.ts               # Web App Manifest (PWA)
│   ├── login/page.tsx            # Login OAuth (Google/Facebook)
│   ├── auth/callback/route.ts    # Troca "code" OAuth → sessão (GET)
│   ├── api/merge-pdfs/route.ts   # ÚNICA API: mescla PDFs com pdf-lib (POST)
│   ├── cadastro/musica/page.tsx  # Cadastro de música (editor+)
│   ├── musicas/page.tsx          # Listar/editar/excluir músicas (editor+)
│   ├── cifra/[id]/page.tsx       # Cifra digitada com mudança de tom, capotraste, letra e impressão (leitor+)
│   ├── repertorios/page.tsx      # Repertórios salvos + regerar PDF (leitor+)
│   └── admin/usuarios/page.tsx   # Gestão de usuários/papéis (admin)
├── components/
│   ├── auth-provider.tsx         # Context de auth: user, perfil, isAdmin, isEditor, signOut
│   ├── navbar.tsx                # Navegação responsiva, filtrada por papel
│   ├── sw-registrar.tsx          # Registra o service worker
│   ├── cifra.tsx                 # Desenha a cifra digitada (acorde sobre a sílaba, refrão destacado)
│   ├── seletor-tom.tsx           # "− G +" (sem chordsheetjs: a home usa)
│   ├── editor-cifra.tsx          # Colar cifra → ChordPro, tom provável, prévia; prepararCifraParaSalvar()
│   ├── fontes-musica.tsx         # "De onde vem": Gradual Simples, Gradual Romano, Hinário, Missal, outro
│   ├── semanas-indicadas.tsx     # Semanas do tempo em que a música é mais indicada
│   ├── itens-missas.tsx          # Itens de <Select> com as missas agrupadas (santos por mês)
│   └── ui/                       # Componentes shadcn/Radix (button, input, textarea, select, checkbox, label)
├── lib/
│   ├── supabase-browser.ts       # createSupabaseBrowser() — client p/ Client Components (SSR cookies)
│   ├── supabase-server.ts        # createSupabaseServer() — client p/ Server Components/Route Handlers
│   ├── supabase.ts               # client simples legado (evitar; ver Pontos de Atenção)
│   ├── constants.ts              # MOMENTOS_MISSA/ORDEM_MOMENTOS/TEMPOS_LITURGICOS (fonte única)
│   ├── liturgia/                 # MOTOR LITÚRGICO (portado do Cantate): dia litúrgico de qualquer data
│   ├── catalogo.ts               # Catálogo das celebrações com chave estável (portado do Cantate)
│   ├── calendario-missas.ts      # Ponte motor ↔ tabela missas: celebrações da data, contexto, encaixe()
│   ├── fontes.ts                 # Livros, missas do Gradual Simples, semanas, aplicarIndicacao()
│   ├── cifras.ts / tons.ts       # ChordPro, tom provável, transposição, capotraste (portado do Cantate)
│   ├── cifra-linhas.ts           # Cifra em linhas p/ desenhar (tela e PDF); cifraNoTom()
│   ├── cifra-pdf.ts              # Desenha a cifra digitada em A4 com pdf-lib (usado na API)
│   ├── itens-pdf.ts              # Itens do PDF unificado (URL de PDF ou cifra digitada no tom)
│   ├── storage.ts                # helpers de Storage (path da URL pública; remover arquivo)
│   └── utils.ts                  # cn() = twMerge(clsx(...))
└── middleware.ts                 # Gate de autenticação (redirect p/ /login)

supabase/migrations/              # Fonte da verdade do schema (SQL aplicado manualmente)
├── 001_create_tables.sql         # Tabelas, enums, RLS inicial, seed do ano litúrgico 2026 (Ano C)
├── 002_auth_perfis.sql           # perfis, trigger handle_new_user, RLS baseado em papel
├── 003_rename_missas_abrangencia.sql  # datas_liturgicas→missas; campo abrangencia
├── 004_rpc_salvar_repertorio.sql # RPC transacional p/ salvar repertório (atômico)
├── 005_storage_policies.sql      # buckets + policies de Storage (leitura pública; escrita editor/admin)
├── 006_rename_policies_missas.sql # renomeia policies de missas (cosmético)
├── 007_sanitize_tempo_pascal.sql # saneamento de dados: 'Páscoa' → 'Tempo Pascal'
├── 008_repertorio_musica_tipo.sql # formato cifra/partitura por música no repertório
├── 009_calendario_completo.sql   # missas.chave + calendário completo (312 celebrações) + repertorios.data
├── 010_cifra_texto_e_fontes.sql  # cifra digitada, tom, fontes (JSONB), semanas; repertorio_musicas.tom
└── 011_rpc_salvar_repertorio_data_tom.sql # salvar_repertorio com p_data e "tom" por música

public/                           # Ícones PWA, sw.js, favicons, SVGs
```

**Responsabilidades:** `app/` = rotas e UI; `components/` = UI reutilizável + estado de auth; `lib/` = clients Supabase e utilitários; `supabase/migrations/` = schema versionado.

---

## 5. Modelo de Dados (PostgreSQL / Supabase)

Tabelas (ver `supabase/migrations/`):

| Tabela | Descrição |
|---|---|
| `missas` (ex-`datas_liturgicas`) | Celebração. Campos: `nome` (único), `tempo` (o **grupo** do seletor: Advento, Tempo do Natal, Quaresma, Tríduo Pascal, Tempo Pascal, Tempo Comum, Nossa Senhora, Santos e festas, Comuns, Sacramentos, Dias de semana), `ordem` (ordem do ano litúrgico), `chave` (única; a chave do catálogo: `tempo:comum-15`, `santo:10-12`, `comum:martires`, `sacramento:casamento`, `semana:advento`). Desde a 009: o calendário completo (312 celebrações); as 62 do seed antigo mantêm o nome. |
| `musicas` | `titulo`, `autor_letra`, `autor_melodia`, `momento` (enum), `youtube_url`, `cifra_pdf_url`, `partitura_pdf_url`, `abrangencia` (enum), `tempo_liturgico`, `missa_id` (FK opcional), `semana_de`/`semana_ate` (semanas mais indicadas, só em `tempo_liturgico`), `fontes` (JSONB `[{livro, parte, nome_livro, volume}]`), `cifra_chordpro` (cifra digitada em ChordPro), `tom_original`, `tem_cifra` (gerada). |
| `repertorios` | Repertório salvo p/ uma missa. Campos: `nome`, `missa_id`, `tipo_exportacao` ('cifra'\|'partitura'), `data` (data da celebração, opcional). |
| `repertorio_musicas` | Junção N:N repertório↔música (`UNIQUE(repertorio_id, musica_id)`), com `tipo_exportacao` e `tom` (tom escolhido p/ a cifra digitada; nulo = original). |
| `perfis` | Vinculado a `auth.users`. Campos: `nome`, `email`, `role` ('admin'\|'editor'\|'leitor'), `ativo`. |

**Enums:**
- `momento_missa`: `Entrada, Ato Penitencial, Glória, Salmo, Aclamação, Ofertório, Santo, Cordeiro, Comunhão, Ação de Graças, Final` (esta é a **ordem canônica** dos momentos).
- `abrangencia_musica`: `todas` | `tempo_liturgico` | `data_especifica`.

**Regra de negócio `abrangencia`** (CHECK constraint no banco):
- `data_especifica` → `missa_id` obrigatório.
- `tempo_liturgico` → `tempo_liturgico` obrigatório, `missa_id` nulo.
- `todas` → ambos opcionais.

**RLS / papéis:**
- Leitura: usuários autenticados e `ativo`.
- Insert/Update/Delete de `musicas` e `missas`: apenas `editor`/`admin` ativos.
- `repertorios`/`repertorio_musicas`: qualquer autenticado ativo.
- `perfis`: admin gerencia papéis; trigger `handle_new_user` cria perfil ao registrar — **o primeiro usuário vira `admin`**, os demais `leitor`.
- Funções SQL auxiliares: `user_role()`, `user_ativo()`.

**Storage:** buckets `cifras` e `partituras` (PDFs públicos). As policies de Storage estão **versionadas** em `005_storage_policies.sql`: leitura pública; `INSERT`/`UPDATE`/`DELETE` restritos a `editor`/`admin` ativos (mesmo modelo de papéis das tabelas).

---

## 6. Fluxos de Negócio

**A. Autenticação** — `/login` → OAuth Google/Facebook → redireciona p/ `/auth/callback` (`route.ts`) que troca `code` por sessão → `middleware.ts` protege todas as rotas exceto `/login` e `/auth/callback`. `AuthProvider` carrega `perfil` e expõe `isAdmin`/`isEditor`.

**B. Montar repertório + gerar PDF** (`src/app/page.tsx`, fluxo central):
1. Usuário escolhe a **data da missa** (padrão: o próximo domingo). O motor litúrgico (`lib/liturgia`, o mesmo do Cantate, calculado no navegador) diz a celebração; `celebracoesDaData()` lista as possíveis — a do dia, as memórias à escolha e a missa da tarde (vespertina do domingo, vigílias, Ceia do Senhor) — e escolhe a padrão (no sábado e na Quinta-feira Santa, a da tarde). A missa é a linha de `missas` com a mesma `chave`; dias de semana sem celebração própria caem em "Dia de semana do …". Sem data, escolhe-se Tempo/grupo → Missa à mão, como antes.
2. As músicas são carregadas **uma vez** (todas, sem o texto da cifra) e filtradas/ordenadas no cliente por `encaixe()` (`lib/calendario-missas.ts`): 1 própria (missa ou celebração da fonte), 2 do Comum que a celebração usa (`comunsDa`), 3 do tempo **indicada nesta semana** (`semana_de`/`semana_ate`), 4 do tempo, 5 todas. Com data, o tempo e a semana são os do dia (mesmo com a missa trocada à mão).
3. Accordion guiado por momento, com avanço automático ao selecionar (uma música por momento). O painel "Formato e tom por música" escolhe cifra/partitura e, para a cifra digitada, o tom.
4. "Gerar PDF" → se já existe repertório p/ a missa (na mesma data ou sem data), abre **modal de duplicidade** (atualizar / criar novo / apenas gerar). Salva via RPC `salvar_repertorio` (transação atômica, com `p_data` e o tom de cada música) e chama `POST /api/merge-pdfs` com os **itens** (`lib/itens-pdf.ts`): `{ url }` de cifra/partitura em PDF ou `{ cifra }` com o ChordPro da cifra digitada. No formato cifra, a cifra digitada vale mais que o PDF da cifra.
5. `/api/merge-pdfs` baixa cada PDF (allowlist do Storage), normaliza para A4, desenha as cifras digitadas já no tom (`lib/cifra-pdf.ts`, Helvetica do próprio PDF, cabe numa página de 12pt a 9pt) e devolve o arquivo. Ainda aceita o corpo antigo `{ urls }`.

**C. Cadastro/edição de músicas** (`cadastro/musica`, `musicas`; editor+) — upload de PDFs para os buckets `cifras`/`partituras` via `supabase.storage`, captura da URL pública, e insert/update em `musicas`. Edição permite trocar/remover PDFs. Também: **cifra digitada** (colar de qualquer site → `paraChordPro`, tom provável, prévia; grava `cifra_chordpro`/`tom_original`), **fontes** ("De onde vem"; escolher a missa do Gradual Simples ou a celebração preenche a abrangência e as semanas quando ainda não escolhidas — `aplicarIndicacao`) e **semanas mais indicadas**. Na edição, o texto da cifra só é lido ao abrir o formulário; até carregar, salvar não mexe nele.

**C2. Cifra digitada** (`/cifra/[id]?tom=G`; leitor+) — mostra a cifra no tom escolhido (− / +, voltar ao original), sugestão de capotraste, modo letra e impressão (a navbar some no `print`).

**D. Gestão de usuários** (`admin/usuarios`; admin) — alterar `role` e ativar/desativar usuários.

---

## 7. Convenções de Código

- **TypeScript strict**; tipos locais declarados no topo de cada arquivo (`type Missa`, `type Musica`, ...). Não há camada de tipos compartilhada — se um tipo for usado em 2+ lugares, considere centralizar.
- **Alias de import:** `@/*` → `./src/*` (ex.: `@/lib/supabase-browser`, `@/components/ui/button`).
- **Client vs Server:**
  - Páginas interativas começam com `"use client"` e usam `createSupabaseBrowser()`.
  - Server Components / Route Handlers usam `createSupabaseServer()` (de `lib/supabase-server.ts`).
  - **Não** usar `lib/supabase.ts` (client legado sem SSR) em código novo.
- **UI / Tailwind:**
  - Componentes shadcn/ui em `components/ui` (config em `components.json`: style `base-nova`, baseColor `neutral`, ícones `lucide`).
  - Compor classes com `cn()` de `@/lib/utils`.
  - Suporte a **dark mode** via `next-themes` (classe `dark:`). Sempre fornecer variante dark em cores de feedback.
  - Mobile-first; largura típica de página `max-w-lg`/`max-w-3xl` centralizada.
- **Padrão de mensagens de feedback:** estado `mensagem: { tipo: "sucesso" | "erro"; texto: string } | null`, renderizado com classes verde/vermelho (+ variantes dark). Reutilize esse padrão.
- **Constantes de domínio centralizadas:** `MOMENTOS_MISSA`/`ORDEM_MOMENTOS` e `TEMPOS_LITURGICOS` vivem em `@/lib/constants` (fonte única, importada por `page.tsx`, `cadastro/musica` e `musicas`). Os valores **devem casar exatamente** com o banco (enum `momento_missa` e `musicas.tempo_liturgico` — atenção a `'Tempo Pascal'`, não `'Páscoa'`). `missas.tempo` agora é o **grupo** do seletor (inclui Nossa Senhora, Santos e festas, Comuns...); a ponte do tempo do motor para os nomes do app é `tempoDoDia()` em `lib/calendario-missas.ts`. Ao adicionar/alterar tempos ou momentos, mexa **só** nesses arquivos.
- **Código portado do Cantate** (`pastoral_musica`): `lib/liturgia/`, `lib/catalogo.ts`, `lib/cifras.ts`/`lib/tons.ts` e a base de `lib/fontes.ts`. Ao corrigir uma regra litúrgica ou de cifra, corrija nos dois projetos. As chaves do catálogo são as de `missas.chave`: celebração nova no catálogo pede uma migração que a insira em `missas`.
- **Tamanho do JS da home:** a `chordsheetjs` não tem `sideEffects: false`; telas que só mudam o tom importam de `lib/tons.ts` e `components/seletor-tom.tsx` (sem a biblioteca).
- **Idioma:** nomes de domínio, comentários e textos de UI em **português**.
- **Permissões na UI:** páginas restritas checam `isEditor`/`isAdmin` do `useAuth()` e renderizam um aviso ou `router.replace("/")`. Sempre acompanhe com a policy RLS correspondente.

---

## 8. Comandos

**Execução / desenvolvimento:**
```powershell
yarn install        # instalar dependências (usa yarn.lock)
yarn dev            # dev server → http://localhost:3000
```

**Build / produção:**
```powershell
yarn build          # build de produção (next build)
yarn start          # servir o build (next start)
```

**Lint:**
```powershell
yarn lint           # eslint (eslint-config-next, core-web-vitals + typescript)
```

**Testes:** ⚠️ **Não há testes automatizados** nem framework de teste configurado no projeto. Não existe script `test`. Validação é manual via `yarn dev`.

**Setup inicial do Supabase (manual, fora do `yarn`):**
1. Criar projeto no Supabase; copiar URL e anon key para `.env.local` (ver `.env.local.example`).
2. Aplicar **todas** as migrações de `supabase/migrations/` em ordem (001→011) no SQL Editor. A 009–011 são idempotentes (podem rodar de novo). O app novo depende delas: aplique-as **antes** de publicar o código.
3. Os buckets `cifras`/`partituras` e suas policies são criados pela migração `005` (não é mais necessário criar manualmente no dashboard).
4. Configurar provedores OAuth Google e Facebook no dashboard.
5. O primeiro usuário a logar recebe papel `admin` automaticamente.

**Variáveis de ambiente** (`.env.local`):
```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
```

---

## 9. Padrões Utilizados

- **BaaS / client-direct data access** — UI fala direto com o Supabase; sem camada de serviço própria.
- **RLS-first security** — autorização no banco; UI só esconde/exibe.
- **App Router** com Server/Client Components, Route Handlers e Middleware (Next.js 15).
- **Context API** para estado de auth global (`AuthProvider` + `useAuth`).
- **shadcn/ui** (Radix + Tailwind + CVA) para componentes.
- **PWA** com manifest + service worker (network-first p/ navegações HTML; stale-while-revalidate p/ assets; bypass para `/api/`, `/auth/`, `supabase`).
- **Optimistic UI / re-fetch** — após mutações, re-busca a lista (ex.: `fetchMusicas()`), sem cache global de dados.

---

## 10. Pontos de Atenção (dívida técnica conhecida)

Considere ao mexer nestas áreas:

1. **`lib/supabase.ts` é legado** (sem SSR) — não usar em código novo; possível código morto.
2. **Sem testes automatizados** nem framework de teste; validação é manual via `yarn dev`.
3. **Limpeza de Storage é best-effort** — `removeStorageFileByUrl` (em `lib/storage.ts`) loga e segue se falhar; depende da policy de `DELETE` da migração `005` estar aplicada.
4. **Fluxos client-side multi-passo remanescentes** — o salvar-repertório já é atômico (RPC `salvar_repertorio`), mas o cadastro/edição de música ainda faz upload + insert/update sequenciais (não transacionais).

> **Resolvidos na auditoria (código + migrações 004–007):** SSRF/sem-auth em `/api/merge-pdfs` (auth + allowlist); divergência `'Páscoa'`×`'Tempo Pascal'` e constantes duplicadas (→ `lib/constants.ts`); salvar repertório sem transação (→ RPC `salvar_repertorio`); erros de leitura silenciados (agora surfaçados); PDFs órfãos no Storage (→ `lib/storage.ts`); policies de Storage não versionadas (→ `005`); Service Worker com cache fixo `v1` (agora network-first); nomes antigos das policies de `missas` (→ `006`); `favicon.ico` duplicado.

---

## 11. Melhorias Futuras (planejadas, ainda não implementadas)

### Auth inicial via SSR (eliminar o "flash" da navbar)
**Problema:** o estado de auth (usuário + `role`) é resolvido só no cliente, após a hidratação, via `fetchPerfil` (rede). Por isso a navbar — que depende do papel — só aparece depois desse round-trip em loads completos (F5), causando pop-in dos links por papel e layout shift.

**Mitigação atual (implementada):** a navbar não esconde mais a barra inteira durante `loading`; renderiza a casca (`h-14` reservada) com os links base (leitor) e um avatar placeholder, e os links de editor/admin preenchem quando o perfil carrega. Resolve o sumiço da barra e o layout shift; resta apenas os links por papel surgindo um instante depois, só no F5.

**Solução definitiva (opção 4, não implementada):** buscar sessão + perfil **no servidor** (o `layout.tsx` já é Server Component; `createSupabaseServer()` e os cookies SSR já existem) e injetar `initialUser`/`initialPerfil` como props no `AuthProvider`, que passa a iniciar com `loading=false`. A navbar sai correta (inclusive editor/admin) no primeiro HTML, sem gate, sem flash e com hidratação consistente. Arquivos afetados: `layout.tsx` (async + fetch), `auth-provider.tsx` (props iniciais + guard no `onAuthStateChange` para evitar refetch), `navbar.tsx` (remover o resíduo de `loading`). Trade-off: latência migra para o TTFB (cacheável por request) e exige cuidado com hydration mismatch. Vale a pena fazer junto com qualquer outra migração de auth para SSR.

---

_Ao concluir uma alteração: rode `yarn lint` e valide manualmente com `yarn dev`. Mudanças de schema vão para uma nova migração em `supabase/migrations/` (numeração sequencial) e exigem ajuste das policies RLS quando envolvem novas operações de dados._
