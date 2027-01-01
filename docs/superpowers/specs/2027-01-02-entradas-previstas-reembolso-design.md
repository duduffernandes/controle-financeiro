# Entradas previstas, sugestões e reembolso (02/01/27)

Pedido do Eduardo: o saldo previsto usava a média de TODAS as entradas (resgates, Pix das próprias contas,
reembolsos), o que inflava o previsto. Aprovado na conversa:

## Saldo previsto
- Com entradas cadastradas (Planejamento → Entradas): usa só elas (como antes).
- Sem nenhuma cadastrada (opção B): usa só as **entradas que se repetem** (as mesmas sugestões), nunca a média de tudo.
  O texto diz "com as entradas que se repetem" e convida a cadastrar.
- "O saldo pode não cobrir" continua só com as cadastradas (a mesma regra roda no servidor, que não tem as sugestões).

## Sugestões de entradas (`suggestIncomePlans`)
- Todo o histórico carregado (desde o lançamento mais antigo); recalculado sempre, então uma importação de datas
  antigas já entra.
- Mesma origem em **2 meses ou mais**, dia parecido (até 4 dias; 30 e 1º contam como perto).
- Fica de fora: lançamento a revisar, categoria de gasto, resgate/investimento/rendimento (categoria ou descrição),
  Pix com o nome da própria pessoa ou de alguém do "A receber", e abaixo de R$ 50.
- **Parou**: sem ocorrência há mais de 2 meses (62 dias) → não sugere.
- Valor = o do meio dos últimos 3; "varia" se algum dos últimos passa de 5% de diferença.
- Aparecem no Início (Saldo previsto), no sino (tipo `income`) e todas em Planejamento → Entradas.

## Entrada cadastrada que parou
- Ativa, criada antes dos 2 meses anteriores e sem recebimento em nenhum dos 2 meses anteriores nem no atual:
  aviso "X não entrou nos últimos 2 meses. Parou?" com **Arquivar** e **Continua** (`dismissed`
  `entrada-parou:<id8>|<aaaa-mm>`: volta a perguntar no mês seguinte). Nada sai do previsto sem a pessoa decidir.

## Reembolso (antigo "Estorno", kind `refund`)
- Nome "Reembolso" em todo o app. Fica na categoria de gasto e desconta do gasto dela.
- Importação: entrada (Pix recebido) com categoria de gasto vira Reembolso.
- Entrada só aceita categoria de entrada (formulário e A revisar).
- A revisar, grupos de entrada: "Isto é reembolso de um gasto" (escolhe a categoria de gasto; já vem aberto quando o
  lançamento tinha categoria de gasto), "Isto é recebimento de uma pessoa" (Pix de acerto do A receber),
  "Isto é transferência entre minhas contas", "Isto é resgate de investimento".

## Dados de produção (com o ok do Eduardo)
- As entradas com categoria de gasto e os Pix com o nome dele voltam para "A revisar" (`needs_review = true`).
