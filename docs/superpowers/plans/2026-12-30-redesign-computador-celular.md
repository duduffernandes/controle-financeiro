# Redesenho computador + celular — plano de implementação

> **Para quem executa:** use superpowers:executing-plans. Passos com caixas (`- [ ]`).

**Objetivo:** aplicar as telas aprovadas (computador e celular), o login com leão 3D e o ícone novo.

**Arquitetura:** reaproveita rotas, dados e regras atuais. Primeiro a base (navegação, componentes de
layout responsivo, preferências e banco); depois uma fase por tela, sempre computador **e** celular
juntos; cálculos novos em funções puras com teste.

**Tecnologia:** React 19, TypeScript estrito, Vite 8, Tailwind 4, TanStack Query, Supabase (RLS), Vitest,
Playwright (390 e 1440) + axe.

**Spec:** `docs/superpowers/specs/2026-12-30-redesign-computador-celular-design.md` (imagens em
`docs/superpowers/specs/telas-redesign/`).

## Regras globais

- Tudo de `CLAUDE.md` (privacidade, segurança, centavos, fuso, RLS, `(select auth.uid())`).
- Migrações só em `financas` / `financas_private`; nova migração por mudança.
- Dados de teste e exemplos **fictícios**; grep de dados reais = 0 antes de cada commit.
- Textos em português; toque ≥ 44 px; WCAG AA; tela nova entra em `PAGES` do axe.
- Sem `rise`/`transition` de cor no que aparece ao abrir tela.
- Cada fase termina com: lint, typecheck, unit, db, e2e, grep; resumo ao Eduardo; publicação após o OK.

## Pontos de atenção (testes obrigatórios)

1. Letra "Maior" em 390 px sem rolagem lateral em todas as telas.
2. Janela que sobe: foco preso dentro, Esc fecha, foco volta ao botão que abriu.
3. Abas roláveis no celular: a aba ativa sempre visível ao abrir por URL (`?aba=`).
4. Ajuste de saldo não muda médias, gastos, entradas nem Casa.
5. A visão da Camila nunca mostra banco/cartão/saldo dele em nenhuma tela nova.

---

## Fase 0 — Base

### Tarefa 0.1 · Navegação e nomes
- Modificar: `src/components/Layout.tsx`, `index.html` (nada muda no nome curto), textos com
  "Importar extrato" e "Planejar" (17 arquivos em `src`), `CLAUDE.md`, `docs/GUIA.md`.
- Ordem: Início, Análise, Lançamentos, Planejamento (`short: 'Planos'`), Casa.
- Teste e2e `tests/e2e/navegacao.spec.ts`: ordem dos itens no menu (1440) e na barra (390); rótulos
  "Planos" / "Planejamento"; + mostra "Importar arquivo".

### Tarefa 0.2 · Componentes de layout
- Criar em `src/components/layout/`:
  - `PageTop.tsx` — `PageTop({ title, subtitle?, controls?, actions? })` (topo de computador e celular).
  - `Tabs.tsx` — `Tabs({ items: {id,label,badge?}[], value, onChange, label })`; `role="tablist"`;
    no celular rola e faz `scrollIntoView` da ativa; sincroniza com `?aba=` via `useTabParam(default)`.
  - `TwoCol.tsx` — `TwoCol({ main, side })`: coluna direita ≥ 1024 px; no celular `side` vai acima.
  - `Sheet.tsx` — `Sheet({ open, onClose, title, children, side?: 'right'|'center' })`: painel lateral /
    janela central no computador, janela que sobe no celular; foco preso, Esc, `aria-modal`.
  - `SelectionBar.tsx` — barra de ações em lote (escura), acima da barra de baixo no celular.
- Testes `src/components/layout/*.test.tsx` (vitest + testing-library, se já houver; senão e2e
  `zz-layout.spec.ts` temporário) para foco/Esc do `Sheet` e aba ativa visível.

### Tarefa 0.3 · Preferências do aparelho: tamanho da letra
- `src/lib/prefs.ts`: `fontScale: 'normal'|'grande'|'maior'` (padrão `normal`); `applyFontScale(s)` →
  `html` 100% / 112.5% / 125%.
- Teste `prefs.test.ts`: valor inválido vira `normal`; e2e "Maior" sem rolagem lateral (390).

### Tarefa 0.4 · Banco
- Migração `20270101000001_redesenho_base.sql`:
  - `user_preferences`: `weather_city`, `muted_notices`, `seen_notices`, `last_backup_at`; `dismissed`
    até 500; validação no gatilho de dono.
  - `category_rules`: `use_count`, `last_used_at`.
  - `transactions.kind` aceita `'adjustment'` (exige `direction`, só pessoal, só conta, sem categoria).
- Testes `tests/db/redesenho.test.ts`: cada coluna só pela própria pessoa; Camila não lê nada disso do
  Eduardo; `adjustment` não aparece em `household_expenses`; mover subcategoria (`parent_id`) mantém
  lançamentos/regras/orçamentos e recusa tipo diferente e nome repetido.
- Atualizar `src/data/*` (tipos) e `src/backup/format.ts` (colunas novas na cópia/restauração).
- Aplicar em produção pelo conector, só depois do OK da fase.

### Tarefa 0.5 · CSP do clima
- `vite.config.ts`: `connect-src` + `https://geocoding-api.open-meteo.com https://api.open-meteo.com`.
- `src/data/weather.ts`: `geocode(city): Promise<{lat,lon}|null>`, `currentWeather(lat,lon)` (sem
  cache persistente; só memória). Teste unit com `fetch` falso. `docs/SEGURANCA.md` atualizado.

## Fase 1 — Login e ícone
- `src/components/LionHero.tsx` (SVG 3D próprio, baseado em `telas-redesign/fontes/leao3d.py`, com
  patas; flutuar + inclinar com o mouse; `prefers-reduced-motion` parado).
- `AuthShell.tsx` / `Entrar.tsx`: layout aprovado; remover link "Esqueci minha senha" e o texto de acesso
  restrito; botão "mostrar" senha (`aria-pressed`). Rota `/esqueci` removida (`NovaSenha` fica para o link
  de convite/recuperação enviado pelo administrador).
- `scripts/gerar-icones.mjs` (Playwright local) gera os PNG do ícone B; `public/favicon.svg`.
- Testes: e2e login nos dois tamanhos, axe; sem "Esqueci".

## Fase 2 — Início
- `src/domain/homeSections.ts`: blocos `contas`, `faturas`, `analise`, `planejamento`, `sugestoes`
  (migrar `home_order`/`home_hidden` antigos por mapa).
- `src/domain/notices.ts`: tipos de aviso nomeados; `visibleNotices(all, muted, seen)`.
- Componentes em `src/components/home/`: `LinhaCaixas.tsx` (3 por linha / 1 por vez), cartões aprovados.
- Clima no topo (`Topo.tsx`). Texto "conta corrente" (sem "+ dinheiro") também em `SaldoPrevisto` e
  `Painel`.
- Testes: unit dos avisos visíveis; e2e Início 390/1440, mês passado, ocultar valores, Camila.

## Fase 3 — Lançamentos
- Abas com `Tabs`; `TwoCol` (filtros/resumo/ações); `Sheet` para o lançamento e filtros no celular.
- Seleção: segurar 500 ms no celular; `SelectionBar`.
- `src/domain/recurring.ts`: `detectRecurring(txs, bills, dismissed): RecurringItem[]` com selos
  (`fixa`, `aumentou`, `parecido`, `parou`, `varia`). Testes com dados fictícios.
- Aba Recorrentes; ações gravam `dismissed` ou criam `bills`.

## Fase 4 — Análise
- Topo Meu/Casa/Tudo + mês + média; 4 abas. `src/domain/compare.ts` (`compareMonths(a,b)`),
  `monthEndBalances` (vazio antes da 1ª importação). Barra clicável abre `/lancamentos?...`.
- Testes unit e e2e (detalhe de categoria abre `Sheet` no celular).

## Fase 5 — Planejamento
- Meu/Casa no topo; 6 abas. `budgetPace(spent, limit, dayOfMonth, daysInMonth)` em `planning.ts`;
  calendário de contas com filtro por dia; "✓ Paguei" usa `bill_payments`.
- Testes do ritmo e do calendário (início da semana na segunda).

## Fase 6 — Casa
- 3 abas; conversa no `Sheet`; aviso de contestação em `notices.ts`.
- e2e com Eduardo e Camila (a Camila fecha mês e registra Pix; não vê banco dele).

## Fase 7 — Contas e cartões
- 3 abas; "Conferir saldo" (`balanceAdjustment(app, banco) → {direction, amount}|null`) cria `adjustment`.
- Histórico do saldo e importações por conta; aviso de 10 dias.
- Testes unit + db + e2e.

## Fase 8 — Ajustes
- 6 abas. Clima e nome em Perfil; avisos por tipo (`muted_notices`); letra.
- Categorias com menu ⋯ e `MoverSubcategoria` (`Sheet`).
- Regras: `src/domain/ruleInsights.ts` — `suggestRules`, `overlappingRules`, `unusedRules(rules, hoje,
  meses=6)`; contagem de uso atualizada no import (`markRulesUsed`).
- Seus dados: grava `last_backup_at` ao baixar; `backupReminder(last, hoje) ` (30 dias).

## Fase 9 — Importar arquivo
- Stepper (`Arquivo / Colunas / Conferir / Pronto`, Colunas pulada para OFX/PDF); mesmo fluxo de hoje
  (`src/import/*` sem mudar regras), nova apresentação; "Aprendi com esta importação" usa `suggestRules`.
- Senha de PDF no `Sheet`, só em memória. Botão de importar fixo no celular.
- e2e com arquivos fictícios de `fixtures.ts`, nos dois tamanhos.

## Fase 10 — Fechamento
- Revisão geral de código (uma revisão do conjunto), axe em todas as telas, letra "Maior", grep, docs
  (`CLAUDE.md`, `GUIA.md`, `SEGURANCA.md`), apagar specs `zz-*`.

## Ordem de publicação
Cada fase vai para a `main` só depois do OK do Eduardo (CI verde). A migração da Fase 0 vai para
produção junto com a publicação da Fase 0.
