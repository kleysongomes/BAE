import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { displayTitle, normalize } from '../lib/format'
import { useLibrary } from '../lib/library'
import { addCopies, createTitle, updateTitle, type TitleInput } from '../lib/db'
import type { Acervo, Title } from '../lib/types'
import { Alert, Button, Field, Modal, cx } from './ui'
import { useToast } from './toast'
import { CoverPicker } from './CoverPicker'
import { SynopsisField } from './SynopsisField'
import { googleErrorMessage, isIsbn, lookupIsbn } from '../lib/coverSearch'
import { Search } from 'lucide-react'

const empty: TitleInput = { title: '', author: '', category: '', subtitle: '', publisher: '', year: null, isbn: '', edition: '', pages: null, synopsis: '', coverUrl: '' }

/** Cadastro/edição de título. No cadastro, já permite criar os exemplares (acervo novo ou antigo). */
export function TitleFormModal({ open, onClose, title, onSaved, initial, initialShelfId = '' }: {
  open: boolean
  onClose: () => void
  title?: Title | null
  /** Depois de salvar: id do título, categoria e prateleira usadas (o cadastro rápido lembra as duas). */
  onSaved?: (id: string, info: { title: string; category: string; shelfId: string; codes: string[] }) => void
  /** Cadastro já preenchido (ex.: dados achados pelo ISBN). */
  initial?: Partial<TitleInput>
  initialShelfId?: string
}) {
  const { settings, shelves, titles } = useLibrary()
  const toast = useToast()
  const [form, setForm] = useState<TitleInput>(empty)
  const [acervo, setAcervo] = useState<Acervo>('novo')
  const [qty, setQty] = useState(1)
  const [legacy, setLegacy] = useState('')
  const [shelfId, setShelfId] = useState('')
  const [busy, setBusy] = useState(false)
  const [lastOpen, setLastOpen] = useState(false)
  const [isbnBusy, setIsbnBusy] = useState(false)
  const [isbnNote, setIsbnNote] = useState('')

  // Mesmo nome de um título já cadastrado ("Grande Conflito, O" = "O Grande Conflito")
  const nameKey = normalize(displayTitle(form.title))
  const sameName = nameKey ? titles.find((t) => t.id !== title?.id && normalize(displayTitle(t.title)) === nameKey) : undefined

  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) {
      setForm(title ? { ...empty, ...title } : { ...empty, ...initial })
      setAcervo('novo')
      setQty(1)
      setLegacy('')
      setShelfId(initialShelfId)
      setIsbnNote('')
    }
  }

  const set = <K extends keyof TitleInput>(k: K, v: TitleInput[K]) => setForm((f) => ({ ...f, [k]: v }))

  /** Preenche os campos vazios com os dados achados pelo ISBN (Open Library; Google só se precisar). */
  const fillFromIsbn = async () => {
    if (!isIsbn(form.isbn ?? '')) return setIsbnNote('ISBN inválido. Confira os números (10 ou 13 dígitos).')
    setIsbnBusy(true)
    setIsbnNote('')
    try {
      const b = await lookupIsbn(form.isbn ?? '')
      if (!b) return setIsbnNote('Não achamos este ISBN. Preencha à mão.')
      setForm((f) => ({
        ...f,
        isbn: b.isbn,
        title: f.title || b.title,
        subtitle: f.subtitle || b.subtitle,
        author: f.author || b.author,
        publisher: f.publisher || b.publisher,
        year: f.year ?? b.year,
        pages: f.pages ?? b.pages,
        coverUrl: f.coverUrl || b.coverUrl,
        synopsis: f.synopsis || b.synopsis,
      }))
      setIsbnNote(`Dados de ${b.sources.join(' e ')}. Confira antes de salvar.`)
    } catch (e) {
      setIsbnNote(googleErrorMessage(e))
    } finally {
      setIsbnBusy(false)
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      if (title) {
        await updateTitle(title.id, form)
        toast.success('Título atualizado.')
        onSaved?.(title.id, { title: form.title, category: form.category, shelfId, codes: [] })
      } else {
        const id = await createTitle(form)
        const codes = legacy.split(/[\s,;]+/).filter(Boolean)
        let created: string[] = []
        if (acervo === 'novo' && qty > 0) {
          created = await addCopies({ title: { id, ...form }, acervo, quantity: qty, shelfId: shelfId || null }, settings)
          toast.success(`Livro cadastrado com ${created.length} exemplar(es): ${created.join(', ')}. Imprima as etiquetas!`)
        } else if (acervo === 'antigo' && codes.length) {
          created = await addCopies({ title: { id, ...form }, acervo, legacyCodes: codes, shelfId: shelfId || null }, settings)
          toast.success(`Livro cadastrado com ${codes.length} exemplar(es) do acervo antigo.`)
        } else {
          toast.success('Livro cadastrado.')
        }
        onSaved?.(id, { title: form.title, category: form.category, shelfId, codes: created })
      }
      onClose()
    } catch (err) {
      toast.fail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={title ? 'Editar título' : 'Cadastrar livro'} size="lg">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <Field label="Título">
            <input className="input" required autoFocus value={form.title} onChange={(e) => set('title', e.target.value)} />
          </Field>
          <Field label="Categoria">
            <select className="input" value={form.category} onChange={(e) => set('category', e.target.value)}>
              <option value="">— Selecione —</option>
              {settings.categories.map((c) => <option key={c.sigla} value={c.sigla}>{c.sigla} · {c.nome}</option>)}
            </select>
          </Field>
        </div>
        {sameName && (
          <Alert tone="gold">
            Já existe <strong>{displayTitle(sameName.title)}</strong>{sameName.author ? ` (${sameName.author})` : ''} no acervo, com {sameName.total} volume(s).
            Se for o mesmo livro, não cadastre de novo:{' '}
            <Link to={`/admin/acervo/${sameName.id}`} onClick={onClose} className="font-semibold underline">abra o título e use “Adicionar exemplares”</Link>.
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Autor"><input className="input" value={form.author} onChange={(e) => set('author', e.target.value)} /></Field>
          <Field label="Subtítulo"><input className="input" value={form.subtitle ?? ''} onChange={(e) => set('subtitle', e.target.value)} /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Editora"><input className="input" value={form.publisher ?? ''} onChange={(e) => set('publisher', e.target.value)} /></Field>
          <Field label="Ano"><input className="input" type="number" value={form.year ?? ''} onChange={(e) => set('year', e.target.value ? Number(e.target.value) : null)} /></Field>
          <Field label="ISBN">
            <div className="flex gap-1.5">
              <input className="input min-w-0" inputMode="numeric" value={form.isbn ?? ''} onChange={(e) => set('isbn', e.target.value)} />
              <Button type="button" variant="outline" size="sm" icon={<Search className="size-4" />} loading={isbnBusy} disabled={!form.isbn?.trim()} onClick={() => void fillFromIsbn()} title="Preencher pelo ISBN" aria-label="Preencher pelo ISBN" />
            </div>
          </Field>
        </div>
        {isbnNote && <p className="-mt-2 text-xs text-slate-500">{isbnNote}</p>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Edição"><input className="input" value={form.edition ?? ''} onChange={(e) => set('edition', e.target.value)} placeholder="Ex.: 1ª edição" /></Field>
          <Field label="Páginas"><input className="input" type="number" min={1} value={form.pages ?? ''} onChange={(e) => set('pages', e.target.value ? Number(e.target.value) : null)} /></Field>
        </div>
        <SynopsisField title={form.title} author={form.author} isbn={form.isbn} value={form.synopsis ?? ''} onChange={(t) => set('synopsis', t)} />
        <CoverPicker title={form.title} author={form.author} isbn={form.isbn} value={form.coverUrl ?? ''} onChange={(url) => set('coverUrl', url)} />

        {!title && (
          <div className="rounded-xl border border-pearl-200 bg-pearl-50 p-4">
            <div className="mb-3 text-sm font-semibold text-brand-800">Exemplares</div>
            <div className="mb-3 grid grid-cols-2 gap-2">
              {(['novo', 'antigo'] as Acervo[]).map((a) => (
                <button
                  type="button"
                  key={a}
                  onClick={() => setAcervo(a)}
                  className={cx(
                    'rounded-lg border px-3 py-2 text-left text-sm transition',
                    acervo === a ? 'border-brand-400 bg-white ring-2 ring-brand-100' : 'border-pearl-300 bg-white/60 hover:border-brand-200',
                  )}
                >
                  <div className="font-semibold">{a === 'novo' ? 'Acervo novo' : 'Acervo antigo'}</div>
                  <div className="text-xs text-slate-500">{a === 'novo' ? `Código gerado (${settings.codePrefix}${'0'.repeat(settings.codeDigits - 1)}1…)` : 'Livro já tem código legado'}</div>
                </button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {acervo === 'novo' ? (
                <Field label="Quantidade de exemplares">
                  <input className="input" type="number" min={0} max={50} value={qty} onChange={(e) => setQty(Number(e.target.value))} />
                </Field>
              ) : (
                <Field label="Códigos legados" hint="Um por exemplar, separados por vírgula ou espaço.">
                  <input className="input font-mono" value={legacy} onChange={(e) => setLegacy(e.target.value)} placeholder="Ex.: 287, 285" />
                </Field>
              )}
              <Field label="Prateleira">
                <select className="input" value={shelfId} onChange={(e) => setShelfId(e.target.value)}>
                  <option value="">— Definir depois —</option>
                  {shelves.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
                </select>
              </Field>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>{title ? 'Salvar' : 'Cadastrar'}</Button>
        </div>
      </form>
    </Modal>
  )
}
