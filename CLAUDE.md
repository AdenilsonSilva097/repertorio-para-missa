# CLAUDE.md — Repertório para Missa

Documento de contexto para o Claude Code. Descreve a arquitetura, convenções e fluxos do projeto para que futuras alterações sejam feitas com segurança e consistência.

> **Idioma:** todo o código de domínio (variáveis, tabelas, mensagens, UI) está em **português**. Mantenha esse padrão em novas contribuições.

---

## 1. Visão Geral

PWA para gestão de **repertório musical litúrgico** de missas católicas. Permite cadastrar músicas (cifras/partituras em PDF, YouTube, autores) associadas aos momentos da missa e a datas/tempos litúrgicos, montar o repertório de uma celebração (ou de um tempo inteiro) e **gerar o PDF** (letras, cifras ou partituras; A4 ou celular, em colunas ou uma por folha) para imprimir ou mandar. Inclui autenticação OAuth, controle de papéis (admin/editor/leitor) e repertórios salvos.

Projeto **monolítico**: um único app Next.js 15 (App Router) com **Supabase** como backend completo (Auth + Postgres + Storage). Não há backend separado — as páginas client falam direto com o Supabase; existe apenas **uma** rota de API server-side (merge de PDFs).

---

## 2. Arquitetura

Padrão **client-heavy / BaaS (Backend-as-a-Service)**.

```
Navegador (PWA, React 19 Client Components)
  ├─ Páginas "use client" → falam DIRETO com o Supabase (supabase-js, chave anon)
  ├─ Service Worker (public/sw.js, só em produção) — só o próprio app: network-first p/ navegações,
  │    SWR p/ assets, trocas de tela (RSC) direto à rede; versão nova espera o "Atualizar"
  └─ POST /api/merge-pdfs → Route Handler (Node) baixa PDFs e desenha o PDF do repertório com pdf-lib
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
│   ├── page.tsx                  # HOME (Montar): estado da montagem; a tela vem de components/montagem/
│   ├── layout.tsx                # Layout raiz: ThemeProvider, AuthProvider, ConfirmacaoProvider, Navegacao, SW, TopLoader; fontes
│   ├── loading.tsx               # UI de loading global
│   ├── globals.css               # Tailwind v4 + variáveis CSS de tema
│   ├── manifest.ts               # Web App Manifest (PWA)
│   ├── login/page.tsx            # Login OAuth (Google/Facebook)
│   ├── auth/callback/route.ts    # Troca "code" OAuth → sessão (GET)
│   ├── api/merge-pdfs/route.ts   # ÚNICA API: o PDF do repertório com pdf-lib (POST): com as opções da folha,
│   │                             #   lib/folheto-pdf.ts; sem elas, os PDFs mesclados em A4 (o corpo de antes)
│   ├── cadastro/musica/page.tsx  # Só redireciona para /musicas/nova (o endereço antigo)
│   ├── musicas/page.tsx          # Lista das músicas: busca (título, autor ou letra: o trecho achado), filtros em
│   │                             #   fichas (Momento, Tempo, Missa, Todas as missas, Fonte, O que tem), autores e
│   │                             #   onde vale (leitor+)
│   ├── musicas/nova/page.tsx     # Cadastrar música (FormularioMusica; editor+)
│   ├── musicas/[id]/page.tsx     # A música: Cifra (no app)/Ouvir/Partitura, o começo da letra (→ a letra
│   │                             #   completa), quando cantar e de onde vem; "Editar" e o cadastro p/ editor+ (leitor+)
│   ├── musicas/[id]/editar/page.tsx # Editar: só o formulário; excluir no menu ⋮ (editor+)
│   ├── momentos/page.tsx         # Momentos da paróquia (2ª aba de Músicas): criar, renomear, juntar, apagar (editor+)
│   ├── cifra/[id]/page.tsx       # Cifra digitada: tom, letra (?modo=letra; só a letra, sem acordes: só ela),
│   │                             #   tamanho da letra, tela acesa, "Compartilhar" (o PDF), impressão; do salvo
│   │                             #   (?canto=N), "Anterior"/"Próximo" (leitor+)
│   ├── repertorios/page.tsx      # Salvos: "Missas · Tempos", por tempo, com a cor; cada um abre a página dele;
│   │                             #   "PDF" abre a folha (leitor+)
│   ├── repertorios/[id]/page.tsx # O repertório salvo: os cantos na ordem da missa (abrir um guarda o roteiro da
│   │                             #   cifra), "Editar", PDF (a folha), "Compartilhar"; no ⋮, "Usar em outra missa"
│   │                             #   (não no do tempo) e "Excluir…" (leitor+)
│   ├── conta/page.tsx            # Conta: tema, usuários (admin), instalar o app, sair
│   └── admin/usuarios/page.tsx   # Gestão de usuários/papéis (admin; entra pela Conta)
├── components/
│   ├── auth-provider.tsx         # Context de auth: user, perfil, isAdmin, isEditor, signOut
│   ├── navegacao.tsx             # Abas: embaixo no celular, no alto no computador; useSemAbas()
│   ├── cabecalho.tsx             # Cabeçalho das telas (barra do alto no celular, com voltar e ações)
│   ├── aviso.tsx                 # Mensagem sucesso/erro/alerta; deixarRecado()/pegarRecado() entre telas
│   ├── menu-acoes.tsx            # Menu ⋮ (excluir e outras ações longe do botão principal)
│   ├── confirmacao.tsx           # useConfirmar(): a confirmação do app (folha no celular, janela no computador)
│   ├── etiqueta-do-formato.tsx   # O que sai de um canto ("Cifra · G", "Só o título"): Revisar e página do salvo
│   ├── gerar-pdf.tsx             # FolhaDoPdf: a folha "Gerar PDF" (papel, jeito, Ordinário, Aclamação, numerar,
│   │                             #   "Ouvir", tamanho da letra do A4 em colunas, título, subtítulo; nos Salvos, o "Formato", com "Como salvo"); folha de baixo
│   │                             #   no celular, janela no computador; "voltar"/Esc fecham; PdfPronto: o aviso
│   │                             #   fixo embaixo com "Abrir o PDF" (Salvos e página do repertório)
│   ├── compartilhar-pdf.tsx      # useCompartilharPdf(): o "Compartilhar" de um PDF feito só no toque (a tela da
│   │                             #   cifra); o aviso "O PDF está pronto" (Mandar) ou "PDF baixado" (Abrir)
│   ├── observacao.tsx            # Observação da música (015): o quadro dourado com o "i", IconeDaObservacao
│   │                             #   (o mesmo no Montar) e LIMITE_DA_OBSERVACAO (300)
│   ├── montagem/                 # Montar: cartão da celebração, momento, canto, barra fixa, incluir, revisar
│   │                             #   (com a folha-do-canto.tsx); passo.tsx: o passo de um momento no celular
│   │                             #   (PassoDoMomento: um por tela, "Anterior"/"Próximo" fixos embaixo);
│   │                             #   celebracao.tsx: "Qual é a missa?" com os próximos dias, "Do salvo ..."
│   │                             #   e a faixa "Começar pelo salvo" (ComecarPeloSalvo); conclusao.tsx: a tela
│   │                             #   depois do PDF (Conclusao: "Mandar o PDF", "Abrir o PDF", gerar outro, "Concluir")
│   ├── formulario-musica.tsx     # Formulário da música (nova e editar), em blocos; PDFs valem ao salvar
│   ├── quando-cantar.tsx         # "Quando cantar" do formulário: cada indicação numa linha de resumo, que abre
│   │                             #   o modal da indicação (uma cópia: Concluir/Cancelar); "+ Também em outro momento"
│   ├── historico-musica.tsx      # CadastroDaMusica: o quadro "Cadastro" da música (Cadastrada/Editada, "Histórico ›")
│   │                             #   e a janela do histórico
│   │                             #   (cada mudança; a cifra comparada linha a linha)
│   ├── abas-musicas.tsx          # Músicas | Momentos da paróquia
│   ├── logo.tsx                  # Ícone do app em SVG (barra do alto, login); `centralizado` p/ dentro de círculo
│   ├── sw-registrar.tsx          # Registra o service worker (só em produção) e o aviso "versão nova: Atualizar"
│   ├── cifra.tsx                 # Desenha a cifra digitada (acorde sobre a sílaba, refrão, marcas "1." e "R.");
│   │                             #   `rotulos={false}` tira o "REFRÃO" (a prévia da letra); `data-linha` em cada
│   │                             #   linha de letra ou de acordes (a tela cheia da cifra acha a linha do cursor)
│   ├── previa-letra.tsx          # O começo da letra na página da música: ocupa o que sobra da tela (3 a 8 linhas);
│   │                             #   carregado à parte (usa a chordsheetjs)
│   ├── seletor-tom.tsx           # "− G +" (sem chordsheetjs: a home usa)
│   ├── use-midia.ts              # useMidia(TELA.lg/xl): leiaute que muda com a largura (não só o estilo)
│   ├── editor-cifra.tsx          # Colar cifra → ChordPro, tom provável, "Passar para minúsculas"; prévia ao
│   │                             #   lado no computador largo (xl, como no Cantate); abaixo do xl, o resumo e a
│   │                             #   TelaDaCifra (tela cheia: "Texto | Prévia", "Refrão", tom; Concluir/voltar);
│   │                             #   cifraParaEditar() (acordes em cima) e prepararCifraParaSalvar()
│   ├── seletor-momentos.tsx      # Momentos da música (vários) + "Outro momento" (cria o da paróquia)
│   ├── use-momentos-paroquia.ts  # Hook: momentos da paróquia e criar()
│   ├── instalar-app.tsx          # "Instale o app": faixa no Montar (X = 7 dias) e cartão fixo na Conta
│   ├── aviso-de-permissao.tsx    # "Carregando..." enquanto o perfil carrega; depois, o aviso de sem permissão
│   ├── fontes-musica.tsx         # "De onde vem": Gradual Simples, Gradual Romano, Hinário, Álbuns da CNBB, outro
│   ├── semanas-indicadas.tsx     # Semanas do tempo em que a música é mais indicada
│   ├── seletor-de-missa.tsx      # Seletor de missa com busca (sem acento; nome, data "08/12", grupo);
│                                 #   tela cheia no celular, janela no computador; "voltar" fecha; com o
│                                 #   `tempo`, só as dele (e `verTodas`: "Ver todas as missas", na lista das músicas);
│                                 #   JanelaDeMissas: com as fichas dos tempos e a cor de cada missa;
│                                 #   JanelaDeVariasMissas: as missas de uma indicação, várias de uma vez (caixas; "Pronto")
│   └── ui/                       # Componentes shadcn/Radix (button, input, textarea, select, checkbox, label)
├── lib/
│   ├── supabase-browser.ts       # createSupabaseBrowser() — client p/ Client Components (SSR cookies)
│   ├── supabase-server.ts        # createSupabaseServer() — client p/ Server Components/Route Handlers
│   ├── supabase.ts               # client simples legado (evitar; ver Pontos de Atenção)
│   ├── constants.ts              # TEMPOS_LITURGICOS/TEMPOS_DAS_MISSAS (fonte única); rotuloCurtoDoTempo(), noTempo()
│   ├── momentos.ts               # MOMENTOS_DA_MISSA (ordem da celebração), rótulo/ordem dos da paróquia
│   ├── tipos-de-missa.ts         # Dominical/ferial/livre: momentos do tipo, incluir/mover, avisos (Glória, Aleluia)
│   ├── minusculas.ts             # Letra, título e autores em maiúsculas → minúsculas (portado do Cantate)
│   ├── formulario.ts             # evitarEnterQueSalva() (Enter num campo não envia o formulário)
│   ├── instalacao.ts             # PWA: beforeinstallprompt, plataforma, instalar() (portado do Cantate)
│   ├── liturgia/                 # MOTOR LITÚRGICO (portado do Cantate): santoral e dia litúrgico de qualquer data
│   ├── catalogo.ts               # Catálogo das celebrações com chave estável (portado do Cantate)
│   ├── missas.ts                 # Missas: grupos dos seletores, contexto da missa, encaixeNaMissa() das músicas
│                                 #   (por momento) e encaixeAMostrar() (o que o Montar mostra), valeNoTempo()
│                                 #   (o filtro Tempo da lista), corDaMissa()/corDoTempo() (a cor litúrgica da tela)
│   ├── indicacoes.ts             # Quando cantar (013): lerIndicacoes(), ABRANGENCIAS, ampliacoes() da fonte,
│                                 #   situacaoDaFonte(), aplicarFonte() (o que a fonte preenche), oQueFalta()
│   ├── fontes.ts                 # Livros, missas do Gradual Simples, semanas, indicacaoDaFonte(), TEMPO_DO_APP
│   ├── historico.ts              # Histórico das músicas: cada coluna → o que a tela mostra; compararLinhas()
│   ├── cifras.ts / tons.ts       # ChordPro, tom provável, transposição, capotraste (portado do Cantate)
│   ├── cifra-linhas.ts           # Cifra em linhas p/ desenhar (tela e PDF); cifraNoTom()
│   ├── cifra-pdf.ts              # Desenha a cifra (ou só a letra) digitada em A4 com pdf-lib (usado na API); marcas
│   │                             #   "1."/"R." em negrito; diagramar()/desenharFileira() servem ao folheto; `colunas` (o "Uma por
│   │                             #   folha"): em 12pt, duas colunas em vez de diminuir a letra
│   ├── pdf-da-cifra.ts           # pdfDaCifra(): o PDF de uma música feito no aparelho (o "Compartilhar" da cifra),
│   │                             #   com o desenho do "Uma por folha"; só se importa no toque (traz a pdf-lib)
│   ├── folheto-pdf.ts            # O PDF com as opções (016; usado na API): A4 em colunas (os PDFs no fim, "Partitura
│   │                             #   na página N"), A4 uma por folha, celular (capa "Ir para", faixa por momento,
│   │                             #   "Ouvir", "Início"); CORES_DO_PDF, desenharRepertorio()
│   ├── itens-pdf.ts              # Formato (letra/cifra/partitura), formatoQueSai() (a ordem de troca do Cantate),
│   │                             #   itemDoPdf() (URL de PDF, letra/cifra digitada no tom ou só o título), resumoDosFormatos()
│   │                             #   ("25 em letra · 2 em partitura · 3 só com o título": folha e página do salvo)
│   ├── folha-pdf.ts              # A folha do PDF: as escolhas no localStorage (por tipo; o subtítulo é um só),
│   │                             #   MOMENTOS_DO_ORDINARIO, TAMANHO_DA_LETRA, avisoDosFormatos(), corDoPdf(), gerarPdfDaFolha(), nomeDoPdf(), baixarPdf()
│   ├── repertorio-do-tempo.ts    # O repertório de um tempo inteiro: missaDoTempo() (o tempo no lugar da missa, id
│   │                             #   "tempo:Advento", chave "tempo-inteiro:Advento"), tempoDoId(), semanasCurtas()
│   ├── roteiro-da-cifra.ts       # Os cantos do salvo na ordem, p/ o "Anterior"/"Próximo" da cifra: guardarRoteiro()
│   │                             #   (sessão, repertorio-roteiro-cifra), lerRoteiro(), enderecoDoCanto() (?canto=N)
│   ├── compartilhar.ts           # O texto para quem canta (WhatsApp): textoParaCompartilhar(), linkDoYoutube()
│   │                             #   (youtu.be curto, sem rastreio, com o t=), compartilharTexto() (folha do
│   │                             #   aparelho no celular; no computador, copia)
│   ├── musicas.ts                # Rótulos da música nas telas: autoresCurtos(), destinosDaIndicacao() (onde vale,
│                                 #   com a cor e o que a fonte amplia), ondeValeCurto() (a lista), O_QUE_TEM e O_QUE_FALTA (a ficha da lista)
│   ├── proximas-missas.ts        # proximasMissas(): os próximos dias até o 2º domingo (domingos, solenidades,
│   │                             #   festas, Tríduo, Cinzas, Finados), pelo motor; a data só no rótulo (`quando`)
│   ├── repertorio-salvo.ts       # O salvo: montagemDoSalvo() (o salvo → a montagem), idNaMontagem() (a missa ou o
│   │                             #   tempo), pedirAbertura()/pegarAbertura() (Montar abre o salvo), cantosDoSalvo()
│   │                             #   (os cantos para a folha do PDF: a lista e a página dele), rotuloDosFormatos()
│   ├── storage.ts                # helpers de Storage (path da URL pública; remover arquivo)
│   ├── banco-local.ts            # BANCO_LOCAL (Supabase em 127.0.0.1) e os usuários de teste do seed
│   ├── sessao.ts                 # esquecerASessao(): o "Sair" apaga as chaves "repertorio-" do sessionStorage
│   │                             #   (memória nova da sessão usa esse prefixo)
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
├── 011_momentos_e_tipos_de_missa.sql # momentos da paróquia, vários por música, tipo de missa,
│                                 #   momento e posição no repertório; salvar_repertorio com tudo isso
├── 012_historico_musicas.sql     # musicas_historico + trigger (quem cadastrou/editou/excluiu e o que
│                                 #   mudou); updated_at por trigger; juntar_momentos com a origem
├── 013_indicacoes_das_musicas.sql # musicas.indicacoes (momentos × missas); trigger que calcula as colunas
│                                 #   de antes e atende o app antigo; missa citada não se apaga
├── 014_fontes_albuns_cnbb.sql    # fontes: o Antifonário vira um dos Álbuns da CNBB; a "Antífona do
│                                 #   Missal Romano" sai das músicas (com o histórico)
├── 015_observacao_das_musicas.sql # musicas.observacao: a orientação de uso (até 300 caracteres)
├── 016_repertorio_do_tempo_e_letra.sql # tem_cifra = tem acordes, tem_letra (nova) = tem texto; repertorios.tempo
│                                 #   (missa_id ou tempo); o formato 'letra'; salvar_repertorio com p_tempo
└── 017_busca_pela_letra.sql      # buscar_na_letra(busca): as músicas com as palavras na letra e o trecho;
                                  #   texto_da_letra() (sem acordes) e sem_acento(); sem coluna nova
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
| `musicas` | `titulo`, `autor_letra`, `autor_melodia`, **`indicacoes`** (JSONB, desde a 013: quando cantar, ver abaixo), `youtube_url`, `cifra_pdf_url`, `partitura_pdf_url`, `fontes` (JSONB `[{livro, parte, nome_livro, volume}]`; os livros em `LIVROS`, `lib/fontes.ts`: Gradual Simples com a missa do livro, Gradual Romano com a celebração, Hinário com o volume, **Álbuns da CNBB** desde a 014 — o da lista em `parte`, `ALBUNS_DA_CNBB`, ou outro pelo nome em `nome_livro` — e outra fonte pelo nome (na tela, "Fonte" e "Outra fonte", não "Livro": nem toda fonte é um livro; no banco continua `livro`); `antifonario_missal` e `missal_romano` são de antes da 014: só se leem, `LIVROS_DE_ANTES`), `cifra_chordpro` (a letra ou a cifra digitada, em ChordPro), `tom_original` (nulo na música só com a letra), `tem_cifra` (gerada; desde a 016, **o texto tem acordes**, como no Cantate: antes era "tem texto"), `tem_letra` (gerada, 016: há texto, com ou sem acordes; sem acordes, a música só tem a "Letra"), `observacao` (desde a 015: a orientação de **uso** para quem escolhe a música — "pode ser usada até o dia 16 de dezembro, quando se encerra a primeira dimensão do Advento" —, não de como tocar; até 300 caracteres, nula = sem observação, nunca só espaços: CHECK `chk_musicas_observacao`; o histórico a registra como as outras colunas). **Calculadas pelo trigger `trg_musicas_quando_cantar` a partir das indicações** (o app novo não as grava): `momentos` (TEXT[]: os de todas as indicações; o nome do momento da missa, "Entrada", ou "p:<id>" do momento da paróquia; CHECK `momentos_validos`) e, da 1ª indicação, `abrangencia` (enum), `tempo_liturgico`, `missa_id` (FK; a 1ª missa), `semana_de`/`semana_ate`. `momento` (enum, **obsoleta** desde a 011: um trigger copia para `momentos` o que o app antigo gravar). `updated_at`: um trigger o atualiza a cada edição (desde a 012). |
| `musicas_historico` | Desde a 012: cada cadastro, edição e exclusão de música, gravado **só pelo trigger** `trg_musicas_historico` (SECURITY DEFINER), venha de onde vier. `musica_id` (sem FK: fica depois da exclusão), `titulo` (o da hora), `operacao` ('criou'\|'editou'\|'excluiu'), `usuario_id` (`auth.uid()`; nulo = sem login: SQL Editor, migração, seed → "Sistema"), `usuario_nome` (cópia do nome ou do e-mail), `origem` (de `set_config('app.origem', ...)`: o `juntar_momentos` grava "Juntou o momento ... com ..."), `em`, `alteracoes` (editou: só as colunas que mudaram, `{coluna: {de, para}}`, sem as datas, `tem_cifra`, `momento` e, desde a 013, as colunas calculadas das indicações — "Quando cantar" muda em `indicacoes`; os registros de antes, com `momentos`, `abrangencia`, `missa_id` e as semanas juntas, continuam legíveis; excluiu: a linha inteira). Salvar sem mudar nada não registra. As músicas de antes da 012 não têm o registro do cadastro. |
| `momentos_paroquia` | Momentos próprios da paróquia ("Homenagem às mães"): `nome` (único sem caixa). Editor/admin criam, renomeiam, juntam (RPC `juntar_momentos`) e apagam; um trigger impede apagar o que alguma música usa. |
| `repertorios` | Repertório salvo p/ uma missa ou, desde a 016, p/ um **tempo inteiro**. Campos: `nome`, `missa_id` (nulo no do tempo), `tempo` (016: um dos `TEMPOS_LITURGICOS`; nulo no da missa; CHECK `chk_repertorios_missa_ou_tempo`: um dos dois, nunca os dois), `tipo_exportacao` ('letra' desde a 016 \| 'cifra' \| 'partitura'), `tipo_missa` ('dominical' = domingo, solenidade ou festa \| 'ferial' \| 'livre'; nulo no do tempo). |
| `repertorio_musicas` | As músicas do repertório, na ordem: `posicao`, `momento` (o nome mostrado na montagem), `tipo_exportacao` ('letra', 'cifra' ou 'partitura') e `tom` (tom escolhido p/ a cifra digitada; nulo = original). A mesma música pode estar em dois momentos (sem UNIQUE desde a 011). |
| `perfis` | Vinculado a `auth.users`. Campos: `nome`, `email`, `role` ('admin'\|'editor'\|'leitor'), `ativo`. |

**Enums:**
- `momento_missa`: só a coluna obsoleta `musicas.momento` usa. Os momentos da missa, na ordem da celebração, estão em `MOMENTOS_DA_MISSA` (`lib/momentos.ts`) e no CHECK `momentos_validos`: `Entrada, Ato Penitencial, Kyrie, Glória, Salmo, Sequência, Aclamação, Ofertório, Santo, Cordeiro, Comunhão, Pós-comunhão, Final` ("Ação de Graças" do enum antigo virou "Pós-comunhão" na 011).
- `abrangencia_musica`: `todas` | `tempo_liturgico` | `data_especifica`.

**Indicações (`musicas.indicacoes`, migração 013; `lib/indicacoes.ts`)** — quando cantar, numa lista de uma ou mais: `[{momentos, abrangencia, tempo_liturgico, missas, semana_de, semana_ate}]`. Cada indicação é um "estes momentos, nestas missas": "O justo crescerá" é Entrada em São José e no Comum dos Santos e Santas (1ª) e Ofertório em São João Batista (2ª). CHECK `indicacoes_validas` (no banco): ao menos uma; `todas` sem tempo, missas nem semanas; `tempo_liturgico` com o tempo, sem missas, semanas opcionais (0 a 34, de ≤ até); `data_especifica` ("Missas" na tela) com uma ou mais missas (ids que existem, conferidos pelo trigger), sem tempo nem semanas. Momentos vazios passam no banco (como antes); quem exige ao menos um é o formulário.
- **App antigo** (até a 0.3.x, enquanto não toca em "Atualizar"): grava as colunas de antes; o trigger refaz a indicação (só com uma; com mais de uma, recusa com "atualize o app"). Na mesma missa de antes, as fichas que já estavam ficam; com missa nova, ganha a ficha das fontes (`missas_do_app_antigo`, como a cópia da 013).
- **Fonte que amplia a ficha**: a fonte com celebrações (Gradual Simples, Gradual Romano; antes da 014, também a Antífona do Missal Romano, que continua em `celebracoes_da_fonte()` para o app antigo) leva a música às outras celebrações dela quando uma delas já é ficha numa indicação, com os momentos daquela indicação (o Comum dos Santos do Gradual Simples, com a ficha "Comum dos Santos e Santas", vale também nos Comuns dos Pastores e dos Doutores). Sem ficha, a fonte não muda a montagem (o formulário avisa). A cópia da 013 pôs nas músicas de antes a ficha da 1ª celebração das fontes que não a tinham (antes a fonte valia sozinha). O mapa das missas do Gradual para as celebrações está em `MISSAS_DO_GRADUAL` (`lib/fontes.ts`) e, para o banco, em `celebracoes_da_fonte()` (013): **mudou um, mude o outro**.
- Os CHECKs de antes (`chk_abrangencia_musica`, `chk_musicas_semanas`) continuam, sobre as colunas calculadas da 1ª indicação.
- `missas`: o trigger `trg_impedir_apagar_missa_em_uso` não deixa apagar a missa que alguma música cita (antes, a FK de `missa_id` apagava a música junto).

**RLS / papéis:**
- Leitura: usuários autenticados e `ativo`.
- Insert/Update/Delete de `musicas` e `missas`: apenas `editor`/`admin` ativos.
- `repertorios`/`repertorio_musicas`: qualquer autenticado ativo.
- `musicas_historico`: leitura só de `editor`/`admin` ativos; ninguém insere, altera nem apaga (sem policy e com `REVOKE`): só o trigger escreve. Para uma mudança em massa dizer de onde veio, `set_config('app.origem', '...', true)` antes do UPDATE (como no `juntar_momentos`).
- `perfis`: admin gerencia papéis; trigger `handle_new_user` cria perfil ao registrar — **o primeiro usuário vira `admin`**, os demais `leitor`.
- Funções SQL auxiliares: `user_role()`, `user_ativo()`.
- `buscar_na_letra(busca)` (017): SECURITY INVOKER (valem as policies de `musicas`), só para `authenticated` (o `anon` não executa). Devolve `(id, trecho)`: as músicas com **todas** as palavras da busca na letra (sem acento, sem pontuação, sem os acordes nem as marcações do ChordPro) e, de cada uma, a linha com mais delas.

**Storage:** buckets `cifras` e `partituras` (PDFs públicos). As policies de Storage estão **versionadas** em `005_storage_policies.sql`: leitura pública; `INSERT`/`UPDATE`/`DELETE` restritos a `editor`/`admin` ativos (mesmo modelo de papéis das tabelas).

---

## 6. Fluxos de Negócio

**A. Autenticação** — `/login` → OAuth Google/Facebook → redireciona p/ `/auth/callback` (`route.ts`) que troca `code` por sessão → `middleware.ts` protege todas as rotas exceto `/login` e `/auth/callback`. `AuthProvider` carrega `perfil` e expõe `isAdmin`/`isEditor`.

**Navegação** (`components/navegacao.tsx`): abas Montar (`/`), Salvos (`/repertorios`), Músicas (`/musicas`) e Conta (`/conta`), **as mesmas para todos os papéis** (o que muda é o que cada tela mostra; nada pula enquanto o perfil carrega); fixas embaixo no celular e no alto no computador (o avatar leva à Conta). Usuários fica na Conta; Momentos, na aba Músicas (editor+). As abas somem no login, nas telas de foco (cifra, nova e editar música, "Revisar e gerar" e o passo de um momento no Montar, via `useSemAbas`) e com o teclado do celular aberto; a página da música tem as abas. **Nada interno abre em outra aba** (no app instalado, outra aba sai do app): a cifra abre no próprio app e o "voltar" volta (`history.length > 1 ? router.back() : router.push/replace(pai)`); só o YouTube e os PDFs abrem fora.

**B. Montar repertório + gerar PDF** (`src/app/page.tsx` + `components/montagem/`, fluxo central):
1. **"Qual é a missa?"** (`EscolhaAMissa`) lista **"Nos próximos dias"** (`proximasMissas`, `lib/proximas-missas.ts`, pelo motor litúrgico, de hoje até o 2º domingo): domingos, solenidades, festas, o Tríduo, Cinzas e Finados (precedência ≤ 8), cada um com o dia ("Dom 6/12", "Hoje", "Amanhã"; sábado depois das 16h e as vigílias viram "Hoje à tarde"/"Hoje à noite"), o ponto da cor, o detalhe ("Solenidade · dia santo de guarda", Gaudete/Laetare, "Tríduo Pascal · Missa da Ceia do Senhor") e a ficha "Salvo" quando já há um repertório salvo para a missa. **A data é só informação**: não sai da lista (`ProximaMissa` nem a tem, só o rótulo `quando`). Escolher daí é escolher a missa, com o tempo em que ela cai (como a ficha da janela: Santo André, no Advento, traz as do Advento). Sem as próximas (missas ainda carregando ou sem catálogo), fica o cartão tracejado de antes. Embaixo, **"Ou um tempo inteiro"** (ver "Repertório do tempo", abaixo). "Escolher outra missa" (ou "Trocar", no cartão da celebração) abre a `JanelaDeMissas`: as fichas dos **tempos** (`TEMPOS_DAS_MISSAS`, com rótulo curto) no alto e as missas daquele tempo (`missas.tempos`), com o ponto da cor litúrgica (`corDaMissa`), agrupadas por `gruposDasMissas()` (`lib/missas.ts`): Domingos e solenidades (no fim, as solenidades de data fixa: São José, Assunção, Aparecida, Todos os Santos...), Nossa Senhora, Santos · Mês (com a data: "22/11 · Santa Cecília"), Sacramentos, Dia de semana. Em "Todos", aparecem todas as missas (menos os Comuns). O tempo da ficha vai junto com a missa escolhida. **Não há data**: o repertório é da missa, para qualquer ano. Nenhuma tela deduz a data nem o ano das leituras (A/B/C) da missa: seria previsão (decisão do usuário, 2026-12-03; o aviso do Salmo de outro ano saiu e será tratado depois, provavelmente com o ano no cadastro do Salmo). O cartão da celebração tem a faixa na cor litúrgica (`data-cor` → `--liturgica`, que também colore as marcas dos cantos escolhidos) e, embaixo do nome (o tipo de missa vem por último), o grau e os Comuns da celebração (`grauEComunsDa`, `lib/catalogo.ts`: "Memória · Comum dos Mártires ou das Virgens"; a solenidade, só "Solenidade"; o `detalheDaCelebracao` do Cantate sem a data).
2. As músicas são carregadas **uma vez** (todas, sem o texto da cifra) e filtradas/ordenadas no cliente por `encaixeNaMissa()` (`lib/missas.ts`), **por momento**: cada indicação vale nos seus momentos, com o nível 1 própria (cita a missa, ou a celebração dela pela fonte que amplia uma ficha), 2 do Comum que a celebração usa (`comunsDa`; a ficha é um Comum dela, ou a fonte leva a ficha até ele), 3 do **Comum dos Santos e Santas numa memória de outro Comum** (`santosEmGeral`: nas memórias, além do Comum dos Mártires, Pastores, Doutores ou Virgens, vale sempre o "da santidade em geral", Missal, Próprio dos Santos, n. 3d; nas solenidades e festas, não, a missa é própria, n. 2; só a ficha, não o que a fonte amplia), 4 do tempo **indicada nesta semana** (`semana_de`/`semana_ate`; a semana vem do número do domingo: 15º Domingo → semana 15), 5 do tempo, 6 todas; cada momento fica com o melhor. Mesma regra no Cantate (`encaixe`, nível 2.5). **A missa citada vence o Comum**: se uma indicação cita a missa, as que chegam a ela só pelo Comum ficam de fora (em São João Batista, que usa o Comum dos Santos, "O justo crescerá" é só Ofertório); "Todas" e "Um tempo" somam. **A etiqueta do Comum é a ficha da música** ("Comum dos Santos e Santas"), nunca o Comum da missa escolhida (em Vianney, que usa o dos Pastores, a etiqueta é "Comum dos Santos e Santas": a música é do Comum dos Santos e só serve também ao dos Pastores). O momento de outro nome mostra todas as que servem, com o melhor encaixe. O tempo das músicas é o **escolhido** na tela (Santo André no Advento traz as do Advento; no Tempo Comum, as do Tempo Comum); sem tempo escolhido, o tempo principal da missa.
3. **Tipo de missa** (`lib/tipos-de-missa.ts`, como no Cantate): "Domingo, solenidade ou festa", "Ferial (dia de semana)" (sem Glória nem Pós-comunhão; os dois com o Kyrie depois do Ato Penitencial, como no Cantate) ou "Livre" (vazio). Vem pela missa (`tipoSugerido`: pelo grau no catálogo) e dá para trocar; trocar mantém as músicas escolhidas. Nos domingos do Advento e da Quaresma (e Ramos) o Glória sai do modelo; na Páscoa e em Pentecostes entra a Sequência. **No celular, a lista e o passo** (a C de `docs/proposta-montar-passo-a-passo.html`, decisão do usuário, 2026-12-04; antes era um acordeão): a primeira tela é a **lista dos momentos** (o cartão da celebração, a faixa do salvo, **"Começar: Entrada"** na montagem vazia, o botão principal da lista, ou com borda quando a faixa do salvo está à mostra, e **"Continuar: Ato Penitencial"**, o primeiro momento ainda sem canto; cada momento numa linha de 56 px com a marca, o nome, o que foi escolhido e a seta; os avisos embaixo da linha; "Incluir momento"; a barra "Revisar e gerar" e as abas). Tocar num momento (ou no "Começar"/"Continuar") abre o **passo** (`PassoDoMomento`, `components/montagem/passo.tsx`): um momento por tela, sem as abas; no alto, a seta que volta à lista, "2º Domingo do Advento · 3 de 11", o nome do momento e a faixa de progresso (os momentos com canto na cor litúrgica, o atual contornado; só informa); embaixo, fixos, **"Anterior"** e **"Próximo"** com o nome do momento (52 px; no primeiro só o "Próximo"; no último, "Revisar e gerar"). O passo põe **uma** entrada na história (`NO_PASSO`): "Anterior" e "Próximo" trocam o momento sem empilhar, e o "voltar" do celular volta à lista de qualquer momento, que fica onde estava (com o último momento visto à vista). Cada momento começa no alto; abrir a cifra dali e voltar, ou recarregar, volta ao mesmo passo e à mesma altura. Remover o momento no passo leva ao seguinte (ou ao anterior). **No computador**, uma linha da coluna da esquerda (os cantos dele na direita, que volta ao alto quando o momento muda), com o **"Próximo: Ato Penitencial ›"** depois dos cantos (44 px, com borda; não no último). Os dois mostram as músicas com aquele momento. **Sem avanço automático** (decisão do usuário, 2026-12-04: momento com vários cantos é comum, a Comunhão, e um toque errado levava a outro momento): escolher deixa o momento à vista. Com dois ou mais escolhidos, a linha do momento diz a conta antes dos títulos ("4 escolhidos · ..."). Tocar no canto marca; embaixo dele, Ouvir/Cifra (no tom)/Partitura; a Cifra digitada abre no próprio app. **Observação** (015; `docs/proposta-observacao.html`): a música com observação tem o "i" no canto de cima do cartão (`IconeDaObservacao`), que abre a observação na confirmação do app ("Fechar" e, se ainda não foi escolhida, "Escolher"); tocar no canto sem ter lido pede a confirmação antes ("Observação" · o título · o texto; "Cancelar"/"Escolher"), porque o "i" passa despercebido e a observação diz quando a música serve (ficou depois que o avanço automático, a razão de antes, saiu). Lida (pelo "i" ou escolhendo na confirmação; "Cancelar" não conta) não pergunta de novo: as lidas ficam na montagem (`lidas`) e saem ao trocar de missa e no "Começar de novo"; desmarcar nunca pergunta. **A montagem fica guardada no `sessionStorage`** (`repertorio-montagem`: a missa, o tempo, o tipo, os momentos com as músicas, o aberto, os formatos, os tons, as observações lidas, o salvo aberto, as desmarcadas de fora das sugestões, a faixa do salvo fechada, a rolagem da lista e a do passo; o passo mesmo vem da história, `NO_PASSO`, como o Revisar, `NA_REVISAO`), trazida de volta depois de carregar as missas e as músicas: abrir a cifra e voltar, ir a outra aba ou recarregar não a perde (`continuarNumeracao` evita ids repetidos depois de recarregar). Ela é da aba (ou do app aberto): o navegador a traz de volta também ao restaurar a aba fechada. "Começar de novo", no ⋮ do cartão da celebração (com confirmação), volta a "Qual é a missa?" e a esquece; o "Sair" da conta esquece tudo o que o app guardou na sessão (`esquecerASessao`, `lib/sessao.ts`: as chaves com o prefixo `repertorio-`), para quem entrar depois na mesma aba começar do zero. "Incluir momento" (o da missa entra no lugar dele, `lugarNaMissa`; o da paróquia ou de outro nome, onde quem monta escolhe; o incluído abre, no passo ou na coluna da direita); "Mover ou remover o momento" no pé do momento aberto. Avisos (não bloqueiam): Glória incluído num domingo do Advento/Quaresma (com "Remover") e "Aleluia" na aclamação na Quaresma e no Tríduo (menos a Vigília). A barra fixa de baixo mostra a contagem e leva a "Revisar e gerar".
   **Repertório do tempo** (016; `lib/repertorio-do-tempo.ts`, `docs/proposta-folheto-do-tempo.html`): em "Qual é a missa?", "Ou um tempo inteiro" (os cinco tempos das músicas, com a marca do salvo; o Tríduo não é tempo das músicas) e, na `JanelaDeMissas` do "Trocar", o atalho "Tempo do Advento inteiro" com a ficha de um tempo. O tempo faz o papel da missa: `missaDoTempo` (id "tempo:Advento", que nunca vai para uma consulta; chave "tempo-inteiro:Advento", que o catálogo não conhece: sem Comum, grau nem cantos próprios). Só as músicas do tempo e as de todas as missas (`tempoInteiro` no `Contexto`: as de uma missa ficam de fora), com as etiquetas "Advento · semanas 1 e 2" (`semanasCurtas`) e, em cinza, "Todas as missas" (`MOTIVO_TODAS`, nível 6). Os momentos de um domingo (o dominical; no Tempo Pascal, com a Sequência, `temSequencia`), sem o seletor do tipo de missa nem o aviso do Glória; o do "Aleluia" na Quaresma fica. Em cada momento, os cantos vêm em **dois grupos** (`grupos` em `DadosDoMomento`): "Do Advento · 3", com **"Marcar as 3"** (com dois ou mais; com todas marcadas, "Desmarcar as 3", que tira só elas), e "De todas as missas · 4", que se escolhem uma a uma (marcar todas encheria o folheto de músicas que não são do tempo). Antes de marcar, as observações ainda não lidas delas numa confirmação só ("2 delas têm observação"; `alternarVarios`). No repertório da missa, nem os grupos nem o botão. O formato começa em "letra". Salvo, guarda `tempo` (`missa_id` e `tipo_missa` nulos); a montagem guardada e o "Começar por ele" ("para este tempo") valem do mesmo jeito (`idNaMontagem`).
   **Abrir um salvo no Montar** (`lib/repertorio-salvo.ts`): com a missa escolhida, a montagem vazia e um salvo para ela, a faixa "Já há um repertório salvo para esta missa" (`ComecarPeloSalvo`: "Começar por ele"; com vários, "Escolher um"; ao lado, "Agora não" (com borda, o secundário; os dois com 44 px, dividindo a largura; o X era pequeno para o dedo) a fecha nesta missa enquanto se monta, `faixaFechada` na montagem guardada, e ela volta em outra missa e no "Começar de novo"). Da página do salvo, "Editar" e "Usar em outra missa" deixam o **pedido** no `sessionStorage` (`repertorio-abrir`, `pedirAbertura`; não um parâmetro na URL: limpar a URL com `replaceState` quebra o "voltar" do Next) e vão para `/`, que o lê ao carregar (`pegarAbertura`, lê e apaga). Com cantos na montagem, pergunta antes ("Descartar a montagem atual?", botão "Descartar"); o mesmo salvo já aberto fica como está. `montagemDoSalvo` refaz a montagem: o tipo salvo (em outra missa, o sugerido dela, menos o "livre"), os momentos na ordem salva (o da paróquia pelo id; o de nome que não existe mais vira um de outro nome), os do modelo que faltam no lugar deles (`lugarNaMissa`), as linhas antigas sem momento no primeiro que casa (ou em "Outros cantos"), os formatos e os tons que diferem. O cartão diz "Do salvo **nome**". **Fora das sugestões**: a música do salvo que esta missa não sugere aparece no alto do momento, com a etiqueta cinza "Fora das sugestões desta missa" (`fora` em `LinhaDoCanto`); desmarcada, continua à mostra (`desmarcadas`) para dar para marcar de novo. Trocar de missa ou "Começar de novo" esquece o salvo.
4. **"Revisar e gerar"** (`components/montagem/revisar.tsx`; um passo com o "voltar" do celular, sem as abas): **"Como os cantos saem"** (a P2 de `docs/proposta-revisar-previa.html`, decisão do usuário, 2026-12-04), um cartão só: em cima, "Todos os cantos em" (Letras, Cifras, Partituras; desfaz as escolhas por canto e mantém os tons; o canto que não tem o formato fica no próximo que tiver, `formatoQueSai`) e, logo embaixo, os cantos na ordem dos momentos, sempre à mostra, **sem botão na linha**: o momento numa coluna, escrito só no primeiro canto dele, o título e a etiqueta do que sai (`EtiquetaDoFormato`, `components/etiqueta-do-formato.tsx`, a mesma da página do salvo: "Letra", "Cifra · G", "Partitura", "Só o título"). O canto que não sai no formato de todos porque a música não o tem diz por quê, em âmbar ("Não tem partitura"; "Não tem letra, cifra nem partitura"); sem contagem nem legenda (o usuário não as quis). Tocar num canto abre a **folha do canto** (`FolhaDoCanto`, `components/montagem/folha-do-canto.tsx`: folha de baixo no celular, janela no computador; "voltar", Esc, X, toque fora e "Pronto" fecham): "Como sai", só os formatos que a música tem, com "padrão" no que sai sem escolher (vale na hora); o tom da cifra digitada (− G +, 48 px, "Voltar ao tom original"); e "Ver a letra"/"Ver a cifra em G" (no app) ou "Abrir o PDF" (fora); a música sem nada explica e oferece "Abrir a música". Nenhum alvo abaixo de 44 px (as listas com botões de 28–32 px foram desfeitas). A folha fecha antes de ir à letra, à cifra ou à música (sai da história) e o Revisar guarda o "Salvar como" e a rolagem na sessão (`repertorio-revisar`); de volta, a home reabre o Revisar pela entrada da história (`NA_REVISAO`, também ao recarregar nele). Depois vem "Salvar como", que a barra de baixo repete numa linha ("Salva como novo: **nome**", "Atualiza **...**", "Só gera o PDF"), nesta ordem: novo (com nome), atualizar **o salvo que se está editando** ou só gerar o PDF. "Atualizar" aparece só para o salvo de onde a montagem veio, se for desta missa ou deste tempo ("Aberto no Montar": "Começar por ele", "Editar" ou o já salvo nesta montagem), e vem marcado; os outros salvos da missa não aparecem, e sem salvo aberto só há o novo e o PDF (decisões do usuário, 2026-12-04: ninguém sobrescreve sem querer outro repertório da missa; no "Usar em outra missa", o de origem é de outra missa e não aparece). Salvar um novo o torna o salvo aberto (`aoSalvar`: o cartão diz "Do salvo **nome**"), e da próxima vez ele vem para atualizar, em vez de criar outro. **"Compartilhar"**, no cabeçalho (na barra de baixo, ao lado do "Gerar PDF", não cabia no celular), manda para quem canta o texto da montagem, sem precisar salvar (ver C4). "Gerar PDF" abre a **folha do PDF** (`FolhaDoPdf`, `components/gerar-pdf.tsx`; ver C5), que salva via RPC `salvar_repertorio` (transação atômica, com o tipo de missa ou o tempo e, de cada música, o momento, a posição, o formato e o tom) e chama `POST /api/merge-pdfs` com os **itens** (`lib/itens-pdf.ts`): `{ url }` de cifra/partitura em PDF, `{ cifra }` com o ChordPro (`modo` "letra" ou "cifra") ou `{ soTitulo }`, cada um com o momento, o título, os autores e o vídeo, e as **opções** da folha. No formato cifra, a cifra digitada vale mais que o PDF da cifra. **Depois do PDF, a conclusão** (`Conclusao`, `components/montagem/conclusao.tsx`; a C da decisão do usuário, 2026-12-04: antes a tela ficava no Revisar, só com um aviso): no lugar do Revisar, sem as abas, "PDF gerado" com a missa, "Salvo como **nome**" (ou "Não foi salvo: só o PDF"), o aviso dos formatos e o nome do arquivo, que também baixou. O principal é **"Mandar o PDF"** no celular que manda arquivos (`pointer: coarse` e `navigator.canShare({ files })`: o compartilhar do aparelho com o arquivo, para o WhatsApp), com **"Abrir o PDF"** ao lado (com borda); no computador (ou sem isso), só "Abrir o PDF". Abrir é abrir o PDF da memória numa aba nova, no leitor de PDF do navegador: a página não alcança o arquivo que foi para os downloads (pedido do usuário, 2026-12-05: um botão que abra o arquivo, sem ir até ele). A rota põe o título da missa ou do tempo nos metadados do PDF (`setTitle`, só com as opções da folha): a aba e os leitores mostram o nome, não o endereço. Embaixo, linhas de 56 px: "Gerar outro PDF" (a folha abre por cima; outro papel ou outro jeito; salva de novo o mesmo), "Compartilhar a lista" (o texto de C4) e "Ver o repertório salvo" (só se salvou). Fixo embaixo, com borda, **"Concluir"**: a saída de quem não quer fazer mais nada (pedido do usuário, 2026-12-05: a tela parecia obrigar a fazer mais alguma coisa). Descarta a montagem e volta a "Qual é a missa?", o começo do app, de onde também se monta outro (o "Montar outro repertório", que levava ao mesmo lugar, saiu), desfazendo as entradas do passo, do Revisar e da conclusão na história; sem ter salvo, pergunta antes ("Concluir sem salvar?"). A folha troca a entrada dela na história pela da conclusão (`entradaDepois` = `NA_CONCLUSAO`, com `replaceState`: `back` seguido de `pushState` deixava uma entrada que o Chrome pula no "voltar"); o "voltar" e a seta voltam ao Revisar, onde ele estava. O PDF fica só na memória (`conclusaoGuardada`, fora do componente): o "voltar" do repertório salvo acha a conclusão; recarregar a perde, e o Revisar tira a entrada que sobrou. No `yarn dev`, o refresh do HMR (ao compilar uma rota, como a `/api/merge-pdfs` na 1ª vez) apaga as marcas da história (`NA_REVISAO` e as outras); no build não há HMR.
5. `/api/merge-pdfs` baixa cada PDF (allowlist do Storage; até 100 cantos) e, com as opções, desenha o repertório (`lib/folheto-pdf.ts`: A4 em colunas, A4 uma por folha ou celular; a letra e a cifra digitadas com `lib/cifra-pdf.ts`, Helvetica do próprio PDF, a cifra já no tom) e devolve o arquivo. Sem as opções (o app antigo), mescla em A4 como antes; ainda aceita o corpo antigo `{ urls }`.

**C. Músicas: ver, cadastrar e editar** (`/musicas` e `/musicas/[id]`: leitor+; `/musicas/nova` e `/musicas/[id]/editar`: editor+) — a lista (busca por título, autor ou **letra**: quem lembra o refrão e não o título, pedido do usuário, 2026-12-05; a lista não carrega o texto das músicas, e com 3 letras ou mais, depois de 300 ms sem digitar, pede ao banco as que têm na letra todas as palavras, `buscar_na_letra` (017); a linha achada só pela letra mostra o trecho em itálico, com as palavras em destaque (`TrechoDaLetra`); enquanto o banco responde, a lupa vira o "carregando"; a resposta de uma busca anterior que chegue depois não conta; sem a 017, fica só o título e os autores; fichas de Momento, **Tempo**, Missa, **Todas as missas**, Fonte e **O que tem** (Tem letra, cifra, partitura ou vídeo, `O_QUE_TEM`; a letra é o texto digitado, com ou sem acordes, e a cifra, a digitada com acordes ou o PDF; pedido do usuário, 2026-12-05: antes cada linha dizia "· cifra, partitura" em dourado, sem corte, e era o "onde vale" que se cortava; para editor+, o 2º grupo **"Falta"**: Sem letra, cifra, partitura, vídeo ou fonte, `O_QUE_FALTA`, o que falta no acervo, pedido do usuário, 2026-12-05; com o Tempo, "Sem letra" mostra o que falta digitar para o folheto daquele tempo; o leitor não vê o grupo); `docs/proposta-filtros-musicas.html`. Tempo, Missa e Todas as missas dizem onde a música vale, e a lista mostra as que valem em **algum** dos escolhidos (sem nenhum, todas); o momento vale junto, na mesma indicação. **Tempo** (`TEMPOS_DAS_MISSAS`, rótulo curto e o ponto da cor): "Um tempo" naquele tempo ou "Missas" com uma missa que cai nele (`missas.tempos`; menos os sacramentos, que caem em qualquer um), `valeNoTempo`. **Missa**: a regra do Montar, no tempo escolhido (`contextoDaMissa`, `encaixeNaMissa` e `encaixeAMostrar`, que tira as do tempo dos momentos próprios numa solenidade, festa ou memória), sem as de todas as missas; cada linha com a etiqueta do Montar (o `motivo`: "Própria", "Comum dos Santos e Santas"); com um Tempo, o seletor mostra só as missas dele ("Ver todas as missas" mostra as outras); trocar o tempo tira a missa que não cai nele, e escolher uma missa de outro tempo tira o tempo. **Todas as missas** (liga/desliga, com ✓): sozinha, só as de todas as missas; com o Tempo ou a Missa, elas entram na lista com a etiqueta cinza "Todas as missas"; a lista vazia (com o Tempo ou a Missa) oferece "Ver as de todas as missas (N)". A ordem é sempre a do título. No celular as fichas rolam para o lado e, ao abrir a lista (só ao abrir, para não pular enquanto se mexe nelas), a fileira rola até a última marcada; no computador, quebram a linha. Cada linha diz os momentos e onde vale, "São José e mais 2", `ondeValeCurto`; os filtros (`useSyncExternalStore` com a sessão: o servidor desenha sem eles, sem erro de hidratação no F5; os de antes, com `abrangencia`, ficam para trás) e a rolagem ficam guardados na sessão, e voltar de uma música acha a lista onde estava; cada linha com os autores, que distinguem as de título igual, e, embaixo, os momentos e onde vale, sem o que a música tem (está na ficha "O que tem" e na página da música): `lib/musicas.ts`) abre a **página da música**: Cifra (a digitada, no app, no tom original; só a letra, sem acordes: "Letra"; sem texto, o PDF), Ouvir, Partitura e a cifra em PDF (duas colunas no celular); o **começo da letra** (`PreviaDaLetra`: sem acordes nem o "REFRÃO", esmaecendo; cresce até ocupar o que sobra da tela sem fazer a página rolar, de 3 a 8 linhas e nunca mais que a letra; só com texto digitado; o cartão todo leva a "Ver a letra completa", `/cifra/[id]?modo=letra`: o botão Cifra já abre a cifra, e os dois não fazem a mesma coisa); "Quando cantar" (os momentos em etiquetas, na ordem da missa, "Em quais missas" com um lugar por linha e o ponto da cor litúrgica, `destinosDaIndicacao`, e embaixo da ficha que a fonte amplia, até onde, e da ficha do Comum dos Santos e Santas, as memórias a que ela chega pela regra do Missal — "e, nas memórias, nos Comuns dos Mártires...", sem os Comuns a que a fonte ou outra ficha já a leva, `nasMemorias`; com mais de uma indicação, uma linha para cada; a **Observação**, no quadro dourado com o "i" (`Observacao`), depois das indicações; e "De onde vem", tudo no mesmo cartão, com o rótulo pequeno em cima e o valor embaixo); para editor+, o "Editar" no cabeçalho e, no pé, o quadro "Cadastro" (`CadastroDaMusica`: "Cadastrada" e "Editada" lado a lado, quem e embaixo a data, "Histórico ›" e o botão largo "Editar música", perto do polegar). No celular a barra do alto diz só "Música" (o nome grande fica no corpo); no computador, o título é o nome. A página é compacta para caber sem rolar num celular de 390×844 (leitor em quase todos; o editor rola um pouco nos menores, e só o quadro do cadastro desce): ao mexer nela, confira a altura. **Editar é só editar**: a página de edição tem só o formulário (sem ver a cifra nem o histórico). "Nova" e editar usam o mesmo `FormularioMusica` (blocos: a música, quando cantar, de onde vem, arquivos, letra ou cifra; "Salvar" fixo embaixo; `aoCancelar`). A observação é o último campo do bloco "Quando cantar" (texto livre, com o contador até 300; vazia grava nula); a música sem observação mostra só o botão "+ Observação", que abre o campo com o cursor nele (o campo vazio chamava mais atenção que as indicações). "+ Observação", "+ Também em outro momento" e "Adicionar fonte" são o mesmo botão: com borda, largura toda, 44 px (só o texto com o "+" não parecia botão). Salvar ou cancelar a edição volta para a música (o recado com `deixarRecado`); excluir vai para a lista; "Nova" fica no formulário limpo. Upload de PDFs para os buckets `cifras`/`partituras` via `supabase.storage` antes de gravar (se gravar falhar, os recém-enviados saem do Storage), e insert/update em `musicas`; trocar/remover PDF só vale ao salvar, e o antigo sai do Storage depois. Excluir fica no menu ⋮ da edição. **Histórico** (`CadastroDaMusica`, `lib/historico.ts`; editor+): no quadro "Cadastro" da página da música, "Cadastrada" e "Editada" (quem · quando) e "Histórico ›", que abre a janela (tela cheia no celular; "voltar" fecha) com cada registro de `musicas_historico`: quem, quando, a origem e as mudanças com os nomes da tela (momentos da paróquia e missas pelo nome; a cifra comparada linha a linha, com os acordes em cima). As excluídas ficam só no banco (sem tela ainda). Também: **letra ou cifra** (o campo "Letra ou cifra"; colar de qualquer site, com ou sem acordes → `paraChordPro`, tom provável, prévia; sem acordes, "Sem acordes: a música fica com a Letra", sem o tom (grava nulo) nem a prévia no celular; grava `cifra_chordpro`/`tom_original`; no computador largo, a caixa e a prévia lado a lado; **no celular e no tablet** (abaixo do `xl`; a opção A de `docs/proposta-editor-cifra-celular.html`, decisão do usuário, 2026-12-05), o formulário mostra só o resumo (o começo da letra desenhado, "10 linhas com acordes · tom D" e "Editar a letra ou cifra", ou "Colar a letra ou cifra" sem texto), que abre a **tela cheia** (`TelaDaCifra`): "Texto | Prévia" (a prévia abre na linha do cursor, que pisca em dourado; tocar numa linha da prévia volta ao texto com o cursor nela; a linha se acha pelo `data-linha` da `Cifra`), a caixa em 16 px ocupando o resto e, em cima do teclado (segue o `visualViewport`), "Refrão" (marca a estrofe do cursor, ou as linhas escolhidas, com `{soc}`/`{eoc}`; apertado no refrão, tira as marcas; sem cursor, só a dica), "Minúsculas" e o tom (o "Tom original" sai do formulário). Ela mexe numa cópia: "Concluir" entrega a cifra, o tom e as minúsculas do título e dos autores (o resumo pisca); o "voltar" (a seta, o do celular, o Esc) descarta e, com algo mudado, pergunta antes ("Descartar as mudanças?", "Continuar editando"/"Descartar"; decisão do usuário, 2026-12-05). Nada vai para o banco antes do "Salvar"), **fontes** ("De onde vem"; o campo é "Fonte", e cada fonte tem o ícone do tipo: o livro, o disco do álbum, o marcador da outra fonte; nos Álbuns da CNBB, um álbum da lista ou "Outro álbum", que abre o campo do nome; escolher a missa do Gradual Simples ou a celebração preenche a 1ª indicação ainda sem onde valer, ou as semanas da indicação daquele tempo, e amplia a ficha que já está numa indicação — `aplicarFonte`; embaixo de cada fonte, a nota do que ela faz: "Amplia a ficha ..." ou o aviso de que, sem ficha, não muda a montagem) e **semanas mais indicadas**. **Quando cantar** (`QuandoCantar`, `components/quando-cantar.tsx`; a opção D de `docs/proposta-varias-missas.html`): no formulário, cada indicação é uma linha de resumo (o número só com mais de uma, os momentos, onde valem e, com o livro, o que a fonte amplia: "e, pelo Gradual Simples, no Comum dos Pastores...", e, no Comum dos Santos e Santas, "e, nas memórias, ...", as palavras da página da música); tocar abre a indicação num **modal** (`JanelaDaIndicacao`: folha que sobe de baixo no celular, janela no meio no computador; z-[48], abaixo das janelas de momentos e missas, que abrem por cima). O modal mexe numa cópia: "Cancelar", o X, o Esc, o toque fora e o "voltar" descartam (o "voltar" fecha só a janela de cima: o modal fica enquanto a entrada `indicacaoAberta` estiver no `history.state`); "Concluir" aplica (a linha pisca em dourado, `@keyframes destaque` no `globals.css`) e não fecha sem momento ou sem onde valer (`oQueFalta`, a frase embaixo do campo). Nele: os momentos, "Em quais missas" (Todas, Um tempo ou **Missas**) e as missas uma por linha, com o ponto da cor e, embaixo da que a fonte amplia, até onde (e, no Comum dos Santos e Santas, as memórias); "+ Missa" abre a `JanelaDeVariasMissas`, que marca várias de uma vez ("Pronto · 3 missas" fecha); "Remover esta indicação" no fim, em cinza, só com duas ou mais. "+ Também em outro momento" abre o modal vazio, e a linha só entra no "Concluir". Na música nova, a 1ª indicação começa em branco ("Escolha os momentos e as missas", `indicacaoEmBranco`): a fonte escolhida antes ainda a preenche, e o "+ Também" só aparece depois. Salvar com algo faltando abre o modal da indicação, dizendo o quê (`mostrarOQueFalta`, pela `ref` do `QuandoCantar`). Salvar grava só `indicacoes` (o banco calcula as colunas de antes). **Momentos** (de cada indicação): um ou mais (`SeletorDeMomentos`): no modal ficam só os marcados (fichas azul-claro, com X) e "+ Momento", que abre a janela com todos (da missa, na ordem da celebração, e da paróquia), a busca sem acento e "Criar o momento ..." quando a busca não acha um com o mesmo nome (cria o da paróquia, ou usa o que já existe). **Passar para minúsculas** (`lib/minusculas.ts`): com a letra em maiúsculas, passa a letra, o título e os autores, com os acordes no lugar; dá para desfazer. Na edição, o texto da cifra vem com a música e volta com os acordes em cima da letra (`cifraParaEditar`); sem mexer nele, a cifra é salva como estava. O Enter num campo de uma linha não envia o formulário (`evitarEnterQueSalva`).

**C2. Momentos da paróquia** (`/momentos`; editor+) — lista com quantas músicas usam cada um; criar, renomear (muda em todas as músicas, porque elas guardam o id), "Juntar com" outro da paróquia ou da missa (RPC `juntar_momentos`) e apagar só os sem uso.

**C3. Cifra digitada** (`/cifra/[id]?tom=G`; leitor+; vem do Montar, no tom do repertório, ou da página da música, no original; `?modo=letra` abre só a letra, o "Ver a letra completa" da música; o "voltar" volta para lá) — mostra a cifra no tom escolhido, com as ferramentas numa barra embaixo, **numa linha**: tom (− / +), cifra/letra (a música só com a letra abre nela, sem a troca; 44 px de altura, pedido do usuário, 2026-12-05), tamanho da letra (A−/A+, no `localStorage`) e manter a tela acesa (Screen Wake Lock, quando o navegador tem). Com todos os botões em 44 px, ela pedia 412 px e ia para duas linhas no celular, com o capo e a volta ao tom original nela: o usuário achou a estrutura ruim e quis a de antes, com o capo **em cima da cifra** (2026-12-05); não refazer. A página reserva embaixo a altura medida da barra (`--altura-da-barra`, com o `ResizeObserver`: com ou sem o aviso do PDF; em 360 px ela já quebrava em duas linhas antes). Em cima da cifra, a sugestão de capotraste e "Tom original (Em)" (o toque vale numa faixa de 44 px em volta do texto), **só quando há o que mostrar**: antes a linha ficava reservada, para mudar o tom sem empurrar a cifra, e no tom original sem capo era um espaço em branco (pedido do usuário, 2026-12-05, de tirá-lo; mudar o tom agora empurra a cifra uma linha). Embaixo do título (no computador, no cabeçalho), `DadosDaMusica`: os autores numa linha e as fontes na outra; com mais de uma fonte, só a 1ª (cortada, se não couber) e **"+N"**, que abre as outras, uma por linha (juntas com "·" não se sabia onde uma acabava; o toque vale numa faixa de 44 px em volta da linha; pedido do usuário, 2026-12-05). No cabeçalho, dois ícones (com o texto, o título da música sumia no celular): **"Compartilhar"** e imprimir (barras e abas somem no `print`). **Compartilhar** (pedido do usuário, 2026-12-05) manda o PDF do que está na tela, a cifra no tom (`... - F#.pdf`) ou só a letra (`... - letra.pdf`), pelo compartilhar do aparelho (o do celular; no computador, o do Windows ou do Mac). O PDF é feito **só no toque**, no próprio aparelho (`pdfDaCifra`, `lib/pdf-da-cifra.ts`, com o desenho do "Uma por folha"; a pdf-lib vem com o `import()` do toque, não antes): nada se prepara ao abrir a tela nem ao mudar o tom, porque quem só lê não paga nada (decisão do usuário, 2026-12-05). O navegador só abre o compartilhar perto do toque: o Chrome espera uns 5 segundos e abre direto (no teste, com a CPU 4× mais lenta e no `yarn dev`: 0,6 s no 1º toque, 0,07 s depois); se o navegador recusar pela espera (`NotAllowedError`, o Safari), o arquivo fica pronto e o aviso em cima da barra oferece **"Mandar o PDF"** (o toque novo abre na hora); sem o compartilhar de arquivos (Firefox, Linux), o PDF baixa e o aviso oferece **"Abrir o PDF"**. Cancelar o compartilhar não avisa nada; mudar o tom ou cifra/letra tira o aviso (`useCompartilharPdf`, `components/compartilhar-pdf.tsx`, com a `chave` do PDF). **Anterior e Próximo** (pedido do usuário, 2026-12-05; `lib/roteiro-da-cifra.ts`): aberta de um repertório salvo, a cifra traz no endereço a posição do canto (`?canto=3`) e lê da sessão o roteiro que a página do salvo guardou ao abrir o canto (`repertorio-roteiro-cifra`: os cantos na ordem, cada um com o momento, o título e como sai); vale só se o canto daquela posição for a música aberta (sem ele, ou vinda da música ou do Montar, a tela é a de sempre). Em cima, o momento e a posição ("Entrada · 3 de 12", em dourado); depois da cifra (a barra de baixo já está cheia), **"Anterior"** e **"Próximo"** (52 px, o momento pequeno em cima e o título em até duas linhas; sozinho, na largura toda). Todos os cantos do salvo são passos: a cifra digitada no tom salvo, a letra, o que sai em PDF (um cartão com "Abrir a partitura" ou "Abrir a cifra em PDF", que abre fora; sem a barra nem os ícones) e o que não tem nada ("sai só o título"). Trocam o endereço sem empilhar (`replace`): o "voltar" volta ao salvo de qualquer canto. Cada canto começa do zero, no alto (`key` com o endereço); a tela acesa ligada num canto continua nos outros (até recarregar).

**C4. Repertórios salvos** (`/repertorios`; leitor+) — em duas listas, **"Missas · N" e "Tempos · N"** (o seletor no alto; a escolhida fica na sessão, `repertorio-salvos-lista`), agrupados pelo tempo (o principal da missa; sacramentos à parte), com a faixa da cor litúrgica; o cartão todo abre a **página do repertório**; "PDF" abre a folha (C5) com os cantos do salvo (`cantosDoSalvo`, `lib/repertorio-salvo.ts`). **Página do repertório** (`/repertorios/[id]`): o tempo, o nome, a missa (ou "repertório do tempo"), o tipo, como os cantos saem ("9 em cifra · 1 em partitura · 2 só com o título", `resumoDosFormatos`; no cartão da lista, "Letras e partituras", `rotuloDosFormatos`) e quando foi salvo; "Editar" (abre o salvo no Montar, fluxo B), "PDF" (a folha) e **"Compartilhar"** (no celular, embaixo dos dois; no computador, os três numa linha); os cantos "Na ordem da missa" ("dos momentos", no do tempo), cada um com o momento e o que sai (o formato salvo ou o próximo que a música tem; a cifra digitada com o tom, "Cifra · G"; a letra e a cifra digitadas abrem no app, a cifra no tom salvo, com o "Anterior" e o "Próximo" pelos cantos do salvo (C3); o PDF, fora; sem nada, "Só o título"); quando a música não tem mais o formato salvo, a etiqueta fica âmbar e a linha avisa ("Salvo em partitura, que esta música não tem"). No ⋮: "Usar em outra missa" (não no repertório do tempo) (a `JanelaDeMissas`; abre no Montar com a outra missa; o salvo de origem não muda: o Revisar só oferece um novo) e "Excluir…" (com confirmação; volta à lista com o recado). **Compartilhar com quem canta** (`lib/compartilhar.ts`; o passo simples da ideia 3, sem migração): o texto para o WhatsApp, como o folheto de celular da skill `repertorio-liturgico` — a missa em negrito, o nome do repertório em itálico (só quando difere), cada momento em negrito e, embaixo, os títulos e o link do YouTube (`▶ https://youtu.be/<id>`: o curto, sem `si=`/`utm_*`, com o `t=`); sem data nem tom; canto sem vídeo, só o título. No celular (`pointer: coarse`), a folha do aparelho (`navigator.share`, que oferece o WhatsApp); no computador (ou se ela falhar), copia e avisa "Texto copiado. Cole na conversa do WhatsApp."

**C5. A folha "Gerar PDF"** (`FolhaDoPdf`, `components/gerar-pdf.tsx`; `lib/folha-pdf.ts`; 016) — abre no "Revisar e gerar", nos Salvos e na página do repertório; o PDF é feito na hora e não fica guardado: baixa com o nome do repertório (`nomeDoPdf`: "Quaresma - coral.pdf", com o "º", o "#" e os parênteses), a folha fecha e, no Revisar, vem a conclusão (B4); nos Salvos e na página do repertório, o aviso fixo embaixo, acima das abas, com "Abrir o PDF" (`PdfPronto`, components/gerar-pdf.tsx; no alto da página, o PDF de um cartão do fim da lista deixava o aviso fora da tela). Escolhas: **Papel** (A4, para imprimir, ou Celular), **Jeito** (no A4, "Folheto, em colunas" ou "Uma por folha"; no celular, "Folheto, seguidas" ou "Uma por página"), **Incluir**: os cantos do Ordinário (um interruptor só: Ato penitencial, Kyrie, Glória, Santo e Cordeiro, `MOMENTOS_DO_ORDINARIO`; o ato penitencial entra por decisão do usuário, 2026-12-04, embora os documentos não o contem), a Aclamação, "Numerar os cantos" e o botão "Ouvir" (só no celular, com o vídeo da música); o **tamanho da letra** (só no A4 em colunas: "A− 11 pt A+", de 9 a 14, 11 de padrão, `TAMANHO_DA_LETRA`, que a rota também confere; o título do canto, os autores, o momento e os espaços acompanham); o título (o da missa ou do tempo) e o subtítulo (o nome da paróquia). As escolhas ficam no `localStorage` por tipo (`repertorio-pdf-tempo`/`repertorio-pdf-missa`; o subtítulo, um só para os dois); o padrão do tempo é A4 em colunas, o da missa A4 uma por folha, os dois com a numeração. Nos Salvos (não no Revisar, onde o formato fica na lista dos cantos), o **Formato**: **"Como salvo"** (o padrão, sempre marcado ao abrir: cada canto no formato e no tom com que foi salvo, as escolhas canto a canto do Revisar; decisão do usuário, 2026-12-04) ou Letra, Cifra, Partitura (todos os cantos naquele); embaixo, como saem (`resumoDosFormatos`, as mesmas palavras do Revisar e da página do repertório). Para mudar um canto só, "Editar" (o Montar e o Revisar). Sem o formato pedido, a ordem do Cantate (`formatoQueSai`): letra → cifra → partitura; cifra → letra → partitura; partitura → cifra → letra; sem nada, só o título; a folha avisa antes ("2 sem letra: saem 1 com a cifra e 1 só com o título.", `avisoDosFormatos`). Não deduplica: a música em dois momentos sai duas vezes, todos os Salmos marcados saem, e dois Santos saem com as duas letras. No A4 em colunas, o canto que sai em PDF fica no lugar com "Partitura na página N" (link) e a página do arquivo vai para o fim; no A4 uma por folha, a letra fica em 12pt e, sem caber numa coluna, vai para duas (equilibradas, cortadas entre as estrofes; a que nem assim cabe continua na página seguinte, em duas colunas), em vez de diminuir (decisão do usuário, 2026-12-04; o PDF de antes, sem as opções, ainda diminui de 12 até 9); no celular, a capa com "Ir para" (os momentos, com link), uma página por momento (ou por canto) na altura dela, a faixa na cor com "Início" e os PDFs depois da página deles. A cor do PDF é a da missa ou do tempo (`corDoPdf`: o branco vira dourado). No celular é uma folha que sobe de baixo; no computador, uma janela no meio; o "voltar", o Esc, o X e o toque fora fecham.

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
  - **Cores** (`globals.css`, ver `docs/proposta-leiaute.html`): `primary` é o marinho do ícone, `dourado`/`dourado-suave`/`dourado-texto` os detalhes (etiqueta "Própria", acordes, foco), o fundo é cor de papel. A cor litúrgica é `bg-liturgica` (e afins), definida por `data-cor` num ancestral (`corDaMissa`); só em faixas, pontos e marcas, nunca em texto pequeno. Títulos em `font-serif` (Literata); o resto em Geist.
  - Mobile-first; largura típica de página `max-w-lg`/`max-w-3xl` centralizada, com `px-4 sm:py-8` (sem padding em cima no celular: o `Cabecalho` gruda no topo).
  - Toda tela começa com `<Cabecalho titulo descricao voltar|aoVoltar acoes />` (o Voltar tem 44 px). Barras fixas embaixo usam `bottom-[var(--altura-abas)]` (a altura das abas no celular; 0 no computador e sem abas) e a página reserva o espaço com `pb-*`. Tela de foco sem abas: `useSemAbas()`.
  - Ações que apagam ficam no `MenuDeAcoes` (⋮), longe do botão principal; botões com texto (ícone sozinho só em fechar/voltar/imprimir, no "Compartilhar" ao lado do imprimir na cifra e no "i" da observação no cartão do canto, com `aria-label`: com texto, ninguém tocaria nele, e quem não toca vê a observação ao escolher).
  - Confirmação: `const confirmar = useConfirmar()` (`components/confirmacao.tsx`) e `if (!(await confirmar({ titulo, texto, acao: "Excluir", perigo: true }))) return;`. **Nunca `confirm()`** do navegador. No celular é uma folha que sobe de baixo; no computador, uma janela no meio. O "voltar" do celular, o Esc e o toque fora cancelam, e o foco começa em "Cancelar". O título é curto ("Excluir repertório?"). O texto diz o que acontece, com o nome em negrito ("**Nome** será excluído. Esta ação não pode ser desfeita."; excluir a música a tira também dos repertórios salvos). O botão diz o verbo da ação (nunca "OK"). Também mostra uma informação com ação opcional: `sobretitulo` (o rótulo pequeno em cima, "Observação"), `acao` omitida (só o botão de fechar) e `cancelar` (o texto dele, "Fechar").
- **Padrão de mensagens de feedback:** estado `mensagem: Mensagem | null` (`{ tipo: "sucesso" | "erro" | "alerta"; texto }`) renderizado com `<Aviso mensagem aoFechar />` (`components/aviso.tsx`). Para avisar a tela seguinte (salvou e voltou à lista): `deixarRecado()`/`pegarRecado()`.
- **Constantes de domínio centralizadas:** `TEMPOS_LITURGICOS` (das músicas) e `TEMPOS_DAS_MISSAS` (do seletor da tela inicial: os mesmos e o Tríduo Pascal) vivem em `@/lib/constants`; os momentos da missa, em `MOMENTOS_DA_MISSA` (`@/lib/momentos`). Os valores **devem casar exatamente** com o banco (CHECK `momentos_validos`, `musicas.tempo_liturgico`, `missas.tempo`/`tempos` — atenção a `'Tempo Pascal'`, não `'Páscoa'`); momento da missa novo pede migração que atualize `momentos_validos`. Nossa Senhora, santos, Comuns e sacramentos **não são tempos**: são grupos dentro do seletor de missas (`gruposDasMissas`, pela chave e pelo catálogo). Ao adicionar/alterar tempos ou momentos, mexa **só** nesses arquivos.
- **Código portado do Cantate** (`pastoral_musica`): `lib/liturgia/`, `lib/catalogo.ts`, `lib/cifras.ts`/`lib/tons.ts`, `lib/minusculas.ts`, a base de `lib/fontes.ts` e as regras de `lib/tipos-de-missa.ts` (modelos, `lugarNaMissa`, avisos). O `lib/cifras.ts` é o do Cantate formatado com Prettier (largura 100), com os tons em `lib/tons.ts`: para trazer uma correção, aplique o mesmo diff. Ao corrigir uma regra litúrgica ou de cifra, corrija nos dois projetos. No app, o motor não roda na tela (não há data): o catálogo usa o santoral dele, e a migração 009 foi gerada com ele (os tempos de cada santo). As chaves do catálogo são as de `missas.chave`: celebração nova no catálogo pede uma migração que a insira em `missas` com os seus `tempos`.
- **Tamanho do JS da home:** a `chordsheetjs` não tem `sideEffects: false`; telas que só mudam o tom importam de `lib/tons.ts` e `components/seletor-tom.tsx` (sem a biblioteca). A página da música carrega a prévia da letra com `next/dynamic` (`components/previa-letra.tsx`), só quando há cifra digitada.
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
2. Aplicar **todas** as migrações de `supabase/migrations/` em ordem (001→017) no SQL Editor. A 009–017 são idempotentes (podem rodar de novo). O app novo depende delas: aplique-as **antes** de publicar o código.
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
npx supabase db reset                 # refaz o banco: migrações 001→017 + supabase/seed.sql
node supabase/teste/enviar-pdfs.mjs   # cria no Storage local os PDFs que o seed cita
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55421 NEXT_PUBLIC_SUPABASE_ANON_KEY=<ANON_KEY do `supabase status`> yarn dev
```
- As variáveis do processo valem mais que as do `.env.local` (o Next não as sobrescreve).
- O seed (`supabase/seed.sql`) cobre o máximo de casos: 7 usuários (admin, editor, leitor, inativos, sem nome, nome longo), 8 momentos da paróquia (2 sem uso), uma missa criada à mão, 76 músicas (todos os momentos, abrangências, tempos e semanas, fontes (com os quatro Álbuns da CNBB da lista e um digitado), cifra digitada/PDF/partitura/só YouTube/nada, tons difíceis, letra em maiúsculas, cifra longa, PDF que não existe, cadastro do app antigo; da 013: "O justo crescerá" com duas indicações e a fonte que amplia a ficha, "Todas" com "Um tempo", a fonte sem ficha e o app antigo com fonte; da 015: observação curta, com quebra de linha e a de 300 caracteres; da 016: duas só com a letra, uma com refrão e outra com as marcas "1." e "R."), 14 repertórios (com avisos, formato antigo, vazio, momentos inventados; "Advento II — Matriz", salvo em 2025: "Começar por ele", um canto do Tempo Comum fora das sugestões, tons e formatos por canto; da 016: dois do tempo, "Tempo do Advento" em letra, com 18 cantos (a mesma música em dois momentos, um momento da paróquia, partituras e uma só com o YouTube), e "Quaresma — coral" em partitura) e o histórico das músicas (cadastro pela Ana; edições do Edu (uma delas, a 2ª indicação de "O justo crescerá"), da Ana e da Edite, hoje inativa; uma pelo "Sistema"; a observação posta pelo Edu; músicas de antes do histórico; uma excluída). Quem edita no seed é o "login" da sessão: `set_config('request.jwt.claims', '{"sub":"<id>"...}', false)`. A lista dos casos está no topo do arquivo.
- Com o Supabase em 127.0.0.1/localhost (`lib/banco-local.ts`), o login mostra botões para entrar como Admin, Editor, Leitor e Inativo (senha de todos: `teste123`), e o merge de PDFs aceita o Storage em `http`. Em produção (https de supabase.co) nada disso aparece.
- A `supabase/config.toml` usa portas próprias (5542x) para não colidir com o Supabase local do Cantate (5432x).

---

## 9. Padrões Utilizados

- **BaaS / client-direct data access** — UI fala direto com o Supabase; sem camada de serviço própria.
- **RLS-first security** — autorização no banco; UI só esconde/exibe.
- **App Router** com Server/Client Components, Route Handlers e Middleware (Next.js 15).
- **Context API** para estado de auth global (`AuthProvider` + `useAuth`).
- **shadcn/ui** (Radix + Tailwind + CVA) para componentes.
- **PWA** com manifest + service worker (network-first p/ navegações HTML; stale-while-revalidate p/ assets; bypass para outras origens — o Supabase —, para `/api/` e `/auth/` e para as trocas de tela do Next, RSC: `?_rsc=` ou o cabeçalho `RSC`). **Nunca** guardar respostas do banco nem as trocas de tela no SW: com stale-while-revalidate, a consulta seguinte voltava com a resposta anterior, e depois de um deploy a troca de tela podia mostrar a tela antiga (cache `v4`; o bypass antes era por "supabase" no endereço, que não pega um Supabase local).
- **Versão nova** (como no Cantate): o SW novo não assume sozinho (sem `skipWaiting` no `install`); `sw-registrar.tsx` mostra "Há uma versão nova do app. [Depois] [Atualizar]", e o "Atualizar" manda `{ tipo: "ATUALIZAR" }` ao SW que espera e recarrega no `controllerchange`. Não recarrega sozinho para não cair no meio de uma celebração. Ao voltar para o app (`visibilitychange`), procura versão nova. Mudar o `sw.js` é o que dispara o aviso (por isso a linha "Versão do app" do `sw.js` muda junto com o `package.json` a cada release); ao mudar a estratégia de cache, troque também o `CACHE_NAME`.
- **No `yarn dev` não há SW** (ele guardava o JavaScript antigo entre uma mudança e outra; o registrador desregistra o que houver). Para testar o SW e o aviso, use o build de produção (`yarn build && yarn start`), numa cópia à parte se o `yarn dev` estiver rodando (a `.next` é a mesma).
- **Optimistic UI / re-fetch** — após mutações, re-busca a lista (ex.: `fetchMusicas()`), sem cache global de dados.

---

## 10. Pontos de Atenção (dívida técnica conhecida)

Considere ao mexer nestas áreas:

1. **`lib/supabase.ts` é legado** (sem SSR) — não usar em código novo; possível código morto.
2. **Sem testes automatizados** nem framework de teste; validação é manual via `yarn dev`.
3. **Limpeza de Storage é best-effort** — `removeStorageFileByUrl` (em `lib/storage.ts`) loga e segue se falhar; depende da policy de `DELETE` da migração `005` estar aplicada.
4. **Fluxos client-side multi-passo remanescentes** — o salvar-repertório já é atômico (RPC `salvar_repertorio`), mas o cadastro/edição de música ainda faz upload + insert/update sequenciais (não transacionais).
5. **Colunas de "quando cantar" de antes da 013** (`abrangencia`, `tempo_liturgico`, `missa_id`, `semana_de`/`semana_ate`; e `momento`, da 011) — só o app antigo as grava; o app novo lê `indicacoes` (e `momentos`, calculada). Quando não houver mais app antigo instalado, uma migração pode tirá-las (com os CHECKs `chk_abrangencia_musica`/`chk_musicas_semanas`, a parte "app antigo" do trigger e a FK de `missa_id`). Até lá, consulta nova usa `indicacoes`, não elas.

> **Resolvidos na auditoria (código + migrações 004–007):** SSRF/sem-auth em `/api/merge-pdfs` (auth + allowlist); divergência `'Páscoa'`×`'Tempo Pascal'` e constantes duplicadas (→ `lib/constants.ts`); salvar repertório sem transação (→ RPC `salvar_repertorio`); erros de leitura silenciados (agora surfaçados); PDFs órfãos no Storage (→ `lib/storage.ts`); policies de Storage não versionadas (→ `005`); Service Worker com cache fixo `v1` (agora network-first); nomes antigos das policies de `missas` (→ `006`); `favicon.ico` duplicado.

---

## 11. Melhorias Futuras (planejadas, ainda não implementadas)

### Auth inicial via SSR (eliminar o "flash" das abas)
**Problema:** o estado de auth (usuário + `role`) é resolvido só no cliente, após a hidratação, via `fetchPerfil` (rede). O que depende do papel (o "Editar" e o histórico na música, o "Nova" e a aba dos momentos na lista, o avatar) só aparece depois desse round-trip em loads completos (F5).

**Hoje:** as abas são as mesmas para todos (a de Músicas deixou de depender do papel), então não pulam mais; só o avatar pisca enquanto o perfil carrega e os botões de editor aparecem um instante depois.

**Solução definitiva (opção 4, não implementada):** buscar sessão + perfil **no servidor** (o `layout.tsx` já é Server Component; `createSupabaseServer()` e os cookies SSR já existem) e injetar `initialUser`/`initialPerfil` como props no `AuthProvider`, que passa a iniciar com `loading=false`. O avatar e os botões de editor saem certos no primeiro HTML, sem gate, sem flash e com hidratação consistente. Arquivos afetados: `layout.tsx` (async + fetch), `auth-provider.tsx` (props iniciais + guard no `onAuthStateChange` para evitar refetch), `navegacao.tsx` (remover o resíduo de `loading` do avatar). Trade-off: latência migra para o TTFB (cacheável por request) e exige cuidado com hydration mismatch. Vale a pena fazer junto com qualquer outra migração de auth para SSR.

---

_Ao concluir uma alteração: rode `yarn lint` e valide manualmente com `yarn dev`. Mudanças de schema vão para uma nova migração em `supabase/migrations/` (numeração sequencial) e exigem ajuste das policies RLS quando envolvem novas operações de dados._
