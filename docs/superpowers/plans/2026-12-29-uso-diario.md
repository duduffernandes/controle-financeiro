# Uso diário (faturas Itaú, pagamento, Início) — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ler as faturas do Itaú (PDF fechada, Excel aberta), registrar pagamento de fatura sem duplicar, aplicar as melhorias 3–8 do Início/Lançamentos e popular a produção com as faturas enviadas.

**Architecture:** Leitores puros em `src/import/` produzem `ParseResult` (como OFX/CSV) com dois campos novos por linha (`installment`, `invoiceDue`); a revisão existente decide tipo, categoria e duplicidade. A fatura de cada lançamento de cartão passa a poder vir do banco (`transactions.invoice_due`); `cardInvoices` usa isso e aplica pagamentos dirigidos a uma fatura antes do "mais antigas primeiro".

**Tech Stack:** React 19, TS estrito, Vite 8, Vitest, Playwright, Supabase (só `financas`/`financas_private`); novas dependências `pdfjs-dist` (leitura do PDF no aparelho) e `fflate` (descompactar o .xlsx).

**Spec:** `docs/superpowers/specs/2026-12-29-uso-diario-design.md` (+ `CLAUDE.md`, regras permanentes).

## Global Constraints

- Nada vai para o GitHub: só commits locais no branch `uso-diario`; nenhum `git push`.
- Arquivos reais (faturas) nunca entram no repositório; testes usam faturas **inventadas** no mesmo formato.
- Fatura lida só no navegador; senha do PDF só em memória; nunca guardar o arquivo; no máximo os 4 últimos dígitos.
- CSP sem mudança: pdf.js com o worker servido pelo próprio site (`worker-src 'self'`), `isEvalSupported: false`.
- Dinheiro em centavos inteiros; datas ISO; textos em português; WCAG AA; toque ≥ 44 px.
- Migração nova toca só `financas`/`financas_private`; toda tabela nova com RLS + revoke + grants mínimos.
- Notificação push sem valores. Extensões no projeto "Pessoal" só com o OK do Eduardo.
- Lint/typecheck sem erro; unit, db e e2e verdes ao fim de cada tarefa que mexe na área.

## Review Focus

1. Parcela cujo dia é maior que o do vencimento no mesmo mês ("08/12 … 11/12", vence 07/12/2026) → ano anterior antes do ajuste; data final 2026-11-08. (Tarefa 2)
2. Parcela original no dia 31 indo para mês de 30 dias → último dia do mês. (Tarefa 2)
3. Pagamento lido numa fatura cuja fatura anterior não foi importada não pode marcar outra fatura como paga. (Tarefa 1)
4. Importar o Excel aberto e depois o PDF fechado do mesmo mês → nada duplica; duas compras iguais no mesmo dia continuam duas. (Tarefa 4)
5. Fatura de um cartão escolhida para o outro cartão (final diferente) → aviso claro na revisão. (Tarefa 4)

---

### Task 1: Fatura pelo vencimento e pagamento dirigido

**Files:**
- Create: `supabase/migrations/20261229000001_fatura_vencimento.sql`
- Modify: `src/domain/types.ts` (`Tx.invoiceDue: IsoDate | null`), `src/data/finance.ts` (`toTx` lê `invoice_due`), `src/domain/planning.ts`, `src/backup/format.ts` (coluna nova), fixtures de teste que montam `Tx`
- Test: `src/domain/planning.test.ts`, `tests/db/*` (coluna aceita só com `card_id`)

**Interfaces:**
- Produces: `invoiceMonthFromDue(due: IsoDate, closingDay: number, dueDay: number): YearMonth` — `dueDay > closingDay ? monthOf(due) : shiftMonth(monthOf(due), -1)`.
- Produces: `cardInvoices` passa a: compra/estorno com `invoiceDue` → fatura `invoiceMonthFromDue`; `card_payment` com `invoiceDue` paga só aquela fatura (sobra e pagamento para fatura inexistente são descartados); sem `invoiceDue`, regra atual (pool, mais antigas primeiro, depois dos dirigidos).

- [ ] Teste: `invoiceMonthFromDue('2026-12-07', 31, 7)` = `'2026-11'`; `('2027-01-06', 5, 20)`… = mês do vencimento quando `dueDay > closingDay`.
- [ ] Teste: compra de 2025-12-08 com `invoiceDue '2026-12-07'` cai na fatura 2026-11; pagamento com `invoiceDue '2026-11-07'` (fatura 2026-10 inexistente) não paga nada; pagamento com `invoiceDue '2026-12-07'` deixa 2026-11 `paid` e a 2026-12 continua `open`.
- [ ] Ver falhar; implementar; ver passar (`npx vitest run --project unit src/domain/planning.test.ts`).
- [ ] Migração: `alter table financas.transactions add column invoice_due date; add constraint transactions_invoice_due_card check (invoice_due is null or card_id is not null)`. Teste db: inserir `invoice_due` sem `card_id` falha.
- [ ] `npm run lint && npm run typecheck && npm test && npm run test:db`; commit.

### Task 2: Leitor do PDF de fatura Itaú

**Files:**
- Create: `src/import/pdfText.ts` (pdf.js → linhas), `src/import/itauPdf.ts` (linhas → `ParseResult`), `src/import/billing.ts`
- Modify: `src/import/types.ts`, `src/import/fixtures.ts` (fatura inventada em linhas), `package.json` (`pdfjs-dist`)
- Test: `src/import/itauPdf.test.ts`, `src/import/billing.test.ts`

**Interfaces:**
- Produces in `types.ts`: `ParsedRow.installment?: { number: number; total: number }`, `ParsedRow.invoiceDue?: IsoDate`; `ParseResult.format` += `'pdf' | 'xlsx'`; `ParseResult.card?: { last4: string | null; due: IsoDate; statedTotalCents: Cents | null; sumCents: Cents }`.
- Produces in `billing.ts`: `yearForDayMonth(dd: number, mm: number, due: IsoDate): IsoDate` (data ≤ vencimento; senão ano anterior); `billingDate(original: IsoDate, inst: {number,total} | null, due: IsoDate): IsoDate` (parcela ≥ 2 → mesmo dia no mês anterior ao do vencimento, limitado ao último dia; senão a original); `previousDue(due: IsoDate): IsoDate` (mesmo dia, mês anterior, limitado).
- Produces in `pdfText.ts`: `pdfItems(data: Uint8Array, password?: string): Promise<PdfPage[]>` (`PdfPage = { width: number; items: { x: number; y: number; str: string }[] }`; lança `PdfPasswordError`) e a função pura `toLines(pages: PdfPage[], columns: 1 | 2): string[]` — linhas por y (±2) de cima para baixo, itens por x; com 2 colunas, coluna esquerda (x < meio) antes da direita.
- Produces in `itauPdf.ts`: `isItauInvoice(lines: string[]): boolean`; `parseItauPdf(lines: string[]): ParseResult`.

Regras de `parseItauPdf`: vencimento de `Vencimento: dd/mm/aaaa`; final de `Cartão dddd.XXXX.XXXX.dddd`; seções "Pagamentos efetuados" e "Lançamentos: compras e saques" (linha `dd/mm DESCRIÇÃO [nn/nn] valor`); para em "Compras parceladas - próximas faturas"; total declarado = "Total dos lançamentos atuais" (ou "Lançamentos atuais"); linha de categoria/cidade é ignorada. Valor da fatura positivo = compra → `signedCents` negativo; negativo = crédito (pagamento/estorno) → positivo. Pagamento recebe `invoiceDue = previousDue(due)`; demais `invoiceDue = due`. Linha com data mas sem valor legível → `unreadable`. Se soma das compras ≠ total declarado → `warnings` "A soma das compras (R$ X) não bate com o total da fatura (R$ Y)".

- [ ] Testes `billing.test.ts`: `yearForDayMonth(8,12,'2026-12-07')='2025-12-08'`; `(30,11,'2026-12-07')='2026-11-30'`; `billingDate('2025-12-08',{11,12},'2026-12-07')='2026-11-08'`; `billingDate('2026-08-31',{5,10},'2026-10-06')='2026-09-30'`; parcela 1 mantém data; `previousDue('2026-03-31')='2026-02-28'`.
- [ ] Testes `itauPdf.test.ts` com fatura inventada (2 colunas já como linhas): total, final, vencimento, parcela "04/12", pagamento com `invoiceDue` anterior, estorno negativo vira positivo, "próximas faturas" ignoradas, aviso quando a soma não bate.
- [ ] Ver falhar; implementar; ver passar. Verificar localmente (fora do repositório, script no scratchpad) nos dois PDFs reais: soma = total impresso, sem linha ilegível.
- [ ] lint/typecheck/unit; commit.

### Task 3b: Leitor do extrato da conta Itaú (PDF)

**Files:** Create `src/import/itauExtratoPdf.ts`; Modify `src/import/fixtures.ts`; Test `src/import/itauExtratoPdf.test.ts`

**Interfaces:** `isItauStatement(lines): boolean` ("extrato conta corrente"); `parseItauStatement(lines: string[]): ParseResult` (`statementType: 'bank'`) — linhas `dd/mm/aaaa DESCRIÇÃO valor`; "SALDO TOTAL DISPON…" e "SALDO ANTERIOR" não viram lançamento (texto pode vir como "DISPONÃVEL"); ordem final do mais antigo ao mais novo; para cada saldo do dia confere saldo anterior + soma até o dia, aviso "O saldo do dia dd/mm não bate (lido R$ X, calculado R$ Y)"; `ledgerBalance` = último saldo do dia + lançamentos depois dele, na data do último lançamento.

- [ ] Testes com extrato inventado: pula saldos, ordem, aviso de saldo, `ledgerBalance`. Ver falhar; implementar; ver passar. Verificar no scratchpad no extrato real: todos os saldos do dia batem; saldo final igual ao impresso.
- [ ] lint/typecheck/unit; commit.

### Task 3: Leitor do Excel de fatura aberta Itaú

**Files:**
- Create: `src/import/xlsx.ts`, `src/import/itauXlsx.ts`
- Modify: `src/import/fixtures.ts` (`fakeXlsx(rows)` monta um .xlsx com fflate), `package.json` (`fflate`)
- Test: `src/import/itauXlsx.test.ts`

**Interfaces:**
- Produces: `readXlsx(data: Uint8Array): (string | number | null)[][]` — primeira planilha; strings compartilhadas e `inlineStr`; números como número; entidades XML decodificadas; sem DOMParser (roda em node e no navegador).
- Produces: `isItauXlsx(grid): boolean`; `parseItauXlsx(grid): ParseResult` — final de "… - final dddd", total parcial e vencimento (número serial de data → ISO) da linha abaixo de "Cartão"; linhas após o cabeçalho `Data | Lançamento | Parcelamento | Valor` até a linha vazia/"Subtotal"; "Parcela X de Y"; mesmo tratamento de sinal, `invoiceDue`, `billingDate` e aviso de soma da Tarefa 2 (soma = linhas que não são pagamento).

- [ ] Testes com planilha inventada: lê 5 linhas, parcela "Parcela 5 de 12" com data ajustada, pagamento "Pagamento Debito Automatico" com `invoiceDue` anterior, serial 46393 → `'2027-01-06'`, aviso de soma.
- [ ] Ver falhar; implementar; ver passar. Verificar no scratchpad nos dois Excel reais: soma = total impresso.
- [ ] lint/typecheck/unit; commit.

### Task 4: Importar faturas na revisão (pagamento, duplicidade, cartão certo)

**Files:**
- Modify: `src/import/classify.ts`, `src/import/dedupe.ts`, `src/import/plan.ts`, `src/data/finance.ts` (insert com `invoice_due`), `src/pages/Importar.tsx`, `vite.config.ts` se o worker exigir
- Test: `src/import/plan.test.ts`, `src/import/import.test.ts`, `tests/e2e/importacao*.spec.ts` (PDF e Excel inventados gerados no teste)

**Interfaces:**
- Consumes: Tarefas 1–3.
- Produces: `PAYMENT` reconhece também `^FATURA\s` ("FATURA CARTAO MASTER").
- Produces: `guessKind(row, source, opts?: { cardPaysFrom?: boolean })` — no cartão, pagamento (inclui `PAGAMENTO DEB(ITO)? AUTOMATIC`) vira `card_payment` quando `cardPaysFrom`, senão `ignore`.
- Produces: `buildReviewRows` aceita `cardPaymentAccountId?: string | null` (origem cartão → `counterpartId` do pagamento) e `openInvoices?: { cardId: string; amountCents: Cents }[]` (origem conta com 2+ cartões: o único cartão cuja fatura em aberto tem o mesmo valor). `installment` = `row.installment ?? detectInstallment(...)`.
- Produces: `PlannedInsert.invoice_due: string | null`; no cartão, `card_payment` → `account_id = counterpartId`, `card_id = source.id`.
- Produces: `RowStatus` duplicado com `reason: 'other_file'` — cartão, lançamento já importado (fingerprint ≠ null) com mesma data, mesmo valor com sinal, mesma parcela e 3 primeiras letras de `merchantKey` iguais; cada existente usado uma vez. Conta: `isOtherSide` inclui `card_payment` vindo de lote de cartão.
- Importar: aceita `.pdf` e `.xlsx`; PDF com senha pede a senha (campo `type="password"`, só em memória); se `card.last4` ≠ final do cartão escolhido → erro "Esta fatura é do cartão final X, mas você escolheu o final Y."; `warnings` aparecem na revisão; texto "já importado (outro arquivo)".

- [ ] Testes unit: pagamento lido do cartão vira `card_payment` com conta de pagamento e `invoice_due`; sem conta de pagamento vira "ignorar"; Excel aberto + PDF fechado do mesmo mês → `other_file`; duas compras iguais no mesmo dia → as duas novas; extrato da conta depois → pagamento `other_side`; conta com 2 cartões escolhe pelo valor.
- [ ] Ver falhar; implementar; ver passar.
- [ ] e2e: importar PDF inventado (gerado no teste) num cartão → revisão mostra parcela e total; importar no cartão errado → aviso de final.
- [ ] lint/typecheck/unit/db/build/e2e; commit.

### Task 5: "Já paguei" na fatura

**Files:**
- Modify: `src/components/home/Painel.tsx` (`FaturasCartoes`), `src/data/finance.ts` (mutação), `src/domain/planning.ts` se precisar de `unpaid(invoice)`
- Test: `tests/e2e/fase8.spec.ts`

**Interfaces:** botão "Já paguei" em fatura fechada (e na aberta quando > 0) abre `<dialog>` "Registrar pagamento da fatura" com valor em aberto, conta de pagamento e data de hoje; confirmar cria `card_payment` (`invoice_due = invoice.due`). Cartão sem conta de pagamento: texto + link "Escolher a conta que paga este cartão" para `/contas`.

- [ ] e2e: com fatura fechada semeada, "Já paguei" → fatura some de "fechada" e o aviso do sino acaba; ver falhar, implementar, ver passar.
- [ ] lint/typecheck/build/e2e; commit.

### Task 6: Busca por valor e período

**Files:** Create `src/domain/search.ts`; Modify `src/pages/Lancamentos.tsx`; Test `src/domain/search.test.ts`, `tests/e2e/fase8.spec.ts`

**Interfaces:** `parseAmountQuery(q: string): { cents: Cents; exact: boolean } | null` ("150" → 15000 inexato, "150,90"/"R$ 150,90" → 15090 exato, "1.234,56" → 123456); `matchesQuery(t: {description: string; amountCents: Cents}, q: string): boolean` (inexato casa 15000–15099; texto como hoje). Campos "De" e "Até" (`type="date"`); preenchidos, substituem o mês e buscam em todos os meses; botão "Limpar período".

- [ ] Testes unit dos exemplos; ver falhar; implementar; ver passar; e2e "busca 150,90 acha o lançamento de outro mês com período".
- [ ] lint/typecheck/unit/build/e2e; commit.

### Task 7: Atalhos no "+"

**Files:** Create `src/domain/shortcuts.ts`; Modify `src/pages/Lancamento.tsx`; Test `src/domain/shortcuts.test.ts`, e2e

**Interfaces:** `topShortcuts(txs: Tx[], today: IsoDate, n = 5): Shortcut[]` — gastos/receitas dos últimos 120 dias agrupados por `merchantKey(description)` + kind + categoria + conta/cartão + escopo, ≥ 2 vezes, ordem por quantidade e depois mais recente; `Shortcut = { label, kind, categoryId, accountId, cardId, scope, description, lastAmountCents }`. No "Novo lançamento" (não na edição), linha "Atalhos" com até 5 botões; tocar preenche tudo, data de hoje e valor do último, e põe o foco no valor.

- [ ] Testes unit (agrupa, mínimo 2, limite 5, ignora transferências/pagamentos); e2e tocar atalho preenche; commit.

### Task 8: Ordem do Início

**Files:** Create `supabase/migrations/20261229000002_ordem_inicio.sql` (`home_order text[] not null default '{}'`, mesmas checagens de `home_hidden`); Modify `src/domain/homeSections.ts`, `src/data/homePrefs.ts`, `src/components/home/Personalizar.tsx`, `src/pages/Inicio.tsx`; Test `src/domain/homeSections.test.ts`, `tests/db`, e2e

**Interfaces:** `HOME_BLOCKS` = `saldo, previsto, faturas, resumo, meta, analise, dias30, sugestao` (alertas, 2FA e "Quem vê o quê" fora da lista, sempre no lugar); `orderedBlocks(order: readonly string[]): HomeBlockKey[]` (desconhecidas ignoradas, faltantes no fim na ordem padrão); `moveBlock(order, key, -1|1)`. Personalizar: botões "Subir X"/"Descer X" (aria-label), desabilitados nas pontas. `useHomePrefs` devolve `{ hidden, order }` e salva os dois.

- [ ] Testes unit; db (outro login não lê/escreve `home_order`); e2e "descer Faturas fica depois do Resumo e continua após recarregar"; commit.

### Task 9: Meta mais próxima no Início

**Files:** Create `src/components/home/MetaProxima.tsx`; Modify `src/domain/homeSections.ts` (seção `meta` "Meta mais próxima"), `src/pages/Inicio.tsx`; Test `src/domain/planning.test.ts` (`nearestGoal`), e2e

**Interfaces:** `nearestGoal(goals, contributionsByGoal, today): { goal; progress: GoalProgress } | null` — não concluídas; com data primeiro (mais próxima), depois sem data com maior %. Cartão: nome, barra (`role="progressbar"` com valores), "Faltam R$ X", "R$ Y por mês até mm/aaaa" quando há data, link "Ver metas" (`/planejar?aba=metas`). Sem metas: não aparece.

- [ ] Teste unit; e2e com meta semeada; commit.

### Task 10: 12 meses por categoria

**Files:** Modify `src/domain/dashboard.ts` (`categoryMonths`), `src/components/home/CategoriasDrill.tsx`, `src/components/home/Analise.tsx`; Test `src/domain/dashboard.test.ts`, e2e

**Interfaces:** `categoryMonths(rows: { date: IsoDate; cents: Cents; categoryId: string | null }[], keys: ReadonlySet<string>, end: YearMonth, n: number): { month: YearMonth; cents: Cents }[]` (n meses terminando em `end`, zeros incluídos). Com o grupo aberto, `ColumnChart` "Últimos 12 meses de <Grupo>" com média dos meses com dados (mesma regra da média) e "Ver em tabela"; respeita Meu/Casa.

- [ ] Teste unit; e2e abre grupo e vê o gráfico; commit.

### Task 11: Lembrete no celular (push)

**Files:** Create `supabase/migrations/20261229000003_lembretes_push.sql` (`push_subscriptions`: dono, endpoint, chaves p256dh/auth, criado em; RLS só do dono + aal; únicos por endpoint), `supabase/functions/lembretes/index.ts`, `src/data/push.ts`, `src/components/LembretesAparelho.tsx`; Modify `src/pages/Ajustes.tsx`, `vite.config.ts`/service worker (`push` e `notificationclick`), CSP `connect-src` se preciso

**Interfaces:** botão "Receber lembretes neste aparelho" / "Parar lembretes neste aparelho"; aviso do iPhone (só instalado na tela de início). Função: roda às 8h (America/Sao_Paulo), acha contas a pagar e faturas que vencem hoje/amanhã por pessoa e envia "Aluguel vence amanhã" / "Fatura Mastercard vence hoje" — **sem valores**; remove inscrição que o serviço de push recusar (404/410).

- [ ] Testes unit da escolha dos lembretes (`src/domain/reminders.ts`: `remindersFor(bills, invoices, today)`), db (RLS da tabela), build; commit.
- [ ] **Parar e perguntar** antes de ligar `pg_cron`/`pg_net` e publicar a função no projeto "Pessoal".

### Task 12: Popular a produção

- [ ] Aplicar as migrações das Tarefas 1 e 8 na produção (conector), conferir advisors.
- [ ] Ajustar cartões do Eduardo: Mastercard e Visa (finais, fechamento e vencimento informados pelo Eduardo), conta de pagamento Itaú.
- [ ] Antes de gravar, perguntar ao Eduardo: o que são os Pix para o próprio nome / "ITAU CO" e o que fazer com os 2 lançamentos manuais de teste de 21/12 (Sorvete Lele, Farmacia).
- [ ] Script no scratchpad (não versionado) roda os leitores do app nos 5 arquivos (cartões antes da conta), `buildReviewRows`/`buildPlan` com as categorias da produção, e gera os inserts (um lote por arquivo, mesmas impressões digitais do app).
- [ ] Gravar como o próprio Eduardo (`set local role authenticated` + `request.jwt.claims` com `aal2`), conferir totais por fatura no banco = totais das faturas, e pagamentos.

### Task 13: Revisão de usabilidade e visual

- [ ] Capturas de todas as telas (390 e 1440, claro e escuro) com dados inventados; lista de propostas para o Eduardo **antes** de aplicar.
- [ ] Atualizar `CLAUDE.md` (fatura pelo vencimento, leitores Itaú, atalhos, ordem, meta, busca, push).
