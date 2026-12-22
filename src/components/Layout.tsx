import { Suspense } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { HideValuesButton } from './Money'

const ICONS = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  house: 'M4 21V10l8-6 8 6v11M9 21v-6h6v6M2 12l10-8 10 8',
  bank: 'M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 21h18',
  plan: 'M8 2v4M16 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 14h3M8 17h6',
  save: 'M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  upload: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
}

const inicio = { to: '/', label: 'Início', icon: ICONS.home }
const lancamentos = { to: '/lancamentos', label: 'Lançamentos', icon: ICONS.list }
const casa = { to: '/casa', label: 'Casa', icon: ICONS.house }
const planejar = { to: '/planejar', label: 'Planejar', icon: ICONS.plan }
const economizar = { to: '/economizar', label: 'Economizar', icon: ICONS.save }
const importar = { to: '/importar', label: 'Importar extrato', icon: ICONS.upload }
const contas = { to: '/contas', label: 'Contas e cartões', icon: ICONS.bank }
const ajustes = { to: '/ajustes', label: 'Ajustes', icon: ICONS.gear }
// No celular, Ajustes fica no topo (engrenagem) para caber Economizar na barra
const mobileItems = [inicio, lancamentos, casa, planejar, economizar]
const desktopItems = [inicio, lancamentos, casa, planejar, economizar, importar, contas, ajustes]

function Icon({ d }: { d: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  )
}

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-11 items-center gap-3 rounded-lg px-3 ${isActive ? 'bg-brand text-brand-ink' : 'text-ink hover:bg-card'}`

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
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={32} height={32} />
          <span className="text-sm leading-tight">Controle Financeiro<br /><strong>Fernandes Wanderley</strong></span>
        </div>
        <Link to="/novo" className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand font-medium text-brand-ink">
          <span aria-hidden="true">+</span> Novo lançamento
        </Link>
        <nav aria-label="Principal" className="flex flex-col gap-1">
          {desktopItems.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.to === '/'} className={linkClass}><Icon d={i.icon} />{i.label}</NavLink>
          ))}
        </nav>
        <div className="mt-auto"><HideValuesButton /></div>
      </aside>
      <div className="flex items-center justify-end gap-1 px-2 pt-2 md:hidden">
        <HideValuesButton />
        <NavLink to="/ajustes" aria-label="Ajustes"
          className={({ isActive }) => `flex h-11 w-11 items-center justify-center rounded-lg ${isActive ? 'bg-brand text-brand-ink' : 'text-ink'}`}>
          <Icon d={ICONS.gear} />
        </NavLink>
      </div>
      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-4xl px-4 pb-32 pt-2 md:px-8 md:pb-10 md:pt-6">
        <Suspense fallback={<p role="status" className="py-8 text-muted">Carregando…</p>}>
          <Outlet />
        </Suspense>
      </main>
      {!onForm && (
        <Link to="/novo" aria-label="Novo lançamento"
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-brand text-3xl text-brand-ink shadow-lg md:hidden">
          <span aria-hidden="true">+</span>
        </Link>
      )}
      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
        {mobileItems.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.to === '/'}
            className={({ isActive }) => `flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs ${isActive ? 'font-semibold text-ink' : 'text-muted'}`}>
            <Icon d={i.icon} />{i.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
