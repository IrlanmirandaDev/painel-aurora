import { lazy } from 'react'
import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router'
import { useUsuario } from './usuario.js'
import Layout from './componentes/Layout.jsx'
import Carregando from './componentes/Carregando.jsx'
import Entrar from './paginas/Entrar.jsx'
import NaoEncontrada, { ErroInesperado } from './paginas/NaoEncontrada.jsx'

// Páginas internas carregadas sob demanda: o login não baixa a agenda inteira.
// O Layout mostra "Carregando…" (Suspense) enquanto a página chega.
const Inicio = lazy(() => import('./paginas/Inicio.jsx'))
const Agenda = lazy(() => import('./paginas/Agenda.jsx'))
const Pacientes = lazy(() => import('./paginas/Pacientes.jsx'))
const Servicos = lazy(() => import('./paginas/Servicos.jsx'))
const Equipe = lazy(() => import('./paginas/Equipe.jsx'))

// Só mostra as páginas internas para quem está logado.
function SoLogado() {
  const { data: usuario, isPending, error } = useUsuario()
  const local = useLocation()
  if (isPending) return <Carregando tela />
  if (error) return <Carregando tela erro={error.message} />
  if (!usuario) return <Navigate to="/entrar" replace state={{ voltarPara: local.pathname }} />
  return <Outlet />
}

export const roteador = createBrowserRouter([
  { path: '/entrar', element: <Entrar />, errorElement: <ErroInesperado /> },
  {
    element: <SoLogado />,
    errorElement: <ErroInesperado />,
    children: [
      {
        element: <Layout />,
        children: [
          { index: true, element: <Inicio /> },
          { path: 'agenda', element: <Agenda /> },
          { path: 'pacientes', element: <Pacientes /> },
          { path: 'servicos', element: <Servicos /> },
          { path: 'equipe', element: <Equipe /> },
        ],
      },
    ],
  },
  { path: '*', element: <NaoEncontrada /> },
])
