import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Camera, CheckCircle2, Plus, ScanBarcode, Tags } from 'lucide-react'
import { useLibrary, useStaffData } from '../../lib/library'
import { fillEmptyTitleFields, type TitleInput } from '../../lib/db'
import { coverKey, googleErrorMessage, isIsbn, isbn13, lookupIsbn, type IsbnBook } from '../../lib/coverSearch'
import { displayTitle } from '../../lib/format'
import type { Title } from '../../lib/types'
import { Alert, BookCover, Button, Card, PageHeader } from '../../components/ui'
import { CameraScanner } from '../../components/Barcode'
import { TitleFormModal } from '../../components/TitleForm'
import { AddCopiesModal } from '../../components/AddCopiesModal'

/** Lembra a categoria/prateleira e a preferência de câmera entre um livro e outro (e entre visitas). */
function useRemembered<T extends string | boolean>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    const raw = localStorage.getItem(`bae.cadastroRapido.${key}`)
    return raw === null ? initial : (JSON.parse(raw) as T)
  })
  const set = (v: T) => {
    localStorage.setItem(`bae.cadastroRapido.${key}`, JSON.stringify(v))
    setValue(v)
  }
  return [value, set] as const
}

interface Found {
  title: Title
  /** Dados achados pelo ISBN (quando o livro foi reconhecido pelo nome). */
  data: IsbnBook | null
  reason: 'isbn' | 'nome'
}

interface Done {
  key: number
  title: string
  codes: string[]
  kind: 'novo' | 'exemplar'
}

const nameKey = (t: string) => coverKey(displayTitle(t), '').split('|')[0]

function toInput(b: IsbnBook): Partial<TitleInput> {
  return { isbn: b.isbn, title: b.title, subtitle: b.subtitle, author: b.author, publisher: b.publisher, year: b.year, pages: b.pages, coverUrl: b.coverUrl, synopsis: b.synopsis }
}

/**
 * Cadastro rápido pelo celular: lê o código de barras (ISBN) da contracapa, busca os dados do livro
 * (Open Library; Google só se precisar) e abre o cadastro já preenchido. Se o livro já existe, oferece
 * adicionar exemplar. Depois de salvar, a câmera abre de novo para o próximo livro.
 */
export default function QuickAddPage() {
  const { titles } = useLibrary()
  const { copies } = useStaffData()
  const [camera, setCamera] = useState(false)
  const [manual, setManual] = useState('')
  const [looking, setLooking] = useState(false)
  const [message, setMessage] = useState<{ tone: 'red' | 'gold' | 'blue'; text: string } | null>(null)
  const [found, setFound] = useState<Found | null>(null)
  const [form, setForm] = useState<Partial<TitleInput> | null>(null)
  const [adding, setAdding] = useState(false)
  const [done, setDone] = useState<Done[]>([])
  const [category, setCategory] = useRemembered<string>('categoria', '')
  const [shelfId, setShelfId] = useRemembered<string>('prateleira', '')
  const [reopen, setReopen] = useRemembered<boolean>('reabrirCamera', true)

  const next = () => {
    setFound(null)
    setForm(null)
    setManual('')
    if (reopen) setCamera(true)
  }

  const handleCode = async (raw: string) => {
    setCamera(false)
    setMessage(null)
    setFound(null)
    const code = raw.trim()
    if (!isIsbn(code)) {
      setMessage({
        tone: 'red',
        text: /^[a-z]/i.test(code)
          ? `"${code}" é uma etiqueta, não o ISBN. Leia o código de barras impresso na contracapa do livro (começa com 978 ou 979).`
          : `"${code}" não é um ISBN válido. O código de barras da contracapa tem 13 números e começa com 978 ou 979.`,
      })
      return
    }
    const isbn = isbn13(code)
    const same = titles.find((t) => isbn13(t.isbn) === isbn)
    if (same) {
      setFound({ title: same, data: null, reason: 'isbn' })
      return
    }
    setLooking(true)
    try {
      const data = await lookupIsbn(isbn)
      if (!data) {
        setMessage({ tone: 'gold', text: `Não achamos o ISBN ${isbn} no Open Library nem no Google. Preencha o cadastro à mão.` })
        setForm({ isbn, category })
        return
      }
      const byName = titles.find((t) => nameKey(t.title) === nameKey(data.title))
      if (byName) setFound({ title: byName, data, reason: 'nome' })
      else setForm({ ...toInput(data), category })
    } catch (e) {
      setMessage({ tone: 'red', text: googleErrorMessage(e) })
    } finally {
      setLooking(false)
    }
  }

  const onManual = (e: FormEvent) => {
    e.preventDefault()
    if (manual.trim()) void handleCode(manual)
  }

  const pendingOf = (titleId: string) => copies.filter((c) => c.titleId === titleId && !c.code && !c.legacyCode && c.status !== 'baixado').length
  const labelsToPrint = done.some((d) => d.codes.some((c) => !/^\d+$/.test(c)))

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Cadastro rápido" subtitle="Leia o código de barras da contracapa (ISBN) e o livro vem preenchido." />

      <Card className="space-y-4 p-5">
        <Button type="button" variant="gold" size="lg" className="w-full" icon={<Camera className="size-5" />} loading={looking} onClick={() => setCamera(true)}>
          {looking ? 'Buscando o livro…' : 'Ler ISBN com a câmera'}
        </Button>
        <form onSubmit={onManual} className="flex gap-2">
          <input
            className="input min-w-0 flex-1 font-mono"
            inputMode="numeric"
            placeholder="ou digite o ISBN"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            disabled={looking}
          />
          <Button type="submit" disabled={!manual.trim() || looking}>Buscar</Button>
        </form>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" className="size-4" checked={reopen} onChange={(e) => setReopen(e.target.checked)} />
          Abrir a câmera de novo depois de salvar (para cadastrar um livro atrás do outro)
        </label>
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
      </Card>

      {found && (
        <Card className="mt-4 space-y-4 p-5">
          <div className="flex gap-4">
            <BookCover title={found.title.title} url={found.title.coverUrl || found.data?.coverUrl || undefined} className="w-20 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold tracking-wide text-emerald-700 uppercase">
                {found.reason === 'isbn' ? 'Este livro já está no acervo' : 'Parece ser um livro que já está no acervo'}
              </div>
              <div className="font-serif text-xl font-semibold">{displayTitle(found.title.title)}</div>
              <div className="text-sm text-slate-600">{found.title.author || 'Autor não informado'}</div>
              <div className="mt-1 text-sm text-slate-500">{found.title.total} exemplar(es) · {found.title.available} disponível(is)</div>
            </div>
          </div>
          {found.reason === 'nome' && found.data && (
            <p className="text-sm text-slate-600">
              O ISBN lido é de <strong>{found.data.title}</strong>{found.data.author && ` (${found.data.author})`}. Se for o mesmo livro, adicione o exemplar:
              os dados que faltam no cadastro (ISBN, editora, ano, capa…) são completados. Se for outra edição ou outro livro, cadastre como novo.
            </p>
          )}
          {pendingOf(found.title.id) > 0 && (
            <Alert tone="gold">
              Este livro tem {pendingOf(found.title.id)} exemplar(es) <strong>sem código</strong> (vindos do Biblivre ou da planilha). Se o livro na sua mão for um deles,
              dê o código a ele em vez de criar outro:{' '}
              <Link to={`/admin/acervo/${found.title.id}`} className="font-semibold underline">abrir o livro</Link>.
            </Alert>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Adicionar exemplar</Button>
            {found.reason === 'nome' && found.data && (
              <Button type="button" variant="outline" onClick={() => { setForm({ ...toInput(found.data!), category }); setFound(null) }}>Cadastrar como livro novo</Button>
            )}
            <Button type="button" variant="ghost" onClick={next}>Ler outro livro</Button>
          </div>
        </Card>
      )}

      {done.length > 0 && (
        <Card className="mt-4 p-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="font-semibold">Cadastrados agora ({done.length})</h2>
            {labelsToPrint && (
              <Link to="/admin/etiquetas"><Button size="sm" variant="outline" icon={<Tags className="size-4" />}>Imprimir etiquetas</Button></Link>
            )}
          </div>
          <ul className="divide-y divide-pearl-200 text-sm">
            {done.map((d) => (
              <li key={d.key} className="flex items-start gap-2 py-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                <div className="min-w-0">
                  <div className="font-medium">{displayTitle(d.title)}</div>
                  <div className="text-slate-500">
                    {d.kind === 'novo' ? 'Livro novo' : 'Exemplar adicionado'}
                    {d.codes.length > 0 && <> · <span className="font-mono">{d.codes.join(', ')}</span></>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="mt-4 flex items-start gap-2 text-sm text-slate-500">
        <ScanBarcode className="mt-0.5 size-4 shrink-0" />
        Livro sem código de barras? Use “Cadastrar livro” no Acervo. Os dados vêm do Open Library (grátis); o Google só é consultado quando lá não há o livro ou a capa.
      </p>

      <CameraScanner
        open={camera}
        onClose={() => setCamera(false)}
        onDetected={(code) => void handleCode(code)}
        title="Ler o ISBN"
        hint="Aponte para o código de barras da contracapa (o que começa com 978 ou 979)."
      />
      <TitleFormModal
        open={!!form}
        onClose={() => setForm(null)}
        initial={form ?? undefined}
        initialShelfId={shelfId}
        onSaved={(_id, info) => {
          setCategory(info.category)
          setShelfId(info.shelfId)
          setDone((d) => [{ key: Date.now(), title: info.title, codes: info.codes, kind: 'novo' as const }, ...d])
          setTimeout(next, 300)
        }}
      />
      {found && (
        <AddCopiesModal
          open={adding}
          onClose={() => setAdding(false)}
          titleId={found.title.id}
          initialShelfId={shelfId}
          onAdded={(codes, shelf) => {
            setShelfId(shelf)
            if (found.data) void fillEmptyTitleFields(found.title, toInput(found.data))
            setDone((d) => [{ key: Date.now(), title: found.title.title, codes, kind: 'exemplar' as const }, ...d])
            setTimeout(next, 300)
          }}
        />
      )}
    </div>
  )
}
