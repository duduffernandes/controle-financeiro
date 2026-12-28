# Melhorias, rodada 2: previsão do saldo, revisão em lote e Lançamentos por origem

## Por quê
O Eduardo usa o app no dia a dia, com a conta Itaú e dois cartões. O saldo de hoje pode não cobrir as faturas
do mês seguinte (débito automático), a menos que os salários entrem antes.
Hoje o app não sabe em que dia as entradas caem e não avisa. Além disso, há muitos lançamentos importados sem
categoria, e a busca não acha nada por categoria ("Transporte", "Sem categoria").

## Escopo
Pedidos 1, 2, 3, 4, 5, 7 e 9 da lista de melhorias, mais a divisão de Lançamentos por origem e a correção da busca.
Ficam para a próxima rodada: 6 (Casa por regra), 8 (vários arquivos de uma vez), 10 (investimento e patrimônio).

## Decisões do Eduardo
- Entradas previstas: o app **sugere** pelo histórico e a pessoa **confirma** ou ajusta (valor e dia) em Planejar.
- Cartões em Lançamentos: agrupados **por fatura** (vencimento), com escolha do cartão.
- Busca: no **mês aberto**, com o atalho "Buscar em todos os meses (N)".

## Como fica

### 2. Entradas previstas (Planejar → nova aba "Entradas")
- Tabela nova `financas.income_plans`, PESSOAL (`owner_id`): descrição, valor, "valor varia", dia do mês (1–31;
  31 vira o último dia), conta onde entra, arquivada. RLS como os dados pessoais (`can_read_user_data` /
  `can_edit_user_data`, `mfa_ok`).
- Sugestões: mesma origem (`merchantKey`) com entrada em ≥ 2 meses diferentes → uma sugestão por "faixa de dia".
  Várias entradas com o mesmo nome (ex.: vários "SALARIO") são separadas pelo dia (diferença ≤ 4 dias
  = mesma entrada). Valor sugerido = o mais recente; "varia" se os valores diferirem mais de 5%.
  Botões: "Criar" (abre já preenchido) e "Agora não" (some; guardado em `user_preferences.dismissed`).
- "Já entrou este mês?": uma entrada do mês com a mesma origem, a até 7 dias do dia previsto e o valor mais
  próximo conta como recebida. Sem marcação manual.
- O saldo previsto passa a usar as entradas previstas que ainda não entraram, quando houver alguma cadastrada.
  Sem nenhuma, continua usando a média, como hoje.

### 1. "O saldo não cobre"
- Linha do tempo pura (`src/domain/cashflow.ts`): saldo de hoje da conta corrente e do dinheiro, depois, dia a dia
  pelos próximos 35 dias, soma as entradas previstas e tira as contas a pagar (não as do cartão) e o que falta
  pagar de cada fatura no vencimento. No mesmo dia, as entradas entram antes das saídas.
- Primeiro dia em que o saldo fica negativo, com até 10 dias de antecedência: alerta no topo do Início, que não
  pode ser escondido: "O saldo pode não cobrir a Fatura Visa de 06/01: faltam R$ 1.234,56". Também
  vai para o sino.
- Lembrete no celular, sem valores, a até 3 dias: "O saldo pode não cobrir a fatura do Visa de 06/01".

### 3 e 4. Revisar em lote e categoria automática
- "A revisar" mostra os lançamentos agrupados por estabelecimento (`merchantKey`), com o maior grupo primeiro:
  nome, quantidade, total e a categoria sugerida já escolhida (regra > histórico > palavra-chave).
  Um toque em "Aplicar a N" muda todos, tira de "a revisar" e, com "fazer sempre assim" (marcado de início),
  cria a regra para as próximas importações. A lista um a um continua disponível.
- A lista de palavras-chave cresce: compras online (Amazon, Mercado Livre, Shopee, Shein, AliExpress, Magalu),
  restaurantes e bares, hotéis e viagens (hotel, pousada, Booking, Airbnb, companhias aéreas, Smiles), games
  (Steam, PlayStation, Xbox, Nintendo), telefone e internet (Vivo/Telefônica, Claro, TIM, Oi), seguros, impostos
  (Receita Federal, DAE, DAS), escola, gás com o nome cortado pelo banco (SUPERGASBRA), sorvete e açaí.
  Só nomes de marcas e palavras genéricas, nenhum dado da pessoa. Só sugere categorias que existam.

### 5. Contas fixas encontradas no extrato (Planejar → Contas)
- Saídas da conta corrente (não cartão, não transferência), sem parcela, com a mesma origem em ≥ 2 meses,
  uma por mês e valores a ±35% → "Encontramos contas que se repetem: Academia (dia 5, R$ 120,00): Criar conta /
  Agora não". "Criar" abre o formulário já preenchido (mensal, dia mais recente, valor mais recente, "estimado"
  se variar). Some se já houver conta a pagar com nome parecido. Recusa em `user_preferences.dismissed`.

### 7. Fim das parcelas (Planejar → Parcelas)
- Resumo no topo: "Janeiro: acabam 4 parcelas · libera R$ X por mês a partir de fevereiro", para os próximos
  6 meses que têm parcelas terminando. Usa a mesma projeção de parcelas futuras que já existe.

### 9. Lembrete para importar
- Cartão: do dia seguinte ao fechamento até haver uma importação desse cartão que cubra o fechamento →
  aviso no sino "A fatura do Visa fechou em 30/12: hora de importar" (link para Importar).
- Conta corrente: se a última importação da conta tem mais de 7 dias → "Importe o extrato da Conta Principal".
- Lembrete no celular no dia seguinte ao fechamento (uma vez, sem valores).

### Lançamentos: Consolidado / Conta corrente / Cartões
- Seletor acima de Transações/Categorias (`?origem=conta|cartoes`; sem nada = Consolidado, como hoje).
- **Conta corrente**: só lançamentos de contas do tipo corrente ou dinheiro (sem cartão). O pagamento da fatura
  aparece aqui (saiu da conta). O resumo mostra entradas, saídas e o resultado do mês.
- **Cartões**: chips "Todos" e um por cartão. O seletor de mês vira "Fatura que vence em jan/2027" (mês do
  vencimento). Lista as compras, estornos e pagamentos daquela fatura. O resumo mostra compras, estornos e
  créditos, total e pago/em aberto, e confere com a fatura do Início.
- A aba Categorias respeita a mesma origem.

### Busca
- Acha por: descrição, valor (como hoje), categoria e grupo (com as subcategorias; "transporte" acha Combustível
  e App e táxi), "sem categoria", nome do cartão ou da conta, tipo ("transferência", "pagamento de fatura",
  "receita") e "casa". Sem diferenciar maiúsculas e acentos.
- Procura no mês aberto (ou na fatura, em Cartões) e, se houver resultados em outros meses, mostra
  "Buscar em todos os meses (N)".

## Privacidade e segurança
- `income_plans` é pessoal, com RLS que nega por padrão; o administrador só vê com aal2 e permissão, como nos
  outros dados pessoais. Nada da Casa revela renda.
- `dismissed` em `user_preferences` guarda só chaves (`bill:<origem>`, `income:<origem>|<dia>`), da própria pessoa.
- Os lembretes no celular nunca mostram valores.
- Nada de dados reais em testes ou documentos: só exemplos inventados.

## Fora do escopo
Casa por regra, vários arquivos de uma vez, investimentos e patrimônio, Nubank (falta modelo).

## Decisões minhas (o Eduardo pode corrigir)
- Antecedência do alerta: 10 dias no app e 3 dias no celular.
- Faixa de dia para separar salários com o mesmo nome: 4 dias. Tolerância para "já entrou": 7 dias.
- Conta corrente não inclui poupança e investimento (esses ficam no Consolidado).
