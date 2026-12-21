import type { Acervo } from './types'

/**
 * Códigos de exemplar.
 *
 * - Acervo NOVO: código alfanumérico gerado pelo sistema, no formato PREFIXO + número
 *   com zeros à esquerda (ex.: BAE00042). Impresso como código de barras CODE128.
 * - Acervo ANTIGO: código legado já colado/anotado no livro (ex.: 423). É aceito como
 *   está, para que o leitor de código de barras e a busca funcionem com as etiquetas antigas.
 *
 * Ambos vivem no mesmo registro (`codes/{CODIGO}`), então nunca há dois exemplares com o
 * mesmo código, seja ele novo ou legado.
 */

/** Padroniza o que veio do leitor de código de barras ou da digitação. */
export function normalizeCode(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return ''
  let s = String(raw).trim().toUpperCase()
  // Planilhas costumam transformar 423 em 423.0
  if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, '')
  // Remove espaços e caracteres que não fazem sentido num código
  // (o código vira id de documento no Firestore, então "/" não é permitido)
  s = s.replace(/\s+/g, '').replace(/\//g, '-').replace(/[^A-Z0-9\-.]/g, '')
  if (s === '.' || s === '..') return ''
  return s
}

export function formatNewCode(prefix: string, seq: number, digits: number): string {
  return `${prefix.toUpperCase()}${String(seq).padStart(digits, '0')}`
}

export function isNewCodeFormat(code: string, prefix: string): boolean {
  const p = prefix.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return new RegExp(`^${p}\\d{3,}$`).test(normalizeCode(code))
}

/** Adivinha o acervo pelo formato do código (usado na busca e na importação). */
export function guessAcervo(code: string, prefix: string): Acervo {
  return isNewCodeFormat(code, prefix) ? 'novo' : 'antigo'
}

/** Código exibido/etiquetado do exemplar: o novo, se houver; senão o legado. */
export function primaryCode(copy: { code: string | null; legacyCode: string | null }): string {
  return copy.code || copy.legacyCode || ''
}
