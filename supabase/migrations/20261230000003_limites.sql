-- Limite do cartão e limite da conta (cheque especial). Nulo = não informado. Lidos da fatura/extrato ao importar
-- ou digitados em Contas e cartões. Mesmas políticas de cartões e contas (pessoais); nada muda nas permissões.
alter table financas.cards
  add column credit_limit_cents bigint check (credit_limit_cents is null or credit_limit_cents >= 0);
alter table financas.accounts
  add column overdraft_limit_cents bigint check (overdraft_limit_cents is null or overdraft_limit_cents >= 0);
