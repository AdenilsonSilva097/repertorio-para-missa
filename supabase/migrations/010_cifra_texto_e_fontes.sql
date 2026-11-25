-- ============================================================
-- Repertório para Missa — cifra digitada (com mudança de tom) e fontes
-- Executar no SQL Editor do Supabase APÓS a migração 009.
-- ============================================================
--
-- 1. Cifra em texto: além do PDF da cifra (`cifra_pdf_url`), a música pode ter
--    a cifra colada de qualquer site, guardada em ChordPro ("[G]Vinde, [D]povo").
--    Assim o app muda o tom (transpõe os acordes) na tela e no PDF unificado.
--      - `cifra_chordpro`: o texto (até 50 mil caracteres).
--      - `tom_original`: o tom em que a cifra foi escrita ("G", "F#m", "Bb").
--      - `tem_cifra`: calculada (a lista não precisa trazer o texto inteiro).
--
-- 2. De onde vem a música (`fontes`, JSONB): Gradual Simples (a missa),
--    Gradual Romano e antífona do Missal (a celebração), Hinário da CNBB (o
--    volume) ou outro livro. Ex.:
--      [{"livro":"gradual_simples","parte":"gs:tempo-comum-2","nome_livro":null,"volume":null}]
--
-- 3. Semanas em que a música é mais indicada (`semana_de`/`semana_ate`), só
--    para a abrangência "tempo litúrgico": a Missa II do Tempo Comum do
--    Gradual Simples vale no Tempo Comum, mais indicada da 5ª à 8ª semana.
--    Não esconde a música nas outras semanas; só a põe primeiro na lista.
--    (Substitui a proposta de docs/recomendacao-domingos.md.)
--
-- 4. `repertorio_musicas.tom`: o tom escolhido para a música no repertório
--    (vale para a cifra digitada; vazio = tom original).
--
-- Idempotente.

-- 1. Cifra em texto
ALTER TABLE public.musicas
  ADD COLUMN IF NOT EXISTS cifra_chordpro TEXT,
  ADD COLUMN IF NOT EXISTS tom_original TEXT;

ALTER TABLE public.musicas
  ADD COLUMN IF NOT EXISTS tem_cifra BOOLEAN
  GENERATED ALWAYS AS (coalesce(length(btrim(cifra_chordpro)), 0) > 0) STORED;

ALTER TABLE public.musicas DROP CONSTRAINT IF EXISTS chk_musicas_cifra_tamanho;
ALTER TABLE public.musicas ADD CONSTRAINT chk_musicas_cifra_tamanho
  CHECK (cifra_chordpro IS NULL OR length(cifra_chordpro) <= 50000);

ALTER TABLE public.musicas DROP CONSTRAINT IF EXISTS chk_musicas_tom_original;
ALTER TABLE public.musicas ADD CONSTRAINT chk_musicas_tom_original
  CHECK (tom_original IS NULL OR tom_original ~ '^[A-G][#b]?m?$');

-- 2. Fontes
ALTER TABLE public.musicas
  ADD COLUMN IF NOT EXISTS fontes JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.musicas DROP CONSTRAINT IF EXISTS chk_musicas_fontes;
ALTER TABLE public.musicas ADD CONSTRAINT chk_musicas_fontes
  CHECK (jsonb_typeof(fontes) = 'array');

-- 3. Semanas mais indicadas (0 = de Cinzas ao sábado seguinte, na Quaresma)
ALTER TABLE public.musicas
  ADD COLUMN IF NOT EXISTS semana_de INTEGER,
  ADD COLUMN IF NOT EXISTS semana_ate INTEGER;

ALTER TABLE public.musicas DROP CONSTRAINT IF EXISTS chk_musicas_semanas;
ALTER TABLE public.musicas ADD CONSTRAINT chk_musicas_semanas CHECK (
  (semana_de IS NULL AND semana_ate IS NULL) OR
  (
    abrangencia = 'tempo_liturgico'
    AND semana_de BETWEEN 0 AND 34
    AND semana_ate BETWEEN semana_de AND 34
  )
);

-- 4. Tom escolhido no repertório
ALTER TABLE public.repertorio_musicas
  ADD COLUMN IF NOT EXISTS tom TEXT;

ALTER TABLE public.repertorio_musicas DROP CONSTRAINT IF EXISTS chk_repertorio_musicas_tom;
ALTER TABLE public.repertorio_musicas ADD CONSTRAINT chk_repertorio_musicas_tom
  CHECK (tom IS NULL OR tom ~ '^[A-G][#b]?m?$');
