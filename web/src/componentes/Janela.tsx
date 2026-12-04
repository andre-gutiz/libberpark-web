// Janela por cima da tela (no computador, encostada à direita; no celular, sobe de baixo).
// Usa o <dialog> do navegador: Esc fecha, o foco fica dentro e o fundo escurece.
import { useEffect, useRef, type ReactNode } from 'react'
import { Icone } from './Icone'

export function Janela(props: {
  aberta: boolean
  aoFechar: () => void
  titulo: string
  subtitulo?: ReactNode
  children: ReactNode
  /** Enquanto grava, não deixa fechar sem querer. */
  travada?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (props.aberta && !d.open) {
      d.showModal()
      // o navegador põe o foco no primeiro botão (o X); se a tela pediu, vai direto para o campo certo
      d.querySelector<HTMLElement>('[data-foco]')?.focus()
    }
    if (!props.aberta && d.open) d.close()
  }, [props.aberta])

  return (
    <dialog
      ref={ref}
      className="janela"
      aria-label={props.titulo}
      onCancel={(e) => { e.preventDefault(); if (!props.travada) props.aoFechar() }}
      onClick={(e) => { if (e.target === ref.current && !props.travada) props.aoFechar() }}
    >
      {props.aberta && (
        <div className="janela-dentro">
          <div className="janela-topo">
            <div>
              <h2>{props.titulo}</h2>
              {props.subtitulo && <div className="nota">{props.subtitulo}</div>}
            </div>
            <button type="button" className="botao-icone janela-fechar" onClick={props.aoFechar} disabled={props.travada} aria-label="Fechar">
              <Icone nome="fechar" />
            </button>
          </div>
          {props.children}
        </div>
      )}
    </dialog>
  )
}
