# Parcelas e faturas por cartão — plano

> Execução inline (superpowers:executing-plans). Passos em ordem TDD.

**Objetivo:** Planejar → Parcelas e faturas separada por cartão, com limite do cartão e da conta lidos dos PDFs, fatura
contra a média, fatura que abre os lançamentos e simulador de compra parcelada.

**Desenho aprovado (conversa de 29/12/2026):**
- Topo: radiogroup "Cartão" Todos | <cada cartão ativo> (igual a Lançamentos). `?cartao=<id>` na URL.
- Todos: resumo curto por cartão (fatura aberta, fechadas a pagar, ainda a pagar em parcelas, limite) + bloco de cada cartão.
- Bloco do cartão: fecha/vence, "Melhor dia para comprar: dia X"; limite (usado/disponível); faturas (última paga, fechadas,
  aberta, até 3 futuras) com seta contra a média das 3 anteriores e link para `#/lancamentos?origem=cartoes&cartao=<id>&fatura=<aaaa-mm>`;
  próximas parcelas por fatura que vence em (12 faturas); parcelas que terminam (6 faturas); cada parcelamento com barra
  "N de T já faturadas", fatura em que termina, valor/mês e quanto falta; total ainda a pagar em parcelas; simulador.
- Parcelas sem cartão (carnê/boleto na conta): bloco "Outras parcelas".
- Limites: `cards.credit_limit_cents`, `accounts.overdraft_limit_cents` (nulos = não informado). Lidos da fatura Itaú
  ("Limite total de crédito 9.999,99") e do extrato ("(+) LIMITE DA CONTA TOTAL 9.999,99" / "LIMITE DA CONTA CONTRATADO R$ …")
  e gravados ao importar; editáveis em Contas e cartões. Limite da conta aparece em Contas e nos detalhes do saldo (não entra no disponível).

## Regras (puras, `src/domain/cardView.ts`)
- Mês de uma parcela = mês de VENCIMENTO da fatura: `invoice_due` quando houver; senão `dueMonthOfTx`. Projetada n = último
  vencimento conhecido + (n − último número).
- Fatura aberta = `invoiceDue(invoiceMonthOf(today))`. "Próximas parcelas" = vencimento > fatura aberta.
- Comprometido = Σ (total − pago) das faturas fechadas e da aberta + Σ parcelas com vencimento > aberta.
  Limite disponível = limite − comprometido (pode ficar negativo: mostra "acima do limite").
- Fatura contra a média: média das 3 faturas anteriores com valor (`verdictOf`).
- Melhor dia: dia seguinte ao fechamento (31 → 1).
- Simulador: total ÷ n, centavos que sobram na 1ª; 1ª parcela na fatura de uma compra feita hoje; mostra cada fatura
  antes/depois e o limite disponível depois.

## Tarefas
1. Migração `20261230000003_limites.sql` (colunas, check ≥ 0) + `finance.ts` (schemas e saves) + `backup/format.ts`. Teste db.
2. Leitores: `ParseResult.card.creditLimitCents`, `ParseResult.accountLimitCents`. Testes com linhas fictícias.
3. Importar grava os limites (cartão/conta escolhidos) e mostra na revisão; Contas: campo "Limite" nos formulários.
4. `cardView.ts`: `cardOverview`, `simulatePurchase`, `bestPurchaseDay` + testes.
5. `Parcelas.tsx` com o desenho; e2e (fase11) + axe (`planejar?aba=parcelas`), docs, publicar.
