# Visual novo "Céu", Início personalizável e categorias em dois níveis

Data: 28/12/2026 · Pedido de Eduardo (administrador). Telas de exemplo aprovadas:
<https://claude.ai/artifact/9HLePFRmvjDfCvsB9T2Ztz> (opção 1, Céu; gráficos das opções 2 e 3).

## 1. Intenção e por quê

O app funciona, mas é "sério e sem graça". Eduardo e Camila querem abri-lo todo dia com prazer.
Inspiração declarada: Dinzo (claro, cartões brancos, valores grandes com centavos pequenos, ícones em
bolinhas coloridas, menu flutuante em cápsula) e Pierre (gráfico de rosca, categorias agrupadas).
Cada pessoa também quer escolher o que aparece no Início, e as categorias devem seguir o padrão dos
apps atuais (grupo → subcategoria).

## 2. Objetivos

1. **Visual Céu em todas as telas**, claro, e uma variante escura "Céu à noite" para o modo escuro.
2. **Leão como logo** (topo, entrada, ícone do app/PWA, favicon). Só logo: não reage aos dados.
3. **Ícones padrão para eventos**: alta, baixa, alta boa, igual (±5%), risco, perigo, pago.
4. **Botões, cartões e avisos novos**, com animações leves.
5. **Início personalizável, valendo pelo login** (mesma escolha no celular e no computador).
6. **Três gráficos no Início**: "Meu custo por mês" (colunas), "Pra onde foi o dinheiro" (rosca) e
   "Categorias contra a média" (barras com marca da média). Rosca e barras **abrem o grupo** e
   mostram as subcategorias com suas médias, com "← Todos os grupos" para voltar.
7. **Saldo previsto para o fim do mês.**
8. **Próximos 30 dias** (no lugar dos 7 dias de hoje).
9. **Lançamentos no estilo Dinzo**: resumo Entradas/Saídas/Resultado e abas Categorias/Transações.
10. **Central de avisos no sino.**
11. **Categorias em dois níveis**, com ícone e cor por grupo, sem perder nada já lançado.
12. **Sugestão automática de categoria** na importação, por palavras comuns de extrato.

## 3. Fora do escopo (não fazer agora)

- Conexão automática com bancos (Open Finance): só existe em serviços pagos e enviaria dados para fora.
- Assistente por WhatsApp ou IA: tem custo e enviaria dados para fora.
- Logos de bancos e serviços (Netflix, Nubank…): marca de terceiros. Use a inicial num círculo colorido.
- Mascote que reage aos dados.
- Os três visuais como temas selecionáveis (pode vir depois, a partir do Céu).
- Reordenar as seções do Início (só ligar e desligar).

## 4. O que seria um fracasso, mesmo funcionando

- Algum lançamento, orçamento, regra de importação ou gasto da Casa perder o vínculo com a categoria.
- Dar para esconder o "Quem vê o quê" (regra de privacidade: o app da Camila sempre mostra o que
  está liberado) ou os alertas de conta atrasada e de limite estourado.
- Baixar fonte, ícone ou script de fora (quebra a CSP e a regra de segurança).
- Texto ilegível: o teste de acessibilidade (axe, WCAG AA, claro e escuro) precisa continuar passando.
- Animação que ignora o "reduzir movimento" do aparelho.
- A preferência do Início de uma pessoa ficar visível para a outra.
- Gráfico que só mostra o valor ao passar o mouse (no celular não há mouse; sempre ter rótulo ou tabela).

## 5. Restrições (as de sempre, ver CLAUDE.md)

Repositório público; RLS em tudo; só chave publishable; CSP `'self'` (fontes e ícones vão dentro do
app); dinheiro em centavos; planos gratuitos; testes só com dados fictícios; WCAG AA; toque ≥ 44 px;
Supabase local para testes; migração nova (nunca editar uma aplicada); produção pelo conector.

**Banco mudou de lugar (commits 0c5276f e 5f2f423):** a produção agora é o projeto Supabase "Pessoal",
compartilhado com outras coisas, e as tabelas do app ficam nos schemas `financas` (exposto pela API) e
`financas_private` (funções auxiliares). Neste plano, onde se lê `public.` e `private.`, entenda
`financas.` e `financas_private.`. A migração nova mexe **só** nesses dois schemas, nunca em `public`
nem em outras tabelas do projeto. O CLAUDE.md ainda descreve `public`/`private` e deve ser atualizado.

## 6. Caminhos considerados

- **A) Trocar a paleta central e reformar as peças comuns (escolhido).** O app já tem todas as cores
  em `src/index.css` e as peças em `src/components/ui.tsx`; trocar ali muda todas as telas juntas.
  Ícones e fonte empacotados no app.
- B) Refazer com uma biblioteca de componentes pronta: muito mais trabalho, sem ganho visível.
- C) Os três visuais como temas: triplica o trabalho e os testes de acessibilidade (fica para depois).

Antes, para escolher o visual: telas de exemplo lado a lado (caminho A da conversa), já feitas e aprovadas.

## 7. Decisões tomadas

### 7.1 Visual Céu

- Paleta (claro), já conferida para contraste AA sobre o cartão branco:
  fundo `#EEF3FA`, cartão `#FFFFFF`, cartão secundário `#F4F7FC`, tinta `#0F1B2D`,
  texto secundário `#5B6B80`, linha `#E3E9F2`, principal `#1B5FD9` (texto branco),
  bom `#0F7A45`, ruim `#C8324A`, atenção `#A85700`; fundos dos selos: bom `#E3F5EB`,
  ruim `#FCE7EA`, atenção `#FFF1DC`, neutro `#EEF1F6`; contexto nos gráficos `#C5D3EA`
  (ou mais escuro, se o axe pedir).
- "Céu à noite" (escuro): azul-marinho, mesmos papéis de cor; tons escolhidos pelo construtor e
  validados com o axe (não é uma inversão automática).
- Letra: Plus Jakarta Sans, empacotada no app (pacote de fonte local, `font-src 'self'`).
- Valores: número grande em negrito e "R$" e centavos menores (componente `Money` ganha esse modo).
- Cartões com cantos de ~22 px e sombra leve; categorias com ícone numa bolinha colorida.
- Menu do celular: cápsula flutuante com 5 ícones (Início, Lançamentos, Casa, Planejar, Economizar),
  rótulos acessíveis, e botão "+" redondo ao lado. No computador: menu lateral no mesmo estilo.
- Topo: leão + "Bom dia/Boa tarde/Boa noite, <nome>" + olho (ocultar valores) + sino (avisos) +
  engrenagem (Ajustes) no celular.
- Animações: cartões entram subindo de leve, barras crescem, "+" pulsa devagar, botões afundam ao
  toque. Tudo desligado em `prefers-reduced-motion`.
- Ícones: conjunto livre (MIT) empacotado no app, importando só os usados; ou SVG próprio. Sem rede.

### 7.2 Ícones de eventos (selo com ícone + texto, nunca só cor)

| Evento | Ícone | Cor | Uso |
|---|---|---|---|
| Alta (ruim) | seta ↑ | ruim | gasto ou fatura acima da média |
| Baixa (boa) | seta ↓ | bom | gasto ou fatura abaixo da média |
| Alta boa | seta ↑ | bom | saldo ou receita acima da média |
| Baixa ruim | seta ↓ | ruim | saldo ou receita abaixo da média |
| Igual | = | neutro | dentro da média (±5%) |
| Risco | triângulo | atenção | orçamento ≥ 80%, conta vencendo em até 3 dias |
| Perigo | octógono | ruim | passou do limite, conta atrasada |
| Pago | ✓ | bom | conta paga, meta batida |

### 7.3 Início personalizável

Seções que a pessoa liga e desliga (todas ligadas por padrão):

1. Saldo em conta corrente (com a linha de 90 dias e o "Disponível de verdade")
2. Saldo previsto para o fim do mês
3. Faturas dos cartões
4. Resumo do mês (Entradas, Meu custo, Sobra)
5. Mês contra a média (veredito, estimativa de fechamento, o que puxou para cima e para baixo)
6. Meu custo por mês (colunas)
7. Pra onde foi o dinheiro (rosca)
8. Categorias contra a média (barras)
9. Próximos 30 dias
10. Principal sugestão

**Sempre visíveis** (não aparecem na lista): aviso de ativar a verificação em duas etapas, alertas de
conta atrasada/vence hoje e de orçamento, e "Quem vê o quê".

- Botão "Personalizar" no Início abre uma folha com um interruptor por seção (e "Restaurar padrão").
- As análises (5 a 8) usam a mesma escolha Meu/Casa e 3/6/12 meses que já existe.
- Guardado por login: tabela nova `user_preferences` (uma linha por pessoa: `owner_id` = `auth.uid()`,
  `home_hidden text[]` com as chaves das seções desligadas, `updated_at`). RLS: só a própria pessoa lê
  e escreve, com `mfa_ok()` (mesmo padrão de `suggestion_actions`). Seção nova que surgir no futuro
  aparece ligada (por isso guardamos as desligadas, não as ligadas). Chave desconhecida é ignorada.
  Enquanto carrega, usa o padrão; sem rede, usa a última cópia em memória.
- Não é dado financeiro, mas também não vai para o `localStorage` (vale pelo login).

### 7.4 Gráficos com "abrir grupo"

- **Categorias contra a média**: uma linha por grupo (ícone, nome, barra do mês, marca da média,
  valor, selo ↑/↓/= com %). Tocar num grupo mostra as subcategorias daquele grupo do mesmo jeito,
  com o título "Alimentação" e o botão "← Todos os grupos". Mesma regra de média justa de hoje
  (até o mesmo dia; meses sem dados ficam fora). Gasto lançado direto no grupo, sem subcategoria,
  aparece como "<Grupo> (geral)".
- **Pra onde foi o dinheiro**: rosca do mês por grupo, com legenda numerada (valor e %). Tocar num
  pedaço ou numa linha da legenda abre as subcategorias do grupo; "← Todos os grupos" volta. A
  legenda é a versão em texto (o valor nunca fica só no gráfico). Cores fixas por grupo.
- **Meu custo por mês**: colunas como no Céu, com média tracejada e legenda abaixo; "Ver em tabela".
- O estado aberto/fechado não é guardado (abrir de novo começa nos grupos).
- Teclado: cada grupo é um botão; foco visível; leitor de tela anuncia "abrir Alimentação".

### 7.5 Saldo previsto para o fim do mês

`previsto = saldo de hoje (corrente + dinheiro) + receita esperada − contas a pagar até o fim do mês
− faturas que vencem até o fim do mês (ainda não pagas)`.
Receita esperada = máx(0, média da receita do mês inteiro nos meses anteriores com dados − receita já
recebida neste mês). Mostrado como **estimativa**, com a conta explicada ao tocar. Função pura em
`src/domain/` com testes.

### 7.6 Próximos 30 dias

Lista única ordenada por data, com a data no quadradinho ("08 JAN"): contas a pagar (minhas e as da
Casa que eu costumo pagar), faturas que vencem (fechadas e a aberta, se vencer no período) e, dentro da
fatura, a menção às parcelas já conhecidas. Estados com os ícones de 7.2. Substitui o "próximos 7 dias".

### 7.7 Lançamentos

- Topo: mês com setas, e Entradas / Saídas / Resultado.
- Abas: **Categorias** (grupos com total do mês e, se houver orçamento, a barra do limite; tocar abre
  as subcategorias e a lista daquele grupo) e **Transações** (como hoje, agrupadas por dia com cabeçalho
  "HOJE, 22 DEZ" e total do dia).
- Filtros, busca, "A revisar" e edição continuam como hoje.

### 7.8 Central de avisos (sino)

Calculada no aparelho, sem tabela nova: contas atrasadas e que vencem hoje, faturas fechadas a pagar,
orçamentos ≥ 80% e > 100%, lançamentos a revisar. Um ponto vermelho com o número no sino quando há
algo; a folha lista cada aviso com o ícone e um link para resolver. Sem push (fica para depois).

### 7.9 Categorias em dois níveis

- Migração nova em `categories`: `parent_id` (opcional, mesma casa e mesmo `kind`; no máximo dois
  níveis: um grupo não tem pai, e uma subcategoria não pode ter filhas), `icon` (nome de um ícone da
  lista do app) e `color` (chave de uma paleta fixa do app, não hex livre). Validação por trigger.
  O único por nome passa a valer dentro do mesmo pai. Grupos e subcategorias continuam sendo da casa.
- `household_expenses` não muda (continua com `category_id`); o grupo vem da tabela de categorias,
  que os dois já leem.
- Lista padrão (função `seed_default_categories` atualizada):

| Grupo | Subcategorias |
|---|---|
| Moradia | Aluguel ou financiamento, Condomínio, Energia, Água, Gás, Internet e telefone, Manutenção, Itens para casa |
| Alimentação | Mercado, Restaurantes, Delivery, Padaria e lanches |
| Transporte | Combustível, App e táxi, Transporte público, Estacionamento e pedágio, Manutenção do carro, IPVA e seguro |
| Saúde | Plano de saúde, Farmácia, Consultas e exames, Academia e esporte |
| Cuidados pessoais | Beleza, Roupas e acessórios |
| Compras | Eletrônicos, Compras online, Presentes |
| Lazer e viagens | Viagens, Cinema e shows, Bares, Hobbies |
| Assinaturas | Streaming, Apps e serviços digitais |
| Educação | Cursos, Escola, Livros |
| Pets | Ração, Veterinário, Banho e tosa |
| Financeiro | Tarifas bancárias, Juros e multas, Anuidade, IOF |
| Impostos | Imposto de Renda, IPTU, Outros impostos |
| Doações | — |
| Outros | — |
| Receitas (kind income) | Salário, Renda extra, Rendimentos, Presentes recebidos, Outras receitas (receitas ficam em um nível) |

- **Migração dos dados existentes, sem trocar ids** (renomear/mover, nunca apagar e recriar):
  Moradia → grupo Moradia; Mercado → Alimentação › Mercado; Restaurantes e delivery → Alimentação ›
  Restaurantes; Transporte, Saúde, Educação, Pets, Impostos, Assinaturas, Outros → grupos de mesmo nome;
  Lazer → grupo "Lazer e viagens"; Tarifas e juros → Financeiro › Tarifas bancárias; Salário e Outras
  receitas ficam. Categoria criada pela casa que não está na lista vira um grupo próprio, com ícone e cor
  padrão. Lançamentos que estavam num grupo continuam no grupo ("(geral)").
- Regras que hoje dependem do nome passam a usar o grupo: a regra de tarifas em `savings.ts`
  (`/tarifas e juros/`) olha o grupo Financeiro; "conta de consumo" pode usar Moradia › Energia/Água/Gás/
  Internet além das palavras da descrição.
- Orçamento por grupo (soma grupo + subcategorias) ou por subcategoria, escolhido ao criar.
- Ajustes › Categorias: árvore de grupos com subcategorias; criar subcategoria dentro de um grupo; escolher
  ícone e cor do grupo; renomear; arquivar (arquivar um grupo arquiva as filhas na interface; nada é
  apagado). Seleção de categoria nos formulários e na importação mostra "Grupo › Subcategoria".
- Backup (Fase 7): `format.ts` inclui `parent_id`, `icon`, `color`; restauração mapeia pai por nome.

### 7.10 Sugestão automática de categoria

`src/import/autoCategory.ts` (pura, testada com descrições fictícias): lista de palavras → subcategoria
pelo nome (ex.: IFOOD/RAPPI → Delivery; POSTO/SHELL/IPIRANGA → Combustível; UBER/99 → App e táxi;
NETFLIX/SPOTIFY/DISNEY/MAX/PRIME VIDEO → Streaming; DROGASIL/RAIA/PAGUE MENOS → Farmácia;
ENEL/CEMIG/LIGHT/COPEL/SABESP → Energia ou Água; SMART FIT → Academia; PET → Pets; IOF/ANUIDADE → Financeiro).
Ordem: regra "fazer sempre assim" da pessoa > palavra comum > sem categoria (vai para "A revisar"
como hoje). Sugestão automática também marca `needs_review` até a pessoa confirmar? **Não**: só a
ausência de categoria marca revisão; a sugestão aparece na tela de revisão da importação, onde a
pessoa já confere tudo antes de salvar.

## 8. Testes e entrega

- Unitários: árvore de categorias e somas por grupo/subcategoria com média; saldo previsto; próximos
  30 dias; avisos do sino; sugestão automática; preferências (chaves desconhecidas, padrão).
- Banco (local): `user_preferences` (dono lê/escreve; outro membro e anônimo não; aal2 quando a
  pessoa tem TOTP); `categories.parent_id` (outra casa, outro kind, três níveis → recusado);
  migração de categorias preserva ids e vínculos; teste de estrutura continua (nenhum novo
  `security definer` em `public`).
- Ponta a ponta (390 e 1440 px): personalizar o Início (desligar a rosca, recarregar, continua
  desligada; outro login não é afetado); abrir grupo e voltar; sino; Lançamentos com abas; atualizar os
  testes existentes aos novos textos. Axe em todas as telas, claro e escuro.
- Capturas de tela para o Eduardo; CLAUDE.md atualizado; migração aplicada em produção pelo conector
  depois dos testes; push na `main`; CI verde.

## 9. Deixado para o construtor

Tons exatos do "Céu à noite"; qual conjunto de ícones (livre e empacotado) ou SVG próprio; desenho
final do leão em PNG para o PWA (192, 512, maskable, apple-touch) a partir do SVG; ordem interna dos
componentes; textos de ajuda curtos; detalhes de espaçamento seguindo as telas de exemplo.
