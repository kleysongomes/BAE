import { Clock } from 'lucide-react'
import { useLibrary } from '../lib/library'
import { toDate, type DateLike } from '../lib/format'
import { fmtDeadline, openingLines, openingShort, sessionsText, sessionsUntil } from '../lib/schedule'
import { cx } from './ui'

/** Lista dos horários de atendimento (Sábado 16h–18h / Domingo …). */
export function OpeningHours({ className }: { className?: string }) {
  const { settings } = useLibrary()
  const lines = openingLines(settings.openingHours)
  if (!lines.length) return null
  return (
    <dl className={cx('space-y-1 text-sm', className)}>
      {lines.map(([day, hours]) => (
        <div key={day} className="flex gap-2">
          <dt className="w-20 shrink-0 font-semibold text-slate-700">{day}</dt>
          <dd className="text-slate-600">{hours}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Horários em uma linha: "sáb 16h–18h · dom 17h30–18h e 19h–19h30". */
export function useOpeningShort(): string {
  const { settings } = useLibrary()
  return openingShort(settings.openingHours)
}

/** "até domingo, 28/12 às 19h30" + em quais horários dá para ir. */
export function PickupWhen({ deadline, className }: { deadline: DateLike; className?: string }) {
  const { settings } = useLibrary()
  const d = toDate(deadline)
  const when = d ? sessionsText(sessionsUntil(d, settings.openingHours)) : ''
  return (
    <span className={className}>
      Retire até <strong>{fmtDeadline(d)}</strong>
      {when && (
        <span className="mt-1 flex items-center gap-1.5 text-xs opacity-90">
          <Clock className="size-3.5 shrink-0" /> {when}
        </span>
      )}
    </span>
  )
}

/** Texto simples (para WhatsApp): "até domingo, 28/12 às 19h30 (sáb 27/12 16h–18h · dom 28/12 …)". */
export function usePickupText() {
  const { settings } = useLibrary()
  return (deadline: DateLike) => {
    const d = toDate(deadline)
    if (!d) return ''
    const when = sessionsText(sessionsUntil(d, settings.openingHours))
    return `até ${fmtDeadline(d)}${when ? ` (${when})` : ''}`
  }
}
