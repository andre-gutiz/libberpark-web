// Leituras do banco usadas por mais de uma tela.
import { supabase } from './supabase'
import type { Terminal } from './tipos'

/** Máquinas do estabelecimento (nunca pede a chave: o banco nem deixa). */
export async function buscarTerminais(estabelecimentoId: string): Promise<Terminal[]> {
  const { data, error } = await supabase
    .from('terminais')
    .select('id, serial, apelido, ambiente, versao_app, ultimo_contato_em, ativo, criado_em')
    .eq('estabelecimento_id', estabelecimentoId)
    .order('serial')
  if (error) throw error
  return data as Terminal[]
}

/** Último contato de qualquer máquina: até quando o painel tem dados. */
export function ultimoContato(terminais: Terminal[]): string | undefined {
  return terminais
    .map((t) => t.ultimo_contato_em)
    .filter((x): x is string => !!x)
    .sort()
    .at(-1)
}
