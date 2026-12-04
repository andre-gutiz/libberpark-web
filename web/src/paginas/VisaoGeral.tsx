import { useCallback, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dataHoraEmSaoPaulo, diaEmSaoPaulo, diaPorExtenso } from '../lib/formatar'
import { buscarTerminais, ultimoContato } from '../lib/dados'
import type { AvisoDono, Resumo, Terminal } from '../lib/tipos'
import { Aviso } from '../componentes/Aviso'
import { useEstabelecimento } from '../componentes/Painel'
import { CabecalhoPagina } from '../componentes/CabecalhoPagina'
import { AvisoSimulados, BlocoFaturamento, EntradasPorHora, Indicadores, PorForma } from '../componentes/Resumo'
import { statusDoTerminal } from '../componentes/StatusTerminal'
import { useAtualizacaoAutomatica } from '../lib/useAtualizacaoAutomatica'
import { AvisoDeFalha } from '../componentes/AvisoDeFalha'
import { EsqueletoResumo } from '../componentes/Carregando'
import { UltimosDias } from '../componentes/UltimosDias'
import { somarDias } from '../lib/periodo'

export function VisaoGeral() {
  const estab = useEstabelecimento()
  const [resumo, setResumo] = useState<Resumo | null>(null)
  const [semana, setSemana] = useState<Resumo | null>(null)
  const [avisos, setAvisos] = useState<AvisoDono[]>([])
  const [terminais, setTerminais] = useState<Terminal[]>([])
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [lidoEm, setLidoEm] = useState<Date | null>(null)
  const [hoje, setHoje] = useState(diaEmSaoPaulo())

  const carregar = useCallback(async () => {
    const dia = diaEmSaoPaulo()   // recalcula: o dia pode virar com a tela aberta
    setHoje(dia)
    setCarregando(true)
    try {
      const [r, s, t, av] = await Promise.all([
        supabase.rpc('resumo_periodo', { p_estabelecimento: estab.id, p_inicio: dia, p_fim: dia }),
        supabase.rpc('resumo_periodo', { p_estabelecimento: estab.id, p_inicio: somarDias(dia, -6), p_fim: dia }),
        buscarTerminais(estab.id),
        supabase.from('avisos').select('id, tipo, mensagem, criado_em').eq('estabelecimento_id', estab.id)
          .gte('criado_em', new Date(Date.now() - 7 * 864e5).toISOString()).order('criado_em', { ascending: false }).limit(5),
      ])
      if (r.error) throw r.error
      setResumo(r.data as Resumo)
      setSemana(s.error ? null : (s.data as Resumo))
      setAvisos(av.error ? [] : (av.data as AvisoDono[]))
      setTerminais(t)
      setLidoEm(new Date())
      setErro(null)
    } catch {
      setErro('Não foi possível carregar os números de hoje.')
    } finally {
      setCarregando(false)
    }
  }, [estab.id])

  useAtualizacaoAutomatica(carregar)

  return (
    <main className="conteudo">
      <CabecalhoPagina
        titulo="Hoje"
        sub={diaPorExtenso(hoje)}
        ultimoContato={ultimoContato(terminais)}
        lidoEm={lidoEm}
        carregando={carregando}
        aoAtualizar={carregar}
      />

      <AvisoDeFalha erro={erro} temDados={!!resumo} lidoEm={lidoEm} carregando={carregando} aoTentar={carregar} />

      {!resumo || !lidoEm ? (
        !erro && <EsqueletoResumo />
      ) : (
        <>
          {avisos.map((a) => (
            <Aviso key={a.id} tipo="atencao" titulo={`Saída em duplicidade · ${dataHoraEmSaoPaulo(a.criado_em)}`}>
              {a.mensagem}
            </Aviso>
          ))}
          <AvisoSimulados r={resumo} />
          <div className="topo-grade">
            <BlocoFaturamento r={resumo} />
            <PorForma r={resumo} />
          </div>
          <Indicadores r={resumo} mostrarPatio />
          <div className="duas-colunas">
            <section className="cartao" aria-labelledby="t-maquinas">
              <h2 id="t-maquinas">Máquinas</h2>
              {terminais.length === 0 ? (
                <p className="nota">Nenhuma máquina cadastrada.</p>
              ) : (
                <ul className="terminais">
                  {terminais.map((t) => {
                    const selo = statusDoTerminal(t, lidoEm)
                    return (
                      <li className="terminal" key={t.id}>
                        <div className="dados">
                          <div className="nome">{t.apelido ?? t.serial}</div>
                          <div className="info">
                            {t.ultimo_contato_em ? `Último contato ${dataHoraEmSaoPaulo(t.ultimo_contato_em)}` : 'Ainda não enviou dados'}
                          </div>
                        </div>
                        <span className={`selo ${selo.classe}`}>{selo.texto}</span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
            <EntradasPorHora r={resumo} variosDias={false} />
          </div>
          {semana && <UltimosDias r={semana} hoje={hoje} />}
        </>
      )}
    </main>
  )
}
