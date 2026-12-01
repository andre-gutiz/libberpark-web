import { useRouteError } from 'react-router'
import { Marca } from '../componentes/Marca'

/** Aparece se alguma tela quebrar, no lugar da página técnica de erro. */
export function ErroInesperado() {
  const erro = useRouteError()
  console.error(erro)
  return (
    <main className="tela-login">
      <div className="caixa-login">
        <Marca />
        <h1 style={{ fontSize: 22 }}>Algo deu errado nesta tela</h1>
        <p>Recarregue a página. Se continuar, avise a LibberPay.</p>
        <button className="botao botao-limao" onClick={() => window.location.reload()}>Recarregar</button>
      </div>
    </main>
  )
}
