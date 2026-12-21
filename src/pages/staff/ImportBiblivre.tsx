import { useMemo, useState, type ChangeEvent } from 'react'
import { Link, Navigate } from 'react-router'
import { collection, doc, writeBatch } from 'firebase/firestore'
import { CheckCircle2, FileJson, Upload } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { useLibrary } from '../../lib/library'
import { db } from '../../lib/firebase'
import { displayTitle } from '../../lib/format'
import {
  FILL_LABEL,
  biblivreWrites,
  buildBiblivrePlan,
  parseBiblivreFile,
  type BiblivreFile,
  type Match,
} from '../../lib/biblivreImport'
import { Alert, Button, Card, PageHeader } from '../../components/ui'
import { useToast } from '../../components/toast'

/**
 * Importa o acervo do Biblivre 3 (sistema antigo) a partir do arquivo biblivre-acervo.json.
 * Só livros: completa os que já existem, cadastra os que faltam, exemplares entram sem código (pendência).
 */
export default function ImportBiblivrePage() {
  const { isAdmin } = useAuth()
  const { titles, loadingCatalog } = useLibrary()
  const toast = useToast()
  const [file, setFile] = useState<BiblivreFile | null>(null)
  const [fileName, setFileName] = useState('')
  const [same, setSame] = useState<Set<number>>(new Set())
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [finished, setFinished] = useState<{ newTitles: number; enriched: number; copies: number } | null>(null)

  // O plano é calculado uma vez por arquivo (não muda enquanto grava)
  const plan = useMemo(() => (file && !loadingCatalog ? buildBiblivrePlan(file, titles) : null), [file, loadingCatalog]) // eslint-disable-line react-hooks/exhaustive-deps
  const preview = useMemo(() => (plan ? biblivreWrites(plan, same, () => 'x').stats : null), [plan, same])

  if (!isAdmin) return <Navigate to="/admin" replace />

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      setFile(parseBiblivreFile(await f.text()))
      setFileName(f.name)
      setSame(new Set())
      setFinished(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível ler o arquivo.')
    }
  }

  const run = async () => {
    if (!plan) return
    const { writes, stats } = biblivreWrites(plan, same, () => doc(collection(db, 'titles')).id)
    setProgress({ done: 0, total: writes.length })
    try {
      for (let i = 0; i < writes.length; i += 400) {
        const batch = writeBatch(db)
        for (const w of writes.slice(i, i + 400)) {
          if (w.merge) batch.set(doc(db, w.path), w.data, { merge: true })
          else batch.set(doc(db, w.path), w.data)
        }
        await batch.commit()
        setProgress({ done: Math.min(writes.length, i + 400), total: writes.length })
      }
      setFinished(stats)
      setFile(null)
      toast.success('Acervo do Biblivre importado!')
    } catch (err) {
      toast.fail(err)
    } finally {
      setProgress(null)
    }
  }

  const toggle = (id: number) =>
    setSame((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  return (
    <div className="max-w-4xl">
      <PageHeader title="Importar do Biblivre" subtitle="Livros do sistema antigo da biblioteca (backup de 2013). Leitores e empréstimos não são importados." />

      {finished ? (
        <Card className="p-6 text-center">
          <CheckCircle2 className="mx-auto mb-3 size-12 text-emerald-500" />
          <h2 className="font-serif text-2xl font-semibold">Importação concluída</h2>
          <p className="mt-1 text-slate-600">
            {finished.newTitles} livro(s) novo(s), {finished.enriched} livro(s) completado(s) e {finished.copies} exemplar(es) sem código.
          </p>
          <p className="mt-1 text-sm text-slate-500">Os exemplares sem código aparecem em “Pendências do acervo”: confira na estante e informe o código de cada um.</p>
          <div className="mt-5 flex justify-center gap-2">
            <Link to="/admin/acervo?f=pendencias"><Button variant="outline">Ver pendências</Button></Link>
            <Link to="/admin/configuracoes"><Button>Buscar capas e sinopses</Button></Link>
          </div>
        </Card>
      ) : (
        <Card className="space-y-5 p-6">
          <p className="text-sm text-slate-600">
            Escolha o arquivo <strong>biblivre-acervo.json</strong>. Ele é lido aqui no navegador e comparado com o acervo atual; nada é gravado
            antes de você confirmar. Livros que já existem só têm os <strong>campos vazios</strong> completados (nada é apagado). Os exemplares entram
            <strong> sem código</strong>, como pendência. Importar o mesmo arquivo de novo não duplica livros.
          </p>
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-pearl-300 px-4 py-8 text-center hover:border-brand-300 hover:bg-brand-50/40">
            <FileJson className="size-10 text-brand-500" />
            <span className="font-semibold text-brand-800">{fileName || 'Clique para escolher o biblivre-acervo.json'}</span>
            <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => void onFile(e)} disabled={!!progress} />
          </label>

          {plan && preview && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Livros novos" value={preview.newTitles} />
                <Stat label="Já existem" value={plan.matches.length} hint={`${preview.enriched} serão completados`} />
                <Stat label="Para conferir" value={plan.doubts.length} hint={`${same.size} marcado(s) como o mesmo`} />
                <Stat label="Exemplares sem código" value={preview.copies} />
              </div>
              {plan.already.length > 0 && (
                <Alert tone="blue">{plan.already.length} livro(s) deste arquivo já foram importados antes e serão ignorados.</Alert>
              )}

              {plan.doubts.length > 0 && (
                <div>
                  <h3 className="font-semibold">Livros parecidos — é o mesmo livro?</h3>
                  <p className="mb-2 text-sm text-slate-600">
                    Marque quando for o <strong>mesmo livro</strong>: ele só será completado. Desmarcado, o livro do Biblivre é cadastrado como novo.
                  </p>
                  <div className="max-h-[28rem] divide-y divide-pearl-200 overflow-auto rounded-xl border border-pearl-200">
                    {plan.doubts.map((d) => (
                      <label key={d.book.biblivreId} className="flex cursor-pointer items-start gap-3 p-3 text-sm hover:bg-pearl-50">
                        <input type="checkbox" className="mt-1 size-4" checked={same.has(d.book.biblivreId)} onChange={() => toggle(d.book.biblivreId)} />
                        <div className="grid min-w-0 flex-1 gap-1 sm:grid-cols-2 sm:gap-4">
                          <BookLine label="No Biblivre" title={d.book.title} subtitle={d.book.subtitle} author={d.book.author} extra={`${d.book.copies.length} ex.`} />
                          <BookLine label="No sistema" title={displayTitle(d.title.title)} subtitle={d.title.subtitle} author={d.title.author} extra={`${d.title.total} ex.`} />
                        </div>
                      </label>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setSame(new Set(plan.doubts.map((d) => d.book.biblivreId)))}>Marcar todos</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setSame(new Set())}>Desmarcar todos</Button>
                  </div>
                </div>
              )}

              {plan.matches.length > 0 && (
                <details className="rounded-xl border border-pearl-200 p-3 text-sm">
                  <summary className="cursor-pointer font-semibold">Livros que já existem ({plan.matches.length})</summary>
                  <ul className="mt-2 max-h-80 space-y-1 overflow-auto">
                    {plan.matches.map((m) => <li key={m.book.biblivreId}><MatchLine m={m} /></li>)}
                  </ul>
                </details>
              )}
              {plan.news.length > 0 && (
                <details className="rounded-xl border border-pearl-200 p-3 text-sm">
                  <summary className="cursor-pointer font-semibold">Livros novos ({plan.news.length})</summary>
                  <ul className="mt-2 max-h-80 space-y-1 overflow-auto">
                    {plan.news.map((b) => (
                      <li key={b.biblivreId}>
                        <strong>{b.title}</strong>{b.author && ` — ${b.author}`} <span className="text-slate-500">· {b.copies.length} ex.</span>
                      </li>
                    ))}
                  </ul>
                </details>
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
                Importar livros
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  )
}

function BookLine({ label, title, subtitle, author, extra }: { label: string; title: string; subtitle?: string; author?: string; extra: string }) {
  return (
    <div className="min-w-0">
      <div className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{label}</div>
      <div className="font-medium">{title}</div>
      {subtitle && <div className="text-slate-600">{subtitle}</div>}
      <div className="text-slate-500">{author || 'Autor não informado'} · {extra}</div>
    </div>
  )
}

function MatchLine({ m }: { m: Match }) {
  const fills = Object.keys(m.fills).map((k) => FILL_LABEL[k as keyof typeof FILL_LABEL])
  return (
    <span>
      <strong>{displayTitle(m.title.title)}</strong>
      <span className="text-slate-500">
        {fills.length ? ` · completa ${fills.join(', ')}` : ' · nada a completar'}
        {m.extraCopies > 0 && ` · +${m.extraCopies} exemplar(es)`}
      </span>
    </span>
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
