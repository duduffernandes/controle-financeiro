# Melhorias rodada 2 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Busca que acha categoria/cartão, Lançamentos por origem (Consolidado / Conta corrente / Cartões por fatura),
revisão em lote com categoria automática melhor, entradas previstas, alerta "o saldo não cobre", contas fixas
sugeridas, fim das parcelas e lembrete para importar.

**Architecture:** Regras em funções puras novas em `src/domain/` (testadas ao lado), telas finas que só chamam essas
funções. Uma migração nova (`income_plans` + `user_preferences.dismissed`). Os lembretes do celular reutilizam as
mesmas funções puras no servidor (bundle esbuild da função `financas-lembretes`).

**Tech Stack:** React 19, TS estrito, Vite, Tailwind 4, TanStack Query, Zod, Vitest, Playwright, Supabase (Postgres/RLS, Edge Function Deno).

**Spec:** `docs/superpowers/specs/2026-12-29-melhorias-rodada2-design.md`

## Global Constraints

- Português do Brasil em toda a interface; dinheiro em centavos inteiros; datas ISO, fuso America/Sao_Paulo.
- Tabela nova: `enable row level security`, `revoke all ... from anon, authenticated`, grants mínimos; só schemas `financas` e `financas_private`.
- Funções auxiliares em `financas_private`, `security definer`, `set search_path = ''`; regrant das funções de permissão ao fim da migração.
- Testes só com dados inventados; nenhum valor ou nome real em código, testes ou documentos.
- Notificação no celular nunca mostra valores.
- WCAG AA, toque ≥ 44 px, `num` em números; tela/seção nova entra em `tests/e2e/acessibilidade.spec.ts`.
- Nada de `rise`/`transition` de cor em algo que aparece na abertura de tela.
- Fatura sempre por `invoiceMonthOfTx` (vencimento quando houver).

## Review Focus

1. Busca com acento/maiúsculas ("TRANSPORTE", "saude") e grupo sem subcategorias → deve achar igual.
2. Cartões por fatura com compra sem `invoice_due` (lançada à mão) → cai na fatura pela data e fechamento.
3. Entradas previstas: duas entradas com o mesmo nome em dias próximos (≤ 4 dias) viram uma; dias 29–31 em fevereiro.
4. Linha do tempo do saldo sem conta corrente ou sem nenhuma entrada prevista → sem alerta falso; saldo já negativo hoje → alerta "hoje".
5. Revisar em lote quando o grupo mistura gasto e receita → a categoria só se aplica aos do mesmo tipo dela.

---

### Task 1: Busca que acha categoria, origem, tipo e "sem categoria"

**Files:** Modify `src/domain/search.ts`, `src/domain/search.test.ts`, `src/pages/Lancamentos.tsx`

**Interfaces:**
- Produces: `matchesQuery(t: { description: string; amountCents: Cents; categoryLabel?: string | null; uncategorized?: boolean; sourceName?: string; kindLabel?: string; household?: boolean }, q: string): boolean`
- Produces: `normalizeText(s: string): string` (minúsculas, sem acento).

- [ ] Testes: "transporte" acha `categoryLabel: 'Transporte › Combustível'`; "SAUDE" acha "Saúde"; "sem categoria" acha `uncategorized: true` e não acha categorizado; "visa" acha `sourceName: 'Visa Exemplo'`; "transferência" acha `kindLabel: 'Transferência'`; "casa" acha `household: true`; os testes antigos de valor seguem passando.
- [ ] Ver falhar; implementar; ver passar.
- [ ] Lançamentos: passa `categoryLabel` (`labelOf`), `uncategorized` (gasto/estorno/receita sem categoria), `sourceName`, `kindLabel` (`KIND_LABEL`), `household`. Com busca ativa e sem período, contar resultados nos outros meses e mostrar botão "Buscar em todos os meses (N)" que liga um modo `allMonths` (limpa ao apagar a busca).
- [ ] e2e em `tests/e2e/fase10.spec.ts`: busca "transporte" lista um gasto de Combustível; "sem categoria" lista o sem categoria; botão de todos os meses aparece com outro mês.
- [ ] Commit.

### Task 2: Lançamentos por origem (Consolidado / Conta corrente / Cartões por fatura)

**Files:** Create `src/domain/ledgerView.ts` (+ test); Modify `src/pages/Lancamentos.tsx`, `src/components/MonthPicker.tsx` (só rótulo opcional)

**Interfaces:**
- Produces: `type Origin = 'all' | 'account' | 'cards'`
- Produces: `inOrigin(t: Tx, origin: Origin, accountTypes: ReadonlyMap<string, string>): boolean` — `account`: `accountId` de tipo `checking|cash` e (sem cartão ou `card_payment`); `cards`: `cardId !== null`.
- Produces: `invoiceView(txs: Tx[], cards: { id: string; closingDay: number; dueDay: number }[], dueMonth: YearMonth, cardId: string | null): { rows: Tx[]; purchases: Cents; credits: Cents; total: Cents; paid: Cents }` — linhas cuja fatura (pelo `invoiceMonthOfTx`) vence em `dueMonth`; `paid` dos `card_payment` daquela fatura (`cardInvoices`).
- Produces: `dueMonthOf(card, invoiceMonth)` via `invoiceDue` existente.

- [ ] Testes: conta corrente exclui compra no cartão e inclui pagamento de fatura e Pix; exclui investimento; cartões por fatura: compra de 27/11 com vencimento 06/01 entra em `2027-01`, parcela datada 31/12 com vencimento 06/01 entra em `2027-01`, compra manual sem `invoiceDue` cai pelo fechamento; `total = purchases − credits`; filtro por cartão.
- [ ] Ver falhar; implementar; ver passar.
- [ ] UI: radiogroup "Origem" (Consolidado, Conta corrente, Cartões) em `?origem=`; em Cartões, chips Todos + um por cartão (`?cartao=`), seletor "Fatura que vence em <mês>" (`?fatura=aaaa-mm`, padrão = mês da fatura aberta mais próxima), resumo Compras / Estornos e créditos / Total / Pago. Aba Categorias usa as mesmas linhas.
- [ ] e2e: visão Conta corrente não mostra compra do cartão; visão Cartões mostra total da fatura igual ao do Início.
- [ ] Commit.

### Task 3: Categoria automática ampliada e revisar em lote

**Files:** Modify `src/import/autoCategory.ts` (+ test); Create `src/domain/reviewGroups.ts` (+ test), `src/components/lanc/RevisarLote.tsx`; Modify `src/pages/Lancamentos.tsx`

**Interfaces:**
- Produces: `groupForReview(rows: { id: string; description: string; kind: Tx['kind']; amountCents: Cents }[], suggest: (description: string, kind: Tx['kind']) => string | null): { key: string; label: string; ids: string[]; total: Cents; kind: 'expense' | 'income'; suggestion: string | null }[]` — por `merchantKey` e tipo (gasto/estorno = expense, receita = income), maior grupo primeiro, depois maior total.
- Consumes: `autoCategory`, `suggestFromHistory`, `useSaveRule`, `useBulkUpdate`.

- [ ] Testes autoCategory: "AMAZON BR *A", "MERCADOLIVRE*M", "SUPERGASBRA", "PIX QRS TELEFONICA", "STEAM", "HOTEL OCEAN", "RECEITA FED", "OUTBACK" sugerem as categorias certas (nomes da árvore padrão); categoria inexistente → null.
- [ ] Testes groupForReview: agrupa variações do mesmo estabelecimento; separa gasto de receita; ordena por quantidade.
- [ ] Ver falhar; implementar; ver passar.
- [ ] `RevisarLote`: no modo `?revisar=1`, lista de grupos (nome, N, total, select de categoria já com a sugestão, checkbox "fazer sempre assim" marcado, botão "Aplicar a N"). Aplicar = bulk `category_id` + `needs_review:false` nos ids do mesmo tipo da categoria e, com o checkbox, `useSaveRule({ pattern: key, category_id, scope: null })`. Botão "Ver um a um" mostra a lista atual.
- [ ] e2e: grupo de 2 lançamentos iguais vira categorizado com um toque e sai de "a revisar".
- [ ] Commit.

### Task 4: Migração — entradas previstas e recusas

**Files:** Create `supabase/migrations/20261230000001_entradas_previstas.sql`, `tests/db/fase10.test.ts`

**Interfaces:**
- Produces: `financas.income_plans(id, household_id, owner_id, description 1–80, amount_cents > 0, varies bool, day 1–31, account_id null→accounts do dono, archived, created_at, updated_at)`; trigger `financas_private.set_income_plan_owner()` (dono = auth.uid() no insert, casa do dono, conta do mesmo dono, dono não muda). RLS: select `can_read_user_data(owner_id)`; insert/update/delete `owner_id = auth.uid()` ou `can_edit_user_data(owner_id)`; grants select/insert/update/delete a authenticated.
- Produces: `financas.user_preferences.dismissed text[] default '{}'` (≤ 200, chaves 1–80), validado no `set_preferences_owner`.

- [ ] Testes db: Eduardo cria e lê a sua; Camila não vê a dele; Eduardo (aal2, permissão de leitura) vê a dela e não edita; anon nada; conta de outra pessoa recusada; `dismissed` grava e chave longa é recusada.
- [ ] `npm run db:reset && npm run test:db` → passa.
- [ ] Commit.

### Task 5: Entradas previstas (Planejar → Entradas) e saldo previsto

**Files:** Create `src/domain/incomePlans.ts` (+ test), `src/data/incomePlans.ts`, `src/components/plan/Entradas.tsx`; Modify `src/pages/Planejar.tsx`, `src/data/homeMoney.ts`, `src/data/homePrefs.ts` (ler/gravar `dismissed`)

**Interfaces:**
- Produces: `interface IncomePlan { id: string; description: string; amountCents: Cents; varies: boolean; day: number; archived: boolean }`
- Produces: `suggestIncomePlans(incomes: { date: IsoDate; amountCents: Cents; description: string }[], existing: IncomePlan[], dismissed: ReadonlySet<string>): { key: string; description: string; day: number; amountCents: Cents; varies: boolean }[]` — chave `income:<merchantKey>|<dia>`; ≥ 2 meses; agrupa dias ≤ 4; ignora rendimentos < R$ 50.
- Produces: `receivedIn(plan, incomes, month): boolean` (mesma origem, ±7 dias do dia, valor mais próximo, cada entrada usada uma vez).
- Produces: `expectedIncomeEvents(plans, incomes, today, until): { date: IsoDate; amountCents: Cents; title: string }[]`.
- Produces (data): `useIncomePlans(ownerId)`, `useSaveIncomePlan()`, `useArchiveIncomePlan()`; `useHomePrefs().dismissed`, `dismiss(key)`.

- [ ] Testes: mesma origem nos dias 13 e 15 → uma sugestão (≤ 4 dias); nos dias 13 e 30 → duas; valor = mais recente; `varies` quando diferença > 5%; dispensada não volta; já cadastrada não sugere; recebida conta; dia 31 em fevereiro vira 28; eventos só futuros não recebidos.
- [ ] Ver falhar; implementar; ver passar.
- [ ] UI aba "Entradas" (só visão Meu): sugestões (Criar / Agora não), lista com editar/arquivar, formulário (descrição, valor, varia, dia, conta). Saldo previsto: com entradas cadastradas, `expectedIncome` = soma das não recebidas até o fim do mês; sem nenhuma, média (como hoje).
- [ ] e2e: sugestão aparece, criar, ela some das sugestões e aparece na lista.
- [ ] Commit.

### Task 6: Linha do tempo e alerta "o saldo não cobre"

**Files:** Create `src/domain/cashflow.ts` (+ test), `src/components/home/SaldoNaoCobre.tsx`; Modify `src/data/homeMoney.ts`, `src/pages/Inicio.tsx`, `src/domain/notices.ts` (+ test), `src/components/Avisos.tsx`

**Interfaces:**
- Produces: `cashflow(start: Cents, today: IsoDate, events: { date: IsoDate; amountCents: Cents; title: string }[], days = 35): { date: IsoDate; balance: Cents; title: string }[]` (entrada positiva antes de saída no mesmo dia).
- Produces: `firstShortfall(points, today, within = 10): { date: IsoDate; title: string; missing: Cents } | null`.
- `buildNotices` ganha `shortfall` → aviso `danger` "O saldo pode não cobrir: <título> em dd/mm".

- [ ] Testes: saldo cobre → null; falta no dia 06 → data, título e quanto falta; entrada no mesmo dia cobre; falta além de 10 dias → null; saldo negativo hoje → hoje.
- [ ] Ver falhar; implementar; ver passar.
- [ ] Eventos = entradas previstas + contas a pagar minhas (não no cartão) + faturas (`total − paid`) no vencimento. Alerta no topo do Início (fora de Personalizar) com "faltam R$ X" e link para Planejar → Entradas.
- [ ] e2e: com saldo baixo e fatura maior, o alerta aparece; o axe continua limpo.
- [ ] Commit.

### Task 7: Contas fixas encontradas no extrato

**Files:** Create `src/domain/billSuggest.ts` (+ test); Modify `src/components/plan/ContasPagar.tsx`

**Interfaces:**
- Produces: `suggestBills(txs: Tx[], bills: { description: string }[], dismissed: ReadonlySet<string>, today: IsoDate): { key: string; description: string; day: number; amountCents: Cents; estimated: boolean; categoryId: string | null }[]` — gastos de conta (sem cartão, sem parcela, `kind === 'expense'`), mesma origem em ≥ 2 meses diferentes, uma por mês, ±35%; chave `bill:<merchantKey>`; ignora se já existe conta com `merchantKey` igual.
- O formulário de conta aceita valores iniciais (`initial` parcial).

- [ ] Testes: dois meses parecidos → sugestão com dia e valor do mais recente; duas no mesmo mês → não; parcelada → não; já existe → não; dispensada → não; valores diferentes > 35% → não.
- [ ] Ver falhar; implementar; ver passar.
- [ ] UI na visão Meu: caixa "Encontramos contas que se repetem" com Criar conta (abre formulário preenchido, mensal, primeiro vencimento no próximo dia) / Agora não.
- [ ] Commit.

### Task 8: Fim das parcelas

**Files:** Modify `src/domain/planning.ts` (+ test), `src/components/plan/Parcelas.tsx`

**Interfaces:**
- Produces: `installmentEndings(plans: InstallmentPlan[], today: IsoDate, months = 6): { month: YearMonth; count: number; freedCents: Cents }[]` — parcelas cujo `lastMonth` cai em cada um dos próximos `months` meses (a partir do atual); `freedCents` = soma do valor mensal delas.

- [ ] Testes: duas terminam em janeiro → `{month:'2027-01', count:2, freed}`; mês sem término fica fora.
- [ ] Ver falhar; implementar; ver passar. UI: resumo no topo de Parcelas "<Mês>: acabam N parcelas · libera R$ X por mês a partir de <mês seguinte>".
- [ ] Commit.

### Task 9: Lembrete para importar e lembretes no celular

**Files:** Create `src/domain/importReminders.ts` (+ test); Modify `src/domain/notices.ts`, `src/components/Avisos.tsx`, `src/domain/reminders.ts` (+ test), `src/push/reminderJob.ts` (+ test), `supabase/functions/financas-lembretes/index.ts`

**Interfaces:**
- Produces: `importReminders({ cards, accounts, batches, today }): { key: string; kind: 'card' | 'account'; name: string; since: IsoDate }[]` — cartão: depois do fechamento mais recente (`cutoffDate`), sem lote do cartão com `period_end >= fechamento`; conta corrente: último lote da conta com `created_at` > 7 dias (ou nenhum lote, com a conta já tendo lançamentos importados).
- `remindersFor` ganha `shortfall?: { date: IsoDate; title: string } | null` (texto sem valor, a até 3 dias) e `closedYesterday?: string[]` (nomes dos cartões que fecharam ontem → "A fatura do <cartão> fechou: hora de importar").
- `planPushes` calcula ambos por pessoa (contas e entradas previstas carregadas na função).

- [ ] Testes: cartão fechou ontem e sem lote → lembrete; com lote → nada; conta com último lote de 8 dias → lembrete; mensagens sem "R$".
- [ ] Ver falhar; implementar; ver passar. Função: carregar `accounts` (checking/cash, referência), `income_plans` não arquivadas e transações de conta desde a referência; `npm run build:lembretes`; publicar pelo conector; testar `send` com o segredo (resposta 200).
- [ ] Commit.

### Task 10: Fechamento

**Files:** Modify `CLAUDE.md`, `tests/e2e/acessibilidade.spec.ts`, `docs/GUIA.md`

- [ ] CLAUDE.md: seção "Rodada 2" com as regras novas (origem, busca, entradas previstas, cashflow, sugestões, `dismissed`).
- [ ] Acessibilidade: Planejar → Entradas, Lançamentos em Conta corrente e Cartões, A revisar em lote.
- [ ] Guia: como usar Entradas, Cartões por fatura e revisar em lote.
- [ ] `npm run lint && npm run typecheck && npm test && npm run test:db && npm run build && npx playwright test --trace off` → tudo passa.
- [ ] Migração em produção pelo conector; conferir advisors.
- [ ] Commit, merge na `main`, push, conferir o CI.
