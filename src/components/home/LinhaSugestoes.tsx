import { SavingCard, useActOnSaving } from '../../pages/Economizar'
import { Vazio } from '../ui'
import type { Slide } from '../Carrossel'
import { useSavings } from '../save/useSavings'
import { LinhaInicio } from './Caixa'

/** Linha "Sugestões": as 3 principais sugestões de economia (visão "Meu"), com Vou fazer / Adiar / Ignorar. */
export function LinhaSugestoes() {
  const s = useSavings('personal')
  const act = useActOnSaving('personal', s.today)
  if (s.loading) return null
  const link = { to: '/planejar?aba=economizar', text: 'Ver todas em Planejamento' }
  const slides: Slide[] = s.top.slice(0, 3).map((sug, i) => ({
    key: sug.key, name: `Sugestão ${i + 1}`,
    node: <SavingCard sug={sug} view="personal" itemsById={s.itemsById} compact onAct={(st) => act(sug, st)} busy={act.busy} />,
  }))
  if (slides.length === 0) {
    slides.push({ key: 'nada', name: 'Sugestões', node: (
      <div className="rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]"><Vazio icon="sparkles">Nenhuma sugestão de economia agora. Elas aparecem com pelo menos 3 meses de lançamentos.</Vazio></div>
    ) })
  }
  return <LinhaInicio id="linha-sugestoes" title="Sugestões" link={link} slides={slides} />
}
