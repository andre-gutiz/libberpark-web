import { useCallback, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dataHoraEmSaoPaulo, permanencia } from '../lib/formatar'
import { buscarTerminais, ultimoContato } from '../lib/dados'
import { ROTULO_TIPO, type TipoVeiculo, type Terminal, type VeiculoNoPatio } from '../lib/tipos'
import { useEstabelecimento } from '../componentes/Painel'
import { CabecalhoPagina } from '../componentes/CabecalhoPagina'
import { useAtualizacaoAutomatica } from '../lib/useAtualizacaoAutomatica'
import { AvisoDeFalha } from '../componentes/AvisoDeFalha'
import { EsqueletoIndicadores, EsqueletoTabela } from '../componentes/Carregando'

/** Parado há mais que isso ganha destaque (pode ser esquecido ou saída não registrada). */
const MUITO_TEMPO_MIN = 24 * 60

/** Minutos parados, arredondados para cima, como o app (minutosDePermanencia). */
function minutosParado(entradaEm: string, agora: Date): number {
  return Math.ceil(Math.max(0, agora.getTime() - new Date(entradaEm).getTime()) / 60_000)
}

/** "abc-1d23" → "ABC1D23", para comparar com a placa gravada. */
function normalizarBusca(t: string): string {
  return t.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function Patio() {
  const estab = useEstabelecimento()
  const [veiculos, setVeiculos] = useState<VeiculoNoPatio[] | null>(null)
  const [terminais, setTerminais] = useState<Terminal[]>([])
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [lidoEm, setLidoEm] = useState<Date | null>(null)
  const [busca, setBusca] = useState('')

  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      const [p, t] = await Promise.all([
        supabase.rpc('patio_agora', { p_estabelecimento: estab.id }),
        buscarTerminais(estab.id),
      ])
      if (p.error) throw p.error
      setVeiculos(p.data as VeiculoNoPatio[])
      setTerminais(t)
      setLidoEm(new Date())
      setErro(null)
    } catch {
      setErro('Não foi possível carregar o pátio.')
    } finally {
      setCarregando(false)
    }
  }, [estab.id])

  useAtualizacaoAutomatica(carregar)

  const filtrados = useMemo(() => {
    if (!veiculos) return []
    const b = normalizarBusca(busca)
    if (!b) return veiculos
    return veiculos.filter((v) => v.placa.includes(b) || String(v.ticket) === b)
  }, [veiculos, busca])

  const porTipo = useMemo(() => {
    const c: Record<TipoVeiculo, number> = { CARRO: 0, MOTO: 0, UTILITARIO: 0 }
    veiculos?.forEach((v) => { c[v.tipo_veiculo]++ })
    return c
  }, [veiculos])

  const variasMaquinas = terminais.length > 1

  return (
    <main className="conteudo">
      <CabecalhoPagina
        titulo="Pátio agora"
        sub="Veículos que entraram e ainda não saíram"
        ultimoContato={ultimoContato(terminais)}
        lidoEm={lidoEm}
        carregando={carregando}
        aoAtualizar={carregar}
      />

      <AvisoDeFalha erro={erro} temDados={!!veiculos} lidoEm={lidoEm} carregando={carregando} aoTentar={carregar} />

      {!veiculos || !lidoEm ? (
        !erro && <><EsqueletoIndicadores /><section className="cartao"><EsqueletoTabela colunas={5} /></section></>
      ) : (
        <>
          <div className="grade-indicadores">
            <div className="indicador">
              <div className="rotulo">No pátio</div>
              <div className="valor">{veiculos.length.toLocaleString('pt-BR')}</div>
            </div>
            {(Object.keys(porTipo) as TipoVeiculo[]).map((t) => (
              <div className="indicador" key={t}>
                <div className="rotulo">{ROTULO_TIPO[t]}</div>
                <div className="valor">{porTipo[t].toLocaleString('pt-BR')}</div>
              </div>
            ))}
          </div>

          <section className="cartao">
            <div className="filtros">
              <div className="campo campo-busca">
                <label htmlFor="busca">Buscar placa ou ticket</label>
                <input id="busca" type="search" placeholder="Ex.: ABC1D23 ou 1234" value={busca} onChange={(e) => setBusca(e.target.value)} />
              </div>
            </div>

            {veiculos.length === 0 ? (
              <p className="vazio">O pátio está vazio.</p>
            ) : filtrados.length === 0 ? (
              <p className="vazio">Nenhum veículo no pátio com “{busca}”.</p>
            ) : (
              <table className="tabela">
                <thead>
                  <tr>
                    <th>Ticket</th>
                    <th>Placa</th>
                    <th>Tipo</th>
                    <th>Entrada</th>
                    <th>Tempo parado</th>
                    {variasMaquinas && <th>Máquina</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtrados.map((v) => {
                    const min = minutosParado(v.entrada_em, lidoEm)
                    return (
                      <tr key={v.id}>
                        <td data-rotulo="Ticket">{v.ticket}</td>
                        <td data-rotulo="Placa" className="placa">{v.placa || '—'}</td>
                        <td data-rotulo="Tipo">{ROTULO_TIPO[v.tipo_veiculo]}</td>
                        <td data-rotulo="Entrada">{dataHoraEmSaoPaulo(v.entrada_em)}</td>
                        <td data-rotulo="Tempo parado">
                          {min >= MUITO_TEMPO_MIN
                            ? <span className="selo selo-atencao">{permanencia(min)}</span>
                            : permanencia(min)}
                        </td>
                        {variasMaquinas && <td data-rotulo="Máquina">{v.terminal}</td>}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
            {veiculos.some((v) => minutosParado(v.entrada_em, lidoEm) >= MUITO_TEMPO_MIN) && (
              <p className="nota" style={{ marginTop: 12 }}>
                Em amarelo: parado há mais de um dia. Confira se o veículo ainda está no pátio ou se a saída não foi registrada.
              </p>
            )}
          </section>
        </>
      )}
    </main>
  )
}
