// Menu de um veículo do pátio: dados do ticket, valor pela tabela e "Dar saída".
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dataHoraEmSaoPaulo, permanencia, reais } from '../lib/formatar'
import { calcularValor, modeloDa, type RegraTarifa } from '../lib/tarifas'
import { lerReais, textoReais } from '../lib/dinheiro'
import { ROTULO_TIPO, type FormaSite, type VeiculoNoPatio } from '../lib/tipos'
import { Janela } from './Janela'
import { Aviso, useAvisos } from './Aviso'
import { Rodinha } from './Carregando'

const FORMAS: { valor: FormaSite; texto: string; detalhe: string }[] = [
  { valor: 'DINHEIRO', texto: 'Dinheiro', detalhe: 'Pago em espécie' },
  { valor: 'CARTAO_EXTERNO', texto: 'Cartão', detalhe: 'Em outra máquina' },
  { valor: 'PIX_EXTERNO', texto: 'PIX', detalhe: 'Em outra máquina' },
  { valor: 'SEM_COBRANCA', texto: 'Sem cobrança', detalhe: 'Saída gratuita' },
]

/** Minutos parados, arredondados para cima (igual à máquina). */
export function minutosDesde(entradaEm: string, agora: number): number {
  return Math.ceil(Math.max(0, agora - new Date(entradaEm).getTime()) / 60_000)
}

export function MenuVeiculo(props: {
  veiculo: VeiculoNoPatio | null
  regra: RegraTarifa | null
  /** A máquina é uma A960 de verdade (recebe a baixa no próximo envio). */
  daA960: boolean
  aoFechar: () => void
  aoConcluir: () => void
}) {
  const v = props.veiculo
  return (
    <Janela
      aberta={v !== null}
      aoFechar={props.aoFechar}
      titulo={v ? v.placa : ''}
      subtitulo={v ? `Ticket ${v.ticket} · ${ROTULO_TIPO[v.tipo_veiculo]}` : undefined}
    >
      {v && <Conteudo key={v.id} {...props} veiculo={v} />}
    </Janela>
  )
}

function Conteudo({ veiculo: v, regra, daA960, aoFechar, aoConcluir }: {
  veiculo: VeiculoNoPatio; regra: RegraTarifa | null; daA960: boolean; aoFechar: () => void; aoConcluir: () => void
}) {
  const avisar = useAvisos()
  const [agora, setAgora] = useState(() => Date.now())
  const [forma, setForma] = useState<FormaSite | null>(null)
  const [valorTexto, setValorTexto] = useState<string | null>(null)   // null = segue a tabela
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  // o tempo parado (e o valor) andam enquanto o menu está aberto
  useEffect(() => {
    const t = window.setInterval(() => setAgora(Date.now()), 30_000)
    return () => window.clearInterval(t)
  }, [])

  const minutos = minutosDesde(v.entrada_em, agora)
  const pelaTabela = regra ? calcularValor(regra, minutos) : null
  const semCobranca = forma === 'SEM_COBRANCA'
  const texto = semCobranca ? '0,00' : valorTexto ?? (pelaTabela !== null ? textoReais(pelaTabela) : '')
  const valor = semCobranca ? 0 : lerReais(texto)
  const ajustado = !semCobranca && valorTexto !== null && pelaTabela !== null && valor !== pelaTabela

  const problema =
    forma === null ? 'Escolha como foi pago.'
      : valor === null ? 'Digite o valor cobrado, por exemplo 12,50.'
        : !semCobranca && valor === 0 ? 'Valor zero: escolha "Sem cobrança".'
          : null

  async function confirmar() {
    if (problema || forma === null || valor === null) return
    setEnviando(true); setErro(null)
    const { error } = await supabase.rpc('registrar_saida_web', { p_entrada: v.id, p_forma: forma, p_valor_centavos: valor })
    setEnviando(false)
    if (error) {
      setErro(error.message.includes('Failed to fetch') ? 'Sem conexão. Confira a internet e tente de novo.' : error.message)
      return
    }
    const nomeForma = FORMAS.find((f) => f.valor === forma)?.texto.toLowerCase()
    avisar('ok', `Saída registrada: ticket ${v.ticket} (${v.placa})${semCobranca ? ', sem cobrança' : ` · ${reais(valor)} em ${nomeForma}`}.`)
    aoConcluir()
  }

  return (
    <div className="janela-corpo">
      <dl className="ficha ficha-larga">
        <dt>Entrada</dt><dd>{dataHoraEmSaoPaulo(v.entrada_em)}</dd>
        <dt>Tempo parado</dt><dd>{permanencia(minutos)}</dd>
        <dt>Máquina</dt><dd>{v.terminal}</dd>
      </dl>

      <div className="valor-tabela">
        <span>Valor pela tabela</span>
        <strong>{pelaTabela !== null ? reais(pelaTabela) : '—'}</strong>
        <small>{regra ? `${ROTULO_TIPO[regra.veiculo]} · ${modeloDa(regra)}` : 'Sem tabela de preços para este veículo: digite o valor.'}</small>
      </div>

      <fieldset className="grupo-formas">
        <legend>Como foi pago?</legend>
        <div className="escolhas-grade">
          {FORMAS.map((f) => (
            <button
              key={f.valor} type="button" className="escolha-cartao" aria-pressed={forma === f.valor}
              onClick={() => { setForma(f.valor); setErro(null) }} disabled={enviando}
            >
              <strong>{f.texto}</strong>
              <small>{f.detalhe}</small>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="campo">
        <label htmlFor="valor-saida">Valor cobrado (R$)</label>
        <input
          id="valor-saida" inputMode="decimal" value={texto} disabled={semCobranca || enviando}
          onChange={(e) => setValorTexto(e.target.value.replace(/[^\d,.]/g, ''))}
        />
        {ajustado && (
          <span className="campo-dica">
            Diferente da tabela ({reais(pelaTabela!)}).{' '}
            <button type="button" className="link" onClick={() => setValorTexto(null)}>Voltar ao valor da tabela</button>
          </span>
        )}
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <button type="button" className="botao botao-limao botao-largo" onClick={confirmar} disabled={!!problema || enviando}>
        {enviando ? <><Rodinha /> Registrando…</> : problema && forma === null ? 'Escolha como foi pago' : `Confirmar saída${valor !== null && !semCobranca ? ` · ${reais(valor)}` : ''}`}
      </button>
      {problema && forma !== null && <p className="nota" role="status">{problema}</p>}
      <button type="button" className="botao botao-leve botao-largo" onClick={aoFechar} disabled={enviando}>Cancelar</button>

      {daA960 && (
        <p className="nota">
          A máquina tira o veículo do pátio dela no próximo envio (em poucos minutos, se estiver com internet).
          O valor fica no caixa como recebido fora da A960.
        </p>
      )}
    </div>
  )
}
