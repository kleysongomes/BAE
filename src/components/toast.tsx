import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react'
import { cx } from './ui'

type Kind = 'success' | 'error' | 'info'
interface Toast {
  id: number
  kind: Kind
  message: ReactNode
}

const ToastContext = createContext<(kind: Kind, message: ReactNode) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const push = useCallback((kind: Kind, message: ReactNode) => {
    const id = Date.now() + Math.random()
    setItems((s) => [...s, { id, kind, message }])
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), kind === 'error' ? 7000 : 4000)
  }, [])
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="no-print pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 sm:right-4 sm:left-auto sm:items-end">
        {items.map((t) => (
          <div
            key={t.id}
            className={cx(
              'pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-xl border px-4 py-3 text-sm shadow-lg',
              t.kind === 'success' && 'border-emerald-200 bg-emerald-50 text-emerald-900',
              t.kind === 'error' && 'border-red-200 bg-red-50 text-red-900',
              t.kind === 'info' && 'border-brand-100 bg-white text-slate-800',
            )}
          >
            {t.kind === 'success' && <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />}
            {t.kind === 'error' && <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" />}
            {t.kind === 'info' && <Info className="mt-0.5 size-4 shrink-0 text-brand-500" />}
            <div className="flex-1">{t.message}</div>
            <button onClick={() => setItems((s) => s.filter((x) => x.id !== t.id))} className="opacity-50 hover:opacity-100">
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const push = useContext(ToastContext)
  return {
    success: (m: ReactNode) => push('success', m),
    error: (m: ReactNode) => push('error', m),
    info: (m: ReactNode) => push('info', m),
    /** Mostra a mensagem de um erro capturado. */
    fail: (e: unknown) => push('error', e instanceof Error ? e.message : String(e)),
  }
}
