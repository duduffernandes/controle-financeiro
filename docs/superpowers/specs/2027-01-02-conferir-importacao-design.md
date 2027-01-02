# Conferir da importação em seções + histórico de toda importação

Pedido do Eduardo (02/01/27), itens 1–6 de `docs/MELHORIAS-PENDENTES.md` + análise do Claude, aprovada ("quero seguir com todas").
Telas de aprovação em `telas-importacao/` (conferir-*, pronto-*) (dados fictícios). **Sem dados reais neste documento.**

## Por quê

A dor: ao importar, é difícil e lento **marcar tudo**, saber **o que já existe** e **quais são os novos**. Por trás disso:

- Linha "já importado (outro arquivo)" foi reconhecida só por data + valor + nome; **marcá-la importa de novo** (outro
  fingerprint: o banco não barra). Risco real de lançamento em dobro (nada foi importado assim até agora).
- Em linha que já existe, **nada do que se muda é gravado** (categoria, Pessoal/Casa, "Fazer sempre assim").
- 4 mensagens diferentes para "já existe" (`fingerprint`, `fitid`, `other_file`, `other_side`).
- Importação sem nada novo **é apagada** do histórico; "última importação" do cartão/conta some.
- Valor ajustado pelo banco (centavos), estorno e cancelamento não são percebidos.

## Objetivos

1. Ver num relance: **novos**, **já no app** e **o que precisa de mim**; marcar/desmarcar tudo num toque.
2. Já no app nunca é importado de novo; mudanças nele são **aprovadas** e gravadas no lançamento que já existe.
3. O app aponta as **dúvidas** (valor mudou, estorno, compras iguais, lançado à mão, sumiu do arquivo, linha ilegível) e a pessoa decide.
4. **Toda importação fica registrada**, inclusive com 0 novos, com o resumo; última importação por conta/cartão sempre à mostra.

**Não objetivos:** novos leitores de banco (Nubank segue aguardando amostra); mudar Arquivo/Colunas; IA.
**Antiobjetivos:** o app decidir sozinho em caso de dúvida; bloquear compras iguais (fraude é com o banco);
esconder linha do arquivo (toda linha aparece em alguma seção); mudar Pessoal/Casa de lançamento antigo sem a pessoa pedir.

## Como fica a tela Conferir

### Barra de resumo (topo, fixa ao rolar no computador; no celular fica no topo da lista)

"33 no arquivo · ● 2 novos · ● 28 já no app · ● 3 dúvidas" — cada número é um botão que rola/filtra até a seção.
Embaixo: período do arquivo e, se houver, **conferência do total** (verde "Total da fatura bate: R$ X" / laranja "não bate:
faltam R$ Y") e **buraco entre importações** (laranja: "A última importação deste cartão ia até 25/11; este arquivo começa em
28/11. Faltam 26 e 27/11?"). Campo **Procurar neste arquivo** (nome ou valor, mesma busca sem acento do app).

### Três seções (cor + ícone + texto: nunca só cor)

Faixa colorida à esquerda de cada linha e título da seção com ícone e número. Ordem na tela: Dúvidas → Novos → Já no app.

**🟠 Dúvidas do app** (aberta; só aparece se houver). Um cartão por caso, com a explicação e 2 botões; enquanto houver dúvida
sem resposta, o botão principal diz "Responda as N dúvidas" (dá para "Decidir depois": a linha não entra e fica registrada
como pendente no resumo). Casos:

| Caso | Como o app percebe | Botões |
|------|--------------------|--------|
| **Valor mudou** | já no app pelo mesmo arquivo-irmão (mesma data ±3 dias, mesma parcela, mesmo começo do nome), valor diferente em até 5% ou R$ 2 | Atualizar para R$ X / Manter R$ Y |
| **Estorno ou cancelamento** | entrada (crédito) com valor igual a uma compra do mesmo lugar nos últimos 90 dias | É o estorno da compra de dd/mm (vira Reembolso na mesma categoria e Pessoal/Casa) / É outra coisa (entra como Novo) |
| **Sumiu do arquivo** | compra que veio numa importação ANTERIOR da mesma origem, dentro do período que este arquivo cobre, e não veio agora (ex.: fatura aberta em Excel → fatura fechada em PDF) | Manter (em destaque) / Apagar do app |
| **Lançado à mão** | hoje "Parece repetido" (`match`) | É o mesmo (liga ao lançamento; não duplica) / São diferentes (entra como Novo) |
| **Compras iguais** | 2+ linhas do arquivo com mesmo dia, valor e lugar | Só aviso, sem bloquear: "2 compras de R$ 4,95 em 06/12 no mesmo lugar. Se não reconhece, fale com o banco." / Ok, entendi. As linhas seguem em Novos |
| **Linha ilegível** | erros do leitor (já existem) | Mostra o motivo e a linha; "Ok" (nada entra) |

**🟢 Novos** (aberta). Só aqui existe caixinha de importar. Cabeçalho com **Marcar todos / Desmarcar todos** e "N de M marcados".
Todos vêm marcados. Selo laranja "Sem categoria" continua. Sem nenhum novo: `Vazio` "Nenhum lançamento novo neste arquivo. Confira
abaixo os que já estão no app."

**⚪ Já no app** (fechada, mostrando "28 já no app · tudo certo?"). Um selo só: **"Já no app"** + legenda pequena de como entrou
("por arquivo em 02/01", "lançado à mão", "pela outra conta"). Sem caixinha de importar. Dá para mudar categoria, Pessoal/Casa e
"De quem": a linha ganha selo laranja **"Alterado"** e o botão "Desfazer" da linha. Lançamento ainda "A revisar" mostra o selo
"A revisar": ao salvar, sai do A revisar. "Está tudo certo" (no fim da seção) marca a seção como conferida.

### "Fazer sempre assim" com o passado (item 2)

Ao marcar numa loja que já tem lançamentos com OUTRA categoria (ou Pessoal/Casa), abre uma pergunta curta:
"A Loja Exemplo tem 7 lançamentos em Assinaturas. Quer mudar os antigos também?" → **Só daqui para frente** / **Mudar os antigos
também (7)**. Mudar os antigos usa as mesmas regras do editor de regras (Pessoal/Casa só se a pessoa escolheu isso agora).
Vale nas 3 seções. Cria/atualiza a regra como hoje.

### Botão final e celular

Botão principal resume tudo: "Importar 2 novos · salvar 3 alterações" (ou "Registrar conferência" quando não há nada a gravar).
No celular a barra fixa de baixo mostra o mesmo texto e "Ações em lote" (que passa a valer só para Novos).

### Tela Pronto

"2 novos · 3 alterados · 28 já no app · 1 dúvida resolvida (1 para depois)". "Desfazer esta importação" volta os novos E as
alterações (valores, categorias, apagados por "Sumiu").

## Histórico de toda importação (item pedido)

- `import_batches` ganha: `file_name` (≤ 120, só no banco), `new_count`, `existing_count`, `changed_count`, `doubt_count`,
  `pending_count` (int ≥ 0) e `changes` (jsonb, ≤ 2000 itens: id do lançamento + valores de antes, para o Desfazer). `row_count`
  continua = novos. **Lote com 0 novos não é mais apagado.**
- Importar → "Importações anteriores": cada linha "02/01 · Cartão X · 0 novos · 33 no app · 2 alterados".
- Contas e cartões: em cada conta e cartão, "Última importação: 02/01 (há 2 dias) · 0 novos". `staleImportDays` e os lembretes
  de importar já usam os lotes: conferir sem nada novo passa a contar como em dia.
- Privacidade: igual aos lotes de hoje (só o dono; RLS existente). `changes` guarda só ids e valores do próprio dono.


## O que a revisão acrescentou (depois das telas)

- **Já no app sem caixinha**: no lugar dela um ✓ cinza ("conferido"). Caixinha vazia parecia "não marcado, vai faltar".
- **De onde veio a categoria**, pequeno embaixo do campo: "pela regra 'x'", "pelo histórico (12 vezes)", "sugestão do app". Ajuda a
  confiar e a saber onde corrigir.
- **"Decidir depois"** em toda dúvida (link discreto).
- **"Parece o acerto da X"** (Pix recebido que hoje é sugestão) vira um caso de Dúvida: "É o acerto da X" / "É outra coisa".
- **Pessoal/Casa e "De quem"** continuam em todas as linhas, também no celular.
- **Pronto** mostra o que mudou em palavras ("1 valor atualizado, 1 categoria + 7 antigos, 1 compra apagada") e os atalhos
  "Dar categoria a N", "Ver lançamentos desta importação" (`?lote=`) e "Desfazer".
- **Importações anteriores** com selos: verde "N novos", laranja "N alterados"/"1 dúvida pendente", cinza "0 novos · N no app".
- **Contas e cartões**: selo "Em dia" ou "Importar a fatura nova" ao lado da última importação (mesma regra dos lembretes).
- **Aviso de buraco** só quando o período do arquivo é conhecido (OFX/PDF com datas; CSV usa a 1ª e a última linha).
- **Transferência já trazida pela outra conta** fica em Já no app com a legenda "pela outra conta" (sem dúvida).
- **Teclado no computador**: `N`/`J`/`D` pulam para Novos/Já no app/Dúvidas; Enter confirma a dúvida em foco (mesmo padrão do A revisar).
- **Acessibilidade**: cada seção é uma região com título; cor nunca sozinha (ícone + texto); a barra de resumo anuncia o número
  ao mudar (`aria-live`); testes com letra Maior (`fase14`) e axe nas telas novas.
- **Duas compras iguais** no arquivo e uma delas já no app: a 2ª continua Nova (a ordem de ocorrência já resolve no fingerprint).


## Lançamento manual reconhecido na importação (Eduardo, 02/01/27)

Hoje "É o mesmo" só grava `fingerprint`, `external_id` e `original_description`. Passa a ser:

- **Do arquivo (o dinheiro):** data, valor, parcela (`installment_number`/`installment_total`), `invoice_due`, cartão/conta de
  origem, `original_description` (nome oficial, mostrado embaixo), `fingerprint`, `external_id`. **Não** recebe `import_batch_id`: o lote apaga em cascata e o
  "Desfazer" apagaria o lançamento da pessoa. Valores de antes vão em `import_batches.changes` para o "Desfazer" voltar o lançamento como estava (e
  desligar do lote), sem apagá-lo.
- **Fica o da pessoa:** descrição (nome), categoria, Pessoal/Casa, De quem (+ parte), detalhamento. Se a categoria estava vazia,
  usa a sugerida pela importação. `needs_review` só fica ligado se continuar sem categoria.
- **Parcela certa em data diferente** (até 45 dias, mesma parcela e total): liga sozinho (Já no app, legenda "lançado à mão ·
  ajustado pelo arquivo") e corrige data e fatura.
- **Lançado pelo TOTAL e o arquivo traz a parcela** (valor manual = parcela × total, ± R$ 0,05 por parcela; mesma origem; até 45
  dias; começo do nome igual OU lançamento manual sem parcela): vira Dúvida "Parece a compra de R$ 600 que você lançou à mão em 3x".
  Confirmar = o lançamento vira a parcela do arquivo (valor da parcela, "1 de 3"), mantém nome/categoria; as demais aparecem como
  previstas (`installmentChains`/projeção de sempre) até chegarem nos arquivos. Não cria lançamentos futuros. "É outra coisa" = Novo.
- Vale para conta e cartão; lançamento da Casa ligado continua sincronizado em `household_expenses` pelo trigger de sempre.

## Respostas do Eduardo (02/01/27, 2ª rodada)

- **Sumiu do arquivo:** "Manter" é o botão em destaque; "Apagar do app" ao lado (toque distraído nunca apaga).
- **Banco conferido:** 0 lançamentos manuais ligados pela metade no passado (todos os 802 vieram de arquivo). Nada a corrigir.
- **Nome todo em minúsculo** ("academia do bairro") segue o padrão do app na exibição: `displayName` põe a 1ª letra de cada
  palavra em maiúscula (mesmas exceções de "de/da/do/e"). Como o resto do nome limpo, é só exibição: o banco guarda o que foi digitado.
- **Lançado à mão:** até **2 meses** (era 45 dias).
- **Tudo personalizável em Ajustes → aba nova "Importação"** (`?aba=importacao`), por login (`user_preferences.import_settings`):
  - Padrões: valor mudou até X% (5) ou R$ Y (2,00); estorno procura nos últimos N dias (90); lançado à mão até N meses (2).
    "Voltar ao padrão". Vale na próxima importação.
  - **Revisões que rodam na hora** (sobre o que já está no app, sem arquivo), cada uma com período escolhido na hora:
    1. **Valores que mudaram:** o mesmo lançamento entrou por 2 arquivos com centavos de diferença (mesma origem, data ±3 dias,
       mesma parcela, começo do nome igual, valor dentro do limite, lotes diferentes) → "Ficar com R$ X (o mais novo)" apaga o outro.
    2. **Estornos que demoraram:** crédito/entrada na mesma origem com o valor de uma compra do mesmo lugar dentro de N dias
       (o prazo é escolhido na hora, ex.: 180) e que não é Reembolso → "É o estorno" vira Reembolso com a categoria e
       Pessoal/Casa da compra.
    3. **Lançados à mão repetidos:** manual com um importado igual nos últimos N meses (pergunta quantos) → "É o mesmo" aplica a
       regra de ligação (nome da pessoa, resto do arquivo) e apaga a cópia importada.
  - Cada achado tem "Corrigir" e "Não é" (individual) e "Corrigir todos (N)". "Não é" grava `dismissed` (`rev-valor:<id8>|<id8>`,
    `rev-estorno:<id8>|<id8>`, `rev-mao:<id8>|<id8>`) para não voltar. Aviso com "Desfazer" depois de corrigir (como no A revisar).
  - Sem achados: `Vazio` "Nada para corrigir nos últimos N meses."

## Regras (funções puras, com testes)

- `src/domain/importSections.ts`: `sortIntoSections(rows, existing, previous)` → `{ doubts, fresh, existing }` com o motivo de cada
  um; `valueChanged`, `refundCandidate`, `missingFromFile`, `sameInFile`; `sectionSummary`.
- `src/domain/importChanges.ts`: diferença entre o lançamento antigo e o escolhido → patch + valores de antes (Desfazer).
- Regra do passado: reaproveitar `ruleEditor.ts` (prévia de quantos antigos mudam).
- Nunca há caminho para inserir uma linha classificada como "já no app" (teste que garante).

## Abordagens consideradas

1. **Evoluir a tela atual em seções** (escolhida): reaproveita leitores, `classifyRows`, `plan`, lotes; muda a apresentação e a
   gravação. Menor risco.
2. Tela nova separada só para "já no app" depois da importação: dois passos, mais lento — contra a dor (rapidez).
3. Tirar os "já no app" da tela: mais limpo, mas esconde informação e impede corrigir categorias — contra o item 4a.

## Decisões do Claude (o Eduardo pode mudar)

- Limite de "valor mudou": até 5% ou R$ 2 (o que for maior); acima disso é tratado como compra diferente (Novo).
- Estorno procura compras dos últimos 90 dias.
- "Sumiu do arquivo" só olha importações anteriores da MESMA conta/cartão e dentro do período do arquivo novo.
- "Decidir depois" deixa a dúvida pendente no resumo da importação (não cria tarefa em outro lugar).
- Já no app começa fechada; Dúvidas sempre primeiro.
- O arquivo em si continua nunca sendo guardado; só o nome dele vai para o histórico.
