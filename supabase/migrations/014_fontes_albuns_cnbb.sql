-- ============================================================
-- 014 — Álbuns da CNBB em "De onde vem" (`musicas.fontes`)
--
-- O livro novo "albuns_cnbb" junta os álbuns da CNBB: os da lista (ALBUNS_DA_CNBB, lib/fontes.ts) e
-- qualquer outro, pelo nome:
--   {"livro":"albuns_cnbb","parte":"cnbb:vinde-adoremos","nome_livro":null,"volume":null}
--   {"livro":"albuns_cnbb","parte":null,"nome_livro":"<o nome digitado>","volume":null}
-- Os da lista: cnbb:antifonario-missal (Antifonário do Missal Romano), cnbb:hosana-ao-filho-de-davi
-- (Cantos para a Semana Santa), cnbb:misericordia-quaresma-c (A misericórdia no caminho da Páscoa,
-- Quaresma, Ano C) e cnbb:vinde-adoremos (Cantos para Advento e Natal).
--
-- Aqui, nas músicas que já existem:
--   · o Antifonário do Missal Romano, que era um livro à parte ("antifonario_missal"), vira o álbum;
--   · a "Antífona do Missal Romano" ("missal_romano", com a celebração) sai. A montagem não muda:
--     depois da 013 a fonte só amplia a ficha que já está numa indicação até as OUTRAS celebrações
--     dela, e a antífona tinha uma só.
-- Cada mudança fica no histórico (012) como do "Sistema", com a origem.
--
-- O app antigo (até a 0.3.x, enquanto não toca em "Atualizar") ainda oferece os dois livros de antes:
-- o que ele gravar o app novo lê e mostra com o nome de antes (LIVROS_DE_ANTES), e a antífona continua
-- em `celebracoes_da_fonte()` (013) para ele. Ele não conhece os álbuns: não os mostra e, se salvar a
-- música, os perde.
--
-- Idempotente: pode rodar de novo (só mexe nas músicas que ainda têm os livros de antes).
-- ============================================================

DO $$
BEGIN
  PERFORM set_config('app.origem', 'O Antifonário do Missal Romano passou para os Álbuns da CNBB', true);
  UPDATE public.musicas m
     SET fontes = (
           SELECT jsonb_agg(
                    CASE WHEN e.f->>'livro' = 'antifonario_missal'
                      THEN '{"livro":"albuns_cnbb","parte":"cnbb:antifonario-missal","nome_livro":null,"volume":null}'::jsonb
                      ELSE e.f
                    END
                    ORDER BY e.n)
             FROM jsonb_array_elements(m.fontes) WITH ORDINALITY AS e(f, n)
         )
   WHERE m.fontes @> '[{"livro":"antifonario_missal"}]';

  PERFORM set_config('app.origem', 'Saiu a fonte "Antífona do Missal Romano"', true);
  UPDATE public.musicas m
     SET fontes = coalesce((
           SELECT jsonb_agg(e.f ORDER BY e.n)
             FROM jsonb_array_elements(m.fontes) WITH ORDINALITY AS e(f, n)
            WHERE e.f->>'livro' IS DISTINCT FROM 'missal_romano'
         ), '[]'::jsonb)
   WHERE m.fontes @> '[{"livro":"missal_romano"}]';

  PERFORM set_config('app.origem', '', true);
END $$;
