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
  ├─ Service Worker (public/sw.js) — só o próprio app: network-first p/ navegações, SWR p/ assets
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
│   ├── momentos/page.tsx         # Momentos da paróquia: criar, renomear, juntar, apagar sem uso (editor+)
│   ├── cifra/[id]/page.tsx       # Cifra digitada com mudança de tom, capotraste, letra e impressão (leitor+)
│   ├── repertorios/page.tsx      # Repertórios salvos + regerar PDF (leitor+)
│   └── admin/usuarios/page.tsx   # Gestão de usuários/papéis (admin)
├── components/
│   ├── auth-provider.tsx         # Context de auth: user, perfil, isAdmin, isEditor, signOut
│   ├── navbar.tsx                # Navegação responsiva, filtrada por papel
│   ├── logo.tsx                  # Ícone do app em SVG (navbar, home, login); `centralizado` p/ dentro de círculo
│   ├── sw-registrar.tsx          # Registra o service worker
│   ├── cifra.tsx                 # Desenha a cifra digitada (acorde sobre a sílaba, refrão, marcas "1." e "R.")
│   ├── seletor-tom.tsx           # "− G +" (sem chordsheetjs: a home usa)
│   ├── editor-cifra.tsx          # Colar cifra → ChordPro, tom provável, prévia, "Passar para minúsculas";
│   │                             #   cifraParaEditar() (acordes em cima) e prepararCifraParaSalvar()
│   ├── seletor-momentos.tsx      # Momentos da música (vários) + "Outro momento" (cria o da paróquia)
│   ├── use-momentos-paroquia.ts  # Hook: momentos da paróquia e criar()
│   ├── instalar-app.tsx          # Início: "Instale o app" (botão do navegador ou passo a passo; "Agora não" = 7 dias)
│   ├── aviso-de-permissao.tsx    # "Carregando..." enquanto o perfil carrega; depois, o aviso de sem permissão
│   ├── fontes-musica.tsx         # "De onde vem": Gradual Simples, Gradual Romano, Hinário, Missal, outro
│   ├── semanas-indicadas.tsx     # Semanas do tempo em que a música é mais indicada
│   ├── seletor-de-missa.tsx      # Seletor de missa com busca (sem acento; nome, data "08/12", grupo);
│                                 #   tela cheia no celular, janela no computador; "voltar" fecha
│   └── ui/                       # Componentes shadcn/Radix (button, input, textarea, select, checkbox, label)
├── lib/
│   ├── supabase-browser.ts       # createSupabaseBrowser() — client p/ Client Components (SSR cookies)
│   ├── supabase-server.ts        # createSupabaseServer() — client p/ Server Components/Route Handlers
│   ├── supabase.ts               # client simples legado (evitar; ver Pontos de Atenção)
│   ├── constants.ts              # TEMPOS_LITURGICOS/TEMPOS_DAS_MISSAS (fonte única)
│   ├── momentos.ts               # MOMENTOS_DA_MISSA (ordem da celebração), rótulo/ordem dos da paróquia
│   ├── tipos-de-missa.ts         # Dominical/ferial/livre: momentos do tipo, incluir/mover, avisos (Glória, Aleluia)
│   ├── minusculas.ts             # Letra, título e autores em maiúsculas → minúsculas (portado do Cantate)
│   ├── formulario.ts             # evitarEnterQueSalva() (Enter num campo não envia o formulário)
│   ├── instalacao.ts             # PWA: beforeinstallprompt, plataforma, instalar() (portado do Cantate)
│   ├── liturgia/                 # MOTOR LITÚRGICO (portado do Cantate): santoral e dia litúrgico de qualquer data
│   ├── catalogo.ts               # Catálogo das celebrações com chave estável (portado do Cantate)
│   ├── missas.ts                 # Missas: grupos dos seletores, contexto da missa, encaixe() das músicas
│   ├── fontes.ts                 # Livros, missas do Gradual Simples, semanas, aplicarIndicacao()
│   ├── cifras.ts / tons.ts       # ChordPro, tom provável, transposição, capotraste (portado do Cantate)
│   ├── cifra-linhas.ts           # Cifra em linhas p/ desenhar (tela e PDF); cifraNoTom()
│   ├── cifra-pdf.ts              # Desenha a cifra digitada em A4 com pdf-lib (usado na API); marcas "1."/"R." em negrito
│   ├── itens-pdf.ts              # Itens do PDF unificado (URL de PDF ou cifra digitada no tom)
│   ├── storage.ts                # helpers de Storage (path da URL pública; remover arquivo)
│   ├── banco-local.ts            # BANCO_LOCAL (Supabase em 127.0.0.1) e os usuários de teste do seed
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
├── 009_calendario_completo.sql   # missas.chave/tempos + todas as missas do ano (312), por tempo
├── 010_cifra_texto_e_fontes.sql  # cifra digitada, tom, fontes (JSONB), semanas; repertorio_musicas.tom
└── 011_momentos_e_tipos_de_missa.sql # momentos da paróquia, vários por música, tipo de missa,
                                  #   momento e posição no repertório; salvar_repertorio com tudo isso
supabase/config.toml              # Supabase local (`supabase start`), portas 5542x
supabase/seed.sql                 # Banco local de testes (só local): usuários, músicas, repertórios
supabase/teste/enviar-pdfs.mjs    # Cria no Storage local os PDFs que o seed cita

public/                           # Ícones PWA, sw.js, favicons, SVGs
```

**Responsabilidades:** `app/` = rotas e UI; `components/` = UI reutilizável + estado de auth; `lib/` = clients Supabase e utilitários; `supabase/migrations/` = schema versionado.

---

## 5. Modelo de Dados (PostgreSQL / Supabase)

Tabelas (ver `supabase/migrations/`):

| Tabela | Descrição |
|---|---|
| `missas` (ex-`datas_liturgicas`) | Celebração (o repertório é de uma missa, **não de uma data**). Campos: `nome` (único), `tempos` (TEXT[]: os tempos litúrgicos em que a missa aparece na tela inicial), `tempo` (o tempo principal; nulo nos Comuns e sacramentos), `ordem`, `chave` (única; a chave do catálogo: `tempo:comum-15`, `santo:10-12`, `comum:martires`, `sacramento:casamento`, `semana:advento`). Desde a 009: as 312 celebrações do ano; as 62 do seed antigo mantêm o nome. Domingos e solenidades ficam no seu tempo; Nossa Senhora e santos em **todos os tempos em que podem cair** (Santo André: Advento e Tempo Comum; calculado pelo motor de 2000 a 2099); sacramentos em todos menos o Tríduo; Comuns em nenhum (`tempos` vazio: só no cadastro de músicas); um "Dia de semana do …" por tempo. |
| `musicas` | `titulo`, `autor_letra`, `autor_melodia`, `momentos` (TEXT[]: um ou mais; o nome do momento da missa, "Entrada", ou "p:<id>" do momento da paróquia; CHECK `momentos_validos`), `momento` (enum, **obsoleta** desde a 011: um trigger copia para `momentos` o que o app antigo gravar), `youtube_url`, `cifra_pdf_url`, `partitura_pdf_url`, `abrangencia` (enum), `tempo_liturgico`, `missa_id` (FK opcional), `semana_de`/`semana_ate` (semanas mais indicadas, só em `tempo_liturgico`), `fontes` (JSONB `[{livro, parte, nome_livro, volume}]`), `cifra_chordpro` (cifra digitada em ChordPro), `tom_original`, `tem_cifra` (gerada). |
| `momentos_paroquia` | Momentos próprios da paróquia ("Homenagem às mães"): `nome` (único sem caixa). Editor/admin criam, renomeiam, juntam (RPC `juntar_momentos`) e apagam; um trigger impede apagar o que alguma música usa. |
| `repertorios` | Repertório salvo p/ uma missa. Campos: `nome`, `missa_id`, `tipo_exportacao` ('cifra'\|'partitura'), `tipo_missa` ('dominical' = domingo, solenidade ou festa \| 'ferial' \| 'livre'). |
| `repertorio_musicas` | As músicas do repertório, na ordem: `posicao`, `momento` (o nome mostrado na montagem), `tipo_exportacao` e `tom` (tom escolhido p/ a cifra digitada; nulo = original). A mesma música pode estar em dois momentos (sem UNIQUE desde a 011). |
| `perfis` | Vinculado a `auth.users`. Campos: `nome`, `email`, `role` ('admin'\|'editor'\|'leitor'), `ativo`. |

**Enums:**
- `momento_missa`: só a coluna obsoleta `musicas.momento` usa. Os momentos da missa, na ordem da celebração, estão em `MOMENTOS_DA_MISSA` (`lib/momentos.ts`) e no CHECK `momentos_validos`: `Entrada, Ato Penitencial, Kyrie, Glória, Salmo, Sequência, Aclamação, Ofertório, Santo, Cordeiro, Comunhão, Pós-comunhão, Final` ("Ação de Graças" do enum antigo virou "Pós-comunhão" na 011).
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
1. Usuário escolhe o **Tempo** (só os tempos litúrgicos: `TEMPOS_DAS_MISSAS`) e a **Missa** daquele tempo (`missas.tempos`), agrupada por `gruposDasMissas()` (`lib/missas.ts`): Domingos e solenidades (no fim, as solenidades de data fixa: São José, Assunção, Aparecida, Todos os Santos...), Nossa Senhora, Santos · Mês (com a data: "22/11 · Santa Cecília"), Sacramentos, Dia de semana. Sem tempo, aparecem todas as missas (menos os Comuns). Não há data: o repertório vale para a missa em qualquer ano.
2. As músicas são carregadas **uma vez** (todas, sem o texto da cifra) e filtradas/ordenadas no cliente por `encaixe()` (`lib/missas.ts`): 1 própria (missa ou celebração da fonte), 2 do Comum que a celebração usa (`comunsDa`), 3 do tempo **indicada nesta semana** (`semana_de`/`semana_ate`; a semana vem do número do domingo: 15º Domingo → semana 15), 4 do tempo, 5 todas. O tempo das músicas é o **escolhido** na tela (Santo André no Advento traz as do Advento; no Tempo Comum, as do Tempo Comum); sem tempo escolhido, o tempo principal da missa.
3. **Tipo de missa** (`lib/tipos-de-missa.ts`, como no Cantate): "Domingo, solenidade ou festa", "Ferial (dia de semana)" (sem Glória nem Pós-comunhão; os dois com o Kyrie depois do Ato Penitencial, como no Cantate) ou "Livre" (vazio). Vem pela missa (`tipoSugerido`: pelo grau no catálogo) e dá para trocar; trocar mantém as músicas escolhidas. Nos domingos do Advento e da Quaresma (e Ramos) o Glória sai do modelo; na Páscoa e em Pentecostes entra a Sequência. Cada momento é um item do accordion (com avanço automático) e mostra as músicas com aquele momento; "Incluir momento" (o da missa entra no lugar dele, `lugarNaMissa`; o da paróquia ou de outro nome, onde quem monta escolhe), mover para qualquer posição e remover. Avisos (não bloqueiam): Glória incluído num domingo do Advento/Quaresma (com "Remover") e "Aleluia" na aclamação na Quaresma e no Tríduo (menos a Vigília). O painel "Formato e tom por música" escolhe cifra/partitura e, para a cifra digitada, o tom.
4. "Gerar PDF" → se já existe repertório p/ a missa, abre **modal de duplicidade** (atualizar / criar novo / apenas gerar). Salva via RPC `salvar_repertorio` (transação atômica, com o tipo de missa e, de cada música, o momento, a posição e o tom) e chama `POST /api/merge-pdfs` com os **itens** (`lib/itens-pdf.ts`): `{ url }` de cifra/partitura em PDF ou `{ cifra }` com o ChordPro da cifra digitada. No formato cifra, a cifra digitada vale mais que o PDF da cifra.
5. `/api/merge-pdfs` baixa cada PDF (allowlist do Storage), normaliza para A4, desenha as cifras digitadas já no tom (`lib/cifra-pdf.ts`, Helvetica do próprio PDF, cabe numa página de 12pt a 9pt) e devolve o arquivo. Ainda aceita o corpo antigo `{ urls }`.

**C. Cadastro/edição de músicas** (`cadastro/musica`, `musicas`; editor+) — upload de PDFs para os buckets `cifras`/`partituras` via `supabase.storage`, captura da URL pública, e insert/update em `musicas`. Edição permite trocar/remover PDFs. Também: **cifra digitada** (colar de qualquer site → `paraChordPro`, tom provável, prévia; grava `cifra_chordpro`/`tom_original`), **fontes** ("De onde vem"; escolher a missa do Gradual Simples ou a celebração preenche a abrangência e as semanas quando ainda não escolhidas — `aplicarIndicacao`) e **semanas mais indicadas**. **Momentos**: um ou mais (`SeletorDeMomentos`); "Outro momento" cria um momento da paróquia (ou usa o que já existe com o mesmo nome). **Passar para minúsculas** (`lib/minusculas.ts`): com a letra em maiúsculas, passa a letra, o título e os autores, com os acordes no lugar; dá para desfazer. Na edição, o texto da cifra só é lido ao abrir o formulário (até carregar, salvar não mexe nele) e volta com os acordes em cima da letra (`cifraParaEditar`); sem mexer nele, a cifra é salva como estava. O Enter num campo de uma linha não envia o formulário (`evitarEnterQueSalva`).

**C2. Momentos da paróquia** (`/momentos`; editor+) — lista com quantas músicas usam cada um; criar, renomear (muda em todas as músicas, porque elas guardam o id), "Juntar com" outro da paróquia ou da missa (RPC `juntar_momentos`) e apagar só os sem uso.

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
- **Constantes de domínio centralizadas:** `TEMPOS_LITURGICOS` (das músicas) e `TEMPOS_DAS_MISSAS` (do seletor da tela inicial: os mesmos e o Tríduo Pascal) vivem em `@/lib/constants`; os momentos da missa, em `MOMENTOS_DA_MISSA` (`@/lib/momentos`). Os valores **devem casar exatamente** com o banco (CHECK `momentos_validos`, `musicas.tempo_liturgico`, `missas.tempo`/`tempos` — atenção a `'Tempo Pascal'`, não `'Páscoa'`); momento da missa novo pede migração que atualize `momentos_validos`. Nossa Senhora, santos, Comuns e sacramentos **não são tempos**: são grupos dentro do seletor de missas (`gruposDasMissas`, pela chave e pelo catálogo). Ao adicionar/alterar tempos ou momentos, mexa **só** nesses arquivos.
- **Código portado do Cantate** (`pastoral_musica`): `lib/liturgia/`, `lib/catalogo.ts`, `lib/cifras.ts`/`lib/tons.ts`, `lib/minusculas.ts`, a base de `lib/fontes.ts` e as regras de `lib/tipos-de-missa.ts` (modelos, `lugarNaMissa`, avisos). O `lib/cifras.ts` é o do Cantate formatado com Prettier (largura 100), com os tons em `lib/tons.ts`: para trazer uma correção, aplique o mesmo diff. Ao corrigir uma regra litúrgica ou de cifra, corrija nos dois projetos. No app, o motor não roda na tela (não há data): o catálogo usa o santoral dele, e a migração 009 foi gerada com ele (os tempos de cada santo). As chaves do catálogo são as de `missas.chave`: celebração nova no catálogo pede uma migração que a insira em `missas` com os seus `tempos`.
- **Tamanho do JS da home:** a `chordsheetjs` não tem `sideEffects: false`; telas que só mudam o tom importam de `lib/tons.ts` e `components/seletor-tom.tsx` (sem a biblioteca).
- **Idioma:** nomes de domínio, comentários e textos de UI em **português**.
- **Permissões na UI:** páginas restritas checam `isEditor`/`isAdmin` do `useAuth()` e renderizam `<AvisoDePermissao carregando={loading} />` ("Carregando..." enquanto o perfil carrega, senão o aviso) ou `router.replace("/")`. Sempre acompanhe com a policy RLS correspondente.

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

**Banco local de testes** (Docker + Supabase CLI; o `.env.local` continua apontando para a nuvem):
```bash
npx supabase start                    # sobe o Supabase local (portas 5542x: API 55421, Studio 55423)
npx supabase db reset                 # refaz o banco: migrações 001→011 + supabase/seed.sql
node supabase/teste/enviar-pdfs.mjs   # cria no Storage local os PDFs que o seed cita
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55421 NEXT_PUBLIC_SUPABASE_ANON_KEY=<ANON_KEY do `supabase status`> yarn dev
```
- As variáveis do processo valem mais que as do `.env.local` (o Next não as sobrescreve).
- O seed (`supabase/seed.sql`) cobre o máximo de casos: 7 usuários (admin, editor, leitor, inativos, sem nome, nome longo), 8 momentos da paróquia (2 sem uso), uma missa criada à mão, 70 músicas (todos os momentos, abrangências, tempos e semanas, fontes, cifra digitada/PDF/partitura/só YouTube/nada, tons difíceis, letra em maiúsculas, cifra longa, PDF que não existe, cadastro do app antigo) e 11 repertórios (com avisos, formato antigo, vazio, momentos inventados). A lista dos casos está no topo do arquivo.
- Com o Supabase em 127.0.0.1/localhost (`lib/banco-local.ts`), o login mostra botões para entrar como Admin, Editor, Leitor e Inativo (senha de todos: `teste123`), e o merge de PDFs aceita o Storage em `http`. Em produção (https de supabase.co) nada disso aparece.
- A `supabase/config.toml` usa portas próprias (5542x) para não colidir com o Supabase local do Cantate (5432x).

---

## 9. Padrões Utilizados

- **BaaS / client-direct data access** — UI fala direto com o Supabase; sem camada de serviço própria.
- **RLS-first security** — autorização no banco; UI só esconde/exibe.
- **App Router** com Server/Client Components, Route Handlers e Middleware (Next.js 15).
- **Context API** para estado de auth global (`AuthProvider` + `useAuth`).
- **shadcn/ui** (Radix + Tailwind + CVA) para componentes.
- **PWA** com manifest + service worker (network-first p/ navegações HTML; stale-while-revalidate p/ assets; bypass para outras origens — o Supabase — e para `/api/` e `/auth/`). **Nunca** guardar respostas do banco no SW: com stale-while-revalidate, a consulta seguinte voltava com a resposta anterior (cache `v3` desde a 011; o bypass antes era por "supabase" no endereço, que não pega um Supabase local).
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
