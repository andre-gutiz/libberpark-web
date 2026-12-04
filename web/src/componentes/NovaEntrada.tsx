// "Dar entrada" pelo site: placa, tipo e (se houver mais de uma) a máquina.
import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { ROTULO_TIPO, type Terminal, type TipoVeiculo } from '../lib/tipos'
import { Janela } from './Janela'
import { Aviso, useAvisos } from './Aviso'
import { Campo } from './Campo'
import { Rodinha } from './Carregando'

const TIPOS: TipoVeiculo[] = ['CARRO', 'MOTO', 'UTILITARIO']
const PLACA = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/

/** Igual à máquina: maiúsculas, sem traço nem espaço. */
export function normalizarPlaca(t: string): string {
  return t.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function NovaEntrada(props: {
  aberta: boolean
  estabelecimentoId: string
  maquinas: Terminal[]
  aoFechar: () => void
  aoConcluir: () => void
}) {
  return (
    <Janela aberta={props.aberta} aoFechar={props.aoFechar} titulo="Dar entrada" subtitulo="O veículo entra no pátio de todas as telas e da máquina.">
      {props.aberta && <Formulario {...props} />}
    </Janela>
  )
}

function Formulario({ estabelecimentoId, maquinas, aoFechar, aoConcluir }: {
  estabelecimentoId: string; maquinas: Terminal[]; aoFechar: () => void; aoConcluir: () => void
}) {
  const avisar = useAvisos()
  const [placa, setPlaca] = useState('')
  const [tipo, setTipo] = useState<TipoVeiculo>('CARRO')
  const [maquina, setMaquina] = useState(maquinas.length > 1 ? '' : maquinas[0]?.id ?? '')
  const [erroPlaca, setErroPlaca] = useState<string | null>(null)
  const [erroMaquina, setErroMaquina] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const p = normalizarPlaca(placa)
    const problema = !p ? 'Digite a placa.' : !PLACA.test(p) ? 'Use o formato ABC1234 ou ABC1D23.' : null
    setErroPlaca(problema)
    const semMaquina = maquinas.length > 1 && !maquina
    setErroMaquina(semMaquina)
    if (problema || semMaquina) return

    setEnviando(true); setErro(null)
    const { data, error } = await supabase.rpc('registrar_entrada_web', {
      p_estabelecimento: estabelecimentoId, p_placa: p, p_tipo_veiculo: tipo, p_terminal: maquina || null,
    })
    setEnviando(false)
    if (error) {
      setErro(error.message.includes('Failed to fetch') ? 'Sem conexão. Confira a internet e tente de novo.' : error.message)
      return
    }
    const r = data as { ticket: number; placa: string }
    avisar('ok', `Entrada registrada: ticket ${r.ticket} (${r.placa}).`)
    aoConcluir()
  }

  return (
    <form className="janela-corpo" onSubmit={enviar} noValidate>
      <Campo
        rotulo="Placa" value={placa} erro={erroPlaca} data-foco autoCapitalize="characters" autoComplete="off"
        placeholder="ABC1D23" maxLength={9} className="campo-placa"
        onChange={(e) => { setPlaca(e.target.value.toUpperCase()); setErroPlaca(null) }}
      />

      <fieldset className="grupo-formas">
        <legend>Tipo de veículo</legend>
        <div className="escolhas-grade escolhas-3">
          {TIPOS.map((t) => (
            <button key={t} type="button" className="escolha-cartao" aria-pressed={tipo === t} onClick={() => setTipo(t)}>
              <strong>{ROTULO_TIPO[t]}</strong>
            </button>
          ))}
        </div>
      </fieldset>

      {maquinas.length > 1 && (
        <div className={`campo${erroMaquina ? ' campo-com-erro' : ''}`}>
          <label htmlFor="nova-maquina">Máquina</label>
          <select id="nova-maquina" className="seletor" value={maquina} onChange={(e) => { setMaquina(e.target.value); setErroMaquina(false) }}>
            <option value="">Escolha…</option>
            {maquinas.map((m) => <option key={m.id} value={m.id}>{m.apelido ?? m.serial}</option>)}
          </select>
          {erroMaquina && <span className="campo-erro">Escolha em qual máquina o veículo entra.</span>}
        </div>
      )}

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <button type="submit" className="botao botao-limao botao-largo" disabled={enviando}>
        {enviando ? <><Rodinha /> Registrando…</> : 'Registrar entrada'}
      </button>
      <button type="button" className="botao botao-leve botao-largo" onClick={aoFechar} disabled={enviando}>Cancelar</button>
      <p className="nota">
        O ticket recebe um número a partir de 900001, que nunca repete os números da máquina.
        Sem impressão: anote o número ou use a placa para dar a saída.
      </p>
    </form>
  )
}
