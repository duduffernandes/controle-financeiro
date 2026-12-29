# Início novo e Regras de importação editáveis — desenho (aprovado em 29/12/2026)

## Por quê
O Início ficou longo. Eduardo quer os números principais objetivos no topo, com a média em cada um dizendo se é bom
ou ruim, e poder olhar qualquer mês. As regras "fazer sempre assim" só podiam ser apagadas; ele quer criar e editar.

## Regras de importação (Ajustes)
- Nova regra e editar (texto, categoria, Pessoal/Casa/sem escolha). O texto é normalizado por `merchantKey`
  (sem acento, minúsculas, até 3 palavras) e vale pelo `applyRules` de sempre (igual ou "começa com").
- Prévia: quantos lançamentos meus a regra pegaria (gasto/estorno/receita), com exemplos.
- "Aplicar aos lançamentos já existentes": muda SÓ a categoria (não muda Pessoal/Casa de lançamento antigo) dos
  que a regra pega e estão com outra categoria; limpa `needs_review`.
- Busca. Sem migração (a tabela já permite update).

## Início
- Topo: mês escolhido (`?mes=aaaa-mm`, até o mês atual; "Voltar para hoje") + "Média: N meses" (barra 1–12,
  `cf-prefs.averageWindow`, vale para todas as médias do Início; o seletor 3/6/12 da Análise sai) + Personalizar.
- Data de referência: hoje (mês atual) ou o último dia do mês escolhido. Tudo do Início é calculado nela.
- Linha 1, lado a lado: "Saldo na conta"/"Saldo nas contas" (conta corrente; ~livres depois de pagar as faturas;
  média) e "Saldo previsto para dd/mm" (mês atual) ou "Saldo no fim do mês" (mês passado, valor real), com média
  dos saldos de fim de mês dos meses anteriores.
- Cartões lado a lado, resumidos: nome, final, valor da fatura, média, fecha/vence; fatura fechada a pagar continua
  visível; "Ver detalhes"/"Recolher" mostra o resto (texto da média, Já paguei, gráfico, link). Em mês passado: a
  fatura daquele mês (fechamento) com selo Paga / Não paga.
- Fluxo do mês: Entradas e Saídas = dinheiro que entrou/saiu das contas (`accountFlow`, inclui pagamento de fatura),
  cada uma com média até o mesmo dia; "Saldo projetado até o fim do mês" = entradas + entradas previstas restantes −
  saídas − contas restantes − faturas restantes (mês atual; mostra também "até hoje"); em mês passado, o real.
  Gastos da Casa com média. (Custo da Casa será repensado depois.)
- Abaixo: Análise do mês, Próximos 30 dias (só mês atual), Meta, Sugestão. Avisos sempre no topo.

## Abordagens
1. Data de referência única passada a todos os blocos (escolhida): reaproveita funções que já aceitam data.
2. Recalcular cada bloco por mês com funções novas: mais código, mais risco de divergir do resto do app.
