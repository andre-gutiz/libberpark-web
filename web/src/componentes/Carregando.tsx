// Telas de carregamento: em vez de "Carregando…", o formato do que vai aparecer (esqueleto).

/** Tela inteira, enquanto o login é conferido. */
export function TelaCarregando({ texto = 'Abrindo o painel…' }: { texto?: string }) {
  return (
    <div className="tela-carregando" role="status" aria-live="polite">
      <img src="/logo.png" alt="" width="64" height="64" className="tela-carregando-logo" />
      <div className="tela-carregando-barra"><span /></div>
      <span className="tela-carregando-texto">{texto}</span>
    </div>
  )
}

/** Barrinha fina no topo da tela enquanto os dados são atualizados. */
export function BarraProgresso({ ativa }: { ativa: boolean }) {
  return <div className={`barra-progresso${ativa ? ' ativa' : ''}`} aria-hidden="true"><span /></div>
}

/** Ícone girando, para botões ("Atualizando…"). */
export function Rodinha() {
  return (
    <svg className="rodinha" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

function Osso({ largura = '100%', altura = 14, raio, className }: { largura?: number | string; altura?: number | string; raio?: number; className?: string }) {
  return <span className={`osso ${className ?? ''}`} style={{ width: largura, height: altura, borderRadius: raio }} />
}

/** Rótulo lido por leitores de tela no lugar do esqueleto. */
function Lendo({ texto }: { texto: string }) {
  return <span className="so-leitor">{texto}</span>
}

/** Formato da Visão geral / Relatórios: faturamento, formas, indicadores e gráfico. */
export function EsqueletoResumo() {
  return (
    <div className="esqueleto" role="status" aria-busy="true">
      <Lendo texto="Carregando os números…" />
      <div className="topo-grade">
        <div className="bloco-faturamento">
          <Osso largura={110} altura={14} className="osso-escuro" />
          <Osso largura="70%" altura={44} raio={12} className="osso-escuro osso-espaco" />
          <Osso largura="55%" altura={14} className="osso-escuro" />
        </div>
        <div className="cartao">
          <Osso largura={160} altura={18} />
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ marginTop: 18 }}>
              <Osso largura="100%" altura={14} />
              <Osso largura="100%" altura={8} raio={99} className="osso-espaco-p" />
            </div>
          ))}
        </div>
      </div>
      <div className="grade-indicadores">
        {[0, 1, 2, 3].map((i) => (
          <div className="indicador" key={i}>
            <Osso largura="60%" altura={12} />
            <Osso largura="45%" altura={26} raio={8} className="osso-espaco-p" />
          </div>
        ))}
      </div>
      <div className="cartao">
        <Osso largura={180} altura={18} />
        <div className="osso-grafico">
          {[35, 55, 40, 70, 90, 65, 80, 50, 30, 45, 60, 25].map((h, i) => <span key={i} className="osso" style={{ height: `${h}%` }} />)}
        </div>
      </div>
    </div>
  )
}

/** Formato de uma tabela (Pátio, Movimentações). */
export function EsqueletoTabela({ linhas = 8, colunas = 6 }: { linhas?: number; colunas?: number }) {
  return (
    <div className="esqueleto esqueleto-tabela" role="status" aria-busy="true">
      <Lendo texto="Carregando a lista…" />
      {Array.from({ length: linhas }, (_, l) => (
        <div className="esqueleto-linha" key={l}>
          {Array.from({ length: colunas }, (_, c) => (
            <Osso key={c} largura={c === 0 ? '60%' : `${50 + ((l * 7 + c * 13) % 40)}%`} altura={14} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Formato dos indicadores (Pátio). */
export function EsqueletoIndicadores() {
  return (
    <div className="grade-indicadores" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <div className="indicador" key={i}>
          <Osso largura="50%" altura={12} />
          <Osso largura="35%" altura={26} raio={8} className="osso-espaco-p" />
        </div>
      ))}
    </div>
  )
}

/** Formato dos cartões de máquina (Terminais). */
export function EsqueletoCartoes({ quantidade = 2 }: { quantidade?: number }) {
  return (
    <div className="grade-terminais esqueleto" role="status" aria-busy="true">
      <Lendo texto="Carregando as máquinas…" />
      {Array.from({ length: quantidade }, (_, i) => (
        <div className="cartao" key={i}>
          <div className="barra-acoes">
            <Osso largura={140} altura={18} />
            <Osso largura={90} altura={24} raio={99} />
          </div>
          {[0, 1, 2, 3].map((l) => (
            <div key={l} className="esqueleto-ficha">
              <Osso largura={110} altura={13} />
              <Osso largura={`${45 + l * 10}%`} altura={13} />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
