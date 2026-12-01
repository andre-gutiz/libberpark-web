import { useCallback, useState } from 'react'
import { supabase } from '../lib/supabase'
import { diaEmSaoPaulo } from '../lib/formatar'
import { buscarTerminais, ultimoContato } from '../lib/dados'
import { baixarArquivo } from '../lib/csv'
import { csvMovimentacoes, csvResumo, nomeDoArquivo, todasAsMovimentacoes } from '../lib/exportar'
import { rotuloPeriodo } from '../lib/periodo'
import type { Resumo, Terminal } from '../lib/tipos'
import { useEstabelecimento } from '../componentes/Painel'
import { CabecalhoPagina } from '../componentes/CabecalhoPagina'
import { SeletorPeriodo, usePeriodoNaUrl } from '../componentes/SeletorPeriodo'
import { AvisoSimulados, BlocoFaturamento, EntradasPorHora, Indicadores, PorDia, PorForma } from '../componentes/Resumo'
import { useAtualizacaoAutomatica } from '../lib/useAtualizacaoAutomatica'

export function Relatorios() {
  const estab = useEstabelecimento()
  const hoje = diaEmSaoPaulo()
  const [periodo, setPeriodo] = usePeriodoNaUrl(hoje)
  const [resumo, setResumo] = useState<Resumo | null>(null)
  const [terminais, setTerminais] = useState<Terminal[]>([])
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [lidoEm, setLidoEm] = useState<Date | null>(null)
  const [exportando, setExportando] = useState(false)
  const [avisoExportar, setAvisoExportar] = useState<string | null>(null)

  const { inicio, fim } = periodo
  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      const [r, t] = await Promise.all([
        supabase.rpc('resumo_periodo', { p_estabelecimento: estab.id, p_inicio: inicio, p_fim: fim }),
        buscarTerminais(estab.id),
      ])
      if (r.error) throw r.error
      setResumo(r.data as Resumo)
      setTerminais(t)
      setLidoEm(new Date())
      setErro(null)
    } catch {
      setErro('Não foi possível carregar o relatório. Tente de novo.')
    } finally {
      setCarregando(false)
    }
  }, [estab.id, inicio, fim])

  useAtualizacaoAutomatica(carregar)

  // Mostra o resumo só se ele for do período escolhido (evita números do período anterior).
  const atual = resumo && resumo.inicio === inicio && resumo.fim === fim ? resumo : null
  const variosDias = inicio !== fim

  async function exportarMovimentacoes() {
    setExportando(true); setAvisoExportar(null)
    try {
      const linhas = await todasAsMovimentacoes(estab.id, periodo, {})
      baixarArquivo(nomeDoArquivo('movimentacoes', periodo), csvMovimentacoes(linhas))
      setAvisoExportar(`${linhas.length.toLocaleString('pt-BR')} movimentações exportadas.`)
    } catch {
      setAvisoExportar('Não foi possível exportar agora. Tente de novo.')
    } finally {
      setExportando(false)
    }
  }

  return (
    <main className="conteudo">
      <CabecalhoPagina
        titulo="Relatórios"
        sub={rotuloPeriodo(periodo, hoje)}
        ultimoContato={ultimoContato(terminais)}
        lidoEm={lidoEm}
        carregando={carregando}
        aoAtualizar={carregar}
      />

      <SeletorPeriodo periodo={periodo} hoje={hoje} aoMudar={setPeriodo} />

      {erro && <div className="mensagem mensagem-erro" role="alert">{erro}</div>}

      {!atual ? (
        !erro && <div className="carregando">Carregando…</div>
      ) : (
        <>
          <AvisoSimulados r={atual} />
          <div className="topo-grade">
            <BlocoFaturamento r={atual} />
            <PorForma r={atual} />
          </div>
          <Indicadores r={atual} mostrarPatio={!variosDias && inicio === hoje} />
          {variosDias ? (
            <div className="duas-colunas">
              <PorDia r={atual} />
              <EntradasPorHora r={atual} variosDias />
            </div>
          ) : (
            <EntradasPorHora r={atual} variosDias={false} />
          )}

          <section className="cartao">
            <h2>Exportar para planilha</h2>
            <p className="nota">Arquivos CSV, que abrem no Excel ou no Google Planilhas.</p>
            <div className="barra-acoes" style={{ marginTop: 12, justifyContent: 'flex-start' }}>
              <button
                className="botao botao-limao"
                onClick={() => baixarArquivo(nomeDoArquivo('relatorio', periodo), csvResumo(atual, estab.nome_fantasia))}
              >
                Baixar resumo
              </button>
              <button className="botao botao-leve" style={{ minHeight: 48 }} onClick={exportarMovimentacoes} disabled={exportando}>
                {exportando ? 'Preparando…' : 'Baixar movimentações'}
              </button>
            </div>
            {avisoExportar && <p className="nota" role="status" style={{ marginTop: 10 }}>{avisoExportar}</p>}
          </section>
        </>
      )}
    </main>
  )
}
