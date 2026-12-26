import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router'
import { Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { useLibrary } from '../../lib/library'
import { saveSettings } from '../../lib/db'
import { formatNewCode } from '../../lib/codes'
import type { Settings } from '../../lib/types'
import { Button, Card, Field, PageHeader } from '../../components/ui'
import { useToast } from '../../components/toast'
import { CoverBulk } from '../../components/CoverBulk'
import { CoverFileExchange } from '../../components/CoverFileExchange'
import { SynopsisBulk } from '../../components/SynopsisBulk'
import { RankingRecalc } from '../../components/RankingRecalc'
import { BlockedBooksAdmin } from '../../components/BlockedBooksAdmin'
import { AvatarsForAll } from '../../components/AvatarsForAll'
import { FreePhoneLogin } from '../../components/FreePhoneLogin'
import { useNow } from '../../lib/hooks'
import { DEFAULT_OPENING_HOURS, WEEKDAYS, fmtDeadline, pickupDeadline, returnDeadline, type OpeningSlot } from '../../lib/schedule'

export default function SettingsPage() {
  const { isAdmin } = useAuth()
  const { settings } = useLibrary()
  if (!isAdmin) return <Navigate to="/admin" replace />
  return <SettingsForm key={JSON.stringify(settings)} initial={settings} />
}

function SettingsForm({ initial }: { initial: Settings }) {
  const [s, setS] = useState<Settings>(initial)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((x) => ({ ...x, [k]: v }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await saveSettings({
        ...s,
        codePrefix: s.codePrefix.toUpperCase().replace(/[^A-Z]/g, '') || 'BAE',
        openingHours: s.openingHours.filter((h) => h.start && h.end && h.start < h.end).map((h) => ({ weekday: Number(h.weekday), start: h.start, end: h.end, ...(h.note?.trim() ? { note: h.note.trim() } : {}) })),
        categories: s.categories.filter((c) => c.sigla.trim() && c.nome.trim()).map((c) => ({ sigla: c.sigla.trim().toUpperCase(), nome: c.nome.trim() })),
      })
      toast.success('Configurações salvas.')
    } catch (err) {
      toast.fail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <PageHeader title="Configurações" subtitle="Regras de empréstimo, códigos e categorias." actions={<Button type="submit" loading={busy}>Salvar alterações</Button>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">Regras de empréstimo</h2>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Prazo de devolução (dias)"><input className="input" type="number" min={1} value={s.loanDays} onChange={(e) => set('loanDays', Number(e.target.value))} /></Field>
            <Field label="Multa por dia (R$)"><input className="input" type="number" step="0.05" min={0} value={s.finePerDay} onChange={(e) => set('finePerDay', Number(e.target.value))} /></Field>
            <Field label="Máx. livros por leitor"><input className="input" type="number" min={1} value={s.maxActiveLoans} onChange={(e) => set('maxActiveLoans', Number(e.target.value))} /></Field>
            <Field label="Máx. renovações"><input className="input" type="number" min={0} value={s.maxRenewals} onChange={(e) => set('maxRenewals', Number(e.target.value))} /></Field>
          </div>
          <Field label="Texto das regras (aparece no comprovante)">
            <textarea className="input" rows={4} value={s.rulesText} onChange={(e) => set('rulesText', e.target.value)} />
          </Field>
          <p className="text-xs text-slate-500">Mudanças de prazo e multa valem para novos empréstimos; os já registrados mantêm a regra da data em que foram feitos.</p>
        </Card>

        <Card className="flex flex-wrap items-center justify-between gap-3 p-5 lg:col-span-2">
          <div>
            <h2 className="font-semibold">Importar planilha</h2>
            <p className="text-sm text-slate-600">Carga inicial do acervo, leitores e empréstimos a partir do arquivo .xlsx da biblioteca (só com o acervo vazio).</p>
          </div>
          <Link to="/admin/importar"><Button type="button" variant="outline">Abrir importação</Button></Link>
        </Card>

        <Card className="flex flex-wrap items-center justify-between gap-3 p-5 lg:col-span-2">
          <div>
            <h2 className="font-semibold">Importar do Biblivre</h2>
            <p className="text-sm text-slate-600">Livros do sistema antigo (arquivo biblivre-acervo.json): completa os que já existem e cadastra os que faltam, com exemplares sem código.</p>
          </div>
          <Link to="/admin/importar-biblivre"><Button type="button" variant="outline">Abrir importação</Button></Link>
        </Card>

        <CoverBulk />

        <CoverFileExchange />

        <SynopsisBulk />

        <RankingRecalc />

        <AvatarsForAll />

        <FreePhoneLogin />

        <BlockedBooksAdmin />

        <OpeningHoursEditor value={s.openingHours} onChange={(v) => set('openingHours', v)} loanDays={s.loanDays} />

        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">Códigos do acervo novo</h2>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Prefixo (letras)"><input className="input font-mono uppercase" maxLength={5} value={s.codePrefix} onChange={(e) => set('codePrefix', e.target.value)} /></Field>
            <Field label="Dígitos"><input className="input" type="number" min={3} max={8} value={s.codeDigits} onChange={(e) => set('codeDigits', Number(e.target.value))} /></Field>
          </div>
          <p className="text-sm text-slate-600">
            Exemplo: <span className="rounded bg-brand-100 px-1.5 py-0.5 font-mono font-semibold text-brand-800">{formatNewCode(s.codePrefix || 'BAE', 1, s.codeDigits)}</span>.
            Códigos legados (acervo antigo) continuam valendo como estão.
          </p>

          <h2 className="pt-2 font-semibold">Categorias</h2>
          <div className="space-y-2">
            {s.categories.map((c, i) => (
              <div key={i} className="grid grid-cols-[90px_1fr_auto] gap-2">
                <input className="input font-mono uppercase" placeholder="Sigla" value={c.sigla} onChange={(e) => set('categories', s.categories.map((x, j) => (j === i ? { ...x, sigla: e.target.value } : x)))} />
                <input className="input" placeholder="Nome" value={c.nome} onChange={(e) => set('categories', s.categories.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))} />
                <button type="button" className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => set('categories', s.categories.filter((_, j) => j !== i))} title="Remover">
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
          <Button type="button" variant="outline" size="sm" icon={<Plus className="size-4" />} onClick={() => set('categories', [...s.categories, { sigla: '', nome: '' }])}>Adicionar categoria</Button>
        </Card>
      </div>
    </form>
  )
}

function OpeningHoursEditor({ value, onChange, loanDays }: { value: OpeningSlot[]; onChange: (v: OpeningSlot[]) => void; loanDays: number }) {
  const edit = (i: number, patch: Partial<OpeningSlot>) => onChange(value.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const now = useNow()
  const valid = value.filter((h) => h.start && h.end && h.start < h.end)
  return (
    <Card className="space-y-4 p-5 lg:col-span-2">
      <div>
        <h2 className="font-semibold">Horário de atendimento</h2>
        <p className="mt-1 text-sm text-slate-600">
          Os prazos caem sempre num dia de atendimento. Quem pede o livro de segunda a sexta retira no fim de semana seguinte;
          a devolução vence no fim do período de atendimento em que caem os {loanDays} dias.
        </p>
      </div>
      <div className="space-y-2">
        {value.map((h, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[150px_110px_110px_1fr_auto]">
            <select className="input" value={h.weekday} onChange={(e) => edit(i, { weekday: Number(e.target.value) })} aria-label="Dia">
              {WEEKDAYS.map((d, w) => <option key={w} value={w}>{d}</option>)}
            </select>
            <input className="input" type="time" value={h.start} onChange={(e) => edit(i, { start: e.target.value })} aria-label="Abre" />
            <input className="input" type="time" value={h.end} onChange={(e) => edit(i, { end: e.target.value })} aria-label="Fecha" />
            <input className="input" placeholder="Observação (ex.: após o culto)" value={h.note ?? ''} onChange={(e) => edit(i, { note: e.target.value })} />
            <button type="button" className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => onChange(value.filter((_, j) => j !== i))} title="Remover">
              <Trash2 className="size-4" />
            </button>
            {h.start && h.end && h.start >= h.end && <p className="col-span-full text-xs text-red-600">O horário de fechar precisa ser depois do de abrir.</p>}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" icon={<Plus className="size-4" />} onClick={() => onChange([...value, { weekday: 6, start: '16:00', end: '18:00' }])}>Adicionar horário</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(DEFAULT_OPENING_HOURS)}>Restaurar padrão (sábado e domingo)</Button>
      </div>
      {valid.length > 0 && (
        <div className="rounded-lg bg-pearl-50 px-3 py-2.5 text-sm text-slate-700">
          Se um pedido for aprovado agora, a retirada vai até <strong>{fmtDeadline(pickupDeadline(now, valid, 3))}</strong>.
          Um empréstimo feito agora vence em <strong>{fmtDeadline(returnDeadline(now, loanDays, valid))}</strong>.
        </div>
      )}
    </Card>
  )
}
