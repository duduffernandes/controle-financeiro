# Melhorias visuais: caixas, topo, parcelas e tipos (31/12/26)

Pedido do Eduardo, aprovado com as imagens em `telas-melhorias/` (dados fictícios).

## Por quê
Caixas e números desalinhados e de tamanhos diferentes; parcelas pouco visíveis; topo sem destaque;
textos começando com minúscula; pouco espaço entre textos e números.

## O que muda
1. **Caixas do Início**: as caixas de uma linha têm a mesma altura (a mais alta manda; alertas fazem a linha
   toda crescer). Valores dos blocos diminuem a letra para caber (nunca passam da borda). Título não é cortado
   pelo selo (quebra de linha). Mais espaço entre rótulo, número grande e texto de baixo; nomes do carrossel
   afastados das caixas.
2. **Análise rápida**: "Pra onde foi" e "Categorias × média" mostram só as linhas que cabem na altura das outras
   caixas, nunca menos de 3 nem mais de 6; o resto vira "+N grupos". No celular (1 caixa por vez) mostram 6.
3. **Por mês**: cor de cada mês pela regra da barra com alvo: verde até a média, laranja acima da média,
   vermelho para o maior mês da janela quando passa da média. Linhas tracejadas da média (cinza) e do máximo
   (laranja) com legenda; mês aberto em destaque.
4. **Mês × média**: selo "+12% · R$ 470,80 acima".
5. **Topo do Início (opção A)**: fundo céu claro, clima com ícone e condição, controles juntos com nome
   ("Mês", "Comparar com"), faixa com 4 números: Saldo nas contas, Faturas em aberto, Livre após faturas,
   Gastos do mês × média (% e R$ acima/abaixo).
6. **Parcelas (ideias 1–4)**: selo roxo "Parcela 2 de 4" com progresso, "Faltam N · Termina mmm/aa",
   "De R$ total" embaixo do valor, última parcela em verde; filtro "Parcelados (N)" com resumo (ainda falta
   pagar, por mês agora, terminam este mês); alerta verde no Início/sino quando parcelas terminam no mês;
   tocar no selo abre a compra inteira (faturas pagas/em aberto/previstas).
7. **Nome limpo (ideia 5)**: só na exibição tira códigos ("CP *"), arruma maiúsculas e mostra a cidade em
   cinza; a descrição original continua guardada e aparece pequena quando for diferente.
8. **Tipo no lugar do vazio (ideia 6)**: Entrada / Transferência / Pagamento de fatura / Pix de acerto na coluna
   Pessoal/Casa.
9. **Regra lembra o tipo (ideia 7)**: `category_rules.kind` (opcional). "Lembrar" em Conferir grava o tipo;
   ao importar, a regra com tipo define o tipo sugerido. Regras antigas continuam só com a categoria.
10. **Maiúscula inicial** em todo texto, selo e rótulo da interface (só a 1ª letra).

## Abordagens consideradas
- Mesma altura: (a) CSS `items-stretch` no carrossel + listas medidas com ResizeObserver (escolhida);
  (b) número fixo de linhas (simples, mas não acompanha alertas).
- Tipo na regra: (a) coluna nova `kind` em `category_rules` (escolhida, só toca `financas`);
  (b) guardar em `user_preferences` (mistura regras e preferências).

## Fora do escopo
Mudar cálculos de totais (a parcela do mês continua sendo o que conta). Nada de dados reais no repositório.
