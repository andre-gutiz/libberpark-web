// Planilhas CSV para abrir no Excel em português:
// separador ";" (a vírgula é o separador decimal), acentos em UTF-8 com BOM.

/** Centavos → "1234,50" (sem "R$", para o Excel somar). */
export function reaisCsv(centavos: number | null | undefined): string {
  if (centavos == null) return ''
  const neg = centavos < 0
  const abs = Math.abs(Math.trunc(centavos))
  return `${neg ? '-' : ''}${Math.floor(abs / 100)},${(abs % 100).toString().padStart(2, '0')}`
}

function celula(v: string | number | null | undefined): string {
  const t = v == null ? '' : String(v)
  return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}

export function montarCsv(linhas: (string | number | null | undefined)[][]): string {
  return '﻿' + linhas.map((l) => l.map(celula).join(';')).join('\r\n') + '\r\n'
}

/** Faz o navegador baixar o texto como arquivo. */
export function baixarArquivo(nome: string, conteudo: string) {
  const blob = new Blob([conteudo], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
