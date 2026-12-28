/**
 * Seções do Início que a pessoa pode esconder. Ficam SEMPRE visíveis (não entram aqui):
 * aviso de duas etapas, alertas (atrasada, vence hoje, orçamento) e "Quem vê o quê".
 */
export const HOME_SECTIONS = [
  { key: 'saldo', label: 'Saldo em conta corrente' },
  { key: 'previsto', label: 'Saldo previsto para o fim do mês' },
  { key: 'faturas', label: 'Faturas dos cartões' },
  { key: 'resumo', label: 'Resumo do mês' },
  { key: 'media', label: 'Mês contra a média' },
  { key: 'custoMes', label: 'Meu custo por mês' },
  { key: 'rosca', label: 'Pra onde foi o dinheiro' },
  { key: 'categorias', label: 'Categorias contra a média' },
  { key: 'dias30', label: 'Próximos 30 dias' },
  { key: 'sugestao', label: 'Principal sugestão' },
] as const

export type HomeSectionKey = (typeof HOME_SECTIONS)[number]['key']

/** Seções a mostrar. Chave desconhecida é ignorada; seção nova aparece por padrão. */
export function visibleSections(hidden: readonly string[]): Set<HomeSectionKey> {
  const h = new Set(hidden)
  return new Set(HOME_SECTIONS.map((s) => s.key).filter((k) => !h.has(k)))
}
