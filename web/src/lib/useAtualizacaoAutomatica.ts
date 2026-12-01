import { useEffect } from 'react'

/** Chama [carregar] agora, a cada [intervaloMs] e sempre que a aba volta a ficar visível. */
export function useAtualizacaoAutomatica(carregar: () => void, intervaloMs = 60_000) {
  useEffect(() => {
    carregar()
    const relogio = setInterval(carregar, intervaloMs)
    const aoVoltar = () => { if (document.visibilityState === 'visible') carregar() }
    document.addEventListener('visibilitychange', aoVoltar)
    return () => { clearInterval(relogio); document.removeEventListener('visibilitychange', aoVoltar) }
  }, [carregar, intervaloMs])
}
