import { haQuantoTempo } from '../lib/formatar'
import type { Terminal } from '../lib/tipos'

/** Máquina que falou com o servidor nos últimos 15 min conta como conectada. */
export const CONECTADA_MS = 15 * 60_000

/** Selo de situação da máquina. [agora] = hora da leitura, para não mudar sozinho entre leituras. */
export function statusDoTerminal(t: Terminal, agora: Date): { texto: string; classe: string } {
  if (!t.ativo) return { texto: 'Desativada', classe: 'selo-erro' }
  if (!t.ultimo_contato_em) return { texto: 'Nunca conectou', classe: 'selo-atencao' }
  if (agora.getTime() - new Date(t.ultimo_contato_em).getTime() <= CONECTADA_MS) return { texto: 'Conectada', classe: 'selo-ok' }
  return { texto: `Sem contato ${haQuantoTempo(t.ultimo_contato_em, agora)}`, classe: 'selo-atencao' }
}
