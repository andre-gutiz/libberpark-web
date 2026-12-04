// Tabela de preços: consulta, simulador e edição pelo site.
// Vale a alteração mais recente (site ou máquina); a A960 recebe a do site no próximo envio.
import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { dataHoraEmSaoPaulo, permanencia, reais } from '../lib/formatar'
import {
  CAMPOS_VAZIOS, MODELOS, PERIODOS_ADICIONAIS, calcularValor, identificarRegra, montarRegra, paraConfiguracao, resumoDa,
  type CamposTarifa, type ModeloEditavel, type RegraTarifa,
} from '../lib/tarifas'
import { lerReais, textoReais } from '../lib/dinheiro'
import { ROTULO_TIPO, type TipoVeiculo } from '../lib/tipos'
import { Icone } from './Icone'
import { Aviso, useAvisos } from './Aviso'
import { Rodinha } from './Carregando'

export interface TabelaDaMaquina {
  /** null = estacionamento sem A960 (a tabela fica na máquina virtual "Site"). */
  terminalId: string | null
  maquina: string
  /** Null quando ainda não existe tabela para esta máquina. */
  recebidoEm: string | null
  origem: 'MAQUINA' | 'WEB' | null
  regras: RegraTarifa[] | null
  daA960: boolean
}

export function TabelaPrecos({ tabelas, estabelecimentoId, aoSalvar }: {
  tabelas: TabelaDaMaquina[] | null
  estabelecimentoId: string
  aoSalvar: () => void
}) {
  const [editando, setEditando] = useState<string | null>(null)   // chave da tabela em edição
  const [simulando, setSimulando] = useState<string | null>(null)
  const chave = (t: TabelaDaMaquina) => t.terminalId ?? 'site'

  return (
    <section className="cartao" aria-labelledby="t-precos">
      <div className="secao-titulo">
        <span className="secao-icone"><Icone nome="etiqueta" /></span>
        <div>
          <h2 id="t-precos">Tabela de preços</h2>
          <p className="nota">Quanto cada veículo paga.</p>
        </div>
      </div>

      {tabelas === null ? (
        <p className="nota linha-carregando" style={{ marginTop: 12 }}><Rodinha /> Carregando…</p>
      ) : (
        tabelas.map((t) => (
          <div key={chave(t)} className="tabela-maquina">
            <div className="barra-acoes">
              <div>
                {tabelas.length > 1 && <h3 className="tabela-maquina-nome">{t.maquina}</h3>}
                {t.recebidoEm && (
                  <p className="nota" title="Pode ser alterada aqui ou na máquina; vale a alteração mais recente.">
                    Última alteração {t.origem === 'WEB' ? 'pelo site' : 'na máquina'}, {dataHoraEmSaoPaulo(t.recebidoEm)}
                  </p>
                )}
              </div>
              {editando !== chave(t) && (
                <button type="button" className="botao botao-leve" onClick={() => setEditando(chave(t))}>
                  <Icone nome="lapis" tamanho={16} /> {t.regras && t.regras.length > 0 ? 'Editar tabela' : 'Criar tabela'}
                </button>
              )}
            </div>

            {editando === chave(t) ? (
              <Editor
                tabela={t} estabelecimentoId={estabelecimentoId}
                aoCancelar={() => setEditando(null)}
                aoSalvar={() => { setEditando(null); aoSalvar() }}
              />
            ) : t.regras === null ? (
              <p className="nota">Tabela de demonstração em formato antigo. Use "Editar tabela" para criar uma no formato atual.</p>
            ) : t.regras.length === 0 ? (
              <p className="nota">
                {t.daA960
                  ? 'Esta máquina ainda não enviou a tabela. Ela aparece aqui quando a A960 se conectar, ou crie uma pelo site.'
                  : 'Nenhuma tabela ainda. Crie uma para o site calcular o valor das saídas.'}
              </p>
            ) : (
              <>
                <ul className="lista-precos">
                  {t.regras.map((r) => {
                    const { principal, detalhe } = resumoDa(r)
                    return (
                      <li key={r.veiculo}>
                        <span className="lista-precos-veiculo">{ROTULO_TIPO[r.veiculo]}</span>
                        <span className="lista-precos-valor">
                          <strong>{principal}</strong>
                          <small>{detalhe}</small>
                        </span>
                      </li>
                    )
                  })}
                </ul>
                {simulando === chave(t)
                  ? <Simulador regras={t.regras} aoFechar={() => setSimulando(null)} />
                  : (
                    <button type="button" className="link link-acao" onClick={() => setSimulando(chave(t))}>
                      Quanto custa? Simular um valor
                    </button>
                  )}
              </>
            )}
          </div>
        ))
      )}
    </section>
  )
}

// ------------------------------------------------------------------ edição

const VEICULOS: TipoVeiculo[] = ['CARRO', 'MOTO', 'UTILITARIO']

interface Linha {
  /** null = este veículo não tem tabela (não é cobrado pela tabela). */
  modelo: ModeloEditavel | null
  campos: { tolerancia: string; valor: string; aCada: number; adicional: string; teto: string }
  /** Regra personalizada (feita de outro jeito) que fica como está, se ninguém mexer. */
  personalizada: RegraTarifa | null
}

function linhaDe(r: RegraTarifa | undefined): Linha {
  const vazio = { tolerancia: '0', valor: '', aCada: 60, adicional: '', teto: '' }
  if (!r) return { modelo: null, campos: vazio, personalizada: null }
  const id = identificarRegra(r)
  if (!id) return { modelo: null, campos: vazio, personalizada: r }
  const c = id.campos
  return {
    modelo: id.modelo,
    personalizada: null,
    campos: {
      tolerancia: String(c.toleranciaMin), valor: textoReais(c.valorCentavos), aCada: c.adicionalACadaMin,
      adicional: c.adicionalCentavos ? textoReais(c.adicionalCentavos) : '', teto: c.tetoCentavos ? textoReais(c.tetoCentavos) : '',
    },
  }
}

function camposDe(l: Linha): CamposTarifa {
  return {
    ...CAMPOS_VAZIOS,
    toleranciaMin: /^\d{1,3}$/.test(l.campos.tolerancia) ? Number(l.campos.tolerancia) : -1,
    valorCentavos: lerReais(l.campos.valor) ?? 0,
    adicionalACadaMin: l.campos.aCada,
    adicionalCentavos: lerReais(l.campos.adicional) ?? 0,
    tetoCentavos: lerReais(l.campos.teto) ?? 0,
  }
}

function Editor({ tabela, estabelecimentoId, aoCancelar, aoSalvar }: {
  tabela: TabelaDaMaquina; estabelecimentoId: string; aoCancelar: () => void; aoSalvar: () => void
}) {
  const avisar = useAvisos()
  const [linhas, setLinhas] = useState<Record<TipoVeiculo, Linha>>(() =>
    Object.fromEntries(VEICULOS.map((v) => [v, linhaDe(tabela.regras?.find((r) => r.veiculo === v))])) as Record<TipoVeiculo, Linha>)
  const [erros, setErros] = useState<Partial<Record<TipoVeiculo, string>>>({})
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  function mudar(v: TipoVeiculo, f: (l: Linha) => Linha) {
    setLinhas((x) => ({ ...x, [v]: f(x[v]) }))
    setErros((x) => ({ ...x, [v]: undefined }))
  }

  async function salvar() {
    const regras: RegraTarifa[] = []
    const novos: Partial<Record<TipoVeiculo, string>> = {}
    for (const v of VEICULOS) {
      const l = linhas[v]
      if (l.modelo === null) {
        if (l.personalizada) regras.push(l.personalizada)
        continue
      }
      try { regras.push(montarRegra(v, l.modelo, camposDe(l))) } catch (e) { novos[v] = (e as Error).message }
    }
    setErros(novos)
    if (Object.keys(novos).length > 0) return
    if (regras.length === 0) { setErro('Configure pelo menos um tipo de veículo.'); return }

    setSalvando(true); setErro(null)
    const { error } = await supabase.rpc('salvar_tarifas_web', {
      p_estabelecimento: estabelecimentoId, p_configuracao: paraConfiguracao(regras), p_terminal: tabela.terminalId,
    })
    setSalvando(false)
    if (error) {
      setErro(error.message.includes('Failed to fetch') ? 'Sem conexão. Confira a internet e tente de novo.' : error.message)
      return
    }
    avisar('ok', tabela.daA960 ? 'Tabela salva. A máquina recebe no próximo envio.' : 'Tabela salva.')
    aoSalvar()
  }

  return (
    <div className="editor-tabela">
      {VEICULOS.map((v) => {
        const l = linhas[v]
        const comHora = l.modelo === 'POR_HORA' || l.modelo === 'HORA_COM_DIARIA'
        return (
          <fieldset key={v} className={`editor-veiculo${erros[v] ? ' com-erro' : ''}`}>
            <legend>{ROTULO_TIPO[v]}</legend>
            <div className="campo">
              <label htmlFor={`modelo-${v}`}>Como cobrar</label>
              <select
                id={`modelo-${v}`} className="seletor" value={l.modelo ?? (l.personalizada ? 'PERSONALIZADA' : '')}
                onChange={(e) => {
                  const escolha = e.target.value
                  mudar(v, (x) => escolha === 'PERSONALIZADA'
                    ? { ...x, modelo: null }
                    : { ...x, modelo: (escolha || null) as ModeloEditavel | null, personalizada: escolha ? x.personalizada : null })
                }}
              >
                <option value="">Sem tabela para este veículo</option>
                {l.personalizada && <option value="PERSONALIZADA">Personalizada (manter como está)</option>}
                {MODELOS.map((m) => <option key={m.valor} value={m.valor}>{m.titulo}</option>)}
              </select>
              {l.modelo && <span className="campo-dica">{MODELOS.find((m) => m.valor === l.modelo)?.descricao}</span>}
            </div>

            {l.modelo && (
              <div className="editor-campos">
                <CampoNum id={`valor-${v}`} rotulo={l.modelo === 'VALOR_FIXO' ? 'Valor (R$)' : '1ª hora (R$)'} valor={l.campos.valor}
                  aoMudar={(t) => mudar(v, (x) => ({ ...x, campos: { ...x.campos, valor: t } }))} />
                {comHora && (
                  <>
                    <div className="campo">
                      <label htmlFor={`acada-${v}`}>A cada</label>
                      <select id={`acada-${v}`} className="seletor" value={l.campos.aCada}
                        onChange={(e) => mudar(v, (x) => ({ ...x, campos: { ...x.campos, aCada: Number(e.target.value) } }))}>
                        {PERIODOS_ADICIONAIS.map((p) => <option key={p} value={p}>{p} min a mais</option>)}
                      </select>
                    </div>
                    <CampoNum id={`adicional-${v}`} rotulo="Valor do adicional (R$)" valor={l.campos.adicional}
                      aoMudar={(t) => mudar(v, (x) => ({ ...x, campos: { ...x.campos, adicional: t } }))} />
                  </>
                )}
                {l.modelo === 'HORA_COM_DIARIA' && (
                  <CampoNum id={`teto-${v}`} rotulo="Diária máxima (R$)" valor={l.campos.teto}
                    aoMudar={(t) => mudar(v, (x) => ({ ...x, campos: { ...x.campos, teto: t } }))} />
                )}
                <div className="campo">
                  <label htmlFor={`tol-${v}`}>Tolerância (min grátis)</label>
                  <input id={`tol-${v}`} inputMode="numeric" value={l.campos.tolerancia}
                    onChange={(e) => mudar(v, (x) => ({ ...x, campos: { ...x.campos, tolerancia: e.target.value.replace(/\D/g, '').slice(0, 3) } }))} />
                </div>
              </div>
            )}
            {erros[v] && <span className="campo-erro">{erros[v]}</span>}
          </fieldset>
        )
      })}

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="barra-acoes" style={{ justifyContent: 'flex-start' }}>
        <button type="button" className="botao botao-limao" onClick={salvar} disabled={salvando}>
          {salvando ? <><Rodinha /> Salvando…</> : 'Salvar tabela'}
        </button>
        <button type="button" className="botao botao-leve" style={{ minHeight: 48 }} onClick={aoCancelar} disabled={salvando}>Cancelar</button>
      </div>
      {tabela.daA960 && (
        <p className="nota">Ao salvar, esta tabela passa a valer também na máquina, que recebe a mudança no próximo envio.</p>
      )}
    </div>
  )
}

function CampoNum({ id, rotulo, valor, aoMudar }: { id: string; rotulo: string; valor: string; aoMudar: (t: string) => void }) {
  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <input id={id} inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => aoMudar(e.target.value.replace(/[^\d,.]/g, ''))} />
    </div>
  )
}

// ------------------------------------------------------------------ simulador

/** "Quanto custa?": escolhe o veículo e o tempo e mostra o valor, pela mesma conta da máquina. */
function Simulador({ regras, aoFechar }: { regras: RegraTarifa[]; aoFechar: () => void }) {
  const [veiculo, setVeiculo] = useState<TipoVeiculo>(regras[0].veiculo)
  const [horas, setHoras] = useState('2')
  const [minutos, setMinutos] = useState('15')
  const regra = regras.find((r) => r.veiculo === veiculo) ?? regras[0]
  const total = (Number(horas) || 0) * 60 + (Number(minutos) || 0)
  const valor = calcularValor(regra, total)

  return (
    <div className="simulador">
      <div className="barra-acoes">
        <span className="lateral-rotulo" style={{ margin: 0 }}>Simular valor</span>
        <button type="button" className="link" onClick={aoFechar}>Fechar</button>
      </div>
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
