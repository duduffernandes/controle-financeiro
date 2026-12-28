# Visual Céu, Início personalizável e categorias em dois níveis — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar o visual do app pelo "Céu" (com leão), deixar o Início personalizável por login, criar
categorias em dois níveis com gráficos que abrem o grupo, e somar saldo previsto, próximos 30 dias,
Lançamentos com abas e central de avisos.

**Architecture:** Cores e peças comuns mudam no centro (`src/index.css`, `src/components/ui.tsx`,
`Layout.tsx`), e todas as telas herdam. Regras novas são funções puras em `src/domain/` com testes.
Duas migrações novas, só nos schemas `financas` e `financas_private`: categorias com pai, ícone e cor,
e a tabela `user_preferences`.

**Tech Stack:** React 19, TypeScript estrito, Vite 8, Tailwind 4, TanStack Query, Zod, Supabase
(Postgres + RLS), Vitest, Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-12-28-visual-ceu-design.md` (telas aprovadas:
https://claude.ai/artifact/9HLePFRmvjDfCvsB9T2Ztz, opção 1).

## Global Constraints

- Banco: tabelas em `financas.*`, funções auxiliares em `financas_private.*`. Migração nova nunca toca `public` nem outras tabelas do projeto "Pessoal" (`kdszlvnhpiwwztmgraoc`), que é a produção.
- Toda função `financas_private` nova: `security definer`, `set search_path = ''`, `execute` revogado de public/anon/authenticated; cada migração repete o bloco `revoke all on all functions in schema financas_private …` + `grant execute` dos auxiliares existentes (ver `20261226000001_economia.sql`).
- Nenhum `security definer` novo em `financas` (o teste de estrutura em `tests/db/privacidade.test.ts` só aceita `set_access_grant`).
- CSP `'self'`: fonte e ícones empacotados no app; nada baixado de fora.
- WCAG AA no claro e no escuro (`tests/e2e/acessibilidade.spec.ts`); toque ≥ 44 px; ícone + texto, nunca só cor.
- `prefers-reduced-motion: reduce` desliga todas as animações.
- Dinheiro em centavos inteiros; `Money` respeita "ocultar valores" em tudo que for novo.
- Textos em português; nomes de categorias exatamente como na tabela da spec §7.9.
- Paleta Céu (claro): paper `#EEF3FA`, card `#FFFFFF`, card2 `#F4F7FC`, ink `#0F1B2D`, muted `#5B6B80`, line `#E3E9F2`, brand `#1B5FD9` (texto branco), ok `#0F7A45`, bad `#C8324A`, warn `#A85700`; selos: ok-bg `#E3F5EB`, bad-bg `#FCE7EA`, warn-bg `#FFF1DC`, neutral-bg `#EEF1F6`.
- Visão **Casa** usa só `household_expenses`; nunca mistura dados pessoais.
- "Quem vê o quê", aviso de 2FA e alertas (atrasada/vence hoje/orçamento) não podem ser desligados.

## Review Focus

1. **Nomes de categoria na produção diferentes da lista** (renomeados, criados pela casa, arquivados): a migração não pode falhar; desconhecida vira grupo próprio, arquivada continua arquivada, ids nunca mudam. → teste em Task 2.
2. **Lançamento no grupo que depois ganha subcategorias**: aparece como "<Grupo> (geral)" e entra no total do grupo. → teste em Task 3.
3. **Sem linha em `user_preferences`, sem rede ou com chave desconhecida**: tudo aparece (padrão), sem erro. → teste em Task 6.
4. **"Ocultar valores" ligado**: rosca, barras, saldo previsto, 30 dias, sino e resumo de Lançamentos não mostram nenhum valor. → teste e2e em Task 8.
5. **Camila (membro) ao personalizar**: não consegue esconder "Quem vê o quê"; a escolha dela não muda a do Eduardo. → teste db e e2e em Task 6.

---

### Task 1: Base visual Céu (cores, fonte, leão, ícones, peças, menu)

**Files:**
- Modify: `src/index.css`, `src/components/ui.tsx`, `src/components/Money.tsx`, `src/components/Layout.tsx`, `src/components/charts.tsx` (só cores), `index.html`, `package.json`
- Create: `src/components/icons.tsx`, `src/components/Lion.tsx`, `src/domain/indicators.ts`, `src/domain/indicators.test.ts`, `scripts/gerar-icones.mjs`
- Replace: `public/favicon.svg`, `public/pwa-192.png`, `public/pwa-512.png`, `public/pwa-512-maskable.png`, `public/apple-touch-icon.png`

**Interfaces:**
- Produces: `Icon({ name: IconName; size?: number; className?: string })` com `IconName` = `'home'|'list'|'users'|'calendar'|'coins'|'plus'|'eye'|'eyeOff'|'bell'|'gear'|'up'|'down'|'equal'|'risk'|'danger'|'check'|'chevronLeft'|'chevronRight'|'upload'|'search'|'wallet'|'card'|'bank'|'house'|'cart'|'utensils'|'car'|'heart'|'sparkles'|'bag'|'plane'|'tv'|'book'|'paw'|'percent'|'receipt'|'gift'|'dots'|'briefcase'|'trendingUp'|'sliders'` (caminhos SVG próprios, traço 2, `aria-hidden`).
- Produces: `Lion({ size?: number; decorative?: boolean })`.
- Produces: `type IndicatorKind = 'up_bad'|'down_good'|'up_good'|'down_bad'|'equal'|'risk'|'danger'|'paid'`; `indicatorFor(vs: VsAverage, goodWhen: 'up'|'down'): IndicatorKind | null` em `src/domain/indicators.ts`.
- Produces: `Pill({ kind: IndicatorKind; children: ReactNode })` e `Card({ children; className?; as? })` em `ui.tsx`; `Money` ganha `size?: 'hero'|'lg'|'md'` (R$ e centavos menores).
- Produces: tokens Tailwind novos `--color-card2`, `--color-ok-bg`, `--color-bad-bg`, `--color-warn-bg`, `--color-neutral-bg`, e `.rise`, `.grow`, `.pop` em `index.css`.

- [ ] **Step 1: teste de `indicatorFor`**: `verdict 'above'` + `goodWhen 'down'` → `'up_bad'`; `'below'` + `'down'` → `'down_good'`; `'above'` + `'up'` → `'up_good'`; `'below'` + `'up'` → `'down_bad'`; `'within'` → `'equal'`; `verdict null` → `null`.
- [ ] **Step 2:** `npx vitest run --project unit src/domain/indicators.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** implementar `indicatorFor`; trocar `Delta` em `charts.tsx` para usar `Pill` + `indicatorFor`.
- [ ] **Step 4:** paleta Céu no `@theme` de `index.css`; `.dark` = "Céu à noite" (marinho; ponto de partida: paper `#0B1220`, card `#121B2E`, card2 `#18233A`, ink `#E8EEF8`, muted `#9FB0C8`, line `#22304A`, brand `#6EA2FF` com texto `#0B1220`, ok `#6FD39C`, bad `#FF8A9B`, warn `#F3B865`; ajustar até o axe passar). `--font-sans` começa por `'Plus Jakarta Sans'`. Animações com `@media (prefers-reduced-motion: reduce)` desligando.
- [ ] **Step 5:** `npm i @fontsource-variable/plus-jakarta-sans` e importar em `src/main.tsx`; conferir que o build gera a fonte em `dist/assets` (sem URL externa).
- [ ] **Step 6:** `icons.tsx`, `Lion.tsx` (mesmo desenho das telas de exemplo: juba `#F2A93B`, rosto `#FFE2A8`, traços `#0F1B2D`), `favicon.svg` = leão; `scripts/gerar-icones.mjs` rasteriza o SVG com o Playwright local nos 4 PNGs (maskable com margem de 20% e fundo `#1B5FD9`); rodar uma vez e versionar os PNGs.
- [ ] **Step 7:** `ui.tsx`: Button em pílula (`rounded-full`, `min-h-12`, `active:scale-[.97]`), variantes com as cores novas; `Notice` com ícone (risk/danger/check/info) e fundo `*-bg`; `Section` vira cartão; `Card` e `Pill` novos.
- [ ] **Step 8:** `Layout.tsx`: celular = topo com leão, saudação por hora ("Bom dia/Boa tarde/Boa noite") + nome, olho, sino (placeholder sem contagem, Task 9 completa), engrenagem; menu cápsula flutuante (`fixed bottom-4 left-4 right-20`, 5 ícones com `aria-label` e item ativo com fundo `card2`), "+" redondo à direita. Computador: lateral com leão e itens arredondados. Manter "Pular para o conteúdo" e `onForm`.
- [ ] **Step 9:** `npm run lint && npm run typecheck && npm test` → tudo passa.
- [ ] **Step 10:** `npm run build && npx playwright test --trace off tests/e2e/acessibilidade.spec.ts tests/e2e/base.spec.ts` → passa (ajustar seletores do menu se o texto mudou para `aria-label`).
- [ ] **Step 11:** commit `Visual Céu: cores, fonte, leão, ícones e menu`.

### Task 2: Migração de categorias em dois níveis

**Files:**
- Create: `supabase/migrations/20261228000001_categorias_grupos.sql`, `tests/db/fase8.test.ts`

**Interfaces:**
- Produces: colunas `financas.categories.parent_id uuid null references financas.categories(id)`, `icon text not null default 'dots'` (check: um dos `IconName` de categoria: `house,cart,utensils,car,heart,sparkles,bag,plane,tv,book,paw,percent,receipt,gift,dots,briefcase,trendingUp,wallet`), `color text not null default 'slate'` (check em `blue,green,orange,purple,cyan,pink,red,amber,teal,indigo,slate,lime`).
- Produces: único `(household_id, kind, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name))` no lugar do antigo `(household_id, kind, name)`.
- Produces: trigger `b_categories_parent` (`financas_private.check_category_parent`): pai da mesma casa e mesmo `kind`; pai não pode ter pai; categoria com filhas não pode ganhar pai; categoria não é pai dela mesma.
- Produces: `financas_private.seed_default_categories(uuid)` com a lista da spec §7.9 (grupos com ícone/cor fixos: Moradia house/purple, Alimentação utensils/orange, Transporte car/blue, Saúde heart/red, Cuidados pessoais sparkles/pink, Compras bag/indigo, Lazer e viagens plane/teal, Assinaturas tv/cyan, Educação book/amber, Pets paw/lime, Financeiro percent/slate, Impostos receipt/slate, Doações gift/pink, Outros dots/slate; receitas Salário briefcase/green, Renda extra trendingUp/green, Rendimentos trendingUp/teal, Presentes recebidos gift/green, Outras receitas wallet/green).
- Produces: bloco de migração dos dados existentes por casa (DO loop sobre `financas.households`), na ordem: renomear `Restaurantes e delivery`→`Restaurantes` e `Tarifas e juros`→`Tarifas bancárias` e `Lazer`→`Lazer e viagens` (se o destino não existir); criar grupos que faltam; pôr `Mercado`/`Restaurantes` sob Alimentação e `Tarifas bancárias` sob Financeiro; criar as subcategorias que faltam; dar ícone/cor aos grupos conhecidos. Nunca `delete`; ids preservados.

- [ ] **Step 1: testes em `tests/db/fase8.test.ts`** (padrão de `fase6.test.ts`, `resetFixtures` + `signIn`):
  - `categorias padrão em dois níveis`: Eduardo lê grupo "Alimentação" com filhas exatamente `['Delivery','Mercado','Padaria e lanches','Restaurantes']` (ordenadas por nome); receitas têm `parent_id` nulo.
  - `migração preserva ids`: em SQL de preparação, criar casa com as categorias ANTIGAS + uma `"Viagem de férias"` criada pela casa e uma arquivada `"Pets"`, um lançamento em "Restaurantes e delivery", e rodar o bloco de migração (expor o bloco como `financas_private.migrate_categories_v2(uuid)`, sem execute para authenticated) → mesmo id agora se chama "Restaurantes" com pai "Alimentação"; "Viagem de férias" é grupo (`parent_id` nulo, ícone `dots`); "Pets" continua `archived = true`; rodar a função de novo não muda nada.
  - `pai inválido é recusado`: pai de outra casa (intruso) → erro; pai `income` para filha `expense` → erro; neto (pai que já tem pai) → erro.
  - `mesmo nome em pais diferentes pode`: "Manutenção" sob Moradia e sob Transporte coexistem; repetido no mesmo pai → erro de único.
  - `ícone e cor fora da lista` → erro de check.
- [ ] **Step 2:** `npx supabase db reset && npx vitest run --project db tests/db/fase8.test.ts` → FAIL.
- [ ] **Step 3:** escrever a migração (`migrate_categories_v2(p_household uuid)` + `select … from financas.households`; `seed_default_categories` novo idempotente; repetir bloco de revoke/grant dos auxiliares).
- [ ] **Step 4:** `npx supabase db reset && npm run test:db` → todos passam (inclusive os antigos de privacidade e estrutura).
- [ ] **Step 5:** commit `Categorias em grupos e subcategorias (banco)`.

### Task 3: Árvore de categorias no app

**Files:**
- Create: `src/domain/categoryTree.ts`, `src/domain/categoryTree.test.ts`, `src/components/CategoryIcon.tsx`, `src/components/CategorySelect.tsx`
- Modify: `src/data/finance.ts`, `src/pages/Lancamento.tsx`, `src/pages/Lancamentos.tsx`, `src/pages/Importar.tsx`, `src/components/plan/Orcamento.tsx`, `src/components/RegrasCategoria.tsx`, `src/domain/savings.ts`, `src/domain/savings.test.ts`, `src/backup/format.ts`, `src/backup/format.test.ts`

**Interfaces:**
- Consumes: colunas da Task 2.
- Produces: `Category` (zod) com `parent_id: uuid | null`, `icon: string`, `color: string`.
- Produces em `categoryTree.ts`:
  - `interface CatNode { id: string; name: string; kind: 'expense'|'income'; icon: string; color: string; archived: boolean; parentId: string | null; children: CatNode[] }`
  - `buildTree(cats: CatLite[]): CatNode[]` (grupos por `sort_order`, filhas por nome)
  - `groupIdOf(cats: CatLite[], id: string | null): string | null`
  - `labelOf(cats: CatLite[], id: string | null): string` → `"Alimentação › Mercado"`, grupo só `"Alimentação"`, nulo `"Sem categoria"`
  - `rollupDrivers(drivers: Driver[], cats: CatLite[], groupId: string | null): Driver[]` — `groupId` nulo soma por grupo; com `groupId` devolve as filhas do grupo + linha `"(geral)"` (`categoryId` = o próprio grupo) quando houver valor lançado direto no grupo. Ordenado por `current` desc.
  - `const COLOR_HEX: Record<string, { fg: string; bg: string }>` (claro) e `COLOR_HEX_DARK` — cores dos grupos.
- Produces: `CategoryIcon({ categoryId, size? })` (bolinha com ícone do grupo), `CategorySelect({ value, onChange, kind, id, label })` com `<optgroup>` por grupo (o grupo também selecionável como "<Grupo> (geral)").
- Produces: em `savings.ts`, `isFee` usa `groupName === 'Financeiro'` além da regex de descrição; `categoryName` vira `categoryLabel`.
- Produces: `format.ts` exporta `parent_id`, `icon`, `color`; `planRestore` cria grupo antes da filha e mapeia pai por nome.

- [ ] **Step 1: testes de `categoryTree`**: árvore com Alimentação{Mercado, Restaurantes} e Moradia{}; `labelOf(Mercado)` = `'Alimentação › Mercado'`; `rollupDrivers` com Mercado 100/avg 80, Restaurantes 50/avg 70 e 30/avg 0 direto em Alimentação → no nível de grupos: Alimentação `current 180, average 150, diff 30`; no grupo Alimentação: `['Mercado','Restaurantes','Alimentação (geral)']` com os valores próprios.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** rodar → PASS.
- [ ] **Step 5:** trocar todos os `<select>` de categoria por `CategorySelect` e todos os nomes exibidos por `labelOf`; orçamento: categoria pode ser grupo; gasto do orçamento de grupo = soma grupo + filhas (ajustar `useMonthlyByCategory` para somar no grupo também). Atualizar `savings.test.ts` (tarifa pelo grupo Financeiro) e `format.test.ts` (ida e volta com pai).
- [ ] **Step 6:** `npm run lint && npm run typecheck && npm test` → passa; `npm run build && npx playwright test --trace off` → passa (ajustar testes que procuram "Restaurantes e delivery" ou "Tarifas e juros").
- [ ] **Step 7:** commit `Categorias em grupos no app`.

### Task 4: Ajustes › Categorias em árvore

**Files:**
- Modify: `src/pages/Ajustes.tsx`, `src/data/finance.ts` (`useSaveCategory` aceita `parent_id`, `icon`, `color`)
- Test: `tests/e2e/fase8.spec.ts` (criar)

- [ ] **Step 1: teste e2e `categorias em grupos`** (390 e 1440): em Ajustes, abrir "Alimentação", adicionar subcategoria "Feira" → aparece sob Alimentação; trocar a cor do grupo "Outros" para `teal` → bolinha muda (atributo `data-color="teal"`); arquivar "Feira" → some da lista de escolha em "Novo lançamento".
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar lista em árvore (grupo com ícone, nome, botão "Editar" que abre ícone/cor/nome/arquivar; dentro, subcategorias com renomear/arquivar e "Adicionar subcategoria"); "Novo grupo" no fim. **Step 4:** rodar → PASS + axe.
- [ ] **Step 5:** commit `Ajustes: categorias em grupos`.

### Task 5: Sugestão automática de categoria na importação

**Files:**
- Create: `src/import/autoCategory.ts`, `src/import/autoCategory.test.ts`
- Modify: `src/pages/Importar.tsx` (ou `src/import/plan.ts`, onde a categoria da revisão é decidida)

**Interfaces:**
- Produces: `autoCategory(description: string, cats: CatLite[]): string | null` — devolve o id da subcategoria (por nome exato da spec §7.10, só se existir e não estiver arquivada).
- Ordem de decisão na revisão: regra da pessoa (`applyRules`) > `autoCategory` > nenhuma (`needs_review` como hoje).

- [ ] **Step 1: testes**: `'IFOOD *RESTAURANTE X'`→Delivery; `'POSTO IPIRANGA 123'`→Combustível; `'UBER *TRIP'` e `'99APP'`→App e táxi; `'NETFLIX.COM'`→Streaming; `'DROGASIL 0045'`→Farmácia; `'SMART FIT'`→Academia e esporte; `'IOF COMPRA EXTERIOR'`→IOF; `'PADARIA ESTRELA'`→Padaria e lanches; `'LOJA QUALQUER'`→`null`; subcategoria arquivada → `null`; regra da pessoa vence o automático (teste no módulo que combina).
- [ ] **Step 2:** FAIL. **Step 3:** implementar (lista de pares `RegExp`→nome, sem acento/caixa, via `norm` já usado em `savings.ts`). **Step 4:** PASS.
- [ ] **Step 5:** commit `Importação sugere a categoria sozinha`.

### Task 6: Início personalizável (por login)

**Files:**
- Create: `supabase/migrations/20261228000002_preferencias.sql`, `src/data/homePrefs.ts`, `src/domain/homeSections.ts`, `src/domain/homeSections.test.ts`, `src/components/home/Personalizar.tsx`
- Modify: `tests/db/fase8.test.ts`, `tests/e2e/fase8.spec.ts`, `src/pages/Inicio.tsx`

**Interfaces:**
- Produces (banco): `financas.user_preferences(owner_id uuid primary key default auth.uid() references auth.users on delete cascade, home_hidden text[] not null default '{}' check (cardinality(home_hidden) <= 30), updated_at timestamptz not null default now())`; trigger `financas_private.set_preferences_owner` força `owner_id := auth.uid()` e `updated_at := now()`; RLS select/insert/update/delete só `owner_id = (select auth.uid()) and financas_private.mfa_ok()`; `grant select, insert, update, delete … to authenticated`; nada para anon. `deleteMyData` (Fase 7) também apaga a linha.
- Produces: `HOME_SECTIONS` em `homeSections.ts`: chaves e rótulos na ordem da spec §7.3 — `saldo` "Saldo em conta corrente", `previsto` "Saldo previsto para o fim do mês", `faturas` "Faturas dos cartões", `resumo` "Resumo do mês", `media` "Mês contra a média", `custoMes` "Meu custo por mês", `rosca` "Pra onde foi o dinheiro", `categorias` "Categorias contra a média", `dias30` "Próximos 30 dias", `sugestao` "Principal sugestão"; `visibleSections(hidden: readonly string[]): Set<HomeSectionKey>` (ignora chaves desconhecidas).
- Produces: `useHomePrefs(): { hidden: string[]; isVisible(k: HomeSectionKey): boolean; setHidden(next: string[]): void; loading: boolean }` (upsert com `onConflict: 'owner_id'`; atualização otimista; erro mostra toast e volta).
- Produces: `Personalizar` — botão "Personalizar" (ícone `sliders`) que abre `<dialog>` com um `role="switch"` por seção, "Restaurar padrão" e "Pronto".

- [ ] **Step 1: testes**: unit `visibleSections(['rosca','xyz'])` não tem `rosca` e tem as outras 9; db: Eduardo grava `['rosca']` e lê de volta; Camila não lê a linha do Eduardo (0 linhas) e não consegue gravar com `owner_id` dele (fica com o dela); anônimo recebe erro de permissão; e2e: desligar "Pra onde foi o dinheiro", recarregar → continua desligado; entrar como Camila → a rosca dela aparece; "Quem vê o quê" não está na lista de interruptores e continua visível.
- [ ] **Step 2:** FAIL. **Step 3:** implementar migração, hook, componente; cada seção do Início renderiza só se `isVisible`. **Step 4:** `npx supabase db reset && npm run test:db && npm test && npm run build && npx playwright test --trace off tests/e2e/fase8.spec.ts` → PASS.
- [ ] **Step 5:** commit `Início personalizável por login`.

### Task 7: Cálculos novos (saldo previsto, 30 dias, avisos)

**Files:**
- Modify: `src/domain/dashboard.ts`, `src/domain/dashboard.test.ts`
- Create: `src/domain/notices.ts`, `src/domain/notices.test.ts`

**Interfaces:**
- Consumes: `cardInvoices`, `openOccurrences`, `budgetStatus` (`planning.ts`), `currentBalance` (`rules.ts`).
- Produces: `projectedBalance(p: { balance: Cents; incomeThisMonth: Cents; incomeAverageFullMonth: Cents | null; billsDueRest: Cents; invoicesDueRest: Cents }): { projected: Cents; expectedIncome: Cents }` — `expectedIncome = max(0, (incomeAverageFullMonth ?? 0) − incomeThisMonth)`; `projected = balance + expectedIncome − billsDueRest − invoicesDueRest`.
- Produces: `next30Days(p: { today: IsoDate; bills: BillOccurrence[]; invoices: { cardId: string; cardName: string; due: IsoDate; amount: Cents; state: Invoice['state'] }[] }): Upcoming[]` com `Upcoming = { key: string; date: IsoDate; title: string; subtitle: string; amount: Cents; kind: 'bill'|'invoice'; state: 'overdue'|'today'|'soon'|'upcoming' }` — inclui atrasadas, de hoje até hoje+30, ordenado por data; `soon` = até 3 dias; fatura com valor ≤ 0 fica fora.
- Produces: `buildNotices(p: { upcoming: Upcoming[]; budgets: { id: string; name: string; level: 'ok'|'warn'|'over'; pct: number }[]; toReview: number; closedInvoices: { cardName: string; due: IsoDate; amount: Cents }[] }): Notice[]` com `Notice = { key: string; tone: 'danger'|'risk'; title: string; href: string }`; ordem: perigo antes de risco.

- [ ] **Step 1: testes**: previsto com saldo 500000, receita no mês 0, média 850000, contas 250000, faturas 119590 → `projected 880410`, `expectedIncome 850000`; receita já acima da média → `expectedIncome 0`; média nula → `0`. 30 dias: conta atrasada de ontem entra como `overdue`, conta de hoje+31 fica fora, fatura em hoje+2 é `soon`. Avisos: conta atrasada → `danger` "Conta atrasada: Aluguel"; orçamento 85% → `risk`; 3 a revisar → `risk` "3 lançamentos a revisar" com `href '/lancamentos?revisar=1'`; nada → `[]`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS.
- [ ] **Step 5:** commit `Cálculos: saldo previsto, próximos 30 dias e avisos`.

### Task 8: Início no visual Céu com os três gráficos

**Files:**
- Modify: `src/pages/Inicio.tsx`, `src/components/home/Painel.tsx`, `src/components/charts.tsx`
- Create: `src/components/home/CategoriasDrill.tsx`, `src/components/home/Rosca.tsx`, `src/components/home/Proximos30.tsx`, `src/components/home/SaldoPrevisto.tsx`
- Test: `tests/e2e/fase8.spec.ts`, `tests/e2e/fase5.spec.ts` (textos)

**Interfaces:**
- Consumes: `rollupDrivers`, `CategoryIcon`, `COLOR_HEX` (Task 3); `HOME_SECTIONS`/`useHomePrefs` (Task 6); `projectedBalance`, `next30Days` (Task 7); `Pill`, `Money size` (Task 1); `compareMonth(...).all` (já existe).
- Produces: `CategoriasDrill({ drivers: Driver[]; cats: CatLite[]; month; partialDay; linkOf })` — estado interno `openGroup: string | null`; nível grupos: botão por grupo `aria-label="Abrir <Grupo>"`; nível grupo: título, botão "← Todos os grupos", linhas das filhas.
- Produces: `Rosca({ items: { id: string; name: string; cents: Cents; color: string }[]; total: Cents; onPick(id) | undefined; title: string })` — SVG com fatias, centro com total (ou "R$ •••"), legenda numerada que é a versão em texto (botões quando `onPick`); vazio → "Nenhum gasto neste mês ainda".
- Ordem final do Início: topo (2FA se faltar) → alertas sempre visíveis → `saldo` → `previsto` → `faturas` → `resumo` → bloco de análise com Meu/Casa + 3/6/12 (`media`, `custoMes`, `rosca`, `categorias`) → `dias30` → `sugestao` → "Quem vê o quê"; botão "Personalizar" no cabeçalho.

- [ ] **Step 1: testes e2e** com dados fictícios (padrão do seed de `fase5.spec.ts`, incluindo Mercado e Restaurantes sob Alimentação e Combustível sob Transporte): região "Categorias contra a média" mostra "Alimentação"; clicar "Abrir Alimentação" → mostra "Mercado" e "Restaurantes" e o botão "← Todos os grupos"; clicar no botão → volta a "Alimentação"; mesma coisa pela legenda da rosca; "Próximos 30 dias" lista o aluguel com o selo de risco; com "Ocultar valores" ligado, nenhuma região do Início contém `R$ ` seguido de dígito (`/R\$\s?\d/`); sem rolagem horizontal em 390 px; axe claro/escuro no Início.
- [ ] **Step 2:** FAIL. **Step 3:** implementar os componentes, restilizar `SaldoContaCorrente`, `FaturasCartoes`, `ResumoMes` com `Card`/`Pill`/`Money size`; "Meu custo por mês" = `ColumnChart` existente com cores Céu; trocar "Contas a pagar nos próximos 7 dias" por `Proximos30`; remover "Próximos vencimentos" antigo. **Step 4:** `npm run build && npx playwright test --trace off` → tudo passa.
- [ ] **Step 5:** capturas 390/1440/escuro como na fase anterior (script em scratchpad) e conferir visualmente contra a tela de exemplo.
- [ ] **Step 6:** commit `Início no visual Céu com gráficos que abrem o grupo`.

### Task 9: Central de avisos no sino

**Files:**
- Create: `src/components/Avisos.tsx`
- Modify: `src/components/Layout.tsx`
- Test: `tests/e2e/fase8.spec.ts`

**Interfaces:**
- Consumes: `buildNotices`, `next30Days` (Task 7); hooks de contas, faturas, orçamentos e lançamentos `needs_review` já existentes.
- Produces: `AvisosButton()` — sino com contador (`aria-label="Avisos: 3"` ou `"Avisos: nenhum"`), abre `<dialog>` com a lista (ícone `danger`/`risk` + texto + link) ou "Tudo em dia" com ícone `check`.

- [ ] **Step 1: teste e2e**: com uma conta atrasada e um lançamento a revisar, o sino diz "Avisos: 2"; abrir → "Conta atrasada: …" e "1 lançamento a revisar"; clicar no segundo → vai para Lançamentos filtrado.
- [ ] **Step 2:** FAIL. **Step 3:** implementar (calcular só com os dados que a pessoa já carrega; sem tabela). **Step 4:** PASS + axe.
- [ ] **Step 5:** commit `Central de avisos no sino`.

### Task 10: Lançamentos com resumo e abas

**Files:**
- Modify: `src/pages/Lancamentos.tsx`
- Test: `tests/e2e/fase8.spec.ts`, testes existentes que usam a lista

**Interfaces:**
- Consumes: `CategoryIcon`, `rollupDrivers`/`buildTree` (Task 3), `budgetStatus`, `Money size`, `Pill`.
- Produces: `?aba=categorias|transacoes` (padrão `transacoes`, para não quebrar links antigos); resumo "Entradas / Saídas / Resultado" do mês filtrado; aba Categorias = grupos com total do mês, barra de orçamento quando houver (`de R$ X`), tocar abre filhas e lista dos lançamentos daquele grupo (reusa o filtro `categoria=`); aba Transações = lista atual agrupada por dia com cabeçalho `HOJE, 22 DEZ` / `ONTEM, 21 DEZ` / `20 DEZ` e total do dia.

- [ ] **Step 1: teste e2e**: resumo mostra Entradas/Saídas/Resultado com os valores do seed; aba Categorias lista "Alimentação" com total e "de R$ …" quando há orçamento; abrir mostra "Mercado"; aba Transações tem cabeçalho "HOJE," para lançamento de hoje.
- [ ] **Step 2:** FAIL. **Step 3:** implementar mantendo filtros, busca, seleção em massa e "A revisar". **Step 4:** `npx playwright test --trace off` → tudo passa.
- [ ] **Step 5:** commit `Lançamentos com resumo e abas`.

### Task 11: Restilizar as demais telas, documentação e entrega

**Files:**
- Modify: `src/pages/{Casa,Contas,Planejar,Economizar,Importar,Lancamento,Ajustes,Entrar,EsqueciSenha,NovaSenha,VerificarCodigo}.tsx`, `src/components/{AuthShell,AcertoCasa,SeusDados,plan/*,save/*}.tsx` (só classes e ícones), `CLAUDE.md`, `docs/GUIA.md`, `docs/SEGURANCA.md`

- [ ] **Step 1:** trocar cartões e botões manuais por `Card`/`Button`/`Pill`/`CategoryIcon`; tela de entrada com o leão. Sem mudar comportamento.
- [ ] **Step 2:** `npm run lint && npm run typecheck && npm test && npx supabase db reset && npm run test:db && npm run build && npx playwright test --trace off` → tudo passa (24+ e2e, axe claro/escuro em todas as telas).
- [ ] **Step 3:** CLAUDE.md: trocar `public.`/`private.` por `financas.`/`financas_private.` e o projeto de produção ("Pessoal", compartilhado: migrações só nesses schemas); seção nova "Visual Céu e Início personalizável" (tokens, `icons.tsx`, `Lion`, `Pill`/`indicatorFor`, `user_preferences`, `HOME_SECTIONS`, categorias em dois níveis, `rollupDrivers`, `autoCategory`, `notices`). GUIA.md: como personalizar o Início, abrir grupos no gráfico e o sino. SEGURANCA.md: `user_preferences` na lista de tabelas.
- [ ] **Step 4:** aplicar as duas migrações em produção pelo conector do Supabase no projeto `kdszlvnhpiwwztmgraoc` (só depois de tudo verde localmente); conferir com SQL só de leitura: categorias com pai, `user_preferences` com RLS ativa, nenhum `security definer` novo em `financas`, advisors de segurança sem alerta novo.
- [ ] **Step 5:** commit `Visual Céu nas demais telas e documentação`, push na `main`, acompanhar o CI até `testes` e `publicar` = success (rerun se for conflito de porta do runner).
- [ ] **Step 6:** capturas finais (celular, computador, escuro) e relatório ao Eduardo em português, com como testar e pedido de ok.
