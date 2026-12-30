/**
 * Linhas do Início (redesenho): a pessoa escolhe a ordem e quais aparecem. Ficam SEMPRE visíveis (não
 * entram aqui): aviso de duas etapas, a caixa de Alertas e "Quem vê o quê".
 */
export const HOME_BLOCKS = [
  { key: 'contas', label: 'Detalhes das contas' },
  { key: 'faturas', label: 'Faturas dos cartões' },
  { key: 'analise', label: 'Análise rápida' },
  { key: 'planejamento', label: 'Planejamento' },
  { key: 'sugestoes', label: 'Sugestões' },
] as const

export type HomeBlockKey = (typeof HOME_BLOCKS)[number]['key']
/** Hoje uma seção = uma linha (o nome antigo continua para quem já usa `isVisible`). */
export type HomeSectionKey = HomeBlockKey

/** Escolhas guardadas antes do redesenho: caixas antigas → linha nova. */
const OLD: Record<string, HomeBlockKey> = {
  saldo: 'contas', previsto: 'contas', resumo: 'contas',
  media: 'analise', custoMes: 'analise', rosca: 'analise', categorias: 'analise',
  dias30: 'planejamento', sugestao: 'sugestoes',
}
const KNOWN = new Set<string>(HOME_BLOCKS.map((b) => b.key))

/** Linhas a mostrar. Chave desconhecida é ignorada; uma linha antiga só some se TODAS as caixas dela estavam escondidas. */
export function visibleSections(hidden: readonly string[]): Set<HomeBlockKey> {
  const h = new Set(hidden)
  const off = new Set<HomeBlockKey>(hidden.filter((k) => KNOWN.has(k)) as HomeBlockKey[])
  for (const row of new Set(Object.values(OLD))) {
    const olds = Object.keys(OLD).filter((k) => OLD[k] === row)
    if (olds.every((k) => h.has(k))) off.add(row)
  }
  return new Set(HOME_BLOCKS.map((b) => b.key).filter((k) => !off.has(k)))
}

/** Ordem a mostrar: a escolhida (sem repetidas nem desconhecidas; nomes antigos convertidos) e depois as que faltam. */
export function orderedBlocks(order: readonly string[]): HomeBlockKey[] {
  const out: HomeBlockKey[] = []
  for (const raw of order) {
    const k = KNOWN.has(raw) ? (raw as HomeBlockKey) : OLD[raw]
    if (k && !out.includes(k)) out.push(k)
  }
  for (const b of HOME_BLOCKS) if (!out.includes(b.key)) out.push(b.key)
  return out
}

/** Sobe (-1) ou desce (+1) uma linha uma posição. */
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
