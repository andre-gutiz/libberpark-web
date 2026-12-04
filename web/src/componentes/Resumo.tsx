// Blocos do resumo do caixa, iguais aos do Caixa do app. Usados na Visão geral e nos Relatórios.
import { Link } from 'react-router'
import { permanencia, plural, reais } from '../lib/formatar'
import { diaComSemana } from '../lib/periodo'
import { FORMAS_A960, FORMAS_EXTERNAS, ROTULO_FORMA, type Resumo } from '../lib/tipos'
import { GraficoPorHora } from './GraficoPorHora'
import { Aviso } from './Aviso'


export function AvisoSimulados({ r }: { r: Resumo }) {
  if (!r.inclui_simulados) return null
  return (
    <Aviso tipo="atencao" titulo="Inclui pagamentos simulados.">
      Valores de teste: não representam dinheiro recebido.
    </Aviso>
  )
}

/** Bloco escuro do faturamento, como o do Caixa. */
export function BlocoFaturamento({ r }: { r: Resumo }) {
  return (
    <section className="bloco-faturamento" aria-label="Faturamento">
      <div className="rotulo">Faturamento</div>
      <div className="valor">{reais(r.faturamento_centavos)}</div>
      <div className="linha">{plural(r.pagamentos_recebidos, 'pagamento recebido', 'pagamentos recebidos')}</div>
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
  )
}

export function PorForma({ r }: { r: Resumo }) {
  return (
    <section className="cartao" aria-labelledby="t-formas">
      <h2 id="t-formas">Por forma de pagamento</h2>
      {[...FORMAS_A960, ...FORMAS_EXTERNAS.filter((f) => (r.por_forma[f]?.quantidade ?? 0) > 0)].map((f) => {
        const total = r.por_forma[f] ?? { quantidade: 0, total_centavos: 0 }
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
  )
}

/** Entradas, saídas, ticket médio e permanência. "No pátio agora" só faz sentido olhando hoje. */
export function Indicadores({ r, mostrarPatio }: { r: Resumo; mostrarPatio: boolean }) {
  return (
    <div className="grade-indicadores">
      <Indicador
        rotulo="Entradas"
        valor={r.entradas.toLocaleString('pt-BR')}
        detalhe={mostrarPatio ? <Link to="/patio">{r.no_patio_agora.toLocaleString('pt-BR')} no pátio agora</Link> : undefined}
      />
      <Indicador
        rotulo="Saídas"
        valor={r.saidas.toLocaleString('pt-BR')}
        detalhe={r.saidas_sem_cobranca > 0 ? `${r.saidas_sem_cobranca.toLocaleString('pt-BR')} sem cobrança` : undefined}
      />
      <Indicador rotulo="Ticket médio" valor={r.ticket_medio_centavos != null ? reais(r.ticket_medio_centavos) : '—'} />
      <Indicador
        rotulo="Permanência média"
        valor={r.permanencia_media_minutos != null ? permanencia(r.permanencia_media_minutos) : '—'}
      />
    </div>
  )
}

function Indicador({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: React.ReactNode }) {
  return (
    <div className="indicador">
      <div className="rotulo">{rotulo}</div>
      <div className="valor">{valor}</div>
      {detalhe && <div className="detalhe">{detalhe}</div>}
    </div>
  )
}

export function EntradasPorHora({ r, variosDias }: { r: Resumo; variosDias: boolean }) {
  return (
    <section className="cartao" aria-labelledby="t-horas">
      <h2 id="t-horas">Entradas por hora</h2>
      <p className="nota">
        {r.hora_maior_movimento != null
          ? `Maior movimento: das ${r.hora_maior_movimento}h às ${r.hora_maior_movimento + 1}h`
          : variosDias ? 'Nenhuma entrada no período.' : 'Nenhuma entrada neste dia.'}
        {variosDias && r.hora_maior_movimento != null && ' (somando todos os dias)'}
      </p>
      <GraficoPorHora porHora={r.entradas_por_hora} pico={r.hora_maior_movimento} />
    </section>
  )
}

/** Faturamento de cada dia do período (só os dias com pagamento, como no app). */
export function PorDia({ r }: { r: Resumo }) {
  const comMovimento = r.por_dia.filter((d) => d.pagamentos > 0)
  const maior = Math.max(1, ...comMovimento.map((d) => d.total_centavos))
  return (
    <section className="cartao" aria-labelledby="t-dias">
      <h2 id="t-dias">Por dia</h2>
      {comMovimento.length === 0 ? (
        <p className="nota">Nenhum pagamento no período.</p>
      ) : (
        <>
          <p className="nota">Só os dias com pagamento.</p>
          {comMovimento.map((d) => (
            <div className="forma" key={d.dia}>
              <div className="forma-linha">
                <span>{diaComSemana(d.dia)} ({d.pagamentos.toLocaleString('pt-BR')})</span>
                <strong>{reais(d.total_centavos)}</strong>
              </div>
              <div className="barra-fundo"><div className="barra-cheia" style={{ width: `${(d.total_centavos / maior) * 100}%` }} /></div>
            </div>
          ))}
        </>
      )}
    </section>
  )
}
