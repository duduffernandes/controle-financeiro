import { useEffect, useState } from 'react'
import { currentSubscription, disablePush, enablePush, pushSupport, testPush } from '../data/push'
import { Panel } from './plan/parts'
import { Button, Notice } from './ui'
import { useToast } from './Toast'

/** Ajustes → Lembretes no celular: vencimentos de hoje e amanhã, às 8h, sem valores. */
export function LembretesAparelho() {
  const support = pushSupport()
  const toast = useToast()
  const [on, setOn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    void currentSubscription().then((s) => { if (alive) setOn(s !== null) })
    return () => { alive = false }
  }, [])

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    try { await fn() } catch (e) { toast({ message: e instanceof Error ? e.message : 'Algo deu errado.' }) } finally { setBusy(false) }
  }

  return (
    <Panel id="lembretes" title="Lembretes no celular" icon="bell">
      <p className="text-sm text-muted">
        Todo dia às 8h, um aviso com as contas e faturas que vencem hoje ou amanhã. A notificação mostra só o nome
        (ex.: “Aluguel vence amanhã”), nunca valores. Vale para este aparelho; ligue em cada um que quiser.
      </p>
      {support === 'ios-install' && <Notice tone="info">No iPhone, primeiro instale o app: Safari → Compartilhar → “Adicionar à Tela de Início”. Depois abra pelo ícone e volte aqui.</Notice>}
      {support === 'unsupported' && <Notice tone="info">Este navegador não recebe lembretes. Use o Chrome no Android ou o app instalado no iPhone.</Notice>}
      {support === 'ok' && on !== null && (on ? (
        <div className="flex flex-wrap gap-2">
          <p className="w-full text-sm font-semibold text-ok">Lembretes ligados neste aparelho.</p>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => void run(async () => {
            const n = await testPush()
            toast({ message: n > 0 ? 'Aviso de teste enviado.' : 'Nenhum aparelho recebeu. Tente ligar de novo.' })
          })}>Enviar aviso de teste</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void run(async () => { await disablePush(); setOn(false) })}>Parar lembretes neste aparelho</Button>
        </div>
      ) : (
        <Button type="button" disabled={busy} onClick={() => void run(async () => { await enablePush(); setOn(true); toast({ message: 'Lembretes ligados.' }) })}>
          Receber lembretes neste aparelho
        </Button>
      ))}
    </Panel>
  )
}
