# Guia de uso — Controle Financeiro Fernandes Wanderley

Para Eduardo e Camila. Endereço: **https://duduffernandes.github.io/controle-financeiro/**

## 1. Primeiro acesso (5 minutos)

1. Entre com seu e-mail e senha.
2. **Ajustes → Verificação em duas etapas:** ative com um app autenticador (Google Authenticator,
   Microsoft Authenticator…). Protege sua conta mesmo se alguém descobrir a senha.
3. **Ajustes → Instalar no aparelho:** coloque o app na tela inicial do celular.
4. **Contas e cartões:** cadastre suas contas (com o saldo de hoje) e seus cartões (dia de fechamento e
   de vencimento). Só os 4 últimos dígitos do cartão, se quiser; nunca o número inteiro.
5. **Importar extrato:** traga os últimos meses do banco (arquivo OFX ou CSV). Quanto mais meses, melhores
   a comparação com a média e as sugestões de economia.

## 2. Meu × Casa (o mais importante)

- **Pessoal (Meu):** só você vê.
- **Casa:** os dois veem — mas só data, descrição, valor, categoria, parcela e quem pagou.
  Nunca banco, cartão ou saldo.
- Em cada lançamento você escolhe **Pessoal** ou **Casa**. Dá para mudar depois.
- **Quem vê o quê** (tela Início) mostra sempre o que está liberado entre vocês. O Eduardo, como
  administrador, pode mudar essas permissões em Ajustes (com a verificação em duas etapas ativa).

## 3. Dia a dia

- **Botão +:** lançamento rápido (valor, descrição, conta/cartão, Pessoal/Casa). O app sugere a
  categoria pelo histórico.
- **Categorias em grupos:** cada grupo (Alimentação, Transporte…) tem subcategorias (Mercado,
  Restaurantes…). Escolha só o grupo se não quiser detalhar. Em Ajustes dá para criar, renomear e trocar
  ícone e cor.
- **Lançamentos:** resumo do mês (entradas, saídas, resultado), aba **Categorias** (quanto foi em cada
  grupo, com o orçamento) e aba **Transações** (dia a dia); busca e filtros; "Selecionar vários" para mudar categoria ou Pessoal/Casa de uma vez.
  "A revisar" mostra o que veio da importação sem categoria.
- **Importar extrato:** o arquivo é lido **no seu aparelho** e não é enviado a lugar nenhum. Reimportar o
  mesmo arquivo não duplica nada. Na revisão, marque "Fazer sempre assim" para o app aprender.
  Errou? Em Importar → histórico, use **Desfazer**.

## 4. Início

- **Disponível de verdade:** saldo das contas − faturas em aberto − contas a pagar até o fim do mês.
- **Mês contra a média:** compara com a média de 3, 6 ou 12 meses, sempre até o mesmo dia do mês.
  Gastos raros (viagem, IPVA) podem ser marcados como **fora da média** no lançamento.
- Avisos de contas atrasadas, orçamento estourando e a principal sugestão de economia.
- **Personalizar:** o botão no topo do Início liga e desliga cada parte (saldo previsto, gráficos,
  próximos 30 dias…). A escolha vale para o seu login, em qualquer aparelho. "Quem vê o quê", o aviso
  de duas etapas e os alertas sempre aparecem.
- **Pra onde foi o dinheiro** e **Categorias contra a média:** toque num grupo (ex.: Alimentação) para ver
  as subcategorias e as médias delas. Para voltar, toque em **← Todos os grupos**.
- **Saldo previsto:** estimativa para o fim do mês = saldo hoje + receita que ainda costuma entrar −
  contas e faturas que vencem no mês.
- **Sino (no topo):** junta contas atrasadas, o que vence hoje, orçamentos em 85% ou estourados e
  lançamentos a revisar. Tocar num aviso leva direto à tela certa.

## 5. Casa e acerto 50/50

- **Casa** mostra o total do mês, por categoria e por quem pagou, e a frase de quem deve quanto.
- Fez o Pix de acerto? Registre em **Registrar Pix** (total ou parcial).
- No começo do mês, **Feche** o mês anterior. Se algo mudar depois, vira ajuste no saldo pendente,
  sem reescrever o passado.
- Discordou de um gasto da Casa? Na lista da Casa, escreva no gasto e use **Contestar**; só quem pagou edita.

## 6. Planejar

- **Orçamento:** limite por categoria (Meu ou Casa). Aviso em 80% e 100% e quanto dá por dia.
- **Contas a pagar:** aluguel, luz, escola… Marque como paga quando pagar. **Exportar para o
  calendário (.ics)** cria lembretes no celular com alerta na véspera.
- **Parcelas e faturas:** faturas abertas e futuras e quando cada parcelamento acaba.
- **Metas:** valor, prazo e aportes. Aporte não conta como gasto.

## 7. Economizar

Sugestões automáticas (assinaturas, aumento de preço, cobrança em dobro, tarifas, categoria acima da
média…), com a conta explicada. Para cada uma: **Vou fazer** (o app acompanha e mostra quanto você
economizou de fato), **Adiar 30 dias** ou **Ignorar**. Na visão Casa só entra o que é da Casa.

## 8. Seus dados (Ajustes)

- **Baixar cópia completa (JSON):** faça de vez em quando (por exemplo, todo mês) e guarde em lugar
  seguro (não no GitHub). Serve para restaurar.
- **Baixar lançamentos (CSV):** para abrir no Excel ou no Planilhas.
- **Restaurar de uma cópia:** só acrescenta o que falta; não apaga nem duplica. Cada um restaura a
  própria cópia, no próprio login.
- **Excluir meus dados:** apaga seus dados pessoais (pede para digitar EXCLUIR). Baixe a cópia antes.

## 9. Segurança no dia a dia

- **Ocultar valores** (no topo) esconde os números em público.
- **Sair deste aparelho** apaga a sessão e os dados guardados no aparelho.
- O app nunca pede senha de banco, CVV ou número completo de cartão. Se algo pedir, não é o app.
- Esqueceu a senha? "Esqueci minha senha" na tela de entrada manda um link para o seu e-mail.

## 10. Problemas comuns

- **Apareceu a versão antiga:** feche o app e abra de novo (ele se atualiza sozinho).
- **"Faça a verificação em duas etapas":** digite o código do app autenticador.
- **Sem sugestões de economia / média vazia:** importe mais meses de extrato.
- **Não abre ou dá erro de conexão:** o Supabase gratuito pode ter pausado após dias sem uso; o Eduardo
  reativa no painel do Supabase ("Restore project").
