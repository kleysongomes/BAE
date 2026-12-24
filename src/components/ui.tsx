import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, X } from 'lucide-react'
import { displayTitle, initials } from '../lib/format'
import { avatarUrl } from '../lib/avatars'
import type { CopyStatus, LoanStatus, Acervo } from '../lib/types'
import { COPY_STATUS_LABEL, LOAN_STATUS_LABEL } from '../lib/types'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

type Variant = 'primary' | 'gold' | 'outline' | 'ghost' | 'danger' | 'success'
type Size = 'sm' | 'md' | 'lg'

const variants: Record<Variant, string> = {
  primary: 'bg-brand-500 text-white hover:bg-brand-600 shadow-sm',
  gold: 'bg-gold-400 text-brand-900 hover:bg-gold-300 shadow-sm',
  outline: 'border border-pearl-300 bg-white text-slate-700 hover:bg-pearl-50 hover:border-brand-300',
  ghost: 'text-slate-600 hover:bg-pearl-100',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm',
}
const sizes: Record<Size, string> = {
  sm: 'px-2.5 py-1.5 text-xs gap-1.5',
  md: 'px-4 py-2 text-sm gap-2',
  lg: 'px-5 py-3 text-base gap-2',
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading,
  icon,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean; icon?: ReactNode }) {
  return (
    <button
      className={cx(
        'inline-flex items-center justify-center rounded-lg font-medium whitespace-nowrap transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        sizes[size],
        className,
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  )
}

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('card', className)}>{children}</div>
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight md:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Spinner({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
      <Loader2 className="size-5 animate-spin text-brand-400" />
      {label}
    </div>
  )
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon && <div className="mb-3 rounded-full bg-pearl-100 p-4 text-brand-400">{icon}</div>}
      <p className="font-medium text-slate-700">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm text-slate-500">{children}</div>}
    </div>
  )
}

const tones = {
  slate: 'bg-slate-100 text-slate-700 ring-slate-200',
  blue: 'bg-brand-50 text-brand-700 ring-brand-100',
  gold: 'bg-gold-50 text-gold-700 ring-gold-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  purple: 'bg-violet-50 text-violet-700 ring-violet-200',
}
export type Tone = keyof typeof tones

export function Badge({ tone = 'slate', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', tones[tone], className)}>
      {children}
    </span>
  )
}

const copyTone: Record<CopyStatus, Tone> = {
  disponivel: 'green',
  reservado: 'purple',
  emprestado: 'blue',
  manutencao: 'amber',
  extraviado: 'red',
  baixado: 'slate',
}
export function CopyStatusBadge({ status }: { status: CopyStatus }) {
  return <Badge tone={copyTone[status]}>{COPY_STATUS_LABEL[status]}</Badge>
}

const loanTone: Record<LoanStatus, Tone> = {
  solicitado: 'gold',
  separado: 'purple',
  emprestado: 'blue',
  devolvido: 'green',
  cancelado: 'slate',
  recusado: 'red',
}
export function LoanStatusBadge({ status, overdue }: { status: LoanStatus; overdue?: boolean }) {
  if (overdue) return <Badge tone="red">Em atraso</Badge>
  return <Badge tone={loanTone[status]}>{LOAN_STATUS_LABEL[status]}</Badge>
}

export function AcervoBadge({ acervo }: { acervo: Acervo | null | undefined }) {
  if (!acervo) return null
  return acervo === 'antigo' ? (
    <Badge tone="amber" className="font-semibold">Acervo antigo</Badge>
  ) : (
    <Badge tone="blue" className="font-semibold">Acervo novo</Badge>
  )
}

export function CodeTag({ code, legacy }: { code: string | null | undefined; legacy?: boolean }) {
  if (!code) return <span className="text-xs text-slate-400 italic">sem código</span>
  return (
    <span
      className={cx(
        'inline-block rounded-md px-1.5 py-0.5 font-mono text-xs font-semibold tracking-wide',
        legacy ? 'bg-amber-100 text-amber-900' : 'bg-brand-100 text-brand-800',
      )}
      title={legacy ? 'Código legado (acervo antigo)' : 'Código do sistema (acervo novo)'}
    >
      {code}
    </span>
  )
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])
  if (!open) return null
  const w = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[size]
  return createPortal(
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-brand-900/40 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        className={cx('flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl', w)}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between gap-4 border-b border-pearl-200 px-5 py-4">
          <h2 className="font-serif text-xl font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-pearl-100 hover:text-slate-600" aria-label="Fechar">
            <X className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-pearl-200 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function StatCard({
  label,
  value,
  icon,
  tone = 'blue',
  hint,
  onClick,
}: {
  label: string
  value: ReactNode
  icon: ReactNode
  tone?: 'blue' | 'gold' | 'red' | 'green' | 'purple'
  hint?: ReactNode
  onClick?: () => void
}) {
  const t = {
    blue: 'bg-brand-50 text-brand-500',
    gold: 'bg-gold-50 text-gold-500',
    red: 'bg-red-50 text-red-500',
    green: 'bg-emerald-50 text-emerald-600',
    purple: 'bg-violet-50 text-violet-600',
  }[tone]
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="card flex flex-col items-start gap-2 p-4 text-left transition enabled:hover:-translate-y-0.5 enabled:hover:shadow-md disabled:cursor-default sm:flex-row sm:gap-4 sm:p-5"
    >
      <div className={cx('rounded-xl p-2 sm:p-3', t)}>{icon}</div>
      <div className="min-w-0">
        <div className="text-[0.68rem] font-semibold tracking-wide text-slate-500 uppercase sm:text-xs">{label}</div>
        <div className="mt-0.5 text-xl font-bold whitespace-nowrap text-brand-800 sm:text-2xl">{value}</div>
        {hint && <div className="mt-0.5 text-xs text-slate-500">{hint}</div>}
      </div>
    </button>
  )
}

/**
 * Capa do livro. Sem foto, mostra um marcador neutro com o símbolo da BAE e "Sem imagem";
 * o título é exibido fora da capa, por quem a usa (texto legível em qualquer tamanho).
 */
export function BookCover({ title, url, className }: { title: string; author?: string; url?: string; className?: string }) {
  // Guarda qual URL falhou: se a capa mudar, tenta de novo
  const [failed, setFailed] = useState<string | null>(null)
  if (url && failed !== url) {
    return <img src={url} alt={`Capa de ${displayTitle(title)}`} className={cx('aspect-[2/3] rounded-md bg-pearl-100 object-cover shadow', className)} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(url)} />
  }
  return (
    <div
      className={cx(
        '@container relative flex aspect-[2/3] flex-col items-center justify-center overflow-hidden rounded-md bg-gradient-to-b from-white to-pearl-100 shadow-sm ring-1 ring-pearl-200',
        className,
      )}
      title={displayTitle(title)}
      role="img"
      aria-label={`${displayTitle(title)} (sem imagem de capa)`}
    >
      <div className="absolute inset-y-0 left-0 w-[4%] bg-brand-500/80" />
      <img src="/logo-simbolo.png" alt="" className="w-[58%] opacity-75" loading="lazy" />
      <span className="mt-[6cqw] text-[9cqw] leading-none @max-[7rem]:hidden font-semibold tracking-[0.12em] text-slate-400 uppercase">Sem imagem</span>
    </div>
  )
}

export function Avatar({ name, avatar, className }: { name: string; avatar?: string | null; className?: string }) {
  const url = avatarUrl(avatar)
  if (url) {
    return <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" className={cx('size-9 shrink-0 rounded-full bg-brand-50 object-cover ring-1 ring-pearl-200', className)} />
  }
  return (
    <div className={cx('flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700', className)}>
      {initials(name) || '?'}
    </div>
  )
}

export function Tabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T
  onChange: (v: T) => void
  items: { value: T; label: ReactNode; count?: number }[]
}) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-xl bg-pearl-100 p-1">
      {items.map((it) => (
        <button
          key={it.value}
          onClick={() => onChange(it.value)}
          className={cx(
            'flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition',
            value === it.value ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-700',
          )}
        >
          {it.label}
          {it.count !== undefined && (
            <span className={cx('rounded-full px-1.5 text-xs', value === it.value ? 'bg-brand-100 text-brand-700' : 'bg-pearl-200 text-slate-600')}>
              {it.count}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}

export function Alert({ tone = 'blue', children, icon }: { tone?: 'blue' | 'red' | 'gold' | 'green'; children: ReactNode; icon?: ReactNode }) {
  const t = {
    blue: 'bg-brand-50 text-brand-800 border-brand-100',
    red: 'bg-red-50 text-red-800 border-red-200',
    gold: 'bg-gold-50 text-gold-700 border-gold-200',
    green: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  }[tone]
  return (
    <div className={cx('flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm', t)}>
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

/** Conteúdo que só aparece na impressão (window.print()). */
export function PrintPortal({ children }: { children: ReactNode }) {
  return createPortal(<div className="print-only">{children}</div>, document.body)
}

/** Fatia uma lista para a página atual (páginas começam em 1). */
export function paginate<T>(items: T[], page: number, pageSize: number) {
  const pages = Math.max(1, Math.ceil(items.length / pageSize))
  const current = Math.min(Math.max(1, page), pages)
  const start = (current - 1) * pageSize
  return {
    items: items.slice(start, start + pageSize),
    page: current,
    pages,
    total: items.length,
    from: items.length ? start + 1 : 0,
    to: Math.min(start + pageSize, items.length),
  }
}

/** Números de página com reticências: 1 … 4 5 6 … 15 */
function pageNumbers(page: number, pages: number): (number | '…')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  const set = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages))
  const sorted = [...set].sort((a, b) => a - b)
  const out: (number | '…')[] = []
  sorted.forEach((n, i) => {
    if (i && n - sorted[i - 1] > 1) out.push('…')
    out.push(n)
  })
  return out
}

export function Pagination({ page, pages, total, from, to, onChange, noun = 'itens' }: {
  page: number
  pages: number
  total: number
  from: number
  to: number
  onChange: (page: number) => void
  noun?: string
}) {
  if (total === 0) return null
  return (
    <nav className="no-print flex flex-col items-center justify-between gap-3 py-4 sm:flex-row" aria-label="Paginação">
      <p className="text-sm text-slate-500">
        Mostrando <strong className="text-slate-700">{from}–{to}</strong> de <strong className="text-slate-700">{total}</strong> {noun}
      </p>
      {pages > 1 && (
        <div className="flex items-center gap-1">
          <button
            onClick={() => onChange(page - 1)}
            disabled={page <= 1}
            className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-pearl-100 disabled:opacity-40"
          >
            ‹ Anterior
          </button>
          {pageNumbers(page, pages).map((n, i) =>
            n === '…' ? (
              <span key={`e${i}`} className="px-1 text-slate-400">…</span>
            ) : (
              <button
                key={n}
                onClick={() => onChange(n)}
                aria-current={n === page ? 'page' : undefined}
                className={cx(
                  'hidden min-w-9 rounded-lg px-2 py-1.5 text-sm font-medium transition sm:block',
                  n === page ? 'bg-brand-500 text-white shadow-sm' : 'text-slate-600 hover:bg-pearl-100',
                )}
              >
                {n}
              </button>
            ),
          )}
          <span className="px-2 text-sm text-slate-600 sm:hidden">{page} / {pages}</span>
          <button
            onClick={() => onChange(page + 1)}
            disabled={page >= pages}
            className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-pearl-100 disabled:opacity-40"
          >
            Próxima ›
          </button>
        </div>
      )}
    </nav>
  )
}
