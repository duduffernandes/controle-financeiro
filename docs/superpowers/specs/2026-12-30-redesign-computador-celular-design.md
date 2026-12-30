# Redesenho das telas: computador e celular — design

Data: 30/12/2026. Aprovado pelo Eduardo tela por tela, com imagens de exemplo em
`docs/superpowers/specs/telas-redesign/` (computador, celular, login e ícone). Todos os valores, lojas,
cartões e cidades das imagens são **fictícios**.

## Por que

O app cresceu fase a fase e cada tela ganhou um jeito próprio. O objetivo é organizar tudo por função,
com abas dentro de cada seção, usar bem a tela larga do computador e levar **todas** as funções novas
para o celular, com toque e tamanhos adequados. A tela de login ganha um leão 3D e um visual imponente.

## O que NÃO muda (regras de `CLAUDE.md`)

- Privacidade: Casa mostra ao outro só data, descrição, valor, categoria, parcela e quem pagou; acesso a
  dados de outra pessoa exige aal2 + `access_grants`; "Quem vê o quê" sempre visível.
- Segurança: RLS em tudo, `(select auth.uid())`, só chave publishable, arquivos lidos só no navegador,
  senha de PDF só em memória, CSP por meta tag, nada financeiro em cache, `clearLocalData()` ao sair.
- Dinheiro em centavos, datas `America/Sao_Paulo`, cálculos em funções puras testadas.
- Investimento continua sendo gasto.

## Abordagens consideradas

1. **Reescrever tela por tela sobre os componentes atuais** (escolhida): mantém dados, rotas, testes e
   regras; troca o layout e acrescenta o que falta. Menor risco e entrega em fases.
2. Biblioteca de componentes pronta (ex.: shadcn/Radix): visual rápido, mas traz dependências novas e
   foge da paleta "Céu" já validada no axe.
3. App separado para o computador: duplica regras e testes. Descartada.

## Navegação

- **Nomes:** "Importar extrato" passa a **"Importar arquivo"** (menu, botão +, título, atalhos);
  "Planejar" passa a **"Planejamento"** (menu, título, links "Ver em Planejamento ›"). Rota `/planejar`
  continua (links antigos funcionam).
- **Computador (menu lateral):** + Novo lançamento, ⇧ Importar arquivo; Início, **Análise**,
  Lançamentos, Planejamento, Casa; embaixo Contas e cartões, Ajustes, Ocultar valores.
- **Celular (barra de baixo):** Início, Análise, **+**, Lançamentos, **Planos**, Casa. O + abre Novo
  lançamento / Importar arquivo. Topo: sino e engrenagem (Ajustes); Contas e cartões fica em Ajustes →
  Perfil. A barra some em formulários e na importação (como hoje).
- O nome curto do app instalado continua **"Finanças FW"** (`short_name` e `apple-mobile-web-app-title`).

## Padrões de tela

| Computador | Celular |
|---|---|
| Barra de topo: título, subtítulo, controles (mês, Meu/Casa, média), sino | Título + sino + engrenagem; controles numa linha abaixo |
| Abas em pílula (`?aba=`) | Mesmas abas numa fileira que desliza para o lado; a ativa fica visível |
| Coluna da direita (filtros, resumo, ações) | Vira caixa no topo, botão "Filtros" ou janela que sobe |
| Painel lateral (detalhe, conversa, editar) | **Janela que sobe de baixo** (bottom sheet), fecha no ✕, tocando fora ou Esc |
| Tabela | Lista com linhas de toque ≥ 44 px |
| Caixas do Início, 3 por linha com setas | 1 por vez, deslizar, nomes clicáveis embaixo |
| Seleção com caixas de marcar + barra | Segurar o dedo seleciona; barra escura com ações acima da barra de baixo |

- **Tamanho da letra** (novo, Ajustes → Aparência): Normal / Grande / Maior, **por aparelho**
  (`cf-prefs.fontScale`), aplicado na raiz (`html { font-size }`). Sem rolagem lateral até "Maior".
- Cores e regras de cor de hoje continuam: sem bordas vermelhas/laranjas em cartões; alertas
  centralizados na caixa do topo do Início e no sino; barra única com alvo que anda (verde até a média,
  laranja até o máximo, vermelho = novo máximo).

## Telas

### Início
Topo com saudação, data e clima (cidade escolhida em Ajustes, texto do Open-Meteo), mês (‹ ›), "Média: N
meses", Personalizar, sino. Caixa de **Alertas** (não pode ser escondida; clicar marca como visto).
Linhas: **Detalhes das contas** (Saldo na conta — texto "conta corrente", sem "+ dinheiro" —, Fluxo do
mês, Saldo previsto), **Faturas dos cartões** (um por cartão + total; % do limite; Fecha / Vence / Melhor
dia), **Análise rápida** (Mês × média, Custo por mês, Pra onde foi, Categorias × média), **Planejamento**
(Próximos 30 dias com ✓ Paguei, Orçamento, Meta mais próxima), **Sugestões**. Cada linha tem "Ver …"
para a tela completa; caixas mostram mais itens quando há espaço. Também: mês passado, ocultar valores,
modo escuro, esqueleto ao carregar e a visão da Camila. Personalizar: ordem e visibilidade das linhas.

### Lançamentos
Abas **Transações / Categorias / A revisar (N) / Recorrentes**.
- Transações: agrupado por dia com total e saldo do fim do dia (conta corrente); busca; filtros (origem,
  cartão, fatura, Pessoal/Casa, só sem categoria, período); resumo Entradas/Saídas/Resultado; seleção em
  lote (Mudar categoria, Marcar Casa/Pessoal, Já revisei). Clicar abre o lançamento numa janela (no
  computador, centralizada; no celular, sobe de baixo).
- Categorias: cartões por grupo com barra × média, orçamento e subcategorias; rosca "Pra onde foi".
- A revisar: agrupado por loja; chips de categoria sugerida; Pessoal/Casa; "Lembrar para as próximas
  compras aqui" (cria regra); "Salvar os N".
- **Recorrentes** (novo): "Assinaturas e serviços" e "Contas da casa"; selos conta fixa / aumentou /
  parecido com outro / parou? / valor varia; ações Virar conta fixa, Não é recorrente (só some da lista),
  Marcar como cancelada.

### Análise
Topo: Meu / Casa / Tudo, mês e média (3/6/12). Abas **Visão geral** (Mês × média, Pra onde foi, Sobra do
mês, custo 12 meses com linha da média, "O que puxou o mês"), **Por categoria** (tabela + detalhe: 12 meses
e onde mais gastou), **Evolução** (entradas, saídas, sobra, % guardado, saldo no fim do mês — em branco
antes da primeira importação), **Comparar meses** (barras divergentes, A/B, atalhos). "Tudo" = custo real.
Clicar numa barra abre os lançamentos filtrados.

### Planejamento
Topo: Meu / Casa. Abas **Economizar** (Vou fazer / Adiar 30 dias / Ignorar; "Você está fazendo";
Ignoradas), **Orçamento** (barra verde < 80%, laranja ≤ 100%, vermelha acima; marca de "hoje"; "perto do
limite" considera o ritmo; limites sugeridos), **Entradas** (recebida / a receber / não caiu ainda;
entradas que se repetem), **Contas a pagar** (Atrasadas / Próximos 7 dias / Até o fim do mês / Pagas;
✓ Paguei e Desfazer; calendário pequeno — clicar no dia filtra; .ics), **Parcelas e faturas** (caixas por
cartão, parcelas 6 meses, "Terminam logo", "Posso parcelar?"), **Metas** (selos, "Quanto dá para guardar").

### Casa
Abas **Resumo** (total × média, Quem pagou, Acerto do mês, por categoria × média, 6 meses com a regra de
cor do Início, Precisa de atenção), **Lançamentos da casa** (💬 contagem; conversa: comentar, contestar,
resolver, editar — só quem pagou edita), **Acerto 50/50** (meses com Fechar mês / Ver a conta, aviso de
ajuste após fechamento, Pix com Desfazer, Saldo pendente, registrar Pix). A Camila vê a mesma tela e pode
fechar meses e registrar Pix. Contestação gera alerta na caixa do Início e no sino.

### Contas e cartões
Abas **Contas** (saldo, barra do limite, último extrato, histórico do saldo, ajustes e importações;
**Conferir saldo**), **Cartões** (caixas; editar abre ao lado / sobe de baixo; 4 últimos dígitos, nunca
número completo nem CVV), **Arquivados** (Reativar). Aviso após 10 dias sem importar uma conta.
- **Conferir saldo:** a pessoa digita o saldo do banco; se diferente, cria um lançamento "Ajuste de
  saldo" na conta, com a diferença, na data de hoje.

### Ajustes
Abas **Perfil** (nome, cidade do clima, Sua casa, links: Contas e cartões, Personalizar o Início,
Instalar, Ajuda), **Aparência e avisos** (tema, tamanho da letra, ocultar valores ao abrir, um interruptor
por tipo de aviso — desligar tira só da caixa e do sino daquela pessoa, as cores dos cartões continuam —,
lembretes no celular), **Segurança** (2 etapas, permissões só do administrador, Sair, Quem vê o quê),
**Categorias** (grupos e subcategorias: renomear, **mover**, ícone/cor, arquivar; Arquivadas),
**Regras de importação** (sub-abas Revisar / Todas as regras), **Seus dados** (JSON, CSV, Restaurar,
Excluir, O que está guardado, lembrete de cópia).
- **Mover subcategoria:** escolher o novo grupo (mesmo tipo). Muda só `parent_id`; lançamentos, regras e
  orçamento seguem o id e passam a contar no novo grupo. Bloqueia se já houver subcategoria com o mesmo
  nome no destino.
- **Regras de importação:** Sugestões (mesma loja ≥ 3 vezes na mesma categoria, sem regra): Criar regra /
  Ignorar (para sempre) / Criar todas. Regras sobrepostas (uma é prefixo da outra): Juntar / Manter as duas.
  Sem uso há 6 meses (pré-marcadas): Apagar as marcadas. Todas: usos, último uso, Editar, Aplicar aos antigos.
- **Lembrete de cópia:** só na aba Seus dados, depois de 30 dias da última cópia baixada.

### Importar arquivo
Passos **Arquivo → Colunas (só CSV/Excel) → Conferir → Pronto**.
- Arquivo: arrastar ou escolher (OFX, CSV, PDF, Excel; "lido aqui e não é enviado nem guardado"); "De onde
  é o arquivo?" com data do último extrato / fechamento; senha de PDF numa janela, só em memória; à direita
  (celular: em cima) "Para importar" e Importações anteriores com Desfazer.
- Colunas: ajustes do arquivo, o que é cada coluna, prévia "Como vai ficar", modelo (só posições).
- Conferir: filtros Todos / Novos / Parecem repetidos / Sem categoria; selos novo, já existe, parece
  repetido, sem categoria, parcela; categoria e Pessoal/Casa por linha; para repetidos "Só conferir" ou
  "Criar novo"; ações em lote; resumo; checagem do saldo do extrato; botão "Importar N lançamentos" (no
  celular fixo embaixo).
- Pronto: totais, Revisar os sem categoria, Ver lançamentos, Importar outro arquivo, "Aprendi com esta
  importação" (sugestões de regra), Desfazer esta importação.

### Login e ícone
- Login = opção **B com o fundo da C** (`telas-redesign/login.webp`): fundo escuro com luz dourada,
  **"Controle Financeiro" grande em dourado** e "FERNANDES WANDERLEY" espaçado embaixo, leão 3D atrás do
  cartão com as patas na borda, cartão escuro quente, campos E-mail e Senha (com "mostrar"), botão dourado
  "Entrar". Sem "Esqueci minha senha" e sem o texto de acesso restrito. O leão flutua devagar e inclina
  levemente com o mouse; parado com `prefers-reduced-motion`.
- O leão é **SVG próprio** (gradientes e sombras; gerador de referência em
  `telas-redesign/fontes/leao3d.py`), sem imagem ou serviço externo.
- Ícone = **B** (`telas-redesign/icone.webp`): leão segurando o cartão sobre o fundo dourado. Gerar
  `favicon.svg`, `apple-touch-icon.png`, `pwa-192.png`, `pwa-512.png` e `pwa-512-maskable.png` (área segura).
- Sem o link, a troca de senha esquecida é feita pelo administrador no painel do Supabase (combinado).

## Banco (só esquemas `financas` / `financas_private`)

- `user_preferences`: novas colunas `weather_city text` (1–80), `muted_notices text[]` (tipos de aviso
  desligados, ≤ 30), `seen_notices text[]` (avisos vistos, ≤ 300 chaves de 1–80), `last_backup_at
  timestamptz`. Limite de `dismissed` sobe para 500 (sugestões de regra ignoradas `rule:`, regras
  sobrepostas mantidas `overlap:`, recorrentes `rec-no:` / `rec-cancel:`).
- `category_rules`: `use_count int not null default 0`, `last_used_at timestamptz`; atualizadas pelo
  próprio dono ao importar ou aplicar.
- `transactions`: novo `kind = 'adjustment'` (com `direction`) para "Ajuste de saldo": entra no saldo da
  conta, **não** entra em gastos, entradas, médias nem Casa.
- Mudança de `categories.parent_id` já é validada pelo gatilho atual (mesmo tipo, mesma casa, um nível);
  falta só garantir por teste que mover funciona e mantém lançamentos/regras/orçamentos.
- Tudo com RLS, `revoke`, `(select auth.uid())` e testes de privacidade.

## CSP e serviços externos

- `connect-src` ganha `https://geocoding-api.open-meteo.com https://api.open-meteo.com`. Só o nome da
  cidade (e depois latitude/longitude) sai do aparelho; nenhum dado financeiro. Sem chave.

## Testes

- Funções puras novas com testes (`*.test.ts`): sugestões de regra, regras sobrepostas, regras sem uso,
  recorrentes, ritmo do orçamento, calendário de contas, ajuste de saldo, lembrete de cópia, escala da letra.
- Banco: privacidade das colunas novas, mover subcategoria, `adjustment`.
- e2e nos dois tamanhos (390 e 1440) para cada tela; axe claro/escuro; letra "Maior" sem rolagem lateral.
- Nunca sobre dados reais.

## Fora deste trabalho

- Leitor de fatura do Nubank (aguarda amostra em `amostras-privadas/`).
- Revisão da conta de custos da Casa (combinado para depois).

## Deixado para quem constrói (decisões minhas, marcadas)

- Ajuste de saldo como novo `kind = 'adjustment'` em vez de gasto/entrada (para não distorcer médias).
- Vistos/desligados de avisos em `user_preferences` (arrays) em vez de tabela nova.
- Uso das regras contado pelo cliente ao importar (o banco não sabe qual regra classificou cada linha).
