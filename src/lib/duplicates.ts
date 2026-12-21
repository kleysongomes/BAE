import { normalize, phoneKey } from './format'
import type { Member } from './types'

/**
 * Possível duplicado: um cadastro de balcão (sem conta) e uma conta do site
 * que parecem ser a mesma pessoa. Só esse par pode ser unido (o histórico do
 * balcão vai para a conta do site).
 */
export interface DuplicatePair {
  walkIn: Member
  account: Member
  reasons: DuplicateReason[]
}

export type DuplicateReason = 'telefone' | 'nome' | 'email'

export const REASON_LABEL: Record<DuplicateReason, string> = {
  telefone: 'mesmo telefone',
  nome: 'nome parecido',
  email: 'mesmo e-mail',
}

const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e'])
const tokens = (name: string) => normalize(name).split(' ').filter((t) => t && !STOP.has(t))

/** Nomes parecidos: iguais, ou mesmo primeiro e último nome (ignorando "de", "da"...). */
export function similarNames(a: string, b: string): boolean {
  const x = tokens(a)
  const y = tokens(b)
  if (!x.length || !y.length) return false
  if (x.join(' ') === y.join(' ')) return true
  if (x.length < 2 || y.length < 2) return false
  return x[0] === y[0] && x[x.length - 1] === y[y.length - 1]
}

export function findDuplicates(members: Member[]): DuplicatePair[] {
  const walkIns = members.filter((m) => !m.uid)
  const accounts = members.filter((m) => !!m.uid)
  const out: DuplicatePair[] = []
  const accKeys = accounts.map((a) => ({ a, phone: phoneKey(a.phone) ?? phoneKey(a.loginPhone), email: a.email?.trim().toLowerCase() || null }))
  for (const w of walkIns) {
    const wPhone = phoneKey(w.phone)
    const wEmail = w.email?.trim().toLowerCase() || null
    const ignore = new Set(w.notDuplicateOf ?? [])
    for (const { a, phone, email } of accKeys) {
      if (ignore.has(a.id)) continue
      const reasons: DuplicateReason[] = []
      if (wPhone && phone && (wPhone === phone || wPhone.slice(-8) === phone.slice(-8))) reasons.push('telefone')
      if (wEmail && email && wEmail === email) reasons.push('email')
      if (similarNames(w.name, a.name)) reasons.push('nome')
      if (reasons.length) out.push({ walkIn: w, account: a, reasons })
    }
  }
  // Mais fortes primeiro (telefone/e-mail antes de só nome)
  const weight = (p: DuplicatePair) => p.reasons.reduce((s, r) => s + (r === 'nome' ? 1 : 3), 0)
  return out.sort((p, q) => weight(q) - weight(p) || p.account.name.localeCompare(q.account.name))
}
