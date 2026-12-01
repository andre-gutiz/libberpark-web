// Tema do painel escolhido pela pessoa. Fica só neste navegador (não vai para o servidor).

export type Tema = 'auto' | 'claro' | 'escuro'

const CHAVE = 'libberpark.tema'

export function lerTema(): Tema {
  try {
    const t = localStorage.getItem(CHAVE)
    return t === 'claro' || t === 'escuro' ? t : 'auto'
  } catch {
    return 'auto'
  }
}

/** Aplica na página: "auto" segue o sistema (claro de dia, escuro se o aparelho estiver no escuro). */
export function aplicarTema(tema: Tema) {
  const raiz = document.documentElement
  if (tema === 'auto') raiz.removeAttribute('data-theme')
  else raiz.setAttribute('data-theme', tema === 'escuro' ? 'dark' : 'light')
}

export function gravarTema(tema: Tema) {
  try {
    if (tema === 'auto') localStorage.removeItem(CHAVE)
    else localStorage.setItem(CHAVE, tema)
  } catch { /* sem armazenamento: vale só até fechar a página */ }
  aplicarTema(tema)
}
