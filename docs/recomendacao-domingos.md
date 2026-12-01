# Recomendação de Domingos por Missa (Gradual Simples)

## Contexto

No Gradual Simples, tempos litúrgicos como o Tempo Comum possuem múltiplas missas (ex: Missa I a VIII). As músicas de cada missa podem ser usadas durante todo o tempo litúrgico, mas há uma **faixa de domingos recomendada** para cada uma.

Exemplo — Tempo Comum:
- Missa I → recomendada entre o 2º e 5º domingo
- Missa II → recomendada entre o 6º e 9º domingo
- ...até Missa VIII

## Proposta: Campos na tabela `missas`

Adicionar `domingo_inicio` e `domingo_fim` (INTEGER, nullable) na tabela `missas`.

### Migration SQL

```sql
ALTER TABLE missas
  ADD COLUMN domingo_inicio INTEGER NULL,
  ADD COLUMN domingo_fim INTEGER NULL;

ALTER TABLE missas ADD CONSTRAINT chk_domingos CHECK (
  (domingo_inicio IS NULL AND domingo_fim IS NULL) OR
  (domingo_inicio IS NOT NULL AND domingo_fim IS NOT NULL AND domingo_inicio <= domingo_fim)
);
```

Missas sem essa lógica (Natal, festas) ficam com ambos NULL.

## Opções de UI

### Opção A — Informativa (simples)
- Fluxo continua igual (selecionar tempo → missa)
- No select de Missa, mostrar a faixa: "Missa I (domingos 2–5)"
- Usuário escolhe sabendo qual é a recomendada

### Opção B — Smart Select (elaborada)
- Após selecionar o tempo litúrgico, campo extra: "Qual domingo?"
- Sistema pré-seleciona a Missa recomendada para aquele domingo
- Usuário pode sobrescrever

### Possível combinar A + B

## Vantagens
- Zero impacto nas músicas (não altera cadastro de música)
- Dados no lugar certo (recomendação é da Missa, não da música)
- Simples de popular (um UPDATE por Missa)
- Flexível (funciona para qualquer tempo litúrgico)

## Status

**Substituída** pela solução do Cantate, implementada nas migrações 009 e 010:

- A recomendação ficou na **música**, não na missa: `musicas.semana_de`/`semana_ate` (só na abrangência
  "tempo litúrgico"). Escolher a fonte "Gradual Simples · Tempo Comum, Missa II" no cadastro preenche o
  Tempo Comum, mais indicada da 5ª à 8ª semana (divisão em `lib/fontes.ts`, `SEMANAS_DO_TEMPO_COMUM`).
- Na tela inicial continua Tempo → Missa (sem data). Ao escolher um domingo, a semana vem do número dele
  (15º Domingo do Tempo Comum → semana 15) e as músicas indicadas para ela aparecem primeiro, com a
  etiqueta "Indicada nesta semana". As outras músicas do tempo continuam na lista.
