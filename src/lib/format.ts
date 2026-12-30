import { Timestamp } from 'firebase/firestore'
import type { Loan, MemberStatus } from './types'

const DAY = 24 * 60 * 60 * 1000

export type DateLike = Timestamp | Date | null | undefined

export function toDate(d: DateLike): Date | null {
  if (!d) return null
  if (d instanceof Date) return d
  return d.toDate()
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function addDays(d: Date, days: number): Date {
  const r = new Date(d)
  r.setDate(r.getDate() + days)
  return r
}

/** Fim do dia (23:59:59) — prazos valem até o final do dia indicado. */
export function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59)
}

/** Diferença em dias corridos entre datas (ignorando horário). */
export function daysBetween(from: Date, to: Date): number {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY)
}

const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
const dateShortFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' })
const dateTimeFmt = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const moneyFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export const fmtDate = (d: DateLike) => {
  const x = toDate(d)
  return x ? dateFmt.format(x) : '—'
}
export const fmtDateShort = (d: DateLike) => {
  const x = toDate(d)
  return x ? dateShortFmt.format(x).replace('.', '') : '—'
}
export const fmtDateTime = (d: DateLike) => {
  const x = toDate(d)
  return x ? dateTimeFmt.format(x) : '—'
}
export const fmtMoney = (v: number) => moneyFmt.format(v || 0)

/** Dias de atraso de um empréstimo (até hoje, ou até a devolução). */
export function lateDays(loan: Pick<Loan, 'dueDate' | 'returnedAt' | 'status'>, now = new Date()): number {
  const due = toDate(loan.dueDate)
  if (!due) return 0
  if (loan.status !== 'emprestado' && loan.status !== 'devolvido') return 0
  const end = loan.status === 'devolvido' ? toDate(loan.returnedAt) ?? now : now
  return Math.max(0, daysBetween(due, end))
}

/** Multa: valor congelado na devolução; para empréstimos em aberto, calcula ao vivo. */
export function loanFine(loan: Loan, now = new Date()): number {
  if (loan.status === 'devolvido') return loan.fineAmount || 0
  if (loan.status !== 'emprestado') return 0
  return round2(lateDays(loan, now) * (loan.finePerDay || 0))
}

export function isOverdue(loan: Loan, now = new Date()): boolean {
  return loan.status === 'emprestado' && lateDays(loan, now) > 0
}

/** Multa pendente (não paga) de um empréstimo. */
export function pendingFine(loan: Loan, now = new Date()): number {
  if (loan.finePaid) return 0
  return loanFine(loan, now)
}

/**
 * Pendências que impedem um novo empréstimo: livro em atraso ou multa não paga.
 * Devolve o texto para mostrar na tela ("1 livro em atraso e ..."), ou '' se estiver tudo certo.
 */
export function loanPendency(loans: Loan[], now = new Date()): string {
  const overdue = loans.filter((l) => isOverdue(l, now)).length
  const fines = round2(loans.reduce((s, l) => s + pendingFine(l, now), 0))
  return [
    overdue > 0 && `${overdue} ${overdue === 1 ? 'livro' : 'livros'} em atraso`,
    fines > 0 && `multa pendente de ${fmtMoney(fines)}`,
  ].filter(Boolean).join(' e ')
}

/** Livros que contam no limite do leitor: com ele ou separados para retirada. */
export function heldLoans(loans: Loan[]): Loan[] {
  return loans.filter((l) => l.status === 'emprestado' || l.status === 'separado')
}

/**
 * Motivo pelo qual a equipe não pode emprestar ao leitor: cadastro bloqueado, pendências ou,
 * se `maxLoans` for informado, limite de livros atingido. Devolve '' se puder emprestar.
 */
export function borrowBlock(memberStatus: MemberStatus | undefined, loans: Loan[], maxLoans = Infinity, now = new Date()): string {
  return [
    memberStatus === 'bloqueado' && 'cadastro bloqueado',
    loanPendency(loans, now),
    heldLoans(loans).length >= maxLoans && `limite de ${maxLoans} livros atingido`,
  ].filter(Boolean).join('; ')
}

/** "multa de R$ 2,50 paga na renovação", ou '' se o livro não foi renovado com atraso. */
export function renewalFineText(loan: Loan): string {
  const r = loan.renewalFine
  return r ? `multa de ${fmtMoney(r.amount)} ${r.paid ? 'paga' : 'perdoada'} na renovação` : ''
}

export const round2 = (v: number) => Math.round(v * 100) / 100

/** Normaliza texto para busca: minúsculas, sem acentos, espaços simples. */
export function normalize(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Verifica se todos os termos da busca aparecem no texto. */
export function matches(haystack: string, query: string): boolean {
  const q = normalize(query)
  if (!q) return true
  const h = normalize(haystack)
  return q.split(' ').every((t) => h.includes(t))
}

export function cleanName(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

export function onlyDigits(s: string): string {
  return (s ?? '').replace(/\D+/g, '')
}

/**
 * Telefone brasileiro normalizado: só dígitos, DDD + número (10 ou 11 dígitos), sem o 55.
 * Retorna null se não parecer um telefone válido.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  let d = onlyDigits(raw ?? '')
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2)
  // Celular antigo sem o 9 da frente (DDD + 8 dígitos começando com 6–9): acrescenta o 9.
  // Assim "(84) 9000-0001" e "(84) 9 9000-0001" são o mesmo número.
  if (d.length === 10 && /[6-9]/.test(d[2])) d = d.slice(0, 2) + '9' + d.slice(2)
  if (d.length === 10 || d.length === 11) return d
  return null
}

/**
 * Chave para comparar telefones de cadastros diferentes: DDD + últimos 8 dígitos
 * (ignora +55, máscara e o 9 da frente). Sem DDD, usa só os 8 últimos dígitos.
 */
export function phoneKey(raw: string | null | undefined): string | null {
  const n = normalizePhone(raw)
  if (n) return n.slice(0, 2) + n.slice(-8)
  const d = onlyDigits(raw ?? '')
  return d.length >= 8 ? d.slice(-8) : null
}

/** Domínio interno do login por telefone (não é um e-mail real; nada é enviado para ele). */
export const PHONE_LOGIN_DOMAIN = 'telefone.bae'
export const phoneLoginEmail = (digits: string) => `${digits}@${PHONE_LOGIN_DOMAIN}`
export const isPhoneLogin = (authEmail: string | null | undefined) => !!authEmail?.endsWith('@' + PHONE_LOGIN_DOMAIN)

export function fmtPhone(s: string | null | undefined): string {
  const d = normalizePhone(s) ?? onlyDigits(s ?? '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return s ?? ''
}

/** Link do WhatsApp com mensagem pronta (DDI 55 se faltar). */
export function whatsappLink(phone: string, text: string): string | null {
  let d = normalizePhone(phone) ?? onlyDigits(phone)
  if (d.length < 10) return null
  if (!d.startsWith('55')) d = '55' + d
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`
}

export function initials(name: string | null | undefined): string {
  const parts = cleanName(name ?? '').split(' ').filter((p) => p.length > 2 || /^[A-Z]/.test(p))
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

/** Títulos importados como "Grande Conflito, O" → "O Grande Conflito". */
export function displayTitle(t: string): string {
  const m = t.match(/^(.*),\s*(O|A|Os|As|Um|Uma)$/i)
  return m ? `${m[2]} ${m[1]}` : t
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

export function relativeDue(due: DateLike, now = new Date()): string {
  const d = toDate(due)
  if (!d) return ''
  const diff = daysBetween(now, d)
  if (diff === 0) return 'vence hoje'
  if (diff === 1) return 'vence amanhã'
  if (diff > 1) return `faltam ${diff} dias`
  if (diff === -1) return '1 dia de atraso'
  return `${-diff} dias de atraso`
}
