# A receber — gastos que eu pago por outras pessoas

Pedido do Eduardo (31/12/26), aprovado com as imagens da proposta (5 passos) e do lugar (opção A, aba em Casa).

## Para quê

Eduardo paga despesas de outras pessoas (mãe, irmã, Camila, sogra...). Ele quer, sem esforço:

1. marcar esses gastos com o nome da pessoa;
2. ver o total do mês por pessoa;
3. mandar uma imagem com a lista e o total;
4. registrar quando a pessoa devolve, por Pix, transferência ou dinheiro, e dar o acerto por encerrado.

Esses gastos **não são dele**. Eles saem do saldo e da fatura de verdade, mas não contam nos gastos dele: média, orçamento,
análise, "Mês × média", sugestões e metas. O recebimento entra no saldo, mas **não é receita**: é reembolso.

## Objetivos

- **Pessoas.** Cada login tem as suas pessoas, com nome (1–40 caracteres) e cor (as mesmas 12 cores das categorias).
  - Dá para criar, renomear, trocar a cor e arquivar.
  - As pessoas iniciais do Eduardo são cadastradas direto no banco de produção, nunca no repositório.
- **Marcar um lançamento.** Num gasto ou estorno pessoal, o campo "De quem é este gasto?" aceita:
  - Meu (padrão);
  - uma pessoa, com o gasto inteiro ou só uma parte (R$);
  - marcar vários de uma vez, pela seleção ("Marcar como de…");
  - "Lembrar", que grava uma regra "sempre de <pessoa>", útil para os gastos recorrentes.
- **Aba "A receber" em Casa.** Fica em `/casa?aba=receber` e é só da pessoa logada, com o aviso 🔒 "Só você vê esta aba".
  - **Mês:** usa o `?mes=` que a tela Casa já tem.
  - **Lista de pessoas:** total do mês, saldo que sobrou de antes e selo ("Em aberto", "Falta parte", "Acertado", "Crédito").
  - **Detalhe da pessoa:** fica ao lado no computador e numa `Sheet` no celular. Mostra os gastos do mês, "Sobrou de <mês>"
    e o total a receber, com três botões:
    - **Compartilhar resumo:** imagem PNG gerada no aparelho, aberta pelo compartilhar do sistema (`navigator.share` com
      arquivo); sem isso, baixa o arquivo.
    - **Copiar texto.**
    - **Registrar recebimento.**
- **Recebimento.** Tem valor, data, conta em que entrou e forma (Pix, Transferência, Dinheiro).
  - Valor menor que o devido fica como "Falta parte".
  - Valor maior fica como crédito da pessoa.
- **Importação.** Um Pix recebido que combina com uma regra de pessoa vira recebimento daquela pessoa. Sem regra, a revisão
  sugere quando o valor é igual ao total em aberto de uma pessoa.
- **Atalhos.**
  - Caixa "A receber" na linha Planejamento do Início (total em aberto e número de pessoas).
  - Aviso no sino e no Início no dia 1º a 5 de cada mês, tipo `receivable`, que pode ser desligado: "<Mês> fechou: mande o
    resumo para X e Y".
  - Filtro "De outra pessoa" nos Lançamentos.
  - Selo roxo "Da <pessoa>" (ou "R$ X da <pessoa>") na lista.
- **Ajustes → Perfil:** painel "Pessoas" para cadastrar e editar.

## Fora do escopo

- A pessoa não tem login nem vê nada.
- Não há cobrança automática nem link de Pix.
- Não guardo chave Pix de ninguém.
- Gasto da Casa (50/50) não pode ser de outra pessoa: escopo `household` e pessoa não combinam.
- Receita não pode ser de pessoa. Só gasto e estorno são marcados; o recebimento é o acerto.

## O que não pode acontecer

- Contar o gasto em dobro, ou some-lo do saldo ou da fatura.
- Contar o recebimento como receita: renda, capacidade de poupar, entradas previstas.
- A imagem mostrar banco, cartão, saldo, descrição original do extrato ou outros gastos.
- Alguém ver as pessoas de outro login sem permissão.

## Regras de cálculo (puras, `src/domain/receivables.ts`)

**Parte da pessoa.**
- `personShare(tx) = person_cents ?? amount_cents` quando `person_id` existe, senão 0.
- Num estorno marcado, a parte da pessoa **diminui** o que ela deve.

**Meu gasto.**
- `spendingEffect` passa a devolver `±(amount − personShare)`.
- É o ponto único usado por `useCostEntries`, Lançamentos e Orçamento. Os outros cálculos de gasto (sugestões, recorrentes,
  categorias da revisão) também precisam ignorar a parte da pessoa: o plano lista cada um.

**O que fica igual.**
- Saldo e fatura ficam iguais: `accountEffect` e `cardEffect` não mudam.
- "Fluxo"/`accountFlow` continua contando o dinheiro real: a saída cheia e o recebimento como entrada, como o Pix de acerto.

**Mês do gasto.**
- Gasto na conta: data da compra.
- Gasto no cartão: mês da FATURA (`txMonthFor`, o mesmo das parcelas), porque é quando o dinheiro sai de verdade.

**Saldo de cada pessoa.**
- `receivableByPerson(gastos, recebimentos, mês)` faz o cálculo para cada pessoa:
  - anterior = Σ partes antes do mês − Σ recebimentos antes do mês;
  - do mês = Σ partes no mês;
  - recebido = Σ recebimentos no mês;
  - a receber = anterior + do mês − recebido.
- Selo:
  - **Acertado:** a receber = 0 e houve algo no mês.
  - **Falta parte:** recebido > 0 e a receber > 0.
  - **Crédito:** a receber < 0.
  - **Em aberto:** os outros casos.
- O recebimento abate do saldo total da pessoa. Não há casamento recebimento × gasto.

**Recebimento à mão × Pix importado.**
- O recebimento registrado à mão não tem `fingerprint` nem lote.
- O `classifyRows` existente já o casa com o Pix do extrato: mesmo valor com sinal, até 3 dias.
- O Pix vira "Só conferir (é o mesmo)" e não conta em dobro. Isso não precisa de lógica nova, só de teste.

## Banco (migração nova, só `financas`/`financas_private`)

**`financas.people`.**
- Colunas: `id`, `owner_id` (default `auth.uid()`), `household_id` (trigger `set_owner_household`), `name text` (1–40),
  `color text` (uma das 12 chaves), `archived bool`, `created_at`.
- Único `(owner_id, lower(name))`.
- RLS igual à de `accounts`: dono, ou quem tem `can_read_user_data` / `can_edit_user_data`, com `mfa_ok`.
- `revoke all` + `grant select, insert, update, delete`.

**`financas.transactions`.**
- Novas colunas `person_id uuid null references people on delete set null` e
  `person_cents integer null check (person_cents > 0)`.
- Checagens:
  - `person_id` só com `kind in ('expense','refund','settlement')` e `scope = 'personal'`;
  - `person_cents` só com `person_id` e `<= amount_cents`;
  - um `settlement` com `person_id` não tem `person_cents`.
- Trigger: a pessoa é do mesmo dono.
- O recebimento é `kind='settlement', direction='in', person_id`, sempre numa conta. "Dinheiro" usa a conta do tipo dinheiro.
- A forma de recebimento vai em `notes` ("Pix", "Transferência", "Dinheiro"), sem coluna nova.
- `household_expenses` não muda: a pessoa não vai para a Casa.

**`financas.category_rules`.**
- Nova coluna `person_id uuid null references people on delete cascade`.
- Regra de gasto: categoria + pessoa.
- Regra de recebimento: `kind='settlement'`, que agora é permitido, com `person_id` obrigatório.
- A checagem do tipo da regra é ajustada.

**Outros ajustes.**
- `NOTICE_TYPES` ganha `receivable`.
- A cópia de dados (`backup/format.ts`) ganha a tabela `people` e as colunas novas.
- "Excluir meus dados" apaga as pessoas.

## Abordagens consideradas

1. **Pessoa no próprio lançamento + recebimento como `settlement` (escolhida).**
   - Reaproveita o tipo que já é "dinheiro que entra e não é receita".
   - O saldo e a fatura não mudam nada.
   - A importação já sabe lidar com o tipo.
2. **Tabela separada de "despesas de terceiros".** Duplicaria o lançamento: contaria duas vezes ou exigiria sincronizar.
3. **Categoria com o nome da pessoa.** Mistura quem com o quê: a farmácia da mãe deixaria de ser "Saúde". Também não permite só uma parte.

## Onde fica (decidido)

- Aba "A receber" em Casa, a 4ª, depois de "Acerto 50/50".
- Camila entra como pessoa comum para os gastos só dela, separados do 50/50. O Eduardo não respondeu; esta é a sugestão
  que ele viu na imagem e não contestou.

## Decisões minhas (o Eduardo pode mudar)

- Gasto no cartão conta no mês da fatura.
- O recebimento abate do total, sem ligar a cada gasto.
- O aviso aparece do dia 1º ao 5.
- A imagem é feita com `<canvas>` desenhado no aparelho. Assim não entra biblioteca nova e a CSP fica igual.
- A importação só sugere o recebimento sem regra quando o valor bate EXATO com o total em aberto.
- A pessoa arquivada some das escolhas, mas continua na aba enquanto tiver saldo.
