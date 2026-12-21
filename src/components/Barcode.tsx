import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent } from 'react'
import JsBarcode from 'jsbarcode'
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser'
import { Camera, ScanLine, SwitchCamera } from 'lucide-react'
import { Button, Modal, cx } from './ui'

/** Código de barras CODE128 (aceita letras e números) renderizado em SVG. */
export function BarcodeSvg({ value, height = 40, width = 1.6, fontSize = 12, displayValue = true, className }: {
  value: string
  height?: number
  width?: number
  fontSize?: number
  displayValue?: boolean
  className?: string
}) {
  const ref = useRef<SVGSVGElement>(null)
  useEffect(() => {
    if (!ref.current || !value) return
    try {
      JsBarcode(ref.current, value, {
        format: 'CODE128',
        height,
        width,
        fontSize,
        displayValue,
        margin: 0,
        font: 'Inter, monospace',
        textMargin: 2,
        background: 'transparent',
      })
    } catch {
      /* valor inválido para o formato */
    }
  }, [value, height, width, fontSize, displayValue])
  return <svg ref={ref} className={className} />
}

export interface ScanInputHandle {
  focus: () => void
}

/**
 * Campo de leitura de código.
 * - Leitor USB/Bluetooth: funciona como teclado — lê o código e envia "Enter".
 * - Celular/tablet: botão de câmera.
 * - Também aceita digitação manual.
 */
export const ScanInput = forwardRef<ScanInputHandle, {
  onScan: (code: string) => void | Promise<void>
  placeholder?: string
  autoFocus?: boolean
  busy?: boolean
  className?: string
  size?: 'md' | 'lg'
}>(function ScanInput({ onScan, placeholder = 'Leia ou digite o código do livro', autoFocus = true, busy, className, size = 'lg' }, ref) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState('')
  const [camera, setCamera] = useState(false)

  useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus() }))

  const submit = async (code: string) => {
    const c = code.trim()
    if (!c) return
    setValue('')
    await onScan(c)
    inputRef.current?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void submit(value)
    }
  }

  return (
    <div className={cx('flex gap-2', className)}>
      <div className="relative flex-1">
        <ScanLine className={cx('pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-brand-400', size === 'lg' ? 'size-6' : 'size-5')} />
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
          autoFocus={autoFocus}
          disabled={busy}
          placeholder={placeholder}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          inputMode="text"
          className={cx(
            'input font-mono tracking-wide',
            size === 'lg' ? 'py-3.5 pl-12 text-lg' : 'py-2.5 pl-10 text-base',
          )}
        />
      </div>
      <Button type="button" variant="outline" size={size === 'lg' ? 'lg' : 'md'} onClick={() => setCamera(true)} icon={<Camera className="size-5" />} title="Ler com a câmera">
        <span className="hidden sm:inline">Câmera</span>
      </Button>
      <Button type="button" size={size === 'lg' ? 'lg' : 'md'} onClick={() => void submit(value)} loading={busy} disabled={!value.trim()}>
        OK
      </Button>
      <CameraScanner
        open={camera}
        onClose={() => {
          setCamera(false)
          setTimeout(() => inputRef.current?.focus(), 50)
        }}
        onDetected={(code) => {
          setCamera(false)
          void submit(code)
        }}
      />
    </div>
  )
})

/** Leitura pela câmera (requer HTTPS ou localhost). */
export function CameraScanner({ open, onClose, onDetected, title = 'Ler código com a câmera', hint = 'Aponte para o código de barras da etiqueta do livro.' }: {
  open: boolean
  onClose: () => void
  onDetected: (code: string) => void
  title?: string
  hint?: string
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const detectedRef = useRef(onDetected)
  useEffect(() => {
    detectedRef.current = onDetected
  })

  useEffect(() => {
    if (!open || !videoRef.current) return
    setError('')
    let controls: IScannerControls | null = null
    let stopped = false
    const reader = new BrowserMultiFormatReader()
    reader
      .decodeFromConstraints({ video: { facingMode: facing } }, videoRef.current, (result) => {
        if (result && !stopped) {
          stopped = true
          navigator.vibrate?.(80)
          controls?.stop()
          detectedRef.current(result.getText())
        }
      })
      .then((c) => {
        controls = c
        if (stopped) c.stop()
      })
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : String(e)
        setError(
          /secure|https|permission|notallowed/i.test(msg)
            ? 'Não foi possível acessar a câmera. Permita o acesso no navegador (a câmera só funciona em HTTPS ou localhost).'
            : `Câmera indisponível: ${msg}`,
        )
      })
    return () => {
      stopped = true
      controls?.stop()
    }
  }, [open, facing])

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="outline" onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))} icon={<SwitchCamera className="size-4" />}>
            Trocar câmera
          </Button>
          <Button variant="ghost" onClick={onClose}>Fechar</Button>
        </>
      }
    >
      {error ? (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
      ) : (
        <div className="relative overflow-hidden rounded-xl bg-black">
          <video ref={videoRef} className="aspect-[4/3] w-full object-cover" muted playsInline />
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-gold-400 shadow-[0_0_12px_2px] shadow-gold-400/70" />
          <div className="pointer-events-none absolute inset-6 rounded-lg border-2 border-white/50" />
        </div>
      )}
      <p className="mt-3 text-center text-sm text-slate-500">{hint}</p>
    </Modal>
  )
}
