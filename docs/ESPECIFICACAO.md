# Especificação: aplicativo de finanças do casal e da casa

> Ajuste combinado: o administrador (Eduardo) vê os dados pessoais da Camila. Veja `CLAUDE.md`.

Você vai construir comigo um aplicativo web de controle financeiro para duas pessoas (eu e minha esposa), que funcione bem no computador e no celular. Fale comigo sempre em português do Brasil e em linguagem simples: não sou programador. Quando eu precisar fazer algo fora do código (criar conta, clicar em um painel), dê o passo a passo.

## 1. Como trabalhar

1. Leia este documento inteiro antes de escrever código.
2. Apresente um plano curto e só as dúvidas que mudem o que será construído. Espere meu ok.
3. Trabalhe nas fases da seção 13, uma por vez. No fim de cada uma: rode os testes, mostre o que ficou pronto, diga como eu testo e espere meu ok.
4. Crie um `CLAUDE.md` com as regras permanentes deste projeto (seções 3, 4 e 5, comandos e convenções).
5. Confirme na documentação oficial atual tudo que depender de versão, limite ou configuração de Supabase, GitHub e bibliotecas.
6. Se algo daqui for inviável ou inseguro, avise e proponha alternativa. Não troque em silêncio.

## 2. Objetivo

Um único lugar para responder, em segundos:

- Quanto tenho hoje e quanto já está comprometido?
- Este mês estou gastando mais ou menos que a minha média? Por quê?
- Onde posso cortar custos, e quanto isso economiza por ano?
- Quanto a casa custou, e quem deve quanto a quem?

**Bancos e cartões**

Instituições usadas pelo casal: Itaú, Nubank e Banco do Brasil (quem usa qual fica fora do repositório público).

Não existe conta exclusiva da casa: cada um paga despesas da casa com sua própria conta ou cartão, e a divisão é **50/50**.

**Fora do escopo:** conexão automática com bancos (Open Finance), IA paga, leitura de foto de recibo, recomendação de investimentos, movimentação de dinheiro, várias moedas.

## 3. Privacidade: a regra mais importante

- Cada pessoa tem seu próprio login.
- Contas, cartões, saldos, renda, lançamentos, orçamentos e metas **pessoais são privados**. O outro não vê nem valores nem totais.
- Tudo marcado como **Casa** é visível para os dois.
- Um gasto da casa pago com conta pessoal mostra ao outro **somente**: data, descrição, valor, categoria, parcela e quem pagou. Nunca mostra o banco, o cartão, o saldo ou a descrição original do extrato.
- Só quem pagou edita ou desmarca o gasto. O outro pode comentar ou contestar.
- Não ofereça "total da família" que permita deduzir gastos pessoais do outro.

**Implementação obrigatória:** Row Level Security filtra linhas, não colunas. Portanto, não libere a tabela privada de lançamentos ao outro usuário. Mantenha uma tabela separada, `household_expenses`, só com os campos permitidos, sincronizada por trigger a partir do lançamento (criar, editar, desmarcar e excluir).

## 4. Segurança

O repositório é **público** e o site é estático. Assuma que qualquer pessoa lê o código e conhece a URL do Supabase.

- RLS ativado em todas as tabelas, negando por padrão. Verifique também views, funções `security definer` e Storage.
- No navegador, só a chave pública (publishable/anon). A chave secreta/`service_role` nunca entra no código, no build ou no repositório.
- Cadastro público **desativado** no Supabase. Só existem dois usuários, criados por mim no painel; dê o passo a passo. Estar logado não basta: o acesso exige pertencer à casa, e ninguém pode se adicionar a ela pelo cliente.
- Senha forte, recuperação de senha e verificação em duas etapas (TOTP), recomendada na configuração inicial. Se o usuário ativou, exija o segundo fator também nas políticas do banco.
- Verifique os limites do e-mail padrão do Supabase: a recuperação de senha precisa funcionar para os dois. Se exigir SMTP próprio, me explique as opções.
- Extratos e faturas são lidos **no navegador** e nunca enviados ou armazenados. Guarde só os lançamentos extraídos.
- Nunca peça nem grave senha de banco, CVV ou número completo de cartão (no máximo os 4 últimos dígitos). A senha de um PDF protegido é usada só em memória.
- Política de segurança de conteúdo (CSP) por meta tag, sem scripts de terceiros, analytics ou fontes externas.
- Não guarde dados financeiros em cache offline. Ao sair, limpe sessão e dados locais.
- Sites em `usuario.github.io` compartilham a mesma origem, inclusive o armazenamento do navegador. Avise-me e proponha domínio próprio ou uma conta/organização só para este app caso eu tenha outros sites publicados ali.
- `.gitignore` para `.env*`, `*.ofx`, `*.csv`, `*.pdf` e uma pasta `amostras-privadas/`. Ative varredura de segredos. Exemplos de teste no repositório devem ser **fictícios**.

## 5. Tecnologia

- React, TypeScript em modo estrito e Vite; Tailwind com componentes acessíveis; TanStack Query; Zod; uma biblioteca de gráficos leve.
- PWA instalável no Android, iPhone, Windows e Mac. Um só código, responsivo.
- Supabase: Auth, Postgres e RLS, com todas as mudanças de banco em migrações versionadas.
- GitHub Pages, publicado por GitHub Actions após lint, checagem de tipos e testes.
- Como o Pages é estático: configure o caminho base e uma estratégia de rotas que não dê erro 404 ao recarregar. Garanta que os retornos de login e recuperação de senha não conflitem com as rotas.
- Dinheiro sempre em **centavos inteiros**, nunca em ponto flutuante. Datas de lançamento como `date`, fuso `America/Sao_Paulo`. Exibição em `R$ 1.234,56` e `dd/mm/aaaa`.
- Regras financeiras em funções puras, separadas das telas e bem testadas.

**Modelo de dados sugerido** (ajuste no plano, justificando): `households`, `household_members`, `profiles`, `accounts`, `cards`, `invoices`, `transactions`, `household_expenses`, `expense_comments`, `categories`, `category_rules`, `installment_plans`, `recurring_items`, `budgets`, `goals`, `goal_contributions`, `bills`, `bill_occurrences`, `settlements`, `insights`, `import_batches`.

## 6. Regras de cálculo

Aplique em todas as telas, sem exceções:

1. **Pagamento de fatura não é gasto.** O gasto são as compras da fatura.
2. **Transferência entre contas próprias não é gasto nem receita.** Aplicação e resgate também não.
3. **Pix de acerto entre o casal** não é gasto nem receita: quita o acerto.
4. **Estorno** reduz o gasto da categoria original.
5. **Compra à vista** conta no mês da compra. **Compra parcelada** conta uma parcela por mês, não o total de uma vez.
6. **Meu custo real** = meus gastos pessoais + 50% de todos os gastos da casa, não importa quem pagou.
7. **Saldo bancário** reflete o que de fato saiu da minha conta, inclusive 100% do que paguei pela casa. Mostre os dois conceitos com nomes distintos.
8. **Saldo atual** = saldo de referência informado em uma data + lançamentos posteriores. Ao importar um extrato com saldo, compare e avise se houver diferença.
9. **Disponível de verdade** = saldo − faturas em aberto − contas a pagar até o fim do mês. Não conte duas vezes uma conta que é paga no cartão.

## 7. Entrada de dados

### Importação de extrato e fatura

- OFX é a preferência para conta corrente (Nubank, Itaú e Banco do Brasil oferecem). Aceite também CSV e, por último, PDF com texto.
- Para faturas de cartão, **não presuma o formato**. Antes de programar cada leitor, peça uma amostra real, que ficará em `amostras-privadas/`, e crie uma versão fictícia para os testes. Avise-me de que o conteúdo da amostra será lido por você e sugira remover antes nome, CPF, conta e valores.
- Um adaptador por banco e tipo de documento, mais um importador CSV genérico em que eu indico as colunas e salvo o modelo.
- Trate codificações antigas (Windows-1252/ISO-8859-1), OFX sem fechamento de tags, vírgula decimal e sinais invertidos entre conta e cartão.
- Fluxo: escolher arquivo → detectar banco → **prévia** com categoria sugerida, duplicados e itens ilegíveis → confirmar. Nada é salvo antes da confirmação.
- **Duplicidade:** reimportar o mesmo arquivo ou um período sobreposto não pode duplicar nada. Use o identificador do banco quando confiável e, senão, uma combinação de conta, data, valor, descrição e ordem de ocorrência, para que duas compras iguais no mesmo dia continuem sendo duas.
- Concilie lançamentos manuais e contas previstas com os importados, com confirmação quando houver dúvida.
- Botão para desfazer uma importação inteira.
- Se um PDF não puder ser lido com segurança, diga isso. Nunca invente ou descarte linhas em silêncio.

### Lançamento manual rápido

- Botão "+" sempre à mão no celular. Meta: registrar em até 10 segundos.
- Valor primeiro, com teclado numérico; categoria e conta sugeridas pelo histórico; seletor **Pessoal | Casa** visível.
- Suporta receita, transferência, parcelamento e recorrência.

### Categorias

- Categorias brasileiras prontas: moradia, mercado, restaurantes e delivery, transporte, saúde, educação, lazer, assinaturas, pets, impostos, tarifas e juros, outros. Editáveis.
- Ao corrigir uma categoria ou marcar como Casa, ofereça "fazer sempre assim para este estabelecimento".
- Edição em lote e fila "para revisar".

## 8. Mês atual contra a média

É o destaque da tela inicial. Seletor **3, 6 ou 12 meses**, começando em 3 e lembrando a escolha.

- A média usa apenas meses **completos** e nunca inclui o mês atual.
- Com o mês em andamento, compare de forma justa: gasto até hoje contra a média gasta **até o mesmo dia** nos meses anteriores (se o mês não tiver esse dia, use o último). Não compare um mês pela metade com meses inteiros.
- Mostre também a projeção de fechamento, identificada como estimativa e considerando contas fixas e parcelas já conhecidas.
- Em mês fechado, compare total com total.
- Frase direta, por exemplo: **"R$ 420 acima da sua média (+12%)"**. Use texto, seta e cor, nunca só cor. Entre −5% e +5%, "dentro da média".
- Logo abaixo, "o que puxou para cima" e "o que puxou para baixo": as 3 categorias que mais explicam a diferença, com toque para ver os lançamentos.
- Se houver menos meses que o escolhido, use o que existe e informe ("média de 2 meses"). Sem nenhum mês completo, explique em vez de mostrar 0%.
- Mês sem importação não é mês com gasto zero: sinalize dados incompletos e deixe-o fora da média.
- Gastos eventuais (viagem, IPVA) podem ser marcados como **fora da média**, mas seguem no total.
- Disponível em duas visões: **Meu** (meu custo real) e **Casa** (custo total da casa).

## 9. Sugestões de redução de custo

Só regras automáticas, sem IA e sem custo, executadas sobre os dados que a pessoa pode ver. Cada sugestão traz: o que foi encontrado, os lançamentos que comprovam, a ação proposta e a **economia estimada por mês e por ano**, com a conta explicada. Sem base para estimar, não mostre valor.

Regras iniciais:

1. Assinaturas e cobranças recorrentes, com custo anual.
2. Recorrência que aumentou de preço.
3. Possível cobrança duplicada.
4. Serviços semelhantes ao mesmo tempo (por exemplo, vários streamings). Na Casa, inclua os dos dois só se estiverem marcados como Casa.
5. Tarifas bancárias, anuidade, juros, multas e IOF.
6. Categoria acima da média, com simulação de voltar à média.
7. Muitos gastos pequenos no mesmo tipo de estabelecimento.
8. Conta de consumo (luz, água, gás, internet) fora do padrão.
9. Peso das parcelas futuras em relação à renda.

Ações: **vou fazer**, **adiar**, **ignorar** (não repetir). Para "vou fazer", confira nos meses seguintes se o gasto caiu e mostre a economia realizada. Ordene por impacto anual, no máximo 5 por vez. Tom prático, sem julgamento. Não use dados da casa para revelar algo privado.

## 10. Demais recursos da primeira versão

**Casa e acerto 50/50**
- Total do mês, por categoria e por pagador.
- Acerto = (pago por um − pago pelo outro) ÷ 2, com frase clara: "Fulana deve R$ 230,00 a você". Trate o centavo ímpar de forma consistente.
- Fechamento mensal, registro do Pix de acerto (total ou parcial) e histórico. Mudança em mês já fechado vira ajuste no mês seguinte, sem reescrever o passado.

**Orçamento por categoria**
- Limite mensal pessoal e da casa, sugerido pela média. Avisos em 80% e 100%, e quanto dá para gastar por dia até o fim do mês.

**Parcelas e faturas futuras**
- Fechamento e vencimento por cartão, fatura aberta, fechada e futuras.
- Linha do tempo dos próximos 12 meses com valor já comprometido e quando cada parcelamento termina.
- Reconheça "3/10" e formatos parecidos sem duplicar quando a parcela real for importada.

**Contas a pagar e lembretes**
- Únicas ou recorrentes, pessoais ou da casa, com valor fixo ou estimado. Estados: a vencer, vence hoje, atrasada, paga.
- Avisos dentro do app e exportação para o calendário do celular (`.ics`) com alerta. Notificação push fica para depois, pois precisa de servidor.

**Metas de economia**
- Pessoais ou da casa: valor, prazo, aportes, progresso e quanto guardar por mês. Aporte não é gasto.

**Seus dados**
- Exportar tudo em CSV e JSON, e restaurar a partir do JSON. Excluir dados com confirmação.

## 11. Telas e experiência

1. **Início:** saldo e disponível de verdade; mês contra a média; próximos vencimentos; principal sugestão. Tudo isso visível sem excesso de rolagem.
2. **Lançamentos:** busca, filtros, edição em lote.
3. **Casa:** gastos compartilhados e acerto.
4. **Planejar:** orçamentos, contas, parcelas e metas.
5. **Economizar:** sugestões e economia realizada.
6. **Contas e cartões**, **Importar** e **Ajustes**.

Boas práticas dos aplicativos do mercado a aplicar:

- Seletor **Meu | Casa** sempre claro, para nunca haver dúvida sobre o que o outro vê.
- Barra inferior no celular e menu lateral no computador, aproveitando a largura com tabelas e comparações.
- Botão para ocultar valores. Modo claro e escuro.
- Todo número leva aos lançamentos que o formam.
- Desfazer em vez de excesso de confirmações.
- Configuração inicial em menos de 5 minutos, com opção de dados de demonstração fáceis de remover.
- Estados vazios, de carregamento e de erro que digam o próximo passo.
- Acessibilidade WCAG AA: contraste, teclado, leitor de tela, áreas de toque confortáveis.
- Visual próprio, calmo e legível, com números alinhados. Evite aparência genérica de painel e excesso de cartões e gráficos. Não copie marca ou interface de outro app.

## 12. Testes obrigatórios

- **Privacidade:** testes automáticos com dois usuários reais de teste mais um intruso autenticado e um anônimo, provando em cada tabela o que cada um consegue e não consegue ler e alterar, direto pela API.
- **Cálculos:** todas as regras das seções 6, 8 e 10, com casos de borda: fevereiro, dia 31, virada de ano, histórico curto, média zero, estorno, centavo ímpar.
- **Importação:** cada formato, reimportação, períodos sobrepostos, compras idênticas no mesmo dia, arquivo corrompido, acentos.
- **Navegação de ponta a ponta:** entrar, importar, lançar, marcar como Casa, ver o acerto e sair, em tamanho de celular (390 px) e computador (1440 px).
- Use projeto de teste ou Supabase local. Nunca rode testes sobre meus dados reais.

## 13. Fases

Cada fase termina publicada e utilizável.

1. **Base segura:** projeto, Supabase, login, casa com dois membros, RLS e testes de privacidade, publicação no GitHub Pages, app instalável. *Pronto quando* os dois entram pelo celular e pelo computador e o intruso não acessa nada.
2. **Contas e lançamentos:** contas, cartões, categorias, lançamento rápido, Pessoal/Casa, saldos. *Pronto quando* um gasto da casa aparece para o outro só com os campos permitidos.
3. **Importação:** OFX das contas, depois CSV, depois faturas conforme as amostras. *Pronto quando* reimportar o mesmo arquivo gera zero duplicados.
4. **Início, média e acerto da casa.** *Pronto quando* os números conferem com um cálculo manual de exemplo que você me mostrará.
5. **Planejamento:** orçamento, parcelas e faturas futuras, contas e lembretes, metas.
6. **Sugestões de economia** e acompanhamento do resultado.
7. **Acabamento:** exportação e restauração, acessibilidade, desempenho, revisão de segurança e guia de uso.

**Ideias para depois, não implemente agora:** análise por IA, Open Finance, push, resumo por e-mail, foto de recibo.

## 14. Operação sem custo

- O app deve caber nos planos gratuitos do GitHub e do Supabase. Avise antes de propor qualquer coisa paga.
- O Supabase gratuito pausa projetos com pouca atividade em uma semana. Documente como reativar pelo painel e avalie uma rotina leve no GitHub Actions para manter atividade, sem expor dados. Diga claramente que não é garantia e verifique se o GitHub desativa agendamentos em repositórios parados.
- Lembre-me no app de baixar um backup por mês. **Nunca** grave backup no repositório público, nem em artefatos do Actions.

## 15. Comece agora

Responda com: (1) seu entendimento em até 10 linhas; (2) o plano da Fase 1; (3) riscos ou conflitos que encontrou; (4) o que preciso criar ou informar no GitHub e no Supabase, passo a passo. Não me peça senhas nem a chave secreta no chat. Espere meu ok antes de programar.
