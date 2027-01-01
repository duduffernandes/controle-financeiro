import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Icon } from '../icons'
import { APP_BUILT_AT, APP_VERSION } from '../../version'
import { CHANGELOG } from '../../domain/changelog'
import { shouldShowUpdate } from '../../domain/version'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { usePrefs } from '../../lib/PrefsContext'

const when = (iso: string): string => {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })
  return `${formatDateBR(todayInSaoPaulo(d))} às ${time}`
}

/** Ajustes → fim da tela: versão em uso e "O que mudou" (`aberto` = vindo do aviso de atualização). */
export function VersaoApp({ aberto }: { aberto: boolean }) {
  const ref = useRef<HTMLElement>(null)
  // Vindo do aviso: rola até a lista (o HashRouter não aceita #âncora dentro do endereço)
  useEffect(() => { if (aberto) ref.current?.scrollIntoView({ block: 'start' }) }, [aberto])
  return (
    <section ref={ref} id="versao" aria-labelledby="versao-t" className="flex flex-col gap-2 rounded-3xl bg-card px-4 py-3 text-sm shadow-[var(--shadow-soft)]">
      <h2 id="versao-t" className="flex items-center gap-2 font-bold">
        <Icon name="sparkles" size={16} className="text-muted" />Versão {APP_VERSION}
      </h2>
      <p className="text-muted">Publicada em {when(APP_BUILT_AT)}. O app se atualiza sozinho quando há versão nova.</p>
      <details open={aberto} className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-semibold text-brand [&::-webkit-details-marker]:hidden">
          O que mudou<span aria-hidden="true" className="transition-transform group-open:rotate-90">›</span>
        </summary>
        <div className="flex flex-col gap-3 pb-1">
          {CHANGELOG.map((c) => (
            <div key={c.date}>
              <h3 className="font-semibold">{formatDateBR(c.date)}</h3>
              <ul className="ml-5 list-disc text-muted">{c.items.map((i) => <li key={i}>{i}</li>)}</ul>
            </div>
          ))}
        </div>
      </details>
    </section>
  )
}

/**
 * Aviso "App atualizado" (uma vez por versão, por aparelho). Na 1ª abertura do aparelho só guarda a versão.
 * A versão vista fica em `cf-prefs` (não financeiro; sobrevive ao "sair").
 */
export function AvisoAtualizado() {
  const { prefs, setPrefs } = usePrefs()
  const [show] = useState(() => shouldShowUpdate(prefs.seenVersion, APP_VERSION))
  const [open, setOpen] = useState(show)
  useEffect(() => {
    if (prefs.seenVersion !== APP_VERSION) setPrefs({ seenVersion: APP_VERSION })
  }, [prefs.seenVersion, setPrefs])
  if (!open) return null
  return (
    <div role="status" className="mb-3 flex items-center gap-2 rounded-2xl bg-card2 py-1 pl-4 pr-1 text-sm">
      <Icon name="sparkles" size={18} className="text-brand" />
      <p className="min-w-0 flex-1">
        App atualizado para a versão {APP_VERSION.split(' · ')[0]}.{' '}
        <Link to="/ajustes?novidades=1" onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center font-semibold text-brand underline-offset-2 hover:underline">Ver o que mudou ›</Link>
      </p>
      <button type="button" onClick={() => setOpen(false)} aria-label="Fechar o aviso de atualização" className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-card">
        <span aria-hidden="true" className="text-lg">×</span>
      </button>
    </div>
  )
}
