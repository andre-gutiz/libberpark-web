// Escolha do período como no Caixa do app: Dia / Mês / Período, com setas para andar.
// O período fica no endereço da página (?modo=mes&inicio=2026-11-01), então
// recarregar ou mandar o link mantém a mesma escolha.
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Aviso } from './Aviso'
import {
  dataValida, inicioDoMes, montarPeriodo, problemaNoPeriodo, rotuloPeriodo, somarDias, somarMeses,
  type Modo, type Periodo,
} from '../lib/periodo'

const MODOS: { modo: Modo; texto: string }[] = [
  { modo: 'dia', texto: 'Dia' },
  { modo: 'mes', texto: 'Mês' },
  { modo: 'periodo', texto: 'Período' },
]

/** Lê o período do endereço; se faltar ou estiver errado, usa hoje. */
export function usePeriodoNaUrl(hoje: string): [Periodo, (p: Periodo) => void] {
  const [params, setParams] = useSearchParams()
  const modo = (['dia', 'mes', 'periodo'] as const).find((m) => m === params.get('modo')) ?? 'dia'
  let inicio = params.get('inicio')
  let fim = params.get('fim')
  if (!dataValida(inicio) || inicio > hoje) inicio = hoje
  if (!dataValida(fim) || fim > hoje || fim < inicio) fim = inicio
  if (modo === 'periodo' && problemaNoPeriodo(inicio, fim, hoje)) fim = inicio
  const periodo = montarPeriodo(modo, inicio, fim, hoje)

  function mudar(p: Periodo) {
    setParams((atual) => {
      const novo = new URLSearchParams(atual)
      novo.set('modo', p.modo)
      novo.set('inicio', p.inicio)
      if (p.modo === 'periodo') novo.set('fim', p.fim); else novo.delete('fim')
      novo.delete('pagina')
      return novo
    })
  }
  return [periodo, mudar]
}

export function SeletorPeriodo({ periodo, hoje, aoMudar }: { periodo: Periodo; hoje: string; aoMudar: (p: Periodo) => void }) {
  const [deData, setDeData] = useState(periodo.inicio)
  const [ateData, setAteData] = useState(periodo.fim)
  const [mostrarDatas, setMostrarDatas] = useState(periodo.modo === 'periodo')
  const problema = problemaNoPeriodo(deData, ateData, hoje)

  function escolherModo(m: Modo) {
    if (m === 'periodo') {
      setDeData(periodo.inicio); setAteData(periodo.fim); setMostrarDatas(true)
      return
    }
    setMostrarDatas(false)
    aoMudar(montarPeriodo(m, m === 'mes' ? inicioDoMes(periodo.fim) : hoje, hoje, hoje))
  }

  function andar(n: number) {
    if (periodo.modo === 'dia') aoMudar(montarPeriodo('dia', somarDias(periodo.inicio, n), '', hoje))
    else if (periodo.modo === 'mes') aoMudar(montarPeriodo('mes', somarMeses(periodo.inicio, n), '', hoje))
  }
  const podeAvancar = periodo.modo === 'dia' ? periodo.inicio < hoje : periodo.fim < hoje
  const modoAtivo = mostrarDatas ? 'periodo' : periodo.modo

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="escolhas" role="group" aria-label="Tipo de período">
        {MODOS.map((m) => (
          <button key={m.modo} className="escolha" aria-pressed={modoAtivo === m.modo} onClick={() => escolherModo(m.modo)}>
            {m.texto}
          </button>
        ))}
      </div>

      {mostrarDatas ? (
        <form
          className="cartao datas"
          onSubmit={(e) => {
            e.preventDefault()
            if (!problema) aoMudar({ modo: 'periodo', inicio: deData, fim: ateData })
          }}
        >
          <div className="campo">
            <label htmlFor="de">De</label>
            <input id="de" type="date" max={hoje} value={deData} onChange={(e) => setDeData(e.target.value)} />
          </div>
          <div className="campo">
            <label htmlFor="ate">Até</label>
            <input id="ate" type="date" max={hoje} value={ateData} onChange={(e) => setAteData(e.target.value)} />
          </div>
          <button className="botao botao-limao" type="submit" disabled={!!problema}>Ver período</button>
          {problema && deData && ateData && <div style={{ flexBasis: '100%' }}><Aviso tipo="erro">{problema}</Aviso></div>}
          {periodo.modo === 'periodo' && !problema && (
            <div className="nota" style={{ flexBasis: '100%' }}>Mostrando: {rotuloPeriodo(periodo, hoje)}</div>
          )}
        </form>
      ) : (
        <div className="seletor-periodo">
          <button className="seta" aria-label="Anterior" onClick={() => andar(-1)}>‹</button>
          <div className="rotulo-periodo">{rotuloPeriodo(periodo, hoje)}</div>
          <button className="seta" aria-label="Próximo" onClick={() => andar(1)} disabled={!podeAvancar}>›</button>
        </div>
      )}
    </div>
  )
}
