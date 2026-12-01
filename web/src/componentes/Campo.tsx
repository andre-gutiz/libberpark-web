// Campo de formulário com o erro escrito embaixo, no lugar do balão do navegador.
import { useId, useState, type InputHTMLAttributes } from 'react'
import { IconeAviso } from './Aviso'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  rotulo: string
  erro?: string | null
  dica?: string
}

export function Campo({ rotulo, erro, dica, type, ...resto }: Props) {
  const id = useId()
  const idAjuda = `${id}-ajuda`
  const [mostrar, setMostrar] = useState(false)
  const senha = type === 'password'
  return (
    <div className={`campo${erro ? ' campo-com-erro' : ''}`}>
      <label htmlFor={id}>{rotulo}</label>
      <div className="campo-caixa">
        <input
          id={id}
          type={senha && mostrar ? 'text' : type}
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro || dica ? idAjuda : undefined}
          {...resto}
        />
        {senha && (
          <button
            type="button"
            className="campo-olho"
            onClick={() => setMostrar((m) => !m)}
            aria-label={mostrar ? 'Esconder senha' : 'Mostrar senha'}
            aria-pressed={mostrar}
          >
            {mostrar ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7a12.6 12.6 0 0 1-3 4.2M6.6 6.6C4.4 8 2.8 10.1 2 12c1 2.5 5 7 10 7a9.6 9.6 0 0 0 5.4-1.6" /></svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
            )}
          </button>
        )}
      </div>
      {erro ? (
        <span id={idAjuda} className="campo-erro"><IconeAviso tipo="erro" />{erro}</span>
      ) : dica ? (
        <span id={idAjuda} className="campo-dica">{dica}</span>
      ) : null}
    </div>
  )
}

/** Confere o e-mail como a pessoa digitou. Devolve a mensagem de erro, ou null se estiver certo. */
// eslint-disable-next-line react-refresh/only-export-components
export function problemaNoEmail(email: string): string | null {
  const e = email.trim()
  if (!e) return 'Digite o seu e-mail.'
  if (!e.includes('@')) return 'Falta o @. Ex.: nome@empresa.com.br'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return 'Confira o e-mail. Ex.: nome@empresa.com.br'
  return null
}
