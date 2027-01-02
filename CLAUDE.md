# Controle Financeiro Fernandes Wanderley — regras permanentes

App web (PWA) de finanças do casal **Eduardo** (administrador) e **Camila** (membro).
Converse com o usuário sempre em **português do Brasil**, em linguagem simples: ele não é programador.
A especificação completa está em `docs/ESPECIFICACAO.md`. Trabalhe por fases; ao fim de cada uma,
rode os testes, mostre o resultado, explique como testar e espere o ok.

## Privacidade (regra mais importante)

- Cada pessoa tem seu login. Dados **pessoais** (contas, cartões, saldos, renda, lançamentos,
  orçamentos, metas) são privados por padrão.
- **Exceção combinada com o usuário:** o administrador (Eduardo) **vê** os dados pessoais da Camila
  (sem editar). Isso é uma linha em `access_grants`, não regra fixa no código. O administrador pode
  ligar, em Ajustes: editar os dados dela; ela ver os dele; ela editar os dele.
  - Acesso a dados de OUTRA pessoa exige sempre sessão **aal2** (TOTP) e permissão em `access_grants`.
  - Só o administrador com aal2 altera permissões (`financas.set_access_grant`).
  - O app da Camila sempre mostra o que está liberado ("Quem vê o quê"). Nunca esconda isso.
- Tudo marcado como **Casa** é visível para os dois. O outro vê só: data, descrição, valor,
  categoria, parcela e quem pagou. Nunca banco, cartão, saldo ou descrição original do extrato.
- Só quem pagou edita ou desmarca um gasto da casa; o outro comenta ou contesta.
- Não ofereça "total da família" que permita deduzir gastos pessoais de quem não liberou.
- RLS filtra linhas, não colunas: **nunca** libere a tabela privada de lançamentos ao outro membro
  por causa da Casa. Use `household_expenses`, só com os campos permitidos, sincronizada por trigger.

## Segurança

- Repositório **público** e site estático: assuma que todos leem o código e conhecem a URL do Supabase.
- RLS em **todas** as tabelas, negando por padrão. Toda tabela nova: `enable row level security`,
  `revoke all ... from anon, authenticated` e conceda só o necessário. Sem views no esquema `financas`.
- Tabelas ficam no esquema `financas`; funções auxiliares no `financas_private` (não exposto pela API), `security definer`,
  `set search_path = ''`. As permissões padrão de funções foram revogadas: conceda `execute`
  explicitamente. O único `security definer` em `financas` é `set_access_grant`; adicionar outro
  exige atualizar o teste de estrutura.
- Políticas usam `financas_private.is_member_of(household_id)`, `financas_private.can_read_user_data(owner)` e
  `financas_private.can_edit_user_data(owner)`. Se a pessoa ativou TOTP, `financas_private.mfa_ok()` exige aal2.
- Ninguém entra na casa pelo cliente: só `financas_private.bootstrap_household(...)` no SQL Editor.
- No navegador só a chave **publishable**. Chave secreta/`service_role` nunca no código, build ou Git.
  (As chaves do Supabase **local** no CI são públicas e padrão; não são do projeto real.)
- Cadastro público desativado. Senha mínima de 12 com maiúsculas, minúsculas e números.
- Extratos/faturas são lidos **no navegador**; nunca enviados nem armazenados. Só os lançamentos.
- Nunca pedir/gravar senha de banco, CVV ou número completo de cartão (no máximo 4 últimos dígitos).
  Senha de PDF só em memória.
- CSP por meta tag (gerada em `vite.config.ts`), sem scripts de terceiros, analytics ou fontes externas.
- Service worker guarda só os arquivos do app (`runtimeCaching: []`). Ao sair: `clearLocalData()`.
- Amostras reais de extrato ficam em `amostras-privadas/` (ignorada). Testes usam dados **fictícios**.
- Nunca grave backup no repositório nem em artefatos do Actions.

## Tecnologia e convenções

- React 19 + TypeScript estrito + Vite 8; Tailwind 4; TanStack Query; Zod; React Router (HashRouter).
- Rotas com `#/` (GitHub Pages). Login em fluxo **PKCE** (`?code=`), sem conflito com as rotas.
- Base do site: `/controle-financeiro/` (`duduffernandes.github.io/controle-financeiro`).
- Dinheiro sempre em **centavos inteiros** (`src/lib/money.ts`). Nunca float.
- Datas de lançamento como `date` (ISO `aaaa-mm-dd`), fuso `America/Sao_Paulo` (`src/lib/dates.ts`).
  Exibição `R$ 1.234,56` e `dd/mm/aaaa`.
- Regras financeiras em funções puras em `src/lib/` ou `src/domain/`, com testes ao lado (`*.test.ts`).
- Banco: toda mudança em `supabase/migrations/` (nova migração; nunca edite uma já aplicada).
- Textos da interface em português; acessibilidade WCAG AA (contraste, teclado, leitor de tela,
  áreas de toque ≥ 44 px). Números com a classe `num` (algarismos alinhados).
- Operação sem custo: planos gratuitos do GitHub e do Supabase. Avise antes de propor algo pago.

## Modelo de dados (Fase 2)

- `categories`: compartilhadas pela casa (só nomes). Arquivar em vez de excluir.
- `accounts`, `cards`, `transactions`: pessoais (`owner_id`). `household_id` é preenchido por trigger;
  conta/cartão/categoria do lançamento são validados por trigger (mesmo dono/casa).
- `transactions.amount_cents` é sempre **positivo**; o `kind` define o sentido:
  `expense`, `income`, `refund`, `transfer`, `card_payment`, `settlement` (com `direction`).
  Só `expense`/`refund` podem ser `scope = 'household'`.
- `household_expenses`: cópia mínima mantida por `financas_private.sync_household_expense()`. Estorno entra
  negativo. Cliente só lê. `expense_comments`: comentário/contestação (`author_id` forçado por trigger).
- Regras de cálculo em `src/domain/rules.ts` (gasto, saldo bancário, saldo atual, parcelas).
- Produção recebe migrações pelo conector do Supabase (o CLI não alcança o projeto deste ambiente).
- **Produção = projeto "Pessoal" (`kdszlvnhpiwwztmgraoc`), compartilhado com outras coisas.** Migração nova
  toca SÓ os schemas `financas` e `financas_private`. O cliente usa `db: { schema: 'financas' }`.

## Importação (Fase 3)

- Leitura de arquivos em `src/import/` (funções puras, testadas com extratos **fictícios** em
  `fixtures.ts`): `decode` (UTF-8/Windows-1252), `ofx` (SGML e XML), `csv` + modelos de colunas,
  `installments` ("3/10"), `dedupe`, `classify` (tipo sugerido e regras), `plan` (revisão → lançamentos).
- Duplicidade: `transactions.fingerprint` = SHA-256 de origem + data + valor + descrição + ordem de
  ocorrência; único por dono no banco (`upsert ... ignoreDuplicates`). Duas compras iguais no mesmo dia
  continuam duas. Transferência já trazida pela outra conta é marcada `other_side`.
- Linhas ilegíveis aparecem na revisão com o motivo; nunca são descartadas em silêncio.
- `import_batches` permite desfazer (apaga em cascata). **Toda importação fica registrada**, mesmo com 0 novos (veja "Conferir em seções").
- `category_rules` ("fazer sempre assim") e `import_templates` (só posições de colunas) são pessoais.
- Sem categoria → `needs_review`; editar o lançamento ou "Já revisei" limpa.
- PDF de fatura ainda não: precisa de amostra real de cada banco (em `amostras-privadas/`).

## Início, média e acerto (Fase 4)

- Acerto: `settle(pagoA, pagoB) = trunc((pagoA − pagoB) / 2)`; o centavo ímpar fica com quem pagou mais.
  "Meu custo real" usa a MESMA regra (`myHouseholdShare`), então acerto e custo sempre batem.
  Regras em `src/domain/settlement.ts`; média em `src/domain/average.ts` (mês em andamento comparado
  até o mesmo dia; meses sem dados ficam fora; "fora da média" sai da comparação e fica no total).
- `household_settlements` (Pix de acerto, visível aos dois; só o autor desfaz) e `household_months`
  (fechamento; a foto `paid`/`total_cents` é calculada por trigger no servidor; sem update; reabrir só
  quem fechou, em 24 h). Saldo pendente = Σ acertos atuais de todos os meses + Pix (ajustes de meses
  fechados aparecem separados, sem reescrever o passado).
- O lançamento "Pix de acerto" na conta é pessoal e opcional (kind `settlement`).
- Disponível de verdade = saldo (corrente + dinheiro) − faturas em aberto até hoje − contas a pagar até o fim do mês.
- Preferências da média (`averageWindow` 1–12, `averageView`) ficam em `cf-prefs` (não financeiras).

## Planejamento (Fase 5)

- Tabelas `budgets`, `bills`, `bill_payments`, `goals`, `goal_contributions`: cada linha tem
  `scope` (`personal` com `owner_id`, ou `household` com `owner_id` nulo). Políticas usam
  `financas_private.can_read_scoped` / `financas_private.can_edit_scoped`. Escopo e dono não mudam depois de criados.
- Gatilhos rodam em ordem alfabética: `a_*_scoped` (preenche casa/dono) antes de `b_*_refs` (valida
  categoria da casa, cartão do dono — só em conta pessoal — e pagador membro). Filhas
  (`bill_payments`, `goal_contributions`) copiam escopo/dono do pai por trigger.
- Regras puras em `src/domain/planning.ts`: orçamento (avisos 80%/100%, por dia até o fim do mês,
  sugestão = média dos meses com dados arredondada para cima em R$ 10), vencimentos (dia 31 vira
  o último dia do mês), estados (a vencer / vence hoje / atrasada / paga), faturas (compra no dia
  do fechamento entra na fatura que fecha; pagamentos abatem as mais antigas), parcelas futuras
  (projeta as que faltam de uma "3/10" importada sem contar de novo as reais), metas e `.ics`
  (RRULE + alerta na véspera às 9h; dias 29–31 com `BYSETPOS=-1`).
- Contas pagas no cartão não descontam do disponível (já estão na fatura). Contas da Casa descontam
  só de quem "costuma pagar". "Marcar como paga" não cria lançamento: o gasto vem do extrato.
- Aporte em meta não é gasto. Lembretes por push: veja "Lembretes no celular" abaixo.

## Sugestões de economia (Fase 6)

- Regras em `src/domain/savings.ts` (puras, sem IA): recorrências/assinaturas, aumento de preço,
  cobrança em dobro (mesmo lugar e valor em até 2 dias; sem valor mensal), serviços parecidos
  (streamings), tarifas/juros/IOF, categoria acima da média, muitos gastos pequenos, conta de
  consumo fora do padrão, parcelas ≥ 30% da renda (sem valor). Ordem por impacto anual; 5 por vez.
- Visão **Meu** = só lançamentos PESSOAIS meus (+ minha renda para a regra das parcelas).
  Visão **Casa** = só `household_expenses`. Nunca misture: a Casa não pode revelar nada pessoal.
- `suggestion_actions` guarda só a decisão (vou fazer / adiar 30 dias / ignorar), sempre da própria
  pessoa (`owner_id = auth.uid()` + `mfa_ok`), com referência mensal e alvo (`target`) para medir.
  Economia realizada = Σ max(0, referência − gasto do alvo) nos meses completos após a decisão.
- Economizar é a 1ª aba de Planejar (`?aba=economizar`, padrão; `/economizar` redireciona), com "Meta mais próxima" no topo.

## Acabamento (Fase 7)

- **Seus dados** (Ajustes → `src/components/SeusDados.tsx`): cópia JSON (`src/backup/format.ts`, colunas
  explícitas por tabela, nunca `household_id`), planilha CSV (`;`, vírgula decimal, BOM, proteção contra
  fórmulas) e restauração que só ACRESCENTA (`planRestore`: só linhas da própria pessoa; categorias por
  nome; respeita os únicos do banco). Arquivo gerado e baixado no aparelho; nunca enviado.
  Excluir meus dados (`deleteMyData`) exige digitar EXCLUIR; itens da Casa no Planejar e Pix ficam.
- Telas carregadas sob demanda (`React.lazy`); o Início vem no pacote principal.
- Acessibilidade: `tests/e2e/acessibilidade.spec.ts` roda o axe (WCAG 2.1 AA) em todas as telas,
  claro e escuro. Tela nova entra na lista `PAGES`.
- Revisão de segurança em `docs/SEGURANCA.md`; guia para o casal em `docs/GUIA.md` (link em Ajustes).

## Visual Céu e Início personalizável

- Paleta "Céu" (claro) e "Céu à noite" (escuro, `.dark`) em `src/index.css`: tokens `paper`, `card`, `card2`,
  `ink`, `muted`, `line`, `brand`, `ok`/`warn`/`bad` (+ `*-bg` dos selos), `chart`. Cores das categorias por
  `data-color="<chave>"` (`--dot-fg`/`--dot-bg`, 12 chaves). Fonte Plus Jakarta Sans empacotada (CSP `'self'`).
- Animações `.rise`, `.grow`, `.pop`, desligadas por `prefers-reduced-motion`. **Não ponha `rise` nem
  `transition` de cor em algo que aparece na abertura de uma tela ou troca de estado por URL**: o axe lê
  a tela no meio da animação e acusa contraste.
- Ícones próprios em `src/components/icons.tsx` (`Icon`, `IconName`). A marca é o "gráfico que sobe" (`Marca.tsx`: `Marca` no topo, num quadrado escuro dourado igual ao ícone; `MarcaHero` no login). Só logo.
  Eventos usam ícones padrão: alta, baixa, igual, risco, perigo. `Pill` + `indicatorFor` (`src/domain/indicators.ts`).
  `Money size="hero|lg|md"`; `Card`, `Button` (pílula; sem `type` padrão: use `type="button"` em formulários).
- Categorias em dois níveis: `categories.parent_id` (grupo › subcategoria, só um nível, mesmo tipo), `icon`,
  `color`. Regras em `src/domain/categoryTree.ts` (`buildTree`, `labelOf` "Grupo › Sub", `budgetKeys`: gasto da
  sub soma no grupo, `rollupDrivers`). Lançamento no próprio grupo aparece como "<Grupo> (geral)".
  `src/import/autoCategory.ts` sugere categoria pela descrição (regra > histórico > palavra-chave).
- Início: seções em `src/domain/homeSections.ts` (`HOME_SECTIONS`); a escolha fica em
  `financas.user_preferences.home_hidden` (por login, só a própria pessoa). "Quem vê o quê", aviso de 2FA e
  alertas não podem ser escondidos. Números do Início e do sino em `src/data/homeMoney.ts`.
- Ordem padrão (rodada 4, mudou na rodada 5 — veja "Layout do celular"): alertas → saldo nas contas + previsto → faturas → fluxo do mês → "Análise do mês"
  (Meu/Casa, 3/6/12: Mês contra a média, Meu custo por mês, Pra onde foi o dinheiro, Categorias contra a
  média; os dois últimos abrem o grupo e voltam com "Todos os grupos") → próximos 30 dias → sugestão.
- Toda seta ↑/↓ compara com a média dos meses anteriores COM DADOS, até o mesmo ponto; ±5% = "dentro da
  média". Cálculos em `src/domain/dashboard.ts` (`projectedBalance`, `next30Days`). Gráficos SVG próprios
  (`charts.tsx`, rosca em `analise/parts.tsx`), com "Ver em tabela" ou legenda em texto.
- Saldo em conta corrente e saldo previsto abrem resumidos (valor, selo e disponível); `DetailsToggle` ("Ver detalhes") mostra média, explicação, gráfico e linhas.
- Faturas atrasadas do mesmo cartão viram uma linha só em `next30Days` (`count`) e um aviso só no sino.
- Sino (`Avisos.tsx`): `src/domain/notices.ts`, calculado no aparelho, sem tabela.
- Lançamentos: resumo Entradas/Saídas/Resultado, abas `?aba=categorias` (grupos com total do mês; a barra do orçamento conta só os gastos PESSOAIS) e
  Transações por dia ("HOJE, 22 DEZ"). `?categoria=<grupo>` inclui as subcategorias.

## Uso diário (Fase 9)

- Fatura pelo **vencimento**: `transactions.invoice_due` (só com cartão). Toda conta de fatura usa `invoiceMonthOfTx`
  (vencimento quando houver, senão data da compra): `cardInvoices`, `cardSummary` (Início) e `invoiceDebt` (dívida do
  cartão no disponível = o que falta das faturas fechadas e da aberta). Nunca some fatura pela data da compra;
  pagamento com `invoice_due` paga só aquela fatura; sem ele, abate as mais antigas. "Já paguei" (`home/JaPaguei.tsx`)
  cria um `card_payment` de hoje com `invoice_due` da fatura (não cria gasto).
- Leitores do Itaú no navegador (`src/import/`): `pdfText` (pdf.js, senha só em memória, duas colunas cortadas no
  cabeçalho "DATA" da direita), `itauPdf` (fatura; confere o total e os 4 últimos dígitos: cartão errado bloqueia),
  `itauExtratoPdf` (extrato; confere o saldo de cada dia), `xlsx` + `itauXlsx` (fatura aberta em Excel, com fflate).
  Parcela 2+ é datada no mês anterior ao vencimento (`billing.ts`). Pagamento da fatura no extrato e na fatura vira
  `card_payment` (o outro lado é marcado); duplicata entre arquivos diferentes = `other_file`.
  Nubank (Camila): ainda sem modelo; aguardando amostra em `amostras-privadas/`.
- Busca dos Lançamentos (`src/domain/search.ts`, sem acento/maiúsculas): descrição, valor ("150,90" exato; "150" acha
  150,00–150,99), categoria pelo rótulo "Grupo › Sub" (o grupo acha as subs), "sem categoria", cartão/conta, tipo e "casa".
  Procura no mês aberto + botão "Buscar em todos os meses (N)"; período De/Até continua buscando em todos. Atalhos do Novo lançamento: `src/domain/shortcuts.ts` (5 mais repetidos em 120 dias).
- Início: ordem dos blocos em `user_preferences.home_order` (`HOME_BLOCKS`, `orderedBlocks`, `moveBlock`; setas em
  Personalizar). Alertas ficam sempre no topo. "Meta mais próxima" (`nearestGoal`; só minhas e da Casa).
- "Categorias contra a média": abrir um grupo mostra os 12 meses (`categoryMonths`) com média dos meses inteiros com dados.

## Rodada 2 de melhorias

- Lançamentos por origem (`src/domain/ledgerView.ts`, `?origem=conta|cartoes`, `?cartao=`, `?fatura=aaaa-mm`):
  Conta corrente = contas `checking`/`cash` (compra no cartão fica fora; `card_payment` entra). Cartões = por fatura
  (mês do VENCIMENTO, `dueMonthOfTx` via `invoiceMonthOfTx`), resumo `invoiceView` igual ao Início. A aba Categorias segue a origem.
- "A revisar" em lote (`reviewGroups.ts`, `lanc/RevisarLote.tsx`): grupos por `merchantKey` sem as letras soltas do fim; sugestão
  regra > histórico > `autoCategory` (agora também para receitas: `autoCategory(d, cats, 'income')`). "Fazer sempre assim" cria
  `category_rules` com o padrão do grupo. A lista de palavras de `autoCategory` só tem marcas/termos genéricos.
- Entradas previstas: `financas.income_plans` (pessoal, mesmas políticas de `accounts`, conta do mesmo dono por trigger).
  Regras em `src/domain/incomePlans.ts` (sugestão: mesma origem em ≥ 2 meses, dias até 4 de distância, ≥ R$ 50, "varia" se
  > 5%; recebida = até 7 dias do dia previsto, mesma origem ou valor até 30%). Com alguma cadastrada, o saldo previsto usa elas
  (`plannedIncomeRest`); sem nenhuma, as que se repetem (veja "Entradas que se repetem"). Entram na cópia de dados e no "Excluir meus dados".
- `user_preferences.dismissed` (≤ 200 chaves de 1–80): sugestões dispensadas ("Agora não"): `income:<merchant>|<dia>`,
  `bill:<merchant>`. Criar a partir da sugestão também a dispensa.
- "O saldo pode não cobrir" (`src/domain/cashflow.ts`, `personalShortfall`): 35 dias, entrada antes de saída no mesmo dia,
  alerta se negativo em até 10 dias. Só com entradas previstas e conta corrente; contas no cartão e itens já atrasados ficam
  fora. A MESMA função roda no app (topo do Início, não pode ser escondido; sino) e no servidor (push a até 3 dias, sem valor).
- Contas fixas sugeridas (`billSuggest.ts`): gasto da conta (sem cartão/parcela), mesma origem em ≥ 2 dos últimos 4 meses,
  uma por mês, ±35%. Fim das parcelas: `installmentEndings` (próximos 6 meses).
- **Investimento é gasto** (pedido do Eduardo: o valor investido é acompanhado em outro app). Aplicação/CDB/Tesouro/"INVEST"
  na conta viram `expense` no grupo "Investimentos" (`guessKind`, `autoCategory`); resgate vira `income`; só "TRANSF ENTRE
  CONTAS"/"P/ CONTA"/"MESMA TITULARIDADE" continuam `transfer`. Sugestões de economia ignoram o grupo Investimentos.
- Revisão geral (dez/26): pagamento de fatura SEM `invoice_due` aparece na fatura que já tinha fechado no dia do pagamento
  (`dueMonthOfTx`); em "Conta corrente" Entradas/Saídas = dinheiro que entrou/saiu das contas (`accountFlow`, inclui pagamento de
  fatura; transferência entre correntes não conta). Meta no dia 1º não conta o mês da meta (`goalProgress`). Mercado, combustível e
  IPVA não viram "cobrança recorrente". Fontes nunca embutidas como `data:` (`assetsInlineLimit`; a CSP bloqueava) e entram no cache do app.
- Parcelas e faturas por cartão (`src/domain/cardView.ts`, `plan/Parcelas.tsx`, `?cartao=`): tudo pela fatura que VENCE
  (`dueMonthOfTx`); parcelas faltantes projetadas a partir da última importada (+1 mês de vencimento por parcela); "já faturadas"
  = até a fatura aberta. Comprometido = faturas fechadas/aberta não pagas + parcelas projetadas na aberta + parcelas das próximas.
  Parcelas da mesma compra se juntam por `installmentChains` (mesma origem e total, números e faturas seguidos, começo do nome
  igual só com letras — o PDF corta e põe em maiúsculas, o Excel traz nome + cidade —, valor igual ou alguns centavos de
  diferença quando é a 1ª parcela). Agrupar por descrição exata contava parcelas em dobro. A tela mostra quanto da fatura aberta é estimado.
  Melhor dia = fechamento + 1 (31 → 1). Simulador: centavos que sobram na 1ª parcela; sem juros. Fatura × média das 3 anteriores com valor.
- Limites: `cards.credit_limit_cents` e `accounts.overdraft_limit_cents` (nulos = não informado). Lidos dos PDFs do Itaú
  (`creditLimit` em `itauPdf`; "(+) LIMITE DA CONTA TOTAL"/"CONTRATADO" em `itauExtratoPdf`) e guardados ao importar se a
  pessoa deixar marcado. Limite da conta NUNCA entra no disponível.
- Rodada 3: contas fixas sugeridas nunca são mercado/investimento (`NOT_A_BILL` pelo nome + `notBillCategories`). Total do dia
  nos Lançamentos = `dayTotal` (pagamento de fatura só conta em "Conta corrente"). Metas: `goalPlan.ts` — `savingCapacity`
  (entradas previstas, ou média das entradas, − custo real médio dos últimos 3 meses completos com dados, sem "fora da média")
  e `splitForGoals` (prazos primeiro; não cabendo, proporcional ao que cada prazo pede; resto igual entre as sem prazo; R$ 10).
  Só na visão Meu (`plan/SugestaoMetas.tsx`).
- Detalhamento = coluna `transactions.notes` (já existia; ≤ 60 no formulário, ≤ 500 no banco). Não vai para `household_expenses`
  (só o dono vê). Lista: "descrição — detalhamento"; busca inclui (`Searchable.detail`). Conta corrente: saldo no fim do dia ao lado
  do total (`dayBalances`, contas `checking` não arquivadas, com TODOS os lançamentos, não só os filtrados).
- Rodada 4 — Início novo (`docs/superpowers/specs/2026-12-29-inicio-novo-e-regras-design.md`): topo com mês (`?mes=`,
  `homeMonth`: até o mês atual; mês passado usa o ÚLTIMO dia dele como referência em tudo) e "Média: N meses" (`Topo.tsx`,
  barra 1–12, `cf-prefs.averageWindow` via `clampWindow`; o 3/6/12 da Análise saiu). `useHomeMoney(ref)`. Bloco `saldo` =
  `SaldoContas` + `SaldoPrevisto` lado a lado (mês passado: só o saldo; previsto × média dos fins de mês, `monthEndVsAverage`).
  Cartões resumidos (`CartaoResumo`; "Ver detalhes" ocupa as 2 colunas). `FluxoMes`: Entradas/Saídas = `accountFlow` (inclui
  pagamento de fatura), saldo projetado = `flowProjection`, Gastos da Casa. O bloco `previsto` saiu de `HOME_BLOCKS`.
- Regra "Mostrar com o nome" (`category_rules.rename_to`, 1–60): ao importar, a descrição vira o nome (a linha do arquivo fica em
  `original_description`); ao salvar a regra, "Trocar também o nome" renomeia os antigos (`useRenameTransactions` + `renamePlan`:
  guarda a descrição antiga em `original_description` se estava vazia). O fingerprint não muda (vem da linha do arquivo).
- Regras de importação editáveis em Ajustes (`ajustes/Regras.tsx`, `useEditRule`, `ruleEditor.ts`): padrão = `merchantKey`,
  mesma regra do `applyRules`; prévia e "aplicar aos existentes" mudam SÓ a categoria (nunca Pessoal/Casa de lançamento antigo).
- Lembrete para importar (`importReminders.ts`): cartão depois do fechamento sem importação nova; conta com último lote
  há mais de 7 dias. Só para quem já importou aquela origem. Push no dia seguinte ao fechamento.

## Layout do celular (rodada 5)

- Barra de baixo fixa, com nomes: Início, Análise, **+** (`MaisMenu`: Novo lançamento / Importar arquivo; Esc fecha),
  Lançamentos, Planos (= Planejamento), Casa. Some ao rolar para baixo e volta ao subir (`barHidden` em `src/lib/scrollUi.ts`).
  Ajustes = engrenagem no topo. Computador: menu lateral com Novo lançamento, Importar arquivo, as 5 telas, Contas e cartões, Ajustes.
- `Carrossel.tsx`: slides com a largura toda no celular (2 por vez no computador, com setas), nomes clicáveis embaixo,
  altura acompanha o slide visível. Início: Painel 1 = Saldo (+ previsto) e Fluxo; Painel 2 = Análise rápida
  (4 gráficos resumidos, visão de `prefs.averageView`; hoje `home/LinhaAnalise.tsx`).
  (O Início com painéis foi substituído no redesenho: veja "Redesenho computador + celular".)
- Lançamentos: deslizar = `lanc/SwipeRow.tsx` (Casa/Pessoal e Já revisei; ações inertes fechadas). O resto foi refeito no redesenho.
- Início só com RESUMOS (pedido do Eduardo): `home/SaldoResumo.tsx` (saldo + selo, "Livre após faturas", "Previsto p/ dd/mm";
  `useSaldoContas` em `Painel.tsx`) e `home/LinhaAnalise.tsx` (Mês × média com `BarraAlvo` e Mais acima/Mais abaixo, custo por mês com Maior/Menor/Média, 6 maiores de
  "Pra onde foi" e as 6 maiores variações em %, para cima ou para baixo — `src/domain/variations.ts`). A visão completa (saldo com 90 dias, previsto detalhado, gráficos que
  abrem o grupo) fica SÓ na tela Análise.
- Revisão (30/12): links de orçamento usam `/planejar?aba=orcamento` (a 1ª aba é Economizar). A barra só fica presa na
  tela por foco de TECLADO (`:focus-visible`; o toque no Android deixa o foco no link). No computador o carrossel para no
  penúltimo slide (`lastStop`) e destaca os dois nomes visíveis. Sem "Saldo nas contas", o cartão do Início mostra só o previsto.
- Políticas novas: escreva `(select auth.uid())`, não `auth.uid()` direto (o Supabase avisa; é calculado uma vez por consulta).
- `Esqueleto` (carregando) e `Info` (ⓘ "Como funciona") em `ui.tsx`. Teste com letra a 125% sem rolagem lateral (`fase14`, TODAS as telas e abas da lista do axe).

## Redesenho computador + celular (dez/26)

- Spec `docs/superpowers/specs/2026-12-30-redesign-computador-celular-design.md`, plano `docs/superpowers/plans/2026-12-30-redesign-computador-celular.md`,
  telas aprovadas em `docs/superpowers/specs/telas-redesign/`. Trabalho no ramo `redesenho`; vai para `main` tela por tela, só com o ok do Eduardo.
- Nomes: "Importar arquivo" (não "Importar extrato"), "Planejamento" (curto "Planos"); rota `/planejar` continua. App instalado = "Finanças FW".
- Peças de layout em `src/components/layout/`: `SectionTabs` (+ `pickTab`), `Sheet` (janela que sobe de baixo no celular; ao lado/centro no
  computador; `<dialog>` nativo), `TwoCol`, `PageTop`. Telas já redesenhadas (Início, Análise, Lançamentos, Planejamento, Casa, Contas, Ajustes, Importar) entram em `WIDE` (`Layout.tsx`, até 1280 px).
- Letra por aparelho: `cf-prefs.fontScale` (Normal/Grande/Maior = 100/112,5/125% na raiz), em Ajustes → Aparência.
- `user_preferences`: `weather_city` (clima do Início, Open-Meteo — só o nome da cidade sai do aparelho; CSP libera só os 2 hosts),
  `muted_notices` (tipos de aviso desligados, `NOTICE_TYPES`), `seen_notices` (vistos: `seenKey` = chave|aaaa-mm, volta no mês seguinte),
  `last_backup_at`; `dismissed` vai até 500. `category_rules.use_count`/`last_used_at` (o cliente conta ao importar).
- Login: `AuthShell` dourado com `MarcaHero` (barras sobem uma a uma, a seta se desenha, depois flutua e inclina com o mouse; parado e completo com "reduzir movimento") e "mostrar" senha. Marca trocada em 01/01/27 (spec `2027-01-01-marca-grafico-design.md`); ícones gerados dos SVG em `public/favicon.svg` e `scripts/icone-*.svg`. Sem
  "Esqueci minha senha" (troca pelo painel do Supabase). Ícones: `scripts/gerar-icones.mjs` (SVG → PNG).
- Início: `TopoInicio` (saudação "Boa tarde, Nome", data por extenso, clima), caixa `Alertas` (não some; 2 no celular, 4 no computador; clicar =
  visto; o sino conta os novos — `useNotices` em `Avisos.tsx`), linhas `HOME_BLOCKS` = contas, faturas, analise (`LinhaAnalise`: mesmas contas da Análise via `useAnalise`; caixas Mês × média, Por mês,
  Pra onde foi, Categorias × média, cada uma com "Ver detalhes"), planejamento, sugestoes
  (`LinhaInicio` + `Caixa`/`Bloco`/`BarraAlvo` em `home/Caixa.tsx`; "Ver detalhes" abre `Sheet` com a visão completa). Escolhas antigas de
  `home_hidden`/`home_order` são convertidas (`visibleSections`, `orderedBlocks`). Texto do saldo: "conta corrente" (sem "+ dinheiro").
- Mês em andamento SEM nenhum gasto (ex.: dia 1º): nada de "−100%" — "Sem gastos ainda este mês" no topo (`monthVsText` em
  `src/domain/monthVs.ts`), no Mês × média e no Categorias × média da Análise rápida; "Mais acima/abaixo" some (também na Análise).
  No celular o topo fica numa linha (mês curto `shortMonth` "Jan/27", "3 meses", ícone de Personalizar) e os 4 números em 2 × 2.
- **Um número de meses em todo o app** (spec `2027-01-02-meses-iguais-design.md`): o "Comparar com: N meses" (`averageWindow`)
  manda na média E no que os gráficos mostram = os N meses anteriores + o mês (`monthsBack(month, N + 1)`). Vale para: saldo
  nas contas (diário desde o dia 1º de N meses atrás), Por mês (Início e Análise), "maior mês" da barra, categorias
  (`categoryStats(..., window)`), faturas do cartão (`cardSummary(..., window, window)`), séries de `monthSeries`, Casa
  (`casaStats(..., window)`: média dos N anteriores COM dados) e histórico de saldo em Contas. Evolução abre em "N + 1 meses
  (Início)" (`periodo` ausente = `inicio`), com 6/12/Tudo. Ficam fixos: listas de "6 maiores", próximas 6 faturas de parcelas,
  12 meses da pessoa no A receber e "sem uso em 6 meses" das regras. Textos usam `monthsText(n)`.
- **Textos e caixas que cabem** (02/01/27, pedido do Eduardo): valor em caixa pequena usa `Fit` (`src/components/Fit.tsx`: encolhe a
  letra até caber, nunca "…"; já em `Tile`, `Bloco`, topo do Início, Lançamentos, Contas, Economizar). Tabelas do computador se ajustam
  ao ESPAÇO (container queries `@3xl`/`@[46rem]`, que crescem com a letra): estreitas, as colunas secundárias vão para baixo da
  descrição ou somem (Lançamentos, Análise por categoria, Acerto 50/50). No celular: nome do lançamento em até 2 linhas e selo da
  parcela numa linha própria; o olho do topo é um quadradinho igual ao sino e à engrenagem (`HideValuesButton square`). Topo do
  Início sem gastos: "Sem gastos ainda". Conferência: levantamento com dados fictícios longos (celular e computador, letra Normal e
  Maior, e 1152 px) que acusa texto fora da caixa; o script fica fora do repositório.
- **Tudo no mesmo padrão** (02/01/27, pedido do Eduardo): nome limpo em TODA lista (`displayName` de `cleanName.ts`:
  sugestões, Entradas, Contas a pagar, Recorrentes, A revisar, Casa, atalhos, regras). Datas curtas "dd/mm"; cartão "•••4321".
  Rádio "Casa" (sem "50/50"). **Cedo para comparar:** até o dia `EARLY_DAYS` (5) do mês em andamento nada é comparado com a média
  (`monthVsText` → `early`, `isEarlyInMonth`): topo do Início, Mês × média, Categorias × média e "O que puxou o mês" mostram o aviso.
  Mês de todas as telas = `MonthPicker` no desenho do Início ("Mês"/"Jan/27" no celular; `extra` põe "Comparar com" na mesma
  pílula; `max` trava no mês atual na Análise). Vazio = `Vazio` (ícone + frase + próximo passo, `vazioLink`). "Quem vê o quê" =
  `QuemVe` (linha curta SEMPRE visível que abre o texto completo; nunca esconde). Sugestões: "Vou fazer" em destaque, Adiar/Ignorar
  pequenos na mesma linha. Parcelas por fatura: lista por mês quando estreito (`@xl` no container), tabela no largo. "Nova conta" =
  botão pequeno no fim da lista.
- Barra única com alvo que anda: `src/domain/targetBar.ts` (verde até a média, laranja até o máximo, vermelho = novo máximo).
- Visão dos gastos (`src/domain/costView.ts`, `cf-prefs.averageView`): **Meu** = `own` (só pessoais), **Casa** = `house`, **Tudo** = `me`
  (custo real = pessoais + minha metade da Casa; era o "Meu" antigo e continua o padrão). `useCostEntries` aceita os três.
- Análise (`src/pages/Analise.tsx`, `src/components/analise/`): `?aba=geral|categorias|evolucao|comparar`, `?cat=`, `?periodo=6|12|tudo`,
  `?a=aaaa-mm|media&b=aaaa-mm`. Contas em `src/domain/analysis.ts` (`flowByMonth`, `monthEndBalances` — em branco antes do 1º mês com
  dados —, `categoryStats`, `topMerchants`) e `src/domain/compare.ts` (`compareMonths`, `averageOf`); dados em `useAnalise`.
  Evolução e Sobra usam só as contas corrente/dinheiro (não mudam com a visão; na visão Casa a Sobra não aparece).
  Por categoria: tabela + detalhe ao lado no computador; lista + `Sheet` no celular (`useMedia`). O saldo completo saiu da Análise:
  fica no "Ver detalhes" das caixas do Início. `ColumnChart` aceita `href` (barra abre os lançamentos), `tone`, `labels` e valores negativos.
- Lançamentos (`src/pages/Lancamentos.tsx`, `src/components/lanc/`): abas `?aba=transacoes|categorias|revisar|recorrentes` (o antigo
  `?revisar=1` abre A revisar). Filtros (`Filtros.tsx`: Origem, Cartão, Tipo, Pessoal/Casa, Categoria, Só sem categoria, Período) ficam
  na coluna ao lado no computador e na janela "Filtros" no celular (chips "Tirar o filtro X" embaixo da busca). Lista (`Lista.tsx`) em
  tabela no computador; tocar num lançamento abre `Sheet` com `LancamentoForm onDone` (a página `/lancamentos/:id` continua).
  Seleção: caixinhas no computador; no celular "Selecionar vários" ou segurar 500 ms (`SwipeRow onLongPress`); barra `BarraSelecao.tsx`.
  Categorias: cartão por grupo com `BarraAlvo`, orçamento pessoal e subcategorias, + `OndeFoi` (de `analise/parts.tsx`); conta pela data da compra,
  exceto em Cartões: aí conta pela FATURA (`dueMonthOfTx`; soma = total da fatura; média = faturas anteriores; aviso se a fatura está aberta).
  A revisar: por loja, 3 chips de categoria + "Outra categoria", Pessoal/Casa, "Lembrar para as próximas compras aqui" (regra), "Salvar os N".
  "Ver os N" (01/01/27): lista cada lançamento (data, conta/cartão, valor, "Abrir ›" = mesma janela da lista) + menor/maior/média
  (`valueSummary`); desmarcar tira do lote (fica no A revisar). "Isto é pagamento de fatura" / "Isto é transferência entre minhas
  contas" (só lançamentos da CONTA; `reclassifyPatch` em `src/domain/reclassify.ts`; cartão sugerido pelos 4 últimos dígitos,
  `cardFromDescription`; com "Lembrar" a regra guarda o tipo). "Isto é resgate de investimento" = entrada na categoria "Resgate…"
  (cria "Resgate de investimento" se faltar), porque a aplicação contou como gasto.
  Agilidade (01/01/27, `tests/e2e/agilidade.spec.ts`): "Desfazer" no aviso depois de salvar/reclassificar no A revisar (volta cada
  lançamento como estava e apaga a regra que acabou de nascer — `useDeleteRuleByPattern` — ou volta a regra que mudou); teclado no
  computador (1/2/3 = categoria da loja destacada, Enter salva; ignorado em campos e janelas); `?lote=<id>` no A revisar (botão do fim
  da importação) mostra só aquela importação. Barra/menu: número de pendências em Lançamentos (só os MEUS `needs_review`; leitor de tela
  ouve "(N a revisar)"). Topo do Início: cada número é um link (contas, cartões, análise). Lançamento: "Duplicar" (`/novo?de=<id>`,
  só meus, data de hoje) e, ao trocar a categoria, "Sempre usar esta categoria para <loja>" (upsert só de padrão + categoria:
  a regra existente mantém nome/pessoa/Pessoal-Casa). Telas lembram aba/filtros do endereço ao voltar pelo menu
  (`src/lib/navMemory.ts`, SÓ na memória; não guarda mês, janelas, lote nem `?de=`; tocar na tela atual limpa; `clearLocalData` esquece);
  os filtros dos Lançamentos também, exceto quando se chega por atalho (categoria, cartão, lote, parcelados).
  Recorrentes: `src/domain/recurring.ts` (`detectRecurring`: gasto sem parcela, ≥ 3 meses seguidos nos últimos 6, uma cobrança por mês,
  ±35% da mediana; selos aumentou/varia/parou?/conta fixa/parecido). "Não é recorrente" grava `dismissed` `rec-nao:<loja>`; "Marcar como
  cancelada" grava `rec-cancelada:<aaaa-mm>:<loja>` (volta se cobrar de novo depois); "Virar conta fixa" abre o `BillForm` preenchido.
  `Sheet` devolve o foco a quem abriu.
- Planejamento (`src/pages/Planejar.tsx`, `src/components/plan/`): `PageTop` com resumo por aba (cada aba manda o texto por `onSummary`),
  Meu/Casa (`?de=casa`; Entradas e Parcelas são só pessoais) e mês (`?mes=`, em Orçamento e Entradas). Abas `?aba=economizar|orcamento|
  entradas|contas|parcelas|metas` com número: Economizar = sugestões abertas; Contas a pagar = atrasadas + vencem hoje (`useContasBadge`).
  Peças em `plan/parts.tsx` (`Panel`, `Tile`, `Badge`, `PaceBar` com a marca de hoje). Orçamento: `budgetPace` (verde < 80%, laranja ≤ 100%,
  vermelho acima; "perto" = ≥ 80% ou passa do limite no ritmo atual). Contas: grupos Atrasadas / Próximos 7 dias / Até o fim do mês / Pagas;
  "✓ Paguei" grava `bill_payments` com o valor e a data de hoje, num clique (não cria lançamento); calendário `monthGrid` começando na segunda,
  clicar no dia filtra. Parcelas: caixa por cartão, tabela das 6 próximas faturas, "Terminam logo", "Posso parcelar?" com escolha do cartão.
  Metas: selos `goalBadge` (alcançada, não começou, atrasada — prazo passou ou aportes dos últimos 3 meses abaixo do que o prazo pede —,
  quase lá ≥ 90%, no ritmo). Badge de aba: texto escondido "(n)" com espaço FORA do span (o jsdom junta as palavras) e botão `relative`
  (o `sr-only` absoluto fora de um pai posicionado alargava a página no celular).
- Casa (`src/pages/Casa.tsx`, `src/components/casa/`, dados em `useCasa`): abas `?aba=resumo|lancamentos|acerto`, mês `?mes=`.
  Resumo: Gastos da casa × média (`casaStats` em `src/domain/casa.ts`: média dos até 6 meses anteriores COM DADOS, no mês em andamento
  até o mesmo dia; por grupo de categoria; 6 meses), Quem pagou, Acerto do mês, Precisa de atenção (contestações abertas, meses passados
  sem fechar — `openPastMonths` —, comentários). Lançamentos da casa: tabela no computador (conversa e filtros ao lado), lista por dia no
  celular (conversa e filtros em `Sheet`); filtros na URL (`q`, `quem`, `categoria`, `ver=comentario|contestados`), `?gasto=<id>` abre a
  conversa. Contestação aberta = `commentSummary` (pela ordem do tempo; "resolvido" fecha). Só quem pagou edita ("Editar lançamento");
  o outro comenta ou contesta. Aviso `dispute` no sino/Início só para quem PAGOU o gasto contestado. Acerto 50/50: meses (Fechar mês nos
  passados abertos, Ver a conta nos outros), aviso de ajuste depois do fechamento, Pix registrados (só o autor desfaz), Saldo pendente e
  formulário de Pix sempre à mostra (`?pix=1` foca o valor). "+ Lançar gasto da casa" abre `/novo?casa=1` (já em Casa).
- Contas e cartões (`src/pages/Contas.tsx`, `src/components/contas/`, dados em `useContas`): abas `?aba=contas|cartoes|arquivados`,
  `?conta=` escolhe a conta do gráfico "Saldo no fim do mês" e das importações, `?editar=<id>|nova-conta|novo-cartao` abre o formulário
  numa `Sheet`, `?de=<id>` mostra as contas de quem liberou (só ver). Conferir saldo/fatura (`checkAgainstBank` em
  `src/domain/accountsView.ts`): só mostra se bate ou a diferença, com atalho para Importar arquivo; **não cria lançamento e não guarda o
  valor digitado**. A fatura conferida = aberta sem as parcelas estimadas. Aviso "N dias sem extrato" após 10 dias (`staleImportDays`, só
  corrente/dinheiro já importadas); "Por mês" = média dos 3 meses completos anteriores com lançamentos (`perMonthCount`). Arquivados lista
  contas e cartões com Reativar (sem data de arquivamento: a coluna não existe). Arquivar fica no formulário de edição.
- Ajustes (`src/pages/Ajustes.tsx`, `src/components/ajustes/`): abas `?aba=perfil|aparencia|seguranca|categorias|regras|dados`
  (`?regras=todas` abre "Todas as regras"); faixa "Quem vê o quê" embaixo de todas. Perfil: nome, cidade do clima, a casa,
  Personalizar o Início (`PersonalizarLista`). Aparência e avisos: tema, letra, "Ocultar valores ao abrir" (`cf-prefs.hideOnOpen`,
  liga `hideValues` em cada abertura), um interruptor por tipo de aviso (`muted_notices`), lembretes no celular. Segurança: duas
  etapas, permissões (só admin), Sair, "Quem vê o quê" detalhado. Categorias: grupos com editor ao lado (computador) ou `Sheet`
  (celular); "Mover" leva a subcategoria para outro grupo do mesmo tipo (`moveProblem`; os lançamentos, regras e orçamento vão junto
  porque o id não muda). Regras: Revisar = sugestões (`suggestRules`: mesma loja ≥ 3 vezes e ≥ 80% numa categoria), sobrepostas
  (`overlappingRules`; "Juntar" só se a categoria for igual — apaga a mais longa) e sem uso há 6 meses (`unusedRules`); dispensas em
  `dismissed` (`regra-nao:<padrão>`, `regra-par:<id8>|<id8>`, `regra-uso:<id8>`). `applyRules` usa a regra EXATA, senão a mais
  LONGA que combina (antes valia a 1ª da lista). Importar soma `use_count`/`last_used_at` das regras usadas. Seus dados: data da
  última cópia (`last_backup_at`, gravada ao baixar JSON/CSV), lembrete após 30 dias (`backupReminder`) e o que está guardado.
- Importar arquivo (`src/pages/Importar.tsx` orquestra; `src/components/importar/`): passos Arquivo → Colunas (só CSV) →
  Conferir → Pronto (`Etapas`). Origem em cartões `role="radio"` com dica (`sourceHint` em `src/domain/importScreen.ts`);
  arquivo escolhido ANTES da origem fica só em memória até a escolha; fatura com final que bate com UM cartão escolhe sozinha.
  Senha de PDF numa `Sheet` (só em memória). Colunas: um papel por coluna (`src/import/columnRoles.ts`) + prévia. Conferir:
  em seções (veja "Conferir em seções"); "Ações em lote" vale para os Novos mostrados. No celular a barra "Ações em lote / Importar" substitui a barra de baixo (`useHideMobileNav`). Pronto: "Aprendi
  com esta importação" (`learnedSuggestions` = sugestões de regra das lojas desta importação) e "Desfazer esta importação".
- Fechamento do redesenho (31/12/26): `docs/GUIA.md` reescrito para as telas novas; `docs/SEGURANCA.md` com a conferência do
  banco de produção. Tela ou aba nova entra na lista `PAGES` (axe) E na lista do teste de letra Maior (`fase14`).
- **Combinado para o fim do app (Eduardo, 31/12/26):** passar a ter dois repositórios — um PRIVADO com código, docs e histórico,
  e um PÚBLICO só com o site pronto (GitHub Pages gratuito exige repositório público). Até lá o histórico fica como está.
- Melhorias visuais (31/12/26, spec `docs/superpowers/specs/2026-12-31-melhorias-visuais-design.md`):
  - Caixas da mesma linha com a MESMA altura (`Carrossel` sem altura fixa com mais de 1 por vez; `Caixa` `min-h-full`); valores
    encolhem para caber (`@container` + `clamp(...cqi...)`); títulos sem cortar. Listas da Análise rápida usam `FitArea` (3 a 6 linhas
    conforme a altura da linha, "+N grupos").
  - "Por mês": `columnTones` (`src/domain/columnTones.ts`): verde até a média, laranja acima, vermelho o maior mês acima da média;
    `ColumnChart` com `max` (linha tracejada "Maior mês") e `legend`. Selo do Mês × média mostra "+12% · R$ X acima".
  - Topo do Início (`TopoInicio`): fundo céu claro (`--color-sky`), clima com a condição, "Mês" e "Comparar com" com nome, e 4 números
    (Saldo nas contas, Faturas em aberto, Livre após faturas, Gastos do mês × média com % e R$).
  - Parcelas (`src/domain/installmentView.ts`, sobre `installmentChains`; mês da fatura no cartão via `txMonthFor`): selo roxo
    "Parcela 2 de 4" + "Faltam N · Termina mmm/aa", "De R$ total", última em verde; filtro "Só compras parceladas" (`?parcelados=1`)
    com resumo; o lançamento aberto mostra a compra inteira (`lanc/Parcela.tsx`). Aviso verde `installment` (`NOTICE_TYPES`) quando a
    última parcela cai no mês ("sobram R$ X por mês").
  - Nome limpo SÓ na exibição (`src/domain/cleanName.ts`; o banco guarda o original, mostrado pequeno embaixo quando muda). Não separa
    palavras grudadas (não é confiável), EXCETO cidade + país no fim (fatura do cartão: "...PRESENTESCURITIBABR"): só com o país
    (BR/BRA/BRASIL) no fim e cidade da lista pública `src/domain/cities.ts` (capitais e maiores cidades; nomes curtos que
    confundem ficaram fora). Palavra repetida some ("Marketplace marketplace", "Clube X Clube"). Texto que NÃO está gritado
    (escrito pela pessoa ou nome de regra) não vira "Pix · …". "/" separa palavras ("Remuneração/Salário").
    O teste de dados reais ignora `src/domain/cities.ts` (lista genérica de cidades do país). Coluna Pessoal/Casa mostra o tipo nos outros (Entrada, Transferência, Pagamento de fatura, Pix de acerto).
  - Regra lembra o tipo: `category_rules.kind` (nulo = o app sugere; transferência/pagamento de fatura sem categoria). `kindWithRule`
    só no extrato da CONTA e só se combinar com o sentido do dinheiro. Ajustes → Regras tem a coluna Tipo.
  - Textos: **só a 1ª letra maiúscula** em selos, rótulos, subtítulos e cabeçalhos ("Dentro da média", "Vence hoje", "Hoje, 22 dez");
    sem `uppercase` em títulos pequenos. Meio de frase continua minúsculo.
- **Não use a classe `grow` do Tailwind**: `index.css` tem a animação `.grow` (scaleX) com o mesmo nome. Use `flex-1`.

## A receber (31/12/26)

- Spec `docs/superpowers/specs/2027-01-01-a-receber-design.md`. Gastos que EU pago por outras pessoas (mãe, irmã, Camila…).
  **Só quem cadastrou vê** (nem o outro membro da casa). Nomes reais das pessoas ficam SÓ no banco (nunca no repositório).
- `financas.people` (dono, nome 1–40 único por dono sem diferenciar maiúsculas, cor = chaves das categorias, `archived`).
  `transactions.person_id` + `person_cents` (parte; nulo = tudo): só lançamento PESSOAL de `expense`/`refund`, ou `settlement`
  (recebimento, sem parte). `category_rules.person_id` (regra de recebimento = `kind settlement` + pessoa). Pessoa do mesmo dono por trigger.
- Regras em `src/domain/receivables.ts`: `personShare` (parte da pessoa), `receivableByPerson` (gasto pelo mês da FATURA no cartão,
  recebimento pela data; "Sobrou de antes" = saldo dos meses anteriores), `shareText`, `mineOnly`. `spendingEffect` desconta a parte
  da pessoa: não entra nos meus gastos, média, orçamento, recorrentes, contas fixas sugeridas nem economia. Saldo e fatura não mudam.
  O resumo "Saídas" dos Lançamentos mostra o valor cheio (é o dinheiro que saiu).
- Telas: Ajustes → Perfil → Pessoas (criar, editar nome/cor, arquivar/reativar); "De quem é este gasto?" no lançamento (com "Só uma
  parte" e "Lembrar"), filtro "De quem" e "Marcar como de…" nos Lançamentos ("Marcar Casa" tira a pessoa); Importar sugere "Parece o
  acerto da X" (Pix recebido com valor igual ao que UMA pessoa deve). Casa → aba `?aba=receber` (`?pessoa=`): total por pessoa, detalhe,
  "Compartilhar resumo" (imagem PNG feita no aparelho, só data/nome/valor), "Copiar texto", "Registrar recebimento" (cria `settlement`
  "in"; não é receita). Caixa "A receber" no Início (só com alguém devendo) e aviso `receivable` do dia 1º ao 5.
- Entra na cópia de dados (pessoa de mesmo nome é reaproveitada ao restaurar) e no "Excluir meus dados".
- Melhorias (31/12/26): botão "Metade" no "De quem" (centavo ímpar fica comigo); sugestão "Sempre da X nesta loja?"
  (`suggestPersonRules`: ≥ 3 compras INTEIRAS da mesma pessoa e ≥ 80% das compras pessoais da loja; cria a regra mantendo
  categoria/tipo de uma regra que já exista; "Agora não" = `dismissed` `pessoa-regra:<padrão>`); "Últimos 12 meses" no detalhe
  da pessoa (`personHistory`); Ajustes → Regras aceita "Recebimento de uma pessoa" e "De quem é o gasto?"; o Acerto 50/50 tem
  "Compartilhar resumo"/"Copiar texto" em "Ver a conta" (`acertoShare` em `settlement.ts`: só quem pagou quanto e quem passa Pix a quem).
- Produção: migração aplicada em 31/12/26; as pessoas reais foram criadas direto no banco (nunca no repositório).
- "Últimos 12 meses" mostra também quanto a pessoa PAGOU por mês (2º gráfico, verde). Pessoa arquivada que ainda deve
  continua no A receber com o selo "Arquivada".

## Conferir em seções (02/01/27)

- Spec `docs/superpowers/specs/2027-01-02-conferir-importacao-design.md`, plano `docs/superpowers/plans/2027-01-02-conferir-importacao.md`,
  telas em `docs/superpowers/specs/telas-importacao/`. Seções (`src/domain/importSections.ts`, `sectionOf`): **Dúvidas do app**
  (`DoubtKind` value/refund/manual/total/person + "Sumiu do arquivo" `missingFromFile` + compras iguais `sameInFile`, só aviso),
  **Novos** (Marcar/Desmarcar todos) e **Já no app** (sem caixinha; editar marca "Alterado" = `editPatch`). Toda dúvida tem
  "Decidir depois" (não entra; `pending_count`; volta ao reabrir o arquivo). Tela em `importar/Conferir.tsx` + `Secoes.tsx`.
- `classifyRows(rows, fps, existing, installments, settings)` (`dedupe.ts`): fingerprint/FITID → `duplicate`; mesmo dia/parcela/prefixo
  de outro arquivo: igual → `other_file`, dentro da tolerância → `changed`; `other_side`; manual → `match` (`installment` > `same` > `total`).
- **Manual reconhecido** (`linkPatch` em `plan.ts`): o ARQUIVO manda em data, valor, parcela, `invoice_due`, `original_description`,
  fingerprint, `external_id`; a PESSOA manda em descrição, categoria (nula → sugerida), Pessoal/Casa, pessoa e detalhamento. Lançado
  pelo TOTAL com parcela no arquivo = dúvida; confirmando, vira aquela parcela (as próximas são projetadas, não criadas).
  **Nunca** ponha `import_batch_id` num manual ligado (o lote apaga em cascata).
- Gravar/desfazer em `src/data/importWrite.ts`: `runImport` (lote com `file_name` e contagens `new/existing/changed/doubt/pending_count`;
  `changes` jsonb com o "antes" lido do banco de cada update e a linha inteira de cada delete), `undoImport`, `applyFixes`
  (apaga antes de mudar) e `revertChanges`. Cópia de dados leva as contagens e `file_name`, nunca `changes`.
- Limites em `user_preferences.import_settings` (`src/domain/importSettings.ts`: valor 5% ou R$ 2, estorno 90 dias, lançado à mão
  2 meses; por campo, volta ao padrão se inválido). Ajustes → **Importação** (`?aba=importacao`, `ajustes/Importacao.tsx`): padrões +
  revisões (`src/domain/importReviews.ts`: `valueDuplicates`, `lateRefunds`, `manualTwins`), com Corrigir / Não é (`dismissed`
  `rev-valor:`/`rev-estorno:`/`rev-mao:<id8>|<id8>`) / Corrigir todos / Desfazer.
- Histórico: `src/domain/importHistory.ts` (`batchBadges`, `lastImportText`); Pronto diz "Importação registrada" quando nada mudou;
  Contas/Cartões mostram "Última importação" + "Em dia"/"Importar…" (`importReminders`, `useContas().behind`).
- Nome todo em minúsculas aparece no padrão do app (`displayName`, só exibição).

## Entradas que se repetem e Reembolso (02/01/27)

- Spec `docs/superpowers/specs/2027-01-02-entradas-previstas-reembolso-design.md`. Tudo num hook só: `useIncomeOutlook`
  (`src/data/incomeOutlook.ts`), usado por `homeMoney`, Planejamento → Entradas e sino.
- `suggestIncomePlans(..., { today, excludeNames })`: todo o histórico, ≥ 2 meses, dias até 4 (com virada de mês); fora
  `needs_review`, entradas em categoria de GASTO, `NOT_INCOME` (resgate/aplicação/invest/rendimento/CDB/tesouro/poupança na
  descrição ou na categoria), Pix com o próprio nome ou nome de pessoa do A receber (palavra inteira), < R$ 50 e faixa sem
  ocorrência há mais de 62 dias (`STOPPED_DAYS`). Valor = o do meio dos últimos 3; "varia" se algum dos últimos 6 difere > 5%.
- Saldo previsto: cadastradas; sem nenhuma, `plansFromSuggestions` (ids `sug:`). **Nunca a média de todas as entradas**
  (somava resgates, Pix entre contas e reembolsos). "O saldo pode não cobrir" continua só com cadastradas (o servidor usa a mesma regra).
- `stoppedPlans`: cadastrada ativa, criada antes do dia 1º de 2 meses atrás e sem recebimento nos 2 meses anteriores nem no atual →
  painel "Parou?" (Arquivar / Continua = `dismissed` `entrada-parou:<id8>|<aaaa-mm>`) e aviso `income` no sino (risco);
  sugestões não cadastradas = aviso `income` bom. Link `/planejar?aba=entradas`.
- `refund` se chama **Reembolso** na tela (antes "Estorno"). Importação: entrada com categoria de GASTO (regra ou histórico) vira
  `refund`. A revisar (grupos de entrada, só da conta): "Isto é reembolso de um gasto" (`reclassifyPatch` `to: 'refund'`; já abre
  sozinho se a entrada estava numa categoria de gasto) e "Isto é recebimento de uma pessoa" (`to: 'settlement'`, `direction in`).
  Com "Lembrar", a regra do reembolso guarda só a categoria de gasto (a importação faz virar reembolso).

## Lembretes no celular (Web Push)

- `financas.push_subscriptions`: um aparelho por linha, só da própria pessoa (`owner_id` por trigger, `mfa_ok`).
  Sair do app cancela a inscrição do aparelho (`disablePush()` em `signOut`).
- `financas_private.push_config` (sem políticas, ninguém lê pela API): chaves VAPID e `cron_secret`, criadas no servidor.
- Edge Function `supabase/functions/financas-lembretes` (Deno; empacotada com `npm run build:lembretes` em `dist/`, ignorado
  pelo Git; publicada pelo conector com `verify_jwt=false`). Ações: `public-key`, `test` (usuário pelo token), `send`
  (só com `x-cron-secret`). CORS só `https://duduffernandes.github.io`. Remove inscrições que respondem 404/410.
- Regras puras: `src/domain/reminders.ts` (vence hoje ou amanhã, não paga, saldo que não cobre, fatura que fechou ontem;
  **sem valores** na notificação) e `src/push/reminderJob.ts` (conta pessoal → dono; da Casa → os dois; fatura → dono do cartão).
  A função carrega contas corrente/dinheiro, transações delas desde a referência, `income_plans` e `import_batches`.
- Agendamento: `pg_cron` + `pg_net` (exceção aprovada no projeto "Pessoal"), job `financas-lembretes` às 11h UTC (8h de
  Brasília), criado por `financas_private.schedule_reminders(url)`. `public/push-sw.js` entra no SW por `importScripts`.

## Comandos

```bash
npm run dev          # app local (precisa de .env.local, veja .env.example)
npm run lint         # ESLint
npm run typecheck    # TypeScript
npm test             # testes unitários (cálculos, utilitários)
npm run db:start     # Supabase local (Docker)
npm run db:reset     # recria o banco local aplicando as migrações
npm run test:db      # testes de privacidade contra o Supabase LOCAL
npm run test:e2e     # ponta a ponta (390 px e 1440 px) contra o Supabase LOCAL
npm run build        # build de produção
```

Testes nunca rodam sobre os dados reais. `tests/db/helpers.ts` recusa qualquer URL que não seja local.

## Versão do app (01/01/27)

- Número = data da publicação em Brasília + código curto do commit ("2027.01.02 · 73c9fac"), feito pelo build
  (`define` `__APP_SHA__`/`__APP_BUILT_AT__` em `vite.config.ts`; no CI vem de `GITHUB_SHA`). Regras em `src/domain/version.ts`,
  constantes em `src/version.ts`. Não há número para aumentar à mão.
- Ajustes → fim de todas as abas: quadro "Versão" (`components/versao/Versao.tsx`) com "O que mudou" (`src/domain/changelog.ts`;
  `?novidades=1` abre e rola até lá). **Ao publicar algo que o casal vai notar, acrescente uma frase simples no dia** (sem dados reais).
- Aviso "App atualizado para a versão …" uma vez por versão, por aparelho (`AvisoAtualizado` no `Layout`): `cf-prefs.seenVersion`;
  na 1ª abertura do aparelho só guarda, sem avisar.

## Publicação

- `.github/workflows/ci.yml`: lint, tipos, testes (unit, privacidade, e2e) e, na `main`, publica no
  Pages. A URL e a chave publishable de produção ficam em `.github/supabase-public.env` (valores públicos).
- `.github/workflows/manter-ativo.yml`: ping 2x por semana. Não é garantia; o GitHub desativa
  agendamentos após 60 dias sem atividade no repositório.
