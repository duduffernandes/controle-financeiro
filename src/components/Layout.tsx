import { Suspense, useEffect, useRef, useState } from 'react'
import { AvisoAtualizado } from './versao/Versao'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { HideValuesButton } from './Money'
import { Icon, type IconName } from './icons'
import { AvisosButton } from './Avisos'
import { Marca } from './Marca'
import { barHidden } from '../lib/scrollUi'
import { navMemory } from '../lib/navMemory'
import { HideNavContext } from './layout/hideNav'
import { useViewer } from '../data/viewer'
import { useTransactions } from '../data/finance'

const inicio = { to: '/', label: 'Início', short: 'Início', icon: 'home' as IconName }
const lancamentos = { to: '/lancamentos', label: 'Lançamentos', short: 'Lançamentos', icon: 'list' as IconName }
const planejar = { to: '/planejar', label: 'Planejamento', short: 'Planos', icon: 'calendar' as IconName }
const casa = { to: '/casa', label: 'Casa', short: 'Casa', icon: 'users' as IconName }
const analise = { to: '/analise', label: 'Análise', short: 'Análise', icon: 'chart' as IconName }
// Economizar fica dentro de Planejamento; Ajustes é a engrenagem no topo do celular
const mainItems = [inicio, analise, lancamentos, planejar, casa]

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-11 items-center gap-3 rounded-full px-4 font-medium transition ${isActive ? 'bg-brand text-brand-ink shadow-sm' : 'text-ink hover:bg-card'}`

/** Telas já redesenhadas para o computador: usam a largura toda (até 1280 px). As outras continuam estreitas. */
const WIDE = new Set(['/', '/analise', '/lancamentos', '/planejar', '/casa', '/contas', '/ajustes', '/importar'])

/** Quantos lançamentos MEUS faltam revisar (número no ícone de Lançamentos). */
function useReviewCount() {
  const { meId } = useViewer()
  const txs = useTransactions(meId)
  return (txs.data ?? []).filter((t) => t.needs_review).length
}

/** Bolinha com o número; o leitor de tela ouve "(N a revisar)". */
function ReviewBadge({ n, className = '', part = 'both' }: { n: number; className?: string; part?: 'dot' | 'text' | 'both' }) {
  if (n <= 0) return null
  if (part === 'text') return <>{' '}<span className="sr-only">({n} a revisar)</span></>
  if (part === 'dot') return <span aria-hidden="true" className={`num inline-flex min-w-5 items-center justify-center rounded-full bg-warn px-1.5 text-[0.68rem] font-extrabold leading-5 text-paper ${className}`}>{n > 99 ? '99+' : n}</span>
  return (
    <>
      {' '}<span aria-hidden="true" className={`num inline-flex min-w-5 items-center justify-center rounded-full bg-warn px-1.5 text-[0.68rem] font-extrabold leading-5 text-paper ${className}`}>{n > 99 ? '99+' : n}</span>
      <span className="sr-only">({n} a revisar)</span>
    </>
  )
}

/** Telas que lembram a aba e os filtros ao voltar pelo menu. */
const REMEMBER = new Set(['/analise', '/lancamentos', '/planejar', '/casa', '/contas', '/ajustes'])

export function Layout() {
  const { pathname, search } = useLocation()
  useEffect(() => { if (REMEMBER.has(pathname)) navMemory.remember(pathname, search) }, [pathname, search])
  // Tocar na tela em que você já está volta ao começo dela (sem filtros)
  const go = (to: string) => (to === pathname ? to : navMemory.linkFor(to))
  const toReview = useReviewCount()
  const onForm = pathname === '/novo' || pathname === '/importar' || pathname.startsWith('/lancamentos/')
  const hidden = useBarHidden(pathname)
  const [menuOpen, setMenuOpen] = useState(false)
  const [focused, setFocused] = useState(false)
  const [navOff, setNavOff] = useState(false)
  const tab = (i: (typeof mainItems)[number]) => (
    <li key={i.to}>
      <NavLink to={go(i.to)} end={i.to === '/'}
        className={({ isActive }) => `flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl px-0 text-[0.66rem] font-semibold leading-tight tracking-[-0.01em] ${isActive ? 'text-brand' : 'text-muted hover:text-ink'}`}>
        {({ isActive }) => (
          <>
            <span className={`relative flex h-8 w-12 items-center justify-center rounded-full ${isActive ? 'bg-brand text-brand-ink' : ''}`}>
              <Icon name={i.icon} size={20} />
              {i.to === '/lancamentos' && <ReviewBadge n={toReview} part="dot" className="absolute -right-1 -top-1" />}
            </span>
            {i.short === i.label ? <span className="max-w-full truncate">{i.label}{i.to === '/lancamentos' && <ReviewBadge n={toReview} part="text" />}</span> : (
              <><span aria-hidden="true" className="max-w-full truncate">{i.short}</span><span className="sr-only">{i.label}</span></>
            )}
          </>
        )}
      </NavLink>
    </li>
  )
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-card focus:p-2">
        Pular para o conteúdo
      </a>
      <aside className="hidden border-r border-line p-4 md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:gap-6">
        <div className="flex items-center gap-2 px-2">
          <Marca size={40} />
          <span className="text-sm leading-tight"><strong className="font-extrabold">Controle Financeiro</strong><br /><span className="text-muted">Fernandes Wanderley</span></span>
        </div>
        <div className="flex flex-col gap-2">
          <Link to="/novo" className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-brand font-semibold text-brand-ink shadow-sm transition hover:brightness-110 active:scale-[.97]">
            <Icon name="plus" size={20} strokeWidth={2.6} /> Novo lançamento
          </Link>
          <Link to="/importar" className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-card font-semibold text-ink shadow-sm hover:bg-card2">
            <Icon name="upload" size={18} /> Importar arquivo
          </Link>
        </div>
        <nav aria-label="Principal" className="flex flex-col gap-1">
          {mainItems.map((i) => (
            <NavLink key={i.to} to={go(i.to)} end={i.to === '/'} className={linkClass}><Icon name={i.icon} size={20} />{i.label}{i.to === '/lancamentos' && <ReviewBadge n={toReview} className="ml-auto" />}</NavLink>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-1">
          <NavLink to={go('/contas')} className={linkClass}><Icon name="bank" size={20} />Contas e cartões</NavLink>
          <NavLink to={go('/ajustes')} className={linkClass}><Icon name="gear" size={20} />Ajustes</NavLink>
          <div className="mt-2 flex items-center gap-2"><AvisosButton /><HideValuesButton /></div>
        </div>
      </aside>
      <div className="flex items-center gap-2 px-4 pt-3 md:hidden">
        <Link to="/" className="mr-auto flex items-center gap-2">
          <Marca size={36} />
          <span className="text-sm font-extrabold leading-tight">Controle<br />Financeiro</span>
        </Link>
        <HideValuesButton square />
        <AvisosButton />
        <NavLink to={go('/ajustes')} aria-label="Ajustes"
          className={({ isActive }) => `flex h-11 w-11 items-center justify-center rounded-2xl ${isActive ? 'bg-brand text-brand-ink' : 'bg-card text-ink'}`}>
          <Icon name="gear" size={20} />
        </NavLink>
      </div>
      <main id="conteudo" tabIndex={-1} className={`mx-auto w-full min-w-0 px-4 pb-28 pt-2 md:px-8 md:pb-10 md:pt-6 ${WIDE.has(pathname) ? 'max-w-4xl lg:max-w-7xl' : 'max-w-4xl'}`}>
        <AvisoAtualizado />
        <Suspense fallback={<p role="status" className="py-8 text-muted">Carregando…</p>}>
          <HideNavContext.Provider value={setNavOff}>
            <Outlet />
          </HideNavContext.Provider>
        </Suspense>
      </main>
      {/* Barra do celular: fixa embaixo, com nomes; some ao rolar para baixo e volta ao rolar para cima.
          Foco pelo teclado a mantém na tela; o toque (que no Android deixa o foco no link) não. */}
      <nav aria-label="Principal" onFocus={(e) => setFocused(e.target.matches(':focus-visible'))} onBlur={() => setFocused(false)}
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_rgb(15_27_45/0.08)] transition-transform duration-200 md:hidden ${navOff ? 'hidden' : ''} ${hidden && !menuOpen && !focused ? 'translate-y-full' : ''}`}>
        <ul className="mx-auto grid max-w-lg grid-cols-6 items-end px-1 pt-1">
          {tab(inicio)}
          {tab(analise)}
          <li className="flex justify-center">{!onForm && <MaisMenu key={pathname} onOpenChange={setMenuOpen} />}</li>
          {tab(lancamentos)}
          {tab(planejar)}
          {tab(casa)}
        </ul>
      </nav>
    </div>
  )
}

/** Esconde a barra do celular ao rolar a tela para baixo; mostra de novo ao rolar para cima ou ao trocar de tela. */
function useBarHidden(pathname: string) {
  const [state, setState] = useState({ hidden: false, path: pathname })
  if (state.path !== pathname) setState({ hidden: false, path: pathname })
  useEffect(() => {
    let last = window.scrollY
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const y = window.scrollY
        const prev = last // o valor de agora: o setState roda depois
        last = y
        setState((s) => {
          const h = barHidden(prev, y, s.hidden)
          return h === s.hidden ? s : { ...s, hidden: h }
        })
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [])
  return state.path === pathname && state.hidden
}

/** Botão "+" do celular: abre "Novo lançamento" e "Importar arquivo". Esc ou tocar fora fecha. */
function MaisMenu({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const [open, setOpen] = useState(false)
  useEffect(() => { onOpenChange(open) }, [open, onOpenChange])
  useEffect(() => () => onOpenChange(false), [onOpenChange])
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
    <div ref={box} className="relative -mt-5 flex flex-col items-center">
      {open && (
        <ul id="mais-menu" className="absolute bottom-full mb-2 flex w-56 flex-col gap-1 rounded-3xl bg-card p-2 shadow-[0_10px_30px_rgb(15_27_45/0.22)]">
          <li><Link to="/novo" className={item}><Icon name="plus" size={20} className="text-brand" />Novo lançamento</Link></li>
          <li><Link to="/importar" className={item}><Icon name="upload" size={20} className="text-brand" />Importar arquivo</Link></li>
        </ul>
      )}
      <button ref={btn} type="button" aria-expanded={open} aria-controls="mais-menu" aria-label={open ? 'Fechar menu' : 'Adicionar: novo lançamento ou importar arquivo'}
        onClick={() => setOpen((v) => !v)}
        className={`${open ? '' : 'pop '}flex h-14 w-14 items-center justify-center rounded-full bg-brand text-brand-ink shadow-lg ring-4 ring-card`}>
        <Icon name={open ? 'x' : 'plus'} size={28} strokeWidth={2.6} />
      </button>
    </div>
  )
}
