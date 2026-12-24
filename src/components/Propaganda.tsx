import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ExternalLink, Maximize2, X } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { propagandaRef } from '../lib/db'
import { useDocument, useNow } from '../lib/hooks'
import type { Propaganda } from '../lib/types'
import { cx } from './ui'

const CLOSED_KEY = 'bae-propaganda-fechada'
/** Sem login, o banner fechado só volta no dia seguinte (ou quando outro banner for publicado). */
const ANON_REOPEN_MS = 24 * 60 * 60 * 1000

interface Closed {
  v: number
  at: number
}

function readClosed(): Closed | null {
  try {
    const c = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? 'null') as Closed | null
    return c && typeof c.v === 'number' && typeof c.at === 'number' ? c : null
  } catch {
    return null
  }
}

/** Só links http(s) viram botão (evita "javascript:" e afins). */
export function safeLink(url: string): string {
  try {
    const u = new URL(url.trim())
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : ''
  } catch {
    return ''
  }
}

export function hasContent(p: Pick<Propaganda, 'image' | 'text'> | null | undefined): boolean {
  return !!p && (!!p.image || !!p.text.trim())
}

/**
 * Conteúdo do banner (usado no site e na prévia do administrador). O cartão acompanha o
 * tamanho da imagem. No celular fica no rodapé (imagem ao lado do texto); no computador,
 * no canto direito (imagem em cima do texto). Clicar na imagem amplia.
 */
export function PropagandaCard({ p, onClose }: { p: Pick<Propaganda, 'image' | 'text' | 'linkUrl' | 'linkLabel'>; onClose?: () => void }) {
  const [zoom, setZoom] = useState(false)
  const link = safeLink(p.linkUrl)
  const text = p.text.trim()
  const onlyImage = !!p.image && !text && !link
  const linkButton = link && (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex shrink-0 items-center justify-center gap-2 self-center rounded-lg bg-gold-400 px-4 py-2 text-sm font-semibold text-brand-900 shadow-sm hover:bg-gold-300 sm:self-start lg:self-stretch"
    >
      {p.linkLabel.trim() || 'Saiba mais'}
      <ExternalLink className="size-4" />
    </a>
  )
  return (
    <div
      className={cx(
        'relative w-fit max-w-full rounded-2xl border border-pearl-200 bg-white shadow-2xl',
        onlyImage ? 'overflow-visible' : 'flex flex-col items-center gap-3 p-3 sm:flex-row sm:p-4 lg:flex-col lg:items-stretch',
      )}
    >
      {onClose && (
        <button
          onClick={onClose}
          className="absolute -top-3 -right-2 z-10 rounded-full bg-white p-1.5 text-slate-600 shadow-md ring-1 ring-pearl-200 hover:text-slate-900"
          aria-label="Fechar propaganda"
          title="Fechar"
        >
          <X className="size-4" />
        </button>
      )}
      {p.image && (
        <button
          type="button"
          onClick={() => setZoom(true)}
          title="Clique para ampliar"
          aria-label="Ampliar a propaganda"
          className={cx('group relative block cursor-zoom-in', onlyImage ? 'overflow-hidden rounded-2xl' : 'overflow-hidden rounded-lg sm:max-w-[60%] lg:max-w-full')}
        >
          <img
            src={p.image}
            alt={text || 'Propaganda'}
            className={cx(
              'block h-auto w-auto max-w-full',
              onlyImage ? 'max-h-[26vh] sm:max-h-[34vh] lg:max-h-[60vh] lg:max-w-[24rem]' : 'max-h-[22vh] sm:max-h-52 lg:max-h-72 lg:max-w-[22rem]',
            )}
          />
          <span className="absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[0.65rem] font-medium text-white opacity-80 transition group-hover:opacity-100">
            <Maximize2 className="size-3" /> Ampliar
          </span>
        </button>
      )}
      {(text || link) && (
        <div className={cx('flex min-w-0 flex-col gap-3', p.image ? 'sm:max-w-xs lg:max-w-[22rem]' : 'max-w-xl items-center text-center sm:flex-row sm:text-left lg:max-w-[22rem] lg:flex-col lg:items-stretch')}>
          {text && <p className="text-sm whitespace-pre-line text-slate-700 sm:text-base">{text}</p>}
          {linkButton}
        </div>
      )}
      {zoom && p.image && <ZoomView image={p.image} text={text} linkButton={linkButton} onClose={() => setZoom(false)} />}
    </div>
  )
}

/** Propaganda ampliada, por cima de tudo. Fecha no X, no fundo escuro ou com Esc. */
function ZoomView({ image, text, linkButton, onClose }: { image: string; text: string; linkButton: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [onClose])
  return createPortal(
    <div className="no-print fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 bg-black/80 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="Propaganda ampliada">
      <button onClick={onClose} className="absolute top-4 right-4 rounded-full bg-white p-2 text-slate-700 shadow-lg hover:text-slate-900" aria-label="Fechar">
        <X className="size-5" />
      </button>
      <img src={image} alt={text || 'Propaganda'} className="max-h-[80vh] max-w-[95vw] rounded-xl object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
      {(text || linkButton) && (
        <div className="flex max-w-2xl flex-col items-center gap-3 text-center" onClick={(e) => e.stopPropagation()}>
          {text && <p className="whitespace-pre-line text-white">{text}</p>}
          {linkButton}
        </div>
      )}
    </div>,
    document.body,
  )
}

/**
 * Banner fixo no rodapé do site público. Quem fecha não vê mais; se estiver logado, ele
 * volta depois dos minutos definidos pelo administrador. Banner novo aparece para todos.
 */
export function PropagandaBanner() {
  const { user } = useAuth()
  const ad = useDocument<Propaganda>(propagandaRef)
  const [closed, setClosed] = useState<Closed | null>(readClosed)
  const now = useNow(30_000)
  const boxRef = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)

  // Fechado em outra aba: acompanha
  useEffect(() => {
    const onStorage = (e: StorageEvent) => e.key === CLOSED_KEY && setClosed(readClosed())
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const p = ad.data
  let visible = !!p && p.active && hasContent(p)
  if (visible && p && closed && closed.v === p.version) {
    const wait = user ? Math.max(1, p.reopenMinutes || 30) * 60_000 : ANON_REOPEN_MS
    if (now.getTime() - closed.at < wait) visible = false
  }

  // No celular (banner no rodapé): espaço no fim da página do tamanho do banner, para o final
  // da página continuar alcançável. No computador o banner fica no canto e não precisa.
  useEffect(() => {
    const el = boxRef.current
    if (!visible || !el) return setHeight(0)
    const desktop = window.matchMedia('(min-width: 1024px)')
    const update = () => setHeight(desktop.matches ? 0 : el.offsetHeight)
    const ro = new ResizeObserver(update)
    ro.observe(el)
    desktop.addEventListener('change', update)
    return () => {
      ro.disconnect()
      desktop.removeEventListener('change', update)
    }
  }, [visible])

  if (!visible || !p) return null

  const close = () => {
    const c = { v: p.version, at: Date.now() }
    localStorage.setItem(CLOSED_KEY, JSON.stringify(c))
    setClosed(c)
  }

  return (
    <>
      <div aria-hidden style={{ height }} className="no-print shrink-0" />
      <div
        ref={boxRef}
        className="no-print fixed inset-x-0 bottom-0 z-40 px-3 pt-3 pb-3 sm:pb-4 lg:inset-x-auto lg:right-5 lg:bottom-5 lg:p-0"
        role="complementary"
        aria-label="Propaganda"
      >
        <div className="mx-auto flex max-w-4xl justify-center lg:mx-0 lg:justify-end">
          <PropagandaCard p={p} onClose={close} />
        </div>
      </div>
    </>
  )
}
