-- ============================================================
-- Repertório para Missa — as missas do Natal e as das vigílias
-- Executar no SQL Editor do Supabase APÓS as migrações 001-017.
-- ============================================================
--
-- Motivação: o Natal tinha uma missa só ("Natal do Senhor"), mas o Missal
-- tem quatro, cada uma com as suas antífonas e leituras: a da Vigília (24/12,
-- à tarde), a da Noite, a da Aurora e a do Dia. As solenidades com a missa da
-- vigília (Epifania, Ascensão, Pentecostes, São João Batista, São Pedro e São
-- Paulo e a Assunção) também não a tinham. (A Vigília Pascal já existe.)
--
-- O que esta migração faz:
--   1. `missas.ordem` passa a NUMERIC, para cada missa nova ficar junto da
--      sua celebração sem renumerar as outras.
--   2. Insere as dez missas, com a chave do catálogo (src/lib/catalogo.ts,
--      MISSAS_DAS_CELEBRACOES: a da celebração com o sufixo,
--      'tempo:natal:noite', 'santo:06-24:vigilia') e o tempo e os tempos da
--      celebração. As do Natal ficam logo depois do "Natal do Senhor", na
--      ordem do dia; cada vigília, logo antes da sua celebração.
--   3. Uma missa criada à mão com o mesmo nome (sem chave) ganha a chave, em
--      vez de entrar outra igual.
--
-- A celebração ("Natal do Senhor", "Pentecostes") continua, com as músicas e
-- os repertórios dela: a música da celebração serve em todas as suas missas
-- e a de uma das missas, só nela (regra do app, `encaixeNaMissa` em
-- src/lib/missas.ts; o banco não precisa saber). Nada que já existe muda.
--
-- Idempotente: pode ser executada de novo sem duplicar nada.

-- 1. Ordem com casas decimais.
DO $$
BEGIN
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'missas' AND column_name = 'ordem') <> 'numeric' THEN
    ALTER TABLE public.missas ALTER COLUMN ordem TYPE NUMERIC;
  END IF;
END $$;

-- As missas das celebrações: chave, celebração, nome e o deslocamento da
-- ordem em relação à da celebração.
DROP TABLE IF EXISTS _missas_das_celebracoes;
CREATE TEMP TABLE _missas_das_celebracoes (
  chave   TEXT PRIMARY KEY,
  mae     TEXT NOT NULL,
  nome    TEXT NOT NULL,
  desvio  NUMERIC NOT NULL
);

INSERT INTO _missas_das_celebracoes (chave, mae, nome, desvio) VALUES
  ('tempo:natal:vigilia',     'tempo:natal',       'Natal do Senhor: Missa da Vigília',    0.1),
  ('tempo:natal:noite',       'tempo:natal',       'Natal do Senhor: Missa da Noite',      0.2),
  ('tempo:natal:aurora',      'tempo:natal',       'Natal do Senhor: Missa da Aurora',     0.3),
  ('tempo:natal:dia',         'tempo:natal',       'Natal do Senhor: Missa do Dia',        0.4),
  ('tempo:epifania:vigilia',  'tempo:epifania',    'Vigília da Epifania',                 -0.5),
  ('tempo:ascensao:vigilia',  'tempo:ascensao',    'Vigília da Ascensão',                 -0.5),
  ('tempo:pentecostes:vigilia', 'tempo:pentecostes', 'Vigília de Pentecostes',            -0.5),
  ('santo:06-24:vigilia',     'santo:06-24',       'Vigília de São João Batista',         -0.5),
  ('santo:06-29:vigilia',     'santo:06-29',       'Vigília dos Santos Pedro e Paulo',    -0.5),
  ('santo:08-15:vigilia',     'santo:08-15',       'Vigília da Assunção de Nossa Senhora', -0.5);

-- 3. A missa criada à mão com o mesmo nome ganha a chave.
UPDATE public.missas m
SET chave = n.chave
FROM _missas_das_celebracoes n
WHERE m.nome = n.nome
  AND m.chave IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.missas x WHERE x.chave = n.chave);

-- 2. As que faltam, com o tempo e os tempos da celebração (sem ela, não entram).
INSERT INTO public.missas (nome, tempo, tempos, ordem, chave)
SELECT n.nome, c.tempo, c.tempos, c.ordem + n.desvio, n.chave
FROM _missas_das_celebracoes n
JOIN public.missas c ON c.chave = n.mae
WHERE NOT EXISTS (SELECT 1 FROM public.missas x WHERE x.chave = n.chave)
ON CONFLICT (nome) DO NOTHING;

-- Tempo, tempos e ordem das que já existiam (criadas à mão ou de uma execução anterior).
UPDATE public.missas m
SET tempo = c.tempo, tempos = c.tempos, ordem = c.ordem + n.desvio, updated_at = now()
FROM _missas_das_celebracoes n
JOIN public.missas c ON c.chave = n.mae
WHERE m.chave = n.chave
  AND (m.tempo IS DISTINCT FROM c.tempo
       OR m.tempos IS DISTINCT FROM c.tempos
       OR m.ordem IS DISTINCT FROM c.ordem + n.desvio);

DROP TABLE _missas_das_celebracoes;
