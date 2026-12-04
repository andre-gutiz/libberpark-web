// Leituras do banco usadas por mais de uma tela.
import { supabase } from './supabase'
import type { Terminal } from './tipos'

/**
 * Máquinas do estabelecimento (nunca pede a chave: o banco nem deixa).
 * A máquina virtual "Site" (de quem não tem A960) fica de fora, a não ser que [incluirVirtual].
 */
export async function buscarTerminais(estabelecimentoId: string, incluirVirtual = false): Promise<Terminal[]> {
  const { data, error } = await supabase
    .from('terminais')
    .select('id, serial, apelido, ambiente, versao_app, ultimo_contato_em, ativo, criado_em, virtual')
    .eq('estabelecimento_id', estabelecimentoId)
    .order('serial')
  if (error) throw error
  const lista = data as Terminal[]
  return incluirVirtual ? lista : lista.filter((t) => !t.virtual)
}

/** Último contato de qualquer máquina: até quando o painel tem dados. */
export function ultimoContato(terminais: Terminal[]): string | undefined {
  return terminais
    .map((t) => t.ultimo_contato_em)
    .filter((x): x is string => !!x)
    .sort()
    .at(-1)
}
