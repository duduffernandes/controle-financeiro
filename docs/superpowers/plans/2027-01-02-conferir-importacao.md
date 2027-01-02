# Conferir da importação em seções — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline, sem subagentes — pedido do Eduardo). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Conferir em 3 seções (Dúvidas, Novos, Já no app), manual reconhecido atualizado pelo arquivo, e toda importação registrada com resumo.

**Architecture:** Classificação pura (`dedupe.ts` estendido + `importSections.ts`) decide a seção e o caso de cada linha; `plan.ts` transforma as decisões em inserts/updates/deletes + registro de "antes" (`changes`); `useRunImport` grava tudo num lote que nunca é apagado e `useUndoImport` volta as mudanças antes de apagar o lote. A tela só apresenta.

**Tech Stack:** React 19, TS estrito (`exactOptionalPropertyTypes`), Vitest, Playwright, Supabase (migração só em `financas`).

**Spec:** `docs/superpowers/specs/2027-01-02-conferir-importacao-design.md` (telas em `docs/superpowers/specs/telas-importacao/`).

## Global Constraints

- Sem dados reais em código, testes, docs ou commits; fixtures fictícias (`src/import/fixtures.ts`). Grep de dados reais = 0 antes de publicar.
- Migração nova em `supabase/migrations/20270102000001_importacao_historico.sql`, só schema `financas`; nunca editar migração aplicada. Produção só depois do ok do Eduardo (conector, projeto `kdszlvnhpiwwztmgraoc`).
- Arquivo nunca é guardado; só `file_name` (≤ 120) vai ao banco.
- Dinheiro em centavos inteiros; datas ISO; textos pt-BR, só 1ª letra maiúscula; cor nunca sozinha (ícone + texto); toque ≥ 44 px.
- Linha "Já no app" NUNCA gera insert (teste garante).
- Lançamento manual ligado NÃO recebe `import_batch_id` (o lote apaga em cascata: desfazer apagaria o lançamento da pessoa). As mudanças dele vão em `changes`.
- Do arquivo no ligado: data, valor (`amount_cents`), parcela, `invoice_due`, `original_description`, `fingerprint`, `external_id`. Fica o da pessoa: `description`, `category_id` (se nula, a sugerida), `scope`, `person_id`/`person_cents`, `notes`.
- Limites: valor mudou = |Δ| ≤ max(5% do valor, 200 centavos); estorno = últimos 90 dias; manual pelo total = |manual − parcela × total| ≤ 5 × total centavos; lançado à mão (todos os modos) = até 2 meses (60 dias). Todos vêm de `importSettings` (Task 1b), com esses valores como padrão.
- "Sumiu do arquivo": "Manter" é o botão em destaque.
- Tela nova/aba entra em `PAGES` (axe) e no `fase14` (letra Maior). Nada de classe `grow` do Tailwind; nada de `rise`/transition de cor no que aparece ao abrir.

## Review Focus

1. Desfazer uma importação que ligou um manual, atualizou valor e apagou "sumiu": o manual volta como era (não some), o valor volta, o apagado volta. → teste em Task 4.
2. Duas compras iguais no arquivo com uma já no app: a 2ª fica em Novos (não some em Já no app). → teste em Task 2.
3. Arquivo sem nada novo: botão "Registrar conferência" grava o lote com `new_count 0`, e ele aparece no histórico e deixa o cartão "Em dia". → e2e Task 7.
4. Dúvida "Decidir depois": a linha não entra e `pending_count` conta 1; reabrir o mesmo arquivo volta a mostrar a dúvida. → teste Task 3 + e2e Task 7.
5. Lançamento da Casa ligado: continua em `household_expenses` com o valor novo (trigger). → teste em `tests/db` Task 1.

---

### Task 1: Banco — histórico completo do lote

**Files:**
- Create: `supabase/migrations/20270102000001_importacao_historico.sql`
- Modify: `src/data/finance.ts` (`batchSchema`, `useImportBatches` select), `src/backup/format.ts` (colunas de `import_batches`)
- Test: `tests/db/importacao-historico.test.ts`

**Interfaces:**
- Produces: colunas `file_name text check (length ≤ 120)`, `new_count`, `existing_count`, `changed_count`, `doubt_count`, `pending_count` (`int not null default 0 check ≥ 0`), `changes jsonb not null default '[]' check (jsonb_typeof = 'array' and jsonb_array_length ≤ 2000)`. `format` continua com o check atual. `ImportBatch` ganha esses campos (menos `changes`, lido só pelo desfazer).

- [ ] **Step 1:** Teste de banco: dono insere lote com `new_count 0` e lê; outro membro não lê; `changes` com 2001 itens é recusado; lançamento da Casa com `amount_cents` atualizado reflete em `household_expenses`.
- [ ] **Step 2:** `npm run db:reset && npx vitest run tests/db/importacao-historico.test.ts` → FAIL (coluna não existe).
- [ ] **Step 3:** Migração (`alter table financas.import_batches add column ...`); políticas e grants existentes já cobrem. Atualizar schema Zod, select e backup (contagens + `file_name`, nunca `changes`).
- [ ] **Step 4:** Mesmo comando → PASS; `npm run -s typecheck`.
- [ ] **Step 5:** Commit "Banco: lote guarda contagens e mudanças".

### Task 1b: Preferências da importação e nome em minúsculo

**Files:**
- Modify: migração da Task 1 (acrescenta `financas.user_preferences.import_settings jsonb not null default '{}'`, check `jsonb_typeof = 'object'`), `src/data/` hook de preferências (mesmo lugar de `weather_city`), `src/domain/cleanName.ts`
- Create: `src/domain/importSettings.ts`
- Test: `src/domain/importSettings.test.ts`, `src/domain/cleanName.test.ts`

**Interfaces:**
- Produces: `type ImportSettings = { valuePct: number; valueCents: number; refundDays: number; manualMonths: number }`;
  `DEFAULT_IMPORT_SETTINGS = { valuePct: 5, valueCents: 200, refundDays: 90, manualMonths: 2 }`;
  `parseImportSettings(raw: unknown): ImportSettings` (Zod; fora da faixa → padrão: pct 0–20, cents 0–2000, dias 7–730, meses 1–12).
  `classifyRows`/`refundCandidates` recebem `settings` (Task 2).
- [ ] **Step 1:** Testes: `parseImportSettings({})` = padrão; `{valuePct: 50}` → 5; `displayName('academia do bairro')` → `'Academia do Bairro'`; `displayName('Academia do bairro')` inalterado (não está todo minúsculo).
- [ ] **Step 2:** `npx vitest run --project unit src/domain/importSettings.test.ts src/domain/cleanName.test.ts` → FAIL.
- [ ] **Step 3:** Implementar. **Step 4:** PASS. **Step 5:** Commit "Preferências da importação e nome em minúsculo".

### Task 2: Classificação — casos novos

**Files:**
- Modify: `src/import/dedupe.ts` (`RowStatus`, `classifyRows`, `ExistingTx` ganha `categoryId`, `batchCreatedAt`)
- Create: `src/domain/importSections.ts`
- Test: `src/import/dedupe.test.ts`, `src/domain/importSections.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type RowStatus =
    | { kind: 'new' }
    | { kind: 'duplicate'; txId: string | null; via: 'file' | 'manual' | 'other_side'; since: string | null }
    | { kind: 'changed'; txId: string; oldCents: number; oldDate: string }
    | { kind: 'match'; txId: string; description: string; date: string; mode: 'same' | 'installment' | 'total'; oldCents: number }
  type Section = 'doubt' | 'new' | 'existing'
  type DoubtKind = 'value' | 'refund' | 'missing' | 'manual' | 'total' | 'person' | 'same_in_file' | 'unreadable'
  function sectionOf(status: RowStatus, refundOf: string | null, personHint: boolean): { section: Section; doubt: DoubtKind | null }
  function refundCandidates(rows: ParsedRow[], existing: ExistingTx[], today: string): (ExistingTx | null)[] // 90 dias, mesmo começo do nome (3 letras, merchantKey), crédito = valor da compra
  function missingFromFile(rows: ParsedRow[], existing: ExistingTx[], period: { start: string; end: string }, sameSourceBatches: Set<string>): ExistingTx[]
  function sameInFile(rows: ParsedRow[]): number[][] // grupos de índices: mesmo dia, valor e merchantKey
  function periodGap(lastEnd: string | null, fileStart: string | null): { from: string; to: string } | null // buraco ≥ 1 dia
  ```
- `via`: `fingerprint`/`fitid`/`other_file` → `'file'`; `other_side` → `'other_side'`; `since` = `created_at` do lote (dd/mm na tela). `mode 'installment'` (mesma parcela, até o limite de lançado à mão) vai para Já no app ligado; `'same'` e `'total'` viram dúvida.
- Sibling com valor diferente dentro do limite → `changed` (hoje seria `new`).

- [ ] **Step 1:** Testes (fictícios): sibling R$ 39,90 × arquivo R$ 39,50 → `changed` com `oldCents 3990`; Δ de R$ 5 num valor de R$ 39,90 → `new`; manual de 60000 × linha "1/3" de 20000 com 50 dias → `match mode 'total'`; manual parcela 2/10 com 30 dias de diferença → `mode 'installment'`; crédito 12990 com compra 12990 do mesmo lugar há 16 dias → candidato; há 100 dias → null; duas linhas iguais e uma no app → 1ª `duplicate`, 2ª `new`; `sameInFile` agrupa as duas de 495; `periodGap('2026-11-25','2026-11-28')` → `{from:'2026-11-26',to:'2026-11-27'}`; `missingFromFile` acha a compra de lote anterior dentro do período que não veio.
- [ ] **Step 2:** `npx vitest run --project unit src/import/dedupe.test.ts src/domain/importSections.test.ts` → FAIL.
- [ ] **Step 3:** Implementar; ajustar chamadas de `RowStatus` (`reviewSummary`, `Conferir`, testes antigos de `reason`).
- [ ] **Step 4:** Mesmo comando + `npx vitest run --project unit` → PASS.
- [ ] **Step 5:** Commit "Importação: casos de dúvida e seções".

### Task 3: Plano — decisões viram gravações

**Files:**
- Modify: `src/import/plan.ts` (`ReviewRow`, `buildImport`/`BuiltPlan`), `src/domain/importScreen.ts` (`reviewSummary` → `sectionSummary`)
- Create: `src/domain/importChanges.ts`
- Test: `src/import/plan.test.ts`, `src/domain/importChanges.test.ts`

**Interfaces:**
- Consumes: Task 2 `RowStatus`, `sectionOf`.
- Produces:
  ```ts
  // ReviewRow ganha:
  section: Section; doubt: DoubtKind | null
  decision: 'a' | 'b' | 'later' | null   // 'a' = botão principal da dúvida
  edited: boolean                         // Já no app com categoria/escopo/pessoa mudados
  refundOfId: string | null; missingTxId?: string
  type TxPatch = { id: string; set: Record<string, unknown>; before: Record<string, unknown> }
  type ChangeRecord = { op: 'update'; id: string; before: Record<string, unknown> } | { op: 'delete'; row: Record<string, unknown> }
  // BuiltPlan = { inserts; updates: TxPatch[]; deletes: string[]; changes: ChangeRecord[]; errors; counts: { new: number; existing: number; changed: number; doubts: number; pending: number } }
  function linkPatch(manual: StoredTx & { notes?: string | null }, r: ReviewRow, source: Source, suggestedCategory: string | null): TxPatch
  function sectionSummary(rows: ReviewRow[]): { total: number; doubts: number; open: number; fresh: number; marked: number; existing: number; edited: number; outCents: number; inCents: number; noCategory: number }
  ```
- Regras: `new` marcado → insert; `existing` → nunca insert; editado → update só de `category_id`/`scope`/`person_id`/`person_cents` (+ `needs_review false` se tiver categoria); dúvida `value` a → update `amount_cents`+`fingerprint`; `refund` a → insert `kind refund` com categoria/escopo da compra; `missing` a → delete (snapshot completo em `changes`); `person` a → insert `kind settlement` `direction in` com a pessoa (como a sugestão de hoje), b → insert como está; `manual`/`total` a → `linkPatch` (total: `amount_cents` = parcela, `installment_*` do arquivo); b → insert como novo (`missing` b / `same_in_file` = nada); `later`/null → nada e conta em `pending`. `linkPatch` nunca põe `import_batch_id` nem muda `description`.

- [ ] **Step 1:** Testes: linha `existing` com `include true` forçado não gera insert; `linkPatch` de manual "Academia" (descrição da pessoa) com arquivo "ACADEMIA EX 1/3" mantém `description`, põe `original_description`, data, valor, parcela, `invoice_due`, guarda `before` com os valores antigos, sem `import_batch_id`; categoria nula recebe a sugerida; decisão `later` → `counts.pending 1` e nenhuma gravação; `missing` a → `deletes` + `changes` com a linha inteira; `sectionSummary` de 33 linhas do mock → `{doubts 4, fresh 4, existing 25}`.
- [ ] **Step 2:** `npx vitest run --project unit src/import/plan.test.ts src/domain/importChanges.test.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Mesmo comando + suíte unit → PASS.
- [ ] **Step 5:** Commit "Importação: plano com atualizações, apagados e desfazer".

### Task 4: Gravar e desfazer

**Files:**
- Modify: `src/data/finance.ts` (`ImportPlan`, `useRunImport`, `useUndoImport`)
- Test: `tests/db/importacao-historico.test.ts` (desfazer) — usa o cliente local como os outros testes de `tests/db`

**Interfaces:**
- Consumes: `BuiltPlan` (Task 3).
- Produces: `useRunImport().mutateAsync({ batch: {...; file_name}, inserts, updates, deletes, changes, counts })` → `{ batchId, inserted, skipped, updated, deleted, counts }`. Lote sempre fica (`row_count = inserted`, `new_count = inserted`, demais de `counts`, `changes`). `useUndoImport(batchId)`: lê `changes`, aplica `before` de cada update (inclui voltar `fingerprint`/`external_id`/`original_description` de antes, que eram nulos no manual), reinsere cada `delete.row`, depois apaga o lote.

- [ ] **Step 1:** Teste (Review Focus 1): cria manual + lote com update ligando o manual, update de valor e delete; desfazer → manual existe com data/valor/fingerprint de antes, valor antigo volta, apagado volta; lote some.
- [ ] **Step 2:** `npx vitest run tests/db/importacao-historico.test.ts` → FAIL.
- [ ] **Step 3:** Implementar as funções de gravação/desfazer como funções exportadas (`runImport(client, plan)`, `undoImport(client, batchId)`) usadas pelos hooks e pelo teste.
- [ ] **Step 4:** PASS; typecheck.
- [ ] **Step 5:** Commit "Importação: lote sempre registrado e desfazer completo".

### Task 5: Tela Conferir em seções

**Files:**
- Create: `src/components/importar/Secoes.tsx` (`ResumoBarra`, `SecaoDuvidas`, `CartaoDuvida`, `SecaoNovos`, `SecaoJaNoApp`), `src/components/importar/LinhaImport.tsx`
- Modify: `src/components/importar/Conferir.tsx` (usa as seções; `confirm` usa o plano novo; "Fazer sempre assim" com pergunta do passado), `src/pages/Importar.tsx` (passa `fileName`, lotes, última importação da origem)
- Test: `tests/e2e/importar.spec.ts`

**Interfaces:**
- Consumes: Tasks 2–4. `ruleMatches(pattern, categoryId, txs)` de `ruleEditor.ts` para contar os antigos; `useBulkUpdate` para "Mudar os antigos também (N)" (só categoria; escopo só se mudado agora).
- Textos fixos: "Dúvidas do app", "N para responder", "Novos", "N de M marcados", "Marcar todos", "Desmarcar todos", "Já no app", "Alterado", "Desfazer", "Está tudo certo", "Decidir depois", "Nenhum lançamento novo neste arquivo. Confira abaixo os que já estão no app.", "Só daqui para frente", "Mudar os antigos também (N)", "Responda as N dúvidas", "Importar N novos · salvar M alterações", "Registrar conferência", legenda "por arquivo em dd/mm" / "lançado à mão" / "pela outra conta" / "lançado à mão · ajustado pelo arquivo", origem da categoria "pela regra “x”" / "pelo histórico (N vezes)" / "sugestão do app".
- Teclado (computador, fora de campos): `N`/`J`/`D` focam o título da seção. Seções = `<section aria-labelledby>`; resumo com `aria-live="polite"`. "Ações em lote" só em Novos. Barra do celular mostra o mesmo texto do botão.
- Topo: total da fatura (o `saldo`/reconciliação que já existe, movido), `periodGap` da última importação da origem, busca "Procurar neste arquivo" (`src/domain/search.ts`).

- [ ] **Step 1:** e2e (fixture fictícia com 1 nova, 1 já no app, 1 manual): seções com os títulos; "Desmarcar todos" deixa "0 de 1 marcados" e o botão vira "Registrar conferência"; Já no app sem checkbox; mudar categoria no Já no app mostra "Alterado" e o botão conta "salvar 1 alteração"; dúvida manual "É o mesmo" → Pronto, e o lançamento manual mantém o nome com o original embaixo.
- [ ] **Step 2:** `timeout 590 npx playwright test --trace off --reporter=line --workers=1 --project computador-1440 tests/e2e/importar.spec.ts` → FAIL.
- [ ] **Step 3:** Implementar as peças seguindo `telas-importacao/conferir-*.png`.
- [ ] **Step 4:** Mesmo comando + `--project celular-390` → PASS; ajustar testes antigos do importar que dependiam de "Já existe"/"Parece repetido".
- [ ] **Step 5:** Commit "Conferir em seções: Dúvidas, Novos e Já no app".

### Task 6: Pronto, histórico e Contas

**Files:**
- Modify: `src/components/importar/Pronto.tsx`, `src/components/importar/Arquivo.tsx` (selos nas Importações anteriores), `src/components/contas/ContasAba.tsx`, `src/components/contas/CartoesAba.tsx`, `src/components/contas/useContas.ts`
- Create: `src/domain/importHistory.ts` (`batchBadges(b)`, `lastImportOf(batches, {cardId|accountId})`, `upToDate(...)` reaproveitando `importReminders`)
- Test: `src/domain/importHistory.test.ts`, e2e em `tests/e2e/importar.spec.ts`

**Interfaces:**
- Produces: `batchBadges(b: ImportBatch): { tone: 'ok' | 'warn' | 'muted'; text: string }[]` ("4 novos", "2 alterados", "1 dúvida pendente", "0 novos · 41 no app"); Pronto: "Importação registrada", blocos Novos que entraram / Já no app (conferidos) / Alterados / Dúvidas, frase do que mudou, botões "Dar categoria a N lançamento(s)", "Ver lançamentos desta importação", "Desfazer esta importação"; Contas/Cartões: "Última importação: dd/mm (há N dias) · N novos · até dd/mm" + selo "Em dia" / "Importar a fatura nova" / "Importar o extrato".
- [ ] **Step 1:** Testes unit de `batchBadges` e `lastImportOf`; e2e: importar arquivo sem nada novo → Pronto "0 novos", histórico mostra a linha, cartão "Em dia".
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** PASS (unit + e2e dos dois projetos).
- [ ] **Step 5:** Commit "Histórico de toda importação".

### Task 6b: Ajustes → Importação (padrões e revisões)

**Files:**
- Create: `src/components/ajustes/Importacao.tsx`, `src/domain/importReviews.ts`
- Modify: `src/pages/Ajustes.tsx` (aba `importacao`, nome "Importação"), `tests/e2e/acessibilidade.spec.ts` e `fase14` (aba nova)
- Test: `src/domain/importReviews.test.ts`, `tests/e2e/ajustes-importacao.spec.ts`

**Interfaces:**
- Consumes: `ImportSettings` (1b), `linkPatch` (3), `useBulkUpdate`, `dismissed`.
- Produces:
  ```ts
  type Finding = { key: string; kind: 'valor' | 'estorno' | 'mao'; keepId: string; otherId: string; text: string }
  function valueDuplicates(txs: StoredTx[], s: ImportSettings, fromDate: string): Finding[]
  function lateRefunds(txs: StoredTx[], days: number, fromDate: string): Finding[]
  function manualTwins(txs: StoredTx[], months: number, today: string): Finding[]
  ```
  Chave `rev-valor:<id8>|<id8>` etc.; filtradas por `dismissed`. Correção: valor = apaga `otherId` (o mais antigo), mantém o mais novo;
  estorno = patch `kind refund` + categoria/escopo da compra; mão = `linkPatch` no manual + apaga o importado. Aviso "Desfazer" volta
  cada lançamento (reinsere o apagado, volta o patch).
- [ ] **Step 1:** Testes unit com fictícios: par 3990/3950 de lotes diferentes → 1 achado mantendo o mais novo; mesmo lote → nenhum; crédito de 12990 a 150 dias da compra com `days 180` → achado, com `days 90` → nenhum; manual + importado iguais a 40 dias com `months 2` → achado. e2e: mudar "lançado à mão" para 3 meses, salvar, recarregar mantém; "Procurar" mostra achado; "Não é" some e não volta.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** PASS (unit + e2e dos dois projetos).
- [ ] **Step 5:** Commit "Ajustes → Importação: padrões e revisões".

### Task 7: Fechamento

**Files:** `tests/e2e/acessibilidade.spec.ts`, `tests/e2e/fase14*.spec.ts` (estados novos do Conferir), `CLAUDE.md` (Importação: trocar "Lote sem nenhum lançamento novo é apagado" pela regra nova + seções + manual ligado), `docs/GUIA.md`, `src/domain/changelog.ts` (frase do dia), `docs/MELHORIAS-PENDENTES.md` (itens 1–6 feitos).

- [ ] **Step 1:** e2e Review Focus 3 e 4 (arquivo sem novos registra; "Decidir depois" deixa pendente e reabrir mostra de novo).
- [ ] **Step 2:** `npm run -s typecheck && npm run -s lint && npx vitest run --project unit && npm run test:db` → tudo verde (1 aviso de lint conhecido).
- [ ] **Step 3:** e2e completo por projeto (celular-390 e computador-1440, separados) → verde; levantamento `zz-audit` (fora do repositório) sem texto fora da caixa no Conferir e Pronto.
- [ ] **Step 4:** Docs + changelog; commit "Conferir em seções: testes e documentação"; push `redesenho`.
- [ ] **Step 5:** Relatório ao Eduardo com resultados e como testar; só com o ok: migração em produção pelo conector e publicação (fluxo do CLAUDE.md).
