# Melhorias visuais — plano

**Spec:** `docs/superpowers/specs/2026-12-31-melhorias-visuais-design.md`. Ramo `redesenho`; publicar só com o ok.

## Regras gerais
Dados fictícios nos testes; maiúscula só na 1ª letra; ≥ 44 px de toque; axe e letra 125% sem rolagem lateral.

## Tarefas
1. **Caixas** — `Carrossel` com `items-stretch` (slides com a altura da linha); `Caixa` sem `truncate` no título;
   `Bloco` com valor em `@container` (letra encolhe); espaços (`gap-4`, `mt-2`). e2e: caixas da linha com a mesma altura.
2. **Análise rápida** — `src/domain/columnTones.ts` `columnTones(cols, average)` → tom por mês + `maxCents`
   (unit). `ColumnChart` ganha `max` (linha laranja) e `legend`. `FitList` (mede e mostra 3–6 linhas, resto em
   "+N"). `vsPill` com valor ("+12% · R$ X acima"). e2e: as 4 caixas com a mesma altura no computador.
3. **Topo** — `TopoInicio` novo (céu, clima com condição, controles com nomes, 4 números de `useHomeMoney`
   + `useAnalise`). `src/domain/vsText.ts` se precisar.
4. **Lançamentos** — `src/domain/installmentView.ts`: `installmentInfo(tx, chains)` (faltam, termina, total,
   última), `installmentSummary(rows)` (falta pagar, por mês, terminam no mês); `src/domain/cleanName.ts`
   `cleanName(desc)` → `{ name, city }`. Lista com selo/total/tipo; filtro `?parcelados=1`; Sheet da compra;
   aviso `installment_end` em `notices.ts` (unit).
5. **Ideia 7** — migração `category_rules.kind` (check nos kinds, nulo = só categoria); `applyRules` devolve kind;
   `plan`/Conferir usam; Regras mostra a coluna Tipo; teste db.
6. **Maiúsculas** — revisar strings de `src/` que começam com minúscula na interface; atualizar testes.
7. **Verificação** — unit, db, lint, tipos, e2e + axe + fase14; telas reais (dados fictícios); CLAUDE.md.
