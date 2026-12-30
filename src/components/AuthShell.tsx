import type { ReactNode } from 'react'
import { LionHero } from './LionHero'

/** Telas de entrada (login, código, nova senha): fundo dourado, nome em destaque e o leão segurando o cartão. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <main className="login-bg relative flex min-h-dvh w-full flex-col items-center overflow-hidden px-5 pb-10 pt-10 md:justify-center">
      <div aria-hidden="true" className="login-glow pointer-events-none absolute left-1/2 top-0 h-[42rem] w-[42rem] -translate-x-1/2 rounded-full" />
      <div className="relative text-center leading-tight">
        <h1 className="login-nome text-[2.25rem] font-extrabold tracking-tight md:text-5xl">Controle Financeiro</h1>
        <p className="mt-2 text-[0.8rem] font-bold uppercase tracking-[0.22em] text-[#d9b77a] md:text-sm">Fernandes Wanderley</p>
      </div>
      <div className="relative mt-3 w-full max-w-sm md:max-w-md">
        <div className="relative z-0 -mb-[5.5rem]"><LionHero size={250} /></div>
        <div className="login-card relative z-10 rounded-[1.75rem] p-6 pt-9 backdrop-blur-md">
          <span aria-hidden="true" className="login-pata absolute -top-6 left-8 h-11 w-16" />
          <span aria-hidden="true" className="login-pata absolute -top-6 right-8 h-11 w-16" />
          <h2 className="text-3xl font-extrabold tracking-tight text-white">{title}</h2>
          {subtitle && <p className="mt-1 text-sm text-[#c8b89c]">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </div>
      </div>
    </main>
  )
}
