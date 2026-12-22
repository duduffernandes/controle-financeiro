import { lazy } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router'
import { useAuth } from './auth/AuthProvider'
import { Layout } from './components/Layout'
import { FullScreenMessage } from './components/ui'
import { Entrar } from './pages/Entrar'
import { EsqueciSenha } from './pages/EsqueciSenha'
import { NovaSenha } from './pages/NovaSenha'
import { VerificarCodigo } from './pages/VerificarCodigo'
import { Inicio } from './pages/Inicio'

// Telas carregadas sob demanda: o app abre mais rápido (o Início vem junto)
const Lancamentos = lazy(() => import('./pages/Lancamentos').then((m) => ({ default: m.Lancamentos })))
const Lancamento = lazy(() => import('./pages/Lancamento').then((m) => ({ default: m.Lancamento })))
const Contas = lazy(() => import('./pages/Contas').then((m) => ({ default: m.Contas })))
const Casa = lazy(() => import('./pages/Casa').then((m) => ({ default: m.Casa })))
const Importar = lazy(() => import('./pages/Importar').then((m) => ({ default: m.Importar })))
const Planejar = lazy(() => import('./pages/Planejar').then((m) => ({ default: m.Planejar })))
const Economizar = lazy(() => import('./pages/Economizar').then((m) => ({ default: m.Economizar })))
const Ajustes = lazy(() => import('./pages/Ajustes').then((m) => ({ default: m.Ajustes })))

function AppRoutes() {
  const { status } = useAuth()

  if (status.kind === 'loading') return <FullScreenMessage title="Carregando…" />
  if (status.kind === 'recovery') return <NovaSenha />
  if (status.kind === 'needsMfa') return <VerificarCodigo />

  if (status.kind === 'signedOut')
    return (
      <Routes>
        <Route path="/entrar" element={<Entrar />} />
        <Route path="/esqueci-senha" element={<EsqueciSenha />} />
        <Route path="*" element={<Navigate to="/entrar" replace />} />
      </Routes>
    )

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Inicio />} />
        <Route path="/lancamentos" element={<Lancamentos />} />
        <Route path="/lancamentos/:id" element={<Lancamento />} />
        <Route path="/novo" element={<Lancamento key="novo" />} />
        <Route path="/contas" element={<Contas />} />
        <Route path="/casa" element={<Casa />} />
        <Route path="/importar" element={<Importar />} />
        <Route path="/planejar" element={<Planejar />} />
        <Route path="/economizar" element={<Economizar />} />
        <Route path="/ajustes" element={<Ajustes />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export function App() {
  return (
    <HashRouter>
      <AppRoutes />
    </HashRouter>
  )
}
