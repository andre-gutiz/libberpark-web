import { useCallback, useState } from 'react'
import { dataHoraEmSaoPaulo, diaEmSaoPaulo } from '../lib/formatar'
import { buscarTerminais, ultimoContato } from '../lib/dados'
import { diaCurto } from '../lib/periodo'
import type { Terminal } from '../lib/tipos'
import { useEstabelecimento } from '../componentes/Painel'
import { CabecalhoPagina } from '../componentes/CabecalhoPagina'
import { statusDoTerminal } from '../componentes/StatusTerminal'
import { useAtualizacaoAutomatica } from '../lib/useAtualizacaoAutomatica'
import { AvisoDeFalha } from '../componentes/AvisoDeFalha'
import { IconeAviso } from '../componentes/Aviso'
import { EsqueletoCartoes } from '../componentes/Carregando'

export function Terminais() {
  const estab = useEstabelecimento()
  const [terminais, setTerminais] = useState<Terminal[] | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [lidoEm, setLidoEm] = useState<Date | null>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      setTerminais(await buscarTerminais(estab.id))
      setLidoEm(new Date())
      setErro(null)
    } catch {
      setErro('Não foi possível carregar as máquinas.')
    } finally {
      setCarregando(false)
    }
  }, [estab.id])

  useAtualizacaoAutomatica(carregar)

  return (
    <main className="conteudo">
      <CabecalhoPagina
        titulo="Terminais"
        sub="Máquinas que enviam dados para este painel"
        ultimoContato={terminais ? ultimoContato(terminais) : undefined}
        lidoEm={lidoEm}
        carregando={carregando}
        aoAtualizar={carregar}
      />

      <AvisoDeFalha erro={erro} temDados={!!terminais} lidoEm={lidoEm} carregando={carregando} aoTentar={carregar} />

      {!terminais || !lidoEm ? (
        !erro && <EsqueletoCartoes />
      ) : terminais.length === 0 ? (
        <div className="cartao vazio">
          <span className="vazio-icone"><IconeAviso tipo="info" /></span>
          <p>Nenhuma máquina cadastrada. Fale com a LibberPay para conectar a sua.</p>
        </div>
      ) : (
        <div className="grade-terminais">
          {terminais.map((t) => {
            const selo = statusDoTerminal(t, lidoEm)
            return (
              <section className="cartao" key={t.id} aria-label={t.apelido ?? t.serial}>
                <div className="barra-acoes" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <h2>{t.apelido ?? t.serial}</h2>
                    {t.apelido && <p className="nota">Serial {t.serial}</p>}
                  </div>
                  <span className={`selo ${selo.classe}`}>{selo.texto}</span>
                </div>
                <dl className="ficha">
                  <dt>Último contato</dt>
                  <dd>{t.ultimo_contato_em ? dataHoraEmSaoPaulo(t.ultimo_contato_em) : 'Ainda não enviou dados'}</dd>
                  <dt>Versão do app</dt>
                  <dd>{t.versao_app ?? '—'}</dd>
                  <dt>Ambiente</dt>
                  <dd>
                    {t.ambiente === 'prod'
                      ? 'Produção'
                      : <span className="selo selo-atencao">Teste (homologação)</span>}
                  </dd>
                  {!t.apelido && <><dt>Serial</dt><dd>{t.serial}</dd></>}
                  {t.criado_em && <><dt>Cadastrada em</dt><dd>{diaCurto(diaEmSaoPaulo(new Date(t.criado_em)))}</dd></>}
                </dl>
              </section>
            )
          })}
        </div>
      )}

      <p className="nota">
        "Conectada" = a máquina enviou dados nos últimos 15 minutos. Sem internet, a máquina continua funcionando
        e envia tudo quando a conexão voltar. Para cadastrar ou desativar uma máquina, fale com a LibberPay.
      </p>
    </main>
  )
}
