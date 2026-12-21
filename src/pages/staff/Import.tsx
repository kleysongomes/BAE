import { useState, type ChangeEvent } from 'react'
import { Link, Navigate } from 'react-router'
import { collection, doc, setDoc, writeBatch } from 'firebase/firestore'
import { CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { useLibrary, useStaffData } from '../../lib/library'
import { db } from '../../lib/firebase'
import { buildImportPlan, type ImportPlan } from '../../lib/importPlan'
import { Alert, Button, Card, PageHeader } from '../../components/ui'
import { useToast } from '../../components/toast'
import covers from '../../../scripts/data/capas.json'

/**
 * Importação inicial da planilha "BAE - Controle de Empréstimos.xlsx" (só administrador).
 * Lê o arquivo no navegador e grava acervo, leitores, empréstimos e configurações no banco.
 * Só funciona com o acervo vazio, para não duplicar livros.
 */
export default function ImportPage() {
  const { isAdmin } = useAuth()
  const { titles } = useLibrary()
  const { members } = useStaffData()
  const toast = useToast()
  const [fileName, setFileName] = useState('')
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [reading, setReading] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [finished, setFinished] = useState(false)

  if (!isAdmin) return <Navigate to="/admin" replace />

  const hasData = titles.length > 0 && !finished

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setReading(true)
    setPlan(null)
    setFileName(file.name)
    try {
      const ExcelJS = (await import('exceljs')).default
      const wb = new ExcelJS.Workbook()
      await wb.xlsx.load(await file.arrayBuffer())
      setPlan(
        buildImportPlan(wb, {
          newId: () => doc(collection(db, 'titles')).id,
          covers: covers as Record<string, { url: string | null }>,
          // contas que já existem (ex.: a sua) não viram cadastros repetidos
          existingMembers: members.map((m) => ({ id: m.id, name: m.name, phone: m.phone })),
        }),
      )
    } catch (err) {
      toast.error(err instanceof Error ? `Não foi possível ler a planilha: ${err.message}` : 'Não foi possível ler a planilha.')
    } finally {
      setReading(false)
      e.target.value = ''
    }
  }

  const run = async () => {
    if (!plan) return
    const ops: { path: string; data: Record<string, unknown> }[] = [
      { path: 'counters/copyCode', data: { next: 1 } },
      ...plan.titles.map((d) => ({ path: `titles/${d.id}`, data: d.data })),
      ...plan.copies.map((d) => ({ path: `copies/${d.id}`, data: d.data })),
      ...plan.codes.map((d) => ({ path: `codes/${d.id}`, data: d.data })),
      ...plan.members.map((d) => ({ path: `members/${d.id}`, data: d.data })),
      ...plan.loans.map((d) => ({ path: `loans/${d.id}`, data: d.data })),
    ]
    setProgress({ done: 0, total: ops.length + 1 })
    try {
      await setDoc(doc(db, 'settings/general'), plan.settings)
      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(db)
        ops.slice(i, i + 400).forEach((o) => batch.set(doc(db, o.path), o.data))
        await batch.commit()
        setProgress({ done: Math.min(ops.length, i + 400) + 1, total: ops.length + 1 })
      }
      setFinished(true)
      toast.success('Planilha importada!')
    } catch (err) {
      toast.fail(err)
    } finally {
      setProgress(null)
    }
  }

  const s = plan?.stats

  return (
    <div className="max-w-3xl">
      <PageHeader title="Importar planilha" subtitle="Carga inicial do acervo, leitores e empréstimos a partir da planilha da biblioteca." />

      {finished ? (
        <Card className="p-6 text-center">
          <CheckCircle2 className="mx-auto mb-3 size-12 text-emerald-500" />
          <h2 className="font-serif text-2xl font-semibold">Importação concluída</h2>
          {s && <p className="mt-1 text-slate-600">{s.titles} títulos, {s.copies} exemplares, {s.members} leitores e {s.loans} empréstimo(s).</p>}
          <div className="mt-5 flex justify-center gap-2">
            <Link to="/"><Button variant="outline">Ver catálogo</Button></Link>
            <Link to="/admin/acervo"><Button>Abrir acervo</Button></Link>
          </div>
        </Card>
      ) : hasData ? (
        <Alert tone="gold">
          O acervo já tem {titles.length} título(s). A importação só pode ser feita com o acervo vazio, para não duplicar livros.
        </Alert>
      ) : (
        <Card className="space-y-5 p-6">
          <p className="text-sm text-slate-600">
            Escolha o arquivo <strong>BAE - Controle de Empréstimos.xlsx</strong>. Ele é lido aqui no navegador; antes de gravar, você vê o resumo do que será importado.
            Contas de teste não são criadas.
          </p>
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-pearl-300 px-4 py-8 text-center hover:border-brand-300 hover:bg-brand-50/40">
            <FileSpreadsheet className="size-10 text-brand-500" />
            <span className="font-semibold text-brand-800">{reading ? 'Lendo a planilha…' : fileName || 'Clique para escolher a planilha (.xlsx)'}</span>
            <input type="file" accept=".xlsx" className="sr-only" onChange={(e) => void onFile(e)} disabled={reading || !!progress} />
          </label>

          {plan && s && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Títulos" value={s.titles} hint={s.merged ? `${s.merged} grafia(s) unificada(s)` : undefined} />
                <Stat label="Exemplares" value={s.copies} hint={`${s.legacy} com código antigo`} />
                <Stat label="Leitores" value={s.members} />
                <Stat label="Empréstimos" value={s.loans} />
              </div>
              <p className="text-sm text-slate-600">
                {s.covers} título(s) com capa · prazo de {(plan.settings as { loanDays: number }).loanDays} dias · {(plan.settings as { categories: unknown[] }).categories.length} categorias.
              </p>
              {plan.warnings.length > 0 && (
                <Alert tone="gold">
                  <div className="font-semibold">Avisos</div>
                  <ul className="mt-1 list-disc pl-5 text-sm">{plan.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
                </Alert>
              )}
              {progress && (
                <div>
                  <div className="h-2 overflow-hidden rounded-full bg-pearl-200">
                    <div className="h-full bg-brand-500 transition-all" style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Gravando {progress.done} de {progress.total} registros…</p>
                </div>
              )}
              <Button size="lg" className="w-full" icon={<Upload className="size-5" />} loading={!!progress} onClick={() => void run()}>
                Importar para o banco
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  )
}

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-xl bg-pearl-50 p-3">
      <div className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{label}</div>
      <div className="text-2xl font-bold text-brand-800">{value}</div>
      {hint && <div className="text-xs text-slate-500">{hint}</div>}
    </div>
  )
}
