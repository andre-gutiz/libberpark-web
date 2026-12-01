import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import './estilos.css'
import { ProvedorSessao } from './sessao'
import { Painel } from './componentes/Painel'
import { Login } from './paginas/Login'
import { NovaSenha } from './paginas/NovaSenha'
import { VisaoGeral } from './paginas/VisaoGeral'
import { Patio } from './paginas/Patio'
import { Movimentacoes } from './paginas/Movimentacoes'
import { Relatorios } from './paginas/Relatorios'
import { Terminais } from './paginas/Terminais'
import { Configuracoes } from './paginas/Configuracoes'
import { ErroInesperado } from './paginas/ErroInesperado'
import { ProvedorAvisos } from './componentes/Aviso'

// Páginas do site. As de dentro de "Painel" exigem login.
const rotas = createBrowserRouter([
  { path: '/login', element: <Login /> },
  { path: '/nova-senha', element: <NovaSenha /> },
  {
    path: '/',
    element: <Painel />,
    errorElement: <ErroInesperado />,
    children: [
      { index: true, element: <VisaoGeral /> },
      { path: 'patio', element: <Patio /> },
      { path: 'movimentacoes', element: <Movimentacoes /> },
      { path: 'relatorios', element: <Relatorios /> },
      { path: 'terminais', element: <Terminais /> },
      { path: 'configuracoes', element: <Configuracoes /> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProvedorSessao>
      <ProvedorAvisos>
        <RouterProvider router={rotas} />
      </ProvedorAvisos>
    </ProvedorSessao>
  </StrictMode>,
)
