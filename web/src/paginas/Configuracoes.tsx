// Configurações: tema do painel (só neste navegador) e, para consulta, os dados do
// estabelecimento, das máquinas e da conta. Nada aqui altera o banco.
import { useCallback, useState } from 'react'
import { useAtualizacaoAutomatica } from '../lib/useAtualizacaoAutomatica'
import { Link } from 'react-router'
import { supabase } from '../lib/supabase'
import { dataHoraEmSaoPaulo } from '../lib/formatar'
import { buscarTerminais } from '../lib/dados'
import { lerTema, gravarTema, type Tema } from '../lib/tema'
import type { Terminal } from '../lib/tipos'
import { useSessao } from '../sessao'
import { useEstabelecimento } from '../componentes/Painel'
import { useAvisos } from '../componentes/Aviso'
import { Icone, type NomeIcone } from '../componentes/Icone'
import { Rodinha } from '../componentes/Carregando'
import { statusDoTerminal } from '../componentes/StatusTerminal'
import { TabelaPrecos, type TabelaDaMaquina } from '../componentes/TabelaPrecos'
import { lerConfiguracao } from '../lib/tarifas'

const TEMAS: { valor: Tema; titulo: string; texto: string; icone: NomeIcone }[] = [
  { valor: 'auto', titulo: 'Automático', texto: 'Igual ao aparelho', icone: 'automatico' },
  { valor: 'claro', titulo: 'Claro', texto: 'Fundo claro', icone: 'sol' },
  { valor: 'escuro', titulo: 'Escuro', texto: 'Fundo grafite', icone: 'lua' },
]

const ROTULO_PAPEL: Record<string, string> = { dono: 'Dono', gerente: 'Gerente' }

/** "32244258000120" -> "32.244.258/0001-20"; CPF -> "123.456.789-01". */
function formatarDocumento(d: string): string {
  const n = d.replace(/\D/g, '')
  if (n.length === 14) return n.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
  if (n.length === 11) return n.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
  return d
}

export function Configuracoes() {
  const estab = useEstabelecimento()
  const { sessao } = useSessao()
  const avisar = useAvisos()
  const [tema, setTema] = useState<Tema>(lerTema)
  const [terminais, setTerminais] = useState<Terminal[] | null>(null)
  const [papel, setPapel] = useState<string | null>(null)
  const [enviandoLink, setEnviandoLink] = useState(false)
  const email = sessao?.user.email ?? ''
  const userId = sessao?.user.id

  const [lidoEm, setLidoEm] = useState<Date | null>(null)
  const [tabelas, setTabelas] = useState<TabelaDaMaquina[] | null>(null)

  const carregar = useCallback(async () => {
    const [t, a, tf] = await Promise.all([
      buscarTerminais(estab.id).catch(() => [] as Terminal[]),
      supabase.from('acessos').select('papel').eq('estabelecimento_id', estab.id).eq('user_id', userId ?? '').maybeSingle(),
      supabase.from('tarifas').select('terminal_id, configuracao, recebido_em').eq('estabelecimento_id', estab.id),
    ])
    setTerminais(t)
    if (!tf.error) {
      const nome = (id: string) => { const m = t.find((x) => x.id === id); return m ? (m.apelido ?? m.serial) : 'Máquina' }
      setTabelas((tf.data ?? []).map((x) => ({ maquina: nome(x.terminal_id), recebidoEm: x.recebido_em, regras: lerConfiguracao(x.configuracao) })))
    }
    setPapel(a.data?.papel ?? null)
    setLidoEm(new Date())
  }, [estab.id, userId])

  useAtualizacaoAutomatica(carregar)

  function escolherTema(t: Tema) {
    setTema(t)
    gravarTema(t)
    avisar('ok', `Tema ${TEMAS.find((x) => x.valor === t)?.titulo.toLowerCase()} aplicado.`)
  }

  async function pedirLinkSenha() {
    setEnviandoLink(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/nova-senha` })
    setEnviandoLink(false)
    if (error) avisar('erro', 'Não foi possível enviar o link agora. Tente de novo em alguns minutos.')
    else avisar('ok', `Link enviado para ${email}. Confira também o spam.`)
  }

  return (
    <main className="conteudo">
      <div className="cabecalho">
        <div>
          <h1>Configurações</h1>
          <div className="sub">Aparência do painel, tabela de preços e dados para consulta</div>
        </div>
      </div>

      <section className="cartao" aria-labelledby="t-aparencia">
        <div className="secao-titulo">
          <span className="secao-icone"><Icone nome="sol" /></span>
          <div>
            <h2 id="t-aparencia">Aparência</h2>
            <p className="nota">Vale só para este navegador.</p>
          </div>
        </div>
        <div className="opcoes-tema" role="group" aria-label="Tema do painel">
          {TEMAS.map((t) => (
            <button
              key={t.valor} type="button" className="opcao-tema" aria-pressed={tema === t.valor}
              onClick={() => escolherTema(t.valor)}
            >
              <span className={`amostra-tema amostra-${t.valor}`} aria-hidden="true"><span /><span /><span /></span>
              <span className="opcao-tema-texto">
                <Icone nome={t.icone} tamanho={18} />
                <span><strong>{t.titulo}</strong><small>{t.texto}</small></span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <div className="duas-colunas-iguais">
        <section className="cartao" aria-labelledby="t-estab">
          <div className="secao-titulo">
            <span className="secao-icone"><Icone nome="predio" /></span>
            <div>
              <h2 id="t-estab">Estabelecimento</h2>
              <p className="nota">Vem da máquina, pela carga da LibberPay.</p>
            </div>
          </div>
          <dl className="ficha">
            <dt>Nome</dt><dd>{estab.nome_fantasia}</dd>
            <dt>CNPJ</dt><dd className="numero">{formatarDocumento(estab.documento)}</dd>
            <dt>Telefone</dt><dd>{estab.telefone || <span className="fraco">Não informado</span>}</dd>
            <dt>Endereço</dt><dd>{estab.endereco || <span className="fraco">Não informado</span>}</dd>
          </dl>
          <p className="nota nota-rodape">Para corrigir algum dado, fale com a LibberPay.</p>
        </section>

        <section className="cartao" aria-labelledby="t-conta">
          <div className="secao-titulo">
            <span className="secao-icone"><Icone nome="usuario" /></span>
            <div>
              <h2 id="t-conta">Minha conta</h2>
              <p className="nota">Quem está usando o painel agora.</p>
            </div>
          </div>
          <dl className="ficha">
            <dt>E-mail</dt><dd style={{ overflowWrap: 'anywhere' }}>{email}</dd>
            <dt>Acesso</dt><dd>{papel ? `${ROTULO_PAPEL[papel] ?? papel} · somente leitura` : '—'}</dd>
            {sessao?.user.last_sign_in_at && <><dt>Último login</dt><dd>{dataHoraEmSaoPaulo(sessao.user.last_sign_in_at)}</dd></>}
          </dl>
          <div className="barra-acoes" style={{ marginTop: 16, justifyContent: 'flex-start' }}>
            <button type="button" className="botao botao-leve" onClick={pedirLinkSenha} disabled={enviandoLink}>
              {enviandoLink ? <><Rodinha /> Enviando…</> : <><Icone nome="chave" tamanho={16} /> Trocar senha</>}
            </button>
            <button type="button" className="botao botao-leve" onClick={() => supabase.auth.signOut()}>
              <Icone nome="sair" tamanho={16} /> Sair
            </button>
          </div>
          <p className="nota nota-rodape">"Trocar senha" envia um link para o seu e-mail.</p>
        </section>
      </div>

      <TabelaPrecos tabelas={tabelas} />

      <section className="cartao" aria-labelledby="t-maquinas">
        <div className="secao-titulo">
          <span className="secao-icone"><Icone nome="terminais" /></span>
          <div>
            <h2 id="t-maquinas">Máquinas ligadas a este painel</h2>
            <p className="nota">Para cadastrar ou desativar uma máquina, fale com a LibberPay.</p>
          </div>
          <Link to="/terminais" className="link-seta">Ver detalhes <Icone nome="seta" tamanho={16} /></Link>
        </div>
        {terminais === null || lidoEm === null ? (
          <p className="nota linha-carregando"><Rodinha /> Carregando as máquinas…</p>
        ) : terminais.length === 0 ? (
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
                      Serial {t.serial} · {t.ambiente === 'prod' ? 'Produção' : 'Teste'} · app {t.versao_app ?? '—'}
                    </div>
                  </div>
                  <span className={`selo ${selo.classe}`}>{selo.texto}</span>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="cartao cartao-discreto" aria-labelledby="t-seguranca">
        <div className="secao-titulo">
          <span className="secao-icone"><Icone nome="escudo" /></span>
          <div>
            <h2 id="t-seguranca">Seus dados</h2>
            <p className="nota">
              O painel só mostra informações: nada do que você faz aqui muda a máquina. Cada login vê apenas os
              estacionamentos liberados para ele, e nenhum dado de cartão é guardado (só a forma de pagamento).
            </p>
          </div>
        </div>
      </section>
    </main>
  )
}
