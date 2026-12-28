# Uso diário: faturas do Itaú, pagamento automático e melhorias do Início — desenho

**Pedido (Eduardo, 29/12/2026):** "quero usar o app diariamente para ter na palma da mão todas as informações de
conta e cartão". Aplicar as melhorias 1 a 8 propostas e revisar usabilidade e visual. Ler as faturas do Itaú
(Mastercard e Visa): PDF da fatura fechada e Excel (.xlsx) da fatura aberta.
Popular o banco com as faturas enviadas. Não publicar nada no GitHub (os arquivos reais nunca entram no
repositório; os testes usam cópias com dados inventados). Camila (Nubank Mastercard) manda o modelo depois.

## O que as faturas reais mostraram

1. **Parcelas vêm com a data da compra original** ("08/12 KIWIFY 11/12" na fatura que vence em 07/12/2026). Com a
   regra atual (fatura pelo dia de fechamento), a parcela iria para dezembro de 2025 e contaria na média errada.
2. **O Itaú não fecha sempre no mesmo dia** (compra de 28/11 na fatura de dezembro, de 29/11 na de janeiro).
3. **O pagamento automático aparece na fatura** ("PAGAMENTO DEB AUTOMATIC", "Pagamento Debito Automatico"), e o app
   hoje ignora pagamento lido pelo lado do cartão.
4. **A fatura aberta (Excel) depois vira a fatura fechada (PDF)**, com a MESMA compra escrita de outro jeito
   ("Posto Exemplo Comercial Centrobra" × "POSTO EXEMPLO COMERCIAL CE"). A impressão digital atual não pegaria.
5. O PDF tem a seção "Compras parceladas – próximas faturas", que é previsão, não lançamento.

6. **Extrato da conta corrente Itaú (PDF)**: uma coluna `dd/mm/aaaa DESCRIÇÃO valor`, do mais novo ao mais antigo,
   com linhas "SALDO TOTAL DISPONÍVEL DIA" (saldo do fim do dia, inclui a aplicação automática) e "SALDO ANTERIOR".
   O débito da fatura vem como "FATURA CARTAO MASTER" / "FATURA CARTAO VISA" (o app hoje não reconhece);
   o valor bate exatamente com a fatura daquele cartão. "REND PAGO APLIC AUT MAIS" é rendimento (receita pequena).
   Pix para o próprio nome e "PIX TRANSF ITAU CO" podem ser transferência para outra conta: ficam para a pessoa decidir.

## Abordagens consideradas

- **A. Guardar em cada lançamento do cartão a fatura a que ele pertence (`invoice_due`, data de vencimento)** e,
  para parcela de compra antiga, usar como data o mesmo dia no mês do período da fatura. *Escolhida*: a fatura
  do banco é a verdade; a média e o "custo do mês" passam a contar a parcela no mês em que ela é cobrada.
- B. Só ajustar o dia de fechamento do cartão: falha no fechamento variável e nas parcelas.
- C. Guardar a data original e calcular tudo a partir dela: exige mexer em todas as médias; não resolve o fechamento.

## Desenho

**Banco (migração nova, só `financas`):** `transactions.invoice_due date` (só com `card_id`). Nada mais muda.

**Regra da fatura (`src/domain/planning.ts`):** lançamento com `invoice_due` entra na fatura daquele vencimento;
sem ele, regra atual pelo dia de fechamento. `card_payment` continua abatendo as faturas mais antigas.

**Leitura (só no aparelho):**
- `src/import/itauPdf.ts`: texto do PDF (pdf.js empacotado no app, worker do próprio site; senha só em memória)
  → final do cartão, vencimento, linhas de "Pagamentos efetuados" e "Lançamentos: compras e saques" (parcela
  "11/12"), ignorando "próximas faturas", totais e textos. Confere: soma das compras = "Lançamentos atuais";
  se não bater, avisa na revisão.
- `src/import/xlsx.ts` + `itauXlsx.ts`: Excel lido com descompactação pequena (fflate) e o XML da planilha
  → vencimento, final do cartão, linhas com "Parcela X de Y". Confere com "Valor (parcial)".
- O app escolhe o cartão pelo final (4 últimos dígitos) quando bate.
- Parcela de compra antiga: data = mesmo dia no mês anterior ao vencimento (limitado ao último dia), só quando a
  data original é anterior ao período da fatura.

- `src/import/itauExtratoPdf.ts`: extrato da conta → linhas (pula as de saldo); confere cada "SALDO TOTAL
  DISPONÍVEL DIA" com saldo anterior + lançamentos até aquele dia (aviso com o dia que não bate); saldo final
  vira `ledgerBalance` (atualizar o saldo de referência na revisão, como no OFX). Pagamento "FATURA …" vira
  pagamento de fatura; o cartão é o único com fatura em aberto daquele valor (senão a pessoa escolhe).

**Duplicidade entre formatos:** no mesmo cartão, mesma data (já ajustada), mesmo valor, mesma parcela e mesmo começo
do nome (3 primeiras letras) = "já importado (outro arquivo)".

**Pagamento da fatura (melhoria 1):**
- Linha de pagamento lida na fatura vira "pagamento de fatura" saindo da conta de pagamento do cartão (se houver),
  marcada para não duplicar quando o extrato da conta chegar depois (e vice-versa).
- Botão "Já paguei" em cada fatura fechada/aberta do Início: registra o pagamento do valor em aberto, da conta de
  pagamento, com a data de hoje. Mesma proteção contra duplicar.

**Melhorias 4–8:** gráfico de 12 meses por categoria (tocar numa categoria em "Categorias contra a média");
ordem do Início com setas ↑↓ em Personalizar (`user_preferences.home_order`); cartão da meta mais próxima;
busca por valor e período em Lançamentos; atalhos com os 5 lançamentos mais repetidos no "+".

**Melhoria 3 (lembrete no celular):** fica por último e depende do OK do Eduardo para ligar as extensões de
agendamento no projeto compartilhado "Pessoal" (afetam o projeto todo) e guardar a chave do envio como segredo.

**Popular a produção:** os dois PDFs de dezembro e os dois Excel de janeiro, lidos com o MESMO código do app, num
lote de importação por arquivo (dá para desfazer no app), como o próprio Eduardo (RLS valendo). Cartões: finais,
fechamento e vencimento informados pelo Eduardo, conta de pagamento Itaú.

## Fora do escopo
Nubank (falta o modelo); extrato da conta em PDF; push sem o OK das extensões.

## Decisões do construtor (minhas)
fflate para o Excel em vez de SheetJS (o pacote do npm está parado e com alerta de segurança); data da parcela
como descrita acima; comparação por 3 letras do nome na duplicidade entre formatos.
