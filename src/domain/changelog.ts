/**
 * "O que mudou" (Ajustes → Versão): frases simples, da mais nova para a mais antiga. Uma entrada por dia.
 * Ao publicar algo que o casal vai notar, acrescente uma linha no dia. Nunca ponha dados reais aqui.
 */
export interface ChangelogEntry { date: string; items: string[] }

export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    date: '2027-01-02',
    items: [
      'Importar → Conferir em três partes: Dúvidas do app, Novos (com Marcar/Desmarcar todos) e Já no app.',
      'O app avisa quando o valor mudou, parece um estorno, sumiu do arquivo ou você já tinha lançado à mão, e você decide (ou deixa para depois).',
      'Compra lançada à mão reconhecida na importação: fica o seu nome e categoria, o resto vem do arquivo, sem duplicar.',
      'Toda importação fica registrada, mesmo sem nada novo; Contas e cartões mostram a última e se está em dia.',
      'Ajustes → Importação: limites da conferência personalizáveis e revisões para corrigir o que já entrou.',
    ],
  },
  {
    date: '2027-01-01',
    items: [
      'Versão do app em Ajustes, com esta lista e um aviso quando o app é atualizado.',
      'Tudo no mesmo padrão: nomes limpos em todas as listas, o mesmo seletor de mês em todas as telas e avisos de "vazio" iguais.',
      '"Quem vê o quê" numa linha curta que sempre aparece; toque para ler o texto completo.',
      'Até o dia 5 o app mostra "Cedo para comparar" em vez de comparar com a média.',
      'Textos e valores encolhem para caber nas caixas; tabelas do computador se ajustam ao espaço.',
      '"Comparar com: N meses" vale para a média e para os gráficos em todo o app.',
      'Entradas que se repetem entram no saldo previsto; "Estorno" agora se chama Reembolso.',
      'A revisar mais ágil: desfazer, atalhos de teclado, ver os valores de cada lançamento e marcar pagamento de fatura.',
      'Marca nova: o gráfico que sobe, no login, no topo e nos ícones.',
    ],
  },
  {
    date: '2026-12-31',
    items: [
      'A receber: marque gastos que você pagou por outras pessoas e acompanhe quanto cada uma deve.',
      'Nomes dos lançamentos mais limpos e a regra "Mostrar com o nome".',
      'Telas redesenhadas para celular e computador.',
    ],
  },
]
