# Um número de meses em todo o app (02/01/27)

Pedido do Eduardo: "equalizar tudo para ficar no mesmo padrão", ajustando a exibição para mais ou menos meses.

## Abordagens
- **A (escolhida):** o "Comparar com: N meses" (1–12, `cf-prefs.averageWindow`) manda na média E no que os gráficos
  mostram: os N meses da média + o mês escolhido. O que se vê é o que entra na média.
- B: dois ajustes (Média e Mostrar 3/6/12/Tudo) — mais livre, mas gráfico e média podem discordar.
- C: como A, com mínimo de 3 meses nos gráficos — some a garantia "vejo o que entra na média".

## O que muda (N = "Comparar com")
- Saldo nas contas (Ver detalhes): gráfico diário desde o dia 1º de N meses atrás (antes 90 dias); fins de mês = os N anteriores.
- "Por mês" (Análise rápida e Ver detalhes): N + 1 colunas (antes 6 e 12).
- "Maior mês" da barra com alvo e das categorias: maior dos N meses anteriores (antes 12).
- Faturas do cartão: as N faturas anteriores + a aberta (antes 6). Fluxo/entradas/saídas e Gastos da Casa no Início: N meses.
- Casa → Resumo: média dos N meses anteriores COM DADOS, até o mesmo dia (antes "6 meses com dados quaisquer"), gráfico N + 1.
- Análise: categorias (mini barras e detalhe) com N + 1 meses; Evolução abre em N meses ("Como no Início"), ainda com 6, 12 e Tudo.
- Contas → histórico do saldo no fim do mês: N + 1 meses.

## Fica como está
- Listas de "6 maiores" (não são meses), parcelas das próximas 6 faturas (futuro), entradas "varia" (últimos 6 recebimentos).
- Meses sem dados continuam fora da média e aparecem em branco no gráfico.
