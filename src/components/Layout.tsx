import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { HideValuesButton } from './Money'
import { Icon, type IconName } from './icons'
import { AvisosButton } from './Avisos'
import { Lion } from './Lion'

const inicio = { to: '/', label: 'Início', icon: 'home' as IconName }
const lancamentos = { to: '/lancamentos', label: 'Lançamentos', icon: 'list' as IconName }
const casa = { to: '/casa', label: 'Casa', icon: 'users' as IconName }
const planejar = { to: '/planejar', label: 'Planejar', icon: 'calendar' as IconName }
const economizar = { to: '/economizar', label: 'Economizar', icon: 'coins' as IconName }
const importar = { to: '/importar', label: 'Importar extrato', icon: 'upload' as IconName }
const contas = { to: '/contas', label: 'Contas e cartões', icon: 'bank' as IconName }
const ajustes = { to: '/ajustes', label: 'Ajustes', icon: 'gear' as IconName }
// No celular, Ajustes fica no topo (engrenagem) para caber Economizar na barra
const mobileItems = [inicio, lancamentos, casa, planejar, economizar]
const desktopItems = [inicio, lancamentos, casa, planejar, economizar, importar, contas, ajustes]

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-11 items-center gap-3 rounded-full px-4 font-medium transition ${isActive ? 'bg-brand text-brand-ink shadow-sm' : 'text-ink hover:bg-card'}`

export function Layout() {
  const { pathname } = useLocation()
  const onForm = pathname === '/novo' || pathname === '/importar' || pathname.startsWith('/lancamentos/')
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-card focus:p-2">
        Pular para o conteúdo
      </a>
      <aside className="hidden border-r border-line p-4 md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:gap-6">
        <div className="flex items-center gap-2 px-2">
          <Lion size={40} decorative />
          <span className="text-sm leading-tight"><strong className="font-extrabold">Controle Financeiro</strong><br /><span className="text-muted">Fernandes Wanderley</span></span>
        </div>
        <Link to="/novo" className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-brand font-semibold text-brand-ink shadow-sm transition hover:brightness-110 active:scale-[.97]">
          <Icon name="plus" size={20} strokeWidth={2.6} /> Novo lançamento
        </Link>
        <nav aria-label="Principal" className="flex flex-col gap-1">
          {desktopItems.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.to === '/'} className={linkClass}><Icon name={i.icon} size={20} />{i.label}</NavLink>
          ))}
        </nav>
        <div className="mt-auto flex items-center gap-2"><AvisosButton /><HideValuesButton /></div>
      </aside>
      <div className="flex items-center gap-1 px-4 pt-3 md:hidden">
        <Link to="/" className="mr-auto flex items-center gap-2">
          <Lion size={36} decorative />
          <span className="text-sm font-extrabold leading-tight">Controle<br />Financeiro</span>
        </Link>
        <HideValuesButton />
        <AvisosButton />
        <NavLink to="/ajustes" aria-label="Ajustes"
          className={({ isActive }) => `flex h-11 w-11 items-center justify-center rounded-2xl ${isActive ? 'bg-brand text-brand-ink' : 'bg-card text-ink'}`}>
          <Icon name="gear" size={20} />
        </NavLink>
      </div>
      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-4xl px-4 pb-32 pt-2 md:px-8 md:pb-10 md:pt-6">
        <Suspense fallback={<p role="status" className="py-8 text-muted">Carregando…</p>}>
          <Outlet />
        </Suspense>
      </main>
      {!onForm && <MaisMenu key={pathname} />}
      <nav aria-label="Principal"
        className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-3 right-[5.25rem] z-40 flex justify-between rounded-full bg-card p-1.5 shadow-[0_10px_30px_rgb(15_27_45/0.16)] md:hidden">
        {mobileItems.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.to === '/'} aria-label={i.label} title={i.label}
            className={({ isActive }) => `flex h-12 w-12 items-center justify-center rounded-full transition ${isActive ? 'bg-brand text-brand-ink' : 'text-muted hover:bg-card2'}`}>
            <Icon name={i.icon} size={22} />
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

/** Botão "+" do celular: abre "Novo lançamento" e "Importar extrato". Esc ou tocar fora fecha. */
function MaisMenu() {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus() } }
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown) }
  }, [open])
  const item = 'flex min-h-12 items-center gap-3 rounded-2xl px-4 font-semibold text-ink hover:bg-card2'
  return (
    <div ref={box} className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] right-3 z-40 flex flex-col items-end gap-2 md:hidden">
      {open && (
        <ul id="mais-menu" className="flex w-56 flex-col gap-1 rounded-3xl bg-card p-2 shadow-[0_10px_30px_rgb(15_27_45/0.22)]">
          <li><Link to="/novo" className={item}><Icon name="plus" size={20} className="text-brand" />Novo lançamento</Link></li>
          <li><Link to="/importar" className={item}><Icon name="upload" size={20} className="text-brand" />Importar extrato</Link></li>
        </ul>
      )}
      <button ref={btn} type="button" aria-expanded={open} aria-controls="mais-menu" aria-label={open ? 'Fechar menu' : 'Adicionar: novo lançamento ou importar extrato'}
        onClick={() => setOpen((v) => !v)}
        className={`${open ? '' : 'pop '}flex h-16 w-16 items-center justify-center rounded-full bg-brand text-brand-ink shadow-lg`}>
        <Icon name={open ? 'x' : 'plus'} size={28} strokeWidth={2.6} />
      </button>
    </div>
  )
}
