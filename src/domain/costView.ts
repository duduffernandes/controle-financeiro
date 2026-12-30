/**
 * Visão dos gastos na Análise e no Início:
 * - `own`   = "Meu": só os meus gastos pessoais (sem nada da Casa);
 * - `house` = "Casa": tudo o que foi marcado como Casa, pelos dois;
 * - `me`    = "Tudo": meu custo real = pessoais + minha parte da Casa (regra do acerto). Era o "Meu" antigo.
 */
export type CostView = 'own' | 'house' | 'me'

export const COST_VIEWS: readonly { id: CostView; label: string; explain: string }[] = [
  { id: 'own', label: 'Meu', explain: 'Só os seus gastos pessoais (sem a Casa).' },
  { id: 'house', label: 'Casa', explain: 'Tudo o que foi marcado como Casa, pelos dois.' },
  { id: 'me', label: 'Tudo', explain: 'Seu custo real: seus gastos pessoais + a sua metade da Casa (não importa quem pagou).' },
]

export const viewName = (v: CostView): string => COST_VIEWS.find((x) => x.id === v)?.label ?? 'Tudo'

/** "Meus gastos", "Custo da Casa" ou "Meu custo real" */
export const costLabel = (v: CostView): string => (v === 'own' ? 'Meus gastos' : v === 'house' ? 'Custo da Casa' : 'Meu custo real')

export const isCostView = (v: unknown): v is CostView => v === 'own' || v === 'house' || v === 'me'
