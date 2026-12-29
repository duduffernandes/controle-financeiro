/**
 * Seções do Início que a pessoa pode esconder. Ficam SEMPRE visíveis (não entram aqui):
 * aviso de duas etapas, alertas (atrasada, vence hoje, orçamento) e "Quem vê o quê".
 */
export const HOME_SECTIONS = [
  { key: 'saldo', label: 'Saldo nas contas', group: 'painel1' },
  { key: 'previsto', label: 'Saldo previsto para o fim do mês', group: 'painel1' },
  { key: 'resumo', label: 'Fluxo do mês', group: 'painel1' },
  { key: 'media', label: 'Mês contra a média', group: 'painel2' },
  { key: 'custoMes', label: 'Meu custo por mês', group: 'painel2' },
  { key: 'rosca', label: 'Pra onde foi o dinheiro', group: 'painel2' },
  { key: 'categorias', label: 'Categorias contra a média', group: 'painel2' },
  { key: 'faturas', label: 'Faturas dos cartões', group: 'outros' },
  { key: 'dias30', label: 'Próximos 30 dias', group: 'outros' },
  { key: 'sugestao', label: 'Principal sugestão', group: 'outros' },
] as const

/** Grupos da tela Personalizar: os dois painéis deslizantes e os outros blocos. */
export const SECTION_GROUPS = [
  { key: 'painel1', label: 'Painel 1: saldo e fluxo' },
  { key: 'painel2', label: 'Painel 2: análise rápida' },
  { key: 'outros', label: 'Outros blocos' },
] as const

export type HomeSectionKey = (typeof HOME_SECTIONS)[number]['key']

/** Seções a mostrar. Chave desconhecida é ignorada; seção nova aparece por padrão. */
export function visibleSections(hidden: readonly string[]): Set<HomeSectionKey> {
  const h = new Set(hidden)
  return new Set(HOME_SECTIONS.map((s) => s.key).filter((k) => !h.has(k)))
}

/**
 * Blocos do Início que a pessoa pode reordenar (setas em Personalizar). Cada painel deslizante é um bloco só,
 * com os seus slides dentro. Aviso de duas etapas, alertas e "Quem vê o quê" ficam sempre no lugar.
 */
export const HOME_BLOCKS = [
  { key: 'saldo', label: 'Painel 1: saldo e fluxo do mês' },
  { key: 'faturas', label: 'Faturas dos cartões' },
  { key: 'analise', label: 'Painel 2: análise rápida' },
  { key: 'dias30', label: 'Próximos 30 dias' },
  { key: 'sugestao', label: 'Principal sugestão' },
] as const

export type HomeBlockKey = (typeof HOME_BLOCKS)[number]['key']

/** Ordem a mostrar: a escolhida (sem repetidas nem desconhecidas) e depois as que faltam, na ordem padrão. */
export function orderedBlocks(order: readonly string[]): HomeBlockKey[] {
  const known = new Set<string>(HOME_BLOCKS.map((b) => b.key))
  const out: HomeBlockKey[] = []
  for (const k of order) if (known.has(k) && !out.includes(k as HomeBlockKey)) out.push(k as HomeBlockKey)
  for (const b of HOME_BLOCKS) if (!out.includes(b.key)) out.push(b.key)
  return out
}

/** Sobe (-1) ou desce (+1) um bloco uma posição. */
export function moveBlock(order: readonly string[], key: HomeBlockKey, dir: -1 | 1): HomeBlockKey[] {
  const list = orderedBlocks(order)
  const i = list.indexOf(key)
  const j = i + dir
  if (i < 0 || j < 0 || j >= list.length) return list
  const other = list[j]
  if (other === undefined) return list
  list[j] = key
  list[i] = other
  return list
}
