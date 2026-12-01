import { useCallback, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { dataHoraEmSaoPaulo, diaEmSaoPaulo, permanencia, reais } from '../lib/formatar'
import { buscarTerminais, ultimoContato } from '../lib/dados'
import { baixarArquivo } from '../lib/csv'
import {
  buscarMovimentacoes, csvMovimentacoes, minutosDePermanencia, nomeDoArquivo, situacaoDoTicket, todasAsMovimentacoes,
  type FiltrosMov,
} from '../lib/exportar'
import { rotuloPeriodo } from '../lib/periodo'
import { ROTULO_SITUACAO, ROTULO_TIPO, type Movimentacao, type Situacao, type Terminal } from '../lib/tipos'
import { useEstabelecimento } from '../componentes/Painel'
import { CabecalhoPagina } from '../componentes/CabecalhoPagina'
import { SeletorPeriodo, usePeriodoNaUrl } from '../componentes/SeletorPeriodo'
import { useAtualizacaoAutomatica } from '../lib/useAtualizacaoAutomatica'
import { AvisoDeFalha } from '../componentes/AvisoDeFalha'
import { IconeAviso, useAvisos } from '../componentes/Aviso'
import { EsqueletoTabela, Rodinha } from '../componentes/Carregando'

const POR_PAGINA = 50

export function Movimentacoes() {
  const estab = useEstabelecimento()
  const hoje = diaEmSaoPaulo()
  const [periodo, setPeriodo] = usePeriodoNaUrl(hoje)
  const [params, setParams] = useSearchParams()

  // Filtros aplicados (ficam no endereço da página)
  const placa = params.get('placa') ?? ''
  const ticketTexto = params.get('ticket') ?? ''
  const ticket = /^\d{1,15}$/.test(ticketTexto) ? Number(ticketTexto) : null
  const situacao = (Object.keys(ROTULO_SITUACAO) as Situacao[]).find((s) => s === params.get('situacao')) ?? null
  const pagina = Math.max(1, Number(params.get('pagina')) || 1)

  // Campos do formulário (aplicados só ao clicar em Filtrar)
  const [placaCampo, setPlacaCampo] = useState(placa)
  const [ticketCampo, setTicketCampo] = useState(ticketTexto)
  const [situacaoCampo, setSituacaoCampo] = useState<string>(situacao ?? '')

  const [linhas, setLinhas] = useState<Movimentacao[] | null>(null)
  const [chaveLida, setChaveLida] = useState('')
  const [terminais, setTerminais] = useState<Terminal[]>([])
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [lidoEm, setLidoEm] = useState<Date | null>(null)
  const [exportando, setExportando] = useState(false)
  const avisar = useAvisos()

  const { modo, inicio, fim } = periodo
  const chave = [inicio, fim, placa, ticket, situacao, pagina].join('|')
  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      const f: FiltrosMov = { placa, ticket, situacao }
      const [m, t] = await Promise.all([
        buscarMovimentacoes(estab.id, { modo, inicio, fim }, f, POR_PAGINA, (pagina - 1) * POR_PAGINA),
        buscarTerminais(estab.id),
      ])
      setLinhas(m)
      setChaveLida(chave)
      setTerminais(t)
      setLidoEm(new Date())
      setErro(null)
    } catch {
      setErro('Não foi possível carregar as movimentações.')
    } finally {
      setCarregando(false)
    }
  }, [estab.id, modo, inicio, fim, placa, ticket, situacao, pagina, chave])

  useAtualizacaoAutomatica(carregar)

  function aplicarFiltros(e: FormEvent) {
    e.preventDefault()
    setParams((atual) => {
      const novo = new URLSearchParams(atual)
      const definir = (k: string, v: string) => { if (v.trim()) novo.set(k, v.trim()); else novo.delete(k) }
      definir('placa', placaCampo)
      definir('ticket', ticketCampo.replace(/\D/g, ''))
      definir('situacao', situacaoCampo)
      novo.delete('pagina')
      return novo
    })
  }

  function limparFiltros() {
    setPlacaCampo(''); setTicketCampo(''); setSituacaoCampo('')
    setParams((atual) => {
      const novo = new URLSearchParams(atual)
      ;['placa', 'ticket', 'situacao', 'pagina'].forEach((k) => novo.delete(k))
      return novo
    })
  }

  function irParaPagina(n: number) {
    setParams((atual) => {
      const novo = new URLSearchParams(atual)
      if (n <= 1) novo.delete('pagina'); else novo.set('pagina', String(n))
      return novo
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function exportar() {
    setExportando(true)
    try {
      const todas = await todasAsMovimentacoes(estab.id, periodo, { placa, ticket, situacao })
      baixarArquivo(nomeDoArquivo('movimentacoes', periodo), csvMovimentacoes(todas))
      avisar('ok', `Planilha baixada: ${todas.length.toLocaleString('pt-BR')} movimentações.`)
    } catch {
      avisar('erro', 'Não foi possível exportar agora. Confira a internet e tente de novo.')
    } finally {
      setExportando(false)
    }
  }

  const atuais = chaveLida === chave ? linhas : null
  const total = atuais?.[0]?.total ?? 0
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA))
  const temFiltro = !!(placa || ticket || situacao)
  const variasMaquinas = terminais.length > 1

  return (
    <main className="conteudo">
      <CabecalhoPagina
        titulo="Movimentações"
        sub={rotuloPeriodo(periodo, hoje)}
        ultimoContato={ultimoContato(terminais)}
        lidoEm={lidoEm}
        carregando={carregando}
        aoAtualizar={carregar}
      />

      <SeletorPeriodo periodo={periodo} hoje={hoje} aoMudar={setPeriodo} />

      <section className="cartao">
        <form className="filtros" onSubmit={aplicarFiltros}>
          <div className="campo">
            <label htmlFor="f-placa">Placa</label>
            <input id="f-placa" placeholder="Ex.: ABC1D23" value={placaCampo} onChange={(e) => setPlacaCampo(e.target.value)} autoCapitalize="characters" />
          </div>
          <div className="campo">
            <label htmlFor="f-ticket">Ticket</label>
            <input id="f-ticket" inputMode="numeric" placeholder="Número" value={ticketCampo} onChange={(e) => setTicketCampo(e.target.value)} />
          </div>
          <div className="campo">
            <label htmlFor="f-situacao">Forma ou situação</label>
            <select id="f-situacao" value={situacaoCampo} onChange={(e) => setSituacaoCampo(e.target.value)}>
              <option value="">Todas</option>
              {(Object.keys(ROTULO_SITUACAO) as Situacao[]).map((s) => <option key={s} value={s}>{ROTULO_SITUACAO[s]}</option>)}
            </select>
          </div>
          <button className="botao botao-limao" type="submit">Filtrar</button>
          {temFiltro && <button className="botao botao-leve" style={{ minHeight: 48 }} type="button" onClick={limparFiltros}>Limpar</button>}
        </form>

        <AvisoDeFalha erro={erro} temDados={!!atuais} lidoEm={lidoEm} carregando={carregando} aoTentar={carregar} />

        {!atuais ? (
          !erro && <EsqueletoTabela linhas={10} colunas={8} />
        ) : atuais.length === 0 ? (
          <div className="vazio">
            <span className="vazio-icone"><IconeAviso tipo="info" /></span>
            <p>{temFiltro ? 'Nenhuma movimentação com esses filtros no período.' : 'Nenhuma movimentação no período.'}</p>
            {temFiltro && <button className="botao botao-leve" type="button" onClick={limparFiltros}>Limpar filtros</button>}
          </div>
        ) : (
          <>
            <div className="barra-acoes" style={{ marginBottom: 8 }}>
              <span className="nota">
                {total.toLocaleString('pt-BR')} {total === 1 ? 'ticket' : 'tickets'} · mais recentes primeiro
              </span>
              <button className="botao botao-leve" onClick={exportar} disabled={exportando}>
                {exportando ? <><Rodinha /> Preparando…</> : 'Exportar CSV'}
              </button>
            </div>

            <table className="tabela">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Placa</th>
                  <th>Tipo</th>
                  <th>Entrada</th>
                  <th>Saída</th>
                  <th>Permanência</th>
                  <th className="direita">Valor</th>
                  <th>Situação</th>
                  {variasMaquinas && <th>Máquina</th>}
                </tr>
              </thead>
              <tbody>
                {atuais.map((m) => <LinhaMov key={m.id} m={m} variasMaquinas={variasMaquinas} />)}
              </tbody>
            </table>

            {paginas > 1 && (
              <div className="paginacao">
                <span>
                  {((pagina - 1) * POR_PAGINA + 1).toLocaleString('pt-BR')}–{Math.min(pagina * POR_PAGINA, total).toLocaleString('pt-BR')} de {total.toLocaleString('pt-BR')}
                </span>
                <div className="botoes">
                  <button className="botao botao-leve" onClick={() => irParaPagina(pagina - 1)} disabled={pagina <= 1}>‹ Anterior</button>
                  <button className="botao botao-leve" onClick={() => irParaPagina(pagina + 1)} disabled={pagina >= paginas}>Próxima ›</button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  )
}

function LinhaMov({ m, variasMaquinas }: { m: Movimentacao; variasMaquinas: boolean }) {
  const situacao = situacaoDoTicket(m)
  const classeSelo = !m.saida_em ? 'selo-atencao' : m.estornada_em ? 'selo-erro' : m.forma === 'SEM_COBRANCA' ? '' : 'selo-ok'
  return (
    <tr>
      <td data-rotulo="Ticket">{m.ticket}</td>
      <td data-rotulo="Placa" className="placa">{m.placa || '—'}</td>
      <td data-rotulo="Tipo">{ROTULO_TIPO[m.tipo_veiculo]}</td>
      <td data-rotulo="Entrada">{dataHoraEmSaoPaulo(m.entrada_em)}</td>
      <td data-rotulo="Saída">{m.saida_em ? dataHoraEmSaoPaulo(m.saida_em) : '—'}</td>
      <td data-rotulo="Permanência">{m.saida_em ? permanencia(minutosDePermanencia(m.entrada_em, m.saida_em)) : '—'}</td>
      <td data-rotulo="Valor" className="direita">
        {m.valor_centavos == null ? '—' : <span className={m.estornada_em ? 'riscado' : undefined}>{reais(m.valor_centavos)}</span>}
      </td>
      <td data-rotulo="Situação">
        <span>
          <span className={`selo ${classeSelo}`}>{situacao}</span>
          {m.confirmado_gerente && <><br /><span className="fraco">confirmado pelo gerente</span></>}
        </span>
      </td>
      {variasMaquinas && <td data-rotulo="Máquina">{m.terminal}</td>}
    </tr>
  )
}
