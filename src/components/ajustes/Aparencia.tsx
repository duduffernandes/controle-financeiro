import { useHomePrefs } from '../../data/homePrefs'
import { NOTICE_TYPES, type NoticeType } from '../../domain/notices'
import { FONT_SCALES, type FontScale, type Theme } from '../../lib/prefs'
import { usePrefs } from '../../lib/PrefsContext'
import { LembretesAparelho } from '../LembretesAparelho'
import { TwoCol } from '../layout/TwoCol'
import { Panel } from '../plan/parts'
import { Choice, Switch } from './parts'

const HINT: Record<NoticeType, string> = {
  shortfall: 'Quando o saldo da conta pode não cobrir o que vai sair',
  bill: 'Contas a pagar vencidas ou que vencem hoje',
  invoice: 'Faturas atrasadas ou que acabaram de fechar',
  budget: 'Orçamento do mês perto ou acima do limite',
  import: 'Hora de importar o extrato ou a fatura',
  review: 'Lançamentos sem categoria esperando você',
  dispute: 'Quando alguém contesta um gasto da casa que você pagou',
  installment: 'Quando a última parcela de uma compra cai neste mês',
  receivable: 'Do dia 1º ao 5: lembrete de mandar o resumo para quem você pagou gastos',
  income: 'Entradas que se repetem sem estar cadastradas, ou cadastradas que pararam de entrar',
}

/** Ajustes › Aparência e avisos: tema, letra, ocultar valores, um interruptor por tipo de aviso e lembretes no celular. */
export function Aparencia() {
  const { prefs, setPrefs } = usePrefs()
  const { muted, setMuted } = useHomePrefs()
  const themes: { value: Theme; label: string }[] = [{ value: 'light', label: 'Claro' }, { value: 'dark', label: 'Escuro' }, { value: 'system', label: 'Igual ao aparelho' }]
  const toggle = (k: NoticeType, on: boolean) => setMuted(on ? [...muted].filter((m) => m !== k) : [...muted, k])
  const main = (
    <>
      <Panel id="aparencia" title="Aparência" icon="eye">
        <Choice legend="Tema" name="tema" options={themes} value={prefs.theme} onChange={(theme) => setPrefs({ theme })} />
        <Choice<FontScale> legend={<>Tamanho da letra <span className="text-muted">· só neste aparelho</span></>} name="letra"
          options={FONT_SCALES.map((f) => ({ value: f.id, label: f.label }))} value={prefs.fontScale} onChange={(fontScale) => setPrefs({ fontScale })} />
        <p className="text-lg" aria-hidden="true">Aa — assim fica o texto</p>
        <div className="border-t border-line">
          <Switch label="Ocultar valores ao abrir" hint="O app sempre começa com os valores como •••; toque no olho para ver"
            checked={prefs.hideOnOpen} onChange={(v) => setPrefs({ hideOnOpen: v, ...(v ? { hideValues: true } : {}) })} />
        </div>
      </Panel>
      <Panel id="alertas" title="Alertas no quadro do Início e no sino" icon="bell" note="Só para você">
        <div className="flex flex-col divide-y divide-line">
          {NOTICE_TYPES.map((t) => (
            <Switch key={t.key} label={t.label} hint={HINT[t.key]} checked={!muted.has(t.key)} onChange={(on) => toggle(t.key, on)} />
          ))}
        </div>
      </Panel>
    </>
  )
  const side = (
    <>
      <LembretesAparelho />
      <Panel id="sobre-alertas" title="Sobre os alertas" icon="info">
        <p className="text-sm text-muted">Cada pessoa vê os alertas das próprias contas e cartões. Desligar aqui tira só do quadro e do sino, só para você; as cores dos cartões continuam.</p>
      </Panel>
    </>
  )
  return <TwoCol main={main} side={side} sideLabel="Lembretes e sobre os alertas" sideAfter />
}
