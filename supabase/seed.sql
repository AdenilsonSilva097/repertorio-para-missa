-- ============================================================================================
-- Banco local de testes (só `supabase start` / `supabase db reset`; nunca rodar em produção).
--
-- Roda depois das migrações 001–023 (as 312 missas já vêm da 009; as do Natal e das vigílias, da 018). Os PDFs citados aqui são
-- criados no Storage local por `node supabase/teste/enviar-pdfs.mjs` (menos o que "sumiu", de
-- propósito). Senha de todos os usuários: teste123. A tela de login, com o banco local, mostra
-- botões para entrar como Admin, Editor, Leitor e Inativo (lib/banco-local.ts).
--
-- Casos cobertos (as letras são inventadas para o teste):
--  · usuários: admin, editor, leitor, leitor inativo, editor inativo, sem nome, nome longo;
--  · momentos da paróquia: usados (em 1 ou várias músicas) e sem uso (dá para apagar);
--  · uma missa criada à mão (sem chave do catálogo);
--  · músicas: todos os 13 momentos da missa, vários momentos numa música, momentos da paróquia;
--    abrangência todas / tempo (com e sem semanas, semana 0 da Quaresma, até a 34ª) / missa
--    (domingos, solenidades, santos, Nossa Senhora, Comuns, sacramentos, Tríduo);
--    cifra digitada só, cifra digitada + PDF (a digitada vale mais), só cifra PDF, só partitura,
--    os três, só YouTube, nada; tons maiores, menores, com ♯ e ♭, sem tom (tom provável);
--    acordes com baixo e extensões; letra em MAIÚSCULAS; cifra longa (PDF reduz a letra);
--    título repetido, título muito longo; PDF que não existe no Storage; cadastro do app
--    antigo (só a coluna `momento`, o trigger preenche `momentos`); todas as fontes (os álbuns da
--    CNBB da lista e um digitado, 014);
--    quando cantar em várias missas (013): momentos diferentes em missas diferentes, a citada que
--    vence o Comum, a fonte que amplia a ficha (e a etiqueta da ficha), "Todas" com "Um tempo", a
--    fonte sem ficha e o cadastro do app antigo (só as colunas de antes) com fonte;
--    observação (015): curta, com quebra de linha, a de 300 caracteres e a posta numa edição;
--    só a letra, sem acordes (016): com refrão e com as marcas "1." e "R.".
--    as missas de uma celebração (018): só na Missa da Noite do Natal, só na Vigília de Pentecostes.
--    o ano litúrgico (019): os três Salmos do 2º Domingo do Advento, um por ano (A, B e C), um deles com
--    a 2ª indicação noutro ano (posta numa edição), e um canto do Advento só no Ano C ("Um tempo": o ano
--    aparece também no dia de semana do Advento).
--    o versículo da Aclamação (020): as Aclamações com "O versículo muda com a missa" (com acordes e só
--    com a letra) e uma com o versículo dentro da letra (o "Separar" do formulário); os versículos da
--    missa (de todos os anos e de um ano), a missa sem versículo, os do Casamento ("Já usados nesta
--    missa", de pessoas diferentes) e os acordes de uma música em dois versículos.
--  · repertórios: completo, dois para a mesma missa, ferial, livre com momentos inventados,
--    exportação em partitura, com avisos (Glória no Advento/Quaresma, Aleluia na Quaresma),
--    a mesma música em dois momentos, formato antigo (sem tipo, momento e posição) e vazio; o do
--    2º Domingo do Advento salvo no ano passado ("Começar por ele" e a página do repertório), com um
--    ofertório do Tempo Comum que não serve no Advento ("Fora das sugestões desta missa") e o Salmo do
--    Ano A, o ano dele (019: "Este salvo é do Ano A", "é do Ano A" e o aviso);
--    os repertórios do tempo (016): o do Advento, em letra (com o Ordinário, partituras, um só com
--    YouTube e um só com a letra), e o da Quaresma, em partitura.
--    o Casamento com a Aclamação e o versículo desta celebração (020).
--    de quem é cada um e quem o vê (023): para todos e só do dono, com e sem gente; recebidos por abrir ("Novo", com e
--    sem recado), alterados depois de vistos ("Alterado") e já vistos; o de uma conta desativada, o de quem está sem
--    nome e o de quem tem o nome longo. Cada botão do login (Admin, Editor, Leitor) vê os seus, os recebidos e os de
--    todos; no 3º Domingo do Advento há dois, de pessoas diferentes. Nenhum aparelho com as notificações ativadas: o
--    endereço de um aparelho é de um navegador de verdade.
--  · histórico das músicas (012): cadastro, edições de pessoas diferentes (uma hoje inativa), edição
--    sem login ("Sistema"), músicas de antes do histórico e uma música excluída.
-- ============================================================================================

-- --------------------------------------------------------------------------------------------
-- Usuários (auth.users + auth.identities). O trigger handle_new_user cria o perfil; o primeiro
-- vira admin. Os papéis e o "ativo" são acertados logo abaixo.
-- --------------------------------------------------------------------------------------------
DO $$
DECLARE
  u record;
BEGIN
  FOR u IN
    SELECT * FROM (VALUES
      (1, 'd0000000-0000-4000-8000-000000000001'::uuid, 'admin@example.com', 'Ana Admin'),
      (2, 'd0000000-0000-4000-8000-000000000002'::uuid, 'editor@example.com', 'Edu Editor'),
      (3, 'd0000000-0000-4000-8000-000000000003'::uuid, 'leitor@example.com', 'Lia Leitora'),
      (4, 'd0000000-0000-4000-8000-000000000004'::uuid, 'inativo@example.com', 'Ivo Inativo'),
      (5, 'd0000000-0000-4000-8000-000000000005'::uuid, 'editora.inativa@example.com', 'Edite Editora Inativa'),
      (6, 'd0000000-0000-4000-8000-000000000006'::uuid, 'semnome@example.com', ''),
      (7, 'd0000000-0000-4000-8000-000000000007'::uuid, 'maria.aparecida@example.com',
          'Maria Aparecida dos Santos Oliveira de Albuquerque e Silva')
    ) AS t(ordem, id, email, nome)
    ORDER BY ordem
  LOOP
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      email_change_token_current, phone_change, phone_change_token, reauthentication_token
    ) VALUES (
      '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt('teste123', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.nome),
      now() - make_interval(days => 30 - u.ordem), now(),
      '', '', '', '', '', '', '', ''
    );
    INSERT INTO auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    VALUES (
      gen_random_uuid(), u.id, u.id::text,
      jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
      'email', now(), now(), now()
    );
  END LOOP;
END $$;

UPDATE perfis SET role = 'admin',  ativo = true  WHERE email = 'admin@example.com';
UPDATE perfis SET role = 'editor', ativo = true  WHERE email = 'editor@example.com';
UPDATE perfis SET role = 'leitor', ativo = true  WHERE email = 'leitor@example.com';
UPDATE perfis SET role = 'leitor', ativo = false WHERE email = 'inativo@example.com';
UPDATE perfis SET role = 'editor', ativo = false WHERE email = 'editora.inativa@example.com';
UPDATE perfis SET role = 'leitor', ativo = true  WHERE email IN ('semnome@example.com', 'maria.aparecida@example.com');

-- --------------------------------------------------------------------------------------------
-- Momentos da paróquia (os 6 e 7 ficam sem uso: dá para apagar na tela /momentos).
-- --------------------------------------------------------------------------------------------
INSERT INTO momentos_paroquia (id, nome) VALUES
  ('b0000000-0000-4000-8000-000000000001', 'Homenagem às mães'),
  ('b0000000-0000-4000-8000-000000000002', 'Coroação de Nossa Senhora'),
  ('b0000000-0000-4000-8000-000000000003', 'Acendimento da coroa do Advento'),
  ('b0000000-0000-4000-8000-000000000004', 'Lava-pés'),
  ('b0000000-0000-4000-8000-000000000005', 'Renovação das promessas do batismo'),
  ('b0000000-0000-4000-8000-000000000006', 'Envio dos ministros'),
  ('b0000000-0000-4000-8000-000000000007', 'Bênção das gargantas'),
  ('b0000000-0000-4000-8000-000000000008', 'Ação de graças pelo dízimo');

-- --------------------------------------------------------------------------------------------
-- Uma missa criada à mão (sem chave do catálogo): aparece em "Domingos e solenidades" do Tempo Comum.
-- --------------------------------------------------------------------------------------------
INSERT INTO missas (id, nome, tempo, tempos, ordem, chave) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'Festa da Padroeira (criada à mão)', 'Tempo Comum',
   '{"Tempo Comum"}', 9999, NULL);

-- --------------------------------------------------------------------------------------------
-- Músicas, cadastradas pela Ana Admin: com o "login" dela na sessão (request.jwt.claims), o
-- auth.uid() a devolve e o histórico da 012 registra quem cadastrou. As datas vêm mais abaixo.
-- --------------------------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}', false);

INSERT INTO musicas (
  id, titulo, autor_letra, autor_melodia, momentos, abrangencia, tempo_liturgico, missa_id,
  semana_de, semana_ate, youtube_url, cifra_pdf_url, partitura_pdf_url, cifra_chordpro,
  tom_original, fontes
) VALUES

-- ===== Advento =====
('a0000000-0000-4000-8000-000000000001', 'Vem, Senhor, não tardes', 'Ir. Clara Mendes', 'Pe. Tiago Rocha',
 '{Entrada}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:advento-1'),
 NULL, NULL, 'https://www.youtube.com/watch?v=teste000001', NULL, NULL,
$c${soc}
[D]Vem, Se[A]nhor, não [Bm]tardes,
[G]vem nos liber[A]tar!
{eoc}

[D]Vigilantes nós [G]esperamos
[Em]tua luz a des[A]pontar.
[D]Nossas lâmpadas a[G]cesas
[Em]vão teu [A]povo ilumi[D]nar.

[D]Endireitai as [G]estradas,
[Em]todo vale vai [A]subir;
[D]o Senhor que vem de [G]perto
[Em]já se [A]pode pres[D]sentir.$c$,
 'D', '[{"livro":"hinario_cnbb","parte":null,"nome_livro":null,"volume":"1"}]'),

('a0000000-0000-4000-8000-000000000002', 'Preparai os caminhos', 'Frei Bento Lima', 'Frei Bento Lima',
 '{Entrada,Final}', 'tempo_liturgico', 'Advento', NULL, 1, 2,
 NULL,
 'http://127.0.0.1:55421/storage/v1/object/public/cifras/teste/preparai-os-caminhos.pdf',
 'http://127.0.0.1:55421/storage/v1/object/public/partituras/teste/preparai-os-caminhos.pdf',
$c${soc}
[G]Preparai os ca[C]minhos do Se[G]nhor,
[Em]aplainai as [Am]veredas do a[D]mor!
{eoc}

[G]Uma voz no de[D]serto a cla[Em]mar:
[C]convertei-vos, o [D]Reino vai che[G]gar.

[G]Todo monte será [D]rebai[Em]xado,
[C]todo vale se[D]rá ele[G]vado.$c$,
 'G', '[{"livro":"gradual_simples","parte":"gs:advento-1","nome_livro":null,"volume":null}]'),

('a0000000-0000-4000-8000-000000000003', 'Alegrai-vos sempre no Senhor', 'Pe. Tiago Rocha', 'Ir. Clara Mendes',
 '{Entrada,Final}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:advento-3'),
 NULL, NULL, 'https://www.youtube.com/watch?v=teste000003', NULL, NULL,
$c${soc}
[A]Alegrai-vos sempre no Se[E]nhor,
[F#m]outra vez eu [D]digo: ale[E]grai-vos!
{eoc}

[A]O Senhor está [D]perto, não te[E]mais,
[A]vossa bondade [D]todos conhe[E]çam.$c$,
 'A', '[{"livro":"gradual_romano","parte":"tempo:advento-3","nome_livro":null,"volume":null}]'),

('a0000000-0000-4000-8000-000000000004', 'Eis que a Virgem conceberá', 'Ir. Clara Mendes', NULL,
 '{Comunhão}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:advento-4'),
 NULL, NULL, NULL, NULL, NULL,
$c${soc}
[Em]Eis que a Virgem conce[Am]berá
[D]e dará à luz um [G]filho,
[C]Emanuel ele se cha[B7]mará.
{eoc}

[Em]Deus conosco, luz da [Am]noite,
[D]esperança do seu [G]povo,
[C]vem fazer o mundo [B7]novo.$c$,
 'Em', '[]'),

('a0000000-0000-4000-8000-000000000005', 'Ó vem, ó vem, Emanuel', 'Tradicional', 'Tradicional (séc. XII)',
 '{Entrada}', 'tempo_liturgico', 'Advento', NULL, NULL, NULL,
 NULL, NULL, 'http://127.0.0.1:55421/storage/v1/object/public/partituras/teste/o-vem-emanuel.pdf',
 NULL, NULL, '[{"livro":"outro","parte":null,"nome_livro":"Cantos Tradicionais","volume":null}]'),

('a0000000-0000-4000-8000-000000000006', 'Acende a vela da esperança', 'Comunidade São José', NULL,
 '{p:b0000000-0000-4000-8000-000000000003}', 'tempo_liturgico', 'Advento', NULL, NULL, NULL,
 NULL, NULL, NULL,
$c$[C]Acende a vela da espe[F]rança,
[G]a primeira luz já [C]brilhou;
[C]a coroa verde a[F]vança,
[G]o Senhor já se apro[C]ximou.$c$,
 'C', '[]'),

('a0000000-0000-4000-8000-000000000007', 'Senhor, tende piedade (Advento)', NULL, 'Pe. Tiago Rocha',
 '{"Ato Penitencial",Kyrie}', 'tempo_liturgico', 'Advento', NULL, 3, 4,
 NULL, NULL, NULL,
$c$[Dm]Senhor, que vieste salvar os [Gm]corações arrepen[A]didos,
[Dm]tende pie[A]dade de [Dm]nós.

[Dm]Cristo, que vieste chamar os [Gm]pecadores à conver[A]são,
[Dm]tende pie[A]dade de [Dm]nós.$c$,
 'Dm', '[]'),

('a0000000-0000-4000-8000-000000000008', 'Maranatha (só YouTube)', 'Ministério Vem', 'Ministério Vem',
 '{Ofertório}', 'tempo_liturgico', 'Advento', NULL, NULL, NULL,
 'https://www.youtube.com/watch?v=teste000008', NULL, NULL, NULL, NULL, '[]'),

('a0000000-0000-4000-8000-000000000009', 'Imaculada, Mãe de Deus', 'Ir. Clara Mendes', 'Frei Bento Lima',
 '{Entrada}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'santo:12-08'),
 NULL, NULL, NULL,
 'http://127.0.0.1:55421/storage/v1/object/public/cifras/teste/imaculada-mae-de-deus.pdf', NULL, NULL, NULL,
 '[{"livro":"albuns_cnbb","parte":null,"nome_livro":"Festas de Nossa Senhora","volume":null}]'),

('a0000000-0000-4000-8000-000000000010', 'Santo André, pescador de homens', 'Comunidade São José', 'Comunidade São José',
 '{Entrada,Final}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'santo:11-30'),
 NULL, NULL, 'https://www.youtube.com/watch?v=teste000010', NULL, NULL,
$c${soc}
[F]Vinde após mim, disse o Se[C]nhor,
[Dm]e André deixou as [Bb]redes
[F]para ser pesca[C]dor de [F]homens.
{eoc}

[F]Na praia da Gali[Bb]leia
[C]ele ouviu o seu cha[F]mado.$c$,
 'F', '[]'),

('a0000000-0000-4000-8000-000000000011', 'Virgem morena de Guadalupe', 'Pe. Tiago Rocha', NULL,
 '{Final}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'santo:12-12'),
 NULL, NULL, NULL, NULL, NULL,
$c$[Bb]Virgem morena, [Eb]Mãe da Amé[F]rica,
[Gm]no teu manto as es[Cm]trelas a bri[F]lhar,
[Bb]sobre as rosas do [Eb]monte Te[F]peyac
[Bb]teu sorriso nos [F]vem conso[Bb]lar.$c$,
 'Bb', '[]'),

('a0000000-0000-4000-8000-000000000012', 'Glória a Deus nas alturas (festivo)', 'Texto litúrgico', 'Ir. Clara Mendes',
 '{Glória}', 'todas', NULL, NULL, NULL, NULL,
 'https://www.youtube.com/watch?v=teste000012', NULL, NULL,
$c${soc}
[D]Glória a Deus nas al[G]turas
[A]e paz na terra aos [D]homens por ele a[A]mados!
{eoc}

[D]Senhor Deus, rei dos [G]céus,
[Em]Deus Pai todo-pode[A]roso:
[D]nós vos louvamos, nós vos ben[G]dizemos,
[Em]nós vos ado[A]ramos, nós vos glori[D]ficamos.

[D]Senhor Jesus Cristo, Filho u[G]nigênito,
[Em]Senhor Deus, Cordeiro de [A]Deus,
[D]vós que tirais o pecado do [G]mundo,
[Em]tende pie[A]dade de [D]nós.

[D]Só vós sois o [G]Santo, só vós o Se[A]nhor,
[D]com o Espírito [G]Santo, na [A]glória de Deus [D]Pai.$c$,
 'D', '[{"livro":"hinario_cnbb","parte":null,"nome_livro":null,"volume":"2"}]'),

-- ===== Tempo do Natal =====
('a0000000-0000-4000-8000-000000000013', 'Noite feliz de Belém', 'Frei Bento Lima', 'Frei Bento Lima',
 '{Comunhão,Final}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:natal'),
 NULL, NULL, NULL, NULL,
 'http://127.0.0.1:55421/storage/v1/object/public/partituras/teste/noite-feliz-de-belem-carta.pdf',
$c$[C]Noite feliz de Be[G]lém,
[G7]o Menino nasceu para [C]nós;
[F]anjos cantam no [C]céu,
[G7]pastores levantam a [C]voz.$c$,
 'C', '[]'),

('a0000000-0000-4000-8000-000000000014', 'Hoje nasceu o Salvador (Salmo)', 'Texto litúrgico', 'Pe. Tiago Rocha',
 '{Salmo}', 'tempo_liturgico', 'Tempo do Natal', NULL, NULL, NULL,
 NULL, NULL, NULL,
$c${soc}
[G]Hoje nasceu para [C]nós o Salva[D]dor,
[Em]que é Cristo, o [C]Se[D]nhor.
{eoc}$c$,
 'G', '[]'),

('a0000000-0000-4000-8000-000000000015', 'Os magos do Oriente', 'Comunidade São José', NULL,
 '{Ofertório}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:epifania'),
 NULL, NULL, NULL,
 'http://127.0.0.1:55421/storage/v1/object/public/cifras/teste/os-magos-do-oriente-paisagem.pdf', NULL, NULL, NULL,
 '[]'),

('a0000000-0000-4000-8000-000000000016', 'Sagrada Família de Nazaré', 'Ir. Clara Mendes', 'Ir. Clara Mendes',
 '{Entrada}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:sagrada-familia'),
 NULL, NULL, NULL, NULL, NULL,
$c$[A]Casa de Naza[D]ré, escola de a[E]mor,
[A]Jesus, Maria e Jo[D]sé, guardai o nosso [E]lar.$c$,
 'A', '[{"livro":"gradual_simples","parte":"gs:sagrada-familia","nome_livro":null,"volume":null}]'),

('a0000000-0000-4000-8000-000000000017', 'Santa Maria, Mãe de Deus', 'Pe. Tiago Rocha', 'Frei Bento Lima',
 '{Entrada}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:mae-de-deus'),
 NULL, NULL, NULL, NULL, NULL,
$c$[E]Salve, Santa Mãe de [A]Deus,
[B7]que deste à luz o Rei do [E]céu.$c$,
 'E', '[]'),

('a0000000-0000-4000-8000-000000000068', 'Ó luz do Senhor (várias fontes)', 'Frei Bento Lima', NULL,
 '{Entrada}', 'tempo_liturgico', 'Tempo do Natal', NULL, NULL, NULL,
 NULL, NULL, NULL,
$c$[D]Ó luz do Se[G]nhor, vem brilhar,
[A]o povo que andava nas [D]trevas
[G]viu a grande [A]luz che[D]gar.$c$,
 'D',
 '[{"livro":"gradual_simples","parte":"gs:natal","nome_livro":null,"volume":null},
   {"livro":"albuns_cnbb","parte":"cnbb:vinde-adoremos","nome_livro":null,"volume":null},
   {"livro":"hinario_cnbb","parte":null,"nome_livro":null,"volume":"3"},
   {"livro":"outro","parte":null,"nome_livro":"Cantos Natalinos da Diocese","volume":null}]'),

-- ===== Quaresma e Tríduo =====
('a0000000-0000-4000-8000-000000000018', 'Convertei-vos e crede no Evangelho', 'Texto litúrgico', 'Ir. Clara Mendes',
 '{Entrada}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:cinzas'),
 NULL, NULL, NULL, NULL, NULL,
$c${soc}
[Am]Convertei-vos e [Dm]crede no Evan[E]gelho,
[Am]voltai ao Se[Dm]nhor de [E]todo o cora[Am]ção.
{eoc}

[Am]Rasgai o cora[Dm]ção e não as [G]vestes,
[C]pois o Senhor é [Dm]bom e compassi[E]vo.$c$,
 'Am', '[{"livro":"gradual_simples","parte":"gs:cinzas","nome_livro":null,"volume":null}]'),

('a0000000-0000-4000-8000-000000000019', 'Senhor, piedade de nós (Quaresma)', NULL, 'Pe. Tiago Rocha',
 '{"Ato Penitencial"}', 'tempo_liturgico', 'Quaresma', NULL, 0, 2,
 NULL, NULL, NULL,
$c$[Em]Senhor, piedade de [Am]nós,
[B7]Cristo, piedade de [Em]nós.$c$,
 'Em', '[]'),

('a0000000-0000-4000-8000-000000000020', 'Louvor a vós, ó Cristo', 'Texto litúrgico', 'Frei Bento Lima',
 '{Aclamação}', 'tempo_liturgico', 'Quaresma', NULL, NULL, NULL,
 NULL, NULL, NULL,
$c${soc}
[Dm]Louvor e glória a [Gm]ti, Se[A]nhor,
[Dm]Cristo, Pa[Gm]lavra de [A]Deus!
{eoc}$c$,
 'Dm', '[]'),

('a0000000-0000-4000-8000-000000000021', 'Aleluia, aleluia (festivo)', NULL, 'Comunidade São José',
 '{Aclamação}', 'todas', NULL, NULL, NULL, NULL,
 'https://www.youtube.com/watch?v=teste000021', NULL, NULL,
$c${soc}
[G]Aleluia, ale[C]luia, ale[D]luia!
[G]Aleluia, ale[C]lu[D]ia, ale[G]luia!
{eoc}$c$,
 'G', '[]'),

('a0000000-0000-4000-8000-000000000022', 'Água viva (Samaritana)', 'Ir. Clara Mendes', NULL,
 '{Comunhão}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:quaresma-3'),
 NULL, NULL, NULL, NULL, NULL,
$c${soc}
[A]Quem beber da água [D]viva
[E]que eu lhe der não terá mais [A]sede.
{eoc}

[A]Junto ao poço de Ja[D]có
[E]a mulher encontrou o Se[A]nhor.$c$,
 'A', '[{"livro":"albuns_cnbb","parte":"cnbb:misericordia-quaresma-c","nome_livro":null,"volume":null}]'),

('a0000000-0000-4000-8000-000000000023', 'Hosana ao Filho de Davi', 'Texto litúrgico', 'Frei Bento Lima',
 '{Entrada}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:ramos'),
 NULL, NULL, NULL, NULL,
 'http://127.0.0.1:55421/storage/v1/object/public/partituras/teste/hosana-2paginas.pdf',
$c${soc}
[D]Hosana ao Filho de Da[G]vi!
[A]Bendito o que vem em nome do Se[D]nhor!
{eoc}$c$,
 'D', '[{"livro":"albuns_cnbb","parte":"cnbb:hosana-ao-filho-de-davi","nome_livro":null,"volume":null}]'),

('a0000000-0000-4000-8000-000000000024', 'Onde o amor e a caridade', 'Tradicional', 'Tradicional',
 '{p:b0000000-0000-4000-8000-000000000004,Ofertório}', 'data_especifica', NULL,
 (SELECT id FROM missas WHERE chave = 'tempo:quinta-santa'),
 NULL, NULL, NULL, NULL,
 'http://127.0.0.1:55421/storage/v1/object/public/partituras/teste/onde-o-amor-e-a-caridade.pdf',
 NULL, NULL, '[{"livro":"gradual_romano","parte":"tempo:quinta-santa","nome_livro":null,"volume":null}]'),

('a0000000-0000-4000-8000-000000000025', 'Eis o lenho da cruz', 'Texto litúrgico', 'Pe. Tiago Rocha',
 '{Comunhão}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:sexta-paixao'),
 NULL, NULL, NULL, NULL, NULL,
$c$[Em]Eis o lenho da [Am]cruz, do qual pen[B7]deu
[Em]a salvação do [Am]mun[B7]do: vinde, ado[Em]remos!$c$,
 'Em', '[]'),

('a0000000-0000-4000-8000-000000000026', 'Banhados em Cristo', 'Comunidade São José', 'Comunidade São José',
 '{p:b0000000-0000-4000-8000-000000000005,Comunhão}', 'data_especifica', NULL,
 (SELECT id FROM missas WHERE chave = 'tempo:vigilia-pascal'),
 NULL, NULL, NULL, NULL, NULL,
$c$[G]Banhados em Cristo, so[C]mos uma nova cria[D]tura,
[G]as coisas antigas [C]já se passa[D]ram, ale[G]luia!$c$,
 'G', '[]'),

-- ===== Tempo Pascal =====
('a0000000-0000-4000-8000-000000000027', 'Cristo ressuscitou, aleluia', 'Frei Bento Lima', 'Frei Bento Lima',
 '{Entrada,Final}', 'tempo_liturgico', 'Tempo Pascal', NULL, 1, 3,
 'https://www.youtube.com/watch?v=teste000027', NULL, NULL,
$c${soc}
[D]Cristo ressusci[G]tou, ale[A]luia!
[D]Venceu a morte com a[G]mor, ale[A]lu[D]ia!
{eoc}

[D]O túmulo va[G]zio a anun[A]ciar:
[Bm]a vida venceu, [G]podemos can[A]tar.$c$,
 'D', '[]'),

('a0000000-0000-4000-8000-000000000028', 'Sequência pascal (À vítima pascal)', 'Texto litúrgico', 'Tradicional',
 '{Sequência}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:pascoa'),
 NULL, NULL, NULL,
 'http://127.0.0.1:55421/storage/v1/object/public/cifras/teste/sequencia-pascal.pdf',
 'http://127.0.0.1:55421/storage/v1/object/public/partituras/teste/sequencia-pascal.pdf',
 NULL, NULL, '[{"livro":"gradual_romano","parte":"tempo:pascoa","nome_livro":null,"volume":null}]'),

('a0000000-0000-4000-8000-000000000029', 'Vinde, Espírito Santo (Sequência de Pentecostes)', 'Texto litúrgico', 'Ir. Clara Mendes',
 '{Sequência}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:pentecostes'),
 NULL, NULL, NULL, NULL, NULL,
$c$[E]Espírito de Deus, en[A]viai dos céus
[B7]um raio de [E]luz!
[E]Vinde, Pai dos [A]pobres, dai aos cora[B7]ções
[E]vossos sete [B7]dons.$c$,
 'E', '[]'),

('a0000000-0000-4000-8000-000000000030', 'Subiu aos céus', 'Pe. Tiago Rocha', NULL,
 '{Entrada}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:ascensao'),
 NULL, NULL, NULL, NULL, NULL,
$c$[C]Homens da Gali[F]leia, por que fi[G]cais
[C]olhando para o [F]céu? Ele vol[G]ta[C]rá!$c$,
 'C', '[]'),

('a0000000-0000-4000-8000-000000000031', 'Fica conosco, Senhor (Emaús)', 'Ir. Clara Mendes', 'Frei Bento Lima',
 '{Comunhão}', 'tempo_liturgico', 'Tempo Pascal', NULL, 3, 4,
 NULL, NULL, NULL,
$c${soc}
[F#m]Fica conosco, Se[Bm]nhor,
[E]que a tarde já vem [A]caindo;
[D]ao partir o [Bm]pão
[C#7]nossos olhos se [F#m]abriram.
{eoc}$c$,
 'F#m', '[]'),

('a0000000-0000-4000-8000-000000000032', 'Espírito, vem renovar', 'Comunidade São José', NULL,
 '{Ofertório}', 'tempo_liturgico', 'Tempo Pascal', NULL, 6, 7,
 NULL, NULL, NULL,
$c$[Eb]Espírito, vem reno[Ab]var
[Bb]a face da [Eb]terra,
[Cm]o fogo do a[Ab]mor
[Bb]vem nos incen[Eb]diar.$c$,
 'Eb', '[]'),

-- ===== Tempo Comum =====
('a0000000-0000-4000-8000-000000000033', 'O bom samaritano', 'Pe. Tiago Rocha', 'Pe. Tiago Rocha',
 '{Comunhão}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:comum-15'),
 NULL, NULL, NULL, NULL, NULL,
$c$[G]Quem é o meu pró[C]ximo, Se[D]nhor?
[G]Aquele que pa[C]rou no ca[D]minho
[Em]e cuidou do ir[C]mão com a[D]mor.$c$,
 'G', '[]'),

('a0000000-0000-4000-8000-000000000034', 'Vigiai e orai', 'Frei Bento Lima', NULL,
 '{Entrada}', 'tempo_liturgico', 'Tempo Comum', NULL, 32, 34,
 NULL, NULL, NULL,
$c$[Am]Vigiai e o[Dm]rai, pois não sa[E]beis
[Am]nem o dia [Dm]nem a [E]ho[Am]ra.$c$,
 'Am', '[]'),

('a0000000-0000-4000-8000-000000000035', 'Cristo Rei do Universo', 'Ir. Clara Mendes', 'Ir. Clara Mendes',
 '{Entrada,Final}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:cristo-rei'),
 NULL, NULL, 'https://www.youtube.com/watch?v=teste000035',
 'http://127.0.0.1:55421/storage/v1/object/public/cifras/teste/cristo-rei.pdf',
 'http://127.0.0.1:55421/storage/v1/object/public/partituras/teste/cristo-rei.pdf',
$c${soc}
[D]Cristo Rei do uni[G]verso,
[A]teu Reino não tem [D]fim!
{eoc}

[D]Reino de verdade e [G]vida,
[A]de justiça e de [D]paz.$c$,
 'D', '[{"livro":"gradual_romano","parte":"tempo:cristo-rei","nome_livro":null,"volume":null}]'),

('a0000000-0000-4000-8000-000000000036', 'Semeador da Palavra', 'Comunidade São José', NULL,
 '{Ofertório}', 'tempo_liturgico', 'Tempo Comum', NULL, 1, 17,
 NULL, NULL, NULL,
$c$[C]Saiu o semea[F]dor a semear,
[G]a semente é a Pa[C]lavra do Se[G]nhor.$c$,
 'C', '[{"livro":"gradual_simples","parte":"gs:tempo-comum-1","nome_livro":null,"volume":null}]'),

('a0000000-0000-4000-8000-000000000037', 'Pão da vida, vinho da salvação', 'Pe. Tiago Rocha', 'Frei Bento Lima',
 '{Comunhão,Pós-comunhão}', 'tempo_liturgico', 'Tempo Comum', NULL, 18, 21,
 NULL, NULL, NULL,
$c${soc}
[E]Eu sou o pão da [A]vida,
[B7]quem vem a mim não terá mais [E]fome.
{eoc}

[E]O maná no de[A]serto
[B7]era sinal do pão do [E]céu.$c$,
 'E', '[]'),

('a0000000-0000-4000-8000-000000000038', 'Corpo e Sangue do Senhor', 'Tradicional', 'Tradicional',
 '{Comunhão}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:corpus'),
 NULL, NULL, NULL, NULL,
 'http://127.0.0.1:55421/storage/v1/object/public/partituras/teste/corpo-e-sangue-2paginas.pdf',
 NULL, NULL, '[]'),

('a0000000-0000-4000-8000-000000000039', 'Trindade Santa', 'Ir. Clara Mendes', NULL,
 '{Entrada}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'tempo:trindade'),
 NULL, NULL, NULL, NULL, NULL,
$c$[A]Glória ao Pai, ao [D]Filho e ao Es[E]pírito,
[A]Trindade Santa, [D]um só [E]Deus, a[A]mém.$c$,
 'A', '[]'),

('a0000000-0000-4000-8000-000000000040', 'SALMO 23 — O SENHOR É MEU PASTOR', 'PE. TIAGO ROCHA', 'FREI BENTO LIMA',
 '{Salmo}', 'tempo_liturgico', 'Tempo Comum', NULL, NULL, NULL,
 NULL, NULL, NULL,
$c${soc}
[D]O SENHOR É O PAS[G]TOR QUE ME CON[A]DUZ,
[D]NÃO ME FALTA COISA AL[G]GU[A]MA.
{eoc}

[D]EM VERDES PAS[G]TAGENS ME FAZ REPOU[A]SAR,
[D]PARA AS ÁGUAS TRAN[G]QUILAS ME CON[A]DUZ.

[D]AINDA QUE EU ANDE NO [G]VALE ESCU[A]RO,
[D]NENHUM MAL TEME[G]REI, POIS ESTAIS CO[A]MIGO.$c$,
 'D', '[]'),

-- ===== Para todas as missas (ordinário e outros) =====
('a0000000-0000-4000-8000-000000000041', 'Santo (Missa da Comunidade)', 'Texto litúrgico', 'Frei Bento Lima',
 '{Santo}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, NULL,
$c$[G]Santo, Santo, [C]Santo,
[D]Senhor Deus do uni[G]verso!
[G]O céu e a terra pro[C]clamam a vossa [D]glória.
[G]Hosana nas al[C]tu[D]ras!$c$,
 'G', '[{"livro":"hinario_cnbb","parte":null,"nome_livro":null,"volume":"2"}]'),

('a0000000-0000-4000-8000-000000000042', 'Cordeiro de Deus (Missa da Comunidade)', 'Texto litúrgico', 'Frei Bento Lima',
 '{Cordeiro}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, NULL,
$c$[G]Cordeiro de Deus, que ti[C]rais o pecado do [D]mundo,
[Em]tende pie[C]dade de [D]nós.
[G]Cordeiro de Deus, que ti[C]rais o pecado do [D]mundo,
[Em]dai-nos a [C][D]paz.$c$,
 'G', '[{"livro":"hinario_cnbb","parte":null,"nome_livro":null,"volume":"2"}]'),

('a0000000-0000-4000-8000-000000000043', 'Senhor, tende piedade (Kyrie simples)', NULL, NULL,
 '{Kyrie}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, NULL,
$c$[Em]Senhor, tende pie[Am]dade de [B7]nós.
[Em]Cristo, tende pie[Am]dade de [B7]nós.
[Em]Senhor, tende pie[Am]dade de [Em]nós.$c$,
 'Em', '[]'),

('a0000000-0000-4000-8000-000000000044', 'Kyrie eleison (gregoriano)', 'Tradicional', 'Gregoriano',
 '{Kyrie}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, 'http://127.0.0.1:55421/storage/v1/object/public/partituras/teste/kyrie-gregoriano.pdf',
 NULL, NULL, '[{"livro":"outro","parte":null,"nome_livro":"Kyriale","volume":null}]'),

-- Sem tom no cadastro: o app deduz o tom provável pelos acordes.
('a0000000-0000-4000-8000-000000000045', 'Confesso a Deus (sem tom no cadastro)', NULL, 'Comunidade São José',
 '{"Ato Penitencial"}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, NULL,
$c$[C]Confesso a Deus todo-pode[F]roso
[G]e a vós, irmãos e [C]irmãs,
[Am]que pequei muitas [F]vezes
[G]por pensamentos e pa[C]lavras.$c$,
 NULL, '[]'),

('a0000000-0000-4000-8000-000000000046', 'Recebe, ó Pai, nossas ofertas', 'Ir. Clara Mendes', NULL,
 '{Ofertório}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, NULL,
$c$[A]Recebe, ó Pai, o [D]pão e o vinho,
[E]fruto da terra e do tra[A]balho,
[A]nossa vida, nossos [D]sonhos,
[E]tudo é teu, Se[A]nhor.$c$,
 'A', '[]'),

('a0000000-0000-4000-8000-000000000047', 'Eu sou o pão vivo', 'Pe. Tiago Rocha', 'Pe. Tiago Rocha',
 '{Comunhão}', 'todas', NULL, NULL, NULL, NULL,
 'https://www.youtube.com/watch?v=teste000047', NULL, NULL,
$c${soc}
[D]Eu sou o pão [G]vivo descido do [A]céu,
[D]quem come deste [G]pão vive[A]rá para [D]sempre.
{eoc}

[D]Na última [G]ceia Jesus nos dei[A]xou
[D]seu corpo e seu [G]sangue em [A]sinal de a[D]mor.$c$,
 'D', '[]'),

-- Mesmo título de outra música (autor diferente): só a cifra em PDF, tamanho Carta.
('a0000000-0000-4000-8000-000000000055', 'Eu sou o pão vivo', 'Ir. Clara Mendes', 'Frei Bento Lima',
 '{Comunhão}', 'todas', NULL, NULL, NULL, NULL,
 NULL, 'http://127.0.0.1:55421/storage/v1/object/public/cifras/teste/eu-sou-o-pao-vivo-carta.pdf', NULL,
 NULL, NULL, '[]'),

('a0000000-0000-4000-8000-000000000048', 'Obrigado, Senhor', 'Comunidade São José', NULL,
 '{Pós-comunhão}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, NULL,
$c$[C]Obrigado, Se[Am]nhor, pelo [F]pão da [G]vida,
[C]obrigado, Se[Am]nhor, por [F]tua [G]paz.$c$,
 'C', '[]'),

('a0000000-0000-4000-8000-000000000049', 'Ide pelo mundo', 'Frei Bento Lima', 'Frei Bento Lima',
 '{Final}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, NULL,
$c${soc}
[G]Ide pelo mundo, anun[C]ciai
[D]a Boa-Nova a toda cria[G]tura!
{eoc}$c$,
 'G', '[]'),

('a0000000-0000-4000-8000-000000000050', 'Mãe querida', 'Ir. Clara Mendes', NULL,
 '{p:b0000000-0000-4000-8000-000000000001,Final}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, NULL,
$c$[F]Mãe querida, teu a[Bb]mor
[C]é reflexo do a[F]mor de Deus.$c$,
 'F', '[]'),

('a0000000-0000-4000-8000-000000000051', 'Coroai a Rainha', 'Tradicional', 'Tradicional',
 '{p:b0000000-0000-4000-8000-000000000002,p:b0000000-0000-4000-8000-000000000001,Final}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, 'http://127.0.0.1:55421/storage/v1/object/public/partituras/teste/coroai-a-rainha.pdf',
$c$[D]Coroai a Rainha do [G]céu,
[A]com flores e cantos de a[D]mor.$c$,
 'D', '[]'),

('a0000000-0000-4000-8000-000000000052', 'Bendito seja Deus pelo dízimo', 'Comunidade São José', NULL,
 '{p:b0000000-0000-4000-8000-000000000008,Ofertório}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, NULL,
$c$[G]Bendito seja [C]Deus que nos dá o [D]pão,
[G]partilhamos com a[C]mor o que vem de [D]suas [G]mãos.$c$,
 'G', '[]'),

-- Nada para imprimir nem ouvir.
('a0000000-0000-4000-8000-000000000053', 'Salmo responsorial (sem cifra, sem partitura, sem link)', NULL, NULL,
 '{Salmo}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, NULL, NULL, NULL, '[]'),

('a0000000-0000-4000-8000-000000000054', 'Glória (só YouTube)', NULL, 'Ministério Vem',
 '{Glória}', 'todas', NULL, NULL, NULL, NULL,
 'https://www.youtube.com/watch?v=teste000054', NULL, NULL, NULL, NULL, '[]'),

('a0000000-0000-4000-8000-000000000056',
 'Canto de entrada para as celebrações da comunidade quando a missa é presidida pelo bispo diocesano em visita pastoral',
 'Maria Aparecida dos Santos Oliveira de Albuquerque e Silva', 'Coral Diocesano Nossa Senhora da Conceição Aparecida',
 '{Entrada}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, NULL,
$c$[C]Bem-vindo, pastor, à nossa [G]casa,
[Am]a Igreja reu[F]nida te sa[G]úda.$c$,
 'C', '[]'),

-- Cifra longa: no PDF, a letra diminui (12pt → 9pt) para caber numa página.
('a0000000-0000-4000-8000-000000000057', 'Ladainha de todos os santos (cifra longa)', 'Texto litúrgico', 'Tradicional',
 '{Entrada,Comunhão}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'santo:11-01'),
 NULL, NULL, NULL, NULL, NULL,
$c${soc}
[E]Santos e santas de [A]Deus,
[B7]rogai por [E]nós!
{eoc}

[E]Santa Maria, Mãe de [A]Deus, [B7]rogai por [E]nós.
[E]São Miguel e todos os [A]anjos, [B7]rogai por [E]nós.
[E]São José, esposo de Ma[A]ria, [B7]rogai por [E]nós.
[E]São João Batista, pre[A]cursor, [B7]rogai por [E]nós.

[E]São Pedro e São [A]Paulo, [B7]rogai por [E]nós.
[E]Santo André, após[A]tolo, [B7]rogai por [E]nós.
[E]São João evange[A]lista, [B7]rogai por [E]nós.
[E]Santa Maria Mada[A]lena, [B7]rogai por [E]nós.

[E]Santo Estêvão, primeiro [A]mártir, [B7]rogai por [E]nós.
[E]Santo Inácio de Antio[A]quia, [B7]rogai por [E]nós.
[E]São Lourenço, diá[A]cono, [B7]rogai por [E]nós.
[E]Santas Perpétua e Feli[A]cidade, [B7]rogai por [E]nós.

[E]Santa Inês, virgem e [A]mártir, [B7]rogai por [E]nós.
[E]São Gregório, papa e dou[A]tor, [B7]rogai por [E]nós.
[E]Santo Agostinho, bis[A]po, [B7]rogai por [E]nós.
[E]Santo Atanásio, doutor da [A]fé, [B7]rogai por [E]nós.

[E]São Basílio Magno, [A]bispo, [B7]rogai por [E]nós.
[E]São Martinho de [A]Tours, [B7]rogai por [E]nós.
[E]São Bento, abade e [A]pai, [B7]rogai por [E]nós.
[E]São Francisco e São Do[A]mingos, [B7]rogai por [E]nós.

[E]São Francisco Xa[A]vier, [B7]rogai por [E]nós.
[E]São João Maria Vi[A]anney, [B7]rogai por [E]nós.
[E]Santa Catarina de [A]Sena, [B7]rogai por [E]nós.
[E]Santa Teresa de [A]Jesus, [B7]rogai por [E]nós.

[E]Santa Rosa de [A]Lima, [B7]rogai por [E]nós.
[E]Santa Teresinha do Menino Je[A]sus, [B7]rogai por [E]nós.
[E]Santa Dulce dos [A]Pobres, [B7]rogai por [E]nós.
[E]Todos os santos e santas de [A]Deus, [B7]rogai por [E]nós.$c$,
 'E', '[]'),

-- O PDF desta música não existe no Storage: o PDF unificado tem que avisar do erro.
('a0000000-0000-4000-8000-000000000058', '(teste) PDF que sumiu do Storage', NULL, NULL,
 '{Comunhão}', 'todas', NULL, NULL, NULL, NULL,
 NULL, 'http://127.0.0.1:55421/storage/v1/object/public/cifras/teste/arquivo-que-nao-existe.pdf', NULL,
 NULL, NULL, '[]'),

-- ===== Comuns, sacramentos e missa criada à mão =====
('a0000000-0000-4000-8000-000000000060', 'Testemunhas do Cordeiro', 'Pe. Tiago Rocha', NULL,
 '{Entrada}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'comum:martires'),
 NULL, NULL, NULL, NULL, NULL,
$c$[Am]Lavaram suas [Dm]vestes no sangue do Cor[E]deiro,
[Am]testemunhas fi[Dm]éis do [E]Senhor Je[Am]sus.$c$,
 'Am', '[]'),

('a0000000-0000-4000-8000-000000000061', 'Ave, cheia de graça', 'Ir. Clara Mendes', 'Ir. Clara Mendes',
 '{Comunhão,Final}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'comum:maria'),
 NULL, NULL, NULL, NULL, NULL,
$c$[G]Ave, cheia de [C]graça,
[D]o Senhor é con[G]tigo.$c$,
 'G', '[]'),

('a0000000-0000-4000-8000-000000000062', 'O amor é paciente', 'Comunidade São José', 'Frei Bento Lima',
 '{Comunhão}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'sacramento:casamento'),
 NULL, NULL, 'https://www.youtube.com/watch?v=teste000062', NULL, NULL,
$c${soc}
[D]O amor é paci[A]ente, o amor é bon[Bm]doso,
[G]o amor tudo es[A]pera, tudo su[D]porta.
{eoc}$c$,
 'D', '[]'),

('a0000000-0000-4000-8000-000000000063', 'Água que lava, Espírito que renova', 'Ir. Clara Mendes', NULL,
 '{p:b0000000-0000-4000-8000-000000000005,Comunhão}', 'data_especifica', NULL,
 (SELECT id FROM missas WHERE chave = 'sacramento:batizado'),
 NULL, NULL, NULL, NULL, NULL,
$c$[C]Água que lava, Es[F]pírito que reno[G]va,
[C]nasce um filho de [F]Deus [G]hoje a[C]qui.$c$,
 'C', '[]'),

('a0000000-0000-4000-8000-000000000064', 'Eu sou a ressurreição e a vida', 'Texto litúrgico', 'Pe. Tiago Rocha',
 '{Entrada}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'sacramento:exequias'),
 NULL, NULL, NULL, NULL, NULL,
$c$[Dm]Eu sou a ressurrei[Gm]ção e a vida,
[A]quem crê em mim, ainda que [Dm]morra, vive[A]rá.$c$,
 'Dm', '[]'),

('a0000000-0000-4000-8000-000000000065', 'Hino da Padroeira', 'Comunidade São José', 'Comunidade São José',
 '{Entrada,Final}', 'data_especifica', NULL, 'e0000000-0000-4000-8000-000000000001',
 NULL, NULL, NULL, NULL, NULL,
$c$[G]Salve, ó Padroeira [C]desta comuni[D]dade,
[G]guarda o teu [C]povo na [D]fé e na unida[G]de.$c$,
 'G', '[]'),

('a0000000-0000-4000-8000-000000000066', 'Senhora Aparecida, rainha do Brasil', 'Frei Bento Lima', NULL,
 '{Final}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'santo:10-12'),
 NULL, NULL, 'https://www.youtube.com/watch?v=teste000066', NULL, NULL,
$c$[G]Senhora Apare[C]cida, mãe do povo bra[D]sileiro,
[G]nas águas do Pa[C]raíba [D]te encon[G]traram.$c$,
 'G', '[]'),

('a0000000-0000-4000-8000-000000000067', 'Cantai ao Senhor (Santa Cecília)', 'Pe. Tiago Rocha', NULL,
 '{Final}', 'data_especifica', NULL, (SELECT id FROM missas WHERE chave = 'santo:11-22'),
 NULL, NULL, NULL,
 'http://127.0.0.1:55421/storage/v1/object/public/cifras/teste/santa-cecilia.pdf', NULL, NULL, NULL, '[]'),

-- Antífona do Antifonário do Missal Romano (um dos álbuns da CNBB), indicada numa semana só.
('a0000000-0000-4000-8000-000000000069', 'Antífona de comunhão (1ª semana do Advento)', 'Texto litúrgico', NULL,
 '{Comunhão}', 'tempo_liturgico', 'Advento', NULL, 1, 1,
 NULL, NULL, NULL,
$c$[D]O Senhor dará a sua bên[G]ção
[A]e a nossa terra dará o seu [D]fruto.$c$,
 'D', '[{"livro":"albuns_cnbb","parte":"cnbb:antifonario-missal","nome_livro":null,"volume":null}]'),

-- Acordes com baixo, sétimas, nonas, meio-diminuto e diminuto (para a transposição e o desenho).
('a0000000-0000-4000-8000-000000000070', 'Caminho de luz (acordes difíceis)', 'Comunidade São José', 'Comunidade São José',
 '{Pós-comunhão}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, NULL,
$c$[C7M]Caminho de [G/B]luz, [Am7]vida em ple[D7/F#]nitude,
[F7M]tua Pa[E7(9)]lavra me [Am]guia.
[F#m7(b5)]Quando a noite che[B7]gar,
[Em]tu és a [A7]paz,
[Dm7]tu és o [G7(13)]pão que sa[C7M]cia.
[Bº]Fica, Se[C]nhor, [Dsus4]fica co[D]nosco.$c$,
 'C', '[]'),

-- Cadastro do app antigo: só a coluna obsoleta `momento`; o trigger copia "Ação de Graças" como
-- "Pós-comunhão" em `momentos`.
('a0000000-0000-4000-8000-000000000059', 'Graças te damos (cadastro antigo)', 'Frei Bento Lima', NULL,
 '{}', 'todas', NULL, NULL, NULL, NULL,
 NULL, NULL, NULL,
$c$[A]Graças te damos, Se[D]nhor,
[E]por teu amor sem me[A]dida.$c$,
 'A', '[]');

-- --------------------------------------------------------------------------------------------
-- Quando cantar em várias missas (013): as indicações. O trigger calcula `momentos`, `abrangencia`,
-- `missa_id`... a partir delas.
--  · 71: Entrada em São José e no Comum dos Santos e Santas, com a fonte do Comum dos Santos (vale
--    também nos Comuns dos Pastores e dos Doutores: Vianney, Santo Agostinho, com a etiqueta "Comum dos
--    Santos e Santas"); o Edu põe depois a 2ª indicação, Ofertório em São João Batista, onde a citada
--    vence o Comum (lá é só Ofertório);
--  · 72: "Todas" (Final) e "Um tempo" (Entrada no Tempo Pascal, da 2ª à 4ª semana) somam;
--  · 73: a fonte (antífona do 16º Domingo) sem ficha numa indicação: não muda a montagem e o formulário
--    avisa;
--  · 74: cadastro do app antigo (só as colunas de antes) com a fonte de outra celebração: o trigger põe a
--    ficha da fonte (Comum dos Santos e Santas), como a 013 fez com as músicas que já existiam.
-- --------------------------------------------------------------------------------------------
INSERT INTO musicas (id, titulo, autor_letra, autor_melodia, indicacoes, cifra_chordpro, tom_original, fontes)
VALUES
('a0000000-0000-4000-8000-000000000071', 'O justo crescerá como a palmeira', 'Sl 91 (92)', 'Pe. Tiago Rocha',
 jsonb_build_array(jsonb_build_object(
   'momentos', '["Entrada"]'::jsonb, 'abrangencia', 'data_especifica', 'tempo_liturgico', NULL,
   'missas', jsonb_build_array(
     (SELECT id FROM missas WHERE chave = 'santo:03-19'),
     (SELECT id FROM missas WHERE chave = 'comum:santos')),
   'semana_de', NULL, 'semana_ate', NULL)),
$c${soc}
[D]O justo cresce[G]rá como a pal[A]meira,
[D]como o cedro do Lí[G]bano se ele[A]va[D]rá.
{eoc}

[D]Plantado na [G]casa do Se[A]nhor,
[Bm]nos átrios do nosso [G]Deus flores[A]cerá.$c$,
 'D', '[{"livro":"gradual_simples","parte":"gs:comum-santos","nome_livro":null,"volume":null}]'),

('a0000000-0000-4000-8000-000000000072', 'Cantai ao Senhor um canto novo', 'Comunidade São José', 'Frei Bento Lima',
 jsonb_build_array(
   jsonb_build_object('momentos', '["Final"]'::jsonb, 'abrangencia', 'todas', 'tempo_liturgico', NULL,
     'missas', '[]'::jsonb, 'semana_de', NULL, 'semana_ate', NULL),
   jsonb_build_object('momentos', '["Entrada"]'::jsonb, 'abrangencia', 'tempo_liturgico',
     'tempo_liturgico', 'Tempo Pascal', 'missas', '[]'::jsonb, 'semana_de', 2, 'semana_ate', 4)),
$c$[G]Cantai ao Senhor um [C]canto [D]novo,
[G]porque ele fez [Em]maravi[C]lhas, [D]ale[G]luia!$c$,
 'G', '[]'),

('a0000000-0000-4000-8000-000000000073', 'Senhor, tu me sondas (fonte sem ficha)', 'Ir. Clara Mendes', NULL,
 jsonb_build_array(jsonb_build_object(
   'momentos', '["Comunhão"]'::jsonb, 'abrangencia', 'data_especifica', 'tempo_liturgico', NULL,
   'missas', jsonb_build_array((SELECT id FROM missas WHERE chave = 'tempo:comum-15')),
   'semana_de', NULL, 'semana_ate', NULL)),
$c$[Am]Senhor, tu me son[Dm]das e me conhe[E]ces,
[Am]sabes quando me [Dm]sento e quando me le[E]van[Am]to.$c$,
 'Am', '[{"livro":"gradual_romano","parte":"tempo:comum-16","nome_livro":null,"volume":null}]');

-- --------------------------------------------------------------------------------------------
-- Só a letra (016): o texto sem acordes. A música fica com a Letra, sem a Cifra (tem_cifra falso,
-- tem_letra verdadeiro) e sem tom.
--  · 75: Advento, Comunhão, com refrão;
--  · 76: todas as missas, Ato Penitencial, com as marcas "1." e "R.".
-- --------------------------------------------------------------------------------------------
INSERT INTO musicas (id, titulo, autor_letra, autor_melodia, indicacoes, cifra_chordpro, tom_original, fontes)
VALUES
('a0000000-0000-4000-8000-000000000075', 'Esperamos o Senhor (só a letra)', 'Comunidade São José', NULL,
 jsonb_build_array(jsonb_build_object(
   'momentos', '["Comunhão"]'::jsonb, 'abrangencia', 'tempo_liturgico', 'tempo_liturgico', 'Advento',
   'missas', '[]'::jsonb, 'semana_de', NULL, 'semana_ate', NULL)),
$c${soc}
Esperamos o Senhor, ele vem nos visitar,
vem trazer a salvação, vem seu povo libertar!
{eoc}

No silêncio da espera, a esperança acende a luz,
e o deserto vai florir na chegada de Jesus.

Quem tem sede venha a ele, quem tem fome há de comer:
o Senhor é pão da vida, quem o come vai viver.$c$,
 NULL, '[]'),

('a0000000-0000-4000-8000-000000000076', 'Senhor, que viestes salvar (só a letra)', 'Texto litúrgico', 'Ir. Clara Mendes',
 jsonb_build_array(jsonb_build_object(
   'momentos', '["Ato Penitencial"]'::jsonb, 'abrangencia', 'todas', 'tempo_liturgico', NULL,
   'missas', '[]'::jsonb, 'semana_de', NULL, 'semana_ate', NULL)),
$c$1. Senhor, que viestes salvar os corações arrependidos,
R. Piedade, piedade, piedade de nós!

2. Ó Cristo, que viestes chamar os pecadores humilhados,
R. Piedade, piedade, piedade de nós!

3. Senhor, que intercedeis por nós junto a Deus Pai que nos perdoa,
R. Piedade, piedade, piedade de nós!$c$,
 NULL, '[]');

-- --------------------------------------------------------------------------------------------
-- As missas de uma celebração (018): as quatro do Natal e as das vigílias.
--  · 77: só na Missa da Noite do Natal (Entrada), com a fonte Gradual Romano da mesma missa: "Própria"
--    nela; não aparece no "Natal do Senhor" nem nas outras três. A 13 ("Noite feliz de Belém", do Natal
--    do Senhor) aparece nas quatro, com a etiqueta "Natal".
--  · 78: só na Vigília de Pentecostes (Entrada); a 71 ("O justo crescerá") é Ofertório também na Vigília
--    de São João Batista, pela celebração (sem a Entrada do Comum dos Santos: a celebração citada vence).
-- --------------------------------------------------------------------------------------------
INSERT INTO musicas (id, titulo, autor_letra, autor_melodia, indicacoes, cifra_chordpro, tom_original, fontes)
VALUES
('a0000000-0000-4000-8000-000000000077', 'Tu és meu Filho, eu hoje te gerei', 'Sl 2', 'Ir. Clara Mendes',
 jsonb_build_array(jsonb_build_object(
   'momentos', '["Entrada"]'::jsonb, 'abrangencia', 'data_especifica', 'tempo_liturgico', NULL,
   'missas', jsonb_build_array((SELECT id FROM missas WHERE chave = 'tempo:natal:noite')),
   'semana_de', NULL, 'semana_ate', NULL)),
$c${soc}
[G]O Senhor me [C]disse: tu és meu [D]Filho,
[Em]eu hoje te ge[C]rei, ale[D]lu[G]ia!
{eoc}$c$,
 'G', '[{"livro":"gradual_romano","parte":"tempo:natal:noite","nome_livro":null,"volume":null}]'),

('a0000000-0000-4000-8000-000000000078', 'Quem tem sede venha a mim', 'Jo 7,37-39', 'Frei Bento Lima',
 jsonb_build_array(jsonb_build_object(
   'momentos', '["Entrada"]'::jsonb, 'abrangencia', 'data_especifica', 'tempo_liturgico', NULL,
   'missas', jsonb_build_array((SELECT id FROM missas WHERE chave = 'tempo:pentecostes:vigilia')),
   'semana_de', NULL, 'semana_ate', NULL)),
$c$[D]Quem tem sede [G]venha a mim e [A]beba,
[D]do seu seio [G]correrão rios de água [A]vi[D]va.$c$,
 'D', '[]');

-- --------------------------------------------------------------------------------------------
-- O ano litúrgico (019): os Salmos do 2º Domingo do Advento, um por ano.
--  · 79: Ano B; 81: Ano A; 80: Ano C, também no 5º Domingo da Quaresma, e (2ª indicação, numa edição
--    abaixo) no 30º Domingo do Tempo Comum, Ano B. No 2º Domingo do Advento, o Montar sugere o ano da
--    próxima vez e mostra só o Salmo dele ("Própria · Ano C"), com "Mais 2 cantos, dos Anos A e B".
--  · 82: Comunhão no Advento ("Um tempo"), só no Ano C: o ano aparece também no "Dia de semana do Advento".
-- --------------------------------------------------------------------------------------------
INSERT INTO musicas (id, titulo, autor_letra, autor_melodia, indicacoes, cifra_chordpro, tom_original, fontes)
VALUES
('a0000000-0000-4000-8000-000000000079', 'Mostrai-nos, ó Senhor, vossa bondade', 'Sl 84', 'Ir. Clara Mendes',
 jsonb_build_array(jsonb_build_object(
   'momentos', '["Salmo"]'::jsonb, 'abrangencia', 'data_especifica', 'tempo_liturgico', NULL,
   'missas', jsonb_build_array((SELECT id FROM missas WHERE chave = 'tempo:advento-2')),
   'semana_de', NULL, 'semana_ate', NULL, 'anos', '["B"]'::jsonb)),
$c${soc}
[D]Mostrai-nos, ó Se[G]nhor, vossa bon[A]dade,
e a [G]vossa salva[A]ção nos conce[D]dei!
{eoc}$c$,
 'D', '[]'),

('a0000000-0000-4000-8000-000000000080', 'Maravilhas fez conosco o Senhor', 'Sl 125', 'Frei Bento Lima',
 jsonb_build_array(jsonb_build_object(
   'momentos', '["Salmo"]'::jsonb, 'abrangencia', 'data_especifica', 'tempo_liturgico', NULL,
   'missas', jsonb_build_array(
     (SELECT id FROM missas WHERE chave = 'tempo:advento-2'),
     (SELECT id FROM missas WHERE chave = 'tempo:quaresma-5')),
   'semana_de', NULL, 'semana_ate', NULL, 'anos', '["C"]'::jsonb)),
$c${soc}
[G]Maravilhas fez co[C]nosco o Se[D]nhor,
[Em]exultemos de ale[C]gri[D]a[G]!
{eoc}$c$,
 'G', '[]'),

('a0000000-0000-4000-8000-000000000081', 'Nos seus dias a justiça florirá', 'Sl 71', 'Pe. Tiago Rocha',
 jsonb_build_array(jsonb_build_object(
   'momentos', '["Salmo"]'::jsonb, 'abrangencia', 'data_especifica', 'tempo_liturgico', NULL,
   'missas', jsonb_build_array((SELECT id FROM missas WHERE chave = 'tempo:advento-2')),
   'semana_de', NULL, 'semana_ate', NULL, 'anos', '["A"]'::jsonb)),
$c${soc}
[A]Nos seus dias a jus[D]tiça flori[E]rá
e grande [D]paz, até que a [E]lua perca o bri[A]lho!
{eoc}$c$,
 'A', '[]'),

('a0000000-0000-4000-8000-000000000082', 'Erguei a cabeça, a libertação se aproxima', 'Lc 21,28', 'Ir. Clara Mendes',
 jsonb_build_array(jsonb_build_object(
   'momentos', '["Comunhão"]'::jsonb, 'abrangencia', 'tempo_liturgico', 'tempo_liturgico', 'Advento',
   'missas', '[]'::jsonb, 'semana_de', NULL, 'semana_ate', NULL, 'anos', '["C"]'::jsonb)),
$c$[Em]Erguei a ca[C]beça, a liberta[D]ção se apro[Em]xima,
[C]vigiai e o[D]rai em todo [Em]tempo.$c$,
 'Em', '[]');

-- A 2ª indicação da 80, numa edição (o histórico: "Salmo · 30º Domingo do Tempo Comum · Só no Ano B").
UPDATE musicas
   SET indicacoes = indicacoes || jsonb_build_array(jsonb_build_object(
         'momentos', '["Salmo"]'::jsonb, 'abrangencia', 'data_especifica', 'tempo_liturgico', NULL,
         'missas', jsonb_build_array((SELECT id FROM missas WHERE chave = 'tempo:comum-30')),
         'semana_de', NULL, 'semana_ate', NULL, 'anos', '["B"]'::jsonb))
 WHERE id = 'a0000000-0000-4000-8000-000000000080';

-- --------------------------------------------------------------------------------------------
-- O versículo da Aclamação (020). As Aclamações com "O versículo muda com a missa" (versiculo_da_missa):
--  · 21 (o Aleluia festivo, nos repertórios: marcado pelo Edu, no histórico abaixo) e 20 (o da Quaresma),
--    só com o refrão;
--  · 84: só a letra, sem acordes (o versículo sai sem acordes, e o aviso "Pôr os acordes" não aparece).
-- A 83 é como o "Aleluia Festival" da produção: o versículo da Imaculada dentro da letra, depois do refrão.
-- Na edição, "O versículo muda com a missa" (desmarcado) e o "Separar": "É o da Imaculada Conceição".
-- Os versículos e os acordes vêm depois do histórico, cada um com quem o escreveu.
-- --------------------------------------------------------------------------------------------
INSERT INTO musicas (id, titulo, autor_letra, autor_melodia, indicacoes, cifra_chordpro, tom_original, fontes, versiculo_da_missa)
VALUES
('a0000000-0000-4000-8000-000000000083', 'Aleluia da festa (com o versículo na letra)', NULL, 'Frei Bento Lima',
 jsonb_build_array(jsonb_build_object(
   'momentos', '["Aclamação"]'::jsonb, 'abrangencia', 'todas', 'tempo_liturgico', NULL,
   'missas', '[]'::jsonb, 'semana_de', NULL, 'semana_ate', NULL)),
$c${soc}
[D]Ale[A]luia, ale[Bm]luia, ale[G]luia, ale[A]lu[D]ia!
{eoc}
[D]Alegra-te, Ma[G]ria, cheia de [A]graça:
o Se[G]nhor está con[A]ti[D]go!$c$,
 'D', '[]', false),

('a0000000-0000-4000-8000-000000000084', 'Aleluia do povo (só a letra)', NULL, 'Comunidade São José',
 jsonb_build_array(jsonb_build_object(
   'momentos', '["Aclamação"]'::jsonb, 'abrangencia', 'todas', 'tempo_liturgico', NULL,
   'missas', '[]'::jsonb, 'semana_de', NULL, 'semana_ate', NULL)),
$c${soc}
Aleluia, aleluia, aleluia!
Aleluia, aleluia, aleluia!
{eoc}$c$,
 NULL, '[]', true);

-- A 20 já existia: marcada como se fosse no cadastro (sem o registro da edição).
UPDATE musicas SET versiculo_da_missa = true WHERE id = 'a0000000-0000-4000-8000-000000000020';
DELETE FROM musicas_historico
 WHERE operacao = 'editou' AND alteracoes ? 'versiculo_da_missa'
   AND musica_id = 'a0000000-0000-4000-8000-000000000020';

-- O app antigo grava só as colunas de antes; o trigger monta a indicação (com a ficha da fonte).
INSERT INTO musicas (id, titulo, autor_letra, momentos, abrangencia, missa_id, cifra_chordpro, tom_original, fontes)
VALUES ('a0000000-0000-4000-8000-000000000074', 'Bem-aventurados os mansos (app antigo, com fonte)',
 'Pe. Tiago Rocha', '{Comunhão}', 'data_especifica', (SELECT id FROM missas WHERE chave = 'santo:11-01'),
$c$[E]Bem-aventurados os [A]mansos,
[B]porque possui[E]rão a terra.$c$,
 'E', '[{"livro":"gradual_simples","parte":"gs:comum-santos","nome_livro":null,"volume":null}]');

-- O cadastro antigo (música 59) grava o enum; o trigger preenche `momentos`. Sem login na sessão:
-- no histórico, quem editou é o "Sistema".
SELECT set_config('request.jwt.claims', '', false);
UPDATE musicas SET momento = 'Ação de Graças', momentos = '{}'
 WHERE id = 'a0000000-0000-4000-8000-000000000059';

-- Observações (015), como se viessem do cadastro (o registro da edição sai logo abaixo):
--  · 02: com quebra de linha (Advento, semanas 1 e 2; no Montar, com a da 01 no 1º Domingo);
--  · 04: a de 300 caracteres, o limite (4º Domingo do Advento, Comunhão).
-- A 01 ganha a sua numa edição do Edu (o histórico mostra "Observação").
UPDATE musicas
   SET observacao = E'Mais indicada nos domingos em que o Evangelho fala de João Batista.\nNo Final, só se a Entrada não for esta mesma música.'
 WHERE id = 'a0000000-0000-4000-8000-000000000002';
UPDATE musicas
   SET observacao = 'Própria do 4º Domingo do Advento, quando a liturgia já se volta para o Natal: a segunda dimensão do Advento, de 17 a 24 de dezembro. Serve também nos dias de semana desse período. Antes do dia 17, prefira as músicas da primeira dimensão, a espera da vinda gloriosa do Senhor, Juiz, no fim dos tempos.'
 WHERE id = 'a0000000-0000-4000-8000-000000000004';
DELETE FROM musicas_historico WHERE operacao = 'editou' AND alteracoes ? 'observacao';

-- --------------------------------------------------------------------------------------------
-- Histórico das músicas (migração 012). Quem edita é o "login" da sessão; depois de cada edição,
-- a data do registro recua para o dia do caso.
--  · todas: cadastradas pela Ana há 60 dias;
--  · 01: o Edu muda o autor da melodia; a Ana põe uma fonte e troca um acorde da cifra;
--  · 02: a Edite (hoje inativa) muda as semanas; o Edu as volta e põe o link do YouTube;
--  · 50: o Edu põe mais um momento da paróquia;
--  · 71: o Edu põe a 2ª indicação (Ofertório em São João Batista);
--  · 01 (de novo): o Edu põe a observação (015);
--  · 59: cadastro de antes do histórico (sem registro) e editada pelo "Sistema";
--  · 03: de antes do histórico e nunca editada (sem registro nenhum);
--  · 99: cadastrada e editada pelo Edu e excluída pela Ana (só no banco: a tela não a mostra).
-- --------------------------------------------------------------------------------------------
UPDATE musicas_historico SET em = now() - interval '60 days' WHERE operacao = 'criou';
UPDATE musicas_historico SET em = now() - interval '30 days'
 WHERE musica_id = 'a0000000-0000-4000-8000-000000000059' AND operacao = 'editou';
DELETE FROM musicas_historico
 WHERE musica_id = 'a0000000-0000-4000-8000-000000000003'
    OR (musica_id = 'a0000000-0000-4000-8000-000000000059' AND operacao = 'criou');

-- Edite (hoje inativa), há 45 dias.
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000005","role":"authenticated"}', false);
UPDATE musicas SET semana_ate = 3 WHERE id = 'a0000000-0000-4000-8000-000000000002';
UPDATE musicas_historico SET em = now() - interval '45 days' WHERE id = (SELECT max(id) FROM musicas_historico);

-- Edu Editor, há 20, 15, 14, 8 e 5 dias.
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated"}', false);
UPDATE musicas SET autor_melodia = 'Pe. Tiago Rocha, SJ' WHERE id = 'a0000000-0000-4000-8000-000000000001';
UPDATE musicas_historico SET em = now() - interval '20 days' WHERE id = (SELECT max(id) FROM musicas_historico);
UPDATE musicas SET semana_ate = 2, youtube_url = 'https://www.youtube.com/watch?v=teste000002'
 WHERE id = 'a0000000-0000-4000-8000-000000000002';
UPDATE musicas_historico SET em = now() - interval '20 days' + interval '3 minutes'
 WHERE id = (SELECT max(id) FROM musicas_historico);
INSERT INTO musicas (id, titulo, momentos, abrangencia)
VALUES ('a0000000-0000-4000-8000-000000000099', 'Canto de teste (excluído)', '{Entrada}', 'todas');
UPDATE musicas_historico SET em = now() - interval '15 days' WHERE id = (SELECT max(id) FROM musicas_historico);
UPDATE musicas SET abrangencia = 'tempo_liturgico', tempo_liturgico = 'Quaresma'
 WHERE id = 'a0000000-0000-4000-8000-000000000099';
UPDATE musicas_historico SET em = now() - interval '14 days' WHERE id = (SELECT max(id) FROM musicas_historico);
UPDATE musicas
   SET momentos = '{p:b0000000-0000-4000-8000-000000000001,p:b0000000-0000-4000-8000-000000000002,Final}'
 WHERE id = 'a0000000-0000-4000-8000-000000000050';
UPDATE musicas_historico SET em = now() - interval '8 days' WHERE id = (SELECT max(id) FROM musicas_historico);
UPDATE musicas
   SET indicacoes = indicacoes || jsonb_build_array(jsonb_build_object(
         'momentos', '["Ofertório"]'::jsonb, 'abrangencia', 'data_especifica', 'tempo_liturgico', NULL,
         'missas', jsonb_build_array((SELECT id FROM missas WHERE chave = 'santo:06-24')),
         'semana_de', NULL, 'semana_ate', NULL))
 WHERE id = 'a0000000-0000-4000-8000-000000000071';
UPDATE musicas_historico SET em = now() - interval '5 days' WHERE id = (SELECT max(id) FROM musicas_historico);

-- Ana Admin, há 3 e 2 dias.
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}', false);
DELETE FROM musicas WHERE id = 'a0000000-0000-4000-8000-000000000099';
UPDATE musicas_historico SET em = now() - interval '3 days' WHERE id = (SELECT max(id) FROM musicas_historico);
UPDATE musicas
   SET fontes = fontes || '[{"livro":"gradual_simples","parte":"gs:advento-1","nome_livro":null,"volume":null}]',
       cifra_chordpro = replace(cifra_chordpro, 'des[A]pontar', 'des[A7]pontar')
 WHERE id = 'a0000000-0000-4000-8000-000000000001';
UPDATE musicas_historico SET em = now() - interval '2 days' WHERE id = (SELECT max(id) FROM musicas_historico);

-- Edu Editor, há 1 dia: a observação da 01 (015).
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated"}', false);
UPDATE musicas
   SET observacao = 'Esta música pode ser usada até o dia 16 de dezembro, quando se encerra a primeira dimensão do Advento.'
 WHERE id = 'a0000000-0000-4000-8000-000000000001';
UPDATE musicas_historico SET em = now() - interval '1 day' WHERE id = (SELECT max(id) FROM musicas_historico);

-- Edu Editor, há 12 horas: o Aleluia festivo (21) passa a ter o versículo de cada missa (020).
UPDATE musicas SET versiculo_da_missa = true WHERE id = 'a0000000-0000-4000-8000-000000000021';
UPDATE musicas_historico SET em = now() - interval '12 hours' WHERE id = (SELECT max(id) FROM musicas_historico);

-- --------------------------------------------------------------------------------------------
-- Os versículos da Aclamação (020), com as palavras do teste (não as do Lecionário). Quem escreveu é o
-- "login" da sessão (o trigger o grava); sem login, como o SQL do script da API (origem 'api').
--  · Missas em que o versículo é da missa (da_missa): a Imaculada e a Missa da Noite do Natal (todos os
--    anos); o 2º Domingo do Advento no Ano A (o do salvo "Advento II — Matriz") e no Ano C (o que o Montar
--    sugere: "Este salvo é do Ano A" troca o versículo). O 1º Domingo do Advento fica sem: "Escrever o
--    versículo". A Imaculada tem os acordes da 21 (o Edu os pôs); o Advento II, não: "Pôr os acordes".
--  · O Casamento (o versículo muda a cada celebração): dois "Já usados nesta missa", um da Lia (leitora:
--    ela corrige o dela e os acordes que pôs, não o do Edu) e um do Edu; o salvo "Casamento — Ana e Pedro"
--    usa o da Lia, com os acordes da 21.
-- --------------------------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '', false);
INSERT INTO versiculos (id, missa_id, ano_liturgico, texto, referencia, da_missa, origem) VALUES
  ('f0000000-0000-4000-8000-000000000001', (SELECT id FROM missas WHERE chave = 'santo:12-08'), NULL,
   'Alegra-te, Maria, cheia de graça: o Senhor está contigo!', 'Lc 1,28', true, 'api'),
  ('f0000000-0000-4000-8000-000000000002', (SELECT id FROM missas WHERE chave = 'tempo:natal:noite'), NULL,
   'Trago uma boa notícia, uma grande alegria: hoje nasceu para vós o Salvador, o Cristo Senhor.', 'Lc 2,10-11', true, 'api'),
  ('f0000000-0000-4000-8000-000000000003', (SELECT id FROM missas WHERE chave = 'tempo:advento-2'), 'A',
   'Preparai o caminho do Senhor, endireitai as suas veredas: todos verão a salvação de Deus.', 'Lc 3,4.6', true, 'api');

-- Ana Admin escreveu o do Ano C do 2º Domingo do Advento, no Montar.
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}', false);
INSERT INTO versiculos (id, missa_id, ano_liturgico, texto, referencia, da_missa) VALUES
  ('f0000000-0000-4000-8000-000000000004', (SELECT id FROM missas WHERE chave = 'tempo:advento-2'), 'C',
   'Abri caminho para o Senhor e aplainai as suas estradas: toda criatura verá a salvação de Deus.', 'Lc 3,4.6', true);

-- Lia Leitora: o versículo de um casamento e os acordes da 21 nele.
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000003","role":"authenticated"}', false);
INSERT INTO versiculos (id, missa_id, ano_liturgico, texto, referencia, da_missa) VALUES
  ('f0000000-0000-4000-8000-000000000005', (SELECT id FROM missas WHERE chave = 'sacramento:casamento'), NULL,
   'Quem ama nasceu de Deus e conhece a Deus, porque Deus é amor.', '1Jo 4,7-8', false);
INSERT INTO cifras_do_versiculo (musica_id, versiculo_id, cifra) VALUES
  ('a0000000-0000-4000-8000-000000000021', 'f0000000-0000-4000-8000-000000000005',
$c$[G]Quem ama nasceu de [C]Deus
e co[D]nhece a [G]Deus,
porque [C]Deus é a[D]mo[G]r.$c$);

-- Edu Editor: o de outro casamento e os acordes da 21 na Imaculada.
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated"}', false);
INSERT INTO versiculos (id, missa_id, ano_liturgico, texto, referencia, da_missa) VALUES
  ('f0000000-0000-4000-8000-000000000006', (SELECT id FROM missas WHERE chave = 'sacramento:casamento'), NULL,
   'Amai-vos uns aos outros, como eu vos amei: este é o meu mandamento.', 'Jo 15,12', false);
INSERT INTO cifras_do_versiculo (musica_id, versiculo_id, cifra) VALUES
  ('a0000000-0000-4000-8000-000000000021', 'f0000000-0000-4000-8000-000000000001',
$c$[G]Alegra-te, Ma[C]ria, cheia de [D]graça:
o Se[C]nhor está con[D]ti[G]go!$c$);

-- A sessão volta a ficar sem login.
SELECT set_config('request.jwt.claims', '', false);

-- --------------------------------------------------------------------------------------------
-- Repertórios salvos
-- --------------------------------------------------------------------------------------------
INSERT INTO repertorios (id, nome, missa_id, tipo_exportacao, tipo_missa, created_at) VALUES
  ('c0000000-0000-4000-8000-000000000001', '1º Domingo do Advento — completo',
   (SELECT id FROM missas WHERE chave = 'tempo:advento-1'), 'cifra', 'dominical', now() - interval '20 days'),
  ('c0000000-0000-4000-8000-000000000002', '3º Domingo do Advento — Gaudete (com Glória)',
   (SELECT id FROM missas WHERE chave = 'tempo:advento-3'), 'cifra', 'dominical', now() - interval '12 days'),
  ('c0000000-0000-4000-8000-000000000003', '3º Domingo do Advento — missa das crianças',
   (SELECT id FROM missas WHERE chave = 'tempo:advento-3'), 'partitura', 'livre', now() - interval '11 days'),
  ('c0000000-0000-4000-8000-000000000004', 'Santo André (dia de semana)',
   (SELECT id FROM missas WHERE chave = 'santo:11-30'), 'cifra', 'ferial', now() - interval '3 days'),
  ('c0000000-0000-4000-8000-000000000005', 'Imaculada Conceição — partituras',
   (SELECT id FROM missas WHERE chave = 'santo:12-08'), 'partitura', 'dominical', now() - interval '1 day'),
  ('c0000000-0000-4000-8000-000000000006', 'Casamento — Ana e Pedro',
   (SELECT id FROM missas WHERE chave = 'sacramento:casamento'), 'cifra', 'livre', now() - interval '40 days'),
  ('c0000000-0000-4000-8000-000000000007', '3º Domingo da Quaresma (com avisos)',
   (SELECT id FROM missas WHERE chave = 'tempo:quaresma-3'), 'cifra', 'dominical', now() - interval '250 days'),
  ('c0000000-0000-4000-8000-000000000008', 'Repertório do app antigo (sem tipo, momento e posição)',
   (SELECT id FROM missas WHERE chave = 'tempo:comum-15'), 'cifra', NULL, now() - interval '400 days'),
  ('c0000000-0000-4000-8000-000000000009', 'Cristo Rei — vazio',
   (SELECT id FROM missas WHERE chave = 'tempo:cristo-rei'), 'cifra', 'dominical', now() - interval '9 days'),
  ('c0000000-0000-4000-8000-000000000010', 'Domingo de Páscoa (com Sequência)',
   (SELECT id FROM missas WHERE chave = 'tempo:pascoa'), 'cifra', 'dominical', now() - interval '230 days'),
  ('c0000000-0000-4000-8000-000000000011', 'Festa da Padroeira',
   'e0000000-0000-4000-8000-000000000001', 'cifra', 'livre', now() - interval '60 days');

-- O do ano passado: salvo no sábado antes do 2º Domingo do Advento de 2025, que foi no Ano A (019).
INSERT INTO repertorios (id, nome, missa_id, tipo_exportacao, tipo_missa, ano_liturgico, created_at, updated_at) VALUES
  ('c0000000-0000-4000-8000-000000000012', 'Advento II — Matriz',
   (SELECT id FROM missas WHERE chave = 'tempo:advento-2'), 'cifra', 'dominical', 'A',
   '2025-12-06 15:00-03', '2025-12-06 15:00-03');

-- Repertórios do tempo (016): de um tempo inteiro, sem missa nem tipo de missa.
INSERT INTO repertorios (id, nome, missa_id, tempo, tipo_exportacao, tipo_missa, created_at) VALUES
  ('c0000000-0000-4000-8000-000000000013', 'Tempo do Advento', NULL, 'Advento', 'letra', NULL, now() - interval '2 days'),
  ('c0000000-0000-4000-8000-000000000014', 'Quaresma — coral', NULL, 'Quaresma', 'partitura', NULL, now() - interval '270 days');

INSERT INTO repertorio_musicas (repertorio_id, musica_id, posicao, momento, tipo_exportacao, tom) VALUES
  -- 1º Domingo do Advento: todos os momentos, dois cantos na comunhão, momento da paróquia,
  -- tom trocado, música só com YouTube e sem nada para imprimir, partitura no final.
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',  1, 'Entrada', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000006',  2, 'Acendimento da coroa do Advento', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000007',  3, 'Ato Penitencial', 'cifra', 'Em'),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000043',  4, 'Kyrie', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000053',  5, 'Salmo', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000021',  6, 'Aclamação', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000008',  7, 'Ofertório', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000041',  8, 'Santo', 'cifra', 'A'),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000042',  9, 'Cordeiro', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000047', 10, 'Comunhão', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000069', 11, 'Comunhão', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 12, 'Final', 'partitura', NULL),
  -- Gaudete: Glória num domingo do Advento (aviso) e a mesma música na entrada e no final.
  ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000003', 1, 'Entrada', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000045', 2, 'Ato Penitencial', 'cifra', 'D'),
  ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000012', 3, 'Glória', 'cifra', 'C'),
  ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000046', 4, 'Ofertório', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000003', 5, 'Final', 'cifra', 'G'),
  -- Missa das crianças: livre, em partitura (as músicas sem partitura ficam de fora do PDF).
  ('c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000005', 1, 'Entrada', 'partitura', NULL),
  ('c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000044', 2, 'Kyrie', 'partitura', NULL),
  ('c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000051', 3, 'Coroação de Nossa Senhora', 'partitura', NULL),
  -- Santo André, ferial.
  ('c0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000010', 1, 'Entrada', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000019', 2, 'Ato Penitencial', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000047', 3, 'Comunhão', 'cifra', 'C'),
  ('c0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000010', 4, 'Final', 'cifra', 'G'),
  -- Imaculada: partituras e uma cifra em PDF.
  ('c0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000009', 1, 'Entrada', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000044', 2, 'Kyrie', 'partitura', NULL),
  ('c0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000061', 3, 'Comunhão', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000051', 4, 'Final', 'partitura', NULL),
  -- Casamento: momentos inventados por quem montou; a Aclamação com o versículo desta celebração (020).
  ('c0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000062', 1, 'Entrada da noiva', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000021', 2, 'Aclamação', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000046', 3, 'Ofertório', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000070', 4, 'Assinatura do livro', 'cifra', 'D'),
  ('c0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000049', 5, 'Saída dos noivos', 'cifra', NULL),
  -- Quaresma: Glória (aviso) e Aleluia na aclamação (aviso).
  ('c0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000018', 1, 'Entrada', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000054', 2, 'Glória', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000021', 3, 'Aclamação', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000022', 4, 'Comunhão', 'cifra', 'G'),
  -- App antigo: sem momento, posição e tom.
  ('c0000000-0000-4000-8000-000000000008', 'a0000000-0000-4000-8000-000000000033', NULL, NULL, 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000008', 'a0000000-0000-4000-8000-000000000036', NULL, NULL, 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000008', 'a0000000-0000-4000-8000-000000000041', NULL, NULL, 'cifra', NULL),
  -- Páscoa: Sequência (cifra e partitura em PDF) e o PDF que sumiu.
  ('c0000000-0000-4000-8000-000000000010', 'a0000000-0000-4000-8000-000000000027', 1, 'Entrada', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000010', 'a0000000-0000-4000-8000-000000000012', 2, 'Glória', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000010', 'a0000000-0000-4000-8000-000000000028', 3, 'Sequência', 'partitura', NULL),
  ('c0000000-0000-4000-8000-000000000010', 'a0000000-0000-4000-8000-000000000021', 4, 'Aclamação', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000010', 'a0000000-0000-4000-8000-000000000058', 5, 'Comunhão', 'cifra', NULL),
  -- Padroeira (missa criada à mão).
  ('c0000000-0000-4000-8000-000000000011', 'a0000000-0000-4000-8000-000000000065', 1, 'Entrada', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000011', 'a0000000-0000-4000-8000-000000000057', 2, 'Comunhão', 'cifra', 'D'),
  ('c0000000-0000-4000-8000-000000000011', 'a0000000-0000-4000-8000-000000000050', 3, 'Homenagem às mães', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000011', 'a0000000-0000-4000-8000-000000000065', 4, 'Final', 'cifra', NULL),
  -- Advento II de 2025: o "Semeador da Palavra" (Tempo Comum) não serve no Advento; o Salmo do Ano A (019);
  -- tons trocados, o Kyrie em partitura e a mesma música na entrada e no final.
  ('c0000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000002',  1, 'Entrada', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000007',  2, 'Ato Penitencial', 'cifra', 'Em'),
  ('c0000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000044',  3, 'Kyrie', 'partitura', NULL),
  ('c0000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000081',  4, 'Salmo', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000021',  5, 'Aclamação', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000036',  6, 'Ofertório', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000041',  7, 'Santo', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000042',  8, 'Cordeiro', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000069',  9, 'Comunhão', 'cifra', NULL),
  ('c0000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000002', 10, 'Final', 'cifra', 'A'),
  -- Tempo do Advento: em letra, com o Ordinário e a Aclamação, um momento da paróquia, dois Kyries,
  -- cantos só em partitura (saem com ela), um só com YouTube (só o título), um só com a letra e a
  -- mesma música na entrada e no final.
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000002',  1, 'Entrada', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000005',  2, 'Entrada', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000006',  3, 'Acendimento da coroa do Advento', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000007',  4, 'Ato Penitencial', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000043',  5, 'Kyrie', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000044',  6, 'Kyrie', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000012',  7, 'Glória', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000021',  8, 'Aclamação', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000046',  9, 'Ofertório', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000052', 10, 'Ofertório', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000008', 11, 'Ofertório', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000041', 12, 'Santo', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000042', 13, 'Cordeiro', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000047', 14, 'Comunhão', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000075', 15, 'Comunhão', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000048', 16, 'Pós-comunhão', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000049', 17, 'Final', 'letra', NULL),
  ('c0000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000002', 18, 'Final', 'letra', NULL),
  -- Quaresma — coral: em partitura (os que não a têm saem com a cifra), um com o tom trocado.
  ('c0000000-0000-4000-8000-000000000014', 'a0000000-0000-4000-8000-000000000019', 1, 'Ato Penitencial', 'partitura', NULL),
  ('c0000000-0000-4000-8000-000000000014', 'a0000000-0000-4000-8000-000000000020', 2, 'Aclamação', 'partitura', NULL),
  ('c0000000-0000-4000-8000-000000000014', 'a0000000-0000-4000-8000-000000000047', 3, 'Comunhão', 'partitura', 'D'),
  ('c0000000-0000-4000-8000-000000000014', 'a0000000-0000-4000-8000-000000000049', 4, 'Final', 'partitura', NULL);

-- O versículo do Casamento — Ana e Pedro (020): o da Lia, com os acordes da 21.
UPDATE repertorios SET versiculo_id = 'f0000000-0000-4000-8000-000000000005'
 WHERE id = 'c0000000-0000-4000-8000-000000000006';

-- As anotações dos cantos (021), no "Advento II — Matriz": a mesma música com uma em cada momento (entrada e final),
-- na partitura em PDF, a de 120 caracteres e um canto sem ela.
UPDATE repertorio_musicas SET anotacao = v.anotacao
  FROM (VALUES
    (1, 'Capotraste na 3ª casa'),
    (3, 'Só o órgão na introdução'),
    (6, 'Começar só com voz e violão; o teclado entra no refrão, e o último refrão se repete duas vezes, bem devagar, até o fim.'),
    (10, 'Só as estrofes 1 e 3')
  ) AS v(posicao, anotacao)
 WHERE repertorio_id = 'c0000000-0000-4000-8000-000000000012' AND repertorio_musicas.posicao = v.posicao;

-- De quem é cada um e quem o vê (023). Sem login na sessão, o dono viria nulo.
UPDATE repertorios SET dono = ('d0000000-0000-4000-8000-00000000000' || v.dono)::uuid, para_todos = v.para_todos
  FROM (VALUES
    ( 1, 1, true),   -- Ana Admin
    ( 2, 2, true),   -- Edu Editor
    ( 3, 3, true),   -- Lia Leitora
    ( 4, 2, false),
    ( 5, 1, false),
    ( 6, 3, false),
    ( 7, 2, false),
    ( 8, 1, true),
    ( 9, 1, true),
    (10, 5, true),   -- Edite, hoje desativada
    (11, 7, true),   -- Maria Aparecida (nome longo)
    (12, 1, false),
    (13, 2, false),
    (14, 6, true)    -- a conta sem nome
  ) AS v(repertorio, dono, para_todos)
 WHERE repertorios.id = ('c0000000-0000-4000-8000-0000000000' || lpad(v.repertorio::text, 2, '0'))::uuid;

-- Com quem foi compartilhado: `visto` nulo = ainda não abriu ("Novo"); visto antes do último aviso = "Alterado".
INSERT INTO repertorio_pessoas (repertorio_id, pessoa_id, criado_em, avisado_em, visto_em, recado)
SELECT ('c0000000-0000-4000-8000-0000000000' || lpad(v.repertorio::text, 2, '0'))::uuid,
       ('d0000000-0000-4000-8000-00000000000' || v.pessoa)::uuid,
       now() - v.compartilhado, now() - v.avisado, now() - v.visto, v.recado
  FROM (VALUES
    ( 4, 3, interval '3 days',  interval '3 days',  NULL::interval,      'É para a missa de quinta. O ensaio é às 19h.'),
    ( 4, 1, interval '3 days',  interval '3 days',  interval '2 days',   'É para a missa de quinta. O ensaio é às 19h.'),
    ( 5, 2, interval '5 hours', interval '5 hours', NULL,                NULL),
    (12, 2, interval '20 days', interval '1 day',   interval '19 days',  'Troquei o canto final'),
    (12, 3, interval '20 days', interval '20 days', interval '20 days' - interval '1 hour', NULL),
    (13, 1, interval '1 day',   interval '1 day',   NULL,                'Veja se falta alguma coisa para o coral, por favor. Ainda dá tempo de mudar os cantos da comunhão antes do sábado.')
  ) AS v(repertorio, pessoa, compartilhado, avisado, visto, recado);
