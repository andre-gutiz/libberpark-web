import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  dataHoraEmSaoPaulo, diaEmSaoPaulo, diaPorExtenso, haQuantoTempo, horaEmSaoPaulo, permanencia, plural, reais,
} from '../lib/formatar'
import { ROTULO_FORMA, type FormaPaga, type Resumo, type Terminal } from '../lib/tipos'
import { useEstabelecimento } from '../componentes/Painel'
import { GraficoPorHora } from '../componentes/GraficoPorHora'

const ATUALIZAR_A_CADA_MS = 60_000
/** Máquina que falou com o servidor nos últimos 15 min conta como conectada. */
const CONECTADA_MS = 15 * 60_000

export function VisaoGeral() {
  const estab = useEstabelecimento()
  const [resumo, setResumo] = useState<Resumo | null>(null)
  const [terminais, setTerminais] = useState<Terminal[]>([])
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [lidoEm, setLidoEm] = useState<Date | null>(null)
  const [hoje, setHoje] = useState(diaEmSaoPaulo())

  const carregar = useCallback(async () => {
    const dia = diaEmSaoPaulo()   // recalcula: o dia pode virar com a tela aberta
    setHoje(dia)
    setCarregando(true)
    const [r, t] = await Promise.all([
      supabase.rpc('resumo_periodo', { p_estabelecimento: estab.id, p_inicio: dia, p_fim: dia }),
      supabase
        .from('terminais')
        .select('id, serial, apelido, ambiente, versao_app, ultimo_contato_em, ativo')
        .eq('estabelecimento_id', estab.id)
        .order('serial'),
    ])
    setCarregando(false)
    if (r.error || t.error) {
      setErro('Não foi possível atualizar agora. Os números abaixo podem estar desatualizados.')
      return
    }
    setErro(null)
    setResumo(r.data as Resumo)
    setTerminais(t.data as Terminal[])
    setLidoEm(new Date())
  }, [estab.id])

  useEffect(() => {
    carregar()
    const relogio = setInterval(carregar, ATUALIZAR_A_CADA_MS)
    // Ao voltar para a aba, atualiza na hora.
    const aoVoltar = () => { if (document.visibilityState === 'visible') carregar() }
    document.addEventListener('visibilitychange', aoVoltar)
    return () => { clearInterval(relogio); document.removeEventListener('visibilitychange', aoVoltar) }
  }, [carregar])

  // Até quando temos dados: o último contato de qualquer máquina.
  const ultimoContato = terminais
    .map((t) => t.ultimo_contato_em)
    .filter((x): x is string => !!x)
    .sort()
    .at(-1)

  return (
    <main className="conteudo">
      <div className="cabecalho">
        <div>
          <h1>Hoje</h1>
          <div className="sub">{diaPorExtenso(hoje)}</div>
        </div>
        <div className="atualizacao">
          <span>
            {ultimoContato ? `Dados recebidos até ${dataHoraEmSaoPaulo(ultimoContato)}` : 'Nenhuma máquina enviou dados ainda'}
            {lidoEm && <><br />Página atualizada às {horaEmSaoPaulo(lidoEm)}</>}
          </span>
          <button className="botao botao-leve" onClick={carregar} disabled={carregando}>
            {carregando ? 'Atualizando…' : 'Atualizar'}
          </button>
        </div>
      </div>

      {erro && <div className="mensagem mensagem-erro" role="alert">{erro}</div>}

      {!resumo || !lidoEm ? (
        !erro && <div className="carregando">Carregando…</div>
      ) : (
        <ConteudoResumo r={resumo} terminais={terminais} lidoEm={lidoEm} />
      )}
    </main>
  )
}

function ConteudoResumo({ r, terminais, lidoEm }: { r: Resumo; terminais: Terminal[]; lidoEm: Date }) {
  const formas: FormaPaga[] = ['DEBITO', 'CREDITO', 'PIX']
  return (
    <>
      {r.inclui_simulados && (
        <div className="mensagem mensagem-atencao">
          <strong>Inclui pagamentos simulados.</strong> Valores de teste: não representam dinheiro recebido.
        </div>
      )}

      <div className="topo-grade">
        <section className="bloco-faturamento" aria-label="Faturamento">
          <div className="rotulo">Faturamento</div>
          <div className="valor">{reais(r.faturamento_centavos)}</div>
          <div className="linha">
            {plural(r.pagamentos_recebidos, 'pagamento recebido', 'pagamentos recebidos')}
          </div>
          {r.estornos > 0 && (
            <div className="linha estorno">
              {plural(r.estornos, 'venda estornada', 'vendas estornadas')}: {reais(r.estornado_centavos)} (fora do faturamento)
            </div>
          )}
          {r.confirmados_gerente > 0 && (
            <div className="linha gerente">
              Inclui {plural(r.confirmados_gerente, 'pagamento confirmado', 'pagamentos confirmados')} pelo gerente:{' '}
              {reais(r.confirmado_gerente_centavos)} (confira no extrato)
            </div>
          )}
        </section>

        <section className="cartao" aria-labelledby="t-formas">
          <h2 id="t-formas">Por forma de pagamento</h2>
          {formas.map((f) => {
            const total = r.por_forma[f]
            const fracao = r.faturamento_centavos === 0 ? 0 : total.total_centavos / r.faturamento_centavos
            return (
              <div className="forma" key={f}>
                <div className="forma-linha">
                  <span>{ROTULO_FORMA[f]} ({total.quantidade.toLocaleString('pt-BR')})</span>
                  <strong>{reais(total.total_centavos)}</strong>
                </div>
                <div className="barra-fundo"><div className="barra-cheia" style={{ width: `${fracao * 100}%` }} /></div>
              </div>
            )
          })}
        </section>
      </div>

      <div className="grade-indicadores">
        <Indicador
          rotulo="Entradas"
          valor={r.entradas.toLocaleString('pt-BR')}
          detalhe={`${r.no_patio_agora.toLocaleString('pt-BR')} no pátio agora`}
        />
        <Indicador
          rotulo="Saídas"
          valor={r.saidas.toLocaleString('pt-BR')}
          detalhe={r.saidas_sem_cobranca > 0 ? `${r.saidas_sem_cobranca} sem cobrança` : undefined}
        />
        <Indicador rotulo="Ticket médio" valor={r.ticket_medio_centavos != null ? reais(r.ticket_medio_centavos) : '—'} />
        <Indicador
          rotulo="Permanência média"
          valor={r.permanencia_media_minutos != null ? permanencia(r.permanencia_media_minutos) : '—'}
        />
      </div>

      <div className="duas-colunas">
        <section className="cartao" aria-labelledby="t-maquinas">
          <h2 id="t-maquinas">Máquinas</h2>
          {terminais.length === 0 ? (
            <p className="nota">Nenhuma máquina cadastrada.</p>
          ) : (
            <ul className="terminais">
              {terminais.map((t) => <ItemTerminal key={t.id} t={t} agora={lidoEm} />)}
            </ul>
          )}
        </section>

        <section className="cartao" aria-labelledby="t-horas">
          <h2 id="t-horas">Entradas por hora</h2>
          <p className="nota">
            {r.hora_maior_movimento != null
              ? `Maior movimento: das ${r.hora_maior_movimento}h às ${r.hora_maior_movimento + 1}h`
              : 'Nenhuma entrada hoje ainda.'}
          </p>
          <GraficoPorHora porHora={r.entradas_por_hora} pico={r.hora_maior_movimento} />
        </section>
      </div>
    </>
  )
}

function Indicador({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="indicador">
      <div className="rotulo">{rotulo}</div>
      <div className="valor">{valor}</div>
      {detalhe && <div className="detalhe">{detalhe}</div>}
    </div>
  )
}

/** [agora] = hora da última leitura, para o status não mudar sozinho entre uma leitura e outra. */
function ItemTerminal({ t, agora }: { t: Terminal; agora: Date }) {
  let selo: { texto: string; classe: string }
  if (!t.ativo) selo = { texto: 'Desativada', classe: 'selo-erro' }
  else if (!t.ultimo_contato_em) selo = { texto: 'Nunca conectou', classe: 'selo-atencao' }
  else if (agora.getTime() - new Date(t.ultimo_contato_em).getTime() <= CONECTADA_MS) selo = { texto: 'Conectada', classe: 'selo-ok' }
  else selo = { texto: `Sem contato ${haQuantoTempo(t.ultimo_contato_em, agora)}`, classe: 'selo-atencao' }

  const detalhes = [
    t.apelido ? t.serial : null,
    t.versao_app ? `versão ${t.versao_app}` : null,
    t.ambiente === 'hml' ? 'homologação' : null,
    t.ultimo_contato_em ? `último contato ${dataHoraEmSaoPaulo(t.ultimo_contato_em)}` : null,
  ].filter(Boolean).join(' · ')

  return (
    <li className="terminal">
      <div className="dados">
        <div className="nome">{t.apelido ?? t.serial}</div>
        {detalhes && <div className="info">{detalhes}</div>}
      </div>
      <span className={`selo ${selo.classe}`}>{selo.texto}</span>
    </li>
  )
}
