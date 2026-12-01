import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import './estilos.css'
import { ProvedorSessao } from './sessao'
import { Painel } from './componentes/Painel'
import { Login } from './paginas/Login'
import { NovaSenha } from './paginas/NovaSenha'
import { VisaoGeral } from './paginas/VisaoGeral'

// Páginas do site. As de dentro de "Painel" exigem login.
const rotas = createBrowserRouter([
  { path: '/login', element: <Login /> },
  { path: '/nova-senha', element: <NovaSenha /> },
  {
    path: '/',
    element: <Painel />,
    children: [{ index: true, element: <VisaoGeral /> }],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProvedorSessao>
      <RouterProvider router={rotas} />
    </ProvedorSessao>
  </StrictMode>,
)
