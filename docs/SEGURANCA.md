# Revisão de segurança (Fase 7)

Revisão feita em 22/12/2026, com o app na versão da Fase 7. O repositório é público e o site é
estático: tudo abaixo parte do princípio de que qualquer pessoa lê o código e conhece a URL do Supabase.

## O que foi verificado e o resultado

| Item | Como foi verificado | Resultado |
| --- | --- | --- |
| RLS em todas as tabelas | consulta ao catálogo do banco de produção | ✅ nenhuma tabela sem RLS |
| Views no esquema `public` | consulta ao catálogo | ✅ nenhuma |
| Permissões para quem não entrou (`anon`) | consulta às permissões de tabela | ✅ nenhuma tabela; só a função `ping()` (devolve `true`, para manter o projeto ativo) |
| Políticas "liberadas para todos" (`true`) | consulta a `pg_policies` | ✅ nenhuma |
| Funções `security definer` expostas | consulta ao catálogo + teste automático de estrutura | ✅ só `set_access_grant` (exige administrador com duas etapas) |
| Funções auxiliares (`private`) | esquema não exposto pela API; `anon` sem acesso | ✅ |
| Storage (arquivos) | `storage.buckets` | ✅ nenhum bucket: extratos nunca são enviados |
| Quem lê o quê, tabela por tabela | 80+ testes automáticos com Eduardo, Camila, um intruso logado e um anônimo | ✅ todos passam no CI a cada publicação |
| Chave secreta / `service_role` | busca no repositório + regra no ESLint | ✅ só a chave pública (publishable) |
| E-mails reais no repositório | busca no repositório | ✅ nenhum |
| Varredura de segredos do GitHub | configurações do repositório | ✅ ativada, com bloqueio de push |
| CSP (o que o navegador pode carregar) | `<meta>` no `index.html` gerado | ✅ só o próprio site, o Supabase e o serviço de clima (Open-Meteo, só leitura); sem scripts, fontes ou analytics de terceiros |
| Cache offline | `sw.js` gerado | ✅ guarda só os arquivos do app, nenhum dado financeiro |
| Ao sair | teste automático | ✅ sessão e dados locais apagados |
| Dependências de produção | `npm audit --omit=dev` | ✅ 0 vulnerabilidades |
| Cópia dos dados (JSON/CSV) | código + teste | ✅ gerada no aparelho e baixada direto; nunca enviada nem guardada no servidor ou no GitHub |
| CSV aberto no Excel | teste automático | ✅ células que começam com `=`, `+`, `-`, `@` são protegidas (sem fórmulas maliciosas) |
| Restaurar cópia de outra pessoa | teste automático | ✅ recusado; restauração nunca sobrescreve nem apaga |
| Preferências do Início (`user_preferences`) | RLS só para a própria pessoa (+ duas etapas se ativada); dono forçado por trigger; exige ser da casa; testes automáticos | ✅ guarda só nomes de seções escondidas, nenhum dado financeiro |
| Categorias com grupo (`parent_id`) | trigger confere mesma casa, mesmo tipo, um nível só | ✅ |
| Acessibilidade (WCAG 2.1 AA) | axe em 32 telas e abas, tema claro e escuro, celular e computador; letra Maior (125%) sem rolagem lateral | ✅ sem problemas encontrados |

## Revisão do redesenho (31/12/2026)

Conferido no banco de produção depois de publicar todas as telas novas:

| Item | Resultado |
| --- | --- |
| Tabelas de `financas` sem RLS | ✅ 0 |
| Views em `financas` | ✅ 0 |
| Permissões de tabela para `anon` em `financas` | ✅ 0 |
| Políticas liberadas para todos (`true`) | ✅ 0 |
| `security definer` em `financas` | ✅ só `set_access_grant` |
| Buckets de Storage | ✅ 0 |
| Dependências de produção (`npm audit --omit=dev`) | ✅ 0 vulnerabilidades |
| Código novo (busca por chave secreta, `innerHTML`, `localStorage` com dados financeiros, endereços externos) | ✅ nada além do clima |

- O que o redesenho guarda a mais no banco: em `user_preferences`, a cidade do clima, os tipos de aviso desligados, os avisos
  já vistos e a data da última cópia; em `category_rules`, quantas vezes cada regra foi usada. Nada disso é valor financeiro,
  e tudo segue só da própria pessoa (mesmas políticas, dono forçado por trigger).
- Importar arquivo: o arquivo escolhido antes da origem fica só na memória da tela; a senha do PDF é digitada numa janela e
  usada só naquele momento. Nada é enviado nem guardado no aparelho.
- No mesmo projeto do Supabase há avisos de outras coisas (esquema `feira` e uma cópia `backup_20261227`); não são do app de finanças.
- `pg_net` no esquema `public` e `push_config` sem políticas são de propósito (lembretes no celular; a tabela não é lida pela API).

## Clima do Início (Open-Meteo)

- Só sai do aparelho o **nome da cidade** escolhida em Ajustes e as coordenadas dela; nenhum valor, conta ou
  nome de pessoa. Sem chave, sem login, sem cookie. O resultado fica só na memória da tela.
- A CSP libera apenas `geocoding-api.open-meteo.com` e `api.open-meteo.com` em `connect-src`.

## Avisos que continuam (e por quê)

- **"Leaked password protection disabled"** (Supabase): só existe no plano pago (Pro). Compensado por
  senha de 12+ caracteres e verificação em duas etapas obrigatória para ver dados do outro.
- **"set_access_grant executável por usuários logados"** (Supabase): é de propósito. A função recusa
  quem não é administrador com duas etapas; há testes automáticos para isso.

## O que só você pode fazer no painel (recomendado)

1. **Supabase → Authentication → Sign In / Providers → Email:** confirmar cadastro público desligado
   ("Allow new users to sign up" desmarcado) e senha mínima de 12 com letras maiúsculas, minúsculas e números.
2. **Camila:** ativar a verificação em duas etapas também (Ajustes → Verificação em duas etapas).
   Hoje só uma pessoa tem as duas etapas ativas.
3. **GitHub → Settings → Code security:** ligar "Dependabot security updates" (gratuito), para receber
   aviso quando uma biblioteca tiver falha conhecida.
4. **Gmail:** usar uma "senha de app" só para o envio de e-mails do Supabase e nunca a senha principal.

## Limites conhecidos

- O app depende do Supabase e do GitHub Pages gratuitos. Projeto Supabase gratuito pausa após 7 dias
  sem uso; o agendamento "manter ativo" ajuda, mas não é garantia.
- Quem tiver acesso ao celular desbloqueado com o app aberto vê os dados. Use bloqueio de tela e
  "Ocultar valores" em público.
