// Tabela de preços que a máquina enviou, só para consulta, com um simulador de valor.
import { useState } from 'react'
import { dataHoraEmSaoPaulo, permanencia, reais } from '../lib/formatar'
import { calcularValor, linhasDa, modeloDa, type RegraTarifa } from '../lib/tarifas'
import { ROTULO_TIPO, type TipoVeiculo } from '../lib/tipos'
import { Icone } from './Icone'

export interface TabelaDaMaquina {
  maquina: string
  recebidoEm: string
  regras: RegraTarifa[] | null
}

export function TabelaPrecos({ tabelas }: { tabelas: TabelaDaMaquina[] | null }) {
  return (
    <section className="cartao" aria-labelledby="t-precos">
      <div className="secao-titulo">
        <span className="secao-icone"><Icone nome="etiqueta" /></span>
        <div>
          <h2 id="t-precos">Tabela de preços</h2>
          <p className="nota">Configurada na máquina (Área do Gerente → Tabelas de preço). Aqui é só consulta.</p>
        </div>
      </div>

      {tabelas === null ? (
        <p className="nota" style={{ marginTop: 12 }}>Carregando…</p>
      ) : tabelas.length === 0 ? (
        <p className="nota" style={{ marginTop: 12 }}>
          Nenhuma máquina enviou a tabela ainda. Ela aparece aqui depois que a máquina se conectar ao painel.
        </p>
      ) : (
        tabelas.map((t) => (
          <div key={t.maquina} className="tabela-maquina">
            {tabelas.length > 1 && <h3 className="tabela-maquina-nome">{t.maquina}</h3>}
            {t.regras === null ? (
              <p className="nota">Tabela de demonstração em formato antigo.</p>
            ) : (
              <>
                <div className="grade-precos">
                  {t.regras.map((r) => (
                    <div className="preco" key={r.veiculo}>
                      <div className="preco-topo">
                        <strong>{ROTULO_TIPO[r.veiculo]}</strong>
                        <span className="selo">{modeloDa(r)}</span>
                      </div>
                      <dl>
                        {linhasDa(r).map((l) => (
                          <div key={l.rotulo}><dt>{l.rotulo}</dt><dd>{l.valor}</dd></div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>
                <Simulador regras={t.regras} />
              </>
            )}
            <p className="nota">Recebida em {dataHoraEmSaoPaulo(t.recebidoEm)}.</p>
          </div>
        ))
      )}
    </section>
  )
}

/** "Quanto custa?": escolhe o veículo e o tempo e mostra o valor, pela mesma conta da máquina. */
function Simulador({ regras }: { regras: RegraTarifa[] }) {
  const [veiculo, setVeiculo] = useState<TipoVeiculo>(regras[0].veiculo)
  const [horas, setHoras] = useState('2')
  const [minutos, setMinutos] = useState('15')
  const regra = regras.find((r) => r.veiculo === veiculo) ?? regras[0]
  const total = (Number(horas) || 0) * 60 + (Number(minutos) || 0)
  const valor = calcularValor(regra, total)

  return (
    <div className="simulador">
      <span className="lateral-rotulo" style={{ margin: 0 }}>Simular valor</span>
      <div className="simulador-campos">
        <div className="campo">
          <label htmlFor="sim-veiculo">Veículo</label>
          <select id="sim-veiculo" className="seletor" value={veiculo} onChange={(e) => setVeiculo(e.target.value as TipoVeiculo)}>
            {regras.map((r) => <option key={r.veiculo} value={r.veiculo}>{ROTULO_TIPO[r.veiculo]}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="sim-horas">Horas</label>
          <input id="sim-horas" inputMode="numeric" value={horas} onChange={(e) => setHoras(e.target.value.replace(/\D/g, '').slice(0, 3))} />
        </div>
        <div className="campo">
          <label htmlFor="sim-min">Minutos</label>
          <input id="sim-min" inputMode="numeric" value={minutos} onChange={(e) => setMinutos(e.target.value.replace(/\D/g, '').slice(0, 2))} />
        </div>
        <div className="simulador-valor" aria-live="polite">
          <span>{total > 0 ? permanencia(total) : '—'}</span>
          <strong>{reais(valor)}</strong>
        </div>
      </div>
    </div>
  )
}
