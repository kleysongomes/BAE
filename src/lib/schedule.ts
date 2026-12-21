/**
 * Horários de atendimento da biblioteca e cálculo de prazos.
 *
 * A biblioteca não abre todos os dias: os prazos (retirada de reserva e devolução)
 * caem sempre no fim do próximo "período de atendimento" — um bloco de dias seguidos
 * com horário (ex.: sábado + domingo).
 */

export interface OpeningSlot {
  /** 0 = domingo … 6 = sábado */
  weekday: number
  /** "HH:MM" */
  start: string
  end: string
  /** Ex.: "antes do culto" */
  note?: string
}

export const DEFAULT_OPENING_HOURS: OpeningSlot[] = [
  { weekday: 6, start: '16:00', end: '18:00' },
  { weekday: 0, start: '17:30', end: '18:00', note: 'antes do culto' },
  { weekday: 0, start: '19:00', end: '19:30', note: 'após o culto' },
]

export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
export const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/** Uma ocorrência concreta de um horário (ex.: sábado 27/12, 16h–18h). */
export interface Session {
  start: Date
  end: Date
  slot: OpeningSlot
}

const DAY = 86_400_000

function at(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number)
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h || 0, m || 0, 0)
}

function validSlots(slots: OpeningSlot[] | undefined): OpeningSlot[] {
  return (slots ?? []).filter((s) => s.weekday >= 0 && s.weekday <= 6 && /^\d{1,2}:\d{2}$/.test(s.start) && /^\d{1,2}:\d{2}$/.test(s.end) && s.start < s.end)
}

/** Ocorrências dos horários entre dois instantes (inclusive os que tocam o intervalo), em ordem. */
export function sessionsBetween(from: Date, to: Date, slots: OpeningSlot[]): Session[] {
  const out: Session[] = []
  const ok = validSlots(slots)
  if (!ok.length) return out
  for (let d = new Date(from.getFullYear(), from.getMonth(), from.getDate()); d <= to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    for (const s of ok) if (s.weekday === d.getDay()) out.push({ start: at(d, s.start), end: at(d, s.end), slot: s })
  }
  return out.filter((s) => s.end >= from && s.start <= to).sort((a, b) => a.start.getTime() - b.start.getTime())
}

const dayIndex = (d: Date) => Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / DAY)

/** Agrupa sessões em períodos de atendimento: dias seguidos (ex.: sáb + dom) formam um período. */
function periods(sessions: Session[]): Session[][] {
  const out: Session[][] = []
  for (const s of sessions) {
    const last = out[out.length - 1]
    if (last && dayIndex(s.start) - dayIndex(last[last.length - 1].start) <= 1) last.push(s)
    else out.push([s])
  }
  return out
}

/** Períodos de atendimento que começam a partir de `from` (olhando algumas semanas à frente). */
function periodsAround(from: Date, slots: OpeningSlot[]): Session[][] {
  // começa uma semana antes para saber se `from` cai no meio de um período
  return periods(sessionsBetween(new Date(from.getTime() - 7 * DAY), new Date(from.getTime() + 35 * DAY), slots))
}

/**
 * Prazo para retirar uma reserva: fim do próximo período de atendimento que ainda não começou.
 * Ex.: separado de segunda a sexta (ou sábado antes de abrir) → até domingo 19h30 desse fim de semana.
 * Separado durante/depois do atendimento do fim de semana → até o domingo seguinte.
 * Sem horários cadastrados, usa `fallbackDays` corridos.
 */
export function pickupDeadline(from: Date, slots: OpeningSlot[], fallbackDays: number): Date {
  const next = periodsAround(from, slots).find((p) => p[0].start > from)
  if (!next) return endOfDayAfter(from, fallbackDays)
  return next[next.length - 1].end
}

/**
 * Prazo de devolução: `days` dias depois de `from`, empurrado para o fim do período de
 * atendimento em que essa data cai (ou o próximo, se a biblioteca estiver fechada nesse dia).
 */
export function returnDeadline(from: Date, days: number, slots: OpeningSlot[]): Date {
  const target = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days)
  const p = periodsAround(target, slots).find((x) => x[x.length - 1].end >= target)
  if (!p) return endOfDayAfter(from, days)
  return p[p.length - 1].end
}

function endOfDayAfter(from: Date, days: number): Date {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() + days, 23, 59, 59)
}

/** Sessões do período de atendimento que termina em `deadline` (para mostrar "quando posso ir"). */
export function sessionsUntil(deadline: Date, slots: OpeningSlot[]): Session[] {
  const p = periodsAround(deadline, slots).find((x) => x[x.length - 1].end.getTime() === deadline.getTime())
  return p ?? []
}

// ---------- Formatação ----------

/** "16:00" → "16h", "17:30" → "17h30" */
export function fmtHour(hhmm: string): string {
  const [h, m] = hhmm.split(':')
  return `${Number(h)}h${m && m !== '00' ? m : ''}`
}

const ddmm = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`

/** "domingo, 28/12 às 19h30" */
export function fmtDeadline(d: Date | null | undefined): string {
  if (!d) return '—'
  const hh = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const time = hh === '23:59' ? '' : ` às ${fmtHour(hh)}`
  return `${WEEKDAYS[d.getDay()].toLowerCase()}, ${ddmm(d)}${time}`
}

/** Agrupa os horários por dia da semana, na ordem sáb → sex (fim de semana primeiro). */
function byWeekday(slots: OpeningSlot[]): [number, OpeningSlot[]][] {
  const order = [6, 0, 1, 2, 3, 4, 5]
  const ok = validSlots(slots)
  return order.map((w) => [w, ok.filter((s) => s.weekday === w).sort((a, b) => a.start.localeCompare(b.start))] as [number, OpeningSlot[]]).filter(([, s]) => s.length)
}

const slotText = (s: OpeningSlot) => `${fmtHour(s.start)}–${fmtHour(s.end)}${s.note ? ` (${s.note})` : ''}`

/** Linhas para exibir: [["Sábado", "16h–18h"], ["Domingo", "17h30–18h (antes do culto) e 19h–19h30 (após o culto)"]] */
export function openingLines(slots: OpeningSlot[]): [string, string][] {
  return byWeekday(slots).map(([w, s]) => [WEEKDAYS[w], s.map(slotText).join(' e ')])
}

/** Texto curto em uma linha: "sáb 16h–18h · dom 17h30–18h e 19h–19h30" */
export function openingShort(slots: OpeningSlot[]): string {
  return byWeekday(slots)
    .map(([w, s]) => `${WEEKDAYS_SHORT[w]} ${s.map((x) => `${fmtHour(x.start)}–${fmtHour(x.end)}`).join(' e ')}`)
    .join(' · ')
}

/** Quando ir: "sáb 27/12 16h–18h · dom 28/12 17h30–18h e 19h–19h30" */
export function sessionsText(sessions: Session[]): string {
  const days: { d: Date; parts: string[] }[] = []
  for (const s of sessions) {
    const last = days[days.length - 1]
    const part = `${fmtHour(s.slot.start)}–${fmtHour(s.slot.end)}`
    if (last && dayIndex(last.d) === dayIndex(s.start)) last.parts.push(part)
    else days.push({ d: s.start, parts: [part] })
  }
  return days.map(({ d, parts }) => `${WEEKDAYS_SHORT[d.getDay()]} ${ddmm(d)} ${parts.join(' e ')}`).join(' · ')
}
