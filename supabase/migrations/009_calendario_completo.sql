-- ============================================================
-- Repertório para Missa — todas as missas do ano litúrgico, por tempo
-- Executar no SQL Editor do Supabase APÓS as migrações 001-008.
-- ============================================================
--
-- Motivação: a tabela `missas` tinha só as 62 celebrações do seed de 2026
-- (faltavam o 7º, 8º, 9º e 31º domingos do Tempo Comum, o Sagrado Coração, a
-- Missa do Crisma, os santos, Nossa Senhora Aparecida...). O catálogo completo
-- vem de src/lib/catalogo.ts (o mesmo do Cantate), e o tempo em que cada santo
-- cai foi calculado pelo motor litúrgico (src/lib/liturgia) de 2000 a 2099.
--
-- O repertório continua ligado a uma MISSA (não a uma data). Na tela inicial,
-- o campo Tempo tem só os tempos litúrgicos (Advento, Tempo do Natal,
-- Quaresma, Tríduo Pascal, Tempo Pascal, Tempo Comum) e o campo Missa, as
-- missas daquele tempo (`missas.tempos`):
--   - domingos e solenidades do tempo;
--   - Nossa Senhora e santos, em todos os tempos em que podem cair (Santo
--     André, 30/11, no Advento e no Tempo Comum; a Imaculada Conceição só no
--     Advento);
--   - os sacramentos (Casamento, Batizado...), em todos os tempos menos o
--     Tríduo;
--   - o "Dia de semana" de cada tempo.
-- Os Comuns (Comum dos Mártires...) não aparecem na tela inicial
-- (`tempos` vazio): servem para marcar músicas no cadastro.
--
-- O que esta migração faz:
--   1. `missas.chave`: a chave da celebração no catálogo, ex.: 'tempo:comum-15',
--      'santo:10-12', 'comum:martires', 'sacramento:casamento', 'semana:advento'.
--   2. `missas.tempos`: os tempos em que a missa aparece na tela inicial.
--      `missas.tempo` passa a ser o tempo principal (o mais frequente) e fica
--      vazio (NULL) nos Comuns e nos sacramentos, que não são de um tempo.
--   3. Dá a chave às missas que já existem (pelo nome do seed 001 ou pelo nome
--      do catálogo). Nenhuma missa existente é renomeada.
--   4. Remove o '7º Domingo da Páscoa' SÓ se nada o usa (no Brasil a Ascensão
--      é celebrada nesse domingo). Se houver música ou repertório ligado a ele,
--      a linha fica, sem chave, no Tempo Pascal.
--   5. Insere as celebrações que faltam (312 no catálogo).
--   6. Reorganiza `tempo`, `tempos` e `ordem`: domingos e solenidades na ordem do
--      ano litúrgico, depois Nossa Senhora e os santos pela data, os Comuns e
--      os sacramentos. Missas sem chave vão para o fim e aparecem no seu tempo
--      (ou em todos, se o tempo delas não for um tempo litúrgico).
--
-- Idempotente: pode ser executada de novo sem duplicar nada.

-- 1 e 2. Colunas novas
ALTER TABLE public.missas ADD COLUMN IF NOT EXISTS chave TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_missas_chave ON public.missas (chave);
ALTER TABLE public.missas ADD COLUMN IF NOT EXISTS tempos TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE public.missas ALTER COLUMN tempo DROP NOT NULL;

-- Catálogo (gerado): chave, nome curto, nome completo, tempo principal, tempos, ordem.
CREATE TEMP TABLE _catalogo_missas (
  chave    TEXT PRIMARY KEY,
  nome     TEXT NOT NULL,
  completo TEXT NOT NULL,
  tempo    TEXT,
  tempos   TEXT[] NOT NULL,
  ordem    INTEGER NOT NULL
);

INSERT INTO _catalogo_missas (chave, nome, completo, tempo, tempos, ordem) VALUES
  ('tempo:advento-1', '1º Domingo do Advento', '1º Domingo do Advento', 'Advento', ARRAY['Advento']::TEXT[], 1001),
  ('tempo:advento-2', '2º Domingo do Advento', '2º Domingo do Advento', 'Advento', ARRAY['Advento']::TEXT[], 1002),
  ('tempo:advento-3', '3º Domingo do Advento', '3º Domingo do Advento', 'Advento', ARRAY['Advento']::TEXT[], 1003),
  ('tempo:advento-4', '4º Domingo do Advento', '4º Domingo do Advento', 'Advento', ARRAY['Advento']::TEXT[], 1004),
  ('tempo:natal', 'Natal', 'Natal de Nosso Senhor Jesus Cristo', 'Tempo do Natal', ARRAY['Tempo do Natal']::TEXT[], 2001),
  ('tempo:sagrada-familia', 'Sagrada Família', 'Sagrada Família, Jesus, Maria e José', 'Tempo do Natal', ARRAY['Tempo do Natal']::TEXT[], 2002),
  ('tempo:mae-de-deus', 'Santa Maria, Mãe de Deus', 'Santa Maria, Mãe de Deus', 'Tempo do Natal', ARRAY['Tempo do Natal']::TEXT[], 2003),
  ('tempo:epifania', 'Epifania', 'Epifania do Senhor', 'Tempo do Natal', ARRAY['Tempo do Natal']::TEXT[], 2004),
  ('tempo:batismo', 'Batismo do Senhor', 'Batismo do Senhor', 'Tempo do Natal', ARRAY['Tempo do Natal']::TEXT[], 2005),
  ('tempo:cinzas', 'Cinzas', 'Quarta-feira de Cinzas', 'Quaresma', ARRAY['Quaresma']::TEXT[], 3001),
  ('tempo:quaresma-1', '1º Domingo da Quaresma', '1º Domingo da Quaresma', 'Quaresma', ARRAY['Quaresma']::TEXT[], 3002),
  ('tempo:quaresma-2', '2º Domingo da Quaresma', '2º Domingo da Quaresma', 'Quaresma', ARRAY['Quaresma']::TEXT[], 3003),
  ('tempo:quaresma-3', '3º Domingo da Quaresma', '3º Domingo da Quaresma', 'Quaresma', ARRAY['Quaresma']::TEXT[], 3004),
  ('tempo:quaresma-4', '4º Domingo da Quaresma', '4º Domingo da Quaresma', 'Quaresma', ARRAY['Quaresma']::TEXT[], 3005),
  ('tempo:quaresma-5', '5º Domingo da Quaresma', '5º Domingo da Quaresma', 'Quaresma', ARRAY['Quaresma']::TEXT[], 3006),
  ('tempo:ramos', 'Domingo de Ramos', 'Domingo de Ramos e da Paixão do Senhor', 'Quaresma', ARRAY['Quaresma']::TEXT[], 3007),
  ('tempo:quinta-santa', 'Quinta-feira Santa', 'Quinta-feira Santa', 'Tríduo Pascal', ARRAY['Tríduo Pascal']::TEXT[], 4001),
  ('tempo:missa-crisma', 'Missa do Crisma', 'Missa do Crisma', 'Quaresma', ARRAY['Quaresma']::TEXT[], 3008),
  ('tempo:sexta-paixao', 'Sexta-feira da Paixão', 'Sexta-feira da Paixão do Senhor', 'Tríduo Pascal', ARRAY['Tríduo Pascal']::TEXT[], 4002),
  ('tempo:vigilia-pascal', 'Vigília Pascal', 'Vigília Pascal', 'Tríduo Pascal', ARRAY['Tríduo Pascal']::TEXT[], 4003),
  ('tempo:pascoa', 'Páscoa', 'Domingo da Páscoa na Ressurreição do Senhor', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 5001),
  ('tempo:pascoa-2', '2º Domingo da Páscoa', '2º Domingo da Páscoa', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 5002),
  ('tempo:pascoa-3', '3º Domingo da Páscoa', '3º Domingo da Páscoa', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 5003),
  ('tempo:pascoa-4', '4º Domingo da Páscoa', '4º Domingo da Páscoa', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 5004),
  ('tempo:pascoa-5', '5º Domingo da Páscoa', '5º Domingo da Páscoa', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 5005),
  ('tempo:pascoa-6', '6º Domingo da Páscoa', '6º Domingo da Páscoa', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 5006),
  ('tempo:ascensao', 'Ascensão do Senhor', 'Ascensão do Senhor', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 5007),
  ('tempo:pentecostes', 'Pentecostes', 'Domingo de Pentecostes', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 5008),
  ('tempo:trindade', 'Santíssima Trindade', 'Santíssima Trindade', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6001),
  ('tempo:corpus', 'Corpus Christi', 'Santíssimo Corpo e Sangue de Cristo', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6002),
  ('tempo:sagrado-coracao', 'Sagrado Coração de Jesus', 'Sagrado Coração de Jesus', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6003),
  ('tempo:comum-2', '2º Domingo do Tempo Comum', '2º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6004),
  ('tempo:comum-3', '3º Domingo do Tempo Comum', '3º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6005),
  ('tempo:comum-4', '4º Domingo do Tempo Comum', '4º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6006),
  ('tempo:comum-5', '5º Domingo do Tempo Comum', '5º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6007),
  ('tempo:comum-6', '6º Domingo do Tempo Comum', '6º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6008),
  ('tempo:comum-7', '7º Domingo do Tempo Comum', '7º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6009),
  ('tempo:comum-8', '8º Domingo do Tempo Comum', '8º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6010),
  ('tempo:comum-9', '9º Domingo do Tempo Comum', '9º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6011),
  ('tempo:comum-10', '10º Domingo do Tempo Comum', '10º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6012),
  ('tempo:comum-11', '11º Domingo do Tempo Comum', '11º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6013),
  ('tempo:comum-12', '12º Domingo do Tempo Comum', '12º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6014),
  ('tempo:comum-13', '13º Domingo do Tempo Comum', '13º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6015),
  ('tempo:comum-14', '14º Domingo do Tempo Comum', '14º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6016),
  ('tempo:comum-15', '15º Domingo do Tempo Comum', '15º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6017),
  ('tempo:comum-16', '16º Domingo do Tempo Comum', '16º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6018),
  ('tempo:comum-17', '17º Domingo do Tempo Comum', '17º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6019),
  ('tempo:comum-18', '18º Domingo do Tempo Comum', '18º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6020),
  ('tempo:comum-19', '19º Domingo do Tempo Comum', '19º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6021),
  ('tempo:comum-20', '20º Domingo do Tempo Comum', '20º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6022),
  ('tempo:comum-21', '21º Domingo do Tempo Comum', '21º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6023),
  ('tempo:comum-22', '22º Domingo do Tempo Comum', '22º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6024),
  ('tempo:comum-23', '23º Domingo do Tempo Comum', '23º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6025),
  ('tempo:comum-24', '24º Domingo do Tempo Comum', '24º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6026),
  ('tempo:comum-25', '25º Domingo do Tempo Comum', '25º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6027),
  ('tempo:comum-26', '26º Domingo do Tempo Comum', '26º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6028),
  ('tempo:comum-27', '27º Domingo do Tempo Comum', '27º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6029),
  ('tempo:comum-28', '28º Domingo do Tempo Comum', '28º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6030),
  ('tempo:comum-29', '29º Domingo do Tempo Comum', '29º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6031),
  ('tempo:comum-30', '30º Domingo do Tempo Comum', '30º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6032),
  ('tempo:comum-31', '31º Domingo do Tempo Comum', '31º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6033),
  ('tempo:comum-32', '32º Domingo do Tempo Comum', '32º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6034),
  ('tempo:comum-33', '33º Domingo do Tempo Comum', '33º Domingo do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6035),
  ('tempo:cristo-rei', 'Cristo Rei', 'Nosso Senhor Jesus Cristo, Rei do Universo', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6036),
  ('semana:advento', 'Dia de semana do Advento', 'Dia de semana do Advento', 'Advento', ARRAY['Advento']::TEXT[], 1900),
  ('semana:natal', 'Dia de semana do Tempo do Natal', 'Dia de semana do Tempo do Natal', 'Tempo do Natal', ARRAY['Tempo do Natal']::TEXT[], 2900),
  ('semana:quaresma', 'Dia de semana da Quaresma', 'Dia de semana da Quaresma', 'Quaresma', ARRAY['Quaresma']::TEXT[], 3900),
  ('semana:pascoa', 'Dia de semana do Tempo Pascal', 'Dia de semana do Tempo Pascal', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 5900),
  ('semana:tempo-comum', 'Dia de semana do Tempo Comum', 'Dia de semana do Tempo Comum', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 6900),
  ('santo:02-11', 'Nossa Senhora de Lourdes', 'Bem-aventurada Virgem Maria de Lourdes', 'Tempo Comum', ARRAY['Tempo Comum', 'Quaresma']::TEXT[], 7001),
  ('santo:05-13', 'Nossa Senhora de Fátima', 'Bem-aventurada Virgem Maria de Fátima', 'Tempo Pascal', ARRAY['Tempo Pascal', 'Tempo Comum']::TEXT[], 7002),
  ('santo:05-31', 'Visitação de Nossa Senhora', 'Visitação da Bem-aventurada Virgem Maria', 'Tempo Comum', ARRAY['Tempo Comum', 'Tempo Pascal']::TEXT[], 7003),
  ('santo:07-16', 'Nossa Senhora do Monte Carmelo', 'Bem-aventurada Virgem Maria do Monte Carmelo', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 7004),
  ('santo:08-05', 'Dedicação da Basílica de Santa Maria Maior', 'Dedicação da Basílica de Santa Maria Maior', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 7005),
  ('santo:08-15', 'Assunção de Nossa Senhora', 'Assunção da Bem-aventurada Virgem Maria', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 7006),
  ('santo:08-22', 'Nossa Senhora Rainha', 'Bem-aventurada Virgem Maria Rainha', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 7007),
  ('santo:09-08', 'Natividade de Nossa Senhora', 'Natividade da Bem-aventurada Virgem Maria', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 7008),
  ('santo:09-12', 'Santíssimo Nome de Maria', 'Santíssimo Nome de Maria', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 7009),
  ('santo:09-15', 'Nossa Senhora das Dores', 'Bem-aventurada Virgem Maria das Dores', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 7010),
  ('santo:10-07', 'Nossa Senhora do Rosário', 'Bem-aventurada Virgem Maria do Rosário', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 7011),
  ('santo:10-12', 'Nossa Senhora Aparecida', 'Bem-aventurada Virgem Maria da Conceição Aparecida', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 7012),
  ('santo:11-21', 'Apresentação de Nossa Senhora', 'Apresentação da Bem-aventurada Virgem Maria', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 7013),
  ('santo:12-08', 'Imaculada Conceição de Nossa Senhora', 'Imaculada Conceição da Bem-aventurada Virgem Maria', 'Advento', ARRAY['Advento']::TEXT[], 7014),
  ('santo:12-10', 'Nossa Senhora de Loreto', 'Bem-aventurada Virgem Maria de Loreto', 'Advento', ARRAY['Advento']::TEXT[], 7015),
  ('santo:12-12', 'Nossa Senhora de Guadalupe', 'Bem-aventurada Virgem Maria de Guadalupe, padroeira principal da América', 'Advento', ARRAY['Advento']::TEXT[], 7016),
  ('tempo:mae-da-igreja', 'Nossa Senhora, Mãe da Igreja', 'Bem-aventurada Virgem Maria, Mãe da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 7017),
  ('tempo:imaculado-coracao', 'Imaculado Coração de Maria', 'Imaculado Coração da Bem-aventurada Virgem Maria', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 7018),
  ('tempo:santa-maria-sabado', 'Santa Maria no Sábado', 'Santa Maria no Sábado', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 7019),
  ('santo:01-02', 'Santos Basílio Magno e Gregório Nazianzeno', 'Santos Basílio Magno e Gregório Nazianzeno, bispos e doutores da Igreja', 'Tempo do Natal', ARRAY['Tempo do Natal']::TEXT[], 8001),
  ('santo:01-03', 'Santíssimo Nome de Jesus', 'Santíssimo Nome de Jesus', 'Tempo do Natal', ARRAY['Tempo do Natal']::TEXT[], 8002),
  ('santo:01-07', 'São Raimundo de Penaforte', 'São Raimundo de Penaforte, presbítero', 'Tempo do Natal', ARRAY['Tempo do Natal']::TEXT[], 8003),
  ('santo:01-13', 'Santo Hilário', 'Santo Hilário, bispo e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8004),
  ('santo:01-17', 'Santo Antão', 'Santo Antão, abade', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8005),
  ('santo:01-20:fabiano', 'São Fabiano', 'São Fabiano, papa e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8006),
  ('santo:01-20:sebastiao', 'São Sebastião', 'São Sebastião, mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8007),
  ('santo:01-21', 'Santa Inês', 'Santa Inês, virgem e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8008),
  ('santo:01-22', 'São Vicente', 'São Vicente, diácono e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8009),
  ('santo:01-24', 'São Francisco de Sales', 'São Francisco de Sales, bispo e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8010),
  ('santo:01-25', 'Conversão de São Paulo', 'Conversão de São Paulo, Apóstolo', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8011),
  ('santo:01-26', 'Santos Timóteo e Tito', 'Santos Timóteo e Tito, bispos', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8012),
  ('santo:01-27', 'Santa Ângela Merici', 'Santa Ângela Merici, virgem', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8013),
  ('santo:01-28', 'Santo Tomás de Aquino', 'Santo Tomás de Aquino, presbítero e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8014),
  ('santo:01-31', 'São João Bosco', 'São João Bosco, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8015),
  ('santo:02-02', 'Apresentação do Senhor', 'Apresentação do Senhor', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8016),
  ('santo:02-03:bras', 'São Brás', 'São Brás, bispo e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8017),
  ('santo:02-03:oscar', 'Santo Oscar', 'Santo Oscar, bispo', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8018),
  ('santo:02-05', 'Santa Águeda', 'Santa Águeda, virgem e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8019),
  ('santo:02-06', 'São Paulo Miki e companheiros', 'São Paulo Miki e companheiros, mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8020),
  ('santo:02-08:jeronimo', 'São Jerônimo Emiliani', 'São Jerônimo Emiliani, presbítero', 'Tempo Comum', ARRAY['Tempo Comum', 'Quaresma']::TEXT[], 8021),
  ('santo:02-08:josefina', 'Santa Josefina Bakhita', 'Santa Josefina Bakhita, virgem', 'Tempo Comum', ARRAY['Tempo Comum', 'Quaresma']::TEXT[], 8022),
  ('santo:02-10', 'Santa Escolástica', 'Santa Escolástica, virgem', 'Tempo Comum', ARRAY['Tempo Comum', 'Quaresma']::TEXT[], 8023),
  ('santo:02-14', 'São Cirilo e São Metódio', 'São Cirilo, monge, e São Metódio, bispo', 'Tempo Comum', ARRAY['Tempo Comum', 'Quaresma']::TEXT[], 8024),
  ('santo:02-17', 'Os Sete Santos Fundadores dos Servitas', 'Os Sete Santos Fundadores dos Servitas', 'Tempo Comum', ARRAY['Tempo Comum', 'Quaresma']::TEXT[], 8025),
  ('santo:02-21', 'São Pedro Damião', 'São Pedro Damião, bispo e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum', 'Quaresma']::TEXT[], 8026),
  ('santo:02-22', 'Cátedra de São Pedro', 'Cátedra de São Pedro, Apóstolo', 'Tempo Comum', ARRAY['Tempo Comum', 'Quaresma']::TEXT[], 8027),
  ('santo:02-23', 'São Policarpo', 'São Policarpo, bispo e mártir', 'Quaresma', ARRAY['Quaresma', 'Tempo Comum']::TEXT[], 8028),
  ('santo:02-27', 'São Gregório de Narek', 'São Gregório de Narek, abade e doutor da Igreja', 'Quaresma', ARRAY['Quaresma', 'Tempo Comum']::TEXT[], 8029),
  ('santo:03-04', 'São Casimiro', 'São Casimiro', 'Quaresma', ARRAY['Quaresma', 'Tempo Comum']::TEXT[], 8030),
  ('santo:03-07', 'Santas Perpétua e Felicidade', 'Santas Perpétua e Felicidade, mártires', 'Quaresma', ARRAY['Quaresma', 'Tempo Comum']::TEXT[], 8031),
  ('santo:03-08', 'São João de Deus', 'São João de Deus, religioso', 'Quaresma', ARRAY['Quaresma', 'Tempo Comum']::TEXT[], 8032),
  ('santo:03-09', 'Santa Francisca Romana', 'Santa Francisca Romana, religiosa', 'Quaresma', ARRAY['Quaresma', 'Tempo Comum']::TEXT[], 8033),
  ('santo:03-17', 'São Patrício', 'São Patrício, bispo', 'Quaresma', ARRAY['Quaresma']::TEXT[], 8034),
  ('santo:03-18', 'São Cirilo de Jerusalém', 'São Cirilo de Jerusalém, bispo e doutor da Igreja', 'Quaresma', ARRAY['Quaresma']::TEXT[], 8035),
  ('santo:03-19', 'São José', 'São José, esposo da Bem-aventurada Virgem Maria, padroeiro da Igreja universal', 'Quaresma', ARRAY['Quaresma']::TEXT[], 8036),
  ('santo:03-23', 'São Turíbio de Mogrovejo', 'São Turíbio de Mogrovejo, bispo', 'Quaresma', ARRAY['Quaresma']::TEXT[], 8037),
  ('santo:03-25', 'Anunciação do Senhor', 'Anunciação do Senhor', 'Quaresma', ARRAY['Quaresma', 'Tempo Pascal']::TEXT[], 8038),
  ('santo:04-02', 'São Francisco de Paula', 'São Francisco de Paula, eremita', 'Quaresma', ARRAY['Quaresma', 'Tempo Pascal']::TEXT[], 8039),
  ('santo:04-04', 'Santo Isidoro', 'Santo Isidoro, bispo e doutor da Igreja', 'Quaresma', ARRAY['Quaresma', 'Tempo Pascal']::TEXT[], 8040),
  ('santo:04-05', 'São Vicente Ferrer', 'São Vicente Ferrer, presbítero', 'Quaresma', ARRAY['Quaresma', 'Tempo Pascal']::TEXT[], 8041),
  ('santo:04-07', 'São João Batista de la Salle', 'São João Batista de la Salle, presbítero', 'Quaresma', ARRAY['Quaresma', 'Tempo Pascal']::TEXT[], 8042),
  ('santo:04-11', 'Santo Estanislau', 'Santo Estanislau, bispo e mártir', 'Tempo Pascal', ARRAY['Tempo Pascal', 'Quaresma']::TEXT[], 8043),
  ('santo:04-13', 'São Martinho I', 'São Martinho I, papa e mártir', 'Tempo Pascal', ARRAY['Tempo Pascal', 'Quaresma']::TEXT[], 8044),
  ('santo:04-21', 'Santo Anselmo', 'Santo Anselmo, bispo e doutor da Igreja', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8045),
  ('santo:04-23:jorge', 'São Jorge', 'São Jorge, mártir', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8046),
  ('santo:04-23:adalberto', 'Santo Adalberto', 'Santo Adalberto, bispo e mártir', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8047),
  ('santo:04-24', 'São Fidélis de Sigmaringa', 'São Fidélis de Sigmaringa, presbítero e mártir', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8048),
  ('santo:04-25', 'São Marcos', 'São Marcos, Evangelista', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8049),
  ('santo:04-28:pedro', 'São Pedro Chanel', 'São Pedro Chanel, presbítero e mártir', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8050),
  ('santo:04-28:luis', 'São Luís Maria Grignion de Montfort', 'São Luís Maria Grignion de Montfort, presbítero', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8051),
  ('santo:04-29', 'Santa Catarina de Sena', 'Santa Catarina de Sena, virgem e doutora da Igreja', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8052),
  ('santo:04-30', 'São Pio V', 'São Pio V, papa', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8053),
  ('santo:05-01', 'São José Operário', 'São José Operário', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8054),
  ('santo:05-02', 'Santo Atanásio', 'Santo Atanásio, bispo e doutor da Igreja', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8055),
  ('santo:05-03', 'Santos Filipe e Tiago', 'Santos Filipe e Tiago, Apóstolos', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8056),
  ('santo:05-10', 'São João de Ávila', 'São João de Ávila, presbítero e doutor da Igreja', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8057),
  ('santo:05-12:nereu', 'Santos Nereu e Aquiles', 'Santos Nereu e Aquiles, mártires', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8058),
  ('santo:05-12:pancracio', 'São Pancrácio', 'São Pancrácio, mártir', 'Tempo Pascal', ARRAY['Tempo Pascal']::TEXT[], 8059),
  ('santo:05-14', 'São Matias', 'São Matias, Apóstolo', 'Tempo Pascal', ARRAY['Tempo Pascal', 'Tempo Comum']::TEXT[], 8060),
  ('santo:05-18', 'São João I', 'São João I, papa e mártir', 'Tempo Pascal', ARRAY['Tempo Pascal', 'Tempo Comum']::TEXT[], 8061),
  ('santo:05-20', 'São Bernardino de Sena', 'São Bernardino de Sena, presbítero', 'Tempo Pascal', ARRAY['Tempo Pascal', 'Tempo Comum']::TEXT[], 8062),
  ('santo:05-21', 'São Cristóvão Magalhães e companheiros', 'São Cristóvão Magalhães, presbítero, e companheiros, mártires', 'Tempo Pascal', ARRAY['Tempo Pascal', 'Tempo Comum']::TEXT[], 8063),
  ('santo:05-22', 'Santa Rita de Cássia', 'Santa Rita de Cássia, religiosa', 'Tempo Pascal', ARRAY['Tempo Pascal', 'Tempo Comum']::TEXT[], 8064),
  ('santo:05-25:beda', 'São Beda', 'São Beda, o Venerável, presbítero e doutor da Igreja', 'Tempo Pascal', ARRAY['Tempo Pascal', 'Tempo Comum']::TEXT[], 8065),
  ('santo:05-25:gregorio', 'São Gregório VII', 'São Gregório VII, papa', 'Tempo Pascal', ARRAY['Tempo Pascal', 'Tempo Comum']::TEXT[], 8066),
  ('santo:05-25:maria', 'Santa Maria Madalena de Pazzi', 'Santa Maria Madalena de Pazzi, virgem', 'Tempo Pascal', ARRAY['Tempo Pascal', 'Tempo Comum']::TEXT[], 8067),
  ('santo:05-26', 'São Filipe Néri', 'São Filipe Néri, presbítero', 'Tempo Pascal', ARRAY['Tempo Pascal', 'Tempo Comum']::TEXT[], 8068),
  ('santo:05-27', 'Santo Agostinho de Cantuária', 'Santo Agostinho de Cantuária, bispo', 'Tempo Pascal', ARRAY['Tempo Pascal', 'Tempo Comum']::TEXT[], 8069),
  ('santo:05-29', 'São Paulo VI', 'São Paulo VI, papa', 'Tempo Pascal', ARRAY['Tempo Pascal', 'Tempo Comum']::TEXT[], 8070),
  ('santo:06-01', 'São Justino', 'São Justino, mártir', 'Tempo Comum', ARRAY['Tempo Comum', 'Tempo Pascal']::TEXT[], 8071),
  ('santo:06-02', 'Santos Marcelino e Pedro', 'Santos Marcelino e Pedro, mártires', 'Tempo Comum', ARRAY['Tempo Comum', 'Tempo Pascal']::TEXT[], 8072),
  ('santo:06-03', 'São Carlos Lwanga e companheiros', 'São Carlos Lwanga e companheiros, mártires', 'Tempo Comum', ARRAY['Tempo Comum', 'Tempo Pascal']::TEXT[], 8073),
  ('santo:06-05', 'São Bonifácio', 'São Bonifácio, bispo e mártir', 'Tempo Comum', ARRAY['Tempo Comum', 'Tempo Pascal']::TEXT[], 8074),
  ('santo:06-06', 'São Norberto', 'São Norberto, bispo', 'Tempo Comum', ARRAY['Tempo Comum', 'Tempo Pascal']::TEXT[], 8075),
  ('santo:06-08', 'Santo Efrém', 'Santo Efrém, diácono e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum', 'Tempo Pascal']::TEXT[], 8076),
  ('santo:06-09', 'São José de Anchieta', 'São José de Anchieta, presbítero', 'Tempo Comum', ARRAY['Tempo Comum', 'Tempo Pascal']::TEXT[], 8077),
  ('santo:06-11', 'São Barnabé', 'São Barnabé, Apóstolo', 'Tempo Comum', ARRAY['Tempo Comum', 'Tempo Pascal']::TEXT[], 8078),
  ('santo:06-13', 'Santo Antônio de Pádua', 'Santo Antônio de Pádua, presbítero e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8079),
  ('santo:06-19', 'São Romualdo', 'São Romualdo, abade', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8080),
  ('santo:06-21', 'São Luís Gonzaga', 'São Luís Gonzaga, religioso', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8081),
  ('santo:06-22:paulino', 'São Paulino de Nola', 'São Paulino de Nola, bispo', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8082),
  ('santo:06-22:joao', 'Santos João Fisher e Tomás More', 'Santos João Fisher, bispo, e Tomás More, mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8083),
  ('santo:06-24', 'Natividade de São João Batista', 'Natividade de São João Batista', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8084),
  ('santo:06-27', 'São Cirilo de Alexandria', 'São Cirilo de Alexandria, bispo e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8085),
  ('santo:06-28', 'Santo Irineu', 'Santo Irineu, bispo e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8086),
  ('santo:06-29', 'Santos Pedro e Paulo', 'Santos Pedro e Paulo, Apóstolos', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8087),
  ('santo:06-30', 'Santos Protomártires da Igreja de Roma', 'Santos Protomártires da Igreja de Roma', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8088),
  ('santo:07-03', 'São Tomé', 'São Tomé, Apóstolo', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8089),
  ('santo:07-04', 'Santa Isabel de Portugal', 'Santa Isabel de Portugal', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8090),
  ('santo:07-05', 'Santo Antônio Maria Zaccaria', 'Santo Antônio Maria Zaccaria, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8091),
  ('santo:07-06', 'Santa Maria Goretti', 'Santa Maria Goretti, virgem e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8092),
  ('santo:07-08', 'Santo Agostinho Zhao Rong e companheiros', 'Santo Agostinho Zhao Rong, presbítero, e companheiros, mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8093),
  ('santo:07-09', 'Santa Paulina do Coração Agonizante de Jesus', 'Santa Paulina do Coração Agonizante de Jesus, virgem', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8094),
  ('santo:07-11', 'São Bento', 'São Bento, abade', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8095),
  ('santo:07-13', 'Santo Henrique', 'Santo Henrique', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8096),
  ('santo:07-14', 'São Camilo de Lellis', 'São Camilo de Lellis, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8097),
  ('santo:07-15', 'São Boaventura', 'São Boaventura, bispo e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8098),
  ('santo:07-17', 'Bem-aventurado Inácio de Azevedo e companheiros', 'Bem-aventurado Inácio de Azevedo, presbítero, e companheiros, mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8099),
  ('santo:07-20', 'Santo Apolinário', 'Santo Apolinário, bispo e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8100),
  ('santo:07-21', 'São Lourenço de Brindisi', 'São Lourenço de Brindisi, presbítero e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8101),
  ('santo:07-22', 'Santa Maria Madalena', 'Santa Maria Madalena', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8102),
  ('santo:07-23', 'Santa Brígida', 'Santa Brígida, religiosa', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8103),
  ('santo:07-24', 'São Charbel Makhluf', 'São Charbel Makhluf, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8104),
  ('santo:07-25', 'São Tiago', 'São Tiago, Apóstolo', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8105),
  ('santo:07-26', 'São Joaquim e Sant’Ana', 'São Joaquim e Sant’Ana, pais da Bem-aventurada Virgem Maria', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8106),
  ('santo:07-29', 'Santos Marta, Maria e Lázaro', 'Santos Marta, Maria e Lázaro', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8107),
  ('santo:07-30', 'São Pedro Crisólogo', 'São Pedro Crisólogo, bispo e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8108),
  ('santo:07-31', 'Santo Inácio de Loyola', 'Santo Inácio de Loyola, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8109),
  ('santo:08-01', 'Santo Afonso Maria de Ligório', 'Santo Afonso Maria de Ligório, bispo e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8110),
  ('santo:08-02:eusebio', 'Santo Eusébio de Vercelli', 'Santo Eusébio de Vercelli, bispo', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8111),
  ('santo:08-02:pedro', 'São Pedro Julião Eymard', 'São Pedro Julião Eymard, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8112),
  ('santo:08-04', 'São João Maria Vianney', 'São João Maria Vianney, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8113),
  ('santo:08-06', 'Transfiguração do Senhor', 'Transfiguração do Senhor', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8114),
  ('santo:08-07:sisto', 'São Sisto II e companheiros', 'São Sisto II, papa, e companheiros, mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8115),
  ('santo:08-07:caetano', 'São Caetano', 'São Caetano, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8116),
  ('santo:08-08', 'São Domingos', 'São Domingos, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8117),
  ('santo:08-09', 'Santa Teresa Benedita da Cruz', 'Santa Teresa Benedita da Cruz, virgem e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8118),
  ('santo:08-10', 'São Lourenço', 'São Lourenço, diácono e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8119),
  ('santo:08-11', 'Santa Clara', 'Santa Clara, virgem', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8120),
  ('santo:08-12:joana', 'Santa Joana Francisca de Chantal', 'Santa Joana Francisca de Chantal, religiosa', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8121),
  ('santo:08-12:ponciano', 'Santos Ponciano e Hipólito', 'Santos Ponciano, papa, e Hipólito, presbítero, mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8122),
  ('santo:08-13', 'Santa Dulce Lopes Pontes', 'Santa Dulce Lopes Pontes, virgem', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8123),
  ('santo:08-14', 'São Maximiliano Maria Kolbe', 'São Maximiliano Maria Kolbe, presbítero e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8124),
  ('santo:08-16', 'Santo Estêvão da Hungria', 'Santo Estêvão da Hungria', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8125),
  ('santo:08-19', 'São João Eudes', 'São João Eudes, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8126),
  ('santo:08-20', 'São Bernardo', 'São Bernardo, abade e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8127),
  ('santo:08-21', 'São Pio X', 'São Pio X, papa', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8128),
  ('santo:08-23', 'Santa Rosa de Lima', 'Santa Rosa de Lima, virgem, padroeira da América Latina', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8129),
  ('santo:08-24', 'São Bartolomeu', 'São Bartolomeu, Apóstolo', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8130),
  ('santo:08-25:luis', 'São Luís de França', 'São Luís de França', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8131),
  ('santo:08-25:jose', 'São José de Calasanz', 'São José de Calasanz, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8132),
  ('santo:08-27', 'Santa Mônica', 'Santa Mônica', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8133),
  ('santo:08-28', 'Santo Agostinho', 'Santo Agostinho, bispo e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8134),
  ('santo:08-29', 'Martírio de São João Batista', 'Martírio de São João Batista', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8135),
  ('santo:09-03', 'São Gregório Magno', 'São Gregório Magno, papa e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8136),
  ('santo:09-09', 'São Pedro Claver', 'São Pedro Claver, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8137),
  ('santo:09-13', 'São João Crisóstomo', 'São João Crisóstomo, bispo e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8138),
  ('santo:09-14', 'Exaltação da Santa Cruz', 'Exaltação da Santa Cruz', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8139),
  ('santo:09-16', 'Santos Cornélio e Cipriano', 'Santos Cornélio, papa, e Cipriano, bispo, mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8140),
  ('santo:09-17:roberto', 'São Roberto Belarmino', 'São Roberto Belarmino, bispo e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8141),
  ('santo:09-17:hildegarda', 'Santa Hildegarda de Bingen', 'Santa Hildegarda de Bingen, virgem e doutora da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8142),
  ('santo:09-19', 'São Januário', 'São Januário, bispo e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8143),
  ('santo:09-20', 'Santos André Kim Taegon, Paulo Chong Hasang e companheiros', 'Santos André Kim Taegon, presbítero, Paulo Chong Hasang e companheiros, mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8144),
  ('santo:09-21', 'São Mateus', 'São Mateus, Apóstolo e Evangelista', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8145),
  ('santo:09-23', 'São Pio de Pietrelcina', 'São Pio de Pietrelcina, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8146),
  ('santo:09-26', 'Santos Cosme e Damião', 'Santos Cosme e Damião, mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8147),
  ('santo:09-27', 'São Vicente de Paulo', 'São Vicente de Paulo, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8148),
  ('santo:09-28:venceslau', 'São Venceslau', 'São Venceslau, mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8149),
  ('santo:09-28:lourenco', 'São Lourenço Ruiz e companheiros', 'São Lourenço Ruiz e companheiros, mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8150),
  ('santo:09-29', 'Santos Miguel, Gabriel e Rafael, Arcanjos', 'Santos Miguel, Gabriel e Rafael, Arcanjos', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8151),
  ('santo:09-30', 'São Jerônimo', 'São Jerônimo, presbítero e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8152),
  ('santo:10-01', 'Santa Teresa do Menino Jesus', 'Santa Teresa do Menino Jesus, virgem e doutora da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8153),
  ('santo:10-02', 'Santos Anjos da Guarda', 'Santos Anjos da Guarda', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8154),
  ('santo:10-03', 'Santos André de Soveral e Ambrósio Francisco Ferro, Mateus Moreira e companheiros', 'Santos André de Soveral e Ambrósio Francisco Ferro, presbíteros, Mateus Moreira e companheiros, mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8155),
  ('santo:10-04', 'São Francisco de Assis', 'São Francisco de Assis', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8156),
  ('santo:10-05', 'São Benedito', 'São Benedito, o Negro, religioso', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8157),
  ('santo:10-06:bruno', 'São Bruno', 'São Bruno, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8158),
  ('santo:10-06:faustina', 'Santa Faustina Kowalska', 'Santa Faustina Kowalska, virgem', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8159),
  ('santo:10-09:dionisio', 'São Dionísio e companheiros', 'São Dionísio, bispo, e companheiros, mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8160),
  ('santo:10-09:joao', 'São João Leonardi', 'São João Leonardi, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8161),
  ('santo:10-11', 'São João XXIII', 'São João XXIII, papa', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8162),
  ('santo:10-14', 'São Calisto I', 'São Calisto I, papa e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8163),
  ('santo:10-15', 'Santa Teresa de Jesus', 'Santa Teresa de Jesus, virgem e doutora da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8164),
  ('santo:10-16:edviges', 'Santa Edviges', 'Santa Edviges, religiosa', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8165),
  ('santo:10-16:margarida', 'Santa Margarida Maria Alacoque', 'Santa Margarida Maria Alacoque, virgem', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8166),
  ('santo:10-17', 'Santo Inácio de Antioquia', 'Santo Inácio de Antioquia, bispo e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8167),
  ('santo:10-18', 'São Lucas', 'São Lucas, Evangelista', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8168),
  ('santo:10-19:pedro', 'São Pedro de Alcântara', 'São Pedro de Alcântara, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8169),
  ('santo:10-19:joao', 'Santos João de Brébeuf e Isaac Jogues e companheiros', 'Santos João de Brébeuf e Isaac Jogues, presbíteros, e companheiros, mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8170),
  ('santo:10-19:paulo', 'São Paulo da Cruz', 'São Paulo da Cruz, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8171),
  ('santo:10-22', 'São João Paulo II', 'São João Paulo II, papa', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8172),
  ('santo:10-23', 'São João de Capistrano', 'São João de Capistrano, presbítero', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8173),
  ('santo:10-24', 'Santo Antônio Maria Claret', 'Santo Antônio Maria Claret, bispo', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8174),
  ('santo:10-25', 'Santo Antônio de Sant’Ana Galvão', 'Santo Antônio de Sant’Ana Galvão, religioso', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8175),
  ('santo:10-28', 'Santos Simão e Judas', 'Santos Simão e Judas, Apóstolos', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8176),
  ('santo:11-01', 'Todos os Santos', 'Todos os Santos', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8177),
  ('santo:11-02', 'Comemoração de Todos os Fiéis Defuntos', 'Comemoração de Todos os Fiéis Defuntos', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8178),
  ('santo:11-03', 'São Martinho de Lima', 'São Martinho de Lima, religioso', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8179),
  ('santo:11-04', 'São Carlos Borromeu', 'São Carlos Borromeu, bispo', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8180),
  ('santo:11-09', 'Dedicação da Basílica do Latrão', 'Dedicação da Basílica do Latrão', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8181),
  ('santo:11-10', 'São Leão Magno', 'São Leão Magno, papa e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8182),
  ('santo:11-11', 'São Martinho de Tours', 'São Martinho de Tours, bispo', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8183),
  ('santo:11-12', 'São Josafá', 'São Josafá, bispo e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8184),
  ('santo:11-15', 'Santo Alberto Magno', 'Santo Alberto Magno, bispo e doutor da Igreja', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8185),
  ('santo:11-16:margarida', 'Santa Margarida da Escócia', 'Santa Margarida da Escócia', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8186),
  ('santo:11-16:gertrudes', 'Santa Gertrudes', 'Santa Gertrudes, virgem', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8187),
  ('santo:11-17', 'Santa Isabel da Hungria', 'Santa Isabel da Hungria, religiosa', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8188),
  ('santo:11-18', 'Dedicação das Basílicas de São Pedro e São Paulo', 'Dedicação das Basílicas de São Pedro e São Paulo, Apóstolos', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8189),
  ('santo:11-19', 'Santos Roque González, Afonso Rodríguez e João de Castillo', 'Santos Roque González, Afonso Rodríguez e João de Castillo, presbíteros e mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8190),
  ('santo:11-22', 'Santa Cecília', 'Santa Cecília, virgem e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8191),
  ('santo:11-23:clemente', 'São Clemente I', 'São Clemente I, papa e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8192),
  ('santo:11-23:columbano', 'São Columbano', 'São Columbano, abade', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8193),
  ('santo:11-24', 'Santo André Dung-Lac e companheiros', 'Santo André Dung-Lac, presbítero, e companheiros, mártires', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8194),
  ('santo:11-25', 'Santa Catarina de Alexandria', 'Santa Catarina de Alexandria, virgem e mártir', 'Tempo Comum', ARRAY['Tempo Comum']::TEXT[], 8195),
  ('santo:11-30', 'Santo André', 'Santo André, Apóstolo', 'Advento', ARRAY['Advento', 'Tempo Comum']::TEXT[], 8196),
  ('santo:12-03', 'São Francisco Xavier', 'São Francisco Xavier, presbítero', 'Advento', ARRAY['Advento']::TEXT[], 8197),
  ('santo:12-04', 'São João Damasceno', 'São João Damasceno, presbítero e doutor da Igreja', 'Advento', ARRAY['Advento']::TEXT[], 8198),
  ('santo:12-06', 'São Nicolau', 'São Nicolau, bispo', 'Advento', ARRAY['Advento']::TEXT[], 8199),
  ('santo:12-07', 'Santo Ambrósio', 'Santo Ambrósio, bispo e doutor da Igreja', 'Advento', ARRAY['Advento']::TEXT[], 8200),
  ('santo:12-09', 'São João Diego Cuauhtlatoatzin', 'São João Diego Cuauhtlatoatzin', 'Advento', ARRAY['Advento']::TEXT[], 8201),
  ('santo:12-11', 'São Dâmaso I', 'São Dâmaso I, papa', 'Advento', ARRAY['Advento']::TEXT[], 8202),
  ('santo:12-13', 'Santa Luzia', 'Santa Luzia, virgem e mártir', 'Advento', ARRAY['Advento']::TEXT[], 8203),
  ('santo:12-14', 'São João da Cruz', 'São João da Cruz, presbítero e doutor da Igreja', 'Advento', ARRAY['Advento']::TEXT[], 8204),
  ('santo:12-21', 'São Pedro Canísio', 'São Pedro Canísio, presbítero e doutor da Igreja', 'Advento', ARRAY['Advento']::TEXT[], 8205),
  ('santo:12-23', 'São João Câncio', 'São João Câncio, presbítero', 'Advento', ARRAY['Advento']::TEXT[], 8206),
  ('santo:12-26', 'Santo Estêvão', 'Santo Estêvão, protomártir', 'Tempo do Natal', ARRAY['Tempo do Natal']::TEXT[], 8207),
  ('santo:12-27', 'São João', 'São João, Apóstolo e Evangelista', 'Tempo do Natal', ARRAY['Tempo do Natal']::TEXT[], 8208),
  ('santo:12-28', 'Santos Inocentes', 'Santos Inocentes, mártires', 'Tempo do Natal', ARRAY['Tempo do Natal']::TEXT[], 8209),
  ('santo:12-29', 'São Tomás Becket', 'São Tomás Becket, bispo e mártir', 'Tempo do Natal', ARRAY['Tempo do Natal']::TEXT[], 8210),
  ('santo:12-31', 'São Silvestre I', 'São Silvestre I, papa', 'Tempo do Natal', ARRAY['Tempo do Natal']::TEXT[], 8211),
  ('comum:maria', 'Comum da Bem-aventurada Virgem Maria', 'Comum da Bem-aventurada Virgem Maria', NULL, ARRAY[]::TEXT[], 9001),
  ('comum:apostolos', 'Comum dos Apóstolos', 'Comum dos Apóstolos', NULL, ARRAY[]::TEXT[], 9002),
  ('comum:martires', 'Comum dos Mártires', 'Comum dos Mártires', NULL, ARRAY[]::TEXT[], 9003),
  ('comum:pastores', 'Comum dos Pastores', 'Comum dos Pastores', NULL, ARRAY[]::TEXT[], 9004),
  ('comum:doutores', 'Comum dos Doutores da Igreja', 'Comum dos Doutores da Igreja', NULL, ARRAY[]::TEXT[], 9005),
  ('comum:virgens', 'Comum das Virgens', 'Comum das Virgens', NULL, ARRAY[]::TEXT[], 9006),
  ('comum:santos', 'Comum dos Santos e Santas', 'Comum dos Santos e Santas', NULL, ARRAY[]::TEXT[], 9007),
  ('comum:dedicacao', 'Comum da Dedicação de uma Igreja', 'Comum da Dedicação de uma Igreja', NULL, ARRAY[]::TEXT[], 9008),
  ('sacramento:casamento', 'Casamento', 'Casamento', NULL, ARRAY['Advento', 'Tempo do Natal', 'Quaresma', 'Tempo Pascal', 'Tempo Comum']::TEXT[], 10001),
  ('sacramento:batizado', 'Batizado', 'Batizado', NULL, ARRAY['Advento', 'Tempo do Natal', 'Quaresma', 'Tempo Pascal', 'Tempo Comum']::TEXT[], 10002),
  ('sacramento:primeira-eucaristia', 'Primeira Eucaristia', 'Primeira Eucaristia', NULL, ARRAY['Advento', 'Tempo do Natal', 'Quaresma', 'Tempo Pascal', 'Tempo Comum']::TEXT[], 10003),
  ('sacramento:crisma', 'Crisma', 'Crisma', NULL, ARRAY['Advento', 'Tempo do Natal', 'Quaresma', 'Tempo Pascal', 'Tempo Comum']::TEXT[], 10004),
  ('sacramento:exequias', 'Exéquias', 'Exéquias', NULL, ARRAY['Advento', 'Tempo do Natal', 'Quaresma', 'Tempo Pascal', 'Tempo Comum']::TEXT[], 10005);

-- 3a. Nomes do seed 001 que diferem do catálogo.
UPDATE public.missas m
SET chave = v.chave
FROM (VALUES
  ('Maria, Mãe de Deus (Solenidade)', 'tempo:mae-de-deus'),
  ('Quinta-feira Santa (Ceia do Senhor)', 'tempo:quinta-santa'),
  ('Sexta-feira Santa (Paixão do Senhor)', 'tempo:sexta-paixao'),
  ('Domingo de Páscoa', 'tempo:pascoa'),
  ('Todos os Santos (Solenidade)', 'santo:11-01'),
  ('Finados', 'santo:11-02'),
  ('Cristo Rei do Universo', 'tempo:cristo-rei'),
  ('Natal do Senhor', 'tempo:natal')
) AS v(nome, chave)
WHERE m.nome = v.nome
  AND m.chave IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.missas x WHERE x.chave = v.chave);

-- 3b. As demais pelo nome (curto ou completo) do catálogo.
UPDATE public.missas m
SET chave = c.chave
FROM _catalogo_missas c
WHERE m.chave IS NULL
  AND (m.nome = c.nome OR m.nome = c.completo)
  AND NOT EXISTS (SELECT 1 FROM public.missas x WHERE x.chave = c.chave);

-- 4. 7º Domingo da Páscoa (não existe no calendário do Brasil), se nada o usa.
DELETE FROM public.missas m
WHERE m.nome = '7º Domingo da Páscoa'
  AND m.chave IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.musicas mu WHERE mu.missa_id = m.id)
  AND NOT EXISTS (SELECT 1 FROM public.repertorios r WHERE r.missa_id = m.id);

-- 5. Celebrações que faltam. Se já houver uma missa com o mesmo nome (sem
--    chave), ela é mantida e a do catálogo não entra (ON CONFLICT no nome).
INSERT INTO public.missas (nome, tempo, tempos, ordem, chave)
SELECT c.nome, c.tempo, c.tempos, c.ordem, c.chave
FROM _catalogo_missas c
WHERE NOT EXISTS (SELECT 1 FROM public.missas x WHERE x.chave = c.chave)
ON CONFLICT (nome) DO NOTHING;

-- 6. Tempo principal, tempos e ordem.
UPDATE public.missas m
SET tempo = c.tempo, tempos = c.tempos, ordem = c.ordem, updated_at = now()
FROM _catalogo_missas c
WHERE m.chave = c.chave
  AND (m.tempo IS DISTINCT FROM c.tempo
       OR m.tempos IS DISTINCT FROM c.tempos
       OR m.ordem IS DISTINCT FROM c.ordem);

-- Missas sem chave (criadas à mão ou o 7º Domingo da Páscoa em uso): no fim,
-- no tempo delas (ou em todos, se o tempo não for um tempo litúrgico).
UPDATE public.missas
SET ordem = 100000 + ordem
WHERE chave IS NULL AND ordem < 100000;

UPDATE public.missas
SET tempos = CASE
      WHEN tempo IN ('Advento', 'Tempo do Natal', 'Quaresma', 'Tríduo Pascal', 'Tempo Pascal', 'Tempo Comum') THEN ARRAY[tempo]
      ELSE ARRAY['Advento', 'Tempo do Natal', 'Quaresma', 'Tempo Pascal', 'Tempo Comum']::TEXT[]
    END
WHERE chave IS NULL AND tempos = '{}';

DROP TABLE _catalogo_missas;
