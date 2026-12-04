// Campo de dinheiro: o que a pessoa digita ("12", "12,5", "12,50", "1.234,50") <-> centavos.

/** "12,50" -> 1250. Null se não for um valor válido. */
export function lerReais(texto: string): number | null {
  const t = texto.trim().replace(/^R\$\s*/i, '').replace(/\./g, '')
  if (!/^\d{1,7}(,\d{0,2})?$/.test(t)) return null
  const [inteiro, frac = ''] = t.split(',')
  return Number(inteiro) * 100 + Number(frac.padEnd(2, '0'))
}

/** 1250 -> "12,50" (sem "R$", para preencher o campo). */
export function textoReais(centavos: number): string {
  return `${Math.floor(centavos / 100)},${String(centavos % 100).padStart(2, '0')}`
}
