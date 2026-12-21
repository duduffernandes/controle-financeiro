# Controle Financeiro Fernandes Wanderley

App de finanças do casal e da casa: privado por padrão, com divisão 50/50 dos gastos da casa.
Funciona no navegador e pode ser instalado no celular e no computador.

- **Site:** https://duduffernandes.github.io/controle-financeiro/
- **Configuração inicial (passo a passo):** [docs/CONFIGURACAO.md](docs/CONFIGURACAO.md)
- **Regras do projeto:** [CLAUDE.md](CLAUDE.md) · **Especificação:** [docs/ESPECIFICACAO.md](docs/ESPECIFICACAO.md)

## Segurança

O código é público, os dados não. O acesso é protegido por login, verificação em duas etapas e
regras no próprio banco (Row Level Security). Extratos são lidos só no seu aparelho e nunca enviados.
Encontrou um problema de segurança? Abra uma issue **sem** detalhes sensíveis e peça contato.

## Desenvolvimento

```bash
npm ci
cp .env.example .env.local   # e preencha com os dados do Supabase local
npm run db:start             # requer Docker
npm run dev
```

Testes: `npm test`, `npm run test:db`, `npm run test:e2e` (sempre contra o Supabase local).
