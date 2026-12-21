import { HashRouter, Navigate, Route, Routes } from 'react-router'
import { useAuth } from './auth/AuthProvider'
import { Layout } from './components/Layout'
import { FullScreenMessage } from './components/ui'
import { Entrar } from './pages/Entrar'
import { EsqueciSenha } from './pages/EsqueciSenha'
import { NovaSenha } from './pages/NovaSenha'
import { VerificarCodigo } from './pages/VerificarCodigo'
import { Inicio } from './pages/Inicio'
import { Ajustes } from './pages/Ajustes'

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
