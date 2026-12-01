import { useRouteError } from 'react-router'
import { Marca } from '../componentes/Marca'
import { Aviso } from '../componentes/Aviso'

/** Aparece se alguma tela quebrar, no lugar da página técnica de erro. */
export function ErroInesperado() {
  const erro = useRouteError()
  console.error(erro)
  return (
    <main className="tela-login">
      <div className="caixa-login">
        <Marca />
        <Aviso tipo="erro" titulo="Algo deu errado nesta tela.">
          Recarregue a página. Se continuar, avise a LibberPay.
        </Aviso>
        <button className="botao botao-limao" onClick={() => window.location.reload()}>Recarregar</button>
      </div>
    </main>
  )
}
