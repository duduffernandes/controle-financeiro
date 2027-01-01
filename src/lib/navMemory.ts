/**
 * "Cada tela lembra onde você parou": a aba e os filtros do endereço de cada tela principal,
 * só na memória do app aberto (nada no aparelho; some ao sair ou fechar o app).
 */

/** Não lembra o que abre janela/formulário, o mês (volta sempre para o atual), o lote de importação nem a visão de outra pessoa. */
const TRANSIENT = new Set(['editar', 'gasto', 'pix', 'lote', 'mes', 'de', 'revisar'])

export function keptSearch(search: string): string {
  const p = new URLSearchParams(search)
  for (const k of [...p.keys()]) if (TRANSIENT.has(k)) p.delete(k)
  const s = p.toString()
  return s ? `?${s}` : ''
}

export function createNavMemory() {
  const last = new Map<string, string>()
  const extra = new Map<string, unknown>()
  return {
    /** Estado que a tela não põe no endereço (ex.: filtros dos Lançamentos). */
    get<T>(key: string): T | undefined { return extra.get(key) as T | undefined },
    set(key: string, value: unknown) { extra.set(key, value) },
    remember(path: string, search: string) { last.set(path, keptSearch(search)) },
    linkFor(path: string) { return path + (last.get(path) ?? '') },
    clear() { last.clear(); extra.clear() },
  }
}

export const navMemory = createNavMemory()
